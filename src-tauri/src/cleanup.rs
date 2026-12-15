//! CLEANUP. The app tidies the Mission on board by itself, every 6 hours with the security scan, and on the Data
//!   screen's Clean up now button:
//! - temp folders a killed check run left in the computer's temp folder (the kit's harness-run-* and harness-index-*,
//!   kit bin/precheck.mjs), once nothing in them changed for a day;
//! - local branches already merged into the Mission's main branch (crew/ branches included): `git branch -d`, which git
//!   refuses for anything not merged, so no work is lost; the default branch and the branch checked out stay;
//! - Rust build output (target/ beside a Cargo.toml) over 10 GB, which Cargo builds again when needed. Unmerged
//!   branches untouched for 30 days are listed, never deleted. The kit tidies its own logs (14 days) at every run. The
//!   disk floor: under 5% free on the workspace drive, new runs and crew jobs are held (`floor`).
//! Flow: lib.rs cleanup_run / the watcher calls run; run calls sweep_temp, merged + delete, and targets.
//! Works with: lib.rs (cleanup_run, cleanup_view, disk_floor), crew.rs (git, base_branch), machine.rs (Drive levels).
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// The temp folder names the kit's precheck makes, and how long they must sit unchanged before they go.
pub const TEMP_PREFIXES: [&str; 2] = ["harness-run-", "harness-index-"];
pub const TEMP_AGE: Duration = Duration::from_secs(24 * 3600);
/// Rust build output over this size is cleared.
pub const TARGET_CAP: u64 = 10 * 1024 * 1024 * 1024;
/// An unmerged branch untouched this long is listed as stale.
pub const STALE_DAYS: u64 = 30;
/// A walk stops after this many entries; a tree that big counts as new and is left alone.
const WALK_LIMIT: usize = 400_000;

#[derive(Debug, Serialize, Clone, Default)]
pub struct Report {
    /// Seconds since 1970 when this clean up ran.
    pub at: u64,
    pub temp_removed: usize,
    pub bytes_freed: u64,
    pub branches_removed: Vec<String>,
    pub targets_cleared: Vec<String>,
    /// Unmerged branches untouched for STALE_DAYS: name and days.
    pub stale: Vec<(String, u64)>,
    pub notes: Vec<String>,
}

/// Newest change time and total bytes of a path, or None when the walk passed WALK_LIMIT. Links are never followed.
pub fn age_and_size(p: &Path) -> Option<(SystemTime, u64)> {
    let (mut newest, mut bytes, mut seen) = (SystemTime::UNIX_EPOCH, 0u64, 0usize);
    let mut stack = vec![p.to_path_buf()];
    while let Some(q) = stack.pop() {
        let Ok(m) = fs::symlink_metadata(&q) else { continue };
        seen += 1;
        if seen > WALK_LIMIT {
            return None;
        }
        if let Ok(t) = m.modified() {
            if t > newest {
                newest = t;
            }
        }
        if m.is_dir() {
            if let Ok(rd) = fs::read_dir(&q) {
                for e in rd.flatten() {
                    stack.push(e.path());
                }
            }
        } else {
            bytes += m.len();
        }
    }
    Some((newest, bytes))
}

/// Removes the kit's left-behind temp folders in `tmp` that nothing changed for TEMP_AGE. Returns (count, bytes).
pub fn sweep_temp(tmp: &Path, now: SystemTime) -> (usize, u64) {
    let (mut n, mut freed) = (0, 0);
    let Ok(rd) = fs::read_dir(tmp) else { return (0, 0) };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if !TEMP_PREFIXES.iter().any(|p| name.starts_with(p)) {
            continue;
        }
        let Ok(m) = fs::symlink_metadata(e.path()) else {
            continue;
        };
        if m.file_type().is_symlink() {
            continue;
        }
        let Some((newest, bytes)) = age_and_size(&e.path()) else {
            continue;
        };
        if now.duration_since(newest).unwrap_or_default() < TEMP_AGE {
            continue;
        }
        let gone = if m.is_dir() {
            fs::remove_dir_all(e.path())
        } else {
            fs::remove_file(e.path())
        };
        if gone.is_ok() {
            n += 1;
            freed += bytes;
        }
    }
    (n, freed)
}

/// The branches safe to delete from `merged` (git's list of branches merged into the base): never the base, the
/// branch checked out, main or master, and never a name git could read as an option.
pub fn deletable(merged: &str, base: &str, current: &str) -> Vec<String> {
    merged
        .lines()
        .map(|l| l.trim().trim_start_matches("* ").trim().to_string())
        .filter(|b| {
            !b.is_empty()
                && b != base
                && b != current
                && b != "main"
                && b != "master"
                && !b.starts_with('-')
                && !b.starts_with('(')
        })
        .collect()
}

/// Deletes the Mission's local branches already merged into its main branch, with git's safe delete.
pub fn merged(dir: &Path) -> Result<Vec<String>, String> {
    let base = crate::crew::base_branch(dir)?;
    let current = crate::crew::git(dir, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    let list = crate::crew::git(dir, &["branch", "--merged", &base, "--format=%(refname:short)"])?;
    let mut done = vec![];
    for b in deletable(&list, &base, &current) {
        if crate::crew::git(dir, &["branch", "-d", &b]).is_ok() {
            done.push(b);
        }
    }
    Ok(done)
}

/// Unmerged local branches whose last commit is older than STALE_DAYS, with their age in days. Listed only.
pub fn stale(dir: &Path, now: u64) -> Vec<(String, u64)> {
    let Ok(base) = crate::crew::base_branch(dir) else {
        return vec![];
    };
    let Ok(list) = crate::crew::git(
        dir,
        &[
            "branch",
            "--no-merged",
            &base,
            "--format=%(refname:short) %(committerdate:unix)",
        ],
    ) else {
        return vec![];
    };
    list.lines()
        .filter_map(|l| {
            let (name, t) = l.trim().rsplit_once(' ')?;
            let days = now.saturating_sub(t.parse::<u64>().ok()?) / 86_400;
            (days >= STALE_DAYS).then(|| (name.to_string(), days))
        })
        .collect()
}

/// The Rust build output folders in the Mission (target/ beside a Cargo.toml, at the top or in src-tauri/).
pub fn target_dirs(dir: &Path) -> Vec<PathBuf> {
    [dir.to_path_buf(), dir.join("src-tauri")]
        .into_iter()
        .filter(|d| d.join("Cargo.toml").is_file())
        .map(|d| d.join("target"))
        .filter(|t| fs::symlink_metadata(t).map(|m| m.is_dir()).unwrap_or(false))
        .collect()
}

/// One clean up of the Mission in `dir` and the computer's temp folder.
pub fn run(dir: Option<&Path>, tmp: &Path) -> Report {
    let now = SystemTime::now();
    let mut r = Report {
        at: now
            .duration_since(SystemTime::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        ..Default::default()
    };
    let (n, b) = sweep_temp(tmp, now);
    r.temp_removed = n;
    r.bytes_freed += b;
    let Some(dir) = dir else {
        r.notes
            .push("No Mission on board: only the temp folder was tidied.".into());
        return r;
    };
    if dir.join(".git").exists() {
        match merged(dir) {
            Ok(v) => r.branches_removed = v,
            Err(e) => r.notes.push(format!("branches: {e}")),
        }
        r.stale = stale(dir, r.at);
    }
    for t in target_dirs(dir) {
        match age_and_size(&t) {
            Some((_, size)) if size > TARGET_CAP => {
                if fs::remove_dir_all(&t).is_ok() {
                    r.bytes_freed += size;
                    r.targets_cleared
                        .push(t.strip_prefix(dir).unwrap_or(&t).display().to_string());
                }
            }
            None => r.notes.push(format!(
                "{} is too big to measure; run cargo clean there",
                t.strip_prefix(dir).unwrap_or(&t).display()
            )),
            _ => {}
        }
    }
    r
}

/// The disk floor: Err (held) when the workspace drive is under 5% free (machine.rs level "critical").
pub fn floor(level: Option<&str>) -> Result<(), String> {
    if level == Some("critical") {
        return Err(
            "held: the workspace drive has under 5% free. Free some space (Data, Clean up now) before new runs start."
                .into(),
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("hs-clean-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn only_old_kit_temp_folders_go() {
        let d = temp("tmp");
        fs::create_dir_all(d.join("harness-run-abc/x")).unwrap();
        fs::write(d.join("harness-run-abc/x/f.txt"), b"12345").unwrap();
        fs::create_dir_all(d.join("someone-else")).unwrap();
        // Not a day old yet: stays.
        assert_eq!(sweep_temp(&d, SystemTime::now()).0, 0);
        // Seen from two days on: goes; another program's folder stays.
        let (n, b) = sweep_temp(&d, SystemTime::now() + Duration::from_secs(48 * 3600));
        assert_eq!((n, b), (1, 5));
        assert!(!d.join("harness-run-abc").exists() && d.join("someone-else").exists());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn the_main_and_current_branches_are_never_deleted() {
        let got = deletable(
            "  crew/item-1\n* work\n  main\n  feature/x\n  -evil\n  (HEAD detached at 1234)\n",
            "main",
            "work",
        );
        assert_eq!(got, vec!["crew/item-1".to_string(), "feature/x".to_string()]);
    }

    #[test]
    fn merged_branches_go_and_unmerged_work_stays() {
        let d = temp("git");
        let g = |a: &[&str]| crate::crew::git(&d, a).unwrap();
        g(&["init", "-q", "-b", "main"]);
        g(&["config", "user.email", "t@example.invalid"]);
        g(&["config", "user.name", "t"]);
        fs::write(d.join("a.txt"), "a").unwrap();
        g(&["add", "."]);
        g(&["commit", "-qm", "a"]);
        g(&["branch", "crew/done"]);
        g(&["checkout", "-qb", "wip"]);
        fs::write(d.join("b.txt"), "b").unwrap();
        g(&["add", "."]);
        g(&["commit", "-qm", "b"]);
        g(&["checkout", "-q", "main"]);
        let r = run(Some(&d), &temp("none"));
        assert_eq!(r.branches_removed, vec!["crew/done".to_string()]);
        assert!(
            g(&["branch", "--format=%(refname:short)"]).lines().any(|b| b == "wip"),
            "unmerged work stays"
        );
        assert!(r.stale.is_empty(), "a fresh branch is not stale");
        assert_eq!(stale(&d, r.at + 40 * 86_400), vec![("wip".to_string(), 40)]);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn the_disk_floor_holds_new_runs_under_five_percent() {
        assert!(floor(Some("critical")).unwrap_err().starts_with("held:"));
        assert!(floor(Some("low")).is_ok() && floor(Some("ok")).is_ok() && floor(None).is_ok());
    }
}

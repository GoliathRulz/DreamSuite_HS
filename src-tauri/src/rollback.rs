//! ROLL BACK A RELEASE. A release that went wrong is undone the same safe way as any change: the app makes a rollback/
//! branch from main, reverts the picked change there with `git revert` (a new commit that undoes it; history is never
//! rewritten and nothing is force pushed), and runs the full local check on it. Only a green check gives the receipt
//! the push needs (keyhand.rs
//! `receipt`); the gate then checks it again before it merges. A revert that conflicts is stopped and cleaned away.
//! The page names a change only by picking from `list`; anything else is refused.
//! Flow: lib.rs rollback_list -> list; rollback_start -> start -> keyhand::precheck.
//! Works with: lib.rs (rollback_list, rollback_start), crew.rs (git, base_branch), keyhand.rs (precheck, receipt).
use serde::Serialize;
use std::path::Path;

/// How many of main's newest changes can be picked.
pub const SHOWN: usize = 15;

#[derive(Debug, Serialize, Clone, PartialEq)]
pub struct Change {
    pub sha: String,
    pub short: String,
    pub subject: String,
    pub at: u64,
    pub merge: bool,
}

#[derive(Debug, Serialize)]
pub struct Started {
    pub branch: String,
    pub reverted: String,
    pub green: bool,
    pub summary: String,
}

/// Reads `git log` lines (sha, parents, time, subject; tab separated) into changes.
pub fn parse(text: &str) -> Vec<Change> {
    text.lines()
        .filter_map(|l| {
            let mut f = l.splitn(4, '\t');
            let (sha, parents, at, subject) = (f.next()?, f.next()?, f.next()?, f.next().unwrap_or(""));
            if sha.len() != 40 || !sha.chars().all(|c| c.is_ascii_hexdigit()) {
                return None;
            }
            Some(Change {
                sha: sha.into(),
                short: sha[..9].into(),
                subject: subject.chars().take(160).collect(),
                at: at.parse().ok()?,
                merge: parents.split(' ').filter(|p| !p.is_empty()).count() > 1,
            })
        })
        .collect()
}

/// Main's newest changes, first parent only, so each is one release as main saw it.
pub fn list(dir: &Path) -> Result<(String, Vec<Change>), String> {
    let base = crate::crew::base_branch(dir)?;
    let out = crate::crew::git(
        dir,
        &[
            "log",
            "--first-parent",
            &format!("-{SHOWN}"),
            "--format=%H%x09%P%x09%ct%x09%s",
            &base,
        ],
    )?;
    Ok((base, parse(&out)))
}

/// The branch a rollback of `short` lives on.
pub fn branch_for(short: &str) -> String {
    format!("rollback/{short}")
}

/// Makes the rollback branch from main, reverts `sha` there and runs the full local check on it.
pub fn start(dir: &Path, node: &Path, sha: &str) -> Result<Started, String> {
    let (base, changes) = list(dir)?;
    let c = changes
        .into_iter()
        .find(|c| c.sha == sha)
        .ok_or("pick a change from the list: only main's newest changes can be rolled back here")?;
    if !crate::crew::git(dir, &["status", "--porcelain"])?.is_empty() {
        return Err("the Mission folder has changes not yet committed: commit or put them away first".into());
    }
    let branch = branch_for(&c.short);
    if crate::crew::git(dir, &["rev-parse", "--verify", "-q", &format!("refs/heads/{branch}")]).is_ok() {
        return Err(format!("{branch} already exists: finish or delete it first"));
    }
    crate::crew::git(dir, &["checkout", "-q", "-b", &branch, &base])?;
    let mut args = vec!["revert", "--no-edit"];
    if c.merge {
        args.extend(["-m", "1"]);
    }
    args.push(&c.sha);
    if let Err(e) = crate::crew::git(dir, &args) {
        let _ = crate::crew::git(dir, &["revert", "--abort"]);
        let _ = crate::crew::git(dir, &["checkout", "-q", &base]);
        let _ = crate::crew::git(dir, &["branch", "-D", &branch]);
        return Err(format!(
            "the revert of {} does not apply cleanly (later changes build on it), so nothing was changed: {e}",
            c.short
        ));
    }
    let (code, out) = crate::keyhand::precheck(dir, node)?;
    let tail: Vec<&str> = out.lines().rev().take(6).collect();
    let summary = tail.into_iter().rev().collect::<Vec<_>>().join("\n");
    Ok(Started {
        branch,
        reverted: c.short,
        green: code == 0,
        summary,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn log_lines_become_changes_and_junk_is_dropped() {
        let a = "a".repeat(40);
        let b = "b".repeat(40);
        let got = parse(&format!(
            "{a}\t{b} {b}\t100\tMerge pull request #3\n{b}\t{a}\t90\tFix\tthe tab\nnot a line\n"
        ));
        assert_eq!(got.len(), 2);
        assert!(got[0].merge && !got[1].merge);
        assert_eq!(got[1].subject, "Fix\tthe tab");
        assert_eq!(got[0].short, "aaaaaaaaa");
    }

    #[test]
    fn a_rollback_is_a_new_commit_on_its_own_branch() {
        let d = std::env::temp_dir().join(format!("hs-rb-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        let g = |a: &[&str]| crate::crew::git(&d, a).unwrap();
        g(&["init", "-q", "-b", "main"]);
        g(&["config", "user.email", "t@example.invalid"]);
        g(&["config", "user.name", "t"]);
        fs::write(d.join("a.txt"), "one").unwrap();
        g(&["add", "."]);
        g(&["commit", "-qm", "one"]);
        fs::write(d.join("a.txt"), "two").unwrap();
        g(&["commit", "-qam", "two"]);
        let (base, l) = list(&d).unwrap();
        assert_eq!(base, "main");
        assert_eq!(l[0].subject, "two");
        assert!(start(&d, Path::new("node"), &"f".repeat(40))
            .unwrap_err()
            .starts_with("pick a change"));
        // No harness in this folder: the revert is made, then the check says so.
        let e = start(&d, Path::new("node"), &l[0].sha).unwrap_err();
        assert!(e.contains("Set it up"), "{e}");
        assert_eq!(fs::read_to_string(d.join("a.txt")).unwrap(), "one");
        assert_eq!(g(&["rev-parse", "--abbrev-ref", "HEAD"]), branch_for(&l[0].short));
        assert_eq!(g(&["log", "-1", "--format=%s", "main"]), "two", "main is untouched");
        let _ = fs::remove_dir_all(&d);
    }
}

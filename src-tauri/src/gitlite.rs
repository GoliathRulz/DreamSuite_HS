//! Local Mission checkpoints and numbered releases, isolated from published branches and tags.
//! Flow: review changes, save a commit, verify that commit, then record a release or restore on a new branch.
//! Works with: mission_review.rs and the existing Git and harness checks.
use std::path::Path;

use crate::crew::git;

/// Keep release records separate from branches and tags that might be published.
const PREFIX: &str = "refs/dreamsuite/local/";

/// Refuse to act on a parent repository or a linked working tree.
pub fn root(dir: &Path) -> Result<(), String> {
    let meta = dir
        .join(".git")
        .symlink_metadata()
        .map_err(|_| "Save a checkpoint first.")?;
    if !meta.is_dir() || !git(dir, &["rev-parse", "--show-prefix"])?.is_empty() {
        return Err("Use the Mission's own local Git repository.".into());
    }
    Ok(())
}

/// Require a clean working directory including files not yet staged.
pub fn clean(dir: &Path) -> Result<String, String> {
    root(dir)?;
    if !git(
        dir,
        &[
            "status",
            "--porcelain",
            "--untracked-files=normal",
            "--ignore-submodules=none",
        ],
    )?
    .is_empty()
    {
        return Err("Save outstanding changes before continuing.".into());
    }
    git(dir, &["rev-parse", "--verify", "HEAD^{commit}"])
}

/// Read numbered local releases newest first, refusing malformed records.
pub fn history(dir: &Path) -> Result<Vec<(u32, String)>, String> {
    root(dir)?;
    let raw = git(
        dir,
        &[
            "for-each-ref",
            "--sort=-refname",
            "--count=100",
            "--format=%(refname) %(objectname) %(objecttype)",
            PREFIX,
        ],
    )?;
    raw.lines()
        .map(|line| {
            let bad = "Local release history needs attention.";
            let mut fields = line.split_whitespace();
            let number = fields.next().and_then(|n| n.strip_prefix(PREFIX)).ok_or(bad)?;
            let sha = fields.next().ok_or(bad)?;
            if number.len() != 9
                || !number.bytes().all(|b| b.is_ascii_digit())
                || fields.next() != Some("commit")
                || !matches!(sha.len(), 40 | 64)
                || !sha.bytes().all(|b| b.is_ascii_hexdigit())
            {
                return Err(bad.into());
            }
            Ok((number.parse().map_err(|_| bad)?, sha.into()))
        })
        .collect()
}

/// Record the exact revision checked by the caller without moving any branch.
pub fn release(dir: &Path, expected: &str) -> Result<String, String> {
    let sha = clean(dir)?;
    if sha != expected {
        return Err("Changes detected. Review the new checkpoint.".into());
    }
    let previous = history(dir)?;
    let next = previous.first().map_or(1, |(n, _)| n + 1);
    if next > 999_999_999 {
        return Err("Local release limit reached.".into());
    }
    if previous.first().is_some_and(|(_, s)| s == expected) {
        return Ok("This is already the latest local release.".into());
    }
    git(
        dir,
        &[
            "update-ref",
            "--no-deref",
            &format!("{PREFIX}{next:09}"),
            &sha,
            &"0".repeat(sha.len()),
        ],
    )?;
    Ok(format!("Local release {next} saved. Nothing was published."))
}

/// Start a new recovery branch from a verified release. Preserve ignored local files.
pub fn restore(dir: &Path, number: u32, expected: &str) -> Result<String, String> {
    clean(dir)?;
    let (_, sha) = history(dir)?
        .into_iter()
        .find(|(n, s)| *n == number && s == expected)
        .ok_or("Refresh and select a local release.")?;
    let tick = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "Check the clock.")?
        .as_millis();
    let name = format!("restore/local-{number}-{tick}");
    git(dir, &["checkout", "--no-overwrite-ignore", "-b", &name, &sha])?;
    Ok(format!(
        "Opened release {number} on {name}. Restart the preview and check it. The original branch is intact."
    ))
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn local_releases_keep_history_and_refuse_dirty_or_stale_restores() {
        let dir = std::env::temp_dir().join(format!(
            "gitlite-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        let g = |a: &[&str]| crate::crew::git(&dir, a).unwrap();
        g(&["init", "-q", "-b", "main"]);
        g(&["config", "user.email", "t@example.invalid"]);
        g(&["config", "user.name", "t"]);
        let file = dir.join("game.txt");
        fs::write(&file, "one").unwrap();
        g(&["add", "game.txt"]);
        g(&["commit", "-qm", "first"]);
        let one = g(&["rev-parse", "HEAD"]);
        assert!(release(&dir, &one).is_ok());
        fs::write(&file, "two").unwrap();
        assert!(release(&dir, &one).is_err());
        assert!(restore(&dir, 1, &one).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "two");
        g(&["commit", "-qam", "second"]);
        let two = g(&["rev-parse", "HEAD"]);
        assert!(release(&dir, &one).is_err());
        assert!(release(&dir, &two).is_ok());
        assert!(restore(&dir, 3, &two).is_err());
        assert!(restore(&dir, 1, &two).is_err());
        restore(&dir, 1, &one).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "one");
        assert_eq!(g(&["rev-parse", "main"]), two);
        assert_eq!(g(&["remote"]), "");
        fs::remove_dir_all(dir).unwrap();
    }
}

//! PUBLISH TO PUBLIC: a Mission is built and proven in its private repository <name>_private, then one button sends a
//! release to the public <name> as a new MAJOR version, shown as Deep Space after the Space Station on the line. Only a
//! snapshot of the released commit goes public, as one commit; the private history never leaves. This file holds the
//! checks and the git steps with no network: the public name, the next major version, the secrets scan of a whole
//! commit or of a push, the open source licence check, and the snapshot push.
//! Flow: lib.rs publish_check -> licence, scan_tree; publish_public -> the same checks -> push_snapshot -> GitHub
//! release; keyhand push_branch -> scan_push before every push.
//! Works with: lib.rs (publish_status, publish_check, publish_public, publish_open, push_scan), security.rs
//! (shapes_in), keyhand.rs (run_child, branch_ok, scrub).
use serde::Serialize;
use std::io::{Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};

/// The end every private Mission repository name carries.
pub const SUFFIX: &str = "_private";
/// Files over this size are not read by the scans (build output, media).
pub const FILE_MAX: u64 = 1_000_000;
/// Git's id for the empty tree, the base for a push with no earlier commit on GitHub.
pub const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
/// Most findings reported, so a leaked key in a big file does not flood the screen.
pub const HITS_MAX: usize = 50;

/// One possible secret: where it is and what kind, never the text itself.
#[derive(Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Hit {
    pub file: String,
    pub line: u64,
    pub kind: String,
}

/// The public repository's name for a private one: "game_private" gives "game". None when the name lacks the end.
pub fn public_name(private: &str) -> Option<String> {
    let low = private.to_ascii_lowercase();
    if !low.ends_with(SUFFIX) {
        return None;
    }
    let base = &private[..private.len() - SUFFIX.len()];
    if base.is_empty()
        || !base
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return None;
    }
    Some(base.to_string())
}

/// The major number of a vX.Y.Z tag, or None for any other tag.
pub fn major_of(tag: &str) -> Option<u64> {
    let t = tag.strip_prefix('v')?;
    let p: Vec<&str> = t.split('.').collect();
    if p.len() != 3 || !p.iter().all(|x| !x.is_empty() && x.chars().all(|c| c.is_ascii_digit())) {
        return None;
    }
    p[0].parse().ok()
}

/// The next major release tag after the public repository's tags: v1.0.0 for the first.
pub fn next_major(tags: &[String]) -> String {
    let top = tags.iter().filter_map(|t| major_of(t)).max();
    format!("v{}.0.0", top.map(|m| m + 1).unwrap_or(1))
}

/// Looks for key shapes and the vault's own values in one file's text.
pub fn scan_text(file: &str, text: &str, secrets: &[(String, String)], out: &mut Vec<Hit>) {
    for (n, line) in text.lines().enumerate() {
        for kind in crate::security::shapes_in(line, secrets) {
            if out.len() >= HITS_MAX {
                return;
            }
            out.push(Hit {
                file: file.to_string(),
                line: n as u64 + 1,
                kind,
            });
        }
    }
}

/// Runs git in `dir` with fixed arguments and returns its output, or why it failed.
fn git(dir: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    let mut c = Command::new("git");
    c.args(args)
        .current_dir(dir)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let o = c.output().map_err(|e| format!("git did not start: {e}"))?;
    if !o.status.success() {
        return Err(format!(
            "git {} failed: {}",
            args.first().unwrap_or(&""),
            String::from_utf8_lossy(&o.stderr).trim()
        ));
    }
    Ok(o.stdout)
}

/// Every file of a commit with its blob id and size, from `git ls-tree -r -l -z`.
pub fn tree_files(repo: &Path, sha: &str) -> Result<Vec<(String, String, u64)>, String> {
    let raw = git(repo, &["ls-tree", "-r", "-l", "-z", sha])?;
    Ok(parse_tree(&raw))
}

/// Reads `git ls-tree -r -l -z` output: "<mode> blob <id> <size>\t<path>" records ended by NUL.
pub fn parse_tree(raw: &[u8]) -> Vec<(String, String, u64)> {
    let mut out = Vec::new();
    for rec in raw.split(|b| *b == 0) {
        let s = String::from_utf8_lossy(rec);
        let Some((meta, path)) = s.split_once('\t') else {
            continue;
        };
        let f: Vec<&str> = meta.split_whitespace().collect();
        if f.len() != 4 || f[1] != "blob" {
            continue;
        }
        out.push((path.to_string(), f[2].to_string(), f[3].parse().unwrap_or(u64::MAX)));
    }
    out
}

/// Reads many blobs through one `git cat-file --batch`, skipping big and binary ones. Returns (path, text) pairs.
fn read_blobs(repo: &Path, files: &[(String, String, u64)]) -> Result<Vec<(String, String)>, String> {
    let want: Vec<&(String, String, u64)> = files.iter().filter(|f| f.2 <= FILE_MAX).collect();
    if want.is_empty() {
        return Ok(Vec::new());
    }
    let mut c = Command::new("git");
    c.args(["cat-file", "--batch"])
        .current_dir(repo)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let mut child = crate::step::Step::spawn(&mut c).map_err(|e| format!("git did not start: {e}"))?;
    let ids: String = want.iter().map(|f| format!("{}\n", f.1)).collect();
    let mut stdin = child.stdin.take().ok_or("git cat-file has no input")?;
    let writer = std::thread::spawn(move || {
        let _ = stdin.write_all(ids.as_bytes());
    });
    let mut raw = Vec::new();
    child
        .stdout
        .take()
        .ok_or("git cat-file has no output")?
        .read_to_end(&mut raw)
        .map_err(|e| e.to_string())?;
    let _ = writer.join();
    let _ = child.wait();
    let mut out = Vec::new();
    let mut at = 0usize;
    for f in want {
        let Some(nl) = raw[at..].iter().position(|b| *b == b'\n') else {
            break;
        };
        let head = String::from_utf8_lossy(&raw[at..at + nl]).to_string();
        at += nl + 1;
        let size: usize = head.split_whitespace().nth(2).and_then(|n| n.parse().ok()).unwrap_or(0);
        if at + size > raw.len() {
            break;
        }
        let body = &raw[at..at + size];
        at += size + 1;
        if body.contains(&0) {
            continue;
        }
        out.push((f.0.clone(), String::from_utf8_lossy(body).to_string()));
    }
    Ok(out)
}

/// Scans every file of a commit for secrets. Returns (files read, findings).
pub fn scan_tree(repo: &Path, sha: &str, secrets: &[(String, String)]) -> Result<(u64, Vec<Hit>), String> {
    let files = tree_files(repo, sha)?;
    let mut hits = Vec::new();
    let blobs = read_blobs(repo, &files)?;
    for (p, t) in &blobs {
        scan_text(p, t, secrets, &mut hits);
    }
    Ok((blobs.len() as u64, hits))
}

/// Reads a `git diff -U0` and keeps only the added lines, with their file and line number.
pub fn added_lines(diff: &str) -> Vec<(String, u64, String)> {
    let mut out = Vec::new();
    let mut file = String::new();
    let mut n = 0u64;
    for l in diff.lines() {
        if let Some(p) = l.strip_prefix("+++ ") {
            file = p.strip_prefix("b/").unwrap_or(p).to_string();
            continue;
        }
        if l.starts_with("@@") {
            n = l
                .split_whitespace()
                .find(|w| w.starts_with('+'))
                .and_then(|w| w[1..].split(',').next()?.parse().ok())
                .unwrap_or(0);
            continue;
        }
        if let Some(t) = l.strip_prefix('+') {
            if file != "/dev/null" {
                out.push((file.clone(), n, t.to_string()));
            }
            n += 1;
        }
    }
    out
}

/// Scans what a push would send: the lines added by the commits on HEAD that no remote branch has yet.
pub fn scan_push(repo: &Path, secrets: &[(String, String)]) -> Result<Vec<Hit>, String> {
    let list = String::from_utf8_lossy(&git(repo, &["rev-list", "HEAD", "--not", "--remotes"])?).to_string();
    let Some(oldest) = list.lines().last() else {
        return Ok(Vec::new());
    };
    let base = match git(repo, &["rev-parse", "--verify", "--quiet", &format!("{oldest}^")]) {
        Ok(b) => String::from_utf8_lossy(&b).trim().to_string(),
        Err(_) => EMPTY_TREE.to_string(),
    };
    let diff = String::from_utf8_lossy(&git(
        repo,
        &[
            "diff",
            "-U0",
            "--no-color",
            "--no-ext-diff",
            "--no-renames",
            &base,
            "HEAD",
        ],
    )?)
    .to_string();
    let mut hits = Vec::new();
    for (f, n, t) in added_lines(&diff) {
        for kind in crate::security::shapes_in(&t, secrets) {
            if hits.len() >= HITS_MAX {
                return Ok(hits);
            }
            hits.push(Hit {
                file: f.clone(),
                line: n,
                kind,
            });
        }
    }
    Ok(hits)
}

/// Names the open source licence in a licence file's text (the common OSI approved ones), or None.
pub fn licence_of(text: &str) -> Option<&'static str> {
    let t = text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_lowercase();
    if t.contains("apache license") && t.contains("version 2.0") {
        return Some("Apache-2.0");
    }
    if t.contains("mozilla public license") && t.contains("2.0") {
        return Some("MPL-2.0");
    }
    if t.contains("gnu affero general public license") {
        return Some("AGPL-3.0");
    }
    if t.contains("gnu lesser general public license") {
        return Some("LGPL");
    }
    if t.contains("gnu general public license") && t.contains("version 3") {
        return Some("GPL-3.0");
    }
    if t.contains("gnu general public license") && t.contains("version 2") {
        return Some("GPL-2.0");
    }
    if t.contains("permission is hereby granted, free of charge") {
        return Some("MIT");
    }
    if t.contains("permission to use, copy, modify, and/or distribute this software for any purpose") {
        return Some("ISC");
    }
    if t.contains("redistribution and use in source and binary forms") {
        return Some(if t.contains("neither the name") {
            "BSD-3-Clause"
        } else {
            "BSD-2-Clause"
        });
    }
    if t.contains("this is free and unencumbered software released into the public domain") {
        return Some("Unlicense");
    }
    None
}

/// Finds the top level licence file of a commit and names its licence. Err says what is missing.
pub fn licence(repo: &Path, sha: &str) -> Result<String, String> {
    let files = tree_files(repo, sha)?;
    let top: Vec<(String, String, u64)> = files
        .into_iter()
        .filter(|f| {
            let n = f.0.to_ascii_uppercase();
            !f.0.contains('/') && (n.starts_with("LICENSE") || n.starts_with("LICENCE") || n.starts_with("COPYING"))
        })
        .collect();
    if top.is_empty() {
        return Err("held: the Mission has no LICENSE file at the top. A public release needs an OSI approved open source licence: add one, for example Apache 2.0 or MIT, prove it in private, then publish.".into());
    }
    for (p, t) in read_blobs(repo, &top)? {
        if let Some(l) = licence_of(&t) {
            return Ok(format!("{l} ({p})"));
        }
    }
    Err("held: the LICENSE file is not one of the open source licences this check knows (Apache 2.0, MIT, BSD, GPL, LGPL, AGPL, MPL 2.0, ISC, Unlicense). Use one of those, or publish by hand.".into())
}

/// Writes the files of one commit into `dest` (no history, no .git of the private repository), through a scratch
/// index so the Mission's own index and working tree are never touched.
pub fn export(repo: &Path, sha: &str, dest: &Path, scratch_index: &Path) -> Result<(), String> {
    let run = |args: &[&str]| -> Result<(), String> {
        let mut c = Command::new("git");
        // Bytes as committed: a Windows git's core.autocrlf would otherwise turn LF into CRLF in the snapshot.
        c.args(["-c", "core.autocrlf=false"])
            .args(args)
            .current_dir(repo)
            .env("GIT_INDEX_FILE", scratch_index)
            .env("GIT_TERMINAL_PROMPT", "0")
            .stdin(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000);
        }
        let o = c.output().map_err(|e| format!("git did not start: {e}"))?;
        if o.status.success() {
            Ok(())
        } else {
            Err(format!(
                "git {} failed: {}",
                args[0],
                String::from_utf8_lossy(&o.stderr).trim()
            ))
        }
    };
    run(&["read-tree", sha])?;
    let mut prefix = dest.to_string_lossy().replace('\\', "/");
    if !prefix.ends_with('/') {
        prefix.push('/');
    }
    let p = format!("--prefix={prefix}");
    let r = run(&["checkout-index", "-a", "-f", &p]);
    let _ = std::fs::remove_file(scratch_index);
    r
}

/// Empties a public clone's working folder, keeping only its .git, before the new snapshot is written in.
pub fn clear_worktree(dir: &Path) -> Result<(), String> {
    for e in std::fs::read_dir(dir).map_err(|e| e.to_string())?.flatten() {
        if e.file_name() == ".git" {
            continue;
        }
        let ft = e.file_type().map_err(|e| e.to_string())?;
        if ft.is_dir() {
            std::fs::remove_dir_all(e.path()).map_err(|e| e.to_string())?;
        } else {
            std::fs::remove_file(e.path()).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// The commit message and author of a public snapshot.
pub struct Snap<'a> {
    pub version: &'a str,
    pub from: &'a str,
    pub name: &'a str,
    pub email: &'a str,
    pub branch: &'a str,
}

/// Clones the public repository into `work`, replaces its files with the snapshot of `sha`, commits it as one release
/// commit and pushes it to `branch`. The key rides only the git child's environment, through a helper that answers
/// from it, as in keyhand.rs push_branch. Returns the public commit. Refuses a snapshot with no change.
pub fn push_snapshot(
    repo: &Path,
    sha: &str,
    work: &Path,
    url: &str,
    key: Option<&str>,
    s: &Snap,
) -> Result<String, String> {
    if !crate::keyhand::branch_ok(s.branch) {
        return Err("the public repository's default branch has a name this step does not take".into());
    }
    let _ = std::fs::remove_dir_all(work);
    let parent = work.parent().ok_or("no folder for the public copy")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let env: Vec<(&str, &str)> = key.map(|k| vec![("DS_PUSH_TOKEN", k)]).unwrap_or_default();
    let helper = [
        "-c",
        "core.autocrlf=false",
        "-c",
        "credential.helper=",
        "-c",
        "credential.helper=!f() { echo username=x-access-token; echo \"password=$DS_PUSH_TOKEN\"; }; f",
    ];
    let g = |dir: &Path, args: &[&str]| -> Result<String, String> {
        let mut c = Command::new("git");
        c.args(helper).args(args).current_dir(dir);
        let (code, out) = crate::keyhand::run_child(c, &env, std::time::Duration::from_secs(600))?;
        if code != 0 {
            return Err(format!(
                "git {} failed (exit {code}): {}",
                args.first().unwrap_or(&""),
                out.trim()
            ));
        }
        Ok(out)
    };
    let w = work.to_string_lossy().to_string();
    g(parent, &["clone", "--quiet", "--depth", "1", "--no-tags", url, &w])?;
    clear_worktree(work)?;
    export(repo, sha, work, &repo.join(".git").join("ds-publish-index"))?;
    g(work, &["add", "-A"])?;
    let had = g(work, &["rev-parse", "--verify", "--quiet", "HEAD"]).is_ok();
    if had && g(work, &["status", "--porcelain"])?.trim().is_empty() {
        let _ = std::fs::remove_dir_all(work);
        return Err("held: nothing changed since the last public release, so there is nothing to publish".into());
    }
    let msg = format!(
        "Release {}\n\nPublished from the private repository's commit {}.",
        s.version,
        &s.from[..s.from.len().min(12)]
    );
    let name = format!("user.name={}", s.name);
    let email = format!("user.email={}", s.email);
    g(
        work,
        &[
            "-c",
            &name,
            "-c",
            &email,
            "commit",
            "--quiet",
            "--no-verify",
            "-m",
            &msg,
        ],
    )?;
    let target = format!("HEAD:refs/heads/{}", s.branch);
    g(work, &["push", "--no-verify", url, &target])?;
    let public = g(work, &["rev-parse", "HEAD"])?.trim().to_string();
    let _ = std::fs::remove_dir_all(work);
    Ok(public)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_private_names_have_a_public_twin() {
        assert_eq!(public_name("Harvest_private").as_deref(), Some("Harvest"));
        assert_eq!(public_name("harvest_PRIVATE").as_deref(), Some("harvest"));
        assert_eq!(public_name("harvest"), None);
        assert_eq!(public_name("_private"), None);
    }

    #[test]
    fn every_publish_is_the_next_major() {
        assert_eq!(next_major(&[]), "v1.0.0");
        assert_eq!(
            next_major(&["v1.0.0".into(), "v2.3.1".into(), "nightly".into(), "v10.x.0".into()]),
            "v3.0.0"
        );
    }

    #[test]
    fn the_known_open_source_licences_are_named() {
        assert_eq!(
            licence_of("Apache License\n Version 2.0, January 2004"),
            Some("Apache-2.0")
        );
        assert_eq!(
            licence_of("MIT License\n\nPermission is hereby granted, free of charge, to any person"),
            Some("MIT")
        );
        assert_eq!(licence_of("All rights reserved. Do not copy."), None);
    }

    #[test]
    fn a_diff_gives_added_lines_with_numbers() {
        let d = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,0 +4,2 @@\n+one\n+two\n--- a/gone\n+++ /dev/null\n@@ -1 +0,0 @@\n-old\n";
        assert_eq!(
            added_lines(d),
            vec![
                ("x".to_string(), 4, "one".to_string()),
                ("x".to_string(), 5, "two".to_string())
            ]
        );
    }

    /// A scratch folder removed when the test ends.
    struct Tmp(std::path::PathBuf);
    impl Tmp {
        /// Makes an empty scratch folder named for the test.
        fn new(name: &str) -> Tmp {
            let d = std::env::temp_dir().join(format!("hs-pub-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&d);
            std::fs::create_dir_all(&d).unwrap();
            Tmp(d)
        }
        /// The folder's path.
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for Tmp {
        /// Removes the folder.
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// Makes a real git repository with one commit for the tests below.
    fn repo_with(name: &str, files: &[(&str, &str)]) -> Tmp {
        let d = Tmp::new(name);
        let g = |a: &[&str]| {
            assert!(
                Command::new("git")
                    .args(a)
                    .current_dir(d.path())
                    .output()
                    .unwrap()
                    .status
                    .success(),
                "{a:?}"
            );
        };
        g(&["init", "-q", "-b", "main"]);
        for (p, t) in files {
            let f = d.path().join(p);
            if let Some(par) = f.parent() {
                std::fs::create_dir_all(par).unwrap();
            }
            std::fs::write(f, t).unwrap();
        }
        g(&["add", "-A"]);
        g(&[
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@example.com",
            "commit",
            "-q",
            "-m",
            "one",
        ]);
        d
    }

    #[test]
    fn a_planted_key_is_found_and_its_text_is_not_kept() {
        let key = format!("ghp_{}", "a1B2".repeat(9));
        let d = repo_with(
            "key",
            &[
                ("LICENSE", "MIT License\nPermission is hereby granted, free of charge"),
                ("src/a.js", &format!("const k = '{key}';\n")),
                ("ok.txt", "nothing here\n"),
            ],
        );
        let (n, hits) = scan_tree(d.path(), "HEAD", &[]).unwrap();
        assert_eq!(n, 3);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].file, "src/a.js");
        assert!(!format!("{hits:?}").contains(&key));
        assert_eq!(licence(d.path(), "HEAD").unwrap(), "MIT (LICENSE)");
        // with no remote, the whole first commit is what a push would send
        assert_eq!(scan_push(d.path(), &[]).unwrap().len(), 1);
    }

    #[test]
    fn the_snapshot_has_the_files_and_no_history() {
        let d = repo_with(
            "snap",
            &[("LICENSE", "Apache License Version 2.0"), ("a/b.txt", "hi\n")],
        );
        let out = Tmp::new("snap-out");
        let idx = d.path().join(".git").join("ds-publish-index");
        export(d.path(), "HEAD", out.path(), &idx).unwrap();
        assert_eq!(std::fs::read_to_string(out.path().join("a/b.txt")).unwrap(), "hi\n");
        assert!(!out.path().join(".git").exists());
        assert!(!idx.exists());
        // the Mission's own index still lists its files
        assert!(String::from_utf8_lossy(&git(d.path(), &["ls-files"]).unwrap()).contains("a/b.txt"));
        assert!(licence(d.path(), "HEAD").unwrap().starts_with("Apache-2.0"));
    }

    #[test]
    fn a_snapshot_goes_out_as_one_commit_and_twice_is_refused() {
        let d = repo_with(
            "push",
            &[
                ("LICENSE", "MIT License Permission is hereby granted, free of charge"),
                ("app.txt", "v1\n"),
            ],
        );
        let bare = Tmp::new("push-bare");
        assert!(Command::new("git")
            .args(["init", "-q", "--bare", "-b", "main"])
            .current_dir(bare.path())
            .output()
            .unwrap()
            .status
            .success());
        let url = format!("file://{}", bare.path().to_string_lossy().replace('\\', "/"));
        let work = Tmp::new("push-work");
        let w = work.path().join("copy");
        let sha = String::from_utf8_lossy(&git(d.path(), &["rev-parse", "HEAD"]).unwrap())
            .trim()
            .to_string();
        let s = Snap {
            version: "v1.0.0",
            from: &sha,
            name: "t",
            email: "t@example.com",
            branch: "main",
        };
        let public = push_snapshot(d.path(), &sha, &w, &url, None, &s).unwrap();
        let log = String::from_utf8_lossy(&git(bare.path(), &["log", "--format=%H %s", "main"]).unwrap()).to_string();
        assert_eq!(log.lines().count(), 1);
        assert!(log.starts_with(&public) && log.contains("Release v1.0.0"));
        assert!(
            push_snapshot(d.path(), &sha, &w, &url, None, &Snap { version: "v2.0.0", ..s })
                .unwrap_err()
                .contains("nothing changed")
        );
    }
}

//! Encrypted snapshots of the three latest distinct Mission releases.
//! Flow: resolve local release refs, stream exported trees to sealed storage, verify and rotate.
//! Works with: backup.rs, mission_care.rs, GitLite and the Data view.
use super::*;
use std::process::{Command, Stdio};

/// Bound storage independently of manual and pre-change backups.
const RELEASE_LIMIT: usize = 3;

/// Call local Git without opening credential prompts or fetching missing objects.
fn local_git(dir: &Path) -> Command {
    let mut command = Command::new("git");
    command
        .current_dir(dir)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_NO_REPLACE_OBJECTS", "1")
        .stdin(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command
}

/// Only accept full object IDs from the Mission's own refs.
fn valid_sha(s: &str) -> bool {
    matches!(s.len(), 40 | 64) && s.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Read the newest distinct commits in release order. Ignore branches and unrelated tags.
pub fn targets(ws: &Workspace, id: &str) -> Result<Vec<(String, String)>, String> {
    let dir = crate::missions::dir_of(ws, id)?;
    if !dir.join(".git").symlink_metadata().is_ok_and(|m| m.is_dir()) {
        return Ok(vec![]);
    }
    let output = local_git(&dir)
        .args([
            "for-each-ref",
            "--sort=-version:refname",
            "--sort=-creatordate",
            "--count=100",
            "--format=%(refname) %(objecttype) %(objectname) %(*objecttype) %(*objectname)",
            "refs/dreamsuite/local/",
            &format!("refs/tags/{id}-v*"),
            "refs/tags/v[0-9]*",
        ])
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err("Cannot read local release references.".into());
    }
    let mut result: Vec<(String, String)> = Vec::new();
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        let words = line.split_whitespace().collect::<Vec<_>>();
        let (reference, sha) = match words.as_slice() {
            [r, "commit", s] | [r, "tag", _, "commit", s] if valid_sha(s) => (*r, *s),
            _ => continue,
        };
        let label = if let Some(number) = reference.strip_prefix("refs/dreamsuite/local/") {
            if number.len() != 9 || !number.bytes().all(|c| c.is_ascii_digit()) {
                continue;
            }
            format!("GitLite {}", number.trim_start_matches('0'))
        } else {
            let Some(tag) = reference.strip_prefix("refs/tags/") else {
                continue;
            };
            let Some(v) = tag.strip_prefix(&format!("{id}-v")).or_else(|| tag.strip_prefix('v')) else {
                continue;
            };
            if v.split('.').count() != 3
                || !v
                    .split('.')
                    .all(|n| !n.is_empty() && n.len() <= 9 && n.bytes().all(|c| c.is_ascii_digit()))
            {
                continue;
            }
            tag.to_string()
        };
        if !result.iter().any(|(_, s)| s == sha) {
            result.push((label, sha.to_owned()));
        }
        if result.len() == RELEASE_LIMIT {
            break;
        }
    }
    Ok(result)
}

/// Verify a sealed export in memory, keeping only file hashes and names.
fn inventory(file: &Path, key: &[u8; 32]) -> Result<(BTreeMap<String, String>, u64), String> {
    let input = fs::File::open(file).map_err(|e| e.to_string())?;
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(Opener::new(
        std::io::BufReader::new(input),
        key,
    )?));
    let mut sums = BTreeMap::new();
    let mut size = 0;
    for item in tar.entries().map_err(|e| e.to_string())? {
        let mut item = item.map_err(|e| e.to_string())?;
        let path = item.path().map_err(|e| e.to_string())?.into_owned();
        if !path.components().all(|c| matches!(c, Component::Normal(_))) {
            return Err("Unsafe export path.".into());
        }
        if item.header().entry_type().is_dir() {
            continue;
        }
        if !item.header().entry_type().is_file() || sums.len() >= MAX_FILES {
            return Err("Unsupported release export.".into());
        }
        let name = path.to_str().ok_or("Unsupported release filename.")?.replace('\\', "/");
        let mut h = Sha256::new();
        let mut buf = [0u8; 16384];
        loop {
            let n = item.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            size += n as u64;
            if size > MAX_BYTES {
                return Err("Release is too large.".into());
            }
            h.update(&buf[..n]);
        }
        if sums.insert(name, format!("{:x}", h.finalize())).is_some() {
            return Err("Duplicate release file.".into());
        }
    }
    if sums.is_empty() {
        return Err("The release has no exportable files.".into());
    }
    std::io::copy(&mut tar.into_inner(), &mut std::io::sink()).map_err(|e| e.to_string())?;
    Ok((sums, size))
}

/// Stream Git's release export directly into the sealed archive without staging plaintext.
fn export(src: &Path, file: &Path, sha: &str, key: &[u8; 32]) -> Result<(), String> {
    let out = fs::File::create_new(file).map_err(|e| e.to_string())?;
    let mut gz = flate2::write::GzEncoder::new(
        Sealer::new(std::io::BufWriter::new(out), key)?,
        flate2::Compression::fast(),
    );
    let mut child = local_git(src)
        .args(["archive", "--format=tar", &format!("{sha}^{{tree}}")])
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let limit = MAX_BYTES + MAX_FILES as u64 * 2048;
    let copied = std::io::copy(
        &mut child.stdout.take().ok_or("Missing export stream.")?.take(limit),
        &mut gz,
    );
    if !matches!(copied, Ok(n) if n < limit) {
        let _ = child.kill();
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    if !status.success() || copied.map_err(|e| e.to_string())? >= limit {
        return Err("Cannot finish the release export.".into());
    }
    gz.finish()
        .map_err(|e| e.to_string())?
        .finish()?
        .into_inner()
        .map_err(|e| e.to_string())?
        .sync_all()
        .map_err(|e| e.to_string())
}

/// Save a replacement before pruning only this routine's oldest generated files.
pub fn capture(ws: &Workspace, id: &str, key: &[u8; 32]) -> Result<usize, String> {
    let _lock = writer()?;
    let desired = targets(ws, id)?;
    let src = crate::missions::dir_of(ws, id)?;
    let dir = folder(ws, id)?;
    let mut records = list(ws, id)?;
    let mut made = 0;
    for (label, sha) in desired.iter().rev() {
        let name = format!("release-{sha}.tar.gz.sealed");
        let sums_path = dir.join(format!("{name}.sums"));
        if records.iter().any(|e| e.name == name) && sums_path.is_file() {
            continue;
        }
        // These names derive only from a validated Git object ID. Clear interrupted exports before retry.
        let part = crate::under_no_link(&dir, &[&format!(".{name}.partial")])?;
        let target = crate::under_no_link(&dir, &[&name])?;
        crate::under_no_link(&dir, &[&format!("{name}.sums")])?;
        for path in [&part, &sums_path] {
            if path.is_file() {
                fs::remove_file(path).map_err(|e| e.to_string())?;
            }
        }
        let result = (|| {
            export(&src, &part, sha, key)?;
            let (sums, bytes) = inventory(&part, key)?;
            let json = serde_json::to_vec(&sums).map_err(|e| e.to_string())?;
            if json.len() > 64 * 1024 * 1024 {
                return Err("The release file list exceeds the restore limit.".into());
            }
            let data = seal_bytes(&json, key)?;
            let mut sum_file = fs::File::create_new(&sums_path).map_err(|e| e.to_string())?;
            sum_file
                .write_all(&data)
                .and_then(|_| sum_file.sync_all())
                .map_err(|e| e.to_string())?;
            fs::rename(&part, target).map_err(|e| e.to_string())?;
            let entry = Entry {
                name: name.clone(),
                release: label.clone(),
                at: now(),
                files: sums.len(),
                bytes,
                tested_at: 0,
                test_ok: None,
                test_note: String::new(),
                sealed: true,
            };
            records.retain(|e| e.name != name);
            records.insert(0, entry);
            let mut removed = Vec::new();
            while records.iter().filter(|e| !e.release.is_empty()).count() > RELEASE_LIMIT {
                let index = records
                    .iter()
                    .rposition(|e| {
                        !e.release.is_empty()
                            && !desired
                                .iter()
                                .any(|(_, s)| e.name == format!("release-{s}.tar.gz.sealed"))
                    })
                    .ok_or("Release rotation failed.")?;
                removed.push(records.remove(index));
            }
            save(&dir, &records)?;
            for old in removed {
                if old
                    .name
                    .strip_prefix("release-")
                    .and_then(|n| n.strip_suffix(".tar.gz.sealed"))
                    .is_some_and(valid_sha)
                {
                    for path in [dir.join(&old.name), dir.join(format!("{}.sums", old.name))] {
                        fs::remove_file(path).map_err(|e| e.to_string())?;
                    }
                }
            }
            Ok::<(), String>(())
        })();
        if result.is_err() {
            let _ = fs::remove_file(&part);
        }
        result?;
        made += 1;
    }
    Ok(made)
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn release_snapshots_keep_three_real_versions_and_leave_manual_recovery_alone() {
        let d = std::env::temp_dir().join(format!("ds-release-backup-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let ws = Workspace::open(&d).unwrap();
        crate::missions::create(&ws, "Lab", "x", "", "blank").unwrap();
        let dir = d.join("projects/lab");
        let git = |args: &[&str]| crate::crew::git(&dir, args).unwrap();
        git(&["init", "-b", "main"]);
        git(&["config", "user.name", "Tester"]);
        git(&["config", "user.email", "test@example.invalid"]);
        let key = [9; 32];
        let manual = make(&ws, "lab", &key).unwrap();
        for i in 1..=4 {
            fs::write(dir.join("version.txt"), i.to_string()).unwrap();
            git(&["add", "version.txt"]);
            git(&["commit", "-m", "snapshot"]);
            git(&["tag", &format!("lab-v1.0.{i}")]);
            fs::write(dir.join("version.txt"), "unsaved").unwrap();
            assert_eq!(capture(&ws, "lab", &key).unwrap(), 1);
            assert_eq!(capture(&ws, "lab", &key).unwrap(), 0);
        }
        assert_eq!(
            fs::read_dir(d.join("backups/lab"))
                .unwrap()
                .flatten()
                .filter(|e| e.file_name().to_string_lossy().starts_with("release-"))
                .count(),
            6
        );
        let all = list(&ws, "lab").unwrap();
        assert_eq!(all.len(), 4);
        assert!(all.iter().any(|e| e.name == manual.name));
        assert!(!all.iter().any(|e| e.release == "lab-v1.0.1"));
        let last = all.iter().find(|e| e.release == "lab-v1.0.4").unwrap();
        assert!(last.sealed);
        assert!(test(&ws, "lab", &last.name, Some(&key)).unwrap().test_ok.unwrap());
        let recovered = restore(&ws, "lab", &last.name, Some(&key)).unwrap();
        assert_eq!(
            fs::read_to_string(Path::new(&recovered).join("version.txt")).unwrap(),
            "4"
        );
        assert_eq!(fs::read_to_string(dir.join("version.txt")).unwrap(), "unsaved");
        git(&["update-ref", "refs/dreamsuite/local/000000001", "HEAD"]);
        assert_eq!(capture(&ws, "lab", &key).unwrap(), 0);
        let _ = fs::remove_dir_all(d);
    }
}

//! Move to a new PC: one sealed file carries the key vault (still sealed by its own passphrase), the portable settings,
//! the audit log, the 2FA record and the newest sealed backup of every Mission. The whole file is sealed again under a
//! move passphrase the owner types for this move (Argon2id, then AES-256-GCM in 64 KiB chunks, backup.rs Sealer), so a
//! copy on a USB stick or in a cloud folder shows nothing.
//! Flow: lib.rs move_export makes fresh backups, calls `pack`; on the new PC, lib.rs move_import (fresh install only:
//! refused when a vault exists) calls `unpack` into the app data folder and moved-in/<id>/, then move_missions_in
//! brings each Mission into projects/<id> once the vault is open (backup.rs move_in).
//! Works with: src-tauri/src/backup.rs (Sealer, Opener, move_in), src-tauri/src/vault.rs (derive, KDF),
//! src-tauri/src/place.rs (Settings), src-tauri/src/lib.rs, ui/app-machine.js (Settings, Move to a new PC).

use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path};

/// The first bytes of a move file; the 16-byte salt follows.
const MAGIC: &[u8; 8] = b"DSMOVE1\n";
/// The app files a move carries, by name in the app data folder.
pub const APP_FILES: [&str; 4] = ["vault.json", "settings.json", "key-audit.jsonl", "2fa-record.jsonl"];
/// The most a move file may unpack to, so a damaged or hostile file cannot fill the drive.
const MAX_BYTES: u64 = 64 * 1024 * 1024 * 1024;
/// The shortest move passphrase.
pub const PASS_MIN: usize = 12;

/// Checks the move passphrase: 12 to 256 characters, typed the same twice.
pub fn pass_ok(pass: &str, again: &str) -> Result<(), String> {
    let n = pass.chars().count();
    if !(PASS_MIN..=256).contains(&n) {
        return Err(format!("Make the move passphrase {PASS_MIN} to 256 characters."));
    }
    if pass != again {
        return Err("The two move passphrases are not the same.".into());
    }
    Ok(())
}

/// Settings that belong to one PC are dropped, and the loosenings are turned back off, so the new PC starts tight:
/// agent folders, window places, the copy folder, waiting updates, line status while locked and the
/// runner restart. The workspace is kept only as a suggestion: the new PC asks again if it is missing.
pub fn portable(mut s: crate::place::Settings) -> crate::place::Settings {
    s.agent_dirs.clear();
    s.windows.clear();
    s.backup_mirror = None;
    s.backup_mirror_note.clear();
    s.backup_mirror_at = 0;
    s.app_update_waiting = None;
    s.line_locked = false;
    s.runner_auto = false;
    s.tools = None;
    s.memory_request = None;
    s.local_memory = None;
    s.managed_memory = None;
    s.mission = None;
    s
}

/// Writes the move file: the header and salt, then one sealed tar of `app` (name, bytes) and each Mission's staged
/// backup folder (id, folder holding exactly the backup, its list and its one-entry record).
pub fn pack(
    out: &Path,
    pass: &str,
    app: &[(String, Vec<u8>)],
    missions: &[(String, std::path::PathBuf)],
) -> Result<u64, String> {
    let mut salt = [0u8; 16];
    getrandom::fill(&mut salt).map_err(|e| format!("no randomness: {e}"))?;
    let key = crate::vault::derive(pass, &salt, crate::vault::KDF)?;
    let part = out.with_extension("partial");
    let res = (|| -> Result<u64, String> {
        let mut f = std::io::BufWriter::new(
            fs::File::create(&part).map_err(|e| format!("cannot write {}: {e}", part.display()))?,
        );
        f.write_all(MAGIC)
            .and_then(|_| f.write_all(&salt))
            .map_err(|e| e.to_string())?;
        let mut tar = tar::Builder::new(crate::backup::Sealer::new(f, &key)?);
        let mut bytes = 0u64;
        for (name, b) in app {
            let mut h = tar::Header::new_gnu();
            h.set_size(b.len() as u64);
            h.set_mode(0o600);
            h.set_cksum();
            tar.append_data(&mut h, format!("app/{name}"), b.as_slice())
                .map_err(|e| format!("cannot add {name}: {e}"))?;
            bytes += b.len() as u64;
        }
        for (id, dir) in missions {
            for e in fs::read_dir(dir).map_err(|e| e.to_string())?.flatten() {
                if !e.file_type().map(|t| t.is_file()).unwrap_or(false) {
                    continue;
                }
                let name = e.file_name().to_string_lossy().to_string();
                bytes += e.metadata().map(|m| m.len()).unwrap_or(0);
                tar.append_path_with_name(e.path(), format!("missions/{id}/{name}"))
                    .map_err(|err| format!("cannot add {id}: {err}"))?;
            }
        }
        let sealer = tar
            .into_inner()
            .map_err(|e| format!("cannot finish the move file: {e}"))?;
        sealer
            .finish()?
            .into_inner()
            .map_err(|e| format!("cannot finish the move file: {e}"))?
            .sync_all()
            .map_err(|e| e.to_string())?;
        Ok(bytes)
    })();
    match res {
        Ok(n) => {
            fs::rename(&part, out).map_err(|e| format!("cannot finish the move file: {e}"))?;
            Ok(n)
        }
        Err(e) => {
            let _ = fs::remove_file(&part);
            Err(e)
        }
    }
}

/// What a move file held, once unpacked: the app files (name, bytes) and the Missions' ids now staged.
pub struct Unpacked {
    pub app: Vec<(String, Vec<u8>)>,
    pub missions: Vec<String>,
}

/// Opens a move file with the move passphrase. App files come back in memory (only the four known names, 64 MB each at
/// most); Mission files go into `stage/<id>/` (ids checked, plain names only, no links, no folders inside). A wrong
/// passphrase or any change to the file fails before anything is kept.
pub fn unpack(file: &Path, pass: &str, stage: &Path) -> Result<Unpacked, String> {
    let mut f = std::io::BufReader::new(fs::File::open(file).map_err(|e| format!("cannot open the move file: {e}"))?);
    let mut head = [0u8; 24];
    f.read_exact(&mut head)
        .map_err(|_| "this is not a DreamSuite move file")?;
    if &head[..8] != MAGIC {
        return Err("this is not a DreamSuite move file".into());
    }
    let mut salt = [0u8; 16];
    salt.copy_from_slice(&head[8..]);
    let key = crate::vault::derive(pass, &salt, crate::vault::KDF)?;
    if stage.exists() {
        fs::remove_dir_all(stage).map_err(|e| format!("cannot clear the old move-in folder: {e}"))?;
    }
    fs::create_dir_all(stage).map_err(|e| e.to_string())?;
    let res = (|| -> Result<Unpacked, String> {
        let mut ar = tar::Archive::new(crate::backup::Opener::new(f, &key)?);
        let (mut app, mut missions, mut bytes) = (Vec::new(), Vec::<String>::new(), 0u64);
        let bad = |why: &str| format!("the move file is damaged or was made with another passphrase ({why})");
        for entry in ar.entries().map_err(|_| bad("read"))? {
            let mut entry = entry.map_err(|_| bad("read"))?;
            if !entry.header().entry_type().is_file() {
                return Err(bad("not a plain file"));
            }
            let path = entry.path().map_err(|_| bad("name"))?.into_owned();
            let parts: Vec<String> = path
                .components()
                .map(|c| match c {
                    Component::Normal(x) => Ok(x.to_string_lossy().to_string()),
                    _ => Err(bad("unsafe name")),
                })
                .collect::<Result<_, _>>()?;
            let size = entry.header().size().unwrap_or(u64::MAX);
            bytes = bytes.saturating_add(size);
            if bytes > MAX_BYTES {
                return Err(bad("too large"));
            }
            match parts.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
                ["app", name] if APP_FILES.contains(name) && size <= 64 * 1024 * 1024 => {
                    let mut b = Vec::new();
                    entry.read_to_end(&mut b).map_err(|_| bad("read"))?;
                    app.push((name.to_string(), b));
                }
                ["missions", id, name] if crate::missions::valid_id(id) && !name.starts_with('.') => {
                    let d = stage.join(id);
                    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
                    let mut w = fs::OpenOptions::new()
                        .write(true)
                        .create_new(true)
                        .open(d.join(name))
                        .map_err(|e| format!("cannot stage {id}: {e}"))?;
                    std::io::copy(&mut entry, &mut w).map_err(|_| bad("read"))?;
                    if !missions.iter().any(|m| m == id) {
                        missions.push(id.to_string());
                    }
                }
                _ => return Err(bad("unexpected file")),
            }
        }
        Ok(Unpacked { app, missions })
    })();
    if res.is_err() {
        let _ = fs::remove_dir_all(stage);
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A Mission moves to a "new PC": pack, unpack with the right passphrase, bring it in with the backup key; a
    /// wrong passphrase or a changed byte opens nothing; settings that loosen security come back off.
    #[test]
    fn a_mission_moves_whole_and_a_wrong_passphrase_opens_nothing() {
        let d = std::env::temp_dir().join(format!("hs-move-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let ws = crate::workspace::Workspace::open(&d.join("old")).unwrap();
        crate::missions::create(&ws, "Lab", "x", "", "blank").unwrap();
        let key = [9u8; 32];
        let e = crate::backup::make(&ws, "lab", &key).unwrap();
        let stage = d.join("stage-out/lab");
        fs::create_dir_all(&stage).unwrap();
        let bk = crate::backup::folder_of(&ws, "lab").unwrap();
        for f in [e.name.clone(), format!("{}.sums", e.name)] {
            fs::copy(bk.join(&f), stage.join(&f)).unwrap();
        }
        fs::write(
            stage.join(crate::backup::RECORD_NAME),
            serde_json::to_string(&vec![e.clone()]).unwrap(),
        )
        .unwrap();
        let out = d.join("move.dsmove");
        pack(
            &out,
            "correct horse battery",
            &[("vault.json".into(), b"{\"sealed\":1}".to_vec())],
            &[("lab".into(), stage.clone())],
        )
        .unwrap();
        let raw = fs::read(&out).unwrap();
        assert!(
            !raw.windows(4).any(|w| w == b"lab/"),
            "names are not readable in the file"
        );

        assert!(unpack(&out, "wrong passphrase!!", &d.join("in")).is_err());
        assert!(!d.join("in").exists(), "a failed open keeps nothing");
        let mut bent = raw.clone();
        let i = bent.len() - 40;
        bent[i] ^= 1;
        fs::write(d.join("bent.dsmove"), &bent).unwrap();
        assert!(unpack(&d.join("bent.dsmove"), "correct horse battery", &d.join("in")).is_err());

        let u = unpack(&out, "correct horse battery", &d.join("in")).unwrap();
        assert_eq!(u.app, vec![("vault.json".to_string(), b"{\"sealed\":1}".to_vec())]);
        assert_eq!(u.missions, vec!["lab".to_string()]);
        let ws2 = crate::workspace::Workspace::open(&d.join("new")).unwrap();
        let n = crate::backup::move_in(&ws2, "lab", &d.join("in/lab"), &key).unwrap();
        assert!(n > 0 && d.join("new/projects/lab/MISSION.md").is_file());
        assert!(
            crate::backup::move_in(&ws2, "lab", &d.join("in/lab"), &key).is_err(),
            "never over an existing Mission"
        );
        assert_eq!(crate::backup::list(&ws2, "lab").unwrap().len(), 1);

        let s = crate::place::Settings {
            line_locked: true,
            runner_auto: true,
            backup_mirror: Some(d.clone()),
            ..Default::default()
        };
        let p = portable(s);
        assert!(!p.line_locked && !p.runner_auto && p.backup_mirror.is_none());
        assert!(
            pass_ok("short", "short").is_err()
                && pass_ok("long enough pass", "long enough pasS").is_err()
                && pass_ok("long enough pass", "long enough pass").is_ok()
        );
        let _ = fs::remove_dir_all(&d);
    }
}

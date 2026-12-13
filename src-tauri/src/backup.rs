//! Backups per mission (Missions plan step 5, approved by Goliath 2026-12-13): `backups/<mission-id>/` in the
//! workspace holds dated tar.gz copies of the mission folder, each with a list of every file's SHA-256, and a small
//! record of when each was made and last test-restored. A test restore unpacks a backup into a scratch folder beside
//! it, checks every file against its list (nothing missing, nothing extra), then removes the scratch folder. A real
//! restore never overwrites: it unpacks into `quarantine/restored/<mission-id>-<time>/` for the owner to copy back.
//! Flow: lib.rs backup_view/backup_make/backup_test/backup_restore call here inside spawn_blocking; ui/data.js draws.
//! Works with: missions.rs (dir_of), workspace.rs (the backups and quarantine folders), lib.rs, ui/data.js.

use crate::workspace::Workspace;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

/// Folders left out of a backup: they are rebuilt from the project's own files (packages, build output).
pub const SKIP: [&str; 4] = ["node_modules", "target", "dist", ".harness-local"];
/// The most a backup may hold, so a stray huge folder cannot fill the drive.
const MAX_BYTES: u64 = 4 * 1024 * 1024 * 1024;
const MAX_FILES: usize = 200_000;
/// How many backups each mission keeps; the oldest goes when a new one is made.
pub const KEEP: usize = 5;
const RECORD: &str = "backups.json";

/// One backup of a mission, as its record and the page show it.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Entry {
    pub name: String,
    pub at: u64,
    pub files: usize,
    pub bytes: u64,
    #[serde(default)]
    pub tested_at: u64,
    #[serde(default)]
    pub test_ok: Option<bool>,
    #[serde(default)]
    pub test_note: String,
}

/// The time now, in seconds since 1970 (UTC).
fn now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

/// A sortable stamp for file names: seconds since 1970, zero padded.
fn stamp(t: u64) -> String { format!("{t:012}") }

/// The mission's backup folder, made when missing.
fn folder(ws: &Workspace, id: &str) -> Result<PathBuf, String> {
    crate::missions::dir_of(ws, id)?;
    let d = ws.resolve("backups")?.join(id);
    fs::create_dir_all(&d).map_err(|e| format!("cannot make the backup folder: {e}"))?;
    Ok(d)
}

/// Reads a mission's backup record; missing or unreadable means none.
pub fn list(ws: &Workspace, id: &str) -> Result<Vec<Entry>, String> {
    let f = folder(ws, id)?.join(RECORD);
    let ok = fs::symlink_metadata(&f).map(|m| m.is_file() && m.len() < 1024 * 1024).unwrap_or(false);
    let mut v: Vec<Entry> = if ok { fs::read_to_string(&f).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() } else { vec![] };
    v.retain(|e| folder(ws, id).map(|d| d.join(&e.name).is_file()).unwrap_or(false));
    v.sort_by(|a, b| b.at.cmp(&a.at));
    Ok(v)
}

/// Writes the record through a temp file and a rename.
fn save(dir: &Path, v: &[Entry]) -> Result<(), String> {
    let tmp = dir.join(".backups.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(v).map_err(|e| e.to_string())?).map_err(|e| format!("cannot save the backup record: {e}"))?;
    fs::rename(&tmp, dir.join(RECORD)).map_err(|e| format!("cannot save the backup record: {e}"))
}

/// The SHA-256 of a file, in lower-case hex.
fn sha_file(p: &Path) -> Result<String, String> {
    let mut f = fs::File::open(p).map_err(|e| format!("cannot read {}: {e}", p.display()))?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).map_err(|e| format!("cannot read {}: {e}", p.display()))?;
        if n == 0 { break; }
        h.update(&buf[..n]);
    }
    Ok(format!("{:x}", h.finalize()))
}

/// Every plain file under the mission, relative and with forward slashes; links are left out and the skip list too.
fn walk(dir: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for e in fs::read_dir(&d).map_err(|e| format!("cannot read {}: {e}", d.display()))? {
            let e = e.map_err(|e| e.to_string())?;
            let t = e.file_type().map_err(|e| e.to_string())?;
            let p = e.path();
            if t.is_symlink() { continue; }
            if t.is_dir() {
                if SKIP.iter().any(|s| e.file_name() == *s) { continue; }
                stack.push(p);
            } else if t.is_file() {
                out.push(p.strip_prefix(dir).map_err(|e| e.to_string())?.to_string_lossy().replace('\\', "/"));
                if out.len() > MAX_FILES { return Err(format!("the mission has more than {MAX_FILES} files; nothing was backed up")); }
            }
        }
    }
    out.sort();
    Ok(out)
}

/// Makes a dated backup of the mission folder: the files go into a tar.gz and their hashes into a list beside it.
/// A failed backup leaves nothing half made. Keeps the newest KEEP.
pub fn make(ws: &Workspace, id: &str) -> Result<Entry, String> {
    let src = crate::missions::dir_of(ws, id)?;
    let dir = folder(ws, id)?;
    let t = now();
    let name = format!("{id}-{}.tar.gz", stamp(t));
    let part = dir.join(format!(".{name}.partial"));
    let files = walk(&src)?;
    let res = (|| -> Result<(BTreeMap<String, String>, u64), String> {
        let gz = flate2::write::GzEncoder::new(fs::File::create(&part).map_err(|e| format!("cannot write the backup: {e}"))?, flate2::Compression::default());
        let mut tar = tar::Builder::new(gz);
        let mut sums = BTreeMap::new();
        let mut bytes = 0u64;
        for rel in &files {
            let p = src.join(rel);
            bytes += fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
            if bytes > MAX_BYTES { return Err("the mission is larger than 4 GB; nothing was backed up".into()); }
            sums.insert(rel.clone(), sha_file(&p)?);
            tar.append_path_with_name(&p, rel).map_err(|e| format!("cannot add {rel} to the backup: {e}"))?;
        }
        tar.into_inner().and_then(|g| g.finish()).map_err(|e| format!("cannot finish the backup: {e}"))?;
        Ok((sums, bytes))
    })();
    let (sums, bytes) = match res { Ok(x) => x, Err(e) => { let _ = fs::remove_file(&part); return Err(e); } };
    fs::write(dir.join(format!("{name}.sums.json")), serde_json::to_string(&sums).map_err(|e| e.to_string())?).map_err(|e| format!("cannot write the file list: {e}"))?;
    fs::rename(&part, dir.join(&name)).map_err(|e| format!("cannot move the backup into place: {e}"))?;
    let entry = Entry { name: name.clone(), at: t, files: files.len(), bytes, tested_at: 0, test_ok: None, test_note: String::new() };
    let mut v = list(ws, id)?;
    v.retain(|e| e.name != name);
    v.insert(0, entry.clone());
    for old in v.split_off(KEEP.min(v.len())) {
        let _ = fs::remove_file(dir.join(&old.name));
        let _ = fs::remove_file(dir.join(format!("{}.sums.json", old.name)));
    }
    save(&dir, &v)?;
    Ok(entry)
}

/// Unpacks a backup into `dest` (which must not exist): plain files and folders only, no link, device, absolute path
/// or `..`, within the size caps. Returns the relative names written.
fn unpack(archive: &Path, dest: &Path) -> Result<Vec<String>, String> {
    if dest.exists() { return Err("the restore folder already exists".into()); }
    fs::create_dir_all(dest).map_err(|e| format!("cannot make {}: {e}", dest.display()))?;
    let f = fs::File::open(archive).map_err(|e| format!("cannot open the backup: {e}"))?;
    let mut ar = tar::Archive::new(flate2::read::GzDecoder::new(f));
    let (mut names, mut bytes) = (Vec::new(), 0u64);
    for entry in ar.entries().map_err(|e| format!("the backup cannot be read: {e}"))? {
        let mut entry = entry.map_err(|e| format!("the backup cannot be read: {e}"))?;
        let kind = entry.header().entry_type();
        let path = entry.path().map_err(|e| format!("a name in the backup cannot be read: {e}"))?.into_owned();
        if !path.components().all(|c| matches!(c, Component::Normal(_))) { return Err(format!("the backup names an unsafe path: {}", path.display())); }
        let out = dest.join(&path);
        if kind.is_dir() { fs::create_dir_all(&out).map_err(|e| e.to_string())?; continue; }
        if !kind.is_file() { return Err(format!("the backup holds a link or special file: {}", path.display())); }
        bytes += entry.header().size().unwrap_or(0);
        if names.len() >= MAX_FILES || bytes > MAX_BYTES { return Err("the backup is too large".into()); }
        if let Some(d) = out.parent() { fs::create_dir_all(d).map_err(|e| e.to_string())?; }
        let mut w = fs::OpenOptions::new().write(true).create_new(true).open(&out).map_err(|e| format!("cannot write {}: {e}", path.display()))?;
        std::io::copy(&mut entry, &mut w).map_err(|e| format!("cannot write {}: {e}", path.display()))?;
        names.push(path.to_string_lossy().replace('\\', "/"));
    }
    Ok(names)
}

/// Checks that a backup is one this mission's record lists, by name only.
fn known(ws: &Workspace, id: &str, name: &str) -> Result<(PathBuf, Entry), String> {
    let e = list(ws, id)?.into_iter().find(|e| e.name == name).ok_or("that backup is not on this mission's list")?;
    Ok((folder(ws, id)?, e))
}

/// Unpacks every file of `name` into `dest` and checks each against the backup's file list: same names, same hashes.
fn unpack_checked(dir: &Path, name: &str, dest: &Path) -> Result<usize, String> {
    let sums: BTreeMap<String, String> = fs::read_to_string(dir.join(format!("{name}.sums.json"))).ok()
        .and_then(|t| serde_json::from_str(&t).ok()).ok_or("the backup's file list is missing")?;
    let names = unpack(&dir.join(name), dest)?;
    if names.len() != sums.len() { return Err(format!("the backup holds {} files but its list names {}", names.len(), sums.len())); }
    for n in &names {
        let want = sums.get(n).ok_or_else(|| format!("{n} is in the backup but not in its list"))?;
        if &sha_file(&dest.join(n))? != want { return Err(format!("{n} does not match its hash")); }
    }
    Ok(names.len())
}

/// Test-restores a backup into a scratch folder, checks every file, removes the folder and records the result.
pub fn test(ws: &Workspace, id: &str, name: &str) -> Result<Entry, String> {
    let (dir, _) = known(ws, id, name)?;
    let scratch = dir.join(format!(".restore-test-{}", stamp(now())));
    let res = unpack_checked(&dir, name, &scratch);
    let _ = fs::remove_dir_all(&scratch);
    let mut v = list(ws, id)?;
    let e = v.iter_mut().find(|e| e.name == name).ok_or("that backup is not on this mission's list")?;
    e.tested_at = now();
    e.test_ok = Some(res.is_ok());
    e.test_note = match &res { Ok(n) => format!("all {n} files came back and match"), Err(err) => err.clone() };
    let out = e.clone();
    save(&dir, &v)?;
    Ok(out)
}

/// Restores a backup without overwriting anything: into `quarantine/restored/<id>-<time>/`, checked file by file.
/// Returns the folder, for the owner to copy back what they need.
pub fn restore(ws: &Workspace, id: &str, name: &str) -> Result<String, String> {
    let (dir, _) = known(ws, id, name)?;
    let dest = ws.resolve("quarantine")?.join("restored").join(format!("{id}-{}", stamp(now())));
    if let Err(e) = unpack_checked(&dir, name, &dest) { let _ = fs::remove_dir_all(&dest); return Err(e); }
    Ok(dest.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_backup_test_restores_file_for_file_and_restore_never_overwrites() {
        let d = std::env::temp_dir().join(format!("hs-bk-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let ws = Workspace::open(&d).unwrap();
        crate::missions::create(&ws, "Lab", "x", "", "blank").unwrap();
        let m = d.join("projects/lab");
        fs::create_dir_all(m.join("node_modules/x")).unwrap();
        fs::write(m.join("node_modules/x/big.js"), "skip me").unwrap();
        fs::write(m.join("src.txt"), "hello").unwrap();
        let e = make(&ws, "lab").unwrap();
        assert!(e.files > 3);
        let sums = fs::read_to_string(d.join("backups/lab").join(format!("{}.sums.json", e.name))).unwrap();
        assert!(sums.contains("src.txt") && !sums.contains("node_modules"));
        let t = test(&ws, "lab", &e.name).unwrap();
        assert_eq!(t.test_ok, Some(true), "{}", t.test_note);
        assert!(!fs::read_dir(d.join("backups/lab")).unwrap().flatten().any(|x| x.file_name().to_string_lossy().starts_with(".restore-test")));
        let r = restore(&ws, "lab", &e.name).unwrap();
        assert_eq!(fs::read_to_string(Path::new(&r).join("src.txt")).unwrap(), "hello");
        assert_eq!(fs::read_to_string(m.join("src.txt")).unwrap(), "hello", "the mission itself is untouched");
        // A changed list is caught by the test restore.
        fs::write(d.join("backups/lab").join(format!("{}.sums.json", e.name)), sums.replace("src.txt", "other.txt")).unwrap();
        assert_eq!(test(&ws, "lab", &e.name).unwrap().test_ok, Some(false));
        assert!(test(&ws, "lab", "../x.tar.gz").is_err());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn only_the_newest_five_are_kept() {
        let d = std::env::temp_dir().join(format!("hs-bk5-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let ws = Workspace::open(&d).unwrap();
        crate::missions::create(&ws, "Lab", "x", "", "blank").unwrap();
        let mut names = vec![];
        for i in 0..7 {
            // Names carry the second, so each backup waits for a new one.
            if i > 0 { std::thread::sleep(std::time::Duration::from_millis(1050)); }
            names.push(make(&ws, "lab").unwrap().name);
        }
        let l = list(&ws, "lab").unwrap();
        assert_eq!(l.len(), KEEP);
        assert_eq!(l[0].name, names[6]);
        assert!(!d.join("backups/lab").join(&names[0]).exists());
        let _ = fs::remove_dir_all(&d);
    }
}

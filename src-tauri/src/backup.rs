//! Backups per mission: `backups/<mission-id>/` in the workspace holds dated tar.gz copies of the mission folder, each
//! with a list of every file's SHA-256, and a small record of when each was made and last test-restored. A test restore
//! unpacks a backup into a scratch folder beside it, checks every file against its list (nothing missing, nothing
//! extra), then removes the scratch folder. A real restore never overwrites: it unpacks into
//! `quarantine/restored/<mission-id>-<time>/` for the owner to copy back. Sealed: a new backup and its file list are
//! sealed with AES-256-GCM in 64 KiB chunks (the STREAM layout: a random 7 byte prefix, a chunk counter and a
//! last-chunk flag in every nonce, so a cut, swapped or reordered chunk fails), under a random backup key kept inside
//! the vault (vault.rs backup_key). So a backup needs the vault open, and a copy of the backups folder alone shows
//! neither file names nor contents. Backups made before this stay readable as they are.
//! Flow: lib.rs backup_view/backup_make/backup_test/backup_restore call here inside spawn_blocking; ui/data.js draws.
//! Works with: missions.rs (dir_of), workspace.rs (the backups and quarantine folders), lib.rs, ui/data.js.

use crate::workspace::Workspace;
#[path = "release_backup.rs"]
pub mod release;

/// Serialize changes to the backup catalog and files within the application.
static WRITE: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Never run a second catalog writer after a panic.
fn writer() -> Result<std::sync::MutexGuard<'static, ()>, String> {
    WRITE
        .lock()
        .map_err(|_| "Restart DreamSuite before changing backups.".into())
}

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

/// Folders left out of a backup: they are rebuilt from the project's own files (packages, build output).
pub const SKIP: [&str; 4] = ["node_modules", "target", "dist", ".harness-local"];
/// The most a backup may hold, so a stray huge folder cannot fill the drive.
const MAX_BYTES: u64 = 4 * 1024 * 1024 * 1024;
const MAX_FILES: usize = 200_000;
/// How many backups each mission keeps; the oldest goes when a new one is made.
pub const KEEP: usize = 5;
const RECORD: &str = "backups.json";
/// The first bytes of a sealed file; with the 7 byte prefix after them they are the header every chunk is bound to.
const MAGIC: &[u8; 6] = b"DSBK1\n";
/// Plain bytes per sealed chunk; each chunk on disk is this plus a 16 byte tag.
const CHUNK: usize = 64 * 1024;

/// One backup of a mission, as its record and the page show it.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Entry {
    pub name: String,
    #[serde(default)]
    pub release: String,
    pub at: u64,
    pub files: usize,
    pub bytes: u64,
    #[serde(default)]
    pub tested_at: u64,
    #[serde(default)]
    pub test_ok: Option<bool>,
    #[serde(default)]
    pub test_note: String,
    /// True when the backup is sealed with the vault's backup key; older backups are plain.
    #[serde(default)]
    pub sealed: bool,
}

/// Builds the nonce for one chunk: the file's prefix, the chunk number and whether it is the last.
fn chunk_nonce(prefix: &[u8; 7], n: u32, last: bool) -> [u8; 12] {
    let mut b = [0u8; 12];
    b[..7].copy_from_slice(prefix);
    b[7..11].copy_from_slice(&n.to_be_bytes());
    b[11] = u8::from(last);
    b
}

/// Writes a sealed file: the header, then each 64 KiB of plain bytes as one sealed chunk; finish() seals the last.
pub struct Sealer<W: Write> {
    out: W,
    cipher: Aes256Gcm,
    prefix: [u8; 7],
    head: [u8; 13],
    n: u32,
    buf: Vec<u8>,
}

impl<W: Write> Sealer<W> {
    /// Starts a sealed file on `out` under `key`, with a fresh random prefix.
    pub fn new(mut out: W, key: &[u8; 32]) -> Result<Self, String> {
        let mut prefix = [0u8; 7];
        getrandom::fill(&mut prefix).map_err(|e| format!("no secure random numbers: {e}"))?;
        let mut head = [0u8; 13];
        head[..6].copy_from_slice(MAGIC);
        head[6..].copy_from_slice(&prefix);
        out.write_all(&head)
            .map_err(|e| format!("cannot write the backup: {e}"))?;
        let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "backup key")?;
        Ok(Sealer {
            out,
            cipher,
            prefix,
            head,
            n: 0,
            buf: Vec::with_capacity(CHUNK),
        })
    }

    /// Seals one chunk of plain bytes and writes it, counting it.
    fn seal(&mut self, plain: &[u8], last: bool) -> std::io::Result<()> {
        let ct = self
            .cipher
            .encrypt(
                &Nonce::from(chunk_nonce(&self.prefix, self.n, last)),
                Payload {
                    msg: plain,
                    aad: &self.head,
                },
            )
            .map_err(|_| std::io::Error::other("could not seal a chunk"))?;
        self.n = self
            .n
            .checked_add(1)
            .ok_or_else(|| std::io::Error::other("the backup is too large"))?;
        self.out.write_all(&ct)
    }

    /// Seals what is left as the last chunk (it may be empty) and hands back the writer.
    pub fn finish(mut self) -> Result<W, String> {
        let rest = std::mem::take(&mut self.buf);
        self.seal(&rest, true)
            .map_err(|e| format!("cannot finish the backup: {e}"))?;
        self.out.flush().map_err(|e| format!("cannot finish the backup: {e}"))?;
        Ok(self.out)
    }
}

impl<W: Write> Write for Sealer<W> {
    /// Buffers plain bytes and seals each full chunk once more bytes follow it (so the last chunk is never early).
    fn write(&mut self, data: &[u8]) -> std::io::Result<usize> {
        let mut rest = data;
        while !rest.is_empty() {
            if self.buf.len() == CHUNK {
                let full = std::mem::replace(&mut self.buf, Vec::with_capacity(CHUNK));
                self.seal(&full, false)?;
            }
            let take = (CHUNK - self.buf.len()).min(rest.len());
            self.buf.extend_from_slice(&rest[..take]);
            rest = &rest[take..];
        }
        Ok(data.len())
    }

    /// Nothing to push early: chunks are sealed whole.
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

/// Reads a sealed file back as plain bytes, checking every chunk; a missing last chunk or any change is an error.
pub struct Opener<R: Read> {
    inp: R,
    cipher: Aes256Gcm,
    prefix: [u8; 7],
    head: [u8; 13],
    n: u32,
    next: Option<Vec<u8>>,
    plain: Vec<u8>,
    pos: usize,
    done: bool,
}

impl<R: Read> Opener<R> {
    /// Checks the header and gets ready to open chunks under `key`.
    pub fn new(mut inp: R, key: &[u8; 32]) -> Result<Self, String> {
        let mut head = [0u8; 13];
        inp.read_exact(&mut head)
            .map_err(|_| "the backup is not a sealed backup")?;
        if &head[..6] != MAGIC {
            return Err("the backup is not a sealed backup".into());
        }
        let mut prefix = [0u8; 7];
        prefix.copy_from_slice(&head[6..]);
        let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "backup key")?;
        Ok(Opener {
            inp,
            cipher,
            prefix,
            head,
            n: 0,
            next: None,
            plain: vec![],
            pos: 0,
            done: false,
        })
    }

    /// Reads one sealed chunk's bytes (fewer only at the end of the file).
    fn block(&mut self) -> std::io::Result<Vec<u8>> {
        let mut b = vec![0u8; CHUNK + 16];
        let mut got = 0;
        while got < b.len() {
            let k = self.inp.read(&mut b[got..])?;
            if k == 0 {
                break;
            }
            got += k;
        }
        b.truncate(got);
        Ok(b)
    }

    /// Opens the next chunk; it is the last when nothing follows it, and its flag must agree.
    fn fill(&mut self) -> std::io::Result<()> {
        let bad = || {
            std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "the backup was changed, cut short or sealed with another key",
            )
        };
        let cur = match self.next.take() {
            Some(c) => c,
            None => self.block()?,
        };
        if cur.len() < 16 {
            return Err(bad());
        }
        let after = self.block()?;
        let last = after.is_empty();
        self.plain = self
            .cipher
            .decrypt(
                &Nonce::from(chunk_nonce(&self.prefix, self.n, last)),
                Payload {
                    msg: &cur,
                    aad: &self.head,
                },
            )
            .map_err(|_| bad())?;
        self.n = self.n.checked_add(1).ok_or_else(bad)?;
        self.pos = 0;
        if last {
            self.done = true
        } else {
            self.next = Some(after)
        }
        Ok(())
    }
}

impl<R: Read> Read for Opener<R> {
    /// Hands out plain bytes, opening chunks as they are needed.
    fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
        while self.pos == self.plain.len() {
            if self.done {
                return Ok(0);
            }
            self.fill()?;
        }
        let k = (self.plain.len() - self.pos).min(out.len());
        out[..k].copy_from_slice(&self.plain[self.pos..self.pos + k]);
        self.pos += k;
        Ok(k)
    }
}

/// Seals a small piece of bytes (the file list) whole.
fn seal_bytes(plain: &[u8], key: &[u8; 32]) -> Result<Vec<u8>, String> {
    let mut s = Sealer::new(Vec::new(), key)?;
    s.write_all(plain).map_err(|e| e.to_string())?;
    s.finish()
}

/// Opens a small sealed piece (the file list) whole, at most 64 MB.
fn open_bytes(sealed: &[u8], key: &[u8; 32]) -> Result<Vec<u8>, String> {
    let mut out = vec![];
    Opener::new(sealed, key)?
        .take(64 * 1024 * 1024)
        .read_to_end(&mut out)
        .map_err(|e| e.to_string())?;
    Ok(out)
}

/// The time now, in seconds since 1970 (UTC).
fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// A sortable stamp for file names: seconds since 1970, zero padded.
fn stamp(t: u64) -> String {
    format!("{t:012}")
}

/// The mission's backup folder, made when missing.
fn folder(ws: &Workspace, id: &str) -> Result<PathBuf, String> {
    crate::missions::dir_of(ws, id)?;
    let d = crate::under_no_link(&ws.resolve("backups")?, &[id])?;
    fs::create_dir_all(&d).map_err(|e| format!("cannot make the backup folder: {e}"))?;
    Ok(d)
}

/// Reads a mission's backup record; missing or unreadable means none.
pub fn list(ws: &Workspace, id: &str) -> Result<Vec<Entry>, String> {
    let dir = folder(ws, id)?;
    let f = dir.join(RECORD);
    let ok = fs::symlink_metadata(&f)
        .map(|m| m.is_file() && m.len() < 1024 * 1024)
        .unwrap_or(false);
    let mut v: Vec<Entry> = if ok {
        fs::read_to_string(&f)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    } else {
        vec![]
    };
    v.retain(|e| {
        !e.name.contains(['/', '\\', ':'])
            && !e.name.starts_with('.')
            && dir.join(&e.name).symlink_metadata().is_ok_and(|m| m.is_file())
    });
    v.sort_by_key(|b| std::cmp::Reverse(b.at));
    Ok(v)
}

/// Writes the record through a temp file and a rename.
fn save(dir: &Path, v: &[Entry]) -> Result<(), String> {
    let tmp = crate::under_no_link(dir, &[".backups.tmp"])?;
    fs::write(&tmp, serde_json::to_string_pretty(v).map_err(|e| e.to_string())?)
        .map_err(|e| format!("cannot save the backup record: {e}"))?;
    fs::rename(&tmp, dir.join(RECORD)).map_err(|e| format!("cannot save the backup record: {e}"))
}

/// The SHA-256 of a file, in lower-case hex.
fn sha_file(p: &Path) -> Result<String, String> {
    let mut f = fs::File::open(p).map_err(|e| format!("cannot read {}: {e}", p.display()))?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = f
            .read(&mut buf)
            .map_err(|e| format!("cannot read {}: {e}", p.display()))?;
        if n == 0 {
            break;
        }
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
            if t.is_symlink() {
                continue;
            }
            if t.is_dir() {
                if SKIP.iter().any(|s| e.file_name() == *s) {
                    continue;
                }
                stack.push(p);
            } else if t.is_file() {
                out.push(
                    p.strip_prefix(dir)
                        .map_err(|e| e.to_string())?
                        .to_string_lossy()
                        .replace('\\', "/"),
                );
                if out.len() > MAX_FILES {
                    return Err(format!(
                        "the mission has more than {MAX_FILES} files; nothing was backed up"
                    ));
                }
            }
        }
    }
    out.sort();
    Ok(out)
}

/// Which backups stay, newest first: the newest KEEP, plus the newest of each of the last 7 days and the newest of each
/// of the last 4 weeks, so automatic backups never push out last week's.
pub fn kept(ats: &[u64], now: u64) -> Vec<bool> {
    let (mut days, mut weeks) = (std::collections::HashSet::new(), std::collections::HashSet::new());
    ats.iter()
        .enumerate()
        .map(|(i, &at)| {
            let age = now.saturating_sub(at);
            let day = age < 7 * 86_400 && days.insert(at / 86_400);
            let week = age < 28 * 86_400 && weeks.insert(at / 604_800);
            i < KEEP || day || week
        })
        .collect()
}

/// Makes a dated backup of the mission folder: the files go into a tar.gz and their hashes into a list beside it. Both
/// are sealed with `key` (the vault's backup key). A failed backup leaves nothing half made. Old ones go by `kept`.
pub fn make(ws: &Workspace, id: &str, key: &[u8; 32]) -> Result<Entry, String> {
    let _guard = writer()?;
    let src = crate::missions::dir_of(ws, id)?;
    let dir = folder(ws, id)?;
    let t = now();
    let name = format!("{id}-{}.tar.gz.sealed", stamp(t));
    let part = dir.join(format!(".{name}.partial"));
    let files = walk(&src)?;
    let res = (|| -> Result<(BTreeMap<String, String>, u64), String> {
        let file =
            std::io::BufWriter::new(fs::File::create(&part).map_err(|e| format!("cannot write the backup: {e}"))?);
        let gz = flate2::write::GzEncoder::new(Sealer::new(file, key)?, flate2::Compression::default());
        let mut tar = tar::Builder::new(gz);
        let mut sums = BTreeMap::new();
        let mut bytes = 0u64;
        for rel in &files {
            let p = src.join(rel);
            bytes += fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
            if bytes > MAX_BYTES {
                return Err("the mission is larger than 4 GB; nothing was backed up".into());
            }
            sums.insert(rel.clone(), sha_file(&p)?);
            tar.append_path_with_name(&p, rel)
                .map_err(|e| format!("cannot add {rel} to the backup: {e}"))?;
        }
        let sealer = tar
            .into_inner()
            .and_then(|g| g.finish())
            .map_err(|e| format!("cannot finish the backup: {e}"))?;
        sealer
            .finish()?
            .into_inner()
            .map_err(|e| format!("cannot finish the backup: {e}"))?
            .sync_all()
            .map_err(|e| format!("cannot finish the backup: {e}"))?;
        Ok((sums, bytes))
    })();
    let (sums, bytes) = match res {
        Ok(x) => x,
        Err(e) => {
            let _ = fs::remove_file(&part);
            return Err(e);
        }
    };
    let list_bytes = seal_bytes(serde_json::to_string(&sums).map_err(|e| e.to_string())?.as_bytes(), key);
    let wrote = list_bytes.and_then(|b| {
        fs::write(dir.join(format!("{name}.sums")), b).map_err(|e| format!("cannot write the file list: {e}"))
    });
    if let Err(e) = wrote {
        let _ = fs::remove_file(&part);
        return Err(e);
    }
    fs::rename(&part, dir.join(&name)).map_err(|e| format!("cannot move the backup into place: {e}"))?;
    let entry = Entry {
        name: name.clone(),
        release: String::new(),
        at: t,
        files: files.len(),
        bytes,
        tested_at: 0,
        test_ok: None,
        test_note: String::new(),
        sealed: true,
    };
    let mut v = list(ws, id)?;
    v.retain(|e| e.name != name);
    v.insert(0, entry.clone());
    v.sort_by_key(|b| std::cmp::Reverse(b.at));
    let ordinary = v
        .iter()
        .filter(|e| e.release.is_empty())
        .map(|e| e.at)
        .collect::<Vec<_>>();
    let mut policy = kept(&ordinary, t).into_iter();
    let keep = v
        .iter()
        .map(|e| !e.release.is_empty() || policy.next().unwrap_or(true))
        .collect::<Vec<_>>();
    let (stay, gone): (Vec<_>, Vec<_>) = v.into_iter().zip(keep).partition(|(_, k)| *k);
    let v: Vec<Entry> = stay.into_iter().map(|(e, _)| e).collect();
    save(&dir, &v)?;
    for (old, _) in gone {
        let _ = fs::remove_file(dir.join(&old.name));
        let _ = fs::remove_file(dir.join(format!("{}.sums.json", old.name)));
        let _ = fs::remove_file(dir.join(format!("{}.sums", old.name)));
    }
    Ok(entry)
}

/// Unpacks a backup into `dest` (which must not exist): plain files and folders only, no link, device, absolute path
/// or `..`, within the size caps. Returns the relative names written.
fn unpack(archive: &Path, key: Option<&[u8; 32]>, dest: &Path) -> Result<Vec<String>, String> {
    if dest.exists() {
        return Err("the restore folder already exists".into());
    }
    fs::create_dir_all(dest).map_err(|e| format!("cannot make {}: {e}", dest.display()))?;
    let f = fs::File::open(archive).map_err(|e| format!("cannot open the backup: {e}"))?;
    let f = std::io::BufReader::new(f);
    let inner: Box<dyn Read> = match key {
        Some(k) => Box::new(Opener::new(f, k)?),
        None => Box::new(f),
    };
    let mut ar = tar::Archive::new(flate2::read::GzDecoder::new(inner));
    let (mut names, mut bytes) = (Vec::new(), 0u64);
    for entry in ar.entries().map_err(|e| format!("the backup cannot be read: {e}"))? {
        let mut entry = entry.map_err(|e| format!("the backup cannot be read: {e}"))?;
        let kind = entry.header().entry_type();
        let path = entry
            .path()
            .map_err(|e| format!("a name in the backup cannot be read: {e}"))?
            .into_owned();
        if !path.components().all(|c| matches!(c, Component::Normal(_))) {
            return Err(format!("the backup names an unsafe path: {}", path.display()));
        }
        let out = dest.join(&path);
        if kind.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if !kind.is_file() {
            return Err(format!("the backup holds a link or special file: {}", path.display()));
        }
        bytes += entry.header().size().unwrap_or(0);
        if names.len() >= MAX_FILES || bytes > MAX_BYTES {
            return Err("the backup is too large".into());
        }
        if let Some(d) = out.parent() {
            fs::create_dir_all(d).map_err(|e| e.to_string())?;
        }
        let mut w = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&out)
            .map_err(|e| format!("cannot write {}: {e}", path.display()))?;
        std::io::copy(&mut entry, &mut w).map_err(|e| format!("cannot write {}: {e}", path.display()))?;
        names.push(path.to_string_lossy().replace('\\', "/"));
    }
    Ok(names)
}

/// Checks that a backup is one this mission's record lists, by name only.
fn known(ws: &Workspace, id: &str, name: &str) -> Result<(PathBuf, Entry), String> {
    let e = list(ws, id)?
        .into_iter()
        .find(|e| e.name == name)
        .ok_or("that backup is not on this mission's list")?;
    Ok((folder(ws, id)?, e))
}

/// Unpacks every file of `name` into `dest` and checks each against the backup's file list: same names, same hashes.
/// A sealed backup needs the key; without it the refusal says to open the vault.
fn unpack_checked(dir: &Path, e: &Entry, key: Option<&[u8; 32]>, dest: &Path) -> Result<usize, String> {
    let name = &e.name;
    let key = if e.sealed {
        Some(key.ok_or("Open the vault first: this backup is sealed with a key kept in it.")?)
    } else {
        None
    };
    let sums: BTreeMap<String, String> = match key {
        Some(k) => {
            let raw = fs::read(dir.join(format!("{name}.sums"))).map_err(|_| "the backup's file list is missing")?;
            serde_json::from_slice(&open_bytes(&raw, k)?).map_err(|_| "the backup's file list is damaged")?
        }
        None => fs::read_to_string(dir.join(format!("{name}.sums.json")))
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .ok_or("the backup's file list is missing")?,
    };
    let names = unpack(&dir.join(name), key, dest)?;
    if names.len() != sums.len() {
        return Err(format!(
            "the backup holds {} files but its list names {}",
            names.len(),
            sums.len()
        ));
    }
    for n in &names {
        let want = sums
            .get(n)
            .ok_or_else(|| format!("{n} is in the backup but not in its list"))?;
        if &sha_file(&dest.join(n))? != want {
            return Err(format!("{n} does not match its hash"));
        }
    }
    Ok(names.len())
}

/// Test-restores a backup into a scratch folder, checks every file, removes the folder and records the result.
pub fn test(ws: &Workspace, id: &str, name: &str, key: Option<&[u8; 32]>) -> Result<Entry, String> {
    let _guard = writer()?;
    let (dir, entry) = known(ws, id, name)?;
    // A shut vault is not a broken backup: refuse without recording a failed test.
    if entry.sealed && key.is_none() {
        return Err("Open the vault first: this backup is sealed with a key kept in it.".into());
    }
    let scratch = dir.join(format!(".restore-test-{}", stamp(now())));
    let res = unpack_checked(&dir, &entry, key, &scratch);
    let _ = fs::remove_dir_all(&scratch);
    let mut v = list(ws, id)?;
    let e = v
        .iter_mut()
        .find(|e| e.name == name)
        .ok_or("that backup is not on this mission's list")?;
    e.tested_at = now();
    e.test_ok = Some(res.is_ok());
    e.test_note = match &res {
        Ok(n) => format!("all {n} files came back and match"),
        Err(err) => err.clone(),
    };
    let out = e.clone();
    save(&dir, &v)?;
    Ok(out)
}

/// Restores a backup without overwriting anything: into `quarantine/restored/<id>-<time>/`, checked file by file.
/// Returns the folder, for the owner to copy back what they need.
pub fn restore(ws: &Workspace, id: &str, name: &str, key: Option<&[u8; 32]>) -> Result<String, String> {
    let _guard = writer()?;
    let (dir, entry) = known(ws, id, name)?;
    let dest = ws
        .resolve("quarantine")?
        .join("restored")
        .join(format!("{id}-{}", stamp(now())));
    if let Err(e) = unpack_checked(&dir, &entry, key, &dest) {
        let _ = fs::remove_dir_all(&dest);
        return Err(e);
    }
    Ok(dest.display().to_string())
}

/// The backup key as it is printed on the recovery sheet: 64 capital hex digits in groups of four, then a four-digit
/// check from its SHA-256, so a typo is caught before a restore is tried.
pub fn key_text(k: &[u8; 32]) -> String {
    let hex: String = k.iter().map(|b| format!("{b:02X}")).collect();
    let check: String = Sha256::digest(k)[..2].iter().map(|b| format!("{b:02X}")).collect();
    let groups: Vec<String> = hex
        .as_bytes()
        .chunks(4)
        .map(|c| String::from_utf8_lossy(c).to_string())
        .collect();
    format!("{} {}", groups.join("-"), check)
}

/// Reads a key typed from the recovery sheet: spaces, dashes and case do not matter; the check must agree.
pub fn key_parse(text: &str) -> Result<[u8; 32], String> {
    let h: String = text
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .collect::<String>()
        .to_ascii_uppercase();
    if h.len() != 68
        || text
            .chars()
            .any(|c| !(c.is_ascii_hexdigit() || c == '-' || c.is_whitespace()))
    {
        return Err(
            "Type the whole backup key from the recovery sheet: 64 letters and digits and the 4 at the end.".into(),
        );
    }
    let mut k = [0u8; 32];
    for i in 0..32 {
        k[i] = u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).map_err(|_| "not a backup key")?;
    }
    let check: String = Sha256::digest(k)[..2].iter().map(|b| format!("{b:02X}")).collect();
    if check != h[64..] {
        return Err(
            "That backup key has a typo: its last four do not match. Check each group against the sheet.".into(),
        );
    }
    Ok(k)
}

/// The second-drive copy (vault-loss safety): makes `dest/<id>/` hold exactly the mission's backups and their record,
/// all still sealed. Files there that are no longer kept are removed; nothing outside `dest/<id>/` is touched.
pub fn mirror(ws: &Workspace, id: &str, dest: &Path) -> Result<usize, String> {
    let _guard = writer()?;
    let src = folder(ws, id)?;
    let out = crate::under_no_link(dest, &[id])?;
    fs::create_dir_all(&out).map_err(|e| format!("cannot make the copy folder: {e}"))?;
    let keep: Vec<String> = list(ws, id)?
        .into_iter()
        .flat_map(|e| {
            let suffix = if e.sealed { ".sums" } else { ".sums.json" };
            [format!("{}{suffix}", e.name), e.name]
        })
        .chain(std::iter::once(RECORD.to_string()))
        .collect();
    let mut n = 0usize;
    for name in &keep {
        let from = src.join(name);
        if !from.symlink_metadata().is_ok_and(|m| m.is_file()) {
            if name == RECORD && keep.len() == 1 {
                return Ok(0);
            }
            return Err("The source backup is incomplete.".into());
        }
        let to = crate::under_no_link(&out, &[name])?;
        let same = fs::metadata(&to)
            .ok()
            .zip(fs::metadata(&from).ok())
            .is_some_and(|(a, b)| a.len() == b.len())
            && name != RECORD;
        if !same {
            let tmp = crate::under_no_link(&out, &[&format!(".{name}.copy")])?;
            fs::copy(&from, &tmp).map_err(|e| format!("cannot copy {name}: {e}"))?;
            fs::rename(&tmp, &to).map_err(|e| format!("cannot finish {name}: {e}"))?;
            n += 1;
        }
    }
    for e in fs::read_dir(&out).map_err(|e| e.to_string())?.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if e.file_type().map(|t| t.is_file()).unwrap_or(false)
            && !keep.contains(&name)
            && [".tar.gz", ".tar.gz.sealed", ".tar.gz.sums.json", ".tar.gz.sealed.sums"]
                .iter()
                .any(|ext| name.ends_with(ext))
        {
            let _ = fs::remove_file(e.path());
        }
    }
    Ok(n)
}

/// Brings a moved Mission in (move.rs): `staged` holds one sealed backup, its file list and a one-entry record. The
/// backup is unpacked into projects/<id> (which must not exist) and checked file by file, then the three files join
/// the Mission's backups folder. Nothing is overwritten; a failed check removes what it unpacked.
pub fn move_in(ws: &Workspace, id: &str, staged: &Path, key: &[u8; 32]) -> Result<usize, String> {
    let _guard = writer()?;
    if !crate::missions::valid_id(id) {
        return Err("not a Mission id".into());
    }
    let rec: Vec<Entry> =
        serde_json::from_str(&fs::read_to_string(staged.join(RECORD)).map_err(|_| "the moved record is missing")?)
            .map_err(|_| "the moved record is damaged")?;
    let e = rec.first().ok_or("the moved record is empty")?.clone();
    if e.name.contains(['/', '\\']) || e.name.starts_with('.') {
        return Err("the moved backup has an unsafe name".into());
    }
    let dest = ws.resolve("projects")?.join(id);
    if fs::symlink_metadata(&dest).is_ok() {
        return Err(format!("projects/{id} already exists; it was left as it is"));
    }
    let n = match unpack_checked(staged, &e, Some(key), &dest) {
        Ok(n) => n,
        Err(err) => {
            let _ = fs::remove_dir_all(&dest);
            return Err(err);
        }
    };
    let dir = folder(ws, id)?;
    for f in [e.name.clone(), format!("{}.sums", e.name)] {
        let to = dir.join(&f);
        if fs::symlink_metadata(&to).is_err() {
            fs::copy(staged.join(&f), &to).map_err(|err| format!("cannot keep the moved backup: {err}"))?;
        }
    }
    let mut v = list(ws, id)?;
    if !v.iter().any(|x| x.name == e.name) {
        v.push(e);
        v.sort_by_key(|b| std::cmp::Reverse(b.at));
        save(&dir, &v)?;
    }
    Ok(n)
}

/// The record file's name inside a Mission's backups folder, for the move package.
pub const RECORD_NAME: &str = RECORD;

/// The folder that holds a Mission's backups (made when missing), for the move package.
pub fn folder_of(ws: &Workspace, id: &str) -> Result<PathBuf, String> {
    folder(ws, id)
}

/// The weekly test due for one Mission, read from its backup record (None when not due or no backups).
pub fn weekly_due_for(ws: &Workspace, id: &str, now: u64) -> Option<String> {
    weekly_due(&list(ws, id).ok()?, now)
}

/// Whether two folders are on the same drive: the drive letter on Windows, the device number elsewhere. A folder that
/// cannot be read counts as the same, so the copy is refused rather than guessed.
pub fn same_drive(a: &Path, b: &Path) -> bool {
    #[cfg(windows)]
    {
        let pre = |p: &Path| {
            p.components()
                .next()
                .map(|c| c.as_os_str().to_string_lossy().to_ascii_uppercase())
        };
        pre(a) == pre(b)
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        match (fs::metadata(a), fs::metadata(b)) {
            (Ok(x), Ok(y)) => x.dev() == y.dev(),
            _ => true,
        }
    }
}

/// The weekly test restore: the newest backup is tested again once a week. Returns its name when it is due (never
/// tested, or last tested over 7 days ago).
pub fn weekly_due(list: &[Entry], now: u64) -> Option<String> {
    let e = list.first()?;
    if e.tested_at == 0 || now.saturating_sub(e.tested_at) > 7 * 86_400 {
        Some(e.name.clone())
    } else {
        None
    }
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
        let k = [7u8; 32];
        let e = make(&ws, "lab", &k).unwrap();
        assert!(e.files > 3 && e.sealed);
        let bk = d.join("backups/lab");
        // Sealed: neither the list nor the archive shows a file name.
        let raw_list = fs::read(bk.join(format!("{}.sums", e.name))).unwrap();
        assert!(!String::from_utf8_lossy(&raw_list).contains("src.txt"));
        let sums = String::from_utf8(open_bytes(&raw_list, &k).unwrap()).unwrap();
        assert!(sums.contains("src.txt") && !sums.contains("node_modules"));
        assert!(
            test(&ws, "lab", &e.name, None).is_err(),
            "a sealed backup needs the vault's key"
        );
        let t = test(&ws, "lab", &e.name, Some(&k)).unwrap();
        assert_eq!(t.test_ok, Some(true), "{}", t.test_note);
        assert_eq!(
            test(&ws, "lab", &e.name, Some(&[8u8; 32])).unwrap().test_ok,
            Some(false),
            "another key fails"
        );
        assert!(!fs::read_dir(&bk)
            .unwrap()
            .flatten()
            .any(|x| x.file_name().to_string_lossy().starts_with(".restore-test")));
        let r = restore(&ws, "lab", &e.name, Some(&k)).unwrap();
        assert_eq!(fs::read_to_string(Path::new(&r).join("src.txt")).unwrap(), "hello");
        assert_eq!(
            fs::read_to_string(m.join("src.txt")).unwrap(),
            "hello",
            "the mission itself is untouched"
        );
        // One changed byte in the archive is caught by the test restore.
        let mut a = fs::read(bk.join(&e.name)).unwrap();
        let mid = a.len() / 2;
        a[mid] ^= 1;
        fs::write(bk.join(&e.name), a).unwrap();
        assert_eq!(test(&ws, "lab", &e.name, Some(&k)).unwrap().test_ok, Some(false));
        assert!(test(&ws, "lab", "../x.tar.gz", Some(&k)).is_err());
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
            if i > 0 {
                std::thread::sleep(std::time::Duration::from_millis(1050));
            }
            names.push(make(&ws, "lab", &[1u8; 32]).unwrap().name);
        }
        let l = list(&ws, "lab").unwrap();
        assert_eq!(l.len(), KEEP);
        assert_eq!(l[0].name, names[6]);
        assert!(!d.join("backups/lab").join(&names[0]).exists());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn sealed_chunks_round_trip_and_a_cut_or_reordered_file_fails() {
        let k = [3u8; 32];
        for len in [0, 1, CHUNK - 1, CHUNK, CHUNK + 1, 3 * CHUNK + 5] {
            let plain: Vec<u8> = (0..len).map(|i| (i % 251) as u8).collect();
            let sealed = seal_bytes(&plain, &k).unwrap();
            assert_eq!(open_bytes(&sealed, &k).unwrap(), plain, "length {len}");
        }
        let plain = vec![9u8; 2 * CHUNK + 10];
        let sealed = seal_bytes(&plain, &k).unwrap();
        let block = CHUNK + 16;
        // Cut after the first two chunks: the last-chunk flag no longer matches.
        assert!(open_bytes(&sealed[..13 + 2 * block], &k).is_err());
        // Swap the first two chunks.
        let mut swapped = sealed[..13].to_vec();
        swapped.extend_from_slice(&sealed[13 + block..13 + 2 * block]);
        swapped.extend_from_slice(&sealed[13..13 + block]);
        swapped.extend_from_slice(&sealed[13 + 2 * block..]);
        assert!(open_bytes(&swapped, &k).is_err());
        assert!(open_bytes(b"not sealed at all", &k).is_err());
    }

    #[test]
    fn a_plain_backup_made_before_sealing_still_restores() {
        let d = std::env::temp_dir().join(format!("hs-bkp-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let ws = Workspace::open(&d).unwrap();
        crate::missions::create(&ws, "Lab", "x", "", "blank").unwrap();
        let bk = folder(&ws, "lab").unwrap();
        let name = "lab-000000000001.tar.gz";
        let mut tar = tar::Builder::new(flate2::write::GzEncoder::new(
            fs::File::create(bk.join(name)).unwrap(),
            flate2::Compression::default(),
        ));
        let mut h = tar::Header::new_gnu();
        h.set_size(2);
        h.set_mode(0o644);
        h.set_cksum();
        tar.append_data(&mut h, "a.txt", &b"hi"[..]).unwrap();
        tar.into_inner().unwrap().finish().unwrap();
        let sum = format!("{:x}", Sha256::digest(b"hi"));
        fs::write(bk.join(format!("{name}.sums.json")), format!("{{\"a.txt\":\"{sum}\"}}")).unwrap();
        save(
            &bk,
            &[Entry {
                name: name.into(),
                release: String::new(),
                at: 1,
                files: 1,
                bytes: 2,
                tested_at: 0,
                test_ok: None,
                test_note: String::new(),
                sealed: false,
            }],
        )
        .unwrap();
        assert_eq!(test(&ws, "lab", name, None).unwrap().test_ok, Some(true));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn automatic_backups_never_push_out_last_weeks() {
        let now = 100 * 86_400 + 50_000;
        // Ten made in the last hour, then one a day for the 9 days before.
        let mut ats: Vec<u64> = (0..10).map(|i| now - i * 300).collect();
        ats.extend((1..10).map(|d| now - d * 86_400));
        let k = kept(&ats, now);
        assert!(k[..KEEP].iter().all(|x| *x));
        assert!(!k[KEEP], "a sixth from the same hour goes");
        assert!(k[10] && k[15], "one a day for the last week stays");
        assert!(k.iter().filter(|x| **x).count() < ats.len(), "something old goes");
    }

    #[test]
    fn the_recovery_sheet_key_reads_back_and_catches_typos() {
        let k = [0x5Au8; 32];
        let t = key_text(&k);
        assert_eq!(key_parse(&t).unwrap(), k);
        assert_eq!(key_parse(&t.to_lowercase().replace('-', " ")).unwrap(), k);
        let mut bad = t.clone();
        bad.replace_range(0..1, "6");
        assert!(key_parse(&bad).unwrap_err().contains("typo"));
        assert!(key_parse("short").is_err());
    }

    #[test]
    fn the_weekly_test_comes_due_after_seven_days() {
        let e = |t: u64| Entry {
            name: "b".into(),
            release: String::new(),
            at: 1,
            files: 1,
            bytes: 1,
            tested_at: t,
            test_ok: None,
            test_note: String::new(),
            sealed: true,
        };
        assert_eq!(weekly_due(&[e(0)], 100).as_deref(), Some("b"));
        assert_eq!(weekly_due(&[e(100)], 100 + 86_400), None);
        assert_eq!(weekly_due(&[e(100)], 100 + 8 * 86_400).as_deref(), Some("b"));
        assert_eq!(weekly_due(&[], 5), None);
    }

    /// The second-drive copy holds exactly the kept backups and the record, stays sealed, and refuses a planted link.
    #[test]
    fn the_copy_mirrors_kept_backups_and_refuses_a_link() {
        let d = std::env::temp_dir().join(format!("hs-bk-mirror-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let ws = Workspace::open(&d.join("ws")).unwrap();
        crate::missions::create(&ws, "Lab", "x", "", "blank").unwrap();
        let key = [7u8; 32];
        let e = make(&ws, "lab", &key).unwrap();
        let out = d.join("copy");
        fs::create_dir_all(out.join("lab")).unwrap();
        fs::write(out.join("lab").join("stale.tar.gz.sealed"), "old").unwrap();
        assert!(mirror(&ws, "lab", &out).unwrap() >= 2);
        let names: Vec<String> = fs::read_dir(out.join("lab"))
            .unwrap()
            .flatten()
            .map(|x| x.file_name().to_string_lossy().to_string())
            .collect();
        assert!(names.contains(&e.name), "{names:?}");
        assert!(names.contains(&RECORD.to_string()));
        assert!(names.contains(&format!("{}.sums", e.name)));
        let restored = d.join("from-mirror");
        assert_eq!(
            unpack_checked(&out.join("lab"), &e, Some(&key), &restored).unwrap(),
            e.files
        );
        assert!(
            !names.iter().any(|n| n == "stale.tar.gz.sealed"),
            "a file no longer kept is removed"
        );
        assert_eq!(
            fs::read(out.join("lab").join(&e.name)).unwrap(),
            fs::read(folder(&ws, "lab").unwrap().join(&e.name)).unwrap(),
            "copied byte for byte, still sealed"
        );
        assert!(same_drive(&d, &out), "two folders in one temp folder share a drive");
        #[cfg(unix)]
        {
            let out2 = d.join("copy2");
            fs::create_dir_all(&out2).unwrap();
            fs::create_dir_all(d.join("elsewhere")).unwrap();
            std::os::unix::fs::symlink(d.join("elsewhere"), out2.join("lab")).unwrap();
            assert!(mirror(&ws, "lab", &out2).is_err(), "a planted link is refused");
            assert_eq!(fs::read_dir(d.join("elsewhere")).unwrap().count(), 0);
        }
        assert_eq!(
            weekly_due_for(&ws, "lab", now()).as_deref(),
            Some(e.name.as_str()),
            "a new backup is due its first test"
        );
        let _ = fs::remove_dir_all(&d);
    }
}

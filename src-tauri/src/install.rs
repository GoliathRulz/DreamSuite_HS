//! Install now (signed lists picked on his card the same day): downloads a newer Amazing3D or rules package release
//! from its fixed public repository and installs it only when
//! 1. `SHA256SUMS` carries a minisign signature from the owner's key (`updates::UPDATE_PUBKEY`), checked first;
//! 2. the tag's source archive unpacks to plain files and folders only (no links, no path leaving the folder);
//! 3. every unpacked file but `SHA256SUMS` is listed and matches, and every listed file is there.
//!
//! Installed copies live in the app's data folder, `content/<id>/<version>/`, with `CURRENT` naming the one in use; the
//! copy before it is kept for roll back, older ones are removed.
//!
//! Amazing3D then runs from a "live kit": the bundled kit with `amazing3d/` (and its LICENSE and NOTICE) taken from the
//! installed release. The app checks the live kit fully the first time it is used in a run (signature again, every
//! Amazing3D file against the signed list, every other file against the bundled kit's own manifest) and falls back to
//! the bundled kit on any failure.
//! Flow: download SHA256SUMS and its signature, check the signature, download the archive, unpack it into a new version
//! folder, check every file against the signed list, then flip CURRENT and keep PREVIOUS for roll back.
//! Works with: updates.rs (sources, key, versions), lib.rs (updates_* commands), manifest.rs (kit checks).

use crate::manifest;
use crate::updates::{self, Source};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

/// Hosts a download may be sent to (GitHub, its archive host and its release-asset hosts).
const HOSTS: [&str; 4] = [
    "github.com",
    "codeload.github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
];
pub const MAX_ARCHIVE: usize = 64 << 20;
pub const MAX_LIST: usize = 1 << 20;
/// Most files an archive may hold, and their total size unpacked.
const MAX_FILES: usize = 20_000;
const MAX_UNPACKED: u64 = 512 << 20;

#[derive(Serialize, Clone)]
pub struct Progress {
    pub id: String,
    pub step: String,
    /// 0 to 100; `None` while the size is not known.
    pub pct: Option<u8>,
    pub done: bool,
    pub error: Option<String>,
}

/// The HTTPS client used for content downloads, with fixed time limits.
pub fn client() -> Result<reqwest::Client, String> {
    let policy = reqwest::redirect::Policy::custom(|a| {
        let ok = a.url().scheme() == "https" && a.url().host_str().map(|h| HOSTS.contains(&h)).unwrap_or(false);
        if a.previous().len() >= 5 || !ok {
            a.stop()
        } else {
            a.follow()
        }
    });
    reqwest::Client::builder()
        .user_agent("DreamSuite-Harness-Studio")
        .https_only(true)
        .redirect(policy)
        .connect_timeout(std::time::Duration::from_secs(15))
        .timeout(std::time::Duration::from_secs(300))
        .build()
        .map_err(|e| format!("cannot start the download: {e}"))
}

/// Downloads one file up to a size cap, reporting progress as it goes.
pub async fn download(
    client: &reqwest::Client,
    url: &str,
    max: usize,
    mut tick: impl FnMut(Option<u8>),
) -> Result<Vec<u8>, String> {
    let mut res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("cannot reach GitHub: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("GitHub answered {} for {}", res.status().as_u16(), url));
    }
    let total = res.content_length().filter(|n| *n > 0);
    if total.map(|n| n as usize > max).unwrap_or(false) {
        return Err("the download is too large".into());
    }
    let mut body = Vec::new();
    let mut last: Option<u8> = None;
    while let Some(chunk) = res.chunk().await.map_err(|e| format!("the download broke off: {e}"))? {
        if body.len() + chunk.len() > max {
            return Err("the download is too large".into());
        }
        body.extend_from_slice(&chunk);
        let pct = total.map(|t| ((body.len() as u64 * 100) / t).min(100) as u8);
        if pct != last {
            tick(pct);
            last = pct;
        }
    }
    Ok(body)
}

/// The fixed GitHub addresses of a release's archive, sums file and signature.
pub fn urls(src: &Source, version: &str) -> (String, String, String) {
    let tag = format!("v{version}");
    (
        format!("https://github.com/{}/releases/download/{tag}/SHA256SUMS", src.repo),
        format!("https://github.com/{}/releases/download/{tag}/SHA256SUMS.sig", src.repo),
        format!("https://codeload.github.com/{}/tar.gz/refs/tags/{tag}", src.repo),
    )
}

/// Unpacks a GitHub source archive into `dest` (which must not exist), dropping its one top folder. Only plain files
/// and folders; pax headers skipped; any link, device or path that is absolute or has `..` is refused.
pub fn unpack(tar_gz: &[u8], dest: &Path) -> Result<usize, String> {
    fs::create_dir_all(dest).map_err(|e| format!("cannot make {}: {e}", dest.display()))?;
    let mut ar = tar::Archive::new(flate2::read::GzDecoder::new(tar_gz));
    let (mut files, mut bytes) = (0usize, 0u64);
    for entry in ar.entries().map_err(|e| format!("the archive cannot be read: {e}"))? {
        let mut entry = entry.map_err(|e| format!("the archive cannot be read: {e}"))?;
        let kind = entry.header().entry_type();
        if kind.is_pax_global_extensions() || kind.is_pax_local_extensions() {
            continue;
        }
        let path = entry
            .path()
            .map_err(|e| format!("a name in the archive cannot be read: {e}"))?
            .into_owned();
        let mut rel = PathBuf::new();
        for (i, c) in path.components().enumerate() {
            match c {
                Component::Normal(p) if i > 0 => rel.push(p),
                Component::Normal(_) => {}
                _ => return Err(format!("the archive names an unsafe path: {}", path.display())),
            }
        }
        if rel.as_os_str().is_empty() {
            continue;
        }
        let out = dest.join(&rel);
        if kind.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
        } else if kind.is_file() {
            files += 1;
            bytes += entry.header().size().unwrap_or(0);
            if files > MAX_FILES || bytes > MAX_UNPACKED {
                return Err("the archive is too large".into());
            }
            if let Some(dir) = out.parent() {
                fs::create_dir_all(dir).map_err(|e| e.to_string())?;
            }
            let mut data = Vec::new();
            entry
                .read_to_end(&mut data)
                .map_err(|e| format!("cannot read {} from the archive: {e}", rel.display()))?;
            fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&out)
                .and_then(|mut f| std::io::Write::write_all(&mut f, &data))
                .map_err(|e| format!("cannot write {}: {e}", rel.display()))?;
        } else {
            return Err(format!("the archive holds a link or special file: {}", path.display()));
        }
    }
    Ok(files)
}

/// The folder that holds `content/<id>/`.
pub fn current(store: &Path, id: &str) -> Option<String> {
    let v = fs::read_to_string(store.join(id).join("CURRENT")).ok()?;
    updates::Version::parse(v.trim()).map(|v| v.to_string())
}

/// Writes a small text file through a temp file and rename, so it is never half written.
fn write_atomic(file: &Path, text: &str) -> Result<(), String> {
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, text).map_err(|e| format!("cannot write {}: {e}", file.display()))?;
    fs::rename(&tmp, file).map_err(|e| format!("cannot write {}: {e}", file.display()))
}

/// Checks a downloaded release and moves it into place as `content/<id>/<version>/`, with `SHA256SUMS` and its
/// signature saved beside the files in `<version>.sums/`. Keeps the copy before it; removes older ones.
#[allow(clippy::too_many_arguments)] // each argument is one plain input, kept apart on purpose
pub fn place(
    store: &Path,
    id: &str,
    version: &str,
    sums: &[u8],
    sig: &str,
    archive: &[u8],
    pubkey: &str,
    step: &mut dyn FnMut(&str),
) -> Result<PathBuf, String> {
    let v = updates::Version::parse(version).ok_or("not a version")?.to_string();
    step("Checking the signature");
    updates::verify_sig(sums, sig, pubkey)?;
    let list = updates::parse_sums(std::str::from_utf8(sums).map_err(|_| "SHA256SUMS is not text")?)?;
    let dir = store.join(id);
    fs::create_dir_all(&dir).map_err(|e| format!("cannot make {}: {e}", dir.display()))?;
    let part = dir.join(format!(".{v}.partial"));
    let _ = fs::remove_dir_all(&part);
    step("Unpacking");
    let res = (|| {
        unpack(archive, &part)?;
        step("Checking every file");
        updates::verify_tree(&part, &list)
    })();
    if let Err(e) = res {
        let _ = fs::remove_dir_all(&part);
        return Err(e);
    }
    step("Installing");
    let final_dir = dir.join(&v);
    let sums_dir = dir.join(format!("{v}.sums"));
    let _ = fs::remove_dir_all(&final_dir);
    let _ = fs::remove_dir_all(&sums_dir);
    fs::rename(&part, &final_dir).map_err(|e| format!("cannot move the new copy into place: {e}"))?;
    fs::create_dir_all(&sums_dir).map_err(|e| e.to_string())?;
    fs::write(sums_dir.join("SHA256SUMS"), sums).map_err(|e| e.to_string())?;
    fs::write(sums_dir.join("SHA256SUMS.sig"), sig).map_err(|e| e.to_string())?;
    let before = current(store, id);
    write_atomic(&dir.join("CURRENT"), &v)?;
    if let Some(b) = before.filter(|b| *b != v) {
        write_atomic(&dir.join("PREVIOUS"), &b)?;
    }
    prune(
        &dir,
        &[
            Some(v),
            fs::read_to_string(dir.join("PREVIOUS"))
                .ok()
                .map(|s| s.trim().to_string()),
        ],
    );
    Ok(final_dir)
}

/// The copy kept before the one in use, if any.
pub fn previous(store: &Path, id: &str) -> Option<String> {
    let v = fs::read_to_string(store.join(id).join("PREVIOUS")).ok()?;
    updates::Version::parse(v.trim()).map(|v| v.to_string())
}

/// ROLL BACK: puts the kept copy back in use. It is checked again first, as at install (its signed list's signature,
/// then every file), so a copy changed on disk is never put back. The two swap, so a second roll back returns to the
/// newer one. Returns (from, to).
pub fn roll_back(store: &Path, id: &str, pubkey: &str) -> Result<(String, String), String> {
    let dir = store.join(id);
    let cur = current(store, id).ok_or("nothing is installed to roll back from")?;
    let prev = previous(store, id).ok_or("there is no earlier copy to roll back to")?;
    if prev == cur {
        return Err("the kept copy is the one in use".into());
    }
    let sums_dir = dir.join(format!("{prev}.sums"));
    let sums = fs::read(sums_dir.join("SHA256SUMS")).map_err(|_| "the earlier copy has no signed file list")?;
    let sig = fs::read_to_string(sums_dir.join("SHA256SUMS.sig")).map_err(|_| "the earlier copy has no signature")?;
    updates::verify_sig(&sums, &sig, pubkey)?;
    let list = updates::parse_sums(std::str::from_utf8(&sums).map_err(|_| "SHA256SUMS is not text")?)?;
    updates::verify_tree(&dir.join(&prev), &list)?;
    write_atomic(&dir.join("CURRENT"), &prev)?;
    write_atomic(&dir.join("PREVIOUS"), &cur)?;
    Ok((cur, prev))
}

/// Removes old installed versions except the ones still kept.
fn prune(dir: &Path, keep: &[Option<String>]) {
    let keep: Vec<&str> = keep.iter().flatten().map(String::as_str).collect();
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let ver = name.strip_suffix(".sums").unwrap_or(&name);
            if updates::Version::parse(ver).is_some() && !keep.contains(&ver) {
                let _ = fs::remove_dir_all(e.path());
            }
        }
    }
}

/// The sha256 of one installed file.
fn sha(p: &Path) -> Result<String, String> {
    fs::read(p)
        .map(|b| hex::encode(Sha256::digest(&b)))
        .map_err(|e| format!("cannot read {}: {e}", p.display()))
}

/// Copies one file, making its folder first.
fn copy(from: &Path, to: &Path) -> Result<(), String> {
    if let Some(d) = to.parent() {
        fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    fs::copy(from, to)
        .map(|_| ())
        .map_err(|e| format!("cannot copy {}: {e}", from.display()))
}

/// True for the files that come from the Amazing3D release rather than the kit.
fn is_a3d(rel: &str) -> bool {
    rel.starts_with("amazing3d/") || rel == "AMAZING3D-LICENSE.txt" || rel == "AMAZING3D-NOTICE.txt"
}

/// Builds the live kit `live/<version>/kit/` from the bundled kit and the installed Amazing3D release, with a
/// manifest that lists every file, so the engine's own check on every call holds as for the bundled kit.
pub fn build_live(
    bundled: &Path,
    release: &Path,
    sums_dir: &Path,
    live: &Path,
    version: &str,
) -> Result<PathBuf, String> {
    let src = manifest::verify(bundled)?;
    let v = updates::Version::parse(version).ok_or("not a version")?.to_string();
    let part = live.join(format!(".{v}.partial"));
    let _ = fs::remove_dir_all(&part);
    let kit = part.join("kit");
    let mut files: BTreeMap<String, String> = BTreeMap::new();
    for (rel, h) in &src.files {
        if is_a3d(rel) {
            continue;
        }
        copy(&bundled.join(rel), &kit.join(rel))?;
        files.insert(rel.clone(), h.clone());
    }
    let a3d = release.join("amazing3d");
    if !a3d.is_dir() {
        return Err("the release has no amazing3d folder".into());
    }
    let mut stack = vec![a3d.clone()];
    while let Some(d) = stack.pop() {
        for e in fs::read_dir(&d).map_err(|e| e.to_string())? {
            let p = e.map_err(|e| e.to_string())?.path();
            if p.is_dir() {
                stack.push(p);
                continue;
            }
            let rel = format!(
                "amazing3d/{}",
                p.strip_prefix(&a3d)
                    .map_err(|e| e.to_string())?
                    .to_string_lossy()
                    .replace('\\', "/")
            );
            copy(&p, &kit.join(&rel))?;
            files.insert(rel, sha(&p)?);
        }
    }
    for (from, to) in [("LICENSE", "AMAZING3D-LICENSE.txt"), ("NOTICE", "AMAZING3D-NOTICE.txt")] {
        copy(&release.join(from), &kit.join(to))?;
        files.insert(to.into(), sha(&release.join(from))?);
    }
    let record = serde_json::json!({
        "version": src.version, "sotcCommit": src.sotc_commit,
        "amazing3d": { "repo": "https://github.com/GoliathRulz/Amazing3D.git", "version": v, "commit": "signed release" },
        "files": files,
    });
    fs::write(
        kit.join(manifest::SOURCE_FILE),
        serde_json::to_string_pretty(&record).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    copy(&sums_dir.join("SHA256SUMS"), &part.join("SHA256SUMS"))?;
    copy(&sums_dir.join("SHA256SUMS.sig"), &part.join("SHA256SUMS.sig"))?;
    let final_dir = live.join(&v);
    let _ = fs::remove_dir_all(&final_dir);
    fs::rename(&part, &final_dir).map_err(|e| format!("cannot move the live kit into place: {e}"))?;
    write_atomic(&live.join("CURRENT"), &v)?;
    prune(live, &[Some(v)]);
    Ok(final_dir.join("kit"))
}

/// check_live's answer when an app update brought a new built-in kit: the installed Amazing3D was built on the old one.
pub const STALE: &str = "the live kit was built on another kit";
/// check_live's answer when the built-in kit already carries an Amazing3D as new as the installed one.
pub const SUPERSEDED: &str = "the bundled Amazing3D is as new";

/// What happened to the live kit after an app update.
pub enum Refresh {
    Fine(PathBuf),
    Rebuilt(PathBuf),
    Superseded,
}

/// Runs check_live, and when the live kit only went stale because the app brought a newer built-in kit, rebuilds it
/// from the installed release after checking that release again in full (signature and every file, nothing extra),
/// then runs the whole check_live once more. Nothing is loosened: any other failure is returned as it was.
pub fn refresh_live(bundled: &Path, store: &Path, live: &Path, pubkey: &str) -> Result<Refresh, String> {
    match check_live(bundled, live, pubkey) {
        Ok(k) => Ok(Refresh::Fine(k)),
        Err(e) if e == SUPERSEDED => Ok(Refresh::Superseded),
        Err(e) if e == STALE => {
            let v = current(store, "amazing3d")
                .ok_or("the installed Amazing3D copy is missing; install it again from the updates banner")?;
            let rel = store.join("amazing3d").join(&v);
            let sums_dir = store.join("amazing3d").join(format!("{v}.sums"));
            let sums =
                fs::read(sums_dir.join("SHA256SUMS")).map_err(|_| "the installed Amazing3D has no SHA256SUMS")?;
            let sig = fs::read_to_string(sums_dir.join("SHA256SUMS.sig"))
                .map_err(|_| "the installed Amazing3D has no signature")?;
            updates::verify_sig(&sums, &sig, pubkey)?;
            let list = updates::parse_sums(std::str::from_utf8(&sums).map_err(|_| "SHA256SUMS is not text")?)?;
            updates::verify_tree(&rel, &list)?;
            build_live(bundled, &rel, &sums_dir, live, &v)?;
            check_live(bundled, live, pubkey).map(Refresh::Rebuilt)
        }
        Err(e) => Err(e),
    }
}

/// The full check of the live kit: newer than the bundled Amazing3D, built on this app's bundled kit, signature good,
/// every Amazing3D file against the signed list, every other file against the bundled manifest, nothing extra.
pub fn check_live(bundled: &Path, live: &Path, pubkey: &str) -> Result<PathBuf, String> {
    let v = fs::read_to_string(live.join("CURRENT")).map_err(|_| "no live kit")?;
    let v = updates::Version::parse(v.trim()).ok_or("the live kit's version cannot be read")?;
    let src = manifest::verify(bundled)?;
    if let Some(b) = src.amazing3d.as_ref().and_then(|p| updates::Version::parse(&p.version)) {
        if v <= b {
            return Err(SUPERSEDED.into());
        }
    }
    let root = live.join(v.to_string());
    let sums = fs::read(root.join("SHA256SUMS")).map_err(|_| "the live kit has no SHA256SUMS")?;
    let sig = fs::read_to_string(root.join("SHA256SUMS.sig")).map_err(|_| "the live kit has no signature")?;
    updates::verify_sig(&sums, &sig, pubkey)?;
    let list = updates::parse_sums(std::str::from_utf8(&sums).map_err(|_| "SHA256SUMS is not text")?)?;
    let kit = root.join("kit");
    let live_src = manifest::verify(&kit)?;
    if live_src.version != src.version || live_src.sotc_commit != src.sotc_commit {
        return Err(STALE.into());
    }
    let want = |rel: &str| -> Option<String> {
        match rel {
            "AMAZING3D-LICENSE.txt" => list.get("LICENSE").cloned(),
            "AMAZING3D-NOTICE.txt" => list.get("NOTICE").cloned(),
            r if r.starts_with("amazing3d/") => list.get(r).cloned(),
            r => src.files.get(r).cloned(),
        }
    };
    for (rel, h) in &live_src.files {
        let w = want(rel).ok_or_else(|| format!("the live kit holds {rel}, which neither list names"))?;
        if !w.eq_ignore_ascii_case(h) {
            return Err(format!("{rel} in the live kit does not match its signed source"));
        }
    }
    for rel in src.files.keys().filter(|r| !is_a3d(r)) {
        if !live_src.files.contains_key(rel) {
            return Err(format!("the live kit is missing {rel}"));
        }
    }
    for rel in list.keys().filter(|r| r.starts_with("amazing3d/")) {
        if !live_src.files.contains_key(rel) {
            return Err(format!("the live kit is missing {rel}"));
        }
    }
    Ok(kit)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tgz(entries: &[(&str, &[u8])], link: Option<(&str, &str)>) -> Vec<u8> {
        let enc = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        let mut b = tar::Builder::new(enc);
        for (p, d) in entries {
            let mut h = tar::Header::new_gnu();
            h.set_size(d.len() as u64);
            h.set_mode(0o644);
            h.set_entry_type(tar::EntryType::Regular);
            b.append_data(&mut h, p, *d).unwrap();
        }
        if let Some((p, t)) = link {
            let mut h = tar::Header::new_gnu();
            h.set_size(0);
            h.set_entry_type(tar::EntryType::Symlink);
            b.append_link(&mut h, p, t).unwrap();
        }
        b.into_inner().unwrap().finish().unwrap()
    }

    fn tmp(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ds-inst-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn unpack_drops_the_top_folder_and_refuses_links() {
        let d = tmp("unpack");
        let n = unpack(
            &tgz(&[("Repo-v1/a/b.txt", b"hi"), ("Repo-v1/SHA256SUMS", b"x")], None),
            &d,
        )
        .unwrap();
        assert_eq!(n, 2);
        assert_eq!(fs::read(d.join("a/b.txt")).unwrap(), b"hi");
        let d2 = tmp("unpack-link");
        assert!(unpack(
            &tgz(&[("Repo-v1/a.txt", b"x")], Some(("Repo-v1/evil", "/etc/passwd"))),
            &d2
        )
        .unwrap_err()
        .contains("link"));
        let _ = fs::remove_dir_all(&d);
        let _ = fs::remove_dir_all(&d2);
    }

    #[test]
    fn place_refuses_without_a_good_signature_and_leaves_nothing() {
        let store = tmp("place");
        let mut steps = Vec::new();
        let r = place(
            &store,
            "rules",
            "1.4.0",
            b"x",
            "",
            &tgz(&[("R/a", b"a")], None),
            "",
            &mut |s: &str| steps.push(s.to_string()),
        );
        assert!(r.unwrap_err().contains("not set"));
        assert!(current(&store, "rules").is_none());
        assert!(!store.join("rules").join("1.4.0").exists());
        let _ = fs::remove_dir_all(&store);
    }

    #[test]
    fn urls_are_built_from_the_fixed_repository() {
        let (s, g, a) = urls(updates::source("rules").unwrap(), "1.4.0");
        assert_eq!(
            s,
            "https://github.com/GoliathRulz/Reactive_Harness_Engineering/releases/download/v1.4.0/SHA256SUMS"
        );
        assert!(g.ends_with("/v1.4.0/SHA256SUMS.sig"));
        assert_eq!(
            a,
            "https://codeload.github.com/GoliathRulz/Reactive_Harness_Engineering/tar.gz/refs/tags/v1.4.0"
        );
    }

    #[test]
    fn prune_keeps_current_and_previous() {
        let d = tmp("prune");
        for v in ["1.0.0", "1.0.1", "1.0.2", "1.0.0.sums", "1.0.2.sums"] {
            fs::create_dir_all(d.join(v)).unwrap();
        }
        prune(&d, &[Some("1.0.2".into()), Some("1.0.1".into())]);
        let mut left: Vec<String> = fs::read_dir(&d)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect();
        left.sort();
        assert_eq!(left, vec!["1.0.1", "1.0.2", "1.0.2.sums"]);
        let _ = fs::remove_dir_all(&d);
    }
    /// A throwaway key made inside the test, in the same base64 form `tauri signer` uses.
    fn test_key() -> (String, impl Fn(&[u8]) -> String) {
        use base64::Engine;
        let b = base64::engine::general_purpose::STANDARD;
        let kp = minisign::KeyPair::generate_unencrypted_keypair().unwrap();
        let pk = b.encode(kp.pk.to_box().unwrap().to_string());
        let sk = kp.sk;
        (pk, move |data: &[u8]| {
            let sig = minisign::sign(None, &sk, std::io::Cursor::new(data), None, None).unwrap();
            b.encode(sig.to_string())
        })
    }

    #[test]
    fn roll_back_swaps_to_the_kept_copy_only_when_it_still_checks_out() {
        let (pk, sign) = test_key();
        let store = tmp("rollback");
        let h = |d: &[u8]| hex::encode(Sha256::digest(d));
        let put = |v: &str, body: &[u8]| {
            let sums = format!("{}  a.txt\n", h(body));
            let arc = tgz(
                &[
                    (&format!("R-{v}/a.txt"), body),
                    (&format!("R-{v}/SHA256SUMS"), sums.as_bytes()),
                ],
                None,
            );
            place(
                &store,
                "rules",
                v,
                sums.as_bytes(),
                &sign(sums.as_bytes()),
                &arc,
                &pk,
                &mut |_: &str| {},
            )
            .unwrap();
        };
        assert!(roll_back(&store, "rules", &pk).is_err(), "nothing installed");
        put("1.4.0", b"old");
        assert!(roll_back(&store, "rules", &pk).unwrap_err().contains("no earlier copy"));
        put("1.5.0", b"new");
        assert_eq!(previous(&store, "rules").as_deref(), Some("1.4.0"));
        assert_eq!(
            roll_back(&store, "rules", &pk).unwrap(),
            ("1.5.0".to_string(), "1.4.0".to_string())
        );
        assert_eq!(current(&store, "rules").as_deref(), Some("1.4.0"));
        assert_eq!(previous(&store, "rules").as_deref(), Some("1.5.0"));
        // a changed file in the kept copy is refused, and nothing switches
        fs::write(store.join("rules/1.5.0/a.txt"), "evil").unwrap();
        assert!(roll_back(&store, "rules", &pk).is_err());
        assert_eq!(current(&store, "rules").as_deref(), Some("1.4.0"));
        // another key's signature is refused
        fs::write(store.join("rules/1.5.0/a.txt"), "new").unwrap();
        let (other_pk, _) = test_key();
        assert!(roll_back(&store, "rules", &other_pk).is_err());
        assert_eq!(roll_back(&store, "rules", &pk).unwrap().1, "1.5.0");
        let _ = fs::remove_dir_all(&store);
    }

    #[test]
    fn signed_release_installs_builds_a_live_kit_and_any_change_is_caught() {
        let (pk, sign) = test_key();
        let root = tmp("e2e");
        // The bundled kit: one engine file and an older Amazing3D.
        let bundled = root.join("bundled");
        fs::create_dir_all(bundled.join("amazing3d")).unwrap();
        fs::write(bundled.join("start.mjs"), "engine").unwrap();
        fs::write(bundled.join("amazing3d/rules.json"), "old").unwrap();
        let h = |d: &[u8]| hex::encode(Sha256::digest(d));
        let rec = serde_json::json!({"version":"2.0.0","sotcCommit":"abc","amazing3d":{"version":"1.0.0","commit":"x"},
            "files":{"start.mjs":h(b"engine"),"amazing3d/rules.json":h(b"old")}});
        fs::write(bundled.join(manifest::SOURCE_FILE), rec.to_string()).unwrap();
        // The release: amazing3d/, LICENSE, NOTICE and checks/, listed in SHA256SUMS.
        let files: [(&str, &[u8]); 5] = [
            ("amazing3d/rules.json", b"new"),
            ("amazing3d/studio/a.js", b"js"),
            ("LICENSE", b"L"),
            ("NOTICE", b"N"),
            ("checks/c.py", b"py"),
        ];
        let sums: String = files.iter().map(|(p, d)| format!("{}  {}\n", h(d), p)).collect();
        let mut arc: Vec<(String, Vec<u8>)> = files
            .iter()
            .map(|(p, d)| (format!("Amazing3D-1.0.1/{p}"), d.to_vec()))
            .collect();
        arc.push(("Amazing3D-1.0.1/SHA256SUMS".into(), sums.clone().into_bytes()));
        let arc_ref: Vec<(&str, &[u8])> = arc.iter().map(|(p, d)| (p.as_str(), d.as_slice())).collect();
        let archive = tgz(&arc_ref, None);
        let sig = sign(sums.as_bytes());
        let store = root.join("content");
        // A list signed by another key is refused.
        let (_, other) = test_key();
        assert!(place(
            &store,
            "amazing3d",
            "1.0.1",
            sums.as_bytes(),
            &other(sums.as_bytes()),
            &archive,
            &pk,
            &mut |_: &str| {}
        )
        .unwrap_err()
        .contains("does not match"));
        // A file the list does not hold is refused.
        let mut extra = arc_ref.clone();
        extra.push(("Amazing3D-1.0.1/planted.js", b"x"));
        assert!(place(
            &store,
            "amazing3d",
            "1.0.1",
            sums.as_bytes(),
            &sig,
            &tgz(&extra, None),
            &pk,
            &mut |_: &str| {}
        )
        .unwrap_err()
        .contains("not in SHA256SUMS"));
        assert!(current(&store, "amazing3d").is_none());
        // The real one installs.
        let rel = place(
            &store,
            "amazing3d",
            "1.0.1",
            sums.as_bytes(),
            &sig,
            &archive,
            &pk,
            &mut |_: &str| {},
        )
        .unwrap();
        assert_eq!(current(&store, "amazing3d").as_deref(), Some("1.0.1"));
        let live = root.join("live");
        let kit = build_live(&bundled, &rel, &store.join("amazing3d/1.0.1.sums"), &live, "1.0.1").unwrap();
        assert_eq!(fs::read_to_string(kit.join("amazing3d/rules.json")).unwrap(), "new");
        assert!(!kit.join("checks").exists());
        assert_eq!(check_live(&bundled, &live, &pk).unwrap(), kit);
        assert_eq!(manifest::verify(&kit).unwrap().amazing3d.unwrap().version, "1.0.1");
        // An app update with a new built-in kit makes the live kit stale; refresh_live rebuilds it on the new kit.
        let mut rec2 = rec.clone();
        rec2["version"] = serde_json::json!("9.9.9");
        fs::write(bundled.join(manifest::SOURCE_FILE), rec2.to_string()).unwrap();
        assert_eq!(check_live(&bundled, &live, &pk).unwrap_err(), STALE);
        assert!(matches!(
            refresh_live(&bundled, &store, &live, &pk).unwrap(),
            Refresh::Rebuilt(_)
        ));
        assert!(matches!(
            refresh_live(&bundled, &store, &live, &pk).unwrap(),
            Refresh::Fine(_)
        ));
        // A stale live kit whose stored release was tampered with is never rebuilt.
        fs::write(bundled.join(manifest::SOURCE_FILE), rec.to_string()).unwrap();
        fs::write(rel.join("amazing3d/studio/a.js"), "evil").unwrap();
        assert!(refresh_live(&bundled, &store, &live, &pk).is_err());
        fs::write(rel.join("amazing3d/studio/a.js"), "js").unwrap();
        build_live(&bundled, &rel, &store.join("amazing3d/1.0.1.sums"), &live, "1.0.1").unwrap();
        // Tampering with an Amazing3D file and its manifest line together is still caught by the signed list.
        fs::write(kit.join("amazing3d/rules.json"), "evil").unwrap();
        let mut m: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(kit.join(manifest::SOURCE_FILE)).unwrap()).unwrap();
        m["files"]["amazing3d/rules.json"] = serde_json::json!(h(b"evil"));
        fs::write(kit.join(manifest::SOURCE_FILE), m.to_string()).unwrap();
        assert!(check_live(&bundled, &live, &pk).unwrap_err().contains("signed source"));
        // A wrong key never accepts the live kit.
        let (pk2, _) = test_key();
        assert!(check_live(&bundled, &live, &pk2).is_err());
        let _ = fs::remove_dir_all(&root);
    }
}

//! Samantha's speech engine, the optional part "speech". Kokoro 82M v1.0 in full precision on ONNX Runtime, run by the
//! bundled Node with the app's own compiled-in script (engine/speak.mjs), fully offline.
//!
//! Nothing downloads until the person turns the part on and presses Install. Every address, size and hash comes from
//! speech-pins.json (written by tools/speech-pins.mjs, compiled in): a download is refused past its pinned size and
//! opened only once its hash matches; only the files the pins name are kept, and every kept file is checked again
//! (SHA-256, nothing extra, no links) before the engine first starts in each run of the app. The engine runs with
//! Node's permission model: it may read only the installed speech folder and write nothing.
//! Flow: install downloads the pinned model files and checks each hash; start runs engine/speak.mjs with the bundled
//! Node on a local port; say sends one sentence and returns the audio; health.rs restarts it if it stops.
//! Works with: lib.rs (speech_* commands), engine/speak.mjs, speech-pins.json, health.rs, ui/samstage.js and
//! ui/help.js.

use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, Instant};

/// The speech engine's pinned downloads and the script that runs it, compiled into the app.
const PINS: &str = include_str!("../speech-pins.json");
const SCRIPT: &str = include_str!("../engine/speak.mjs");
/// Hosts a speech download may come from or be redirected to (GitHub release files and the npm registry).
const HOSTS: [&str; 4] = [
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "registry.npmjs.org",
];
/// Longest text the page may ask for in one go (the chat sends one sentence at a time).
pub const MAX_TEXT: usize = 600;
/// One answer may take this long (a long sentence is about 3 seconds on a 4-core machine).
const SAY_LIMIT: Duration = Duration::from_secs(90);
/// The model is loaded once; after this long with nothing said the engine is stopped to give its memory back.
pub const IDLE: Duration = Duration::from_secs(10 * 60);
pub const RATE: u32 = 24_000;

#[derive(Deserialize)]
pub struct Source {
    pub id: String,
    pub url: String,
    pub kind: String,
    pub size: u64,
    pub sha256: String,
    pub keep: BTreeMap<String, String>,
}

#[derive(Deserialize)]
pub struct Pins {
    pub version: String,
    pub sources: Vec<Source>,
    pub files: BTreeMap<String, BTreeMap<String, String>>,
}

/// The pinned versions and hashes of every speech download, compiled in.
pub fn pins() -> Pins {
    serde_json::from_str(PINS).expect("speech-pins.json is compiled in and valid")
}

/// The name of this computer's platform in the pins, or None when speech is not offered here.
pub fn platform() -> Option<&'static str> {
    if cfg!(all(windows, target_arch = "x86_64")) {
        Some("win32-x64")
    } else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        Some("linux-x64")
    } else {
        None
    }
}

/// The files kept on this platform, by their place in the speech folder, with their SHA-256.
pub fn files(p: &Pins) -> Result<&BTreeMap<String, String>, String> {
    let plat = platform().ok_or("The speech engine is not offered on this kind of computer yet.")?;
    p.files
        .get(plat)
        .ok_or_else(|| "The speech engine is not offered on this kind of computer yet.".to_string())
}

/// How big the download is, in bytes.
pub fn download_size(p: &Pins) -> u64 {
    p.sources.iter().map(|s| s.size).sum()
}

/// The folder of the pinned version inside `root` (the app's data folder `speech/`).
pub fn version_dir(root: &Path, p: &Pins) -> PathBuf {
    root.join(&p.version)
}

/// True when every pinned speech file is installed and matches its hash.
pub fn installed(root: &Path) -> bool {
    let p = pins();
    version_dir(root, &p).join("READY").is_file()
}

/// The sha256 of a file, read in pieces so big models fit in memory.
fn sha_file(path: &Path) -> Result<String, String> {
    let mut f = fs::File::open(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f
            .read(&mut buf)
            .map_err(|e| format!("cannot read {}: {e}", path.display()))?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(hex(&h.finalize()))
}

/// Writes bytes as lower case hex text.
fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// A place from the pins: plain relative parts only.
fn safe_rel(rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    if rel.is_empty() || p.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err(format!("unsafe place in the speech pins: {rel}"));
    }
    Ok(p.to_path_buf())
}

/// Every pinned file is there with its hash, and nothing else is (no extra file, no link), READY aside.
pub fn verify(dir: &Path, want: &BTreeMap<String, String>) -> Result<(), String> {
    let mut seen = 0usize;
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for e in fs::read_dir(&d).map_err(|e| format!("cannot read {}: {e}", d.display()))? {
            let e = e.map_err(|e| e.to_string())?;
            let path = e.path();
            let kind = e.file_type().map_err(|e| e.to_string())?;
            let rel = path
                .strip_prefix(dir)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            if kind.is_symlink() {
                return Err(format!("the speech folder holds a link: {rel}"));
            }
            if kind.is_dir() {
                stack.push(path);
                continue;
            }
            if rel == "READY" {
                continue;
            }
            let pinned = want
                .get(&rel)
                .ok_or_else(|| format!("the speech folder holds a file it should not: {rel}"))?;
            if &sha_file(&path)? != pinned {
                return Err(format!("a speech file was changed: {rel}"));
            }
            seen += 1;
        }
    }
    if seen != want.len() {
        return Err(format!("the speech folder is missing {} file(s)", want.len() - seen));
    }
    Ok(())
}

/// Writes a new file only when nothing is at that path yet.
fn write_new(path: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(d) = path.parent() {
        fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .and_then(|mut f| f.write_all(data))
        .map_err(|e| format!("cannot write {}: {e}", path.display()))
}

/// One entry of a NumPy .npz (a zip), stored uncompressed, found through the central directory.
pub fn npz_entry<'a>(buf: &'a [u8], name: &str) -> Result<&'a [u8], String> {
    let u16at = |i: usize| -> Result<usize, String> {
        buf.get(i..i + 2)
            .map(|b| u16::from_le_bytes([b[0], b[1]]) as usize)
            .ok_or("the voices file is cut short".into())
    };
    let u32at = |i: usize| -> Result<usize, String> {
        buf.get(i..i + 4)
            .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize)
            .ok_or("the voices file is cut short".into())
    };
    if buf.len() < 22 {
        return Err("the voices file is not a zip".into());
    }
    let mut e = buf.len() - 22;
    loop {
        if u32at(e)? == 0x0605_4b50 {
            break;
        }
        if e == 0 {
            return Err("the voices file is not a zip".into());
        }
        e -= 1;
    }
    let count = u16at(e + 10)?;
    let mut c = u32at(e + 16)?;
    for _ in 0..count {
        if u32at(c)? != 0x0201_4b50 {
            return Err("the voices file's directory is broken".into());
        }
        let (method, size) = (u16at(c + 10)?, u32at(c + 20)?);
        let (nl, xl, cl, local) = (u16at(c + 28)?, u16at(c + 30)?, u16at(c + 32)?, u32at(c + 42)?);
        if buf.get(c + 46..c + 46 + nl) == Some(name.as_bytes()) {
            if method != 0 {
                return Err(format!("{name} is compressed"));
            }
            let start = local + 30 + u16at(local + 26)? + u16at(local + 28)?;
            return buf
                .get(start..start + size)
                .ok_or_else(|| "the voices file is cut short".to_string());
        }
        c += 46 + nl + xl + cl;
    }
    Err(format!("{name} is not in the voices file"))
}

/// Takes the pinned files out of a downloaded source into `dir`. Only names the pins list for this platform are kept.
pub fn extract(src: &Source, data: &Path, dir: &Path, want: &BTreeMap<String, String>) -> Result<usize, String> {
    let mut n = 0;
    match src.kind.as_str() {
        "file" => {
            let to = src.keep.get("").ok_or("the pins name no place for the file")?;
            let out = dir.join(safe_rel(to)?);
            if let Some(d) = out.parent() {
                fs::create_dir_all(d).map_err(|e| e.to_string())?;
            }
            fs::rename(data, &out)
                .or_else(|_| fs::copy(data, &out).map(|_| ()))
                .map_err(|e| format!("cannot place {to}: {e}"))?;
            n += 1;
        }
        "npz" => {
            let buf = fs::read(data).map_err(|e| e.to_string())?;
            for (from, to) in &src.keep {
                write_new(&dir.join(safe_rel(to)?), npz_entry(&buf, from)?)?;
                n += 1;
            }
        }
        "tgz" => {
            let f = fs::File::open(data).map_err(|e| e.to_string())?;
            let mut ar = tar::Archive::new(flate2::read::GzDecoder::new(f));
            for entry in ar.entries().map_err(|e| format!("the package cannot be read: {e}"))? {
                let mut entry = entry.map_err(|e| format!("the package cannot be read: {e}"))?;
                if !entry.header().entry_type().is_file() {
                    continue;
                }
                let name = entry
                    .path()
                    .map_err(|e| e.to_string())?
                    .to_string_lossy()
                    .replace('\\', "/");
                let Some(to) = src.keep.get(&name) else { continue };
                if !want.contains_key(to) {
                    continue;
                } // another platform's file
                let mut bytes = Vec::new();
                entry
                    .read_to_end(&mut bytes)
                    .map_err(|e| format!("cannot read {name}: {e}"))?;
                write_new(&dir.join(safe_rel(to)?), &bytes)?;
                n += 1;
            }
        }
        k => return Err(format!("unknown kind of speech download: {k}")),
    }
    Ok(n)
}

/// The HTTPS client used for speech downloads, with fixed time limits.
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
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| format!("cannot start the download: {e}"))
}

/// Streams one pinned source to `to`, hashing as it goes; refused past the pinned size or on a hash mismatch.
pub async fn fetch(client: &reqwest::Client, src: &Source, to: &Path, mut tick: impl FnMut(u64)) -> Result<(), String> {
    let first = src.url.split('/').nth(2).unwrap_or("");
    if !src.url.starts_with("https://") || !HOSTS.contains(&first) {
        return Err(format!("not a pinned speech host: {}", src.url));
    }
    let mut res = client
        .get(&src.url)
        .send()
        .await
        .map_err(|e| format!("cannot reach {first}: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("{first} answered {} for {}", res.status().as_u16(), src.id));
    }
    if res.content_length().map(|n| n != src.size).unwrap_or(false) {
        return Err(format!("{} is not the pinned size", src.id));
    }
    let mut f = fs::File::create(to).map_err(|e| format!("cannot write the download: {e}"))?;
    let mut h = Sha256::new();
    let mut got = 0u64;
    while let Some(chunk) = res.chunk().await.map_err(|e| format!("the download broke off: {e}"))? {
        got += chunk.len() as u64;
        if got > src.size {
            return Err(format!("{} is larger than pinned", src.id));
        }
        h.update(&chunk);
        f.write_all(&chunk)
            .map_err(|e| format!("cannot write the download: {e}"))?;
        tick(chunk.len() as u64);
    }
    f.flush().map_err(|e| e.to_string())?;
    if got != src.size || hex(&h.finalize()) != src.sha256 {
        return Err(format!("{} does not match its pinned hash", src.id));
    }
    Ok(())
}

/// Removes every speech version but `keep` (and any half-made folder).
pub fn prune(root: &Path, keep: Option<&str>) {
    if let Ok(rd) = fs::read_dir(root) {
        for e in rd.flatten() {
            if keep.map(|k| e.file_name().to_string_lossy() != k).unwrap_or(true) {
                let _ = fs::remove_dir_all(e.path());
            }
        }
    }
}

/// Builds the folder in `<version>.part`, checks it in full, then moves it into place and marks it READY.
pub fn finish(root: &Path, part: &Path, p: &Pins) -> Result<(), String> {
    let _ = fs::remove_dir_all(part.join("_dl"));
    verify(part, files(p)?)?;
    let dir = version_dir(root, p);
    let _ = fs::remove_dir_all(&dir);
    fs::rename(part, &dir).map_err(|e| format!("cannot put the speech engine in place: {e}"))?;
    fs::write(dir.join("READY"), &p.version).map_err(|e| e.to_string())?;
    prune(root, Some(&p.version));
    Ok(())
}

/// The text the page may ask to hear: trimmed, control characters dropped, 1 to MAX_TEXT characters.
pub fn clean_text(t: &str) -> Result<String, String> {
    let s: String = t
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if s.is_empty() {
        return Err("Nothing to say.".into());
    }
    if s.chars().count() > MAX_TEXT {
        return Err(format!("Samantha reads up to {MAX_TEXT} characters at a time."));
    }
    Ok(s)
}

/// A WAV file (16-bit mono) around the engine's samples, for the window's audio player.
pub fn wav(pcm: &[u8]) -> Vec<u8> {
    let mut b = Vec::with_capacity(44 + pcm.len());
    b.extend_from_slice(b"RIFF");
    b.extend_from_slice(&(36 + pcm.len() as u32).to_le_bytes());
    b.extend_from_slice(b"WAVEfmt ");
    b.extend_from_slice(&16u32.to_le_bytes());
    b.extend_from_slice(&1u16.to_le_bytes());
    b.extend_from_slice(&1u16.to_le_bytes());
    b.extend_from_slice(&RATE.to_le_bytes());
    b.extend_from_slice(&(RATE * 2).to_le_bytes());
    b.extend_from_slice(&2u16.to_le_bytes());
    b.extend_from_slice(&16u16.to_le_bytes());
    b.extend_from_slice(b"data");
    b.extend_from_slice(&(pcm.len() as u32).to_le_bytes());
    b.extend_from_slice(pcm);
    b
}

/// The running engine: one Node process that keeps the model loaded.
pub struct Engine {
    child: crate::step::Step,
    reader: Option<std::thread::JoinHandle<()>>,
    stdin: ChildStdin,
    lines: Receiver<String>,
    pub last: Instant,
}

impl Drop for Engine {
    /// Stops the speech engine process and waits for it when the handle is dropped.
    fn drop(&mut self) {
        self.child.finish();
        if let Some(reader) = self.reader.take() {
            let _ = reader.join();
        }
    }
}

#[derive(Deserialize)]
struct Answer {
    ok: bool,
    #[serde(default)]
    pcm: String,
    #[serde(default)]
    error: String,
}

impl Engine {
    /// Whether the engine's process is still running.
    pub fn alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    /// Starts the engine on a checked folder: the bundled Node, the compiled-in script, Node's permission model
    /// (read only the speech folder, no writes, no child processes, no workers; native add-ons allowed because ONNX
    /// Runtime is one), the same short list of variables as every engine run, no window.
    pub fn start(node: &Path, dir: &Path) -> Result<Engine, String> {
        let dir = dunce::simplified(dir).to_path_buf();
        let mut cmd = Command::new(node);
        cmd.arg("--permission")
            .arg(format!("--allow-fs-read={}", dir.display()))
            .arg("--allow-addons")
            .arg("--disable-warning=SecurityWarning")
            .arg("--input-type=module")
            .arg("-e")
            .arg(SCRIPT)
            .arg(&dir)
            .current_dir(&dir)
            .env_clear()
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        for k in crate::engine::KEEP_ENV {
            if let Some(v) = std::env::var_os(k) {
                cmd.env(k, v);
            }
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000);
        }
        let mut child =
            crate::step::Step::spawn(&mut cmd).map_err(|e| format!("cannot start the speech engine: {e}"))?;
        let stdin = child.stdin.take().ok_or("the speech engine has no input")?;
        let out = child.stdout.take().ok_or("the speech engine has no output")?;
        let (tx, rx) = mpsc::sync_channel(2);
        let reader = std::thread::spawn(move || {
            let mut output = BufReader::new(out);
            loop {
                let mut line = String::new();
                match output.by_ref().take(32 * 1024 * 1024 + 1).read_line(&mut line) {
                    Ok(0) | Err(_) => break,
                    Ok(n) if n > 32 * 1024 * 1024 => break,
                    _ => {}
                }
                if tx.try_send(line).is_err() {
                    break;
                }
            }
        });
        let e = Engine {
            child,
            reader: Some(reader),
            stdin,
            lines: rx,
            last: Instant::now(),
        };
        let first = e.lines.recv_timeout(Duration::from_secs(60)).map_err(|_| {
            "the speech engine did not start (on Windows it needs the Microsoft Visual C++ runtime)".to_string()
        })?;
        if !first.contains("\"ready\":true") {
            return Err("the speech engine did not start".into());
        }
        Ok(e)
    }

    /// Says one text; returns 16-bit mono samples at 24 kHz.
    pub fn say(&mut self, text: &str) -> Result<Vec<u8>, String> {
        use base64::Engine as _;
        let job = serde_json::json!({ "text": text }).to_string();
        writeln!(self.stdin, "{job}")
            .and_then(|_| self.stdin.flush())
            .map_err(|_| "the speech engine stopped".to_string())?;
        let line = self
            .lines
            .recv_timeout(SAY_LIMIT)
            .map_err(|_| "the speech engine took too long and was stopped".to_string())?;
        self.last = Instant::now();
        let a: Answer = serde_json::from_str(&line)
            .map_err(|_| "the speech engine gave an answer that could not be read".to_string())?;
        if !a.ok {
            return Err(format!("Samantha could not say that: {}", a.error));
        }
        base64::engine::general_purpose::STANDARD
            .decode(a.pcm.as_bytes())
            .map_err(|_| "the speech engine's sound could not be read".into())
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn live_speech_spells_words_like_the_recorded_lines() {
        let block = |s: &str| {
            let a = s.find("// EAR-START").unwrap();
            let b = s.find("// EAR-END").unwrap();
            s[a..b].lines().skip(1).collect::<Vec<_>>().join("\n")
        };
        let tool = include_str!("../../tools/samantha-voice.mjs");
        assert_eq!(block(super::SCRIPT), block(tool));
        assert!(super::SCRIPT.contains("speak(ear(job.text))"));
        assert!(block(tool).contains("'A-I'"));
    }
    use super::*;

    #[test]
    fn pins_are_whole_and_safe() {
        let p = pins();
        assert_eq!(p.sources.len(), 5);
        for s in &p.sources {
            assert!(s.url.starts_with("https://"), "{}", s.url);
            assert!(HOSTS.contains(&s.url.split('/').nth(2).unwrap()), "{}", s.url);
            assert_eq!(s.sha256.len(), 64);
            for to in s.keep.values() {
                safe_rel(to).unwrap();
            }
        }
        for plat in ["win32-x64", "linux-x64"] {
            let f = &p.files[plat];
            for must in [
                "kokoro-v1.0.onnx",
                "af_heart.npy",
                "node_modules/phonemizer/dist/phonemizer.js",
                "node_modules/onnxruntime-node/dist/index.js",
            ] {
                assert!(f.contains_key(must), "{plat} lacks {must}");
            }
            // Only open source parts: no DirectML or its compiler.
            assert!(f.keys().all(|k| !k.contains("DirectML") && !k.contains("dxcompiler")));
            // Every kept file comes from a source.
            for k in f.keys() {
                assert!(
                    p.sources.iter().any(|s| s.keep.values().any(|v| v == k)),
                    "{k} has no source"
                );
            }
        }
    }

    #[test]
    fn text_is_capped_and_cleaned() {
        assert_eq!(clean_text("  Hi\u{0}there\n ").unwrap(), "Hi there");
        assert!(clean_text("   ").is_err());
        assert!(clean_text(&"a".repeat(MAX_TEXT + 1)).is_err());
        assert!(safe_rel("../x").is_err() && safe_rel("/x").is_err() && safe_rel("").is_err());
    }

    #[test]
    fn npz_reads_a_stored_entry_and_verify_catches_changes() {
        // A tiny zip with one stored entry, written by hand.
        let data = b"hello";
        let name = b"af_heart.npy";
        let mut z = Vec::new();
        z.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        z.extend_from_slice(&[20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        z.extend_from_slice(&(data.len() as u32).to_le_bytes());
        z.extend_from_slice(&(data.len() as u32).to_le_bytes());
        z.extend_from_slice(&(name.len() as u16).to_le_bytes());
        z.extend_from_slice(&0u16.to_le_bytes());
        z.extend_from_slice(name);
        z.extend_from_slice(data);
        let cd = z.len();
        z.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        z.extend_from_slice(&[20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        z.extend_from_slice(&(data.len() as u32).to_le_bytes());
        z.extend_from_slice(&(data.len() as u32).to_le_bytes());
        z.extend_from_slice(&(name.len() as u16).to_le_bytes());
        z.extend_from_slice(&[0; 12]);
        z.extend_from_slice(&0u32.to_le_bytes());
        z.extend_from_slice(name);
        let cdlen = z.len() - cd;
        z.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
        z.extend_from_slice(&[0, 0, 0, 0, 1, 0, 1, 0]);
        z.extend_from_slice(&(cdlen as u32).to_le_bytes());
        z.extend_from_slice(&(cd as u32).to_le_bytes());
        z.extend_from_slice(&0u16.to_le_bytes());
        assert_eq!(npz_entry(&z, "af_heart.npy").unwrap(), data);
        assert!(npz_entry(&z, "other.npy").is_err());

        let dir = std::env::temp_dir().join(format!("ds-speech-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        write_new(&dir.join("a/b.txt"), b"x").unwrap();
        let mut want = BTreeMap::new();
        want.insert("a/b.txt".to_string(), hex(&Sha256::digest(b"x")));
        verify(&dir, &want).unwrap();
        fs::write(dir.join("extra.js"), b"y").unwrap();
        assert!(verify(&dir, &want).unwrap_err().contains("should not"));
        fs::remove_file(dir.join("extra.js")).unwrap();
        fs::write(dir.join("a/b.txt"), b"z").unwrap();
        assert!(verify(&dir, &want).unwrap_err().contains("changed"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn wav_header_is_right() {
        let w = wav(&[0, 0, 1, 0]);
        assert_eq!(&w[0..4], b"RIFF");
        assert_eq!(u32::from_le_bytes([w[24], w[25], w[26], w[27]]), 24_000);
        assert_eq!(w.len(), 48);
    }

    /// The whole engine, end to end, from the pinned downloads in SPEECH_SRC (file names as in the pinned addresses)
    /// with the bundled Node: `SPEECH_SRC=/path cargo test real_engine -- --ignored` (on Windows: the build workflow's
    /// speech job). Not in the normal run (470 MB).
    #[test]
    #[ignore]
    fn real_engine_installs_checks_and_speaks() {
        let src_dir = PathBuf::from(std::env::var("SPEECH_SRC").expect("SPEECH_SRC"));
        let p = pins();
        let want = files(&p).unwrap().clone();
        let root = std::env::temp_dir().join(format!("ds-speech-real-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let part = root.join(format!("{}.part", p.version));
        fs::create_dir_all(part.join("_dl")).unwrap();
        for s in &p.sources {
            let name = s.url.rsplit('/').next().unwrap();
            let dl = part.join("_dl").join(&s.id);
            fs::copy(src_dir.join(name), &dl).unwrap();
            assert_eq!(sha_file(&dl).unwrap(), s.sha256, "{}", s.id);
            extract(s, &dl, &part, &want).unwrap();
        }
        finish(&root, &part, &p).unwrap();
        assert!(installed(&root));
        let node = PathBuf::from(crate::SRC_TAURI).join("binaries").join(if cfg!(windows) {
            "node-x86_64-pc-windows-msvc.exe"
        } else {
            "node-x86_64-unknown-linux-gnu"
        });
        let mut e = Engine::start(&node, &version_dir(&root, &p)).unwrap();
        let pcm = e
            .say("Pick where your workspace goes first. Everything the app makes for you stays inside it.")
            .unwrap();
        // 4.8 seconds in the Python engine the recorded clips came from.
        assert_eq!(pcm.len() / 2, 115_200);
        if let Ok(out) = std::env::var("SPEECH_WAV") {
            fs::write(out, wav(&pcm)).unwrap();
        }
        drop(e);
        let _ = fs::remove_dir_all(&root);
    }
}

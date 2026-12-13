//! THE ADMIN INSIDE THE APP (Studio 2, step 1; Goliath, 2026-12-11: "I want all ActionHub functionality built into it").
//! The kit's Admin is the generic ActionHub: the Console's four lights and runs, the Team board, Security, Health,
//! Errors, Accounts, Codes, the inboxes, AI roles, Reactor and Amazing3D tiles. The app starts it for the workspace's
//! project and shows it in a window of its own.
//!
//! The guards (docs/THREAT-MODEL.md):
//! - It runs only the project's own `harness/` copy, and only when every file there matches the kit this app carries
//!   and checked (same SHA-256 for every file; nothing extra but the installer's VERSION.json; no links). A project on
//!   another kit version is refused with a reason, never run.
//! - It listens on 127.0.0.1 only, on a free port the app picks, with a cleared environment (no keys pass to it).
//! - Its window is a plain web page: no app command can be called from it (the capability names the main window only).
//! - The Admin keeps its own owner sign-in (password and authenticator); the app does not sign in for the person.
//! - One Admin at a time; it is stopped with the app.
//! Flow: admin_open checks the mission's harness against the app's kit, starts the kit Admin on 127.0.0.1 with a
//! per-start token, and opens it in its own window; health.rs restarts it if it stops unasked.
//! Works with: lib.rs (admin_* commands), manifest.rs, health.rs, kit/ (the Admin).

use crate::manifest;
use std::io::{BufRead, BufReader};
use std::sync::{Arc, Mutex};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

/// Files the kit's installer adds or leaves out, by name: VERSION.json is written by install.mjs; the two Amazing3D
/// licence files are added to this app's copy by its own sync and are not part of a project's install.
const INSTALL_EXTRA: [&str; 1] = ["VERSION.json"];
const APP_ONLY: [&str; 2] = ["AMAZING3D-LICENSE.txt", "AMAZING3D-NOTICE.txt"];
const READY_WAIT: Duration = Duration::from_secs(15);

/// Checks a project's `harness/` against the kit this app carries (already checked against its own manifest).
pub fn verify_install(kit: &Path, harness: &Path) -> Result<String, String> {
    let source = manifest::read_source(kit)?;
    if !harness.is_dir() { return Err("This project has no harness yet: run Setup first.".into()); }
    let present = list(harness)?;
    for rel in &present {
        if INSTALL_EXTRA.contains(&rel.as_str()) { continue; }
        if !source.files.contains_key(rel) {
            return Err(format!("The project's harness holds a file this app's kit {} does not: {rel}. Upgrade the project's kit first.", source.version));
        }
    }
    for (rel, want) in &source.files {
        if APP_ONLY.contains(&rel.as_str()) { continue; }
        let p = harness.join(rel);
        let bytes = std::fs::read(&p).map_err(|_| format!("The project's harness is missing {rel}: it is not kit {}. Upgrade the project's kit first.", source.version))?;
        let got = manifest::sha256_hex(&bytes);
        if !got.eq_ignore_ascii_case(want) {
            return Err(format!("{rel} in the project's harness does not match kit {}: changed, or another version. Upgrade the project's kit first.", source.version));
        }
    }
    Ok(source.version)
}

/// Lists every file under a folder, for the file-for-file match with the app's kit.
fn list(dir: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for e in std::fs::read_dir(&d).map_err(|e| format!("cannot list {}: {e}", d.display()))? {
            let e = e.map_err(|e| e.to_string())?;
            let meta = std::fs::symlink_metadata(e.path()).map_err(|e| e.to_string())?;
            if meta.file_type().is_symlink() { return Err(format!("The project's harness holds a link, refused: {}", e.path().display())); }
            if meta.is_dir() { stack.push(e.path()); }
            else if meta.is_file() { out.push(e.path().strip_prefix(dir).map_err(|e| e.to_string())?.to_string_lossy().replace('\\', "/")); }
        }
    }
    Ok(out)
}

/// Picks a free local port for the Admin to listen on.
fn free_port() -> Result<u16, String> {
    let l = TcpListener::bind("127.0.0.1:0").map_err(|e| format!("no free port on this computer: {e}"))?;
    l.local_addr().map(|a| a.port()).map_err(|e| e.to_string())
}

pub struct Running { child: Child, pub port: u16, setup: Arc<Mutex<Option<String>>> }

impl Running {
    /// True while the Admin process is still running.
    pub fn alive(&mut self) -> bool { matches!(self.child.try_wait(), Ok(None)) }
    /// The Admin's one-time owner setup code, while it has no owner: the Admin prints it only to its own log, and
    /// this app is that log's reader. In memory only, never written anywhere.
    pub fn setup_code(&self) -> Option<String> { self.setup.lock().ok().and_then(|g| g.clone()) }
    /// Stops the Admin process and waits for it.
    pub fn stop(&mut self) { let _ = self.child.kill(); let _ = self.child.wait(); }
}

impl Drop for Running { fn drop(&mut self) { self.stop(); } }

/// Starts the project's Admin on 127.0.0.1 and waits until it answers. A restart asks for the port it had, so an
/// open Admin window keeps working; another free port is taken when that one is gone.
pub fn start(node: &Path, kit: &Path, project: &Path, want_port: Option<u16>) -> Result<Running, String> {
    let harness = project.join("harness");
    verify_install(kit, &harness)?;
    let port = match want_port.filter(|p| TcpListener::bind(("127.0.0.1", *p)).is_ok()) { Some(p) => p, None => free_port()? };
    let mut cmd = Command::new(node);
    cmd.arg(harness.join("admin").join("server.mjs")).current_dir(project).env_clear()
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    for k in crate::engine::KEEP_ENV { if let Some(v) = std::env::var_os(k) { cmd.env(k, v); } }
    cmd.env("HARNESS_ADMIN_HOST", "127.0.0.1").env("HARNESS_ADMIN_PORT", port.to_string());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("cannot start the Admin: {e}"))?;
    // Both outputs are read to the end on their own threads, so the Admin never stalls on a full pipe. Only the setup
    // code line and the last few error lines are kept.
    let setup = Arc::new(Mutex::new(None));
    let errs: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    if let Some(out) = child.stdout.take() {
        let setup = setup.clone();
        std::thread::spawn(move || for line in BufReader::new(out).lines().map_while(Result::ok) {
            if let Some(code) = setup_code_in(&line) { if let Ok(mut g) = setup.lock() { *g = Some(code); } }
            if line.starts_with("[console] the owner ") && line.ends_with(" was made") { if let Ok(mut g) = setup.lock() { *g = None; } }
        });
    }
    if let Some(err) = child.stderr.take() {
        let errs = errs.clone();
        std::thread::spawn(move || for line in BufReader::new(err).lines().map_while(Result::ok) {
            if let Ok(mut g) = errs.lock() { g.push(line.chars().take(300).collect()); if g.len() > 20 { g.remove(0); } }
        });
    }
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let started = Instant::now();
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            std::thread::sleep(Duration::from_millis(100));
            let last = errs.lock().ok().and_then(|g| g.iter().rev().find(|l| !l.trim().is_empty()).cloned()).unwrap_or_default();
            return Err(format!("The Admin stopped ({status}). {last}"));
        }
        if TcpStream::connect_timeout(&addr, Duration::from_millis(200)).is_ok() {
            return Ok(Running { child, port, setup });
        }
        if started.elapsed() > READY_WAIT {
            let _ = child.kill(); let _ = child.wait();
            return Err(format!("The Admin did not answer within {} s and was stopped.", READY_WAIT.as_secs()));
        }
        std::thread::sleep(Duration::from_millis(150));
    }
}

/// The code from the Admin's "make the owner with this one-time setup code ...: CODE" line.
fn setup_code_in(line: &str) -> Option<String> {
    if !line.contains("one-time setup code") { return None; }
    let code = line.rsplit(": ").next()?.trim();
    if code.is_empty() || code.len() > 64 || !code.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') { return None; }
    Some(code.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ds-admin-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn copy(from: &Path, to: &Path) {
        for e in std::fs::read_dir(from).unwrap() {
            let e = e.unwrap();
            let t = to.join(e.file_name());
            if e.file_type().unwrap().is_dir() { std::fs::create_dir_all(&t).unwrap(); copy(&e.path(), &t); } else { std::fs::copy(e.path(), t).unwrap(); }
        }
    }

    fn kit() -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("kit") }

    /// A project installed by the kit's own installer passes; a changed or extra file is refused.
    #[test]
    fn checks_the_project_install() {
        let node = match Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        let p = tmp("verify");
        std::fs::write(p.join("package.json"), r#"{"name":"t","private":true}"#).unwrap();
        if !Command::new("git").args(["init", "-q"]).current_dir(&p).status().map(|s| s.success()).unwrap_or(false) { return; }
        let ok = Command::new(&node).arg(kit().join("install.mjs")).arg("--target").arg(&p).output().unwrap();
        assert!(ok.status.success(), "{}", String::from_utf8_lossy(&ok.stderr));
        let h = p.join("harness");
        assert!(verify_install(&kit(), &h).is_ok());
        std::fs::write(h.join("HARNESS.md"), "changed").unwrap();
        assert!(verify_install(&kit(), &h).unwrap_err().contains("HARNESS.md"));
        let _ = std::fs::remove_dir_all(&p);
        let q = tmp("extra");
        copy(&kit(), &q);
        for f in APP_ONLY { let _ = std::fs::remove_file(q.join(f)); }
        let _ = std::fs::remove_file(q.join("KIT-SOURCE.json"));
        assert!(verify_install(&kit(), &q).is_ok());
        std::fs::write(q.join("planted.mjs"), "x").unwrap();
        assert!(verify_install(&kit(), &q).unwrap_err().contains("planted.mjs"));
        let _ = std::fs::remove_dir_all(&q);
        assert!(verify_install(&kit(), &tmp("none").join("harness")).is_err());
    }

    /// The real Admin starts on 127.0.0.1 and answers, then stops with its handle.
    #[test]
    fn starts_and_stops_the_admin() {
        let node = match Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        let p = tmp("run");
        std::fs::write(p.join("package.json"), r#"{"name":"t","private":true}"#).unwrap();
        if !Command::new("git").args(["init", "-q"]).current_dir(&p).status().map(|s| s.success()).unwrap_or(false) { return; }
        assert!(Command::new(&node).arg(kit().join("install.mjs")).arg("--target").arg(&p).output().unwrap().status.success());
        let mut r = start(&node, &kit(), &p, None).expect("starts");
        assert!(r.alive());
        std::thread::sleep(Duration::from_millis(300));
        assert!(r.setup_code().is_some(), "a new Admin with no owner shows its setup code");
        let port = r.port;
        r.stop();
        std::thread::sleep(Duration::from_millis(200));
        assert!(TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(200)).is_err());
        drop(r);
        let _ = std::fs::remove_dir_all(&p);
    }
}

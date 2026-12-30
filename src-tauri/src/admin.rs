//! THE ADMIN INSIDE THE APP (Studio 2, step 1). The kit's Admin is the generic ActionHub: the Console's four lights and
//!   runs, the Team board, Security, Health, Errors, Accounts, Codes, the inboxes, AI roles, Reactor and Amazing3D
//!   tiles. The app starts it for the workspace's project and shows it in a window of its own.
//!
//! The guards (docs/THREAT-MODEL.md):
//! - It runs only the project's own `harness/` copy, and only when every file there matches the kit this app carries
//!   and checked (same SHA-256 for every file; nothing extra but the installer's VERSION.json and the project's own
//!   SETUP-REPORT.md and reactor.json; no links). A project on another kit version is refused with a reason, never run.
//! - It listens on 127.0.0.1 only, on a free port the app picks, with a cleared environment (no keys pass to it).
//! - Its window is a plain web page: no app command can be called from it (the capability names the main window only).
//! - The Admin keeps its own owner sign-in (password and authenticator); the app does not sign in for the person.
//! - One Admin at a time; it is stopped with the app.
//!
//! Flow: admin_open checks the mission's harness against the app's kit, starts the kit Admin on 127.0.0.1 with a
//!   per-start token, and opens it in its own window; health.rs restarts it if it stops unasked.
//!
//! Works with: lib.rs (admin_* commands), manifest.rs, health.rs, kit/ (the Admin).

use crate::manifest;
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Files the kit's installer adds or leaves out, by name: VERSION.json is written by install.mjs; SETUP-REPORT.md is
/// the setup's own report, written after the proof passes (kit start.mjs report); reactor.json is the project's Reactor
/// settings, seeded from the kit by this app (engine/wire.mjs). All three are the project's data, never code the Admin
/// runs. The two Amazing3D licence files are added to this app's copy by its own sync and are not part of a project's
/// install.
const INSTALL_EXTRA: [&str; 3] = ["VERSION.json", "SETUP-REPORT.md", "reactor.json"];
const APP_ONLY: [&str; 2] = ["AMAZING3D-LICENSE.txt", "AMAZING3D-NOTICE.txt"];
const READY_WAIT: Duration = Duration::from_secs(15);

/// Checks a project's `harness/` against the kit this app carries (already checked against its own manifest). A
/// mismatch is said in plain words first: both versions and the button that fixes it, then the file that differs.
pub fn verify_install(kit: &Path, harness: &Path) -> Result<String, String> {
    let source = manifest::read_source(kit)?;
    if !harness.is_dir() {
        return Err("This project has no harness yet: run Setup first.".into());
    }
    match_kit(&source, harness).map_err(|detail| {
        let installed = project_kit_version(harness);
        let older = installed.as_deref().and_then(crate::updates::Version::parse)
            .zip(crate::updates::Version::parse(&source.version))
            .is_some_and(|(have, need)| have < need);
        let prefix = if older { OLD_KIT } else { MISMATCH };
        let have = installed.map(|v| format!("kit {v}")).unwrap_or_else(|| "an unversioned kit".into());
        format!(
            "{prefix} This project has {have} and this app needs kit {}. In DreamSuite, pick the project, open Setup and press Update the kit. (Detail: {detail})",
            source.version
        )
    })
}

/// Prefix for a verified mismatch with an older declared version.
const OLD_KIT: &str = "Older kit.";
/// Prefix for a mismatch without evidence of an older version.
const MISMATCH: &str = "Kit files differ.";
/// Map only local startup errors to fixed reporting codes. Never forward file details.
pub fn kit_failure(error: &str) -> Option<&'static str> {
    if error.starts_with(OLD_KIT) {
        Some("old_kit")
    } else if error.starts_with(MISMATCH) {
        Some("bad_setting")
    } else {
        None
    }
}

/// The kit version a project's harness says it holds (harness/VERSION.json, written by the installer), if readable.
pub fn project_kit_version(harness: &Path) -> Option<String> {
    let t = std::fs::read_to_string(harness.join("VERSION.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&t).ok()?;
    let s = v["version"].as_str()?;
    (s.len() <= 20 && s.chars().all(|c| c.is_ascii_digit() || c == '.')).then(|| s.to_string())
}

/// The file-for-file match of a project's harness with the app's kit: every kit file present with the same SHA-256,
/// nothing extra but the installer's own files.
fn match_kit(source: &manifest::Source, harness: &Path) -> Result<String, String> {
    let present = list(harness)?;
    for rel in &present {
        if INSTALL_EXTRA.contains(&rel.as_str()) {
            continue;
        }
        if !source.files.contains_key(rel) {
            return Err(format!(
                "The project's harness holds a file this app's kit {} does not: {rel}.",
                source.version
            ));
        }
    }
    for (rel, want) in &source.files {
        if APP_ONLY.contains(&rel.as_str()) {
            continue;
        }
        let p = harness.join(rel);
        let bytes = std::fs::read(&p).map_err(|_| {
            format!(
                "The project's harness is missing {rel}: it is not kit {}.",
                source.version
            )
        })?;
        let got = manifest::sha256_hex(&bytes);
        if !got.eq_ignore_ascii_case(want) {
            return Err(format!(
                "{rel} in the project's harness does not match kit {}: changed, or another version.",
                source.version
            ));
        }
    }
    Ok(source.version.clone())
}

/// Lists every file under a folder, for the file-for-file match with the app's kit.
fn list(dir: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for e in std::fs::read_dir(&d).map_err(|e| format!("cannot list {}: {e}", d.display()))? {
            let e = e.map_err(|e| e.to_string())?;
            let meta = std::fs::symlink_metadata(e.path()).map_err(|e| e.to_string())?;
            if meta.file_type().is_symlink() {
                return Err(format!(
                    "The project's harness holds a link, refused: {}",
                    e.path().display()
                ));
            }
            if meta.is_dir() {
                stack.push(e.path());
            } else if meta.is_file() {
                out.push(
                    e.path()
                        .strip_prefix(dir)
                        .map_err(|e| e.to_string())?
                        .to_string_lossy()
                        .replace('\\', "/"),
                );
            }
        }
    }
    Ok(out)
}

// THE OWNER, MADE BY THE APP. The app makes the Admin's owner itself through the console's own setup routes (the
// one-time setup code the Admin printed, a name, a random 32-character password; then the console's authenticator code,
// worked out here from the secret it gave), and keeps all three in the vault (vault.rs AdminOwner). It signs in the
// same way, with a fresh code, and hands the session to the Admin window. It talks only to 127.0.0.1 on the port it
// started the Admin on.

/// One JSON request to the Admin on 127.0.0.1 with the console page's own header: (status, set-cookie, body).
fn admin_post(port: u16, path: &str, body: &serde_json::Value) -> Result<(u16, String, serde_json::Value), String> {
    admin_post_as(port, path, body, None)
}

/// The same request with the owner's session cookie, for the routes that need a signed-in owner.
fn admin_post_as(
    port: u16,
    path: &str,
    body: &serde_json::Value,
    session: Option<&str>,
) -> Result<(u16, String, serde_json::Value), String> {
    admin_req(port, "POST", path, Some(body), session, None)
}

/// One request to the Admin on 127.0.0.1: an optional JSON body, the owner's session cookie or an agent's key
/// (Authorization: Bearer). Returns (status, set-cookie, JSON body). Answers are read up to 8 MB.
fn admin_req(
    port: u16,
    method: &str,
    path: &str,
    body: Option<&serde_json::Value>,
    session: Option<&str>,
    bearer: Option<&str>,
) -> Result<(u16, String, serde_json::Value), String> {
    use std::io::{Read, Write};
    let safe = |t: &str| {
        !t.is_empty() && t.len() <= 200 && t.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    };
    let cookie = match session {
        Some(t) if safe(t) => format!("Cookie: hc_session={t}\r\n"),
        Some(_) => return Err("the Admin session is damaged".into()),
        None => String::new(),
    };
    let auth = match bearer {
        Some(t) if safe(t) => format!("Authorization: Bearer {t}\r\n"),
        Some(_) => return Err("that agent key is damaged".into()),
        None => String::new(),
    };
    if !matches!(method, "GET" | "POST")
        || !path.starts_with("/api/")
        || path.contains(|c: char| c.is_whitespace() || c.is_control())
    {
        return Err("not an Admin route".into());
    }
    let text = match body {
        Some(b) => serde_json::to_string(b).map_err(|e| e.to_string())?,
        None => String::new(),
    };
    let mut s = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(3))
        .map_err(|e| format!("the Admin did not answer: {e}"))?;
    s.set_read_timeout(Some(Duration::from_secs(20)))
        .map_err(|e| e.to_string())?;
    let typed = if body.is_some() {
        format!("Content-Type: application/json\r\nContent-Length: {}\r\n", text.len())
    } else {
        String::new()
    };
    write!(s, "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nx-harness-console: 1\r\n{typed}{cookie}{auth}Connection: close\r\n\r\n{text}").map_err(|e| e.to_string())?;
    let mut raw = Vec::new();
    s.take(8 * 1024 * 1024)
        .read_to_end(&mut raw)
        .map_err(|e| format!("the Admin's answer could not be read: {e}"))?;
    let raw = String::from_utf8_lossy(&raw).to_string();
    let (head, rest) = raw.split_once("\r\n\r\n").ok_or("the Admin gave no answer")?;
    let status: u16 = head
        .split_whitespace()
        .nth(1)
        .and_then(|c| c.parse().ok())
        .ok_or("the Admin gave no status")?;
    let cookie = head
        .lines()
        .filter_map(|l| l.split_once(':'))
        .find(|(k, _)| k.trim().eq_ignore_ascii_case("set-cookie"))
        .map(|(_, v)| v.trim().to_string())
        .unwrap_or_default();
    // a chunked answer: the JSON sits between the chunk sizes; take from the first { to the last }
    let body = match (rest.find('{'), rest.rfind('}')) {
        (Some(a), Some(b)) if b > a => serde_json::from_str(&rest[a..=b]).unwrap_or(serde_json::Value::Null),
        _ => serde_json::Value::Null,
    };
    Ok((status, cookie, body))
}

/// The authenticator code for a step from a base32 secret.
fn code_for(secret_b32: &str, step: u64) -> Result<String, String> {
    let key = zeroize::Zeroizing::new(
        base32::decode(base32::Alphabet::Rfc4648 { padding: false }, secret_b32)
            .ok_or("the Admin's secret is damaged")?,
    );
    Ok(format!("{:06}", crate::totp::code_at(&key, step)))
}

/// A step the console has not seen yet: now, or the next one (the console takes one step either side), never one at
/// or before the last used; waits for the clock when both are taken.
fn fresh_step(last: u64) -> u64 {
    loop {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0)
            / crate::totp::STEP;
        if now > last {
            return now;
        }
        if now + 1 > last {
            return now + 1;
        }
        std::thread::sleep(Duration::from_secs(2));
    }
}

/// A name the console accepts (3 to 40 of letters, digits, dot, dash, underscore) from this computer's user name.
pub fn owner_name() -> String {
    let raw = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_default();
    let n: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || ".-_".contains(*c))
        .take(40)
        .collect();
    if n.len() >= 3 {
        n
    } else {
        "owner".into()
    }
}

/// Makes the Admin's owner with its one-time setup code: returns the owner to keep in the vault, with the step used.
pub fn make_owner(port: u16, setup: &str, name: &str) -> Result<crate::vault::AdminOwner, String> {
    let password = loop {
        let mut b = [0u8; 24];
        getrandom::fill(&mut b).map_err(|e| format!("no secure random numbers: {e}"))?;
        let p = base32::encode(base32::Alphabet::Rfc4648 { padding: false }, &b)
            .to_lowercase()
            .chars()
            .take(32)
            .collect::<String>();
        if !p.contains(&name.to_lowercase()) {
            break p;
        }
    };
    let (st, _, b) = admin_post(
        port,
        "/api/setup/start",
        &serde_json::json!({ "setup": setup, "name": name, "password": password }),
    )?;
    if st != 200 {
        return Err(format!(
            "the Admin refused to make the owner ({})",
            b["reason"].as_str().unwrap_or("no reason")
        ));
    }
    let secret = b["secret"]
        .as_str()
        .ok_or("the Admin gave no authenticator secret")?
        .to_string();
    let step = fresh_step(0);
    let (st, _, b) = admin_post(
        port,
        "/api/setup/finish",
        &serde_json::json!({ "setup": setup, "code": code_for(&secret, step)? }),
    )?;
    if st != 200 {
        return Err(format!(
            "the Admin refused the owner's first code ({})",
            b["reason"].as_str().unwrap_or("no reason")
        ));
    }
    Ok(crate::vault::AdminOwner {
        name: name.into(),
        password,
        secret,
        last: step,
        agents: Default::default(),
    })
}

/// Signs the owner in with a fresh code: returns the session token and the step used (to keep as the owner's last).
pub fn sign_in(port: u16, o: &crate::vault::AdminOwner) -> Result<(String, u64), String> {
    let step = fresh_step(o.last);
    let (st, cookie, b) = admin_post(
        port,
        "/api/signin",
        &serde_json::json!({ "name": o.name, "password": o.password, "code": code_for(&o.secret, step)? }),
    )?;
    if st != 200 {
        return Err(format!(
            "the Admin refused the sign-in ({})",
            b["reason"].as_str().unwrap_or("no reason")
        ));
    }
    let token = cookie
        .split(';')
        .next()
        .and_then(|kv| kv.trim().strip_prefix("hc_session="))
        .filter(|t| !t.is_empty())
        .ok_or("the Admin gave no session")?;
    Ok((token.to_string(), step))
}

/// Makes a runner key on the Admin as its owner (sign in, then the keys route with the next fresh code): the key is
/// shown once by the Admin and handed back here once; the Admin keeps only its SHA-256. Returns (key, last step used).
pub fn runner_key(port: u16, o: &crate::vault::AdminOwner, name: &str) -> Result<(String, u64), String> {
    let (token, step) = sign_in(port, o)?;
    let next = fresh_step(step);
    let (st, _, b) = admin_post_as(
        port,
        "/api/keys",
        &serde_json::json!({ "name": name, "code": code_for(&o.secret, next)? }),
        Some(&token),
    )?;
    if st != 201 {
        return Err(format!(
            "the Admin did not make the runner key ({})",
            b["reason"].as_str().or(b["error"].as_str()).unwrap_or("no reason")
        ));
    }
    let key = b["key"]
        .as_str()
        .filter(|k| !k.is_empty() && k.len() <= 200)
        .ok_or("the Admin gave no key")?;
    Ok((key.to_string(), next))
}

// THE TEAM BOARD FROM THE APP. The owner's writes go in as the vault-held owner with the next fresh authenticator code;
// each agent reads and writes with its own agent key, made by the owner and kept in the vault, so the board knows who
// wrote what from the key. The owner's session token is kept in memory only, for this Admin's port.
static OWNER_SESSION: std::sync::Mutex<Option<(u16, String)>> = std::sync::Mutex::new(None);

/// The owner's session for this Admin: the one held in memory while it still works, else a fresh sign-in.
pub fn owner_session(port: u16, o: &mut crate::vault::AdminOwner) -> Result<String, String> {
    let held = OWNER_SESSION
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .filter(|(p, _)| *p == port)
        .map(|(_, t)| t);
    if let Some(t) = held {
        if admin_req(port, "GET", "/api/team", None, Some(&t), None)
            .map(|r| r.0 == 200)
            .unwrap_or(false)
        {
            return Ok(t);
        }
    }
    let (t, step) = sign_in(port, o)?;
    o.last = step;
    if let Ok(mut g) = OWNER_SESSION.lock() {
        *g = Some((port, t.clone()));
    }
    Ok(t)
}

/// Forgets the owner's session (the Admin stopped or the vault closed).
pub fn forget_session() {
    if let Ok(mut g) = OWNER_SESSION.lock() {
        *g = None;
    }
}

/// The whole board as the owner sees it (GET /api/team).
pub fn team_get(port: u16, token: &str) -> Result<serde_json::Value, String> {
    let (st, _, b) = admin_req(port, "GET", "/api/team", None, Some(token), None)?;
    if st != 200 {
        return Err(format!(
            "the Admin did not show the Team board ({})",
            b["reason"].as_str().unwrap_or("no reason")
        ));
    }
    Ok(b)
}

/// One owner write to the board (a new item or a reply), with the next fresh authenticator code; returns its answer.
pub fn team_write(
    port: u16,
    token: &str,
    o: &mut crate::vault::AdminOwner,
    path: &str,
    mut body: serde_json::Value,
) -> Result<serde_json::Value, String> {
    if path != "/api/team/items" && path != "/api/team/reply" {
        return Err("not a Team board route".into());
    }
    let step = fresh_step(o.last);
    body["code"] = serde_json::Value::String(code_for(&o.secret, step)?);
    let (st, _, b) = admin_req(port, "POST", path, Some(&body), Some(token), None)?;
    o.last = step;
    if st != 200 && st != 201 {
        return Err(format!(
            "the Admin refused it ({}{})",
            b["reason"].as_str().unwrap_or("no reason"),
            b["field"].as_str().map(|f| format!(": {f}")).unwrap_or_default()
        ));
    }
    Ok(b)
}

/// Makes an agent key on the Admin for one board party (as the owner, with the next fresh code); the key is shown once.
pub fn agent_key(port: u16, token: &str, o: &mut crate::vault::AdminOwner, party: &str) -> Result<String, String> {
    let step = fresh_step(o.last);
    let (st, _, b) = admin_req(
        port,
        "POST",
        "/api/admin/agents",
        Some(&serde_json::json!({ "name": party, "code": code_for(&o.secret, step)? })),
        Some(token),
        None,
    )?;
    o.last = step;
    if st != 201 {
        return Err(format!(
            "the Admin did not make the agent key ({})",
            b["reason"].as_str().unwrap_or("no reason")
        ));
    }
    b["key"]
        .as_str()
        .filter(|k| k.starts_with("ha_") && k.len() <= 200)
        .map(String::from)
        .ok_or_else(|| "the Admin gave no agent key".to_string())
}

/// One agent's read or write on the board with its own key (GET /api/team, or POST items / reply).
pub fn team_as_agent(
    port: u16,
    key: &str,
    path: &str,
    body: Option<&serde_json::Value>,
) -> Result<(u16, serde_json::Value), String> {
    if !matches!(path, "/api/team" | "/api/team/items" | "/api/team/reply") {
        return Err("not a Team board route".into());
    }
    let (st, _, b) = admin_req(
        port,
        if body.is_some() { "POST" } else { "GET" },
        path,
        body,
        None,
        Some(key),
    )?;
    Ok((st, b))
}

/// Picks a free local port for the Admin to listen on.
fn free_port() -> Result<u16, String> {
    let l = TcpListener::bind("127.0.0.1:0").map_err(|e| format!("no free port on this computer: {e}"))?;
    l.local_addr().map(|a| a.port()).map_err(|e| e.to_string())
}

pub struct Running {
    child: crate::step::Step,
    readers: Vec<std::thread::JoinHandle<()>>,
    pub port: u16,
    setup: Arc<Mutex<Option<String>>>,
}

impl Running {
    /// True while the Admin process is still running.
    pub fn alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }
    /// The Admin's one-time owner setup code, while it has no owner: the Admin prints it only to its own log, and
    /// this app is that log's reader. In memory only, never written anywhere.
    pub fn setup_code(&self) -> Option<String> {
        self.setup.lock().ok().and_then(|g| g.clone())
    }
    /// Forgets the setup code once the app has made the owner with it (the Admin's log line follows too).
    pub fn owner_made(&self) {
        if let Ok(mut g) = self.setup.lock() {
            *g = None;
        }
    }
    /// Stops the Admin process and waits for it.
    pub fn stop(&mut self) {
        forget_session();
        self.child.finish();
        for reader in self.readers.drain(..) {
            let _ = reader.join();
        }
    }
}

impl Drop for Running {
    /// Stops the Admin and waits for it when this handle goes away.
    fn drop(&mut self) {
        self.stop();
    }
}

/// Starts the project's Admin on 127.0.0.1 and waits until it answers. A restart asks for the port it had, so an
/// open Admin window keeps working; another free port is taken when that one is gone.
pub fn start(node: &Path, kit: &Path, project: &Path, want_port: Option<u16>) -> Result<Running, String> {
    let harness = project.join("harness");
    verify_install(kit, &harness)?;
    let port = match want_port.filter(|p| TcpListener::bind(("127.0.0.1", *p)).is_ok()) {
        Some(p) => p,
        None => free_port()?,
    };
    let mut cmd = Command::new(node);
    // Node compares its entry path with the resolved module URL, including on macOS /var aliases.
    let entry = dunce::canonicalize(harness.join("admin").join("server.mjs"))
        .map_err(|e| format!("cannot resolve the Admin entry: {e}"))?;
    cmd.arg(entry)
        .current_dir(project)
        .env_clear()
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for k in crate::engine::KEEP_ENV {
        if let Some(v) = std::env::var_os(k) {
            cmd.env(k, v);
        }
    }
    cmd.env("HARNESS_ADMIN_HOST", "127.0.0.1")
        .env("HARNESS_ADMIN_PORT", port.to_string());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut readers = Vec::new();
    let mut child = crate::step::Step::spawn(&mut cmd).map_err(|e| format!("cannot start the Admin: {e}"))?;
    // Both outputs are read to the end on their own threads, so the Admin never stalls on a full pipe. Only the setup
    // code line and the last few error lines are kept.
    let setup = Arc::new(Mutex::new(None));
    let errs: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    if let Some(out) = child.stdout.take() {
        let setup = setup.clone();
        readers.push(std::thread::spawn(move || {
            let _ = crate::step::lines(out, |chunk| {
                let text = String::from_utf8_lossy(chunk);
                let line = text.trim_end_matches(['\r', '\n']);
                if let Some(code) = setup_code_in(line) {
                    if let Ok(mut g) = setup.lock() {
                        *g = Some(code);
                    }
                }
                if line.starts_with("[console] the owner ") && line.ends_with(" was made") {
                    if let Ok(mut g) = setup.lock() {
                        *g = None;
                    }
                }
                true
            });
        }));
    }
    if let Some(err) = child.stderr.take() {
        let errs = errs.clone();
        readers.push(std::thread::spawn(move || {
            let _ = crate::step::lines(err, |chunk| {
                let text = String::from_utf8_lossy(chunk);
                let line = text.trim_end_matches(['\r', '\n']);
                if let Ok(mut g) = errs.lock() {
                    g.push(line.chars().take(300).collect());
                    if g.len() > 20 {
                        g.remove(0);
                    }
                }
                true
            });
        }));
    }
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let started = Instant::now();
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            for reader in readers {
                let _ = reader.join();
            }
            let last = errs
                .lock()
                .ok()
                .and_then(|g| g.iter().rev().find(|l| !l.trim().is_empty()).cloned())
                .unwrap_or_default();
            return Err(format!("The Admin stopped ({status}). {last}"));
        }
        if TcpStream::connect_timeout(&addr, Duration::from_millis(200)).is_ok() {
            return Ok(Running {
                child,
                port,
                setup,
                readers,
            });
        }
        if started.elapsed() > READY_WAIT {
            child.finish();
            for reader in readers {
                let _ = reader.join();
            }
            return Err(format!(
                "The Admin did not answer within {} s and was stopped.",
                READY_WAIT.as_secs()
            ));
        }
        std::thread::sleep(Duration::from_millis(150));
    }
}

/// The code from the Admin's "make the owner with this one-time setup code ...: CODE" line.
fn setup_code_in(line: &str) -> Option<String> {
    if !line.contains("one-time setup code") {
        return None;
    }
    let code = line.rsplit(": ").next()?.trim();
    if code.is_empty() || code.len() > 64 || !code.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return None;
    }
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
            if e.file_type().unwrap().is_dir() {
                std::fs::create_dir_all(&t).unwrap();
                copy(&e.path(), &t);
            } else {
                std::fs::copy(e.path(), t).unwrap();
            }
        }
    }

    fn kit() -> PathBuf {
        Path::new(crate::SRC_TAURI).join("..").join("kit")
    }

    /// A project installed by the kit's own installer passes; a changed or extra file is refused.
    #[test]
    fn checks_the_project_install() {
        let node = match Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        let p = tmp("verify");
        std::fs::write(p.join("package.json"), r#"{"name":"t","private":true}"#).unwrap();
        if !Command::new("git")
            .args(["init", "-q"])
            .current_dir(&p)
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            return;
        }
        let ok = Command::new(&node)
            .arg(kit().join("install.mjs"))
            .arg("--target")
            .arg(&p)
            .output()
            .unwrap();
        assert!(ok.status.success(), "{}", String::from_utf8_lossy(&ok.stderr));
        let h = p.join("harness");
        assert!(verify_install(&kit(), &h).is_ok());
        std::fs::write(h.join("HARNESS.md"), "changed").unwrap();
        assert!(verify_install(&kit(), &h).unwrap_err().contains("HARNESS.md"));
        let altered = verify_install(&kit(), &h).unwrap_err();
        assert_eq!(kit_failure(&altered), Some("bad_setting"));
        std::fs::write(h.join("VERSION.json"), r#"{"version":"0.1.0"}"#).unwrap();
        let old = verify_install(&kit(), &h).unwrap_err();
        assert_eq!(kit_failure(&old), Some("old_kit"));
        assert_eq!(kit_failure("the Admin did not start"), None);
        let _ = std::fs::remove_dir_all(&p);
        let q = tmp("extra");
        copy(&kit(), &q);
        for f in APP_ONLY {
            let _ = std::fs::remove_file(q.join(f));
        }
        let _ = std::fs::remove_file(q.join("KIT-SOURCE.json"));
        assert!(verify_install(&kit(), &q).is_ok());
        // The project's own Reactor settings and setup report are its data, not kit code: allowed.
        std::fs::write(q.join("reactor.json"), "{}").unwrap();
        std::fs::write(q.join("SETUP-REPORT.md"), "# report").unwrap();
        assert!(verify_install(&kit(), &q).is_ok());
        std::fs::write(q.join("planted.mjs"), "x").unwrap();
        assert!(verify_install(&kit(), &q).unwrap_err().contains("planted.mjs"));
        let _ = std::fs::remove_dir_all(&q);
        assert!(verify_install(&kit(), &tmp("none").join("harness")).is_err());
    }

    /// The real Admin starts on 127.0.0.1 and answers, then stops with its handle.
    #[test]
    /// The owner posts to an agent on the Team board, the agent reads it with its own key and answers, and the owner
    /// sees the answer: the path behind Ask an agent and check_messages, on a real kit Admin.
    fn the_owner_and_an_agent_talk_on_the_board() {
        let node = match Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        let p = tmp("board");
        std::fs::write(p.join("package.json"), r#"{"name":"t","private":true}"#).unwrap();
        if !Command::new("git")
            .args(["init", "-q"])
            .current_dir(&p)
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            return;
        }
        assert!(Command::new(&node)
            .arg(kit().join("install.mjs"))
            .arg("--target")
            .arg(&p)
            .output()
            .unwrap()
            .status
            .success());
        let mut r = start(&node, &kit(), &p, None).expect("starts");
        std::thread::sleep(Duration::from_millis(300));
        let port = r.port;
        let mut o = make_owner(port, &r.setup_code().unwrap(), "tester").expect("owner made");
        let t = owner_session(port, &mut o).expect("signed in");
        assert_eq!(
            owner_session(port, &mut o).expect("held"),
            t,
            "a working session is kept, not signed in again"
        );
        let key = agent_key(port, &t, &mut o, "codex").expect("agent key");
        let posted = team_write(port, &t, &mut o, "/api/team/items", serde_json::json!({ "item": { "to": "codex", "type": "question", "tier": 2, "title": "Why did check:unit fail?", "body": "Context (from DreamSuite): Screen Runs" } })).expect("posted");
        let id = posted["item"]["id"].as_str().unwrap().to_string();
        let (st, b) = team_as_agent(port, &key, "/api/team", None).unwrap();
        assert_eq!(st, 200);
        assert!(b["open"]
            .as_array()
            .unwrap()
            .iter()
            .any(|x| x["id"] == id.as_str() && x["to"] == "codex"));
        let (st, _) = team_as_agent(port, &key, "/api/team/reply", Some(&serde_json::json!({ "id": id, "reply": { "words": "A typo in greet.js; fixing it on a branch.", "status": "working" } }))).unwrap();
        assert_eq!(st, 200);
        let seen = team_get(port, &t).unwrap();
        let item = seen["open"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["id"] == id.as_str())
            .unwrap()
            .clone();
        assert_eq!(item["status"], "working");
        assert!(item["history"]
            .as_array()
            .unwrap()
            .iter()
            .any(|h| h["by"] == "codex" && h["words"].as_str().unwrap_or("").contains("typo")));
        let (st, _) = team_as_agent(
            port,
            "ha_wrongwrongwrongwrongwrongwrongwrongwrongwrong",
            "/api/team",
            None,
        )
        .unwrap();
        assert_eq!(st, 401, "a wrong agent key reads nothing");
        r.stop();
        let _ = std::fs::remove_dir_all(&p);
    }

    #[test]
    fn starts_and_stops_the_admin() {
        let node = match Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        let p = tmp("run");
        std::fs::write(p.join("package.json"), r#"{"name":"t","private":true}"#).unwrap();
        if !Command::new("git")
            .args(["init", "-q"])
            .current_dir(&p)
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            return;
        }
        assert!(Command::new(&node)
            .arg(kit().join("install.mjs"))
            .arg("--target")
            .arg(&p)
            .output()
            .unwrap()
            .status
            .success());
        let mut r = start(&node, &kit(), &p, None).expect("starts");
        assert!(r.alive());
        std::thread::sleep(Duration::from_millis(300));
        assert!(
            r.setup_code().is_some(),
            "a new Admin with no owner shows its setup code"
        );
        let port = r.port;
        // The app makes the owner with the setup code and signs in with a fresh code, twice (no step reused).
        let o = make_owner(port, &r.setup_code().unwrap(), "tester").expect("owner made");
        assert_eq!(o.password.len(), 32);
        let (t1, s1) = sign_in(port, &o).expect("first sign-in");
        let mut o2 = o.clone();
        o2.last = s1;
        let (t2, s2) = sign_in(port, &o2).expect("second sign-in");
        assert!(s2 > s1 && t1 != t2 && !t1.is_empty());
        let mut o3 = o2.clone();
        o3.last = s2;
        let (key, s3) = runner_key(port, &o3, "GitHub").expect("runner key");
        assert!(key.starts_with("hk_") && s3 > s2);
        let mut bad = o2.clone();
        bad.password = "wrong-password-here".into();
        bad.last = s3;
        assert!(sign_in(port, &bad).is_err(), "a wrong password is refused");
        r.stop();
        std::thread::sleep(Duration::from_millis(200));
        assert!(TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(200)).is_err());
        drop(r);
        let _ = std::fs::remove_dir_all(&p);
    }
}

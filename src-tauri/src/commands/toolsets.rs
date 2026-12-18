//! Fixed, versioned Windows development tools for a local owner or an approved paired Admin.
//! Flow: check consent, claim once over the signed hybrid link, install from WinGet and inspect the new inventory.
//! Works with: app-machine.js, devices.rs, web/server/lib/toolsets.mjs and its shared catalog.
use crate::*;
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    process::Command,
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

#[derive(serde::Deserialize, serde::Serialize, Clone)]
struct Tool {
    id: String,
    version: String,
    name: String,
    license: String,
    sha: String,
    url: String,
    client: bool,
}
/// Serialize local and remote software changes to prevent conflicting installs.
static BUSY: AtomicBool = AtomicBool::new(false);
/// Refresh Admin after an inventory request or local installation.
static DIRTY: AtomicBool = AtomicBool::new(false);
/// Reserve the worker before claiming a remote plan, including during the network call.
pub(super) struct Reservation;
impl Drop for Reservation {
    /// Release the slot on every exit path.
    fn drop(&mut self) {
        BUSY.store(false, Ordering::Release);
    }
}
/// Only one installer may run on this profile at once.
pub(super) fn reserve() -> Option<Reservation> {
    if BUSY.swap(true, Ordering::AcqRel) {
        None
    } else {
        Some(Reservation)
    }
}
/// Share the reviewed catalog and inventory checks with Connections.
pub(super) fn install_client(name: &str) -> Result<(), String> {
    let tool = catalog()
        .into_iter()
        .find(|t| t.client && t.id == name)
        .ok_or("Unknown client.")?;
    let rows = inspect(&[tool], || true);
    DIRTY.store(true, Ordering::Release);
    if rows.iter().any(|r| r["id"] == name && r["state"] == "verified") {
        Ok(())
    } else {
        Err(format!(
            "{name}: Windows could not verify the approved version. Check installed apps and the official guide."
        ))
    }
}
/// Each linked session keeps only a receipt with known IDs, version numbers and fixed states.
#[derive(Default)]
pub(crate) struct Monitor {
    token: String,
    checked: u64,
    report: Option<Value>,
    task: Option<std::sync::mpsc::Receiver<Value>>,
    sent_off: bool,
}
/// Read the catalog compiled into this signed build, never a list sent from a web page.
fn catalog() -> Vec<Tool> {
    serde_json::from_str(include_str!("../../../web/server/lib/toolsets.json")).expect("validated package catalog")
}
/// Resolve every selected version before starting any installer.
fn select(ids: &[String]) -> Result<Vec<Tool>, String> {
    let mut all = catalog();
    if ids.is_empty() || ids.len() > all.len() {
        return Err("Choose tools first.".into());
    }
    ids.iter()
        .map(|id| {
            all.iter()
                .position(|t| format!("{}@{}", t.id, t.version) == *id)
                .map(|n| all.remove(n))
                .ok_or_else(|| "Refresh the approved catalog.".to_string())
        })
        .collect()
}
/// Use the Windows application alias, never an executable inside the Mission.
fn winget(args: &[&str]) -> Result<String, String> {
    if !cfg!(windows) {
        return Err("Windows App Installer is required.".into());
    }
    let base = PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("No profile.")?).join("Microsoft/WindowsApps");
    let mut cmd = Command::new(base.join("winget.exe"));
    cmd.current_dir(base)
        .args(args)
        .args(["--source", "winget", "--disable-interactivity"]);
    let (rc, out) = keyhand::run_child(
        cmd,
        &[],
        Duration::from_secs(if args[0] == "install" { 900 } else { 60 }),
    )?;
    if rc == 0 {
        Ok(out)
    } else {
        Err(format!("Windows Package Manager returned {rc}."))
    }
}
/// Check both the reviewed publisher address and the exact SHA-256 in the signed source metadata.
fn matches_manifest(t: &Tool, text: &str) -> bool {
    t.url.starts_with("https://")
        && t.sha.len() == 64
        && t.sha.bytes().all(|c| c.is_ascii_hexdigit())
        && text.split_whitespace().any(|s| s == t.url)
        && text.split_whitespace().any(|s| s.eq_ignore_ascii_case(&t.sha))
}
/// Extract the installed column only, never an available upgrade in the next column.
fn installed<'a>(text: &'a str, t: &Tool) -> Option<&'a str> {
    text.lines().find_map(|line| {
        let mut words = line.split_whitespace();
        words.find(|s| {
            s.eq_ignore_ascii_case(&t.id) || (t.id == "OpenJS.NodeJS.LTS" && s.starts_with("OpenJS.NodeJS."))
        })?;
        words
            .next()
            .filter(|s| s.len() < 32 && s.bytes().all(|b| b.is_ascii_digit() || b == b'.'))
    })
}
/// Compare numeric components so an old catalog cannot silently roll back a newer installation.
fn numbers(v: &str) -> Vec<u64> {
    v.split('.').map(|s| s.parse().unwrap_or(u64::MAX)).collect()
}
/// Apply the reviewed version with Windows hash enforcement and no forced upgrade or reboot.
fn install(t: &Tool) -> Result<(), String> {
    let show = winget(&["show", "--id", &t.id, "--exact", "--version", &t.version])?;
    if !matches_manifest(t, &show) {
        return Err("Manifest changed. Check for an updated DreamSuite catalog.".into());
    }
    winget(&[
        "install",
        "--id",
        &t.id,
        "--exact",
        "--version",
        &t.version,
        "--silent",
        "--accept-source-agreements",
        "--accept-package-agreements",
    ])?;
    Ok(())
}
/// Report only managed package IDs and versions. No paths, commands, environment or installation logs.
fn inspect(selected: &[Tool], allowed: impl Fn() -> bool) -> Vec<Value> {
    let before = winget(&["list"]);
    let mut failures = Vec::new();
    for t in selected {
        let Ok(ref list) = before else { break };
        if !allowed() {
            failures.push((&t.id, "blocked"));
            continue;
        }
        if let Some(version) = installed(list, t) {
            if numbers(version) >= numbers(&t.version) {
                continue;
            }
        }
        if install(t).is_err() {
            failures.push((&t.id, "failed"));
        }
    }
    let after = if selected.is_empty() { before } else { winget(&["list"]) };
    catalog()
        .iter()
        .map(|t| {
            let v = after.as_ref().ok().and_then(|s| installed(s, t)).unwrap_or("");
            let state = if let Some((_, status)) = failures.iter().find(|(id, _)| **id == t.id) {
                *status
            } else if after.is_err() {
                "unknown"
            } else if v.is_empty() {
                "missing"
            } else if v == t.version {
                "verified"
            } else {
                "different"
            };
            json!({"id":t.id,"version":v,"state":state})
        })
        .collect()
}
/// Observe the legacy global npm install without running its code or reporting paths.
pub(super) fn legacy_version() -> Option<String> {
    let path = PathBuf::from(std::env::var_os("APPDATA")?).join("npm/node_modules/@google/gemini-cli/package.json");
    let mut file = std::fs::File::open(path).ok()?;
    let data: Value = serde_json::from_reader(std::io::Read::take(&mut file, 65536)).ok()?;
    if data["name"] != "@google/gemini-cli" {
        return None;
    }
    let version = data["version"].as_str()?;
    if version.len() >= 32
        || version.split('.').count() != 3
        || version
            .split('.')
            .any(|s| s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()))
    {
        return None;
    }
    Some(version.to_owned())
}
/// Schedule a fresh report on the next consenting link poll.
pub(super) fn changed() {
    DIRTY.store(true, Ordering::Release);
}
/// Bind opt-in to one origin and one paired device. A fresh opt-in generates a new generation.
fn token(app: &tauri::AppHandle, cfg: &link::Cfg) -> String {
    let Ok(path) = settings_file(app) else {
        return String::new();
    };
    place::read(&path)
        .tools
        .filter(|(o, d, _)| o == &cfg.origin && d == &cfg.device)
        .map(|(_, _, t)| t)
        .unwrap_or_default()
}
/// Local inspection needs an unlocked window. Every change requires a fresh code.
#[tauri::command]
pub(crate) async fn toolset(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    operation: String,
    ids: Vec<String>,
    code: String,
) -> Result<Value, String> {
    unlocked(&lk)?;
    let selected = match operation.as_str() {
        "install" => select(&ids)?,
        "view" | "allow" | "deny" => vec![],
        _ => return Err("Unknown tool operation.".into()),
    };
    if operation != "view" {
        vault_job(v, move |v| v.step_up_as(&code, "toolset")).await?;
        unlocked(&lk)?;
    }
    let cfg = link::read(&data_dir(&app)?);
    if matches!(operation.as_str(), "allow" | "deny") {
        let path = settings_file(&app)?;
        let mut prefs = place::read(&path);
        prefs.tools = if operation == "allow" {
            let c = cfg.as_ref().ok_or("Pair this PC with Admin first.")?;
            let mut salt = [0; 16];
            getrandom::fill(&mut salt).map_err(|_| "Could not confirm consent.")?;
            Some((c.origin.clone(), c.device.clone(), hex::encode(salt)))
        } else {
            None
        };
        place::write(&path, &prefs)?;
    }
    let allowed = cfg.as_ref().is_some_and(|c| !token(&app, c).is_empty());
    let rows = tauri::async_runtime::spawn_blocking(move || {
        let Some(_guard) = reserve() else {
            if matches!(operation.as_str(), "allow" | "deny") {
                return Ok(vec![]);
            }
            return Err("Another inventory or installation is running.".into());
        };
        Ok::<_, String>(inspect(&selected, || true))
    })
    .await
    .map_err(|_| "Tool inspection stopped.")??;
    DIRTY.store(true, Ordering::Release);
    Ok(json!({"catalog":catalog(),"rows":rows,"allowed":allowed,"linked":cfg.is_some()}))
}
/// Poll only from the existing signed, unlocked PC link. No incoming listener and no queued shell commands.
pub(crate) async fn poll(m: &mut Monitor, app: &tauri::AppHandle, cfg: &mut link::Cfg, seed: &[u8; 32]) {
    let consent = token(app, cfg);
    if consent != m.token {
        *m = Monitor {
            token: consent.clone(),
            ..Default::default()
        };
    }
    if consent.is_empty() && m.sent_off {
        return;
    }
    if let Some(ref task) = m.task {
        match task.try_recv() {
            Ok(r) => {
                m.report = Some(r);
                m.checked = link::now();
                m.task = None;
            }
            Err(std::sync::mpsc::TryRecvError::Empty) => return,
            Err(_) => {
                m.task = None;
                return;
            }
        }
    }
    let Ok(client) = link::hybrid_client() else { return };
    let slot = if consent.is_empty() { None } else { reserve() };
    let ready = slot.is_some()
        && app.state::<CrewShared>().lock().is_ok_and(|g| g.live.is_none())
        && app.state::<InstallBusy>().lock().is_ok_and(|g| !*g);
    let body = json!({"consent":consent,"report":m.report,"ready":ready});
    let reply = match link::call::<Value>(&client, cfg, seed, "/api/link/tools", &body).await {
        Ok(reply) => reply,
        Err(reason) => {
            if reason == "Report does not match a tool plan." {
                m.report = None;
                m.checked = 0;
            }
            return;
        }
    };
    m.report = None;
    if consent.is_empty() {
        m.sent_off = true;
        return;
    }
    let Some(slot) = slot else { return };
    let job = reply["job"]["id"].as_str().unwrap_or_default().to_string();
    let selected = if job.is_empty() {
        if !DIRTY.swap(false, Ordering::AcqRel) && link::now().saturating_sub(m.checked) < 86400 {
            return;
        }
        vec![]
    } else {
        let Ok(ids) = serde_json::from_value::<Vec<String>>(reply["job"]["ids"].clone()) else {
            return;
        };
        let Ok(plan) = select(&ids) else { return };
        if !ready {
            return;
        }
        plan
    };
    let (send, receive) = std::sync::mpsc::channel();
    m.task = Some(receive);
    let (app, device, origin) = (app.clone(), cfg.device.clone(), cfg.origin.clone());
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = slot;
        let rows = inspect(&selected, || {
            data_dir(&app)
                .ok()
                .and_then(|dir| link::read(&dir))
                .is_some_and(|c| c.device == device && c.origin == origin && token(&app, &c) == consent)
                && key_blocked(&app).is_none()
        });
        let _ = send.send(json!({"job":job,"rows":rows,"gemini":legacy_version()}));
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn concurrent_install_cannot_release_an_existing_reservation() {
        let holder = reserve().unwrap();
        assert!(reserve().is_none());
        assert!(reserve().is_none());
        drop(holder);
        assert!(reserve().is_some());
    }
    #[test]
    fn fixed_tools_check_identity_hash_and_installed_column() {
        let first = &catalog()[0];
        let id = format!("{}@{}", first.id, first.version);
        assert!(select(&[id.clone(), id.clone()]).is_err());
        assert!(select(&[format!("{id} --force")]).is_err());
        assert_eq!(select(&[id]).unwrap().len(), 1);
        assert_eq!(
            installed("Arduino ArduinoSA.CLI 1.2.0 1.6.0 winget", first),
            Some("1.2.0")
        );
        assert!(numbers("1.11.0") > numbers("1.9.2"));
        assert!(!matches_manifest(first, &first.url));
        assert!(!matches_manifest(first, &first.sha));
        for item in catalog() {
            assert!(matches_manifest(&item, &format!("{}\n{}", item.url, item.sha)));
        }
    }
}

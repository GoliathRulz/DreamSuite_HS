//! Local-only lifecycle for experiments, kept outside project files and Git history.
//! Flow: register on creation, send minimal awareness, request conversion of a checked revision.
//! Works with: devices.rs, mission_bay.rs, gitlite.rs and web/server/lib/prototypes.mjs.
use crate::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Default)]
struct Record {
    id: String,
    description: String,
    device: String,
    revision: String,
    commit: String,
    state: String,
}

/// Serialize transitions between the local controls and the signed heartbeat.
static CHANGES: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// Build a private key from the workspace and the Mission folder.
fn file(app: &tauri::AppHandle, dir: &Path) -> Result<PathBuf, String> {
    let path = dunce::simplified(dir).to_string_lossy().to_lowercase();
    Ok(data_dir(app)?.join(format!("prototype-{:x}.json", Sha256::digest(path.as_bytes()))))
}
/// Missing records represent ordinary projects. Fail closed on damage.
fn read(app: &tauri::AppHandle, dir: &Path) -> Result<Option<Record>, String> {
    match fs::read(file(app, dir)?) {
        Ok(raw) => serde_json::from_slice(&raw)
            .map(Some)
            .map_err(|_| "Prototype record cannot be verified.".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}
/// Keep the previous record until the replacement is ready.
fn save(app: &tauri::AppHandle, dir: &Path, r: &Record) -> Result<(), String> {
    let target = file(app, dir)?;
    let tmp = target.with_extension("pending");
    fs::write(&tmp, serde_json::to_vec(r).map_err(|e| e.to_string())?)
        .and_then(|_| fs::rename(tmp, target))
        .map_err(|e| e.to_string())
}
/// Prevent a damaged pairing from silently becoming Solo.
fn device(app: &tauri::AppHandle) -> Result<String, String> {
    let d = data_dir(app)?;
    if !d.join(link::FILE).try_exists().map_err(|e| e.to_string())? {
        return Ok(String::new());
    }
    link::read(&d)
        .map(|c| c.device)
        .ok_or("Repair the Admin pairing.".into())
}
/// Use random references instead of sending folder names and source hashes.
fn token() -> Result<String, String> {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).map_err(|e| e.to_string())?;
    Ok(hex::encode(b))
}
/// Accept only an independently entered public-safe sentence.
fn summary(text: &str) -> Result<String, String> {
    let s = text.trim();
    if s.encode_utf16().count() > 140
        || s.chars().any(char::is_control)
        || s.contains(['@', '<', '>', '/', '\\'])
        || s.to_lowercase().contains("http:")
        || s.to_lowercase().contains("https:")
        || s.split_whitespace().any(|p| p.parse::<std::net::IpAddr>().is_ok())
    {
        return Err("Use a short description without links, accounts or addresses.".into());
    }
    Ok(s.into())
}
/// Reserve prototype protection before the Mission becomes visible to any agent.
pub fn reserve(app: &tauri::AppHandle, dir: &Path, text: &str) -> Result<(), String> {
    let _guard = CHANGES.lock().map_err(|_| "Busy")?;
    if dir.try_exists().map_err(|e| e.to_string())? {
        return Err("Choose a new Mission name.".into());
    }
    save(
        app,
        dir,
        &Record {
            id: token()?,
            description: summary(text)?,
            device: device(app)?,
            state: "testing".into(),
            ..Default::default()
        },
    )
}
/// Exclude prototypes from ordinary Mission inventory, publishing and credential actions.
pub fn ordinary(app: &tauri::AppHandle, dir: &Path) -> Result<(), String> {
    if read(app, dir)?.is_some() {
        return Err("Prototype only. Convert it before sharing or deploying.".into());
    }
    Ok(())
}
/// Send no name, branch, files, prompt, credentials or project requirements.
pub fn report(app: &tauri::AppHandle, dir: &Path) -> Result<Option<Value>, String> {
    let _guard = CHANGES.lock().map_err(|_| "Busy")?;
    let Some(mut r) = read(app, dir)? else { return Ok(None) };
    let d = device(app)?;
    if d.is_empty() {
        return Err("Pairing required.".into());
    }
    if r.device.is_empty() {
        r.device = d.clone();
        save(app, dir, &r)?;
    }
    if r.device != d {
        return Err("Restore the original pairing.".into());
    }
    Ok(Some(
        json!({"id":r.id,"description":r.description,"revision":r.revision}),
    ))
}
/// Check the response belongs to this device and the exact outstanding request.
pub fn receive(app: &tauri::AppHandle, dir: &Path, d: &str, v: &Value) -> Result<(), String> {
    let _guard = CHANGES.lock().map_err(|_| "Busy")?;
    let Some(mut r) = read(app, dir)? else { return Ok(()) };
    let state = v["state"].as_str().unwrap_or("");
    if !r.revision.is_empty()
        && r.device == d
        && v["id"] == r.id
        && v["revision"] == r.revision
        && state != r.state
        && matches!(state, "requested" | "reviewed" | "approved" | "declined")
    {
        r.state = state.into();
        save(app, dir, &r)?;
    }
    Ok(())
}

#[derive(Deserialize)]
pub struct Request {
    mission: String,
    action: String,
    code: Option<String>,
    description: Option<String>,
    expected: Option<String>,
    number: Option<u32>,
}
/// Inspect every pending filename before permitting the user to save a checkpoint.
fn changes(dir: &Path) -> Result<String, String> {
    gitlite::root(dir)?;
    let names = crew::git(dir, &["status", "--porcelain", "-uall"])?;
    if names.len() > 24000
        || names.lines().any(|line| {
            line.contains('"')
                || line.split_whitespace().any(keyhand::looks_secret)
                || keyhand::looks_secret(line.get(3..).unwrap_or(""))
                || line.contains("secrets/")
        })
    {
        return Err("Review sensitive or unusual files and ignored folders in Git before saving.".into());
    }
    Ok(names)
}
/// Keep a dirty working tree out of releases until the owner saves it.
fn checkpoint(dir: &Path, expected: &str) -> Result<String, String> {
    let names = changes(dir)?;
    if names.is_empty() || names != expected {
        return Err("Refresh and review the changed files first.".into());
    }
    crew::git(dir, &["add", "-A", "--", "."])?;
    let staged = crew::git(dir, &["diff", "--cached", "--name-only", "-z"])?;
    if staged
        .split('\0')
        .any(|f| keyhand::looks_secret(f) || f.contains("secrets/"))
    {
        return Err("Review staged secrets before saving.".into());
    }
    crew::git(
        dir,
        &[
            "-c",
            "user.name=DreamSuite",
            "-c",
            "user.email=dreamsuite@localhost",
            "commit",
            "-qm",
            "Local Mission checkpoint",
        ],
    )?;
    Ok("Checkpoint saved on this PC.".into())
}
/// Require the selected Mission, local release and two distinct team decisions for conversion.
fn change(app: &tauri::AppHandle, dir: &Path, q: &Request) -> Result<String, String> {
    let _guard = CHANGES.lock().map_err(|_| "Busy")?;
    let mut r = read(app, dir)?.ok_or("This Mission is not a prototype.")?;
    let d = device(app)?;
    if !r.device.is_empty() && d != r.device {
        return Err("Restore the original pairing first.".into());
    }
    if q.action == "describe" {
        r.description = summary(q.description.as_deref().unwrap_or(""))?;
        r.commit.clear();
        r.revision.clear();
        r.state = "testing".into();
        save(app, dir, &r)?;
        return Ok("Description saved. Previous review requests are cleared.".into());
    }
    let head = gitlite::clean(dir)?;
    if q.expected.as_deref() != Some(head.as_str()) || !gitlite::history(dir)?.first().is_some_and(|(_, s)| s == &head)
    {
        return Err("Make a checked local release of this revision first.".into());
    }
    if q.action == "request" && !d.is_empty() {
        r.device = d;
        r.revision = token()?;
        r.commit = head;
        r.state = "requested".into();
        save(app, dir, &r)?;
        return Ok("Conversion queued for architecture review and management approval.".into());
    }
    if q.action != "convert" || (!d.is_empty() && (r.device != d || r.commit != head || r.state != "approved")) {
        return Err("Wait for approval of this exact release.".into());
    }
    fs::remove_file(file(app, dir)?).map_err(|e| e.to_string())?;
    Ok("Converted locally. Set up the repository, then request server and technology approvals separately.".into())
}
/// Serialize Git operations even across rapid repeated requests.
static WORK: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// Inspect local history or perform a deliberate authenticated local action.
#[tauri::command]
pub async fn prototype_action(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    mut request: Request,
) -> Result<Value, String> {
    unlocked(&lk)?;
    if request.mission != on_board()? {
        return Err("Mission changed. Refresh first.".into());
    }
    if request.action == "badge" {
        let dir = workspace::Workspace::open(&chosen_root(&app)?)?.project()?;
        return Ok(json!({"prototype":read(&app,&dir)?.is_some()}));
    }
    if request.action != "view" {
        let code = request.code.take().unwrap_or_default();
        vault_job(v, move |v| v.step_up_as(&code, "prototype_action")).await?;
        disk_floor(&app)?;
    }
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || run(&app, &request))
        .await
        .map_err(|e| e.to_string())?
}
/// Local releases run the same precheck as other changes and never push.
fn run(app: &tauri::AppHandle, q: &Request) -> Result<Value, String> {
    let _guard = WORK.try_lock().map_err(|_| "Local checks are busy.")?;
    let dir = workspace::Workspace::open(&chosen_root(app)?)?.project()?;
    if q.mission != on_board()? || missions::card_at(&dir).is_none_or(|c| c.id != q.mission) {
        return Err("Mission changed.".into());
    }
    let record = read(app, &dir)?;
    let linked = !device(app)?.is_empty();
    if linked && record.is_none() {
        return Err("Choose a prototype for local releases.".into());
    }
    let expected = q.expected.as_deref().unwrap_or("");
    let message = match q.action.as_str() {
        "view" => {
            let ready = dir.join(".git").try_exists().map_err(|e| e.to_string())?;
            let history = if ready { gitlite::history(&dir)? } else { vec![] };
            let names = if ready { changes(&dir)? } else { String::new() };
            let head = if ready && names.is_empty() {
                gitlite::clean(&dir).unwrap_or_default()
            } else {
                String::new()
            };
            return Ok(
                json!({"ready":ready,"history":history,"changes":names,"head":head,"linked":linked,"prototype":record.is_some(),"description":record.as_ref().map(|r|&r.description),"state":record.as_ref().map(|r|&r.state)}),
            );
        }
        "init" if !dir.join(".git").try_exists().map_err(|e| e.to_string())? => {
            if crew::git(&dir, &["rev-parse", "--show-toplevel"]).is_ok() {
                return Err("Move this Mission outside its parent repository.".into());
            }
            crew::git(&dir, &["init", "-b", "main"])?;
            "Local history started. Review the files before saving.".into()
        }
        "save" => checkpoint(&dir, expected)?,
        "release" => {
            if gitlite::clean(&dir)? != expected {
                return Err("Review this checkpoint again.".into());
            }
            commands::mission_review::deployment(app, &dir)?;
            let node = engine::node_path()?;
            let (code, _) = keyhand::check_suites(&dir, &node, true)?;
            if code != 0 {
                return Err("Checks failed. Open Runs and correct the failures before release.".into());
            }
            keyhand::receipt(&dir, &node)?;
            if on_board()? != q.mission {
                return Err("Mission changed during checks.".into());
            }
            commands::mission_review::deployment(app, &dir)?;
            gitlite::release(&dir, expected)?
        }
        "restore" => {
            safety_backup(app, "a local restore")?;
            gitlite::restore(&dir, q.number.unwrap_or_default(), expected)?
        }
        "describe" | "request" | "convert" => change(app, &dir, q)?,
        _ => return Err("Refresh local releases.".into()),
    };
    key_log(app, "owner", "prototype_action", "done", &q.action);
    Ok(json!({"message":message}))
}

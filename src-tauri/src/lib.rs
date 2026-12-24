//! DreamSuite Harness Studio, Phase 0: a signed window that starts the bundled Harness Kit engine and shows where setup
//! stands.
//!
//! The read-only commands take no argument from the window, so nothing the page sends can choose a path, a program or
//! a flag. The vault commands (Phase 1) take only a passphrase, a six-digit code, a key's name and its value; the vault
//! file's place is fixed by the app. See docs/THREAT-MODEL.md.
//! Flow: run() builds the app (window, plugins, states, background jobs), then the window calls the fixed command list
//! in generate_handler; each command, in this file or in src/commands/ by area, checks the lock and vault where needed
//! and calls its module (vault, missions, engine, admin, updates, security and the rest).
//! Works with: src/commands/ (the commands by area), every module in src-tauri/src, build.rs and capabilities/main.json
//! (the allowed commands), ui/ (the window).

use dreamsuite_core::admin;
use dreamsuite_core::cleanup;
use dreamsuite_core::glossary;
use dreamsuite_core::link;
use dreamsuite_core::publish;
use dreamsuite_core::rollback;
use dreamsuite_core::runner;
use dreamsuite_core::signkey;
use dreamsuite_core::{under_no_link, write_no_link};
mod a3d;
use dreamsuite_core::dataconn;
pub use dreamsuite_core::engine;
use dreamsuite_core::health;
use dreamsuite_core::machine;
pub use dreamsuite_core::manifest;
use dreamsuite_core::memguard;
use dreamsuite_core::place;
use dreamsuite_core::pqtls;
use dreamsuite_core::security;
mod gitlite;
mod popout;
use dreamsuite_core::agentcfg;
use dreamsuite_core::backup;
use dreamsuite_core::bringin;
use dreamsuite_core::comms;
use dreamsuite_core::crew;
use dreamsuite_core::desktop_part;
use dreamsuite_core::initiate;
use dreamsuite_core::install;
use dreamsuite_core::keyhand;
use dreamsuite_core::lock;
use dreamsuite_core::missions;
use dreamsuite_core::movepc;
use dreamsuite_core::preflight;
use dreamsuite_core::quick;
use dreamsuite_core::record;
use dreamsuite_core::releases;
use dreamsuite_core::rulenotes;
use dreamsuite_core::rules;
use dreamsuite_core::rustup;
use dreamsuite_core::speech;
use dreamsuite_core::stack;
use dreamsuite_core::tech;
use dreamsuite_core::techwatch;
use dreamsuite_core::uninstall;
use dreamsuite_core::updates;
use dreamsuite_core::vault;

/// The window commands, one file per area; each uses this file's shared helpers and states through `use crate::*`.
mod commands {
    pub mod access;
    pub mod admin_team;
    pub mod agent_links;
    pub mod client_installs;
    pub mod contract_feed;
    pub mod contract_review;
    pub mod crypto;
    pub mod data;
    pub mod devices;
    pub mod intake;
    pub mod keys_and_views;
    pub mod managed;
    pub mod memory_policy;
    pub mod mission_bay;
    pub mod mission_care;
    pub mod mission_review;
    pub mod mission_routes;
    pub mod overlap;
    pub mod pq;
    pub mod prototype;
    pub mod releases_runner;
    pub mod remote_runner;
    pub mod roster;
    pub mod s508;
    pub mod safety;
    pub mod toolsets;
    pub mod validation;
    pub mod vault_setup;
    pub mod voice_comms;
}
use commands::access::*;
use commands::admin_team::*;
use commands::agent_links::*;
use commands::client_installs::client_install;
use commands::contract_feed::{self, contract_send};
use commands::crypto::*;
use commands::data::*;
use commands::devices::*;
use commands::keys_and_views::*;
use commands::mission_bay::*;
use commands::mission_care::*;
use commands::mission_review::mission_review;
use commands::mission_routes::{mission_routes, mission_transactions};
use commands::overlap::*;
use commands::pq::*;
use commands::prototype::prototype_action;
use commands::releases_runner::*;
use commands::remote_runner::{runner_choices, runner_route};
use commands::roster::*;
use commands::s508::*;
use commands::safety::*;
use commands::toolsets::toolset;
use commands::validation::*;
use commands::vault_setup::*;
use commands::voice_comms::*;
use dreamsuite_core::watch;
use dreamsuite_core::weather;
pub use dreamsuite_core::workspace;

use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::Manager;

#[derive(Serialize)]
pub struct AppInfo {
    app_version: String,
    /// The commit the app was built from (the build machine's GITHUB_SHA, cut to 7), or "local".
    app_commit: String,
    kit_version: Option<String>,
    kit_commit: Option<String>,
    workspace: String,
    /// False until the user has said where the workspace goes (first run): nothing is made on disk before that.
    workspace_chosen: bool,
    /// False until the user has been asked which optional parts they want (first run).
    optional_asked: bool,
    optional: Vec<String>,
    /// False until the first start has asked whether the user has a VR headset.
    vr_asked: bool,
}

/// The kit folder that ships inside the app's resources.
fn bundled_kit(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .resource_dir()
        .map(|d| d.join("kit"))
        .map_err(|e| format!("cannot find the app's resources: {e}"))
}

/// The live kit (bundled kit with a newer, signed Amazing3D), once it has passed its full check in this run.
/// `None` = not checked yet; `Some(None)` = checked, use the bundled kit.
static LIVE_KIT: std::sync::Mutex<Option<Option<PathBuf>>> = std::sync::Mutex::new(None);

/// The app data folder where installed content updates are kept.
fn content_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("content"))
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

/// The app data folder where an installed live kit is kept.
fn live_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("live-kit"))
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

/// The kit the engine runs: the live kit when one is installed and passes its full check (signature, every
/// Amazing3D file against the signed list, every other file against the bundled manifest), else the bundled kit.
fn kit_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let bundled = bundled_kit(app)?;
    let mut cache = LIVE_KIT.lock().map_err(|_| "kit state is broken")?;
    if cache.is_none() {
        // After an app update the live kit may sit on the old built-in kit: refresh_live rebuilds it on the new one
        // from the installed, re-checked release, or falls back to the built-in kit.
        let live = match (
            live_dir(app).ok().filter(|d| d.join("CURRENT").exists()),
            content_dir(app).ok(),
        ) {
            (Some(d), Some(store)) => match install::refresh_live(&bundled, &store, &d, updates::UPDATE_PUBKEY) {
                Ok(install::Refresh::Fine(k)) | Ok(install::Refresh::Rebuilt(k)) => Some(k),
                _ => None,
            },
            _ => None,
        };
        *cache = Some(live);
    }
    Ok(cache.clone().flatten().unwrap_or(bundled))
}

/// The app's settings.json in its own data folder.
fn settings_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("settings.json"))
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

/// The workspace folder in use: the one the user picked, else the default.
fn workspace_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // The user's own choice first (Menu or setup screen, Change), then the default.
    if let Some(ws) = place::read(&settings_file(app)?).workspace {
        return Ok(ws);
    }
    default_workspace(app)
}

/// The workspace, only once the user has chosen it (first run asks). Every command that makes folders goes through
/// this.
fn chosen_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    place::read(&settings_file(app)?)
        .workspace
        .ok_or_else(|| "Pick where your workspace goes first.".to_string())
}

/// The default workspace folder, DreamSuite inside the user's Documents.
fn default_workspace(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // Documents on Windows and macOS; a Linux desktop without XDG user folders falls back to the home folder.
    let docs = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir())
        .map_err(|e| format!("cannot find the Documents or home folder: {e}"))?;
    Ok(docs.join("DreamSuite"))
}

/// The app's version, commit, kit version and workspace, for the header and About.
#[tauri::command]
fn app_info(app: tauri::AppHandle) -> Result<AppInfo, String> {
    let kit = kit_dir(&app)?;
    let source = manifest::read_source(&kit).ok();
    let settings = place::read(&settings_file(&app)?);
    Ok(AppInfo {
        app_version: app.package_info().version.to_string(),
        app_commit: env!("DREAMSUITE_COMMIT").to_string(),
        kit_version: source.as_ref().map(|s| s.version.clone()),
        kit_commit: source.as_ref().map(|s| s.sotc_commit.clone()),
        workspace: workspace_root(&app)?.display().to_string(),
        workspace_chosen: settings.workspace.is_some(),
        optional_asked: settings.optional_asked,
        optional: settings.optional,
        vr_asked: settings.vr_asked,
    })
}

/// Starts the kit engine when needed and reports its setup steps for the screen.
#[tauri::command]
async fn engine_status(app: tauri::AppHandle) -> Result<engine::Status, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    // The engine runs off the UI thread: it starts a process and waits for it.
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::status(&node, &kit, &ws)
    })
    .await
    .map_err(|e| format!("the engine check stopped: {e}"))?
}

/// The game the harness was proven on (About). One fixed address, opened in the user's own browser: the window gets
/// this command and no opener permission of its own, so its page can open nothing else.
pub const GAME_URL: &str = "https://shadowsofthecorn.com/";

/// The bundled kit's release log (dashboard), after the kit passes its manifest check. No argument.
#[tauri::command]
async fn kit_releases(app: tauri::AppHandle) -> Result<Vec<releases::Release>, String> {
    let kit = kit_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || releases::read(&kit))
        .await
        .map_err(|e| format!("the release log stopped: {e}"))?
}

/// The bundled kit's rules by area and its "Before you call it done" list (dashboard), after the manifest check.
#[tauri::command]
async fn kit_rules(app: tauri::AppHandle) -> Result<rules::Rules, String> {
    let kit = kit_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || rules::read(&kit))
        .await
        .map_err(|e| format!("the rules could not be read: {e}"))?
}

/// The picked Mission's own rules, read from its PROJECT-LESSONS.md, beside the core (RHE) rules.
#[derive(serde::Serialize)]
struct MissionRules {
    mission: Option<String>,
    rules: Vec<rules::MissionRule>,
}

/// The Mission's PROJECT-LESSONS.md path, or an error when no Mission is picked yet.
fn mission_file(app: &tauri::AppHandle) -> Result<(String, PathBuf), String> {
    let id = workspace::mission().ok_or("pick a Mission first: its rules live in its own folder")?;
    let ws = workspace::Workspace::open(&chosen_root(app)?)?;
    Ok((
        id.clone(),
        ws.resolve(&format!("projects/{id}/{}", rules::MISSION_FILE))?,
    ))
}

/// Reads the picked Mission's own rules (an empty list when it has none, or no Mission is picked yet).
#[tauri::command]
async fn mission_rules(app: tauri::AppHandle) -> Result<MissionRules, String> {
    let Ok((id, file)) = mission_file(&app) else {
        return Ok(MissionRules {
            mission: None,
            rules: vec![],
        });
    };
    tauri::async_runtime::spawn_blocking(move || {
        let text = std::fs::read_to_string(&file).unwrap_or_default();
        let mut list = rules::mission_parse(&text);
        let spec: serde_json::Value = std::fs::read_to_string(reactor_file(&file))
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        let checks = rules::reactor_checks(&spec);
        for r in &mut list {
            r.check = checks.get(&r.id).cloned();
        }
        Ok(MissionRules {
            mission: Some(id),
            rules: list,
        })
    })
    .await
    .map_err(|e| format!("the Mission rules could not be read: {e}"))?
}

/// The Mission's Reactor tables file, beside its PROJECT-LESSONS.md.
fn reactor_file(lessons: &Path) -> PathBuf {
    lessons
        .parent()
        .unwrap_or(Path::new("."))
        .join("harness")
        .join("reactor.json")
}

/// Writes the Mission's rule list back, keeping the rest of PROJECT-LESSONS.md word for word, and its checks into the
/// Mission's Reactor (rules.rs reactor_apply), linted by the kit's own reactor.mjs. A bad table puts both files back.
fn mission_write(
    file: &Path,
    change: impl FnOnce(&mut Vec<rules::MissionRule>) -> Result<(), String>,
) -> Result<Vec<rules::MissionRule>, String> {
    let text = std::fs::read_to_string(file).unwrap_or_default();
    let mut list = rules::mission_parse(&text);
    let base = file.parent().ok_or("the Mission's folder cannot be found")?;
    let rf = under_no_link(base, &["harness", "reactor.json"])?;
    let old_spec = std::fs::read_to_string(&rf).ok();
    let checks = old_spec
        .as_deref()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(t).ok())
        .map(|v| rules::reactor_checks(&v))
        .unwrap_or_default();
    for r in &mut list {
        r.check = checks.get(&r.id).cloned();
    }
    change(&mut list)?;
    let wants = list.iter().any(|r| r.check.is_some());
    let new_spec = match &old_spec {
        Some(t) => {
            let mut v: serde_json::Value = serde_json::from_str(t)
                .map_err(|_| "the Mission's harness/reactor.json could not be read".to_string())?;
            rules::reactor_apply(&mut v, &list)?;
            Some(serde_json::to_string_pretty(&v).map_err(|e| e.to_string())? + "\n")
        }
        None if wants => {
            return Err(
                "this Mission has no Reactor yet (harness/reactor.json): run Set it up first, then add the check"
                    .into(),
            )
        }
        None => None,
    };
    std::fs::write(file, rules::mission_render(&text, &list))
        .map_err(|e| format!("PROJECT-LESSONS.md could not be saved: {e}"))?;
    if let (Some(n), Some(o)) = (new_spec, old_spec) {
        if n != o {
            std::fs::write(&rf, &n).map_err(|e| format!("harness/reactor.json could not be saved: {e}"))?;
            if let Err(e) = reactor_run(file.parent().unwrap_or(Path::new(".")), &["lint"]) {
                let _ = std::fs::write(&rf, o);
                let _ = std::fs::write(file, &text);
                return Err(format!("the check was not saved: {e}"));
            }
        }
    }
    Ok(list)
}

/// Runs the Mission's own harness/bin/reactor.mjs with fixed arguments (lint, or next --json) on its reactor.json.
/// Returns its output, or why it failed. Nothing from the page reaches the command line.
fn reactor_run(mission: &Path, cmd: &[&str]) -> Result<String, String> {
    let bin = mission.join("harness").join("bin").join("reactor.mjs");
    if !bin.is_file() {
        return Err("the Mission has no harness/bin/reactor.mjs: run Set it up first".into());
    }
    let node = engine::node_path()?;
    let mut c = std::process::Command::new(node);
    c.arg(bin)
        .args(cmd)
        .arg("--tables")
        .arg(mission.join("harness").join("reactor.json"))
        .current_dir(mission);
    let (code, out) = keyhand::run_child(c, &[], std::time::Duration::from_secs(60))?;
    if cmd.first() == Some(&"lint") && code != 0 {
        return Err(out.trim().to_string());
    }
    Ok(out)
}

/// Mission rules enforced: before a push through the app, the Mission's Reactor runs on the change, and a Mission
/// rule's check that matches holds the push with the rule's words. No Reactor, no Mission rows: nothing to hold.
fn mission_gate(project: &Path) -> Result<(), String> {
    let rf = project.join("harness").join("reactor.json");
    let Ok(t) = std::fs::read_to_string(&rf) else {
        return Ok(());
    };
    if !t.contains("\"mission-") {
        return Ok(());
    }
    let out = reactor_run(project, &["next", "--json"])?;
    let held = rules::refusals(&out)?;
    if held.is_empty() {
        return Ok(());
    }
    Err(format!("held by this Mission's rules: {}", held.join("; ")))
}

/// Adds or changes one Mission rule. A rule that changes a core rule (now or before) needs a fresh 2FA Auth Code.
#[tauri::command]
async fn mission_rule_save(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    rule: rules::MissionRule,
    was: Option<String>,
    code: Option<String>,
) -> Result<Vec<rules::MissionRule>, String> {
    unlocked(&lk)?;
    let core = rules::read(&kit_dir(&app)?)?;
    rules::mission_check(&rule, &core)?;
    let (_, file) = mission_file(&app)?;
    let old = rules::mission_parse(&std::fs::read_to_string(&file).unwrap_or_default());
    let key = was.clone().unwrap_or_else(|| rule.id.clone());
    let before = old.iter().find(|r| r.id == key).cloned();
    if was.is_some() && before.is_none() {
        return Err(format!("no Mission rule {key} to change"));
    }
    if rule.id != key && old.iter().any(|r| r.id == rule.id) {
        return Err(format!("{} is already a Mission rule", rule.id));
    }
    if was.is_none() && before.is_some() {
        return Err(format!("{} is already a Mission rule", rule.id));
    }
    if let Some(c) = &rule.check {
        rules::check_ok(&rule.id, c)?;
    }
    let checks = std::fs::read_to_string(reactor_file(&file))
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .map(|v| rules::reactor_checks(&v))
        .unwrap_or_default();
    let had = checks.get(&key).cloned();
    let loosens = had.is_some() && (had != rule.check || rule.id != key);
    if rule.overrides.is_some() || before.as_ref().is_some_and(|b| b.overrides.is_some()) || loosens {
        let code = code.ok_or(if loosens {
            "this changes or drops a rule's check, which loosens it: enter a 2FA Auth Code"
        } else {
            "this rule changes a core rule: enter a 2FA Auth Code"
        })?;
        vault_job(v, move |v| v.step_up_as(&code, "mission_rule_save")).await?;
    }
    tauri::async_runtime::spawn_blocking(move || {
        mission_write(&file, |list| {
            match list.iter_mut().find(|r| r.id == key) {
                Some(r) => *r = rule,
                None => list.push(rule),
            }
            Ok(())
        })
    })
    .await
    .map_err(|e| format!("the Mission rule was not saved: {e}"))?
}

/// The boarded Mission's glossary file, or why there is none to read.
fn glossary_file(app: &tauri::AppHandle) -> Result<(String, PathBuf), String> {
    let id = workspace::mission().ok_or("pick a Mission first: its words live in its own folder")?;
    let ws = workspace::Workspace::open(&chosen_root(app)?)?;
    Ok((id.clone(), ws.resolve(&format!("projects/{id}/{}", glossary::FILE))?))
}

/// What the Rules screen and Samantha show of a Mission's glossary.
#[derive(serde::Serialize, Default)]
struct GlossaryView {
    mission: Option<String>,
    words: Vec<glossary::Word>,
    exists: bool,
}

/// Reads the boarded Mission's own words (empty with no Mission on board or no GLOSSARY.md yet).
#[tauri::command]
async fn glossary_view(app: tauri::AppHandle) -> Result<GlossaryView, String> {
    let Ok((id, file)) = glossary_file(&app) else {
        return Ok(GlossaryView::default());
    };
    tauri::async_runtime::spawn_blocking(move || {
        let ok = std::fs::symlink_metadata(&file)
            .map(|m| m.is_file() && m.len() < 2 * 1024 * 1024)
            .unwrap_or(false);
        let text = if ok {
            std::fs::read_to_string(&file).unwrap_or_default()
        } else {
            String::new()
        };
        GlossaryView {
            mission: Some(id),
            words: glossary::parse(&text),
            exists: ok,
        }
    })
    .await
    .map_err(|e| e.to_string())
}

/// Adds a word to the Mission's glossary, or changes the one named `was`. Words are meanings, not settings, so no code.
#[tauri::command]
async fn glossary_save(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    word: glossary::Word,
    was: Option<String>,
) -> Result<Vec<glossary::Word>, String> {
    unlocked(&lk)?;
    glossary::check(&word)?;
    let (_, file) = glossary_file(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let text = std::fs::read_to_string(&file).unwrap_or_default();
        let mut list = glossary::parse(&text);
        glossary::upsert(&mut list, word, was.as_deref())?;
        std::fs::write(&file, glossary::render(&text, &list))
            .map_err(|e| format!("GLOSSARY.md could not be saved: {e}"))?;
        Ok(glossary::parse(&std::fs::read_to_string(&file).unwrap_or_default()))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Takes one word out of the Mission's glossary.
#[tauri::command]
async fn glossary_remove(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    term: String,
) -> Result<Vec<glossary::Word>, String> {
    unlocked(&lk)?;
    let (_, file) = glossary_file(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let text = std::fs::read_to_string(&file).map_err(|_| "this Mission has no GLOSSARY.md yet".to_string())?;
        let mut list = glossary::parse(&text);
        let before = list.len();
        list.retain(|w| w.term.to_lowercase() != term.to_lowercase());
        if list.len() == before {
            return Err(format!("no word {term} in the glossary"));
        }
        std::fs::write(&file, glossary::render(&text, &list))
            .map_err(|e| format!("GLOSSARY.md could not be saved: {e}"))?;
        Ok(list)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Removes one Mission rule. Removing a rule that changes a core rule needs a fresh 2FA Auth Code too.
#[tauri::command]
async fn mission_rule_remove(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    code: Option<String>,
) -> Result<Vec<rules::MissionRule>, String> {
    unlocked(&lk)?;
    if !rules::mission_id_ok(&id) {
        return Err("not a Mission rule id".into());
    }
    let (_, file) = mission_file(&app)?;
    let old = rules::mission_parse(&std::fs::read_to_string(&file).unwrap_or_default());
    let r = old.iter().find(|r| r.id == id).ok_or(format!("no Mission rule {id}"))?;
    let checked = std::fs::read_to_string(reactor_file(&file))
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .is_some_and(|v| rules::reactor_checks(&v).contains_key(&id));
    if r.overrides.is_some() || checked {
        let code = code.ok_or(if checked {
            "this rule has a check that holds pushes: enter a 2FA Auth Code to remove it"
        } else {
            "this rule changes a core rule: enter a 2FA Auth Code"
        })?;
        vault_job(v, move |v| v.step_up_as(&code, "mission_rule_remove")).await?;
    }
    tauri::async_runtime::spawn_blocking(move || {
        mission_write(&file, |list| {
            list.retain(|r| r.id != id);
            Ok(())
        })
    })
    .await
    .map_err(|e| format!("the Mission rule was not removed: {e}"))?
}

/// The key vault (Phase 1). It lives in the app's own data folder, never in the workspace the agents can read.
type VaultState = std::sync::Arc<std::sync::Mutex<vault::Vault>>;
type LockState = std::sync::Arc<std::sync::Mutex<lock::Lock>>;

/// Every command that changes something refuses while the screen lock is closed (lock.rs).
fn unlocked(l: &LockState) -> Result<(), String> {
    l.lock()
        .map_err(|_| "the lock stopped after an error; restart the app".to_string())?
        .guard()
}

/// Borrows the vault, failing clearly if an earlier error broke its lock.
fn vault_lock(v: &VaultState) -> Result<std::sync::MutexGuard<'_, vault::Vault>, String> {
    v.lock()
        .map_err(|_| "the vault stopped after an error; restart the app".to_string())
}

/// Runs a vault step off the UI thread: opening the vault derives its key with Argon2id (64 MiB, about a second).
async fn vault_job<T: Send + 'static>(
    v: tauri::State<'_, VaultState>,
    f: impl FnOnce(&mut vault::Vault) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let v = v.inner().clone();
    tauri::async_runtime::spawn_blocking(move || f(&mut *vault_lock(&v)?))
        .await
        .map_err(|e| format!("the vault step stopped: {e}"))?
}

/// What the screen shows about the vault, with no argument.
#[tauri::command]
async fn vault_status(v: tauri::State<'_, VaultState>) -> Result<vault::Status, String> {
    vault_job(v, |v| Ok(v.status())).await
}

/// Makes a new vault from a passphrase and returns its 2FA enrolment.
#[tauri::command]
async fn vault_create(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    pass: String,
) -> Result<vault::Enrol, String> {
    unlocked(&lk)?;
    let pass = zeroize::Zeroizing::new(pass);
    vault_job(v, move |v| v.create(&pass, "DreamSuite vault")).await
}

/// Confirms the new vault's 2FA with a first code before it is used.
#[tauri::command]
async fn vault_confirm(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<vault::Status, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        v.confirm(&code)?;
        Ok(v.status())
    })
    .await
}

/// Opens the vault with the passphrase and a fresh 2FA Auth Code.
#[tauri::command]
async fn vault_unlock(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    pass: String,
    code: String,
) -> Result<vault::Status, String> {
    unlocked(&lk)?;
    let pass = zeroize::Zeroizing::new(pass);
    vault_job(v, move |v| {
        v.unlock(&pass, &code)?;
        Ok(v.status())
    })
    .await
}

/// Shuts the vault and forgets every agent's session approval.
#[tauri::command]
async fn vault_close(v: tauri::State<'_, VaultState>, g: tauri::State<'_, KeyGate>) -> Result<vault::Status, String> {
    if let Ok(mut g) = g.lock() {
        g.close_all("the key vault was closed");
    }
    vault_job(v, |v| {
        v.lock();
        Ok(v.status())
    })
    .await
}

/// Adds or changes one key in the vault, with a fresh 2FA Auth Code.
#[tauri::command]
async fn vault_set(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    name: String,
    value: String,
    code: String,
) -> Result<vault::Status, String> {
    unlocked(&lk)?;
    let value = zeroize::Zeroizing::new(value);
    vault_job(v, move |v| {
        v.set(&name, &value, &code)?;
        Ok(v.status())
    })
    .await
}

/// Removes one key from the vault, with a fresh 2FA Auth Code.
#[tauri::command]
async fn vault_remove(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    name: String,
    code: String,
) -> Result<vault::Status, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        v.remove(&name, &code)?;
        Ok(v.status())
    })
    .await
}

/// Builds and starts the app: plugins, shared states, background jobs and the command list.
pub fn run() {
    // An agent's MCP config starts this app with --mcp: then it is only the stdio bridge to the running app.
    if std::env::args().any(|a| a == "--mcp") {
        std::process::exit(keyhand::mcp_main());
    }
    // The uninstaller's hook (windows/hooks.nsh) runs these before the files go; no window opens.
    if let Some(code) = uninstall::from_args() {
        std::process::exit(code);
    }
    // Every HTTPS call from here on offers the hybrid post-quantum key exchange first (pqtls.rs).
    pqtls::setup();
    tauri::Builder::default()
        // The Amazing3D Studio's pages and the boarded mission's models, read only, for the studio windows (a3d.rs).
        .register_uri_scheme_protocol("a3d", |ctx, req| a3d_serve(ctx.app_handle(), ctx.webview_label(), &req))
        .plugin(tauri_plugin_opener::init())
        // Used only by workspace_pick on the Rust side; the window holds no dialog permission of its own.
        .plugin(tauri_plugin_dialog::init())
        // The app's own updates: signed with the owner's key (tauri.conf.json plugins.updater.pubkey, the same key as
        // UPDATE_PUBKEY), from one fixed address. Used from Rust only; the window holds no updater permission.
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Notifications are sent from Rust only (needs_notify); the window holds no notification permission.
        .plugin(tauri_plugin_notification::init())
        // Start at sign-in, switched from Rust only (autostart_set); the window holds no autostart permission.
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .setup(|app| {
            let dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("cannot find the app's data folder: {e}"))?;
            let state: VaultState =
                std::sync::Arc::new(std::sync::Mutex::new(vault::Vault::new(dir.join("vault.json"))));
            let _ = std::fs::create_dir_all(&dir);
            let hs: HealthState =
                std::sync::Arc::new(std::sync::Mutex::new(health::Health::new(Some(dir.join("health.log")))));
            if let Some(what) = health::heal_settings(&dir.join("settings.json")) {
                if let Ok(mut h) = hs.lock() {
                    h.note("settings", &what);
                }
            }
            let _ = mission_sync(app.handle());
            app.manage(hs);
            let ns: NeedsState = Default::default();
            app.manage(ns);
            let watcher = app.handle().clone();
            std::thread::spawn(move || {
                let started = std::time::Instant::now();
                let mut last_heal = started;
                let mut next_scan = started + std::time::Duration::from_secs(120);
                let mut next_patch = started + std::time::Duration::from_secs(180);
                let mut first_patch = true;
                // The needs watcher: every 30 s it counts open contracts and board items waiting on the operator. The
                // first count only sets the flags, so a start never fires old news as notifications.
                let _ = needs_scan(&watcher);
                let mut next_needs = started + NEEDS_EVERY;
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    heal_tick(&watcher, &mut last_heal);
                    if std::time::Instant::now() >= next_needs {
                        next_needs = std::time::Instant::now() + NEEDS_EVERY;
                        let up = needs_scan(&watcher);
                        needs_notify(&watcher, &up);
                    }
                    if std::time::Instant::now() >= next_scan {
                        next_scan = std::time::Instant::now() + SCAN_EVERY;
                        if let Err(e) = tauri::async_runtime::block_on(security_run(watcher.clone())) {
                            health_note(&watcher, "security", &format!("scan did not finish: {e}"));
                        }
                        if let Err(e) = cleanup_now(&watcher) {
                            health_note(&watcher, "cleanup", &format!("did not finish: {e}"));
                        }
                    }
                    if std::time::Instant::now() >= next_patch {
                        next_patch = std::time::Instant::now() + PATCH_EVERY;
                        tauri::async_runtime::block_on(self_patch(&watcher, first_patch));
                        first_patch = false;
                    }
                }
            });
            app.manage(state);
            let pending: PendingPlace = std::sync::Arc::new(std::sync::Mutex::new(None));
            app.manage(pending);
            let mon: MonitorState = std::sync::Arc::new(std::sync::Mutex::new(None));
            app.manage(mon);
            let upd: UpdatesState = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
            app.manage(upd);
            let busy: InstallBusy = std::sync::Arc::new(std::sync::Mutex::new(false));
            app.manage(busy);
            app.manage(WeatherChoices::default());
            let kg: KeyGate = std::sync::Arc::new(std::sync::Mutex::new(keyhand::Gate::default()));
            app.manage(kg);
            let kh = app.handle().clone();
            if let Err(e) = keyhand::listen(&dir, std::sync::Arc::new(move |q| key_request(&kh, q))) {
                health_note(app.handle(), "agents", &e);
            }
            let lk: LockState = std::sync::Arc::new(std::sync::Mutex::new(lock::Lock::new(dir.join("lock.json"))));
            app.manage(lk);
            app.manage(ProofState::default());
            let lns: LinksState = Default::default();
            app.manage(lns);
            let sw = app.handle().clone();
            std::thread::spawn(move || link_sweep(sw));
            let ls: LinkState = Default::default();
            app.manage(ls);
            tauri::async_runtime::spawn(link_loop(app.handle().clone()));
            if std::env::args().any(|a| a == "--autostart") {
                tauri::async_runtime::spawn(autostart_resume(app.handle().clone()));
            }
            let adm: AdminState = std::sync::Arc::new(std::sync::Mutex::new(None));
            app.manage(adm);
            app.manage(CrewShared::default());
            app.manage(WatchState::default());
            let sp: SpeechState = std::sync::Arc::new(std::sync::Mutex::new(Speech {
                engine: None,
                checked: false,
            }));
            app.manage(sp.clone());
            let sb: SpeechBusy = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
            app.manage(sb);
            let mg = app.handle().clone();
            std::thread::spawn(move || memory_watch(mg));
            let backup_app = app.handle().clone();
            std::thread::spawn(move || release_backup_watch(backup_app));
            // The speech engine gives its memory back after 10 minutes with nothing said.
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(60));
                if let Ok(mut g) = sp.lock() {
                    if g.engine
                        .as_ref()
                        .map(|e| e.last.elapsed() > speech::IDLE)
                        .unwrap_or(false)
                    {
                        g.engine = None;
                    }
                }
            });
            // Closing the main window closes every popped-out section with it.
            if let Some(main) = app.get_webview_window("main") {
                let h = app.handle().clone();
                main.on_window_event(move |e| {
                    if let tauri::WindowEvent::CloseRequested { .. } = e {
                        for (label, w) in h.webview_windows() {
                            if label.starts_with("pop-") || label.starts_with("a3d-") {
                                let _ = w.close();
                            }
                        }
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            engine_status,
            open_game,
            kit_releases,
            kit_rules,
            cleanup_run,
            cleanup_view,
            rollback_list,
            rollback_start,
            runner_choices,
            runner_route,
            runner_status,
            runner_setup,
            runner_start,
            runner_stop,
            autostart_get,
            autostart_set,
            line_lock_set,
            publish_status,
            publish_check,
            publish_public,
            publish_open,
            signing_key_status,
            signing_key_make,
            glossary_view,
            glossary_save,
            glossary_remove,
            mission_rules,
            mission_rule_save,
            mission_rule_remove,
            vault_status,
            vault_create,
            vault_confirm,
            vault_unlock,
            vault_close,
            vault_set,
            vault_remove,
            vault_quick_status,
            vault_hello_on,
            vault_quick_off,
            vault_open_hello,
            vault_change_pass,
            vault_forget,
            vault_reenrol,
            vault_recovery_new,
            agent_connect_view,
            agent_connect,
            agent_disconnect,
            agent_test,
            agent_folder_pick,
            agent_folder_reset,
            uninstall_view,
            uninstall_run,
            setup_run,
            workspace_pick,
            workspace_set,
            workspace_reset,
            missions_list,
            mission_pick,
            mission_status_set,
            mission_bin,
            mission_bin_restore,
            mission_create,
            mission_intake,
            mission_adopt,
            mission_bring_in,
            mission_overlap,
            validation_report,
            mission_repo_set,
            mission_repo_open,
            mission_review,
            mission_routes,
            mission_transactions,
            prototype_action,
            mission_repo_new,
            mission_repo_page,
            signing_site,
            mission_starter,
            mission_purpose_set,
            mission_approve,
            mission_stack_view,
            mission_stack_save,
            tech_view,
            tech_request,
            tech_check,
            tech_approve,
            tech_remove,
            mission_releases,
            mission_release_open,
            data_view,
            backup_make,
            backup_test,
            backup_restore,
            backup_safety,
            backup_sheet,
            backup_restore_typed,
            backup_mirror_pick,
            backup_mirror_off,
            watch_view,
            mission_site_set,
            mission_desktop_add,
            watch_site_open,
            web_site_check,
            link_status,
            link_admin_open,
            link_pair,
            link_forget,
            web_site_open,
            setup_preflight,
            toolset,
            client_install,
            setup_fix_git,
            setup_fix_open,
            watch_start,
            watch_stop,
            code_record_export,
            move_export,
            move_import,
            move_staged,
            move_missions_in,
            gate_stats,
            console_view,
            home_view,
            local_server_view,
            local_server_set,
            weather_place_find,
            weather_place_pick,
            weather_place_clear,
            key_asks,
            key_answer,
            key_view,
            key_resume,
            key_revoke,
            access_scan,
            key_mail_set,
            weather_now,
            weather_set,
            devices_view,
            devices_shot,
            s508_view,
            s508_switch,
            s508_tick,
            s508_badge,
            crypto_state,
            crypto_set,
            crypto_scan,
            crypto_server,
            playtest_view,
            playtest_run,
            playtest_shot,
            logicmap_view,
            popout_open,
            main_place,
            popout_place,
            popout_back,
            a3d_status,
            a3d_open,
            a3d_place,
            screens_list,
            vr_spread,
            health_view,
            security_scan,
            security_view,
            app_update_install,
            update_before_setup,
            update_before_setup_skip,
            rust_status,
            rust_install,
            rust_update,
            auto_patch_set,
            updates_installed,
            updates_roll_back,
            optional_set,
            vr_choose,
            mission_vr_add,
            first_test,
            drive_space,
            machine_health,
            memory_guard_view,
            memory_guard_set,
            pq_status,
            post_quantum_check,
            data_conn_view,
            data_conn_set,
            data_conn_check,
            updates_check,
            updates_later,
            updates_open,
            updates_install,
            lock_status,
            lock_now,
            lock_open,
            lock_set,
            lock_off,
            admin_status,
            admin_open,
            admin_owner_setup,
            admin_runner_key,
            mission_first_push,
            mission_label_make,
            mission_push_state,
            mission_push_branch,
            agent_proof_start,
            agent_proof_status,
            agent_claude_open,
            agent_lights,
            agent_link_events,
            ai_share_set,
            ai_share_view,
            mission_ais_set,
            team_board,
            team_post,
            team_reply,
            crew_view,
            crew_set,
            crew_template,
            ollama_status,
            crew_model_pull,
            crew_run,
            crew_stop,
            admin_stop,
            needs_view,
            notify_set,
            contract_list,
            contract_add,
            contract_act,
            contract_send,
            rule_note_list,
            rule_note_add,
            rule_note_act,
            comms_view,
            carrier_run,
            carrier_pulls,
            speech_status,
            speech_install,
            speech_remove,
            speech_say
        ])
        .build(tauri::generate_context!())
        .expect("error while running DreamSuite Harness Studio")
        .run(|app, event| {
            // The Admin and the speech engine stop with the app.
            if let tauri::RunEvent::Exit = event {
                stop_children(app);
            }
        });
}

#[cfg(test)]
mod tests {
    /// The desktop link against a real web Admin (web/test/link-e2e.mjs starts one on localhost and runs this with
    /// DS_LINK_ORIGIN and DS_LINK_CODE): pairs as "Tower" (a second pairing with the same code is refused), syncs its
    /// info, collects the job the driver approved, reports its result, then unlinks itself and is refused after. Plain
    /// http is allowed here only because the driver's server is on localhost; the app's own client is https only.
    #[test]
    #[ignore]
    fn the_link_against_a_running_web_admin() {
        use super::link;
        let origin = std::env::var("DS_LINK_ORIGIN").expect("DS_LINK_ORIGIN");
        let code = std::env::var("DS_LINK_CODE").expect("DS_LINK_CODE");
        assert!(origin.starts_with("http://localhost:"));
        let c = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(std::time::Duration::from_secs(35))
            .build()
            .unwrap();
        tauri::async_runtime::block_on(async {
            let seed = link::new_seed().unwrap();
            let key = link::pair_key(&code).unwrap();
            let p = link::pair(&c, &origin, &key, "Tower", &seed).await.unwrap();
            assert!(link::valid_device(&p.device));
            assert!(link::pair(&c, &origin, &key, "Again", &link::new_seed().unwrap())
                .await
                .unwrap_err()
                .contains("already used"));
            let mut cfg = link::Cfg {
                origin: origin.clone(),
                device: p.device.clone(),
                name: p.name.clone(),
                seq: 0,
            };
            let info = link::Info {
                app: "1.1.0".into(),
                os: "linux".into(),
                mission: "dream-street".into(),
                missions: vec!["dream-street".into()],
                vault: true,
                ..Default::default()
            };
            let report: serde_json::Value = serde_json::from_str(&std::env::var("DS_LINK_REPORT").unwrap()).unwrap();
            let r: link::SyncReply = link::call(
                &c,
                &mut cfg,
                &seed,
                "/api/link/sync",
                &serde_json::json!({ "info": info, "s508":{"text":report.to_string(),"manual":{}} }),
            )
            .await
            .unwrap();
            assert!(r.linked);
            assert_eq!(r.s508_receipt.as_deref(), report["sha256"].as_str());
            // the driver left one AI review ask on dream-street: it arrives cleaned, and an answer that cites its
            // tickets and a suggested story go back in one sync, each answered in `said`
            let asks = link::reviews_clean(&r.reviews);
            assert_eq!(asks.len(), 1, "the waiting ask arrived");
            assert!(
                !serde_json::to_string(&asks).unwrap().contains("@example.com"),
                "no email address"
            );
            let nos: Vec<String> = asks[0].tickets.iter().map(|t| format!("#{}", t.no)).collect();
            let answer = crate::keyhand::review_scope(
                &asks[0].id,
                &format!("Both tickets are about sign in ({}).", nos.join(", ")),
            )
            .unwrap();
            let mut answer: serde_json::Value = serde_json::from_str(&answer).unwrap();
            answer["agent"] = serde_json::json!("claude-code");
            let story =
                crate::keyhand::story_scope("Retry after a freeze", "tester", "a retry", "I can go on", "", &[])
                    .unwrap();
            let mut story: serde_json::Value = serde_json::from_str(&story).unwrap();
            story["agent"] = serde_json::json!("claude-code");
            let said: link::SyncReply = link::call(
                &c,
                &mut cfg,
                &seed,
                "/api/link/sync",
                &serde_json::json!({ "info": info, "reviews": [answer], "stories": [story] }),
            )
            .await
            .unwrap();
            let titles: Vec<(String, bool)> = said.said.iter().map(|x| (x.title.clone(), x.ok)).collect();
            assert_eq!(
                titles,
                vec![
                    ("AI review answer".to_string(), true),
                    ("Suggested story".to_string(), true)
                ],
                "{:?}",
                said.said.iter().map(|x| x.text.clone()).collect::<Vec<_>>()
            );
            assert!(said.reviews.is_empty(), "the answered ask waits no more");
            // the driver asks for a push_branch job and approves it once it sees this device on
            // A job can arrive with the initial report or review reply. Retain every delivery and check for duplicates.
            let mut r = r;
            r.jobs.extend(said.jobs);
            for _ in 0..3 {
                if !r.jobs.is_empty() {
                    break;
                }
                r = link::call(
                    &c,
                    &mut cfg,
                    &seed,
                    "/api/link/sync",
                    &serde_json::json!({ "info": info, "wait": true }),
                )
                .await
                .unwrap();
            }
            assert_eq!(r.jobs.len(), 1, "the approved job arrived");
            let again: link::SyncReply =
                link::call(&c, &mut cfg, &seed, "/api/link/sync", &serde_json::json!({"info":info}))
                    .await
                    .unwrap();
            assert!(again.jobs.is_empty(), "the same job was delivered again");
            assert_eq!(r.jobs[0].action, "push_branch");
            assert!(link::JOBS.contains(&r.jobs[0].action.as_str()));
            let done = link::Done {
                job: r.jobs[0].id.clone(),
                ok: true,
                text: "Pushed claude/e2e.".into(),
            };
            let _: link::SyncReply = link::call(
                &c,
                &mut cfg,
                &seed,
                "/api/link/sync",
                &serde_json::json!({ "info": info, "results": [done] }),
            )
            .await
            .unwrap();
            let _: serde_json::Value = link::call(&c, &mut cfg, &seed, "/api/link/unlink", &serde_json::json!({}))
                .await
                .unwrap();
            let e = link::call::<link::SyncReply>(&c, &mut cfg, &seed, "/api/link/sync", &serde_json::json!({}))
                .await
                .unwrap_err();
            assert!(e.contains("not linked"), "{e}");
        });
    }

    #[cfg(unix)]
    #[test]
    fn a_planted_link_stops_a_mission_write() {
        let d = std::env::temp_dir().join(format!("hs-nolink-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join("m")).unwrap();
        std::fs::create_dir_all(d.join("outside")).unwrap();
        std::os::unix::fs::symlink(d.join("outside"), d.join("m").join(".harness")).unwrap();
        assert!(super::under_no_link(&d.join("m"), &[".harness", "publish.json"]).is_err());
        assert!(super::under_no_link(&d.join("m"), &["harness", "reactor.json"]).is_ok());
        let _ = std::fs::remove_dir_all(&d);
    }

    /// A file planted as a link (as a crew branch could commit the task file) is refused and its target untouched.
    #[cfg(unix)]
    #[test]
    fn a_planted_file_link_is_never_written_through() {
        let d = std::env::temp_dir().join(format!("hs-nolink-file-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join("m/.dreamsuite")).unwrap();
        std::fs::write(d.join("target.txt"), "mine").unwrap();
        std::os::unix::fs::symlink(d.join("target.txt"), d.join("m/.dreamsuite/crew-task.md")).unwrap();
        assert!(super::write_no_link(&d.join("m"), ".dreamsuite/crew-task.md", b"task").is_err());
        assert_eq!(std::fs::read_to_string(d.join("target.txt")).unwrap(), "mine");
        std::os::unix::fs::symlink(d.join("target.txt"), d.join("m/MISSION.md")).unwrap();
        assert!(super::write_no_link(&d.join("m"), "MISSION.md", b"x").is_err());
        super::write_no_link(&d.join("m"), "docs/new/a.md", b"ok").unwrap();
        assert_eq!(std::fs::read_to_string(d.join("m/docs/new/a.md")).unwrap(), "ok");
        let _ = std::fs::remove_dir_all(&d);
    }
}

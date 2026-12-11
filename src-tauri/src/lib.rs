//! DreamSuite Harness Studio, Phase 0: a signed window that starts the bundled Harness Kit engine and shows where setup stands.
//!
//! The window can call exactly two commands (`app_info`, `engine_status`); neither takes an argument from the window,
//! so nothing the page sends can choose a path, a program or a flag. See docs/THREAT-MODEL.md.

pub mod engine;
pub mod manifest;
mod releases;
mod rules;
pub mod workspace;

use serde::Serialize;
use std::path::PathBuf;
use tauri::Manager;

#[derive(Serialize)]
pub struct AppInfo {
    app_version: String,
    kit_version: Option<String>,
    kit_commit: Option<String>,
    workspace: String,
}

fn kit_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .resource_dir()
        .map(|d| d.join("kit"))
        .map_err(|e| format!("cannot find the app's resources: {e}"))
}

fn workspace_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // Documents on Windows and macOS; a Linux desktop without XDG user folders falls back to the home folder.
    let docs = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir())
        .map_err(|e| format!("cannot find the Documents or home folder: {e}"))?;
    Ok(docs.join("DreamSuite"))
}

#[tauri::command]
fn app_info(app: tauri::AppHandle) -> Result<AppInfo, String> {
    let kit = kit_dir(&app)?;
    let source = manifest::read_source(&kit).ok();
    Ok(AppInfo {
        app_version: app.package_info().version.to_string(),
        kit_version: source.as_ref().map(|s| s.version.clone()),
        kit_commit: source.as_ref().map(|s| s.sotc_commit.clone()),
        workspace: workspace_root(&app)?.display().to_string(),
    })
}

#[tauri::command]
async fn engine_status(app: tauri::AppHandle) -> Result<engine::Status, String> {
    let kit = kit_dir(&app)?;
    let root = workspace_root(&app)?;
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

#[tauri::command]
fn open_game(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(GAME_URL, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![app_info, engine_status, open_game, kit_releases, kit_rules])
        .run(tauri::generate_context!())
        .expect("error while running DreamSuite Harness Studio");
}

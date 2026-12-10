//! DreamStreet Harness Studio, Phase 0: a signed window that starts the bundled Harness Kit engine and shows where setup stands.
//!
//! The window can call exactly two commands (`app_info`, `engine_status`); neither takes an argument from the window,
//! so nothing the page sends can choose a path, a program or a flag. See docs/THREAT-MODEL.md.

pub mod engine;
pub mod manifest;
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

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![app_info, engine_status])
        .run(tauri::generate_context!())
        .expect("error while running DreamStreet Harness Studio");
}

//! The Security screen's encryption level for the Mission on board: the level it asks for (Post-quantum unless picked
//! otherwise), its step-downs, a scan of its code and settings, and a check of a live server, all through the kit's
//! crypto/ part. Nothing here runs the project's code; the server check only opens TLS handshakes to the host typed.
//! Flow: ui/pq.js -> crypto_state / crypto_set / crypto_scan / crypto_server -> engine::crypto(_server) -> the kit.
//! Works with: engine.rs (crypto, crypto_server), kit crypto/, ui/pq.js, docs/POST-QUANTUM.md.

use crate::*;

/// Runs one encryption action for the project on board off the window's thread.
async fn crypto_do(app: tauri::AppHandle, what: &'static str, a: String) -> Result<serde_json::Value, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::crypto(&node, &kit, &ws, what, &a)
    })
    .await
    .map_err(|e| format!("the encryption check stopped: {e}"))?
}

/// The Mission's level, where it came from, its step-downs and whether the check runs with its other checks.
#[tauri::command]
pub(crate) async fn crypto_state(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    crypto_do(app, "state", String::new()).await
}

/// Sets the Mission's level (pq, modern or compatible); its step-downs are kept and the check joins its suites.
#[tauri::command]
pub(crate) async fn crypto_set(app: tauri::AppHandle, level: String) -> Result<serde_json::Value, String> {
    crypto_do(app, "level", level).await
}

/// Scans the Mission's code and settings against its level: findings, waivers and the platform's limits.
#[tauri::command]
pub(crate) async fn crypto_scan(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    crypto_do(app, "scan", String::new()).await
}

/// Checks a live server against a level: TLS versions, cipher, the post-quantum key exchange and who answered.
#[tauri::command]
pub(crate) async fn crypto_server(
    app: tauri::AppHandle,
    host: String,
    level: String,
) -> Result<serde_json::Value, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    let host = host.trim().to_ascii_lowercase();
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::crypto_server(&node, &kit, &ws, &host, &level)
    })
    .await
    .map_err(|e| format!("the server check stopped: {e}"))?
}

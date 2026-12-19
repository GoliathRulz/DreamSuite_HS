//! The Section 508 screen: the gate's switch for the Mission on board, its latest run, the manual list and the badges,
//! all through the kit's own switch (section508/s508-switch.mjs). Nothing here runs the project's code.
//! Flow: the screen asks s508_view; the switch, a tick and a badge each go through engine::s508 and come back as JSON.
//! Works with: engine.rs (s508), kit section508/, ui/s508.js (the screen).

use crate::*;

/// Runs one switch action for the project on board off the window's thread.
async fn s508_do(app: tauri::AppHandle, what: &'static str, a: String, b: String) -> Result<serde_json::Value, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::s508(&node, &kit, &ws, what, &a, &b)
    })
    .await
    .map_err(|e| format!("the Section 508 gate stopped: {e}"))?
}

/// The Section 508 view: on or off, the latest run, its fix loop, the manual list for its build and the badges.
#[tauri::command]
pub(crate) async fn s508_view(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    s508_do(app, "view", String::new(), String::new()).await
}

/// Turns the gate on (config, script, suite, ignore line; never over the project's own) or off (files kept).
#[tauri::command]
pub(crate) async fn s508_switch(app: tauri::AppHandle, on: bool) -> Result<serde_json::Value, String> {
    s508_do(app, if on { "on" } else { "off" }, String::new(), String::new()).await
}

/// Ticks manual item `item` (1 to 7) for the latest run's build, with the name of the person who checked it.
#[tauri::command]
pub(crate) async fn s508_tick(app: tauri::AppHandle, item: u8, by: String) -> Result<serde_json::Value, String> {
    if !(1..=7).contains(&item) {
        return Err("the manual list has items 1 to 7".into());
    }
    let by = by.trim().to_string();
    if by.is_empty() || by.chars().count() > 80 || by.chars().any(|c| c.is_control()) {
        return Err("type the name of who checked it (up to 80 letters)".into());
    }
    s508_do(app, "tick", item.to_string(), by).await
}

/// Makes badge `design` (1 to 10) from the latest run; the kit refuses unless it passed and its build is ticked.
#[tauri::command]
pub(crate) async fn s508_badge(app: tauri::AppHandle, design: u8) -> Result<serde_json::Value, String> {
    if !(1..=10).contains(&design) {
        return Err("pick a design from 1 to 10".into());
    }
    s508_do(app, "badge", design.to_string(), String::new()).await
}

/// The largest Section 508 report sent to the web Admin (the Admin refuses more; web/server/lib/s508.mjs MAX_BYTES).
const S508_MAX: u64 = 160 * 1024;

/// The open Mission's latest Section 508 run for the web Admin: the kit's results.json text as written (so the Admin
/// can check its hash) and the manual ticks for its build, keyed by Mission and report evidence.
pub(crate) fn s508_out(app: &tauri::AppHandle, card: &str) -> Option<(String, String, serde_json::Value)> {
    if card.is_empty() {
        return None;
    }
    let root = chosen_root(app).ok()?;
    let ws = workspace::Workspace::open(&root).ok()?;
    let dir = ws.resolve(&format!("projects/{card}")).ok()?;
    let file = dir.join("s508-report").join("results.json");
    if std::fs::metadata(&file).ok()?.len() > S508_MAX {
        return None;
    }
    let text = std::fs::read_to_string(&file).ok()?;
    let r: serde_json::Value = serde_json::from_str(&text).ok()?;
    use sha2::{Digest, Sha256};
    let digest = r.get("sha256")?.as_str()?.to_string();
    let build = r.get("build").and_then(|b| b.as_str()).unwrap_or("").to_string();
    let manual = std::fs::read_to_string(dir.join("s508-manual.json"))
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|m| m.get(&build).cloned())
        .filter(|m| m.is_object())
        .unwrap_or_else(|| serde_json::json!({}));
    Some((
        format!("{card}:{digest}:{:x}", Sha256::digest(manual.to_string())),
        digest,
        serde_json::json!({ "text": text, "manual": manual }),
    ))
}

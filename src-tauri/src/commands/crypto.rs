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

/// How strong a level is: higher is stronger. An unknown level has none, so it is refused.
pub(crate) fn rank(level: &str) -> Option<u8> {
    match level {
        "compatible" => Some(1),
        "modern" => Some(2),
        "pq" => Some(3),
        _ => None,
    }
}

/// Whether moving from one level to another lowers it, so it needs the 2FA Auth Code. A level that cannot be read
/// counts as the strongest, so any change from it asks for the code.
pub(crate) fn lowers(from: Option<&str>, to: &str) -> Result<bool, String> {
    let to_rank = rank(to).ok_or("Pick Post-quantum, Modern or Compatible.")?;
    Ok(to_rank < from.and_then(rank).unwrap_or(3))
}

/// Sets the Mission's level (pq, modern or compatible); its step-downs are kept and the check joins its suites.
/// Lowering it takes the 2FA Auth Code; every change goes in the security record.
#[tauri::command]
pub(crate) async fn crypto_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    level: String,
    code: Option<String>,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    let now = crypto_do(app.clone(), "state", String::new()).await?;
    let from = now.get("level").and_then(|l| l.as_str()).map(str::to_string);
    let from = if now.get("ok").and_then(|o| o.as_bool()) == Some(false) {
        None
    } else {
        from
    };
    if lowers(from.as_deref(), &level)? {
        let code = code.unwrap_or_default();
        if code.trim().is_empty() {
            return Err("Lowering the encryption level takes your 2FA Auth Code.".into());
        }
        vault_job(v, move |v| v.step_up_as(&code, "crypto_lower")).await?;
    }
    let r = crypto_do(app.clone(), "level", level.clone()).await?;
    let ok = r.get("ok").and_then(|o| o.as_bool()) != Some(false);
    key_log(
        &app,
        "you",
        "encryption_level",
        if ok { "done" } else { "refused" },
        &format!("{} to {}", from.as_deref().unwrap_or("unknown"), level),
    );
    Ok(r)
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lowering_a_level_asks_for_the_code_and_raising_it_does_not() {
        assert_eq!(lowers(Some("pq"), "modern"), Ok(true));
        assert_eq!(lowers(Some("modern"), "compatible"), Ok(true));
        assert_eq!(lowers(Some("compatible"), "pq"), Ok(false));
        assert_eq!(lowers(Some("modern"), "modern"), Ok(false));
        // A level that cannot be read counts as the strongest.
        assert_eq!(lowers(None, "modern"), Ok(true));
        assert_eq!(lowers(Some("gov"), "compatible"), Ok(true));
        assert!(lowers(Some("pq"), "weak").is_err());
    }
}

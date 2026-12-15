//! {{NAME}}'s desktop app (added by DreamSuite): the Mission's pages in a Tauri 2 window, with signed updates that
//! install only when the owner presses Install and the update's signature matches the public key built into the app.
//! Flow: run() starts the window with the three commands below; desktop.js (packed into the page by
//! tools/pack-desktop.mjs) shows the version and an Update bar.
//! Works with: tauri.conf.json (the update address and public key), capabilities/main.json (what the window may call),
//! build.rs, ../desktop/desktop.js.
use serde::Serialize;

/// What the page needs to show its desktop line.
#[derive(Serialize)]
struct Info { version: String }

/// Gives the page the app's version number.
#[tauri::command]
fn desktop_info(app: tauri::AppHandle) -> Info { Info { version: app.package_info().version.to_string() } }

/// Asks the one update address in tauri.conf.json for a newer version; returns it, or nothing when up to date.
#[tauri::command]
async fn update_check(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let up = app.updater().map_err(|e| format!("the updater is not ready: {e}"))?;
    Ok(up.check().await.map_err(|e| format!("could not check for updates: {e}"))?.map(|u| u.version))
}

/// Installs the newer version the owner asked for; the updater refuses it unless its signature matches the public
/// key built into this app. Then the app restarts on the new version.
#[tauri::command]
async fn update_install(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let up = app.updater().map_err(|e| format!("the updater is not ready: {e}"))?;
    let update = up.check().await.map_err(|e| format!("could not check for updates: {e}"))?.ok_or("You already have the newest version.")?;
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| format!("the update was not installed: {e}"))?;
    app.restart();
}

/// Starts the app: one window, the updater (Rust side only) and the three commands.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![desktop_info, update_check, update_install])
        .run(tauri::generate_context!())
        .expect("error while running {{NAME}}");
}

#[cfg(test)]
mod tests {
    /// Every command the window may call is listed in build.rs and allowed in the capability, and nothing more; the
    /// window's policy is tight and updates come from one address on this project's own GitHub releases.
    #[test]
    fn every_command_is_listed_and_allowed_and_no_core_permission_is_given() {
        let cmds = ["desktop_info", "update_check", "update_install"];
        let build = include_str!("../build.rs");
        let cap: serde_json::Value = serde_json::from_str(include_str!("../capabilities/main.json")).unwrap();
        let perms: Vec<&str> = cap["permissions"].as_array().unwrap().iter().map(|p| p.as_str().unwrap()).collect();
        for c in cmds {
            assert!(build.contains(&format!("\"{c}\"")), "{c} missing from build.rs");
            assert!(perms.contains(&format!("allow-{}", c.replace('_', "-")).as_str()), "{c} not allowed");
        }
        assert_eq!(perms.len(), cmds.len(), "the window holds only the app's own commands: {perms:?}");
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let csp = conf["app"]["security"]["csp"].as_str().unwrap();
        assert!(!csp.contains("unsafe") && !csp.contains("https:"), "{csp}");
        let eps = conf["plugins"]["updater"]["endpoints"].as_array().unwrap();
        let ep = eps[0].as_str().unwrap();
        assert!(eps.len() == 1 && ep.starts_with("https://github.com/") && ep.ends_with("/releases/download/updater/latest.json"), "{ep}");
    }
}

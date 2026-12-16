//! Dream Street's desktop app: the game in a Tauri 2 window, with a saved game only Windows Hello opens and signed
//! updates that install only after Windows Hello confirms the owner said yes.
//! Flow: run() starts the window with the five commands below; the game page (src/desktop.js) calls them. Hello work
//! runs off the window's thread, so the window stays responsive while Windows asks for a face, finger or PIN.
//! Works with: src/save.rs (the sealed saved game), tauri.conf.json (the update address and public key),
//! capabilities/main.json (what the window may call), build.rs.
mod save;

use serde::Serialize;
use std::sync::Mutex;
use tauri::Manager;
use zeroize::Zeroizing;

/// The data key for this run, kept in memory once Windows Hello has opened the saved game.
#[derive(Default)]
struct SaveKey(Mutex<Option<Zeroizing<[u8; 32]>>>);

/// What the game page needs to show its desktop buttons.
#[derive(Serialize)]
struct Info { version: String, hello: bool, saved: bool, open: bool }

/// The saved game's file, in the app's own data folder.
fn save_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| format!("no app data folder: {e}"))?.join("progress.json"))
}

/// The app's version, whether Windows Hello is here, whether a saved game exists and whether it is open.
#[tauri::command]
async fn desktop_info(app: tauri::AppHandle, k: tauri::State<'_, SaveKey>) -> Result<Info, String> {
    let saved = save::read(&save_path(&app)?).ok().flatten().map(|f| f.game.is_some()).unwrap_or(false);
    let open = k.0.lock().map(|g| g.is_some()).unwrap_or(false);
    let hello = tauri::async_runtime::spawn_blocking(save::hello_here).await.unwrap_or(false);
    Ok(Info { version: app.package_info().version.to_string(), hello, saved, open })
}

/// Opens the saved game with Windows Hello (making Dream Street's Hello key the first time), keeps its key for this
/// run and returns the level and score saved, if any.
#[tauri::command]
async fn progress_open(app: tauri::AppHandle, k: tauri::State<'_, SaveKey>) -> Result<Option<save::Progress>, String> {
    let path = save_path(&app)?;
    let (key, game) = tauri::async_runtime::spawn_blocking(move || -> Result<_, String> {
        match save::read(&path)? {
            Some(f) => {
                let ch = hex::decode(&f.challenge).map_err(|_| "The saved game is damaged.")?;
                let (sig, made) = save::hello_sign_or_make(&ch)?;
                match save::open_file(&f, &sig) {
                    Ok(x) => Ok(x),
                    // Windows made a new Hello key (the old one was removed): the old save cannot open, start afresh.
                    Err(_) if made => fresh(&path),
                    Err(e) => Err(e),
                }
            }
            None => fresh(&path),
        }
    }).await.map_err(|e| e.to_string())??;
    *k.0.lock().map_err(|_| "busy")? = Some(key);
    Ok(game)
}

/// Starts a new sealed save file under a fresh Hello signature, with no game in it yet.
fn fresh(path: &std::path::Path) -> Result<(Zeroizing<[u8; 32]>, Option<save::Progress>), String> {
    let ch = save::challenge()?;
    let (sig, _) = save::hello_sign_or_make(&ch)?;
    let (f, key) = save::new_file(&ch, &sig)?;
    save::write(path, &f)?;
    Ok((key, None))
}

/// Saves the level and score reached, once Windows Hello has opened the saved game in this run.
#[tauri::command]
fn progress_save(app: tauri::AppHandle, k: tauri::State<'_, SaveKey>, level: u32, score: i64) -> Result<(), String> {
    let p = save::Progress { level, score };
    save::valid(&p)?;
    let g = k.0.lock().map_err(|_| "busy")?;
    let key = g.as_ref().ok_or("Open your saved game with Windows Hello first.")?;
    let path = save_path(&app)?;
    let mut f = save::read(&path)?.ok_or("Open your saved game with Windows Hello first.")?;
    save::put(&mut f, key, &p)?;
    save::write(&path, &f)
}

/// Asks the one update address in tauri.conf.json for a newer version; returns it, or nothing when up to date.
#[tauri::command]
async fn update_check(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let up = app.updater().map_err(|e| format!("the updater is not ready: {e}"))?;
    Ok(up.check().await.map_err(|e| format!("could not check for updates: {e}"))?.map(|u| u.version))
}

/// Installs the newer version after Windows Hello confirms the owner said yes; the updater refuses it unless its
/// signature matches the public key built into this app. Then the app restarts on the new version.
#[tauri::command]
async fn update_install(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let up = app.updater().map_err(|e| format!("the updater is not ready: {e}"))?;
    let update = up.check().await.map_err(|e| format!("could not check for updates: {e}"))?.ok_or("You already have the newest version.")?;
    tauri::async_runtime::spawn_blocking(|| -> Result<(), String> {
        let ch = save::challenge()?;
        save::hello_sign_or_make(&ch).map(|_| ())
    }).await.map_err(|e| e.to_string())??;
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| format!("the update was not installed: {e}"))?;
    app.restart();
}

/// Starts the app: one window, the updater (Rust side only) and the five commands.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(SaveKey::default())
        .invoke_handler(tauri::generate_handler![desktop_info, progress_open, progress_save, update_check, update_install])
        .run(tauri::generate_context!())
        .expect("error while running Dream Street");
}

#[cfg(test)]
mod tests {
    /// Every command the window may call is listed in build.rs and allowed in the capability, and nothing more: a
    /// command missing from either fails on the owner's computer as "not allowed", and an extra one widens the window.
    #[test]
    fn every_command_is_listed_and_allowed_and_no_core_permission_is_given() {
        let cmds = ["desktop_info", "progress_open", "progress_save", "update_check", "update_install"];
        let build = include_str!("../build.rs");
        let cap: serde_json::Value = serde_json::from_str(include_str!("../capabilities/main.json")).unwrap();
        let perms: Vec<&str> = cap["permissions"].as_array().unwrap().iter().map(|p| p.as_str().unwrap()).collect();
        for c in cmds {
            assert!(build.contains(&format!("\"{c}\"")), "{c} missing from build.rs");
            assert!(perms.contains(&format!("allow-{}", c.replace('_', "-")).as_str()), "{c} not allowed");
        }
        assert_eq!(perms.len(), cmds.len(), "the window holds only the game's own commands: {perms:?}");
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let csp = conf["app"]["security"]["csp"].as_str().unwrap();
        assert!(!csp.contains("unsafe") && !csp.contains("https:"), "{csp}");
        // One update address, on this project's own GitHub releases (the desktop workflow writes the repository's name
        // in).
        let eps = conf["plugins"]["updater"]["endpoints"].as_array().unwrap();
        let ep = eps[0].as_str().unwrap();
        assert!(eps.len() == 1 && ep.starts_with("https://github.com/") && ep.ends_with("/releases/download/updater/latest.json"), "{ep}");
    }
}

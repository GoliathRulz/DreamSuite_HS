//! Looking after a Mission: the Data page, backups (make, test, restore, second-drive copy, recovery sheet), the live
//! site watch, the web Admin check, the desktop app part, the 2FA action record export and the move to a new PC.
//! Flow: the window calls a command for the Mission on board; backups go through backup.rs sealed with the vault's
//! backup key, the watch through watch.rs, the move through movepc.rs; restores and safety changes take a fresh code.
//! Works with: lib.rs (shared helpers), backup.rs, watch.rs, desktop_part.rs, record.rs, movepc.rs, ui/data.js and
//! ui/app-machine.js (the pages).

use crate::*;

/// One file or folder of the app's own data, by name and size only; contents are never read here.
#[derive(Serialize)]
pub(crate) struct AppDataItem {
    name: String,
    kind: String,
    bytes: u64,
}

#[derive(Serialize)]
pub(crate) struct DataView {
    mission: Option<String>,
    book: serde_json::Value,
    backups: Vec<backup::Entry>,
    keep: usize,
    skip: Vec<String>,
    app: Vec<AppDataItem>,
    app_dir: String,
}

/// Size of a folder's plain files, links left out, at most 100,000 entries looked at.
pub(crate) fn dir_bytes(p: &std::path::Path) -> u64 {
    let (mut total, mut seen, mut stack) = (0u64, 0usize, vec![p.to_path_buf()]);
    while let Some(d) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            seen += 1;
            if seen > 100_000 {
                return total;
            }
            let Ok(t) = e.file_type() else { continue };
            if t.is_dir() {
                stack.push(e.path());
            } else if t.is_file() {
                total += e.metadata().map(|m| m.len()).unwrap_or(0);
            }
        }
    }
    total
}

/// The Data page (Missions plan step 5): the picked mission's run book (counts and one filtered page of runs), its
/// backups, and the app's own data folder by name and size. Read only; the query is checked before it is used.
#[tauri::command]
pub(crate) async fn data_view(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    query: engine::DataQuery,
) -> Result<DataView, String> {
    unlocked(&lk)?;
    query.check()?;
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("cannot find the app's data folder: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        let book = engine::data_view(&node, &kit, &ws, &query)?;
        let mission = workspace::mission();
        let backups = match &mission {
            Some(id) => backup::list(&ws, id)?,
            None => vec![],
        };
        let mut items = Vec::new();
        if let Ok(rd) = std::fs::read_dir(&data_dir) {
            for e in rd.flatten() {
                let Ok(t) = e.file_type() else { continue };
                if t.is_symlink() {
                    continue;
                }
                let name = e.file_name().to_string_lossy().into_owned();
                if t.is_dir() {
                    items.push(AppDataItem {
                        bytes: dir_bytes(&e.path()),
                        name,
                        kind: "folder".into(),
                    });
                } else {
                    items.push(AppDataItem {
                        bytes: e.metadata().map(|m| m.len()).unwrap_or(0),
                        name,
                        kind: "file".into(),
                    });
                }
            }
        }
        items.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(DataView {
            mission,
            book,
            backups,
            keep: backup::KEEP,
            skip: backup::SKIP.iter().map(|s| s.to_string()).collect(),
            app: items,
            app_dir: data_dir.display().to_string(),
        })
    })
    .await
    .map_err(|e| format!("the data read stopped: {e}"))?
}

/// The mission on board, or a plain refusal when none is picked.
pub(crate) fn on_board() -> Result<String, String> {
    workspace::mission().ok_or_else(|| "Board a mission first (Missions).".to_string())
}

/// Makes a backup of the mission on board now.
#[tauri::command]
/// The backup is sealed with the vault's backup key, so the vault must be open.
pub(crate) async fn backup_make(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
) -> Result<backup::Entry, String> {
    unlocked(&lk)?;
    let id = on_board()?;
    let key = vault_job(v, |v| v.backup_key()).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let e = backup::make(&workspace::Workspace::open(&chosen_root(&app)?)?, &id, &key)?;
        after_backup(&app, &id, &key);
        Ok(e)
    })
    .await
    .map_err(|e| format!("the backup stopped: {e}"))?
}

/// Test-restores one of the mission's backups into a scratch folder, checks every file and removes the folder.
#[tauri::command]
/// A sealed backup is opened with the vault's backup key when the vault is open; a shut vault reads plain ones only.
pub(crate) async fn backup_test(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    name: String,
) -> Result<backup::Entry, String> {
    unlocked(&lk)?;
    let id = on_board()?;
    let key = vault_job(v, |v| Ok(v.backup_key().ok())).await?;
    tauri::async_runtime::spawn_blocking(move || {
        backup::test(
            &workspace::Workspace::open(&chosen_root(&app)?)?,
            &id,
            &name,
            key.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("the test restore stopped: {e}"))?
}

/// Restores a backup into quarantine/restored/, never over the mission, after a fresh 2FA Auth Code.
#[tauri::command]
pub(crate) async fn backup_restore(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    name: String,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    let id = on_board()?;
    let key = vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "backup_restore")?;
            v.backup_key().map(Some)
        } else {
            Ok(None)
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        backup::restore(
            &workspace::Workspace::open(&chosen_root(&app)?)?,
            &id,
            &name,
            key.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("the restore stopped: {e}"))?
}

/// After a backup with the key in hand: copies the Mission's sealed backups to the second-drive folder when one is
/// picked, and starts the weekly test restore in the background when it is due. Neither stops the step that asked.
pub(crate) fn after_backup(app: &tauri::AppHandle, id: &str, key: &[u8; 32]) {
    let Ok(f) = settings_file(app) else { return };
    let mut st = place::read(&f);
    let Ok(root) = chosen_root(app) else { return };
    if let Some(dest) = st.backup_mirror.clone() {
        let r = workspace::Workspace::open(&root).and_then(|ws| backup::mirror(&ws, id, &dest));
        st.backup_mirror_at = now_secs();
        st.backup_mirror_note = match r {
            Ok(n) => format!("copied {n} new file(s) for {id}"),
            Err(e) => format!("the copy for {id} failed: {e}"),
        };
        let _ = place::write(&f, &st);
    }
    if let Ok(ws) = workspace::Workspace::open(&root) {
        if let Some(name) = backup::weekly_due_for(&ws, id, now_secs()) {
            let (id, k) = (id.to_string(), zeroize::Zeroizing::new(*key));
            std::thread::spawn(move || {
                let _ = backup::test(&ws, &id, &name, Some(&k));
            });
        }
    }
}

/// Seconds since 1970, for the settings' dates.
pub(crate) fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Keep just the selected Mission's last background status, without any paths or errors from Git.
static RELEASE_STATUS: std::sync::Mutex<Option<(String, &'static str)>> = std::sync::Mutex::new(None);

/// Wait until the owner opens both locks and there is room for one export.
fn check_release_backup(app: &tauri::AppHandle, id: &str) -> Result<&'static str, String> {
    if unlocked(&app.state::<LockState>()).is_err()
        || !app.state::<VaultState>().lock().map_err(|_| "busy")?.status().open
    {
        return Ok("Waiting for an unlocked app and open vault.");
    }
    let (enabled, held, usage) = memguard::pressure();
    if enabled && (held || usage.is_none_or(|x| x * 100.0 >= f64::from(memguard::limits()[1]))) {
        return Ok("Waiting for memory. The next check is automatic.");
    }
    let root = chosen_root(app)?;
    let ws = workspace::Workspace::open(&root)?;
    let targets = backup::release::targets(&ws, id)?;
    if targets.is_empty() {
        return Ok("Waiting for a local GitLite release or version tag.");
    }
    let records = backup::list(&ws, id)?;
    if targets
        .iter()
        .all(|(_, sha)| records.iter().any(|e| e.name == format!("release-{sha}.tar.gz.sealed")))
    {
        return Ok("Release snapshots up to date.");
    }
    disk_floor(app)?;
    unlocked(&app.state::<LockState>())?;
    if on_board()? != id || chosen_root(app)? != root {
        return Err("Mission changed".into());
    }
    let key = app
        .state::<VaultState>()
        .lock()
        .map_err(|_| "busy")?
        .scheduled_backup_key()?;
    let count = backup::release::capture(&ws, id, &key)?;
    if count > 0 && chosen_root(app)? == root {
        after_backup(app, id, &key);
        health_note(
            app,
            "backup",
            "Encrypted release backup completed. See Data for restore checks.",
        );
    }
    Ok("Release snapshots up to date.")
}

/// Keep backup work off the UI and the memory monitor, including when Git or a drive is slow.
pub(crate) fn release_backup_watch(app: tauri::AppHandle) {
    std::thread::sleep(std::time::Duration::from_secs(30));
    loop {
        if let Some(id) = workspace::mission() {
            let note = check_release_backup(&app, &id)
                .unwrap_or("Release backup incomplete. Check disk space and Git. Retrying automatically.");
            if let Ok(mut status) = RELEASE_STATUS.lock() {
                *status = Some((id, note));
            }
        }
        std::thread::sleep(std::time::Duration::from_secs(300));
    }
}

/// What the backup safety card shows: the second-drive folder and its last copy, the weekly test and the sheet.
#[derive(serde::Serialize)]
pub(crate) struct BackupSafety {
    mirror: Option<String>,
    mirror_note: String,
    mirror_at: u64,
    weekly_due: Option<String>,
    sheet_at: u64,
    releases: String,
}

/// Reads the backup safety state for the Mission on board. Read only, no argument from the page.
#[tauri::command]
pub(crate) fn backup_safety(app: tauri::AppHandle) -> Result<BackupSafety, String> {
    let st = place::read(&settings_file(&app)?);
    let due = workspace::mission().and_then(|id| {
        chosen_root(&app)
            .ok()
            .and_then(|r| workspace::Workspace::open(&r).ok())
            .and_then(|ws| backup::weekly_due_for(&ws, &id, now_secs()))
    });
    Ok(BackupSafety {
        mirror: st.backup_mirror.map(|p| p.display().to_string()),
        mirror_note: st.backup_mirror_note,
        mirror_at: st.backup_mirror_at,
        weekly_due: due,
        sheet_at: st.backup_sheet_at,
        releases: RELEASE_STATUS
            .lock()
            .ok()
            .and_then(|s| {
                s.as_ref()
                    .filter(|(id, _)| workspace::mission().as_ref() == Some(id))
                    .map(|(_, msg)| msg.to_string())
            })
            .unwrap_or_else(|| "First check pending.".into()),
    })
}

/// Shows the backup key once, as the recovery sheet prints it, so backups can be opened if the vault is ever lost.
/// The app unlocked, the vault open and a fresh 2FA Auth Code; the showing goes in the audit log.
#[tauri::command]
pub(crate) async fn backup_sheet(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    let key = vault_job(v, move |v| {
        v.step_up_as(&code, "backup_sheet")?;
        v.backup_key()
    })
    .await?;
    key_log(
        &app,
        "owner",
        "backup_sheet",
        "shown",
        "the backup key was shown for the recovery sheet",
    );
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    st.backup_sheet_at = now_secs();
    place::write(&f, &st)?;
    Ok(backup::key_text(&key))
}

/// Restores a backup with the key typed from the recovery sheet, for when the vault is lost. Like every restore it
/// goes into quarantine/restored/ and never over the Mission; a wrong key opens nothing.
#[tauri::command]
pub(crate) async fn backup_restore_typed(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    name: String,
    key: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    let id = on_board()?;
    let k = zeroize::Zeroizing::new(backup::key_parse(&key)?);
    key_log(&app, "owner", "backup_restore_typed", "asked", &name);
    tauri::async_runtime::spawn_blocking(move || {
        backup::restore(&workspace::Workspace::open(&chosen_root(&app)?)?, &id, &name, Some(&k))
    })
    .await
    .map_err(|e| format!("the restore stopped: {e}"))?
}

/// Picks the second-drive folder for the backup copy in the OS folder window. It must be on another drive than the
/// workspace and outside it. The vault open and a fresh 2FA Auth Code first; the first copy runs at once.
#[tauri::command]
pub(crate) async fn backup_mirror_pick(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<Option<String>, String> {
    unlocked(&lk)?;
    let key = vault_job(v, move |v| {
        v.step_up_as(&code, "backup_mirror_pick")?;
        v.backup_key()
    })
    .await?;
    let root = chosen_root(&app)?;
    use tauri_plugin_dialog::DialogExt;
    let app2 = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app2.dialog()
            .file()
            .set_title("Pick a folder on another drive for the backup copy")
            .blocking_pick_folder()
    })
    .await
    .map_err(|e| format!("the folder dialog stopped: {e}"))?;
    let Some(picked) = picked else { return Ok(None) };
    let picked = dunce::canonicalize(
        picked
            .into_path()
            .map_err(|e| format!("that folder cannot be used: {e}"))?,
    )
    .map_err(|e| format!("that folder cannot be read: {e}"))?;
    let root_c = dunce::canonicalize(&root).unwrap_or(root.clone());
    if picked.starts_with(&root_c) || root_c.starts_with(&picked) {
        return Err(
            "Pick a folder outside the DreamSuite workspace: the copy is there for when the workspace's drive is lost."
                .into(),
        );
    }
    if backup::same_drive(&picked, &root_c) {
        return Err("That folder is on the same drive as the workspace. Pick one on another drive (a second disk or a USB drive), so one failed drive cannot take both.".into());
    }
    let dest = picked.join("DreamSuite-backups");
    std::fs::create_dir_all(&dest).map_err(|e| format!("cannot make {}: {e}", dest.display()))?;
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    st.backup_mirror = Some(dest.clone());
    st.backup_mirror_note = "picked; the first copy runs now".into();
    place::write(&f, &st)?;
    key_log(&app, "owner", "backup_mirror_pick", "set", &dest.display().to_string());
    if let Some(id) = workspace::mission() {
        let app3 = app.clone();
        tauri::async_runtime::spawn_blocking(move || after_backup(&app3, &id, &key))
            .await
            .map_err(|e| e.to_string())?;
    }
    Ok(Some(dest.display().to_string()))
}

/// Stops the second-drive copy. What was copied stays there. A fresh 2FA Auth Code, as turning a safety off is
/// loosening.
#[tauri::command]
pub(crate) async fn backup_mirror_off(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    vault_job(v, move |v| v.step_up_as(&code, "backup_mirror_off")).await?;
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    st.backup_mirror = None;
    st.backup_mirror_note = "turned off; the copies already made stay in that folder".into();
    place::write(&f, &st)?;
    key_log(&app, "owner", "backup_mirror_off", "off", "");
    Ok(())
}

/// The post-deploy watch running now (watch.rs), if any: one at a time for the whole app.
#[derive(Default)]
pub(crate) struct WatchState(std::sync::Mutex<Option<watch::Watch>>, std::sync::atomic::AtomicBool);

/// Starts a 15-minute watch of the Mission's live site unless one is already running. `why` says what started it.
pub(crate) fn watch_begin(app: &tauri::AppHandle, why: &str) -> Result<watch::Watch, String> {
    let id = on_board()?;
    let dir = mission_dir(app, &id)?;
    let card = missions::card_at(&dir).ok_or("the Mission's card cannot be read")?;
    let url = card
        .live_url
        .ok_or("Save the live site's address first (Data, Live site watch).")?;
    let now = now_secs();
    let w = watch::Watch {
        mission: id,
        url,
        why: why.to_string(),
        started: now,
        until: now + watch::SPAN,
        probes: vec![],
        verdict: "watching".into(),
    };
    {
        let st = app.state::<WatchState>();
        let mut g = st.0.lock().map_err(|_| "the watch is busy".to_string())?;
        if g.as_ref().is_some_and(|x| x.verdict == "watching") {
            return Err("A watch is already running.".into());
        }
        *g = Some(w.clone());
        st.1.store(false, std::sync::atomic::Ordering::SeqCst);
    }
    let app2 = app.clone();
    tauri::async_runtime::spawn(async move { watch_loop(app2, dir).await });
    Ok(w)
}

/// Checks the site every 30 seconds until the verdict is in or the owner stops it, then records it; a failing
/// site sends a Windows notification and asks the robot to offer the roll back.
pub(crate) async fn watch_loop(app: tauri::AppHandle, dir: std::path::PathBuf) {
    use tauri::Emitter;
    let Ok(client) = updates::client() else { return };
    loop {
        let st = app.state::<WatchState>();
        if st.1.load(std::sync::atomic::Ordering::SeqCst) {
            let done = st.0.lock().ok().and_then(|mut g| {
                g.as_mut().map(|w| {
                    w.verdict = "stopped".into();
                    w.clone()
                })
            });
            if let Some(w) = done {
                let _ = watch::record(&dir, &w);
            }
            let _ = app.emit("watch-changed", "stopped");
            return;
        }
        let url = match st.0.lock().ok().and_then(|g| g.as_ref().map(|w| w.url.clone())) {
            Some(u) => u,
            None => return,
        };
        let p = watch::probe(&client, &url, now_secs()).await;
        let finished = {
            let Ok(mut g) = st.0.lock() else { return };
            let Some(w) = g.as_mut() else { return };
            w.probes.push(p);
            w.verdict = watch::judge(&w.probes, now_secs(), w.until).to_string();
            if w.verdict != "watching" {
                Some(w.clone())
            } else {
                None
            }
        };
        let _ = app.emit("watch-changed", "probe");
        if let Some(w) = finished {
            let _ = watch::record(&dir, &w);
            health_note(
                &app,
                "watch",
                &format!("live site watch of {}: {}", w.mission, w.verdict),
            );
            if w.verdict == "failing" && !app_in_front(&app) {
                use tauri_plugin_notification::NotificationExt;
                let _ = app
                    .notification()
                    .builder()
                    .title("DreamSuite: live site failing")
                    .body(format!(
                        "{} is failing after a deploy. Open Data to roll it back.",
                        comms::text(&w.mission, 60)
                    ))
                    .show();
            }
            return;
        }
        tokio_sleep(watch::EVERY).await;
    }
}

/// What the Data screen shows: the Mission's live site address, the watch running now and the last ten.
#[derive(serde::Serialize)]
pub(crate) struct WatchView {
    url: Option<String>,
    now: Option<watch::Watch>,
    recent: Vec<watch::Watch>,
    shape: Option<String>,
    desktop: bool,
}

/// Reads the live site watch for the Mission on board. Read only, no argument from the page.
#[tauri::command]
pub(crate) fn watch_view(app: tauri::AppHandle) -> Result<WatchView, String> {
    let id = on_board()?;
    let dir = mission_dir(&app, &id)?;
    let card = missions::card_at(&dir);
    let (url, shape) = (
        card.as_ref().and_then(|c| c.live_url.clone()),
        card.and_then(|c| c.shape),
    );
    let now = app
        .state::<WatchState>()
        .0
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .filter(|w| w.mission == id);
    let desktop = std::fs::symlink_metadata(dir.join("src-tauri")).is_ok();
    Ok(WatchView {
        url,
        now,
        recent: watch::recent(&dir),
        shape,
        desktop,
    })
}

/// Saves the live site's address for the Mission on board (https, a public name); empty clears it.
#[tauri::command]
pub(crate) fn mission_site_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    url: String,
) -> Result<Option<String>, String> {
    unlocked(&lk)?;
    let id = on_board()?;
    let c = missions::set_live_url(&workspace::Workspace::open(&chosen_root(&app)?)?, &id, &url)?;
    Ok(c.live_url)
}

/// The web Admin check (Help, Put DreamSuite on the web): for the address the owner typed, one light each for the name
/// being found, HTTPS working and DreamSuite's health check. Read only: a plain GET of /healthz, no cookie, no key, the
/// address pinned to the public addresses just found, 4 KB read at most. Returns the tidy address (the value for
/// DREAMSUITE_ORIGIN) and the lights.
#[tauri::command]
pub(crate) async fn web_site_check(
    lk: tauri::State<'_, LockState>,
    address: String,
) -> Result<(String, Vec<watch::Light>), String> {
    unlocked(&lk)?;
    let origin = watch::web_origin(&address)?;
    let host = origin.trim_start_matches("https://").to_string();
    let h = host.clone();
    let found = tauri::async_runtime::spawn_blocking(move || {
        use std::net::ToSocketAddrs;
        (h.as_str(), 443)
            .to_socket_addrs()
            .map(|a| a.map(|x| x.ip()).collect::<Vec<_>>())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?;
    let dns = watch::dns_light(&host, &found);
    let mut lights = vec![dns.clone()];
    if !dns.ok {
        for w in [
            "HTTPS works, with a valid certificate",
            "DreamSuite answers its health check",
        ] {
            lights.push(watch::Light {
                what: w.into(),
                ok: false,
                say: "Waits for the name.".into(),
            });
        }
        return Ok((origin, lights));
    }
    let addrs: Vec<std::net::SocketAddr> = found
        .unwrap_or_default()
        .into_iter()
        .map(|ip| std::net::SocketAddr::new(ip, 443))
        .collect();
    let client = reqwest::Client::builder()
        .user_agent("DreamSuite-Harness-Studio")
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(15))
        .resolve_to_addrs(&host, &addrs)
        .build()
        .map_err(|e| format!("cannot start the check: {e}"))?;
    lights.extend(watch::web_check(&client, &origin).await);
    Ok((origin, lights))
}

/// Opens the owner's web Admin in the browser: the address is checked again here (https, a bare public name).
#[tauri::command]
pub(crate) fn web_site_open(app: tauri::AppHandle, address: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let origin = watch::web_origin(&address)?;
    app.opener()
        .open_url(origin, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// Opens the Mission's saved live site in the browser. No argument: the address is the card's, checked again here.
#[tauri::command]
pub(crate) fn watch_site_open(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let id = on_board()?;
    let url = missions::card_at(&mission_dir(&app, &id)?)
        .and_then(|c| c.live_url)
        .ok_or("Save the live site's address first.")?;
    watch::url_ok(&url)?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// Adds the desktop app part (desktop_part.rs) to the Mission on board, after a fresh 2FA Auth Code: its pages in
/// their own Windows app with signed updates. Refuses when the Mission already has a src-tauri folder (nothing of the
/// owner's is replaced) and for an API Mission (no pages to show). Every file goes through write_no_link.
#[tauri::command]
pub(crate) async fn mission_desktop_add(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<Vec<String>, String> {
    unlocked(&lk)?;
    let id = on_board()?;
    let dir = mission_dir(&app, &id)?;
    let card = missions::card_at(&dir).ok_or("the Mission's card cannot be read")?;
    if card.shape.as_deref() == Some("api") {
        return Err("An API Mission has no pages to put in a window, so it gets no desktop app.".into());
    }
    if std::fs::symlink_metadata(dir.join("src-tauri")).is_ok() {
        return Err("This Mission already has a src-tauri folder, so the desktop app part was not added (nothing of yours is replaced).".into());
    }
    if !dir.join("index.html").is_file() && !dir.join("desktop.json").is_file() {
        return Err("The desktop app opens the Mission's index.html, and this Mission has none yet. Build its first page, or write a desktop.json that names where the pages are (docs: Help, Your own desktop app).".into());
    }
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "mission_desktop_add")
        } else {
            Ok(())
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        let name = desktop_part::safe_name(&card.name, &id);
        let pubkey = under_no_link(&dir, &[".harness", "signing-key.pub"])
            .ok()
            .and_then(|f| std::fs::read_to_string(f).ok())
            .and_then(|t| desktop_part::safe_pubkey(&t));
        let mut wrote = vec![];
        for (rel, bytes, text) in desktop_part::FILES {
            if std::fs::symlink_metadata(dir.join(rel)).is_ok() {
                continue;
            }
            write_no_link(
                &dir,
                rel,
                &desktop_part::fill(bytes, *text, &name, &id, pubkey.as_deref()),
            )?;
            wrote.push(rel.to_string());
        }
        let pj = under_no_link(&dir, &["package.json"])?;
        let old = std::fs::read_to_string(&pj).ok();
        write_no_link(
            &dir,
            "package.json",
            desktop_part::package_json(old.as_deref(), &id)?.as_bytes(),
        )?;
        wrote.push("package.json".into());
        let gi = under_no_link(&dir, &[".gitignore"])?;
        write_no_link(
            &dir,
            ".gitignore",
            desktop_part::gitignore(&std::fs::read_to_string(&gi).unwrap_or_default()).as_bytes(),
        )?;
        wrote.push(".gitignore".into());
        key_log(
            &app,
            "the owner",
            "desktop_add",
            "done",
            &format!(
                "{} files for {id}{}",
                wrote.len(),
                if pubkey.is_some() {
                    ", with the app-made public key"
                } else {
                    ""
                }
            ),
        );
        Ok(wrote)
    })
    .await
    .map_err(|e| format!("adding the desktop app stopped: {e}"))?
}

/// Starts watching the live site now, for deploys the app did not start (a host that deploys on every merge).
#[tauri::command]
pub(crate) fn watch_start(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<watch::Watch, String> {
    unlocked(&lk)?;
    watch_begin(&app, "started by hand")
}

/// Stops the running watch; it is recorded as stopped.
#[tauri::command]
pub(crate) fn watch_stop(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<(), String> {
    unlocked(&lk)?;
    app.state::<WatchState>()
        .1
        .store(true, std::sync::atomic::Ordering::SeqCst);
    Ok(())
}

/// Exports the 2FA action record (record.rs) as a CSV file the owner saves where they choose, after a fresh 2FA Auth
/// Code. Returns where it went and its SHA-256, or None when the save window was closed.
#[tauri::command]
pub(crate) async fn code_record_export(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<Option<(String, String, usize)>, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| v.step_up_as(&code, "code_record_export")).await?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("cannot find the app's data folder: {e}"))?;
    let codes = std::fs::read_to_string(dir.join(vault::CODE_RECORD)).unwrap_or_default();
    let audit = std::fs::read_to_string(audit_file(&app)?).unwrap_or_default();
    let (text, _bad) = record::csv(&codes, &audit);
    let rows = text.matches("\r\n").count().saturating_sub(1);
    use tauri_plugin_dialog::DialogExt;
    let name = format!(
        "dreamsuite-2fa-record-{}.csv",
        &comms::iso(now_secs() as i64 * 1000)[..10]
    );
    let app2 = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app2.dialog()
            .file()
            .set_title("Save the 2FA action record")
            .set_file_name(&name)
            .add_filter("CSV", &["csv"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("the save window stopped: {e}"))?;
    let Some(p) = picked else { return Ok(None) };
    let p = p.into_path().map_err(|e| format!("that place cannot be used: {e}"))?;
    if std::fs::symlink_metadata(&p)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err("That file is a link; pick another name.".into());
    }
    std::fs::write(&p, text.as_bytes()).map_err(|e| format!("cannot save {}: {e}", p.display()))?;
    key_log(&app, "owner", "code_record_export", "saved", &format!("{rows} rows"));
    Ok(Some((
        p.display().to_string(),
        manifest::sha256_hex(text.as_bytes()),
        rows,
    )))
}

/// Makes the move file for a new PC (movepc.rs): a fresh backup of every Mission, then the vault, portable settings,
/// audit log and 2FA record, all sealed under the move passphrase, saved where the owner picks. The app unlocked, the
/// vault open and a fresh 2FA Auth Code. Returns where it went, its size and how many Missions it carries.
#[tauri::command]
pub(crate) async fn move_export(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    pass: String,
    again: String,
    code: String,
) -> Result<Option<(String, u64, usize)>, String> {
    unlocked(&lk)?;
    let (pass, again) = (zeroize::Zeroizing::new(pass), zeroize::Zeroizing::new(again));
    movepc::pass_ok(&pass, &again)?;
    let key = vault_job(v, move |v| {
        v.step_up_as(&code, "move_export")?;
        v.backup_key()
    })
    .await?;
    use tauri_plugin_dialog::DialogExt;
    let name = format!("dreamsuite-move-{}.dsmove", &comms::iso(now_secs() as i64 * 1000)[..10]);
    let app2 = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app2.dialog()
            .file()
            .set_title("Save the move file (a USB drive works well)")
            .set_file_name(&name)
            .add_filter("DreamSuite move", &["dsmove"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("the save window stopped: {e}"))?;
    let Some(p) = picked else { return Ok(None) };
    let out = p.into_path().map_err(|e| format!("that place cannot be used: {e}"))?;
    if std::fs::symlink_metadata(&out)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err("That file is a link; pick another name.".into());
    }
    let app3 = app.clone();
    let r = tauri::async_runtime::spawn_blocking(move || -> Result<(String, u64, usize), String> {
        let data = app3.path().app_data_dir().map_err(|e| e.to_string())?;
        let ws = workspace::Workspace::open(&chosen_root(&app3)?)?;
        let stage = data.join("move-out");
        let _ = std::fs::remove_dir_all(&stage);
        let mut missions = Vec::new();
        for c in missions::cards(&ws)? {
            let e = backup::make(&ws, &c.id, &key)
                .map_err(|e| format!("the backup of {} failed, so no move file was made: {e}", c.name))?;
            let d = stage.join(&c.id);
            std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
            let bk = backup::folder_of(&ws, &c.id)?;
            for f in [e.name.clone(), format!("{}.sums", e.name)] {
                std::fs::copy(bk.join(&f), d.join(&f)).map_err(|err| err.to_string())?;
            }
            std::fs::write(
                d.join(backup::RECORD_NAME),
                serde_json::to_string(&vec![e]).map_err(|err| err.to_string())?,
            )
            .map_err(|err| err.to_string())?;
            missions.push((c.id.clone(), d));
        }
        let mut files = Vec::new();
        for n in movepc::APP_FILES {
            let b = if n == "settings.json" {
                serde_json::to_vec_pretty(&movepc::portable(place::read(&settings_file(&app3)?)))
                    .map_err(|e| e.to_string())?
            } else {
                match std::fs::read(data.join(n)) {
                    Ok(b) => b,
                    Err(_) => continue,
                }
            };
            files.push((n.to_string(), b));
        }
        let res = movepc::pack(&out, &pass, &files, &missions);
        let _ = std::fs::remove_dir_all(&stage);
        Ok((out.display().to_string(), res?, missions.len()))
    })
    .await
    .map_err(|e| format!("the move file stopped: {e}"))??;
    key_log(&app, "owner", "move_export", "saved", &format!("{} Missions", r.2));
    Ok(Some(r))
}

/// Opens a move file on a fresh install (refused when this PC already has a vault, so nothing is ever replaced):
/// puts the vault, the 2FA record and the audit log in place, takes the portable settings, and stages each Mission
/// for move_missions_in. Returns the staged Mission ids. The move passphrase is the gate: there is no vault yet.
#[tauri::command]
pub(crate) async fn move_import(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    pass: String,
) -> Result<Option<Vec<String>>, String> {
    unlocked(&lk)?;
    let pass = zeroize::Zeroizing::new(pass);
    if vault_job(v, |v| Ok(v.status().exists)).await? {
        return Err("This PC already has a key vault, so a move is not opened here (it would replace it). Move into a fresh install.".into());
    }
    use tauri_plugin_dialog::DialogExt;
    let app2 = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app2.dialog()
            .file()
            .set_title("Pick the DreamSuite move file")
            .add_filter("DreamSuite move", &["dsmove"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| format!("the file window stopped: {e}"))?;
    let Some(p) = picked else { return Ok(None) };
    let file = p.into_path().map_err(|e| format!("that file cannot be used: {e}"))?;
    let app3 = app.clone();
    let ids = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<String>, String> {
        let data = app3.path().app_data_dir().map_err(|e| e.to_string())?;
        let u = movepc::unpack(&file, &pass, &data.join("moved-in"))?;
        for (n, b) in &u.app {
            let to = data.join(n);
            match n.as_str() {
                "vault.json" => {
                    let mut w = std::fs::OpenOptions::new()
                        .write(true)
                        .create_new(true)
                        .open(&to)
                        .map_err(|e| format!("cannot place the vault: {e}"))?;
                    use std::io::Write;
                    w.write_all(b).map_err(|e| e.to_string())?;
                }
                "settings.json" => {
                    let moved: place::Settings =
                        serde_json::from_slice(b).map_err(|_| "the moved settings are damaged")?;
                    let moved = movepc::portable(moved);
                    let f = settings_file(&app3)?;
                    let mut cur = place::read(&f);
                    if cur.workspace.is_none() {
                        cur.workspace = moved.workspace.filter(|w| w.is_dir());
                    }
                    cur.optional = moved.optional;
                    cur.optional_asked = true;
                    cur.weather_place = moved.weather_place;
                    cur.key_mail = moved.key_mail;
                    cur.notify = moved.notify;
                    cur.auto_patch = moved.auto_patch;
                    cur.vr_asked = moved.vr_asked;
                    place::write(&f, &cur)?;
                }
                _ => {
                    let to = if to.exists() {
                        data.join(format!("moved-{n}"))
                    } else {
                        to
                    };
                    std::fs::write(&to, b).map_err(|e| e.to_string())?;
                }
            }
        }
        Ok(u.missions)
    })
    .await
    .map_err(|e| format!("the move stopped: {e}"))??;
    key_log(
        &app,
        "owner",
        "move_import",
        "opened",
        &format!("{} Missions staged", ids.len()),
    );
    Ok(Some(ids))
}

/// The Missions waiting to come in from a move, by id (read only).
#[tauri::command]
pub(crate) fn move_staged(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?.join("moved-in");
    Ok(std::fs::read_dir(d)
        .map(|r| {
            r.flatten()
                .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
                .map(|e| e.file_name().to_string_lossy().to_string())
                .filter(|id| missions::valid_id(id))
                .collect()
        })
        .unwrap_or_default())
}

/// Brings each moved Mission into projects/<id> with the vault's backup key (the vault must be open), checked file by
/// file; a Mission folder that already exists is left alone and named in the answer.
#[tauri::command]
pub(crate) async fn move_missions_in(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
) -> Result<Vec<(String, String)>, String> {
    unlocked(&lk)?;
    let key = vault_job(v, |v| v.backup_key()).await?;
    let ids = move_staged(app.clone())?;
    let app2 = app.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<(String, String)>, String> {
        let ws = workspace::Workspace::open(&chosen_root(&app2)?)?;
        let stage = app2.path().app_data_dir().map_err(|e| e.to_string())?.join("moved-in");
        Ok(ids
            .into_iter()
            .map(|id| {
                let r = backup::move_in(&ws, &id, &stage.join(&id), &key);
                if r.is_ok() {
                    let _ = std::fs::remove_dir_all(stage.join(&id));
                }
                (
                    id,
                    match r {
                        Ok(n) => format!("in, {n} files checked"),
                        Err(e) => e,
                    },
                )
            })
            .collect())
    })
    .await
    .map_err(|e| format!("the move stopped: {e}"))?
}

/// Gate health for the dashboard: pass and fail per day, speed per day and the KPIs, from the project's own run book.
/// No argument; read only.
#[tauri::command]
pub(crate) async fn gate_stats(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::gate_stats(&node, &kit, &ws)
    })
    .await
    .map_err(|e| format!("the gate count stopped: {e}"))?
}

/// One of the app's own Console screens (Runs, Suites, Speed, The line, Team board, Channels, Reactor). The section is
/// a fixed word checked against engine::CONSOLE_SECTIONS; read only.
#[tauri::command]
pub(crate) async fn console_view(
    app: tauri::AppHandle,
    window: tauri::Window,
    section: String,
) -> Result<serde_json::Value, String> {
    if !engine::CONSOLE_SECTIONS.contains(&section.as_str()) {
        return Err("pick a screen from the menu".into());
    }
    // Only the main window sets up the Reactor and VR checks; a popped window only shows (popout.rs).
    let wire = window.label() == "main";
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::console_view(&node, &kit, &ws, &section, wire, vr_on(&app))
    })
    .await
    .map_err(|e| format!("the screen stopped: {e}"))?
}

/// The matches of Samantha's last town search, kept here so the page picks one by its number, never by coordinates.
#[derive(Default)]
pub(crate) struct WeatherChoices(std::sync::Mutex<Vec<weather::Place>>);

#[derive(serde::Serialize)]
pub(crate) struct WeatherFind {
    saved: Option<weather::Place>,
    choices: Vec<weather::Place>,
}

/// Saves the weather town the user picked in the app settings.
pub(crate) fn keep_weather_place(app: &tauri::AppHandle, p: &weather::Place) -> Result<(), String> {
    let f = settings_file(app)?;
    let mut st = place::read(&f);
    st.weather_place = Some(p.clone());
    place::write(&f, &st)
}

/// Samantha's weather town: what was typed (a town, a zip code, or "Town, State"), checked and looked up on
/// Open-Meteo's geocoding. One match is kept at once; several are kept here and listed, for weather_place_pick.
#[tauri::command]
pub(crate) async fn weather_place_find(app: tauri::AppHandle, town: String) -> Result<WeatherFind, String> {
    if place::read(&settings_file(&app)?).weather_on == Some(false) {
        return Err(weather::OFF.into());
    }
    let found = weather::find(&town).await?;
    let keep = app.state::<WeatherChoices>();
    if found.len() == 1 {
        keep_weather_place(&app, &found[0])?;
        keep.0.lock().map_err(|_| "the town list is unavailable")?.clear();
        return Ok(WeatherFind {
            saved: found.into_iter().next(),
            choices: Vec::new(),
        });
    }
    *keep.0.lock().map_err(|_| "the town list is unavailable")? = found.clone();
    Ok(WeatherFind {
        saved: None,
        choices: found,
    })
}

/// Keeps one of the matches weather_place_find listed, by its number in that list.
#[tauri::command]
pub(crate) fn weather_place_pick(app: tauri::AppHandle, index: usize) -> Result<weather::Place, String> {
    let keep = app.state::<WeatherChoices>();
    let mut list = keep.0.lock().map_err(|_| "the town list is unavailable")?;
    let p = list
        .get(index)
        .cloned()
        .ok_or("that town is not in the list; search again")?;
    keep_weather_place(&app, &p)?;
    list.clear();
    Ok(p)
}

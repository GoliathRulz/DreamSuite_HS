//! The screen lock, pop-out windows and the Amazing3D studio windows, self-healing, the Security tab's scans and
//! self-patching from signed updates.
//! Flow: the page reports quiet time and the app keeps the lock (lock.rs); pop-outs open showing-only windows
//! (popout.rs); health.rs restarts stopped services; security.rs runs the scans; self-patching installs only signed
//! updates the owner did not put off.
//! Works with: lib.rs (shared helpers and the lock state), lock.rs, popout.rs, a3d.rs, health.rs, security.rs,
//! updates.rs, ui/app-machine.js, ui/app-security.js and ui/app-start.js (the pages).

use crate::*;

// THE SCREEN LOCK (lock.rs). The page asks to lock after 30 minutes with no input; the app checks every way in.

/// Runs a job on the screen lock off the window's thread.
pub(crate) async fn lock_job<T: Send + 'static>(
    l: &LockState,
    f: impl FnOnce(&mut lock::Lock) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let l = l.clone();
    tauri::async_runtime::spawn_blocking(move || {
        f(&mut *l
            .lock()
            .map_err(|_| "the lock stopped after an error; restart the app".to_string())?)
    })
    .await
    .map_err(|e| format!("the lock step stopped: {e}"))?
}

/// What the screen shows about the screen lock.
#[tauri::command]
pub(crate) async fn lock_status(lk: tauri::State<'_, LockState>) -> Result<lock::Status, String> {
    lock_job(lk.inner(), |l| Ok(l.status())).await
}

/// Locks the screen now, when the lock is switched on.
#[tauri::command]
pub(crate) async fn lock_now(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<lock::Status, String> {
    let st = lock_job(lk.inner(), |l| {
        l.lock_now();
        Ok(l.status())
    })
    .await?;
    if st.locked {
        popouts_shown(&app, false);
        if let Some(g) = app.try_state::<KeyGate>() {
            if let Ok(mut g) = g.lock() {
                g.close_all("the app was locked");
            }
        }
    }
    Ok(st)
}

/// Ways in: "secret" (the PIN or passcode in `value`), "code" (an authenticator code in `value`, only while the vault
/// is open), "vault" (the vault's passphrase in `value` and a code in `code`; it opens the vault too).
#[tauri::command]
pub(crate) async fn lock_open(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    way: String,
    value: String,
    code: String,
) -> Result<lock::Status, String> {
    let st = lock_open_way(lk, v, way, value, code).await?;
    if !st.locked {
        popouts_shown(&app, true);
    }
    Ok(st)
}

/// Opens the locked screen with its PIN or passcode, a 2FA code, or the vault passphrase and code.
pub(crate) async fn lock_open_way(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    way: String,
    value: String,
    code: String,
) -> Result<lock::Status, String> {
    let value = zeroize::Zeroizing::new(value);
    match way.as_str() {
        "secret" => {
            lock_job(lk.inner(), move |l| {
                l.open_with_secret(&value)?;
                Ok(l.status())
            })
            .await
        }
        "code" | "vault" => {
            lock_job(lk.inner(), |l| l.wait()).await?;
            let by_vault = way == "vault";
            let ok = vault_job(v, move |v| {
                if by_vault {
                    v.unlock(&value, &code)
                } else if !v.status().open {
                    Err("The vault is shut, so use your PIN or passcode, or the vault's passphrase.".into())
                } else {
                    v.step_up_as(&value, "lock_open_way")
                }
            })
            .await;
            match ok {
                Ok(()) => {
                    lock_job(lk.inner(), |l| {
                        l.open_checked()?;
                        Ok(l.status())
                    })
                    .await
                }
                Err(e) if e.starts_with("The vault is shut") => Err(e),
                Err(_) => {
                    let msg = lock_job(lk.inner(), |l| Ok(l.count_fail())).await?;
                    Err(msg)
                }
            }
        }
        _ => Err("Pick a way in.".into()),
    }
}

/// Turns the lock on or changes its PIN or passcode. Needs the current PIN or passcode when one is set, and a fresh
/// authenticator code when a vault exists (the vault must be open), so a passer-by cannot change or lock you out.
#[tauri::command]
pub(crate) async fn lock_set(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    kind: String,
    secret: String,
    current: String,
    code: String,
) -> Result<lock::Status, String> {
    let secret = zeroize::Zeroizing::new(secret);
    let current = zeroize::Zeroizing::new(current);
    lock::valid(&kind, &secret)?;
    lock_check_owner(lk.inner(), v, current, code).await?;
    lock_job(lk.inner(), move |l| {
        l.set(&kind, &secret)?;
        Ok(l.status())
    })
    .await
}

/// Turns the lock off, with the same checks as lock_set.
#[tauri::command]
pub(crate) async fn lock_off(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    current: String,
    code: String,
) -> Result<lock::Status, String> {
    let current = zeroize::Zeroizing::new(current);
    lock_check_owner(lk.inner(), v, current, code).await?;
    lock_job(lk.inner(), |l| {
        l.remove()?;
        Ok(l.status())
    })
    .await
}

/// Checks the owner before a lock change: the current PIN or passcode and, with a vault, a fresh code.
pub(crate) async fn lock_check_owner(
    lk: &LockState,
    v: tauri::State<'_, VaultState>,
    current: zeroize::Zeroizing<String>,
    code: String,
) -> Result<(), String> {
    unlocked(lk)?;
    lock_job(lk, move |l| if l.on() { l.open_with_secret(&current) } else { Ok(()) }).await?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "lock_check_owner")
        } else {
            Ok(())
        }
    })
    .await
}

// POP-OUT WINDOWS (popout.rs, Studio 2 step 7): a showing-only section in a window of its own, on any screen.
pub(crate) fn screens_of(app: &tauri::AppHandle) -> Vec<popout::Screen> {
    let w = match app.get_webview_window("main") {
        Some(w) => w,
        None => return Vec::new(),
    };
    let primary = w
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| (m.position().x, m.position().y));
    w.available_monitors()
        .unwrap_or_default()
        .iter()
        .enumerate()
        .map(|(i, m)| popout::Screen {
            index: i as u32,
            name: m
                .name()
                .cloned()
                .unwrap_or_else(|| format!("Screen {}", i + 1))
                .chars()
                .take(60)
                .collect(),
            x: m.position().x,
            y: m.position().y,
            width: m.size().width,
            height: m.size().height,
            primary: primary == Some((m.position().x, m.position().y)),
        })
        .collect()
}

/// When a pop-out window's place was last saved, so a drag saves at most twice a second.
pub(crate) static PLACE_SAVED: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

/// Keeps a popped window's place (at most twice a second while it is dragged, and always as it closes).
pub(crate) fn keep_place(app: &tauri::AppHandle, view: &str, w: &tauri::WebviewWindow, now: bool) {
    if !now {
        let mut last = match PLACE_SAVED.lock() {
            Ok(l) => l,
            Err(_) => return,
        };
        if last
            .map(|t| t.elapsed() < std::time::Duration::from_millis(500))
            .unwrap_or(false)
        {
            return;
        }
        *last = Some(std::time::Instant::now());
    }
    let (Ok(pos), Ok(size)) = (w.outer_position(), w.inner_size()) else {
        return;
    };
    let max = w.is_maximized().unwrap_or(false);
    let Ok(file) = settings_file(app) else { return };
    let mut s = place::read(&file);
    s.windows.insert(
        view.to_string(),
        popout::Place {
            x: pos.x,
            y: pos.y,
            w: size.width,
            h: size.height,
            max,
        },
    );
    let _ = place::write(&file, &s);
}

/// From a popped window: brings the main window forward on the same section, for a change that only the main window
/// makes. The page names a section from the pop-out list only.
#[tauri::command]
pub(crate) async fn popout_back(app: tauri::AppHandle, view: String) -> Result<(), String> {
    popout::label(&view)?;
    use tauri::Emitter;
    let w = app.get_webview_window("main").ok_or("the main window is not open")?;
    let _ = w.unminimize();
    let _ = w.show();
    w.emit_to("main", "ds-goto", view)
        .map_err(|e| format!("could not reach the main window: {e}"))?;
    w.set_focus()
        .map_err(|e| format!("could not bring the main window forward: {e}"))
}

/// Opens a section in its own window, or brings its window forward. The page names the section only.
#[tauri::command]
pub(crate) async fn popout_open(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    view: String,
) -> Result<(), String> {
    unlocked(lk.inner())?;
    let label = popout::label(&view)?;
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.unminimize();
        let _ = w.show();
        return w
            .set_focus()
            .map_err(|e| format!("could not bring the window forward: {e}"));
    }
    let url = tauri::WebviewUrl::App(format!("index.html?pop={view}").into());
    let w = tauri::WebviewWindowBuilder::new(&app, &label, url)
        .title(popout::title(&view))
        .inner_size(1100.0, 760.0)
        .min_inner_size(520.0, 380.0)
        .on_navigation(popout::own_page)
        .build()
        .map_err(|e| format!("could not open the window: {e}"))?;
    let kept = place::read(&settings_file(&app)?).windows.get(&view).copied();
    if let Some(p) = kept.filter(|p| popout::fits(p, &screens_of(&app))) {
        let _ = w.set_position(tauri::PhysicalPosition::new(p.x, p.y));
        let _ = w.set_size(tauri::PhysicalSize::new(p.w, p.h));
        if p.max {
            let _ = w.maximize();
        }
    }
    let (a, v, ww) = (app.clone(), view.clone(), w.clone());
    w.on_window_event(move |e| match e {
        tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => keep_place(&a, &v, &ww, false),
        tauri::WindowEvent::CloseRequested { .. } => keep_place(&a, &v, &ww, true),
        _ => {}
    });
    Ok(())
}

/// Only an enabled local Studio can see the companion. The renderer never supplies a path.
fn desktop_library(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    let selected = place::read(&settings_file(app).ok()?)
        .optional
        .iter()
        .any(|o| o == "amazing3d");
    if !selected {
        return None;
    }
    a3d::desktop_project(&dirs::data_dir()?)
}

/// Answers one request from a studio window: refused while the app is locked, else a3d::route over the checked kit's
/// Amazing3D folder and the boarded mission. Read only; the page's own policy and no-sniff on every answer.
pub(crate) fn a3d_serve(
    app: &tauri::AppHandle,
    label: &str,
    req: &tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let locked = app
        .try_state::<LockState>()
        .map(|l| unlocked(l.inner()).is_err())
        .unwrap_or(true);
    let ans = if locked {
        a3d::Answer {
            status: 423,
            kind: "text/plain; charset=utf-8",
            body: b"The app is locked".to_vec(),
            no_store: true,
        }
    } else {
        let studio = kit_dir(app).map(|k| k.join("amazing3d"));
        let project = if label == a3d::DESKTOP {
            desktop_library(app)
        } else {
            chosen_root(app)
                .ok()
                .and_then(|r| workspace::Workspace::open(&r).ok())
                .filter(|_| workspace::mission().is_some())
                .and_then(|w| w.project().ok())
        };
        match studio {
            Ok(st) if label == a3d::DESKTOP => {
                a3d::desktop_route(&st, project.as_deref(), req.method().as_str(), req.uri().path())
            }
            Ok(st) => a3d::route(&st, project.as_deref(), req.method().as_str(), req.uri().path()),
            Err(e) => a3d::Answer {
                status: 500,
                kind: "text/plain; charset=utf-8",
                body: e.into_bytes(),
                no_store: true,
            },
        }
    };
    let body = if req.method() == "HEAD" { Vec::new() } else { ans.body };
    tauri::http::Response::builder()
        .status(ans.status)
        .header("Content-Type", ans.kind)
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", a3d::CSP)
        .header("Cache-Control", if ans.no_store { "no-store" } else { "no-cache" })
        .body(body)
        .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
}

#[derive(Serialize)]
pub(crate) struct A3dStatus {
    desktop_library: bool,
    chosen: bool,
    version: Option<String>,
    signed_release: bool,
    windows: Vec<bool>,
    max: u8,
}

/// The Amazing3D Studio client's state: whether the user chose it, the Amazing3D version the studio runs (from the
/// checked kit's source record) and whether that is an installed signed release, and which windows are open.
#[tauri::command]
pub(crate) fn a3d_status(app: tauri::AppHandle) -> Result<A3dStatus, String> {
    let kit = kit_dir(&app)?;
    let rec: serde_json::Value = std::fs::read_to_string(kit.join(manifest::SOURCE_FILE))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    Ok(A3dStatus {
        desktop_library: app
            .try_state::<LockState>()
            .is_some_and(|l| unlocked(l.inner()).is_ok())
            && desktop_library(&app).is_some(),
        chosen: place::read(&settings_file(&app)?)
            .optional
            .iter()
            .any(|o| o == "amazing3d"),
        version: rec["amazing3d"]["version"].as_str().map(|v| v.to_string()),
        signed_release: kit != bundled_kit(&app)?,
        windows: (1..=a3d::MAX_WINDOWS)
            .map(|n| app.get_webview_window(&format!("a3d-{n}")).is_some())
            .collect(),
        max: a3d::MAX_WINDOWS,
    })
}

/// Opens studio window n (1 to 4), or brings it forward, where it was last when that screen is still there. Unlocked
/// only. The window loads the studio's own address and may move only within it; no capability names it. Async on
/// purpose: Tauri documents that making a window in a synchronous command deadlocks WebView2 on Windows (a blank
/// window).
#[tauri::command]
pub(crate) async fn a3d_open(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    n: u8,
    desktop: Option<bool>,
) -> Result<(), String> {
    unlocked(lk.inner())?;
    let (label, title) = if desktop == Some(true) {
        if desktop_library(&app).is_none() {
            return Err("Enable Amazing3D and save a model in Amazing3D Desktop first.".into());
        }
        (
            a3d::DESKTOP.to_owned(),
            "Amazing3D Desktop library (local, read only)".to_owned(),
        )
    } else {
        (a3d::label(n)?, format!("Amazing3D Studio ({n})"))
    };
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.unminimize();
        let _ = w.show();
        return w
            .set_focus()
            .map_err(|e| format!("could not bring the window forward: {e}"));
    }
    let url = tauri::Url::parse(a3d::start_url()).map_err(|e| e.to_string())?;
    let w = tauri::WebviewWindowBuilder::new(&app, &label, tauri::WebviewUrl::CustomProtocol(url))
        .title(title)
        .inner_size(1280.0, 820.0)
        .min_inner_size(640.0, 420.0)
        .on_navigation(a3d::own_page)
        .build()
        .map_err(|e| format!("could not open the studio window: {e}"))?;
    let kept = place::read(&settings_file(&app)?).windows.get(&label).copied();
    if let Some(p) = kept.filter(|p| popout::fits(p, &screens_of(&app))) {
        let _ = w.set_position(tauri::PhysicalPosition::new(p.x, p.y));
        let _ = w.set_size(tauri::PhysicalSize::new(p.w, p.h));
        if p.max {
            let _ = w.maximize();
        }
    }
    let (a, l, ww) = (app.clone(), label.clone(), w.clone());
    w.on_window_event(move |e| match e {
        tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => keep_place(&a, &l, &ww, false),
        tauri::WindowEvent::CloseRequested { .. } => keep_place(&a, &l, &ww, true),
        _ => {}
    });
    Ok(())
}

/// Sends studio window n to a screen, filling it. Window and screen by number only.
#[tauri::command]
pub(crate) fn a3d_place(app: tauri::AppHandle, n: u8, screen: u32) -> Result<(), String> {
    let label = a3d::label(n)?;
    let w = app
        .get_webview_window(&label)
        .ok_or("That studio window is not open.")?;
    let s = screens_of(&app)
        .into_iter()
        .find(|s| s.index == screen)
        .ok_or("There is no such screen now.")?;
    let _ = w.unmaximize();
    w.set_position(tauri::PhysicalPosition::new(s.x + 40, s.y + 40))
        .map_err(|e| format!("could not move the window: {e}"))?;
    w.maximize().map_err(|e| format!("could not fill the screen: {e}"))?;
    keep_place(&app, &label, &w, true);
    Ok(())
}

/// VR mode's spread: opens the fixed spread sections and sends each to its own screen (popout::spread_plan).
#[tauri::command]
pub(crate) async fn vr_spread(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<u32, String> {
    unlocked(lk.inner())?;
    let screens = screens_of(&app);
    let main_on = app
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .and_then(|m| {
            screens
                .iter()
                .find(|s| s.x == m.position().x && s.y == m.position().y)
                .map(|s| s.index)
        });
    let plan = popout::spread_plan(&screens, main_on);
    if plan.is_empty() {
        return Err("Windows shows no screens right now.".into());
    }
    for (view, screen) in &plan {
        popout_open(app.clone(), lk.clone(), view.to_string()).await?;
        popout_place(app.clone(), view.to_string(), *screen)?;
    }
    Ok(plan.len() as u32)
}

/// The screens Windows has now (a Meta Quest's virtual screens through Mixed Reality Link count as screens).
#[tauri::command]
pub(crate) fn screens_list(app: tauri::AppHandle) -> Vec<popout::Screen> {
    screens_of(&app)
}

/// Move the existing primary window on explicit request. Never give a secondary window its permissions.
#[tauri::command]
pub(crate) fn main_place(app: tauri::AppHandle, screen: u32) -> Result<(), String> {
    let w = app.get_webview_window("main").ok_or("The main window is not open.")?;
    let s = screens_of(&app)
        .into_iter()
        .find(|s| s.index == screen)
        .ok_or("The screen is no longer connected.")?;
    w.unmaximize().map_err(|e| e.to_string())?;
    w.set_position(tauri::PhysicalPosition::new(
        s.x.saturating_add(40),
        s.y.saturating_add(40),
    ))
    .map_err(|e| e.to_string())?;
    w.maximize().map_err(|e| e.to_string())
}

/// Sends a popped section's window to a screen, filling it. Section and screen by id and number only.
#[tauri::command]
pub(crate) fn popout_place(app: tauri::AppHandle, view: String, screen: u32) -> Result<(), String> {
    let label = popout::label(&view)?;
    let w = app.get_webview_window(&label).ok_or("That window is not open.")?;
    let s = screens_of(&app)
        .into_iter()
        .find(|s| s.index == screen)
        .ok_or("There is no such screen now.")?;
    let _ = w.unmaximize();
    w.set_position(tauri::PhysicalPosition::new(s.x + 40, s.y + 40))
        .map_err(|e| format!("could not move the window: {e}"))?;
    w.maximize().map_err(|e| format!("could not fill the screen: {e}"))?;
    keep_place(&app, &view, &w, true);
    Ok(())
}

/// Hides (locked) or shows again (opened) every popped window and studio window, so a lock covers every screen.
pub(crate) fn popouts_shown(app: &tauri::AppHandle, shown: bool) {
    for (label, w) in app.webview_windows() {
        if label.starts_with("pop-") || label.starts_with("a3d-") {
            let _ = if shown { w.show() } else { w.hide() };
        }
    }
}

// SELF-HEALING (health.rs): services restarted when they stop, kit and settings re-checked.
pub(crate) type HealthState = std::sync::Arc<std::sync::Mutex<health::Health>>;
/// The Admin's port while the user wants it running (set by admin_open, cleared by admin_stop).
pub(crate) static ADMIN_WANT: std::sync::Mutex<Option<u16>> = std::sync::Mutex::new(None);
/// How often the kit and the settings are checked again.
pub(crate) const HEAL_EVERY: std::time::Duration = std::time::Duration::from_secs(30 * 60);

/// Adds one event to the health log shown on the Health screen.
pub(crate) fn health_note(app: &tauri::AppHandle, service: &str, what: &str) {
    if let Some(h) = app.try_state::<HealthState>() {
        if let Ok(mut h) = h.lock() {
            h.note(service, what);
        }
    }
}

/// One pass of the watcher: restarts the Admin when it stopped by itself and is due; every HEAL_EVERY, checks the
/// live kit again (falling back to the built-in kit) and the settings file.
pub(crate) fn heal_tick(app: &tauri::AppHandle, last_heal: &mut std::time::Instant) {
    let now = std::time::Instant::now();
    let (Some(h), Some(a)) = (app.try_state::<HealthState>(), app.try_state::<AdminState>()) else {
        return;
    };
    let want = ADMIN_WANT.lock().ok().and_then(|g| *g);
    if let Some(port) = want {
        let alive = a
            .lock()
            .ok()
            .map(|mut g| g.as_mut().map(|r| r.alive()).unwrap_or(false))
            .unwrap_or(true);
        if !alive {
            let mut hg = match h.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            if !hg.waiting("admin") {
                if let Ok(mut g) = a.lock() {
                    *g = None;
                }
                hg.stopped("admin", now);
            } else if hg.due("admin", now) {
                drop(hg);
                let run = (|| -> Result<admin::Running, String> {
                    let kit = kit_dir(app)?;
                    let root = chosen_root(app)?;
                    let node = engine::node_path()?;
                    let ws = workspace::Workspace::open(&root)?;
                    let p = ws.project()?;
                    admin::start(&node, &kit, &p, Some(port))
                })();
                let ok = match run {
                    Ok(r) => {
                        let moved = r.port != port;
                        if moved {
                            if let Ok(mut w) = ADMIN_WANT.lock() {
                                *w = Some(r.port);
                            }
                            if let Some(w) = app.get_webview_window("admin") {
                                let _ = w.close();
                            }
                        }
                        if let Ok(mut g) = a.lock() {
                            *g = Some(r);
                        }
                        Ok(())
                    }
                    Err(e) => Err(e),
                };
                if let Ok(mut hg) = h.lock() {
                    hg.restarted("admin", ok);
                }
            }
        }
    }
    if now.duration_since(*last_heal) >= HEAL_EVERY {
        *last_heal = now;
        if let Ok(f) = settings_file(app) {
            if let Some(what) = health::heal_settings(&f) {
                health_note(app, "settings", &what);
            }
        }
        let was_live = LIVE_KIT.lock().ok().and_then(|g| g.clone()).flatten().is_some();
        if let Ok(mut c) = LIVE_KIT.lock() {
            *c = None;
        }
        let bundled = bundled_kit(app).ok();
        let now_live = kit_dir(app).ok().zip(bundled).is_some_and(|(k, b)| k != b);
        if was_live && !now_live {
            health_note(
                app,
                "kit",
                "the installed kit update failed its check; using the built-in kit",
            );
        }
    }
}

// THE SECURITY TAB'S SCANS (security.rs): itself, its open source, its runs.
pub(crate) static SCAN_BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// How often the app scans by itself (and once, two minutes after it starts).
pub(crate) const SCAN_EVERY: std::time::Duration = std::time::Duration::from_secs(6 * 3600);
/// How often the app looks for updates (its own and its content): every 30 minutes, three small GitHub reads, well
/// under GitHub's 60 an hour for a computer without a sign-in. Six hours was too slow: a release could sit unseen all
/// evening.
pub(crate) const PATCH_EVERY: std::time::Duration = std::time::Duration::from_secs(30 * 60);

/// The file that keeps the security scan history.
pub(crate) fn security_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("security.json"))
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

/// Runs the security scan (self checks, package advisories, run logs) and saves its report.
pub(crate) async fn security_run(app: tauri::AppHandle) -> Result<security::Report, String> {
    if SCAN_BUSY.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return Err("A scan is already running.".into());
    }
    struct Done;
    impl Drop for Done {
        /// Frees the scan slot however the scan ends.
        fn drop(&mut self) {
            SCAN_BUSY.store(false, std::sync::atomic::Ordering::SeqCst);
        }
    }
    let _done = Done;
    let a2 = app.clone();
    let (checks, run_files, runs, vault_checked) = tauri::async_runtime::spawn_blocking(move || -> Result<_, String> {
        let app = a2;
        let mut checks = Vec::new();
        let bundled = bundled_kit(&app)?;
        checks.push(match manifest::verify(&bundled) {
            Ok(src) => security::Check { name: "Built-in kit".into(), ok: true, detail: format!("version {}, every file matches its manifest", src.version), files: src.files.len() as u64 },
            Err(e) => security::Check { name: "Built-in kit".into(), ok: false, detail: e, files: 0 },
        });
        if let Ok(live) = live_dir(&app) { if live.join("CURRENT").exists() {
            let store = content_dir(&app)?;
            checks.push(match install::refresh_live(&bundled, &store, &live, updates::UPDATE_PUBKEY) {
                Ok(install::Refresh::Fine(_)) => security::Check { name: "Installed update".into(), ok: true, detail: "signed by the owner's key, every file matches".into(), files: 0 },
                Ok(install::Refresh::Rebuilt(_)) => {
                    if let Ok(mut c) = LIVE_KIT.lock() { *c = None; }
                    security::Check { name: "Installed update".into(), ok: true, detail: "rebuilt on the app's new built-in kit after the app update; signed by the owner's key, every file matches".into(), files: 0 }
                }
                Ok(install::Refresh::Superseded) => security::Check { name: "Installed update".into(), ok: true, detail: "the app's built-in kit now carries an Amazing3D as new as the installed update, so the built-in one is used".into(), files: 0 },
                Err(e) => security::Check { name: "Installed update".into(), ok: false, detail: format!("{e}; the built-in kit is used"), files: 0 },
            });
        } }
        if let Ok(root) = speech_root(&app) { if speech::installed(&root) {
            let p = speech::pins();
            let want = speech::files(&p)?;
            checks.push(match speech::verify(&speech::version_dir(&root, &p), want) {
                Ok(()) => security::Check { name: "Speech engine".into(), ok: true, detail: "every file matches its pinned hash".into(), files: want.len() as u64 },
                Err(e) => security::Check { name: "Speech engine".into(), ok: false, detail: e, files: want.len() as u64 },
            });
        } }
        let sf = settings_file(&app)?;
        let readable = !sf.exists() || std::fs::read_to_string(&sf).ok().is_some_and(|t| serde_json::from_str::<serde_json::Value>(&t).is_ok());
        checks.push(security::Check { name: "Settings".into(), ok: readable, detail: if readable { "readable".into() } else { "damaged; the backup is used at the next check".into() }, files: 1 });
        // the vault's values, only while it is open, only to look for them in run output
        let mut secrets: Vec<(String, String)> = Vec::new();
        let mut vault_checked = false;
        if let Some(v) = app.try_state::<VaultState>() { if let Ok(mut g) = v.lock() {
            let st = g.status();
            if st.open { vault_checked = true; for n in st.names { if let Some(val) = g.with_key(&n, |x| x.to_string()) { secrets.push((n, val)); } } }
        } }
        let (run_files, runs) = match chosen_root(&app).and_then(|r| workspace::Workspace::open(&r)?.project()) {
            Ok(p) => security::scan_runs(&p, &secrets),
            Err(_) => (0, Vec::new()),
        };
        for (_, v) in secrets.iter_mut() { zeroize::Zeroize::zeroize(v); }
        Ok((checks, run_files, runs, vault_checked))
    }).await.map_err(|e| format!("the scan stopped: {e}"))??;
    let packages = security::inventory();
    let (advisories, osv_error) = match security::osv(&packages).await {
        Ok(a) => (a, None),
        Err(e) => (Vec::new(), Some(e)),
    };
    let at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let totals = security::totals(
        at,
        &checks,
        packages.len(),
        &advisories,
        osv_error.is_some(),
        run_files,
        runs.len(),
    );
    let report = security::Report {
        totals,
        checks,
        packages,
        advisories,
        osv_error,
        runs,
        vault_checked,
    };
    security::save(&security_file(&app)?, report.clone())?;
    let t = &report.totals;
    health_note(
        &app,
        "security",
        &format!(
            "scan: {} of {} self checks pass, {} advisories in {} packages, {} key findings in {} run files",
            t.self_ok,
            t.self_ok + t.self_bad,
            t.advisories,
            t.packages,
            t.run_hits,
            t.run_files
        ),
    );
    Ok(report)
}

/// Runs the three scans now. Takes nothing from the page.
#[tauri::command]
pub(crate) async fn security_scan(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
) -> Result<security::Report, String> {
    unlocked(lk.inner())?;
    security_run(app).await
}

// SELF-PATCHING. Every 6 hours, and 3 minutes after start: a signed Amazing3D or rules update the user did not put off
// installs by itself (nothing is placed unless the signature and every file check out; the copy before is kept). A
// signed app update downloads and installs when the app is locked, or at the next start, so it never closes the app
// under the user's hands.
pub(crate) fn auto_patch_on(app: &tauri::AppHandle) -> bool {
    settings_file(app)
        .map(|f| place::read(&f).auto_patch.unwrap_or(true))
        .unwrap_or(true)
}

/// Checks for content updates and installs signed ones on its own when auto patch is on.
pub(crate) async fn self_patch(app: &tauri::AppHandle, at_start: bool) {
    if !auto_patch_on(app) {
        return;
    }
    let have = installed_versions(app);
    let deferred = settings_file(app).map(|f| place::read(&f).deferred).unwrap_or_default();
    match updates::check(&have, &deferred).await {
        Ok(items) => {
            let items = with_tools(items).await;
            let items = match app.state::<UpdatesState>().lock() {
                Ok(mut l) => {
                    *l = updates::merge(&l, items);
                    l.clone()
                }
                Err(_) => items,
            };
            for i in items
                .iter()
                .filter(|i| i.newer && !i.deferred && i.error.is_none() && i.action == "install")
            {
                match install_content(app, &i.id).await {
                    Ok(v) => health_note(
                        app,
                        "updates",
                        &format!("{} {v} installed by itself (signed, every file checked)", i.name),
                    ),
                    Err(e) => health_note(
                        app,
                        "updates",
                        &format!("{} update not installed: {e}; the copy before stays", i.name),
                    ),
                }
            }
        }
        Err(e) => health_note(app, "updates", &format!("could not check for updates: {e}")),
    }
    let _ = app_update(app, at_start, false).await;
}

/// Set by Skip for now on the update before setup; a download in progress stops and nothing is installed.
pub(crate) static PREUP_SKIP: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// True only while the update before setup runs, so a stray Skip can never stop an install started elsewhere.
static PREUP_RUNNING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// A download that receives nothing for this long stops; a slow one that keeps moving never does.
pub(crate) const APP_STALL: std::time::Duration = std::time::Duration::from_secs(60);

/// One step of the app's own update, sent to the window as `update-progress` with id `app`.
fn app_step(app: &tauri::AppHandle, step: &str, pct: Option<u8>) {
    use tauri::Emitter;
    let _ = app.emit(
        "update-progress",
        crate::install::Progress {
            id: "app".into(),
            step: step.into(),
            pct,
            done: false,
            error: None,
        },
    );
}

/// What the window says while the app update downloads: megabytes so far, and of how many when the size is known.
pub(crate) fn download_words(v: &str, got: u64, total: Option<u64>) -> (String, Option<u8>) {
    const MB: u64 = 1 << 20;
    match total.filter(|t| *t > 0) {
        Some(t) => (
            format!("Downloading DreamSuite {v}: {} of {} MB", got / MB, t.div_ceil(MB)),
            Some((got.saturating_mul(100) / t).min(100) as u8),
        ),
        None => (format!("Downloading DreamSuite {v}: {} MB so far", got / MB), None),
    }
}

/// Downloads the signed app update with progress, stopping on Skip for now or when nothing arrives for APP_STALL.
/// The updater checks the owner's signature on the bytes before they come back (and again at install).
async fn download_app(
    app: &tauri::AppHandle,
    update: &tauri_plugin_updater::Update,
    v: &str,
) -> Result<Vec<u8>, String> {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::Instant;
    let last = Arc::new(Mutex::new(Instant::now()));
    let ended = Arc::new(AtomicBool::new(false));
    app_step(app, &format!("Found DreamSuite {v}: starting the download"), Some(0));
    let (up, a2, v2, last2, ended2) = (update.clone(), app.clone(), v.to_string(), last.clone(), ended.clone());
    let job = tauri::async_runtime::spawn(async move {
        let (mut got, mut shown) = (0u64, (u64::MAX, None::<u8>));
        let a3 = a2.clone();
        let r = up
            .download(
                |n, total| {
                    got += n as u64;
                    if let Ok(mut l) = last2.lock() {
                        *l = Instant::now();
                    }
                    let (words, pct) = download_words(&v2, got, total);
                    // One message a whole megabyte or percent, not one a chunk.
                    let mb = got >> 20;
                    if pct != shown.1 || (pct.is_none() && mb != shown.0) {
                        shown = (mb, pct);
                        app_step(&a2, &words, pct);
                    }
                },
                || app_step(&a3, "Checking the owner's signature on the download", Some(100)),
            )
            .await;
        ended2.store(true, Ordering::SeqCst);
        r
    });
    let stop = job.inner().abort_handle();
    let why: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let why2 = why.clone();
    let watch = tauri::async_runtime::spawn_blocking(move || {
        while !ended.load(Ordering::SeqCst) {
            std::thread::sleep(std::time::Duration::from_millis(250));
            let stalled = last.lock().map(|l| l.elapsed() >= APP_STALL).unwrap_or(false);
            let skip = PREUP_SKIP.load(Ordering::SeqCst);
            if skip || stalled {
                if let Ok(mut w) = why2.lock() {
                    *w = Some(if skip {
                        "skipped for now".to_string()
                    } else {
                        format!(
                            "the download stopped: nothing arrived for {} seconds",
                            APP_STALL.as_secs()
                        )
                    });
                }
                stop.abort();
                break;
            }
        }
    });
    let out = job.await;
    let _ = watch.await;
    match out {
        Ok(Ok(bytes)) => Ok(bytes),
        Ok(Err(e)) => Err(e.to_string()),
        Err(_) => Err(why
            .lock()
            .ok()
            .and_then(|w| w.clone())
            .unwrap_or_else(|| "the download stopped".into())),
    }
}

/// Checks for a signed app update; installs it now when `now`, or when the app is locked, or at start when one was
/// waiting; otherwise marks it waiting. Returns the version found.
pub(crate) async fn app_update(app: &tauri::AppHandle, at_start: bool, now: bool) -> Result<Option<String>, String> {
    approved_update(app, at_start, now, None).await
}

/// An away approval is for one exact version and is rechecked after downloading.
pub(crate) async fn approved_update(
    app: &tauri::AppHandle,
    at_start: bool,
    now: bool,
    approval: Option<(&commands::managed::Ticket, &str)>,
) -> Result<Option<String>, String> {
    use tauri_plugin_updater::UpdaterExt;
    // On Windows the updater starts the installer and ends the app at once (std::process::exit), so the app's exit
    // event never runs: the Admin's and the speech engine's node.exe kept running from the install folder, the
    // installer could not replace them, and the update never applied. Stop them first.
    let a2 = app.clone();
    let up = app
        .updater_builder()
        .on_before_exit(move || stop_children(&a2))
        .build()
        .map_err(|e| format!("the updater is not ready: {e}"))?;
    let found = match up.check().await {
        Ok(f) => f,
        Err(e) => {
            health_note(app, "updates", &format!("could not check for an app update: {e}"));
            return Err(e.to_string());
        }
    };
    let Some(update) = found else { return Ok(None) };
    let v = update.version.clone();
    if approval.is_some_and(|(_, target)| v != target) {
        return Err("The signed release differs from the approved version. Ask Admin to review it.".into());
    }
    let file = settings_file(app)?;
    let mut st = place::read(&file);
    let locked = app
        .try_state::<LockState>()
        .map(|l| l.lock().map(|g| g.is_locked()).unwrap_or(false))
        .unwrap_or(false);
    let waiting = st.app_update_waiting.as_deref() == Some(v.as_str());
    if now || (!st.away_updates && (locked || (at_start && waiting))) {
        health_note(
            app,
            "updates",
            &format!("installing app {v} (signed by the owner's key); the app restarts"),
        );
        st.app_update_waiting = None;
        let _ = place::write(&file, &st);
        let bytes = download_app(app, &update, &v).await.map_err(|e| {
            health_note(app, "updates", &format!("app {v} not installed: {e}"));
            e
        })?;
        dreamsuite_core::relkey::check_update(&v, &bytes, &update.raw_json).inspect_err(|e| {
            health_note(app, "updates", &format!("app {v} not installed: {e}"));
        })?;
        app_step(
            app,
            &format!("Installing DreamSuite {v}; the app restarts by itself"),
            Some(100),
        );
        if let Some((ticket, target)) = approval {
            if ticket.approved(app).await.as_deref() != Some(target) || !commands::managed::idle(app) {
                return Err("Admin approval or device availability changed. Update deferred.".into());
            }
        }
        update.install(&bytes).map_err(|e| {
            health_note(app, "updates", &format!("app {v} not installed: {e}"));
            e.to_string()
        })?;
        app.restart();
    }
    if !waiting {
        st.app_update_waiting = Some(v.clone());
        let _ = place::write(&file, &st);
        health_note(
            app,
            "updates",
            &format!("app {v} is ready; it installs when the app is locked or at the next start"),
        );
    }
    Ok(Some(v))
}

/// Stops the programs the app started (the Admin's server and the speech engine, both the bundled node.exe), so
/// nothing of the app keeps running when it exits or hands over to an update's installer.
pub(crate) fn stop_children(app: &tauri::AppHandle) {
    if let Ok(mut g) = RUNNER_CHILD.lock() {
        if let Some(mut c) = g.take() {
            let _ = c.kill();
        }
    }
    if let Ok(mut w) = ADMIN_WANT.lock() {
        *w = None;
    }
    if let Some(s) = app.try_state::<SpeechState>() {
        if let Ok(mut g) = s.lock() {
            g.engine = None;
        }
    }
    if let Some(a) = app.try_state::<AdminState>() {
        if let Ok(mut g) = a.lock() {
            if let Some(mut r) = g.take() {
                r.stop();
            }
        }
    }
}

#[derive(Serialize)]
pub(crate) struct PreSetup {
    installed: Vec<String>,
    failed: Vec<String>,
    app: Option<String>,
    skipped: Option<String>,
}

/// UPDATE BEFORE SETUP. The page calls it once a run while setup is left. It takes nothing from the page: signed
/// Amazing3D and rules updates install (every file and the owner's signature checked, as always), then a signed app
/// update installs and the app restarts. Off when the user turned self-patching off.
#[tauri::command]
pub(crate) async fn update_before_setup(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
) -> Result<PreSetup, String> {
    unlocked(&lk)?;
    let mut out = PreSetup {
        installed: Vec::new(),
        failed: Vec::new(),
        app: None,
        skipped: None,
    };
    if !auto_patch_on(&app) {
        out.skipped = Some("self-patching is off in Security".into());
        return Ok(out);
    }
    PREUP_SKIP.store(false, std::sync::atomic::Ordering::SeqCst);
    PREUP_RUNNING.store(true, std::sync::atomic::Ordering::SeqCst);
    let have = installed_versions(&app);
    app_step(&app, "Checking for signed updates", None);
    match updates::check(&have, &std::collections::BTreeMap::new()).await {
        Ok(items) => {
            let items = with_tools(items).await;
            let items = match app.state::<UpdatesState>().lock() {
                Ok(mut l) => {
                    *l = updates::merge(&l, items);
                    l.clone()
                }
                Err(_) => items,
            };
            for i in items
                .iter()
                .filter(|i| i.newer && i.error.is_none() && i.action == "install")
            {
                if PREUP_SKIP.load(std::sync::atomic::Ordering::SeqCst) {
                    break;
                }
                match install_content(&app, &i.id).await {
                    Ok(v) => {
                        health_note(
                            &app,
                            "updates",
                            &format!("{} {v} installed before setup (signed, every file checked)", i.name),
                        );
                        out.installed.push(format!("{} {v}", i.name));
                    }
                    Err(e) => {
                        health_note(
                            &app,
                            "updates",
                            &format!(
                                "{} update not installed before setup: {e}; the copy before stays",
                                i.name
                            ),
                        );
                        out.failed.push(format!("{}: {e}", i.name));
                    }
                }
            }
        }
        Err(e) => {
            health_note(
                &app,
                "updates",
                &format!("could not check for updates before setup: {e}"),
            );
            out.failed.push(format!("the update check: {e}"));
        }
    }
    // Last, because a found app update installs and restarts the app here.
    if !PREUP_SKIP.load(std::sync::atomic::Ordering::SeqCst) {
        app_step(&app, "Checking for a signed DreamSuite update", None);
        match app_update(&app, false, !commands::managed::enabled(&app)).await {
            Ok(v) if !commands::managed::enabled(&app) => out.app = v,
            Ok(_) => {}
            Err(_) if PREUP_SKIP.load(std::sync::atomic::Ordering::SeqCst) => {}
            Err(e) => out.failed.push(format!("the app update: {e}")),
        }
    }
    PREUP_RUNNING.store(false, std::sync::atomic::Ordering::SeqCst);
    if PREUP_SKIP.swap(false, std::sync::atomic::Ordering::SeqCst) {
        out.skipped = Some("you chose Skip for now. Updates on Home installs it later".into());
    }
    Ok(out)
}

/// Skip for now, on the update before setup: stops a check or download in progress, never an install. No argument.
#[tauri::command]
pub(crate) fn update_before_setup_skip(lk: tauri::State<'_, LockState>) -> Result<(), String> {
    unlocked(&lk)?;
    if PREUP_RUNNING.load(std::sync::atomic::Ordering::SeqCst) {
        PREUP_SKIP.store(true, std::sync::atomic::Ordering::SeqCst);
    }
    Ok(())
}

/// Install now, for the app itself (Security tab): the signed update, then a restart.
#[tauri::command]
pub(crate) async fn app_update_install(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
) -> Result<Option<String>, String> {
    unlocked(&lk)?;
    app_update(&app, false, true).await
}

/// Turns self-patching on or off (on unless the user turns it off).
#[tauri::command]
pub(crate) fn auto_patch_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    on: bool,
    away: Option<bool>,
) -> Result<(), String> {
    unlocked(&lk)?;
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    st.auto_patch = Some(on);
    if let Some(value) = away {
        st.away_updates = value;
    }
    place::write(&f, &st)?;
    health_note(
        &app,
        "updates",
        if on {
            "self-patching turned on"
        } else {
            "self-patching turned off"
        },
    );
    Ok(())
}

#[derive(Serialize)]
pub(crate) struct SecurityView {
    last: Option<security::Report>,
    history: Vec<security::Totals>,
    running: bool,
    auto_patch: bool,
    away_updates: bool,
    managed_status: String,
    app_update_waiting: Option<String>,
}

/// The last scan and the totals of earlier ones.
#[tauri::command]
pub(crate) fn security_view(app: tauri::AppHandle) -> Result<SecurityView, String> {
    let s = security::read_store(&security_file(&app)?);
    let st = place::read(&settings_file(&app)?);
    Ok(SecurityView {
        last: s.last,
        history: s.history,
        running: SCAN_BUSY.load(std::sync::atomic::Ordering::SeqCst),
        auto_patch: st.auto_patch.unwrap_or(true),
        away_updates: st.away_updates,
        managed_status: app
            .state::<LinkState>()
            .lock()
            .ok()
            .and_then(|l| {
                l.policy.as_ref().map(|(_, at, enforce, current, _)| {
                    if at.elapsed().as_secs() > 90 {
                        "Sync with Admin before pushing."
                    } else if !enforce {
                        "Standard checks."
                    } else if *current {
                        "Enterprise versions match. A full test run is required before pushing."
                    } else {
                        "Push held. Update DreamSuite and shared components, then sync again."
                    }
                })
            })
            .unwrap_or("")
            .into(),
        app_update_waiting: st.app_update_waiting,
    })
}

#[derive(Serialize)]
pub(crate) struct HealthView {
    services: Vec<health::ServiceView>,
    events: Vec<health::Event>,
}

/// The services' state and the health log, newest first.
#[tauri::command]
pub(crate) fn health_view(
    h: tauri::State<'_, HealthState>,
    a: tauri::State<'_, AdminState>,
    sp: tauri::State<'_, SpeechState>,
) -> Result<HealthView, String> {
    let admin_up = a
        .lock()
        .ok()
        .map(|mut g| g.as_mut().map(|r| r.alive()).unwrap_or(false))
        .unwrap_or(false);
    let speech_up = sp
        .lock()
        .ok()
        .map(|mut g| g.engine.as_mut().map(|e| e.alive()).unwrap_or(false))
        .unwrap_or(false);
    let g = h.lock().map_err(|_| "health state is broken")?;
    Ok(HealthView {
        services: g.view(&["admin", "speech"], &|n| {
            if n == "admin" {
                admin_up
            } else {
                speech_up
            }
        }),
        events: g.events(),
    })
}

#[cfg(test)]
mod download_words_tests {
    use super::download_words;

    #[test]
    fn says_megabytes_and_percent_when_the_size_is_known() {
        let (w, p) = download_words("1.11.0", 48 << 20, Some(126 << 20));
        assert_eq!(w, "Downloading DreamSuite 1.11.0: 48 of 126 MB");
        assert_eq!(p, Some(38));
        assert_eq!(download_words("1.11.0", 200 << 20, Some(126 << 20)).1, Some(100));
    }

    #[test]
    fn says_megabytes_so_far_when_the_size_is_not_known() {
        let (w, p) = download_words("1.11.0", 5 << 20, None);
        assert_eq!(w, "Downloading DreamSuite 1.11.0: 5 MB so far");
        assert_eq!(p, None);
        assert_eq!(download_words("1.11.0", 5 << 20, Some(0)).1, None);
    }
}

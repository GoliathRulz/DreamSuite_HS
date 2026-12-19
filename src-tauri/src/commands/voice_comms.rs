//! Samantha's speech engine, Rust and Cargo, What needs you, notices, contracts, rule notes, the communication board
//! and carrier runs.
//! Flow: the window calls a command; speech.rs installs and runs the voice, rustup.rs installs Rust, comms.rs and
//! rulenotes.rs keep the board and notes, and engine.rs runs a carrier step for a checked Mission.
//! Works with: lib.rs (shared helpers), speech.rs, rustup.rs, comms.rs, rulenotes.rs, engine.rs, ui/comms.js,
//! ui/carriers.js, ui/rulestudio.js and ui/app-machine.js (the pages).

use crate::*;

// SAMANTHA'S SPEECH ENGINE. See speech.rs.
pub(crate) struct Speech {
    pub(crate) engine: Option<speech::Engine>,
    pub(crate) checked: bool,
}
pub(crate) type SpeechState = std::sync::Arc<std::sync::Mutex<Speech>>;
pub(crate) type SpeechBusy = std::sync::Arc<std::sync::atomic::AtomicBool>;

/// The folder the optional speech engine is installed in.
pub(crate) fn speech_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("speech"))
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

/// True when the user chose the optional speech engine.
pub(crate) fn speech_chosen(app: &tauri::AppHandle) -> Result<bool, String> {
    Ok(place::read(&settings_file(app)?).optional.iter().any(|o| o == "speech"))
}

#[derive(Serialize)]
pub(crate) struct SpeechInfo {
    offered: bool,
    chosen: bool,
    installed: bool,
    running: bool,
    installing: bool,
    download_mb: u64,
    version: String,
}

/// Is the speech engine chosen, installed, running? Takes nothing.
#[tauri::command]
pub(crate) fn speech_status(
    app: tauri::AppHandle,
    st: tauri::State<'_, SpeechState>,
    busy: tauri::State<'_, SpeechBusy>,
) -> Result<SpeechInfo, String> {
    let p = speech::pins();
    let running = st.lock().map(|g| g.engine.is_some()).unwrap_or(false);
    Ok(SpeechInfo {
        offered: speech::platform().is_some(),
        chosen: speech_chosen(&app)?,
        installed: speech::installed(&speech_root(&app)?),
        running,
        installing: busy.load(std::sync::atomic::Ordering::SeqCst),
        download_mb: speech::download_size(&p) / 1_000_000,
        version: p.version,
    })
}

/// Downloads and installs the pinned speech engine (only once the person has turned the part on). Takes nothing:
/// every address, size and hash is compiled in. Progress goes to the window as `speech-progress`.
#[tauri::command]
pub(crate) async fn speech_install(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    busy: tauri::State<'_, SpeechBusy>,
) -> Result<(), String> {
    use std::sync::atomic::Ordering;
    use tauri::Emitter;
    unlocked(&lk)?;
    if !speech_chosen(&app)? {
        return Err("Turn on Samantha's speech engine in Optional installs first.".into());
    }
    let p = speech::pins();
    let want = speech::files(&p)?.clone();
    if busy.swap(true, Ordering::SeqCst) {
        return Err("The speech engine is already installing.".into());
    }
    let say = |step: &str, pct: Option<u8>, done: bool, error: Option<String>| {
        let _ = app.emit(
            "speech-progress",
            install::Progress {
                id: "speech".into(),
                step: step.into(),
                pct,
                done,
                error,
            },
        );
    };
    let root = speech_root(&app)?;
    let part = root.join(format!("{}.part", p.version));
    let result = async {
        let _ = std::fs::remove_dir_all(&part);
        std::fs::create_dir_all(part.join("_dl")).map_err(|e| format!("cannot make the speech folder: {e}"))?;
        let client = speech::client()?;
        let total = speech::download_size(&p).max(1);
        let mut got = 0u64;
        let mut last_pct = 255u8;
        for src in &p.sources {
            let dl = part.join("_dl").join(&src.id);
            speech::fetch(&client, src, &dl, |n| {
                got += n;
                let pct = ((got * 100) / total).min(99) as u8;
                if pct != last_pct {
                    last_pct = pct;
                    say(
                        &format!("Downloading {} of {} MB", got / 1_000_000, total / 1_000_000),
                        Some(pct),
                        false,
                        None,
                    );
                }
            })
            .await?;
            say(&format!("Checked {}", src.id), Some(last_pct), false, None);
            let (s2, d2, w2, part2) = (src.id.clone(), dl.clone(), want.clone(), part.clone());
            let pins2 = speech::pins();
            tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
                let src = pins2.sources.iter().find(|x| x.id == s2).ok_or("lost a source")?;
                speech::extract(src, &d2, &part2, &w2)?;
                let _ = std::fs::remove_file(&d2);
                Ok(())
            })
            .await
            .map_err(|e| format!("the install stopped: {e}"))??;
        }
        say("Checking every file", Some(99), false, None);
        let (r2, part2) = (root.clone(), part.clone());
        tauri::async_runtime::spawn_blocking(move || speech::finish(&r2, &part2, &speech::pins()))
            .await
            .map_err(|e| format!("the install stopped: {e}"))??;
        Ok::<(), String>(())
    }
    .await;
    busy.store(false, Ordering::SeqCst);
    match result {
        Ok(()) => {
            say("Installed", Some(100), true, None);
            Ok(())
        }
        Err(e) => {
            let _ = std::fs::remove_dir_all(&part);
            say("Not installed", None, true, Some(e.clone()));
            Err(e)
        }
    }
}

// RUST AND CARGO (rustup.rs).
pub(crate) static RUST_BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[derive(Serialize)]
pub(crate) struct RustInfo {
    offered: bool,
    bundled: bool,
    installed: Option<String>,
    installing: bool,
    rustup: &'static str,
    msvc: bool,
}

/// Whether Rust and Cargo can be installed here, whether they are, and which version.
#[tauri::command]
pub(crate) async fn rust_status(app: tauri::AppHandle) -> Result<RustInfo, String> {
    let res = app
        .path()
        .resource_dir()
        .map_err(|e| format!("cannot find the app's resources: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || RustInfo {
        offered: rustup::offered(),
        bundled: rustup::bundled(&res).is_file(),
        installed: rustup::cargo_version(),
        installing: RUST_BUSY.load(std::sync::atomic::Ordering::SeqCst),
        rustup: rustup::VERSION,
        msvc: rustup::offered() && rustup::has_msvc(),
    })
    .await
    .map_err(|e| format!("the check stopped: {e}"))
}

/// Runs one fixed program with fixed arguments, sending each output line to the window as `rust-progress`.
pub(crate) fn rust_run(app: &tauri::AppHandle, program: &std::path::Path, args: &[&str]) -> Result<(), String> {
    use std::io::{BufRead, Read};
    use tauri::Emitter;
    let mut c = std::process::Command::new(program);
    c.args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    rustup::hide(&mut c);
    let mut child = c.spawn().map_err(|e| format!("cannot start the Rust installer: {e}"))?;
    let err = child.stderr.take();
    let app2 = app.clone();
    // rustup writes its progress to stderr, with carriage returns for its bars: read it in pieces, not lines.
    let t = std::thread::spawn(move || {
        let Some(mut e) = err else { return String::new() };
        let mut buf = [0u8; 4096];
        let mut tail = String::new();
        let mut last = String::new();
        while let Ok(n) = e.read(&mut buf) {
            if n == 0 {
                break;
            }
            tail.push_str(&String::from_utf8_lossy(&buf[..n]));
            while let Some(i) = tail.find('\n') {
                let one: String = tail.drain(..=i).collect();
                if let Some(l) = rustup::line(&one) {
                    last = l.clone();
                    let _ = app2.emit(
                        "rust-progress",
                        install::Progress {
                            id: "rust".into(),
                            step: l,
                            pct: None,
                            done: false,
                            error: None,
                        },
                    );
                }
            }
            if tail.len() > 2048 {
                if let Some(l) = rustup::line(&tail) {
                    let _ = app2.emit(
                        "rust-progress",
                        install::Progress {
                            id: "rust".into(),
                            step: l,
                            pct: None,
                            done: false,
                            error: None,
                        },
                    );
                }
                tail.clear();
            }
        }
        last
    });
    if let Some(out) = child.stdout.take() {
        for l in std::io::BufReader::new(out).lines().map_while(Result::ok) {
            if let Some(l) = rustup::line(&l) {
                let _ = app.emit(
                    "rust-progress",
                    install::Progress {
                        id: "rust".into(),
                        step: l,
                        pct: None,
                        done: false,
                        error: None,
                    },
                );
            }
        }
    }
    let status = child.wait().map_err(|e| format!("the Rust installer stopped: {e}"))?;
    let last = t.join().unwrap_or_default();
    if status.success() {
        Ok(())
    } else {
        Err(format!("the Rust installer ended with {status}: {last}"))
    }
}

/// One tap: checks the bundled rustup-init against its pinned SHA-256, runs it with fixed arguments (stable, minimal
/// plus rustfmt and clippy, no prompt) and checks `cargo --version` after. Takes nothing from the page.
#[tauri::command]
pub(crate) async fn rust_install(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<String, String> {
    use std::sync::atomic::Ordering;
    use tauri::Emitter;
    unlocked(&lk)?;
    if !rustup::offered() {
        return Err("The bundled Rust installer is for Windows on x64.".into());
    }
    if RUST_BUSY.swap(true, Ordering::SeqCst) {
        return Err("Rust is already installing.".into());
    }
    let say = |step: &str, done: bool, error: Option<String>| {
        let _ = app.emit(
            "rust-progress",
            install::Progress {
                id: "rust".into(),
                step: step.into(),
                pct: None,
                done,
                error,
            },
        );
    };
    let res = app
        .path()
        .resource_dir()
        .map_err(|e| format!("cannot find the app's resources: {e}"));
    let app2 = app.clone();
    let result = async {
        let exe = rustup::bundled(&res?);
        say("Checking the bundled installer", false, None);
        let exe2 = exe.clone();
        tauri::async_runtime::spawn_blocking(move || rustup::check(&exe2, rustup::WIN_SHA256))
            .await
            .map_err(|e| format!("the check stopped: {e}"))??;
        tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
            let msvc = rustup::has_msvc();
            rust_run(&app2, &exe, &rustup::args(msvc))?;
            rustup::cargo_version().ok_or_else(|| "rustup finished but cargo was not found in .cargo\\bin".to_string())
        })
        .await
        .map_err(|e| format!("the install stopped: {e}"))?
    }
    .await;
    RUST_BUSY.store(false, Ordering::SeqCst);
    match result {
        Ok(v) => {
            say(&format!("Installed: {v}"), true, None);
            health_note(
                &app,
                "updates",
                &format!("Rust installed by the bundled rustup {}: {v}", rustup::VERSION),
            );
            Ok(v)
        }
        Err(e) => {
            say("Not installed", true, Some(e.clone()));
            Err(e)
        }
    }
}

/// Brings Rust and Cargo up to the newest stable (`rustup update stable`, fixed), with the same progress events.
#[tauri::command]
pub(crate) async fn rust_update(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<String, String> {
    use std::sync::atomic::Ordering;
    use tauri::Emitter;
    unlocked(&lk)?;
    let Some(home) = rustup::cargo_home() else {
        return Err("Cargo's home folder was not found.".into());
    };
    let prog = home
        .join("bin")
        .join(if cfg!(windows) { "rustup.exe" } else { "rustup" });
    if !prog.is_file() {
        return Err("Rust was not installed by rustup here; install it from Settings first.".into());
    }
    if RUST_BUSY.swap(true, Ordering::SeqCst) {
        return Err("Rust is already installing.".into());
    }
    let app2 = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        rust_run(&app2, &prog, &["update", "stable"])?;
        rustup::cargo_version().ok_or_else(|| "cargo was not found after the update".to_string())
    })
    .await
    .map_err(|e| format!("the update stopped: {e}"))
    .and_then(|r| r);
    RUST_BUSY.store(false, Ordering::SeqCst);
    let say = |step: &str, error: Option<String>| {
        let _ = app.emit(
            "rust-progress",
            install::Progress {
                id: "rust".into(),
                step: step.into(),
                pct: None,
                done: true,
                error,
            },
        );
    };
    match result {
        Ok(v) => {
            say(&format!("Up to date: {v}"), None);
            health_note(&app, "updates", &format!("Rust updated: {v}"));
            Ok(v)
        }
        Err(e) => {
            say("Not updated", Some(e.clone()));
            Err(e)
        }
    }
}

/// Stops the engine and deletes the installed speech folder. Takes nothing.
#[tauri::command]
pub(crate) fn speech_remove(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    st: tauri::State<'_, SpeechState>,
    busy: tauri::State<'_, SpeechBusy>,
) -> Result<(), String> {
    unlocked(&lk)?;
    if busy.load(std::sync::atomic::Ordering::SeqCst) {
        return Err("Wait for the install to finish.".into());
    }
    if let Ok(mut g) = st.lock() {
        g.engine = None;
        g.checked = false;
    }
    let root = speech_root(&app)?;
    if root.exists() {
        std::fs::remove_dir_all(&root).map_err(|e| format!("cannot remove the speech engine: {e}"))?;
    }
    Ok(())
}

/// Samantha says one text (up to 600 characters) and the window gets a WAV back. The engine starts on first use
/// (after every installed file is checked once in this run) and stops after 10 minutes with nothing said.
#[tauri::command]
pub(crate) async fn speech_say(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    st: tauri::State<'_, SpeechState>,
    text: String,
) -> Result<tauri::ipc::Response, String> {
    unlocked(&lk)?;
    let text = speech::clean_text(&text)?;
    if !speech_chosen(&app)? {
        return Err("Samantha's speech engine is off.".into());
    }
    let root = speech_root(&app)?;
    if !speech::installed(&root) {
        return Err("Samantha's speech engine is not installed.".into());
    }
    let node = engine::node_path()?;
    let st = st.inner().clone();
    let app2 = app.clone();
    let pcm = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let mut g = st.lock().map_err(|_| "speech state is broken")?;
        let p = speech::pins();
        let dir = speech::version_dir(&root, &p);
        if !g.checked {
            speech::verify(&dir, speech::files(&p)?)?;
            g.checked = true;
        }
        let died = g.engine.as_mut().is_some_and(|e| !e.alive());
        if died {
            g.engine = None;
        }
        if g.engine.is_none() {
            g.engine = Some(speech::Engine::start(&node, &dir)?);
        }
        if died {
            health_note(&app2, "speech", "had stopped; started again");
        }
        let r = g.engine.as_mut().ok_or("the speech engine did not start")?.say(&text);
        if r.is_err() {
            g.engine = None;
        }
        r
    })
    .await
    .map_err(|e| format!("the speech engine stopped: {e}"))??;
    Ok(tauri::ipc::Response::new(speech::wav(&pcm)))
}

// ---- contracts, the communication board and the needs-you flags (comms.rs) ----

/// How often the needs watcher counts.
pub(crate) const NEEDS_EVERY: std::time::Duration = std::time::Duration::from_secs(30);

/// What needs the operator, by mission id: (open contracts, board items waiting on them). Kept by the needs watcher.
pub(crate) type NeedsState = std::sync::Arc<std::sync::Mutex<std::collections::BTreeMap<String, (usize, usize)>>>;

/// Now, in milliseconds since 1970.
pub(crate) fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// A short random id for a contract.
pub(crate) fn new_id() -> Result<String, String> {
    let mut b = [0u8; 6];
    getrandom::fill(&mut b).map_err(|e| format!("no secure random numbers: {e}"))?;
    Ok(format!("c{}", b.iter().map(|x| format!("{x:02x}")).collect::<String>()))
}

/// The folder of a mission of this workspace, by its checked id.
pub(crate) fn mission_dir(app: &tauri::AppHandle, id: &str) -> Result<PathBuf, String> {
    let ws = workspace::Workspace::open(&chosen_root(app)?)?;
    missions::dir_of(&ws, id)
}

/// Counts what needs the operator in every mission, keeps it for the flags, and says which missions went up.
pub(crate) fn needs_scan(app: &tauri::AppHandle) -> Vec<(String, usize)> {
    let Some(ns) = app.try_state::<NeedsState>() else {
        return vec![];
    };
    let Ok(root) = chosen_root(app) else { return vec![] };
    let Ok(ws) = workspace::Workspace::open(&root) else {
        return vec![];
    };
    let Ok(cards) = missions::cards(&ws) else { return vec![] };
    let t = now_ms();
    let mut fresh = std::collections::BTreeMap::new();
    for c in cards {
        if let Ok(d) = missions::dir_of(&ws, &c.id) {
            fresh.insert(c.id.clone(), comms::needs(&d, t));
        }
    }
    let Ok(mut g) = ns.lock() else { return vec![] };
    let names: std::collections::BTreeMap<String, String> = missions::cards(&ws)
        .unwrap_or_default()
        .into_iter()
        .map(|c| (c.id, c.name))
        .collect();
    let went_up = fresh
        .iter()
        .filter(|(id, n)| {
            let before = g.get(*id).map(|b| b.0 + b.1).unwrap_or(0);
            n.0 + n.1 > before
        })
        .map(|(id, n)| (names.get(id).cloned().unwrap_or_else(|| id.clone()), n.0 + n.1))
        .collect();
    *g = fresh;
    went_up
}

/// Is the main window in front of the operator? Minimized, hidden or not focused means no.
pub(crate) fn app_in_front(app: &tauri::AppHandle) -> bool {
    app.get_webview_window("main")
        .map(|w| {
            w.is_focused().unwrap_or(false) && !w.is_minimized().unwrap_or(false) && w.is_visible().unwrap_or(true)
        })
        .unwrap_or(false)
}

/// Sends a Windows notification for each mission whose needs went up, unless the app is in front or the user turned
/// them off. It names the mission and a count only: never a contract's words, a key or a path.
pub(crate) fn needs_notify(app: &tauri::AppHandle, went_up: &[(String, usize)]) {
    use tauri_plugin_notification::NotificationExt;
    if went_up.is_empty() || app_in_front(app) {
        return;
    }
    if settings_file(app)
        .map(|f| place::read(&f).notify == Some(false))
        .unwrap_or(false)
    {
        return;
    }
    for (name, n) in went_up.iter().take(3) {
        let body = format!(
            "{} thing{} on {} need{} you.",
            n,
            if *n == 1 { "" } else { "s" },
            comms::text(name, 60),
            if *n == 1 { "s" } else { "" }
        );
        if let Err(e) = app
            .notification()
            .builder()
            .title("DreamSuite needs you")
            .body(body)
            .show()
        {
            health_note(app, "notify", &format!("a notification did not show: {e}"));
        }
    }
}

#[derive(Serialize)]
pub(crate) struct NeedsView {
    by_mission: std::collections::BTreeMap<String, (usize, usize)>,
    total: usize,
    notify: bool,
}

/// The needs-you counts for the flags (nav, Missions tabs, each bay), with no argument.
#[tauri::command]
pub(crate) fn needs_view(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    ns: tauri::State<'_, NeedsState>,
) -> Result<NeedsView, String> {
    unlocked(&lk)?;
    let by_mission = ns
        .lock()
        .map_err(|_| "the needs count stopped after an error".to_string())?
        .clone();
    let total = by_mission.values().map(|v| v.0 + v.1).sum();
    Ok(NeedsView {
        by_mission,
        total,
        notify: place::read(&settings_file(&app)?).notify != Some(false),
    })
}

/// Turns the Windows notifications on or off.
#[tauri::command]
pub(crate) fn notify_set(app: tauri::AppHandle, lk: tauri::State<'_, LockState>, on: bool) -> Result<(), String> {
    unlocked(&lk)?;
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    st.notify = Some(on);
    place::write(&f, &st)?;
    health_note(
        &app,
        "notify",
        if on {
            "notifications turned on"
        } else {
            "notifications turned off"
        },
    );
    Ok(())
}

/// A mission's contracts, oldest first.
#[tauri::command]
pub(crate) async fn contract_list(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<Vec<comms::Contract>, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || comms::list(&mission_dir(&app, &id)?))
        .await
        .map_err(|e| format!("the contracts read stopped: {e}"))?
}

/// Writes a new contract on a mission, behind a 2FA Auth Code (once the vault exists).
#[tauri::command]
pub(crate) async fn contract_add(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    draft: comms::Draft,
    code: String,
) -> Result<Vec<comms::Contract>, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "contract_add")
        } else {
            Ok(())
        }
    })
    .await?;
    let out = tauri::async_runtime::spawn_blocking(move || {
        let d = mission_dir(&app, &id)?;
        let r = comms::add(&d, &draft, &comms::iso(now_ms()), &new_id()?);
        let _ = needs_scan(&app);
        r
    })
    .await
    .map_err(|e| format!("the contract save stopped: {e}"))?;
    out
}

/// The operator's answer on a contract (agreed, done, dropped or needs-you again), behind a 2FA Auth Code.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // a window command: each state it reads is an argument
pub(crate) async fn contract_act(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    contract: String,
    to: String,
    words: String,
    code: String,
) -> Result<Vec<comms::Contract>, String> {
    unlocked(&lk)?;
    if to == "prepare-remote" {
        vault_job(v, move |v| v.step_up_as(&code, "prepare_remote")).await?;
        unlocked(&lk)?;
        return commands::contract_review::prepare(&app, &id, &contract, &words);
    }
    if to == "admin-review" || to == "admin-check" {
        vault_job(v, move |v| v.step_up_as(&code, "contract_review")).await?;
        unlocked(&lk)?;
        return commands::contract_review::queue(&app, &id, &contract, &words, to == "admin-check");
    }
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "contract_act")
        } else {
            Ok(())
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        let r = comms::act(&mission_dir(&app, &id)?, &contract, &to, &words, &comms::iso(now_ms()));
        let _ = needs_scan(&app);
        r
    })
    .await
    .map_err(|e| format!("the contract answer stopped: {e}"))?
}

/// A mission's rule notes (the Rules studio), oldest first.
#[tauri::command]
pub(crate) async fn rule_note_list(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<Vec<rulenotes::Note>, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || rulenotes::list(&mission_dir(&app, &id)?))
        .await
        .map_err(|e| format!("the rule notes read stopped: {e}"))?
}

/// Writes a rule note (feedback for the AI, or a change) on a mission, behind a 2FA Auth Code once the vault exists.
/// The rule id is checked against the checked kit's own rules first; a loosen waits on the operator's approval.
#[tauri::command]
pub(crate) async fn rule_note_add(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    draft: rulenotes::Draft,
    code: String,
) -> Result<Vec<rulenotes::Note>, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "rule_note_add")
        } else {
            Ok(())
        }
    })
    .await?;
    let kit = kit_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let rules = rules::read(&kit)?;
        let title = rules
            .areas
            .iter()
            .flat_map(|a| a.rules.iter())
            .find(|r| r.id == draft.rule.trim())
            .map(|r| r.title.clone());
        rulenotes::add(
            &mission_dir(&app, &id)?,
            &draft,
            title.as_deref(),
            &comms::iso(now_ms()),
            &new_id()?,
        )
    })
    .await
    .map_err(|e| format!("the rule note save stopped: {e}"))?
}

/// The operator's answer on a rule note (approved, applied, dropped or open again), behind a 2FA Auth Code.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // a window command: each state it reads is an argument
pub(crate) async fn rule_note_act(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    note: String,
    to: String,
    words: String,
    code: String,
) -> Result<Vec<rulenotes::Note>, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "rule_note_act")
        } else {
            Ok(())
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        rulenotes::act(&mission_dir(&app, &id)?, &note, &to, &words, &comms::iso(now_ms()))
    })
    .await
    .map_err(|e| format!("the rule note answer stopped: {e}"))?
}

/// A mission's communication board: the kit Admin's Team board, read only, with summary bullets.
#[tauri::command]
pub(crate) async fn comms_view(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<comms::Board, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || comms::board(&mission_dir(&app, &id)?, now_ms()))
        .await
        .map_err(|e| format!("the board read stopped: {e}"))?
}

/// Read a page of open pull requests only for the boarded Mission. Keep the vault token and response bodies native.
#[tauri::command]
pub(crate) async fn carrier_pulls(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
    page: u16,
) -> Result<Vec<serde_json::Value>, String> {
    unlocked(&lk)?;
    if on_board()? != id || page == 0 {
        return Err("Choose the active Mission first.".into());
    }
    let repo = missions::card_at(&mission_dir(&app, &id)?)
        .and_then(|c| c.repo)
        .and_then(|r| missions::repo_of(&r))
        .ok_or("Link this Mission to GitHub in Bays first.")?;
    let mut request = updates::client()?.get(format!(
        "https://api.github.com/repos/{repo}/pulls?state=open&per_page=50&page={page}"
    ));
    if let Some(key) = app
        .state::<VaultState>()
        .lock()
        .ok()
        .and_then(|mut v| v.with_key("GITHUB_TOKEN", |k| zeroize::Zeroizing::new(k.to_string())))
    {
        request = request.bearer_auth(key.as_str());
    }
    let response = request
        .send()
        .await
        .map_err(|_| "Could not reach GitHub. Check the connection and retry.")?;
    if !response.status().is_success() {
        return Err(format!(
            "GitHub returned {}. Check the repository link and pull request read access in the vault.",
            response.status()
        ));
    }
    let bytes = response.bytes().await.map_err(|_| "Could not read GitHub's answer.")?;
    #[derive(serde::Deserialize)]
    struct Pull {
        number: u32,
        title: String,
        draft: Option<bool>,
    }
    let list: Vec<Pull> = serde_json::from_slice(&bytes).map_err(|_| "Unexpected pull request list.")?;
    unlocked(&lk)?;
    if on_board()? != id {
        return Err("Mission changed. Reload pull requests.".into());
    }
    Ok(list
        .into_iter()
        .take(50)
        .map(|p| serde_json::json!({"number":p.number,"title":p.title,"draft":p.draft.unwrap_or(false)}))
        .collect())
}

/// Plans, verifies or names a carrier for a mission's pull requests with the mission's own kit (P-43). Reads git only.
#[tauri::command]
pub(crate) async fn carrier_run(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
    ask: engine::CarrierAsk,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    ask.args()?;
    tauri::async_runtime::spawn_blocking(move || engine::carrier(&engine::node_path()?, &mission_dir(&app, &id)?, &ask))
        .await
        .map_err(|e| format!("the carrier step stopped: {e}"))?
}

//! Several devices, one Admin: this DreamSuite dials out to the owner's web Admin and keeps asking it for jobs; nothing
//! on the internet can call in. A job runs only after this vault takes the 2FA Auth Code the owner typed on the web for
//! this device, and only from the fixed list in link::JOBS.
//! Flow: link_pair joins with a pairing code; the link loop signs each request with this device's key and runs the jobs
//! it is given; link_forget ends the link.
//! Works with: lib.rs (shared helpers), link.rs, ui/link.js and ui/app-vault.js (the pages), web/server/lib/link.mjs.

use crate::*;

// SEVERAL DEVICES, ONE ADMIN (link.rs). This DreamSuite dials out to the owner's web Admin and keeps asking it for
// jobs; nothing on the internet can call in. A job runs only after this vault takes the 2FA Auth Code the owner typed
// on the web for this device, and only from the fixed list in link::JOBS (the app's own key actions).

/// What the link is doing now, for the Admin card: on or off, when it last got through, the last problem, results
/// waiting to be sent, and the last jobs it ran.
#[derive(Default)]
pub(crate) struct LinkLive {
    pub(crate) intake: Option<commands::intake::Pending>,
    /// Receipt for a successful sync, including solo accounts without rules.
    pub(crate) synced: Option<(String, String, String, std::time::Instant)>,
    pub(crate) context: Option<(String, String, String, std::time::Instant)>,
    pub(crate) runner_allowed: bool,
    pub(crate) stamp: (String, String),
    pub(crate) policy: Option<(String, std::time::Instant, bool, bool, String)>,
    online: bool,
    last_ok: u64,
    error: String,
    outbox: Vec<link::Done>,
    recent: Vec<serde_json::Value>,
    pub(crate) briefs_out: Vec<serde_json::Value>,
    waiting: link::Waiting,
    /// The AI review asks the web last sent for the open Mission, for the review_asks tool.
    pub(crate) review_asks: Vec<link::ReviewAsk>,
    /// Agent answers to review asks waiting for the next sync (at most three).
    pub(crate) reviews_out: Vec<serde_json::Value>,
    /// Stories agents suggested, waiting for the next sync (at most three).
    pub(crate) stories_out: Vec<serde_json::Value>,
    /// The open Mission's gate counts and when they were read (read again at most every 10 minutes).
    gate: Option<link::Gate>,
    gate_at: u64,
    /// The Mission card those counts belong to (a Mission switch reads them again at once).
    gate_card: String,
    /// Last Section 508 evidence confirmed by the paired Admin.
    pub(crate) s508_waiting: String,
    pub(crate) s508_retry: u64,
    pub(crate) s508_sent: String,
}

/// How often the link reads the open Mission's gate counts again, in seconds (the engine call is not free).
const GATE_EVERY: u64 = 600;

/// The open Mission's gate counts from the engine's Home summary, or None when the kit, the engine or the run log
/// cannot be read.
fn gate_report(app: &tauri::AppHandle) -> Option<link::Gate> {
    let kit = kit_dir(app).ok()?;
    let root = chosen_root(app).ok()?;
    let node = engine::node_path().ok()?;
    let ws = workspace::Workspace::open(&root).ok()?;
    let dir = ws.project().ok()?;
    let mut counts = link::gate_from_home(&engine::home_view(&node, &kit, &ws).ok()?).unwrap_or_default();
    counts.validation = commands::validation::rollup(&dir);
    (ws.project().ok()? == dir).then_some(counts)
}
pub(crate) type LinkState = std::sync::Arc<std::sync::Mutex<LinkLive>>;

/// The app's data folder (where web-link.json lives).
pub(crate) fn data_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

/// The link as the Admin card shows it. No argument.
#[tauri::command]
pub(crate) fn link_status(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let cfg = link::read(&data_dir(&app)?);
    let live = app.state::<LinkState>();
    let l = live.lock().map_err(|_| "the link is busy".to_string())?;
    Ok(serde_json::json!({
        "linked": cfg.is_some(),
        "origin": cfg.as_ref().map(|c| c.origin.clone()),
        "name": cfg.as_ref().map(|c| c.name.clone()),
        "online": cfg.is_some() && l.online,
        "last_ok": l.last_ok,
        "reportPending": !l.s508_waiting.is_empty(),
        "error": l.error,
        "recent": l.recent,
        "jobs": link::JOBS,
        "waiting": if cfg.is_some() { l.waiting.clone() } else { link::Waiting::default() },
    }))
}

/// Opens Flight Deck on the linked web Admin in the browser, where everything that waits is answered. No argument:
/// the address is this device's own link (checked again here), never one the web sent.
#[tauri::command]
pub(crate) fn link_admin_open(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let cfg = link::read(&data_dir(&app)?).ok_or("This PC is not linked to a web Admin.")?;
    let origin = watch::web_origin(&cfg.origin)?;
    app.opener()
        .open_url(
            format!("{}/web/flight.html", origin.trim_end_matches('/')),
            None::<&str>,
        )
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// Links this DreamSuite to a web Admin: its address, a name for this device, the pairing code from the web's Devices
/// page and this vault's fresh 2FA Auth Code. Makes this device's signing key, keeps it in the vault, and sends only
/// the public half, signed. Nothing else leaves the PC.
#[tauri::command]
pub(crate) async fn link_pair(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    address: String,
    pair_code: String,
    name: String,
    code: String,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    let origin = watch::web_origin(&address)?;
    let name = link::device_name(&name)?;
    let pair = link::pair_key(&pair_code)?;
    let dir = data_dir(&app)?;
    if let Some(c) = link::read(&dir) {
        return Err(format!(
            "This DreamSuite is already linked to {} as {}. Unlink it first.",
            c.origin, c.name
        ));
    }
    app.state::<VaultState>()
        .lock()
        .map_err(|_| "the vault is busy".to_string())?
        .step_up_as(&code, "link_pair")?;
    let seed = zeroize::Zeroizing::new(link::new_seed()?);
    let p = link::pair(&link::client()?, &origin, &pair, &name, &seed).await?;
    app.state::<VaultState>()
        .lock()
        .map_err(|_| "the vault is busy".to_string())?
        .put_made(link::KEY_NAME, &hex::encode(seed.as_ref()))?;
    link::write(
        &dir,
        &link::Cfg {
            origin,
            device: p.device,
            name: p.name,
            seq: 0,
        },
    )?;
    if let Ok(mut l) = app.state::<LinkState>().lock() {
        *l = LinkLive::default();
    }
    commands::memory_policy::load(&app);
    link_status(app)
}

/// Unlinks this DreamSuite from its web Admin with a fresh 2FA Auth Code: tells the web (if it can be reached), then
/// removes the signing key from the vault and the link file. Pairing again needs a new code.
#[tauri::command]
pub(crate) async fn link_forget(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    code: String,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    let dir = data_dir(&app)?;
    let Some(mut cfg) = link::read(&dir) else {
        return link_status(app);
    };
    app.state::<VaultState>()
        .lock()
        .map_err(|_| "the vault is busy".to_string())?
        .step_up_as(&code, "link_forget")?;
    let seed = app
        .state::<VaultState>()
        .lock()
        .ok()
        .and_then(|mut v| v.with_key(link::KEY_NAME, |h| link::seed_from_hex(h).ok()).flatten());
    if let (Some(seed), Ok(c)) = (seed, link::client()) {
        let _ = link::call::<serde_json::Value>(&c, &mut cfg, &seed, "/api/link/unlink", &serde_json::json!({})).await;
    }
    app.state::<VaultState>()
        .lock()
        .map_err(|_| "the vault is busy".to_string())?
        .drop_made(link::KEY_NAME)?;
    link::remove(&dir);
    if let Ok(mut l) = app.state::<LinkState>().lock() {
        *l = LinkLive::default();
    }
    commands::memory_policy::load(&app);
    link_status(app)
}

/// What this device tells its web Admin: version, system, the Mission on board, the Missions' names, vault and lock.
pub(crate) fn link_info(app: &tauri::AppHandle) -> (link::Info, String) {
    let mut i = link::Info {
        app: app.package_info().version.to_string(),
        os: std::env::consts::OS.into(),
        vault: true,
        ..Default::default()
    };
    let mut card = String::new();
    if let (Ok(file), Ok(root)) = (settings_file(app), chosen_root(app)) {
        let st = place::read(&file);
        if let Ok(ws) = workspace::Workspace::open(&root) {
            if let Ok(l) = missions::list(&ws, st.mission.as_deref()) {
                let ordinary = |m: &missions::Card| {
                    ws.resolve(&format!("projects/{}", m.id))
                        .is_ok_and(|dir| commands::prototype::ordinary(app, &dir).is_ok())
                };
                i.missions = l
                    .missions
                    .iter()
                    .filter(|m| ordinary(&m.card))
                    .take(50)
                    .map(|m| m.card.name.clone())
                    .collect();
                if let Some(m) = l
                    .current
                    .as_ref()
                    .and_then(|id| l.missions.iter().find(|m| &m.card.id == id))
                {
                    if !ordinary(&m.card) {
                        return (i, card);
                    }
                    i.mission = m.card.name.clone();
                    card = m.card.id.clone();
                    // Who's on what: the open branch, commits on no remote, on GitHub or not. Names and counts only.
                    if let Ok(dir) = ws.resolve(&format!("projects/{}", m.card.id)) {
                        i.work = keyhand::branch_report(&dir).map(|(branch, ahead, pushed)| link::Work {
                            branch,
                            ahead,
                            pushed,
                        });
                    }
                }
            }
        }
    }
    (i, card)
}

/// Runs one job the web handed over: on the list, this vault takes the code, then the app's own key action runs.
pub(crate) fn link_job(app: &tauri::AppHandle, j: &link::Job) -> link::Done {
    let no = |t: String| link::Done {
        job: j.id.clone(),
        ok: false,
        text: t,
    };
    if !link::JOBS.contains(&j.action.as_str()) {
        return no("This DreamSuite does not take that job from the web.".into());
    }
    if app.state::<LockState>().lock().map(|l| l.is_locked()).unwrap_or(true) {
        return no("The app on this device is locked. Open it, then ask again.".into());
    }
    let what = format!("web_job_{}", j.action);
    if let Err(e) = app
        .state::<VaultState>()
        .lock()
        .map_err(|_| "the vault is busy".to_string())
        .and_then(|mut v| v.step_up_as(&j.code, &what))
    {
        return no(format!("This device's vault did not take that 2FA Auth Code: {e}"));
    }
    if j.action == "restart_runner" {
        return match commands::remote_runner::start(app) {
            Ok(text) => link::Done {
                job: j.id.clone(),
                ok: true,
                text,
            },
            Err(e) => no(e),
        };
    }
    let Some(a) = keyhand::action(&j.action) else {
        return no("This DreamSuite does not know that job.".into());
    };
    let ctx = match key_ctx(app) {
        Ok(c) => c,
        Err(e) => return no(e),
    };
    let r = key_execute(app, "web", a, &ctx);
    link::Done {
        job: j.id.clone(),
        ok: r.ok,
        text: r.text.chars().take(2000).collect(),
    }
}

/// Export only fixed server choices from the unlocked Mission plan.
fn server_choices(app: &tauri::AppHandle, card: &str) -> Option<serde_json::Value> {
    let dir = mission_dir(app, card).ok()?;
    let state = app.state::<VaultState>();
    let mut vault = vault_lock(&state).ok()?;
    let raw = vault.read_intake(&dir.to_string_lossy())?;
    let plan: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let mut hosts = serde_json::Map::new();
    for k in ["devHost", "prodHost"] {
        if matches!(plan[k].as_str(), Some("aws" | "azure" | "render")) {
            hosts.insert(k.to_owned(), plan[k].clone());
        }
    }
    if hosts.is_empty() {
        None
    } else {
        Some(hosts.into())
    }
}

/// The link's loop, from launch to exit: while linked, unlocked and with the vault open it syncs with the web Admin
/// (the web holds each sync up to 20 seconds), runs the jobs it hands over and sends their results on the next sync.
/// Problems wait 5 seconds, doubling to a minute. Locked or vault closed: the link pauses and says so.
pub(crate) async fn link_loop(app: tauri::AppHandle) {
    let mut tools = commands::toolsets::Monitor::default();
    let mut receipt = (String::new(), String::new(), String::new());
    let mut applied = (String::new(), String::new());
    let mut ticket: Option<commands::managed::Ticket> = None;
    let mut poll_at = 0;
    let mut pause = 5u64;
    let client = loop {
        match link::hybrid_client() {
            Ok(c) => break c,
            Err(e) => {
                health_note(&app, "link", &e);
                tokio_sleep(pause).await;
                pause = (pause * 2).min(60);
            }
        }
    };
    loop {
        let say = |online: bool, err: &str| {
            if let Ok(mut l) = app.state::<LinkState>().lock() {
                l.online = online;
                l.error = err.to_string();
                if online {
                    l.last_ok = link::now();
                }
            }
        };
        let Ok(dir) = data_dir(&app) else {
            tokio_sleep(30).await;
            continue;
        };
        let Some(mut cfg) = link::read(&dir) else {
            say(false, "");
            tokio_sleep(5).await;
            continue;
        };
        let locked = app.state::<LockState>().lock().map(|l| l.is_locked()).unwrap_or(true);
        let seed = if locked {
            None
        } else {
            app.state::<VaultState>()
                .lock()
                .ok()
                .and_then(|mut v| v.with_key(link::KEY_NAME, |h| link::seed_from_hex(h).ok()).flatten())
        };
        if !commands::managed::enabled(&app) || ticket.as_ref().is_some_and(|t| !t.matches(&cfg)) {
            ticket = None;
        }
        let Some(seed) = seed.map(zeroize::Zeroizing::new) else {
            commands::contract_review::remote(&app, &client, &mut cfg, None).await;
            if locked && link::now() >= poll_at {
                poll_at = link::now() + 90;
                if let Some(t) = &ticket {
                    if let Some(expected) = t.approved(&app).await {
                        if let Err(e) = approved_update(&app, false, true, Some((t, &expected))).await {
                            health_note(&app, "updates", &e);
                        }
                    }
                }
            }
            say(
                false,
                "Paused: open the app and the key vault on this device to keep it linked.",
            );
            tokio_sleep(10).await;
            continue;
        };
        let a2 = app.clone();
        let (mut info, card) = tauri::async_runtime::spawn_blocking(move || link_info(&a2))
            .await
            .unwrap_or_default();
        // The gate counts, read again at most every 10 minutes and sent with every sync in between.
        let stale = app
            .state::<LinkState>()
            .lock()
            .map(|l| l.gate_card != card || link::now().saturating_sub(l.gate_at) >= GATE_EVERY)
            .unwrap_or(false);
        if stale {
            let a3 = app.clone();
            let g = tauri::async_runtime::spawn_blocking(move || gate_report(&a3))
                .await
                .unwrap_or(None);
            if let Ok(mut l) = app.state::<LinkState>().lock() {
                l.gate = g.filter(|_| workspace::mission().as_deref() == Some(card.as_str()));
                l.gate_at = link::now();
                l.gate_card = card.clone();
            }
        }
        info.gate = app
            .state::<LinkState>()
            .lock()
            .ok()
            .filter(|l| l.gate_card == card && !card.is_empty())
            .and_then(|l| l.gate.clone());
        let outbox: Vec<link::Done> = app
            .state::<LinkState>()
            .lock()
            .map(|l| l.outbox.clone())
            .unwrap_or_default();
        // One brief suggestion a sync, for the Mission it was made in; the brief version this device already holds.
        let sending: Vec<serde_json::Value> = app
            .state::<LinkState>()
            .lock()
            .map(|l| l.briefs_out.iter().take(1).cloned().collect())
            .unwrap_or_default();
        // Up to three AI review answers and three suggested stories a sync (the web takes no more).
        let (answers, stories): (Vec<serde_json::Value>, Vec<serde_json::Value>) = app
            .state::<LinkState>()
            .lock()
            .map(|l| {
                (
                    l.reviews_out.iter().take(3).cloned().collect(),
                    l.stories_out.iter().take(3).cloned().collect(),
                )
            })
            .unwrap_or_default();
        let have = link::brief_read(&dir, &card).map(|b| b.version).unwrap_or_default();
        // Bind the receipt to this pairing and Mission. Back off when Admin cannot confirm it.
        let (a4, c4) = (app.clone(), card.clone());
        let s5 = tauri::async_runtime::spawn_blocking(move || s508_out(&a4, &c4))
            .await
            .unwrap_or(None)
            .map(|(key, digest, v)| (format!("{}:{}:{key}", cfg.device, info.mission), digest, v));
        let s5 = if let Ok(mut l) = app.state::<LinkState>().lock() {
            if s5.as_ref().map(|r| r.0.as_str()) != Some(l.s508_waiting.as_str()) {
                l.s508_waiting.clear();
                l.s508_retry = 0;
            }
            s5.filter(|(key, _, _)| l.s508_sent != *key && link::now() >= l.s508_retry)
        } else {
            None
        };
        let s5_body = s5
            .as_ref()
            .map(|(_, _, v)| v.clone())
            .unwrap_or(serde_json::Value::Null);
        // The AI connection lights, events and requests (agent_links.rs ai_report): no key, code, message or path.
        let a5 = app.clone();
        // Nothing about AI connections goes when the user turned sharing off (Security, AI reports to the web Admin).
        let (mut ai, ai_n, ai_at) = tauri::async_runtime::spawn_blocking(move || {
            if ai_share_on(&a5) {
                ai_report(&a5)
            } else {
                (serde_json::Value::Null, 0, 0)
            }
        })
        .await
        .unwrap_or((serde_json::Value::Null, 0, 0));
        if !ai.is_null() {
            ai["states"]["ollama"] = crew::local_state().await.into();
        }
        if ticket.is_none() && commands::managed::enabled(&app) {
            ticket = commands::managed::Ticket::new(&cfg);
        }
        let shared = commands::managed::components(&app);
        let revision = (applied.0 == cfg.device).then_some(&applied.1);
        let digest = if receipt.0 == cfg.device && receipt.1 == card {
            receipt.2.as_str()
        } else {
            ""
        };
        let proto_dir = chosen_root(&app)
            .ok()
            .and_then(|root| workspace::Workspace::open(&root).ok())
            .and_then(|ws| ws.project().ok());
        let prototype = proto_dir
            .as_ref()
            .and_then(|p| commands::prototype::report(&app, p).ok().flatten());
        let mut body = serde_json::json!({ "prototypeReport":prototype,"memory":commands::memory_policy::report(&app,&cfg),"hosting":server_choices(&app,&card),"revisionReport":commands::remote_runner::report(&app),"digest":digest,"runner": commands::remote_runner::state(&app), "applied":revision, "shared":shared,"awayHash":ticket.as_ref().map(|t|t.hash()),"info": info, "results": outbox, "wait": true, "brief_have": have, "suggestions": sending, "reviews": answers, "stories": stories, "s508": s5_body, "ai": ai });
        if card.is_empty() {
            for k in [
                "hosting",
                "revisionReport",
                "suggestions",
                "reviews",
                "stories",
                "s508",
                "brief_have",
            ] {
                if let Some(obj) = body.as_object_mut() {
                    obj.remove(k);
                }
            }
        }
        commands::contract_review::remote(&app, &client, &mut cfg, Some(&seed)).await;
        commands::contract_review::poll(&client, &app, &mut cfg, &seed).await;
        commands::intake::poll(&client, &app, &mut cfg, &seed).await;
        commands::toolsets::poll(&client, &mut tools, &app, &mut cfg, &seed).await;
        let r = link::call::<link::SyncReply>(&client, &mut cfg, &seed, "/api/link/sync", &body).await;
        let _ = link::write(&dir, &cfg);
        match r {
            Ok(rep) => {
                if rep.linked {
                    if let Some(p) = &proto_dir {
                        let _ = commands::prototype::receive(&app, p, &cfg.device, &rep.prototype_status);
                    }
                    commands::roster::receive_policy(&cfg, rep.crew_policy.clone());
                    commands::memory_policy::receive(&app, &cfg, &rep.memory);
                    if let Some(limit) = rep.mission_limit.filter(|n| (1..=1637).contains(n)) {
                        if let Ok(path) = settings_file(&app) {
                            let mut s = place::read(&path);
                            let next = Some((cfg.origin.clone(), cfg.device.clone(), limit));
                            if s.mission_limit != next {
                                s.mission_limit = next;
                                let _ = place::write(&path, &s);
                            }
                        }
                    }
                }
                let mut snapshot = None;
                if rep.linked && !rep.expected.is_empty() && !card.is_empty() {
                    snapshot = if digest == rep.expected {
                        app.state::<LinkState>().lock().ok().and_then(|l| {
                            l.context
                                .as_ref()
                                .filter(|(device, id, _, _)| device == &cfg.device && id == &card)
                                .map(|(_, _, body, _)| body.clone())
                        })
                    } else {
                        let result = link::context(&mut cfg, &seed, &rep.expected).await.ok();
                        let _ = link::write(&dir, &cfg);
                        result
                    };
                }
                receipt = (
                    cfg.device.clone(),
                    card.clone(),
                    if snapshot.is_some() {
                        rep.expected.clone()
                    } else {
                        String::new()
                    },
                );
                pause = 5;
                if ai_n > 0 || ai_at > 0 {
                    ai_sent(&app, ai_n, ai_at);
                }
                if let Ok(mut l) = app.state::<LinkState>().lock() {
                    l.synced = (rep.linked && (rep.expected.is_empty() || snapshot.is_some())).then(|| {
                        (
                            cfg.device.clone(),
                            card.clone(),
                            rep.expected.clone(),
                            std::time::Instant::now(),
                        )
                    });
                    l.context = snapshot.map(|s| (cfg.device.clone(), card.clone(), s, std::time::Instant::now()));
                    l.runner_allowed = rep.linked && rep.runner_allowed;
                    l.stamp = (cfg.origin.clone(), rep.stamp.clone());
                    l.policy = rep.managed.filter(|_| rep.linked).map(|managed| {
                        (
                            cfg.device.clone(),
                            std::time::Instant::now(),
                            managed,
                            rep.current,
                            shared,
                        )
                    });
                    applied = if l.policy.is_some() {
                        (cfg.device.clone(), rep.revision.clone())
                    } else {
                        Default::default()
                    };
                    let n = outbox.len().min(l.outbox.len());
                    l.outbox.drain(..n);
                    if !card.is_empty() {
                        let n = sending.len().min(l.briefs_out.len());
                        l.briefs_out.drain(..n);
                        let n = answers.len().min(l.reviews_out.len());
                        l.reviews_out.drain(..n);
                        let n = stories.len().min(l.stories_out.len());
                        l.stories_out.drain(..n);
                        if let Some((key, digest, _)) = s5.as_ref() {
                            if rep.s508_receipt.as_ref() == Some(digest) {
                                l.s508_sent = key.clone();
                                l.s508_waiting.clear();
                                l.s508_retry = 0;
                            } else {
                                l.s508_waiting = key.clone();
                                l.s508_retry = link::now() + 300;
                            }
                        }
                    }
                    if let Some(w) = rep.waiting.as_ref() {
                        l.waiting = link::waiting_clean(w);
                    }
                    l.review_asks = link::reviews_clean(&rep.reviews);
                    for x in &rep.said {
                        let title = if x.title.is_empty() {
                            "Brief suggestion".to_string()
                        } else {
                            x.title.chars().take(40).collect()
                        };
                        l.recent.insert(0, serde_json::json!({ "title": title, "ok": x.ok, "text": x.text.chars().take(300).collect::<String>(), "at": link::now() }));
                        l.recent.truncate(10);
                    }
                }
                // The open Mission's brief: kept when the web sent its text (a new version, or none any more).
                if let Some(b) = rep.brief.as_ref() {
                    if !card.is_empty()
                        && b.mission.eq_ignore_ascii_case(&info.mission)
                        && (b.body.is_some() || b.version.is_empty())
                    {
                        let _ = link::brief_write(&dir, &card, b);
                    }
                }
                say(true, "");
                if !rep.linked {
                    if let Ok(mut v) = app.state::<VaultState>().lock() {
                        let _ = v.drop_made(link::KEY_NAME);
                    }
                    link::remove(&dir);
                    say(
                        false,
                        "The web Admin unlinked this device. Pair it again with a new code to link it back.",
                    );
                    continue;
                }
                for j in rep.jobs {
                    let a2 = app.clone();
                    let j2 = j.clone();
                    let done = tauri::async_runtime::spawn_blocking(move || link_job(&a2, &j2))
                        .await
                        .unwrap_or_else(|e| link::Done {
                            job: j.id.clone(),
                            ok: false,
                            text: format!("the job stopped: {e}"),
                        });
                    if let Ok(mut l) = app.state::<LinkState>().lock() {
                        l.recent.insert(0, serde_json::json!({ "title": if j.title.is_empty() { j.action.clone() } else { j.title.clone() }, "ok": done.ok, "text": done.text.lines().next().unwrap_or(""), "at": link::now() }));
                        l.recent.truncate(10);
                        l.outbox.push(done);
                    }
                }
            }
            Err(e) => {
                say(false, &e);
                tokio_sleep(pause).await;
                pause = (pause * 2).min(60);
            }
        }
    }
}

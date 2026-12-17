//! Agent key handoff and phone approvals, agent connections and their test, uninstall, the weather card, how a Mission
//! runs locally, Home's summary, Studio 2's device review, logic map and play tester, drive space, machine health and
//! rolling an update back.
//! Flow: the window calls a command; key asks and answers go through keyhand.rs with the vault open, agent setups
//! through agentcfg.rs, the views through engine.rs reading the kit's own books; nothing here returns a key value.
//! Works with: lib.rs (shared helpers), keyhand.rs, agentcfg.rs, uninstall.rs, engine.rs, machine.rs, rollback.rs,
//! ui/app-security.js, ui/app-vault.js, ui/app-studio.js and ui/app.js (the pages).

use crate::*;

// ===== AGENT KEY HANDOFF (keyhand.rs) =====
pub(crate) type KeyGate = std::sync::Arc<std::sync::Mutex<keyhand::Gate>>;

/// Borrows the agent key gate, failing clearly if its lock is broken.
pub(crate) fn key_gate(g: &KeyGate) -> Result<std::sync::MutexGuard<'_, keyhand::Gate>, String> {
    g.lock().map_err(|_| "the key gate is unavailable".to_string())
}

/// The append-only audit log of every agent key action.
pub(crate) fn audit_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join(keyhand::AUDIT_FILE))
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

/// One request from an agent, through the bridge. Runs on the bridge's own thread.
pub(crate) fn key_request(app: &tauri::AppHandle, q: keyhand::Req) -> keyhand::Reply {
    let no = |t: String| keyhand::Reply { ok: false, text: t };
    if q.op == "link_beat" || q.op == "link_close" {
        return key_link(app, &q);
    }
    if q.op == "list" {
        return keyhand::Reply {
            ok: true,
            text: keyhand::list_text(),
        };
    }
    let agent = keyhand::agent_name(&q.agent);
    let gate = app.state::<KeyGate>().inner().clone();
    // A request declined on the agent's card: refused at once, counted like a refusal at the computer.
    if q.op == "decline" {
        let Ok(mut g) = gate.lock() else {
            return no("the key gate is unavailable".into());
        };
        return match g.take_relay(q.id, &agent) {
            Ok(ask) => {
                g.refused(&agent);
                drop(g);
                key_log(app, &agent, &ask.action, "refused", "declined on the agent's card");
                use tauri::Emitter;
                let _ = app.emit("key-ask", 0);
                keyhand::Reply {
                    ok: true,
                    text: "It is refused; nothing ran.".into(),
                }
            }
            Err(e) => no(e),
        };
    }
    if q.op == "relay" {
        return key_relay(app, &agent, q.id, &q.code);
    }
    // CONNECTION LIGHTS: an AI asking from another Mission's folder, or not on the boarded Mission's list, stops here.
    if matches!(q.op.as_str(), "run" | "mission" | "data") {
        if let Some(why) = link_stop(app, &q) {
            key_log(app, &agent, &q.op, "refused", &why);
            return no(format!("refused: {why}"));
        }
    }
    if q.op == "mission" {
        return key_mission(app, &agent, &q.action);
    }
    if matches!(q.op.as_str(), "inbox" | "reply" | "post") {
        return key_board(app, &agent, &q.op, &q.action);
    }
    if q.op == "line" {
        return key_line(app, &agent);
    }
    if q.op == "brief" || q.op == "brief_suggest" {
        return key_brief(app, &agent, &q.op, &q.action);
    }
    if matches!(q.op.as_str(), "review_asks" | "review_answer" | "story_suggest") {
        return key_review(app, &agent, &q.op, &q.action);
    }
    if q.op == "data" {
        return key_data(app, &agent, &q.action);
    }
    if q.op == "proof" {
        return key_proof(app, &agent, &q.action);
    }
    if q.op != "run" {
        return no("unknown request".into());
    }
    let Some(a) = keyhand::action(&q.action) else {
        return no("unknown action".into());
    };
    let refuse = |why: &str| {
        key_log(app, &agent, a.id, "refused", why);
        no(format!("refused: {why}"))
    };
    if let Some(why) = key_blocked(app) {
        link_failed(
            app,
            &agent,
            if why.contains("locked") {
                "locked"
            } else {
                "vault_closed"
            },
        );
        return refuse(&why);
    }
    let ctx = match key_ctx(app) {
        Ok(c) => c,
        Err(e) => return refuse(&e),
    };
    // PHONE APPROVALS: when the owner allows them, a relayable action answers at once with a request number; the agent
    // comes back with the owner's code for it (key_relay). The computer can still refuse it.
    let relay = place::read(&settings_file(app).unwrap_or_default()).relay_ok && keyhand::RELAYABLE.contains(&a.id);
    if relay {
        let branch = keyhand::current_branch(&ctx).unwrap_or_else(|_| "(no branch)".into());
        let mission = ctx
            .project
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let scope = format!("{}|{branch}", ctx.project.display());
        let id = {
            let Ok(mut g) = gate.lock() else {
                return no("the key gate is unavailable".into());
            };
            if g.paused.contains(&agent) {
                drop(g);
                return refuse("this agent is paused after three refusals; resume it in Security, Agent keys");
            }
            g.open_relay(&agent, a, &scope)
        };
        key_log(
            app,
            &agent,
            a.id,
            "waiting",
            &format!("request {id}, for a code relayed through the agent"),
        );
        use tauri::Emitter;
        let _ = app.emit("key-ask", id);
        return keyhand::Reply {
            ok: true,
            text: format!(
                "{}{id}\nRequest {id}: {}, branch {branch} of {mission}",
                keyhand::RELAY_MARK,
                a.title
            ),
        };
    }
    let rx = {
        let Ok(mut g) = gate.lock() else {
            return no("the key gate is unavailable".into());
        };
        if g.paused.contains(&agent) {
            drop(g);
            return refuse("this agent is paused after three refusals; resume it in Security, Agent keys");
        }
        if a.confirm == keyhand::Confirm::Session && g.permits(&agent, a.id) {
            None
        } else {
            Some(g.open_ask(&agent, a))
        }
    };
    key_log(app, &agent, a.id, if rx.is_some() { "asked" } else { "reused" }, "");
    if let Some((id, rx)) = rx {
        use tauri::Emitter;
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.request_user_attention(Some(tauri::UserAttentionType::Informational));
        }
        let _ = app.emit("key-ask", id);
        match rx.recv_timeout(keyhand::ASK_WAIT) {
            Ok(keyhand::Answer::Yes) => {}
            Ok(keyhand::Answer::No(why)) => return refuse(&why),
            Err(_) => {
                if let Ok(mut g) = gate.lock() {
                    g.drop_ask(id);
                }
                let _ = app.emit("key-ask", 0);
                return refuse("no answer in the app within 5 minutes");
            }
        }
    }
    if let Some(why) = key_blocked(app) {
        return refuse(&why);
    }
    key_execute(app, &agent, a, &ctx)
}

/// One audit row for an agent request.
pub(crate) fn key_log(app: &tauri::AppHandle, agent: &str, action: &str, outcome: &str, detail: &str) {
    if let Ok(f) = audit_file(app) {
        keyhand::audit(
            &f,
            &keyhand::Row {
                at: std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0),
                agent: agent.to_string(),
                action: action.to_string(),
                outcome: outcome.to_string(),
                detail: detail.chars().take(300).collect(),
                mission: board_name(app),
            },
        );
    }
}

/// Why an agent request cannot run now (the app locked or the vault closed), or None.
pub(crate) fn key_blocked(app: &tauri::AppHandle) -> Option<String> {
    if app.state::<LockState>().lock().map(|l| l.is_locked()).unwrap_or(true) {
        return Some("the app is locked".into());
    }
    if !app
        .state::<VaultState>()
        .lock()
        .map(|mut v| v.status().open)
        .unwrap_or(false)
    {
        return Some("the key vault is closed".into());
    }
    None
}

/// The picked mission and what an action needs to run there.
pub(crate) fn key_ctx(app: &tauri::AppHandle) -> Result<keyhand::Ctx, String> {
    let ws = workspace::Workspace::open(&chosen_root(app)?)?;
    let admin_port = app
        .state::<AdminState>()
        .lock()
        .ok()
        .and_then(|mut g| g.as_mut().and_then(|r| if r.alive() { Some(r.port) } else { None }));
    let st = place::read(&settings_file(app)?);
    Ok(keyhand::Ctx {
        project: ws.project()?,
        node: engine::node_path()?,
        admin_port,
        mail: st.key_mail,
    })
}

/// A backup of the Mission on board before a step that changes it or sends it out. No Mission on board means nothing to
/// back up. A failed backup stops the step.
pub(crate) fn safety_backup(app: &tauri::AppHandle, why: &str) -> Result<Option<String>, String> {
    let Some(id) = workspace::mission() else {
        return Ok(None);
    };
    let key = app
        .state::<VaultState>()
        .lock()
        .map_err(|_| "the vault is busy".to_string())?
        .backup_key()
        .map_err(|e| format!("a backup is made before {why}, and it needs the vault open: {e}"))?;
    let e = backup::make(&workspace::Workspace::open(&chosen_root(app)?)?, &id, &key)
        .map_err(|e| format!("held: the backup before {why} failed: {e}"))?;
    after_backup(app, &id, &key);
    Ok(Some(e.name))
}

/// Runs one approved action with its one key, scrubs what comes back and audits it.
pub(crate) fn key_execute(
    app: &tauri::AppHandle,
    agent: &str,
    a: &keyhand::Action,
    ctx: &keyhand::Ctx,
) -> keyhand::Reply {
    if a.id.starts_with("deploy_") {
        if let Err(text) = crate::commands::mission_review::deployment(app, &ctx.project) {
            key_log(app, agent, a.id, "refused", &text);
            return keyhand::Reply { ok: false, text };
        }
    }
    let mut approved_head = None;
    if a.id == "push_branch" {
        match commands::managed::gate(app, &ctx.project) {
            Ok(head) => approved_head = head,
            Err(text) => {
                key_log(app, agent, a.id, "refused", &text);
                return keyhand::Reply { ok: false, text };
            }
        }
        if let Err(e) = safety_backup(app, "a push") {
            key_log(app, agent, a.id, "refused", &e);
            return keyhand::Reply { ok: false, text: e };
        }
        if let Err(e) = push_scan(app, &ctx.project) {
            key_log(app, agent, a.id, "refused", &e);
            return keyhand::Reply { ok: false, text: e };
        }
        if let Err(e) = mission_gate(&ctx.project) {
            key_log(app, agent, a.id, "refused", &e);
            return keyhand::Reply { ok: false, text: e };
        }
    }
    // the one key, read in this process for this call only
    let key = app
        .state::<VaultState>()
        .lock()
        .ok()
        .and_then(|mut v| v.with_key(a.key, |k| zeroize::Zeroizing::new(k.to_string())));
    let Some(key) = key else {
        key_log(app, agent, a.id, "refused", "no key");
        return keyhand::Reply {
            ok: false,
            text: format!("refused: the vault has no {} key; add it in the Key vault", a.key),
        };
    };
    let res = tauri::async_runtime::block_on(keyhand::run(a, &key, ctx, approved_head.as_deref()));
    let secrets = vec![key.to_string()];
    drop(key);
    match res {
        Ok(out) => {
            let mut out = keyhand::scrub(&out, &secrets);
            key_log(app, agent, a.id, "done", out.lines().next().unwrap_or(""));
            // after a deploy, the live site is watched for 15 minutes when the Mission has its address saved
            if a.id == "deploy_render" {
                match watch_begin(app, "after a Render deploy") {
                    Ok(_) => out.push_str("\nDreamSuite is watching the live site for 15 minutes."),
                    Err(e) => out.push_str(&format!("\nNo live site watch: {e}")),
                }
            }
            keyhand::Reply { ok: true, text: out }
        }
        Err(e) => {
            let e = keyhand::scrub(&e, &secrets);
            key_log(app, agent, a.id, "failed", e.lines().next().unwrap_or(""));
            keyhand::Reply { ok: false, text: e }
        }
    }
}

/// A new Mission an agent asked for (request_mission): checked again here, then waiting for the owner's code, typed in
/// the app on the ask card, or relayed through the agent when phone approvals are on. Nothing is made before that.
pub(crate) fn key_mission(app: &tauri::AppHandle, agent: &str, args: &str) -> keyhand::Reply {
    let no = |t: String| keyhand::Reply { ok: false, text: t };
    let a = &keyhand::MISSION;
    let refuse = |why: &str| {
        key_log(app, agent, a.id, "refused", why);
        no(format!("refused: {why}"))
    };
    let scope = match keyhand::mission_parts(args).and_then(|(n, p, k)| keyhand::mission_scope(&n, &p, &k)) {
        Ok(s) => s,
        Err(e) => return refuse(&e),
    };
    let (name, purpose, kind) = match keyhand::mission_parts(&scope) {
        Ok(x) => x,
        Err(e) => return refuse(&e),
    };
    if let Some(why) = key_blocked(app) {
        return refuse(&why);
    }
    let what = format!(
        "{} Name: {name}. Kind: {kind}. Purpose: {}",
        a.what,
        if purpose.is_empty() { "(none given)" } else { &purpose }
    );
    let gate = app.state::<KeyGate>().inner().clone();
    use tauri::Emitter;
    if place::read(&settings_file(app).unwrap_or_default()).relay_ok {
        let id = {
            let Ok(mut g) = gate.lock() else {
                return no("the key gate is unavailable".into());
            };
            if g.paused.iter().any(|p| p == agent) {
                drop(g);
                return refuse("this agent is paused after three refusals; resume it in Security, Agent keys");
            }
            let id = g.open_relay(agent, a, &scope);
            g.set_detail(id, &what, &scope);
            id
        };
        key_log(
            app,
            agent,
            a.id,
            "waiting",
            &format!("request {id}, for a code relayed through the agent"),
        );
        let _ = app.emit("key-ask", id);
        return keyhand::Reply {
            ok: true,
            text: format!(
                "{}{id}\nRequest {id}: make a new Mission \"{name}\" ({kind})",
                keyhand::RELAY_MARK
            ),
        };
    }
    let (id, rx) = {
        let Ok(mut g) = gate.lock() else {
            return no("the key gate is unavailable".into());
        };
        if g.paused.iter().any(|p| p == agent) {
            drop(g);
            return refuse("this agent is paused after three refusals; resume it in Security, Agent keys");
        }
        let (id, rx) = g.open_ask(agent, a);
        g.set_detail(id, &what, &scope);
        (id, rx)
    };
    key_log(app, agent, a.id, "asked", "");
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.request_user_attention(Some(tauri::UserAttentionType::Informational));
    }
    let _ = app.emit("key-ask", id);
    match rx.recv_timeout(keyhand::ASK_WAIT) {
        Ok(keyhand::Answer::Yes) => {}
        Ok(keyhand::Answer::No(why)) => return refuse(&why),
        Err(_) => {
            if let Ok(mut g) = gate.lock() {
                g.drop_ask(id);
            }
            let _ = app.emit("key-ask", 0);
            return refuse("no answer in the app within 5 minutes");
        }
    }
    if let Some(why) = key_blocked(app) {
        return refuse(&why);
    }
    mission_from_ask(app, agent, &scope)
}

/// Makes the Mission an approved ask covers and tells the agent where it is and what to read first.
pub(crate) fn mission_from_ask(app: &tauri::AppHandle, agent: &str, scope: &str) -> keyhand::Reply {
    let a = &keyhand::MISSION;
    let res = keyhand::mission_parts(scope).and_then(|(name, purpose, kind)| {
        admin_idle(app.state::<AdminState>().inner())?;
        make_mission(app, &name, &purpose, "", &kind, None)
    });
    match res.and_then(|(c, _)| {
        let ws = workspace::Workspace::open(&chosen_root(app)?)?;
        Ok((missions::dir_of(&ws, &c.id)?, c))
    }) {
        Ok((dir, c)) => {
            key_log(app, agent, a.id, "done", &format!("mission {}", c.id));
            use tauri::Emitter;
            let _ = app.emit("missions-changed", 0);
            keyhand::Reply { ok: true, text: format!("Mission \"{}\" is made and picked in DreamSuite. Its folder: {}\nWork in that folder. Read its CLAUDE.md (or AGENTS.md) and docs/STARTUP.md first: the start-up steps come before any other work. Pushes, pull requests and run reports go through run_key_action.", c.name, dir.display()) }
        }
        Err(e) => {
            key_log(app, agent, a.id, "failed", &e);
            keyhand::Reply {
                ok: false,
                text: format!("the Mission was not made: {e}"),
            }
        }
    }
}

/// A code relayed through the agent for one request: phone approvals on, the request waiting, this agent's, under 5
/// minutes, still the same mission and branch, and the owner's code right (once). One try per request.
pub(crate) fn key_relay(app: &tauri::AppHandle, agent: &str, id: u64, code: &str) -> keyhand::Reply {
    let no = |t: String| keyhand::Reply { ok: false, text: t };
    if !place::read(&settings_file(app).unwrap_or_default()).relay_ok {
        return no("refused: phone approvals are off in DreamSuite".into());
    }
    let gate = app.state::<KeyGate>().inner().clone();
    let ask = match gate
        .lock()
        .map_err(|_| "the key gate is unavailable".to_string())
        .and_then(|mut g| g.take_relay(id, agent))
    {
        Ok(a) => a,
        Err(e) => return no(format!("refused: {e}")),
    };
    use tauri::Emitter;
    let _ = app.emit("key-ask", 0);
    let Some(a) = keyhand::any_action(&ask.action) else {
        return no("unknown action".into());
    };
    let refuse = |why: &str| {
        if let Ok(mut g) = gate.lock() {
            g.refused(agent);
        }
        key_log(app, agent, a.id, "refused", &format!("request {id} (relayed): {why}"));
        no(format!("refused: {why}"))
    };
    if let Some(why) = key_blocked(app) {
        return refuse(&why);
    }
    if a.id == keyhand::MISSION.id {
        let checked = app
            .state::<VaultState>()
            .lock()
            .map_err(|_| "the vault is busy".to_string())
            .and_then(|mut v| v.step_up_as(code, "key_relay"));
        if let Err(e) = checked {
            return refuse(&format!("the 2FA Auth Code was not accepted ({e})"));
        }
        if let Ok(mut g) = gate.lock() {
            g.passed(agent);
        }
        key_log(
            app,
            agent,
            a.id,
            "approved",
            &format!("request {id}, code relayed through the agent"),
        );
        return mission_from_ask(app, agent, &ask.scope);
    }
    let ctx = match key_ctx(app) {
        Ok(c) => c,
        Err(e) => return refuse(&e),
    };
    let scope = format!(
        "{}|{}",
        ctx.project.display(),
        keyhand::current_branch(&ctx).unwrap_or_else(|_| "(no branch)".into())
    );
    if scope != ask.scope {
        return refuse("the mission or branch changed since the request was made; ask again");
    }
    let checked = app
        .state::<VaultState>()
        .lock()
        .map_err(|_| "the vault is busy".to_string())
        .and_then(|mut v| v.step_up_as(code, "key_relay"));
    if let Err(e) = checked {
        return refuse(&format!("the 2FA Auth Code was not accepted ({e})"));
    }
    if let Ok(mut g) = gate.lock() {
        g.passed(agent);
    }
    key_log(
        app,
        agent,
        a.id,
        "approved",
        &format!("request {id}, code relayed through the agent"),
    );
    key_execute(app, agent, a, &ctx)
}

/// Turns phone approvals on or off: the app unlocked, the vault open and a fresh code.
#[tauri::command]
pub(crate) async fn relay_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    on: bool,
    code: String,
) -> Result<bool, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| v.step_up_as(&code, "relay_set")).await?;
    let f = settings_file(&app)?;
    let mut s = place::read(&f);
    s.relay_ok = on;
    place::write(&f, &s)?;
    key_log(
        &app,
        "the owner",
        "phone_approvals",
        if on { "turned on" } else { "turned off" },
        "in the app, with a code",
    );
    Ok(on)
}

/// Turns line status while locked on or off (agents read the line, read only, while the screen is locked): the app
/// unlocked, the vault open and a fresh code.
#[tauri::command]
pub(crate) async fn line_lock_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    on: bool,
    code: String,
) -> Result<bool, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| v.step_up_as(&code, "line_lock_set")).await?;
    let f = settings_file(&app)?;
    let mut s = place::read(&f);
    s.line_locked = on;
    place::write(&f, &s)?;
    key_log(
        &app,
        "the owner",
        "line_status_locked",
        if on { "turned on" } else { "turned off" },
        "in the app, with a code",
    );
    Ok(on)
}

/// The requests waiting for the user's answer.
#[tauri::command]
pub(crate) fn key_asks(g: tauri::State<'_, KeyGate>) -> Result<Vec<keyhand::Ask>, String> {
    Ok(key_gate(&g)?.asks.clone())
}

/// The user's answer to one request. A yes needs the app open, the vault open and a fresh authenticator code;
/// `session` (session-kind actions only) lets this agent repeat it for 30 minutes without asking.
#[tauri::command]
pub(crate) async fn key_answer(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: u64,
    yes: bool,
    session: bool,
    code: String,
) -> Result<(), String> {
    if yes {
        unlocked(&lk)?;
        vault_job(v, move |v| v.step_up_as(&code, "key_answer")).await?;
    }
    let g = app.state::<KeyGate>();
    let mut gate = key_gate(&g)?;
    let ask = gate.asks.iter().find(|a| a.id == id).cloned().ok_or("request ended")?;
    gate.answer(id, yes, session)?;
    drop(gate);
    let decision = if !yes {
        "denied"
    } else if session && ask.confirm == keyhand::Confirm::Session {
        "granted"
    } else {
        "approved"
    };
    key_log(&app, &ask.agent, &ask.action, decision, "");
    Ok(())
}

/// A fresh code cancels the selected handles only. Never a path, agent command or future grant.
#[tauri::command]
pub(crate) async fn key_revoke(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    g: tauri::State<'_, KeyGate>,
    ids: Vec<String>,
    code: String,
) -> Result<usize, String> {
    unlocked(&lk)?;
    if ids.is_empty()
        || ids
            .iter()
            .any(|id| id.len() != 32 || !id.bytes().all(|c| c.is_ascii_hexdigit()))
    {
        return Err("Select current permissions first.".into());
    }
    vault_job(v, move |v| v.step_up_as(&code, "key_revoke")).await?;
    unlocked(&lk)?;
    let removed = key_gate(&g)?.revoke(&ids);
    for row in &removed {
        key_log(&app, &row.agent, &row.action, "revoked", "Removed on this PC");
    }
    Ok(removed.len())
}

#[derive(serde::Serialize)]
pub(crate) struct KeyView {
    actions: Vec<keyhand::Action>,
    paused: Vec<String>,
    grants: Vec<keyhand::Grant>,
    baseline: serde_json::Value,
    audit: Vec<keyhand::Row>,
    mail: Option<(String, String)>,
    mcp_command: String,
    relay: bool,
    line_locked: bool,
}

/// Security, Agent keys: the fixed list, paused agents, the newest 200 audit rows, the saved test-email addresses and
/// the command an agent's config starts. No argument.
#[tauri::command]
pub(crate) fn key_view(app: tauri::AppHandle, g: tauri::State<'_, KeyGate>) -> Result<KeyView, String> {
    let exe = std::env::current_exe()
        .map(|p| dunce::simplified(&p).display().to_string())
        .unwrap_or_default();
    let grants = key_gate(&g)?.grants();
    Ok(KeyView {
        grants,
        baseline: commands::access::report(&app),
        actions: keyhand::ACTIONS.to_vec(),
        paused: key_gate(&g)?.paused.clone(),
        audit: keyhand::audit_read(&audit_file(&app)?, 200),
        mail: place::read(&settings_file(&app)?).key_mail,
        mcp_command: format!("\"{exe}\" --mcp"),
        relay: place::read(&settings_file(&app)?).relay_ok,
        line_locked: place::read(&settings_file(&app)?).line_locked,
    })
}

/// This app's own program path, for the agents' MCP settings.
pub(crate) fn app_exe() -> Result<String, String> {
    std::env::current_exe()
        .map(|p| dunce::simplified(&p).display().to_string())
        .map_err(|e| format!("cannot find the app's own path: {e}"))
}

/// Connect buttons: for each of the four agents, whether it looks installed and already has dreamsuite-keys. No
/// argument.
#[tauri::command]
pub(crate) fn agent_connect_view() -> Result<Vec<agentcfg::State>, String> {
    let exe = app_exe()?;
    Ok([
        agentcfg::Agent::Claude,
        agentcfg::Agent::ClaudeCode,
        agentcfg::Agent::Codex,
        agentcfg::Agent::Gemini,
        agentcfg::Agent::Antigravity,
        agentcfg::Agent::LmStudio,
    ]
    .into_iter()
    .map(|a| agentcfg::state(a, &exe))
    .collect())
}

/// Adds dreamsuite-keys to one agent's own settings file (agentcfg.rs): the page names the agent from a fixed list;
/// the vault must be open and a fresh code must match, as for any key change.
#[tauri::command]
pub(crate) async fn agent_connect(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    agent: String,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    let a = agentcfg::Agent::from_id(&agent).ok_or("unknown agent")?;
    vault_job(v, move |v| v.step_up_as(&code, "agent_connect")).await?;
    let exe = app_exe()?;
    let result = tauri::async_runtime::spawn_blocking(move || agentcfg::connect(a, &exe))
        .await
        .map_err(|e| format!("the step stopped: {e}"))??;
    commands::access::schedule(&app);
    Ok(result)
}

/// Disconnect: removes only dreamsuite-keys from one agent's settings file; the vault open and a fresh code first.
#[tauri::command]
pub(crate) async fn agent_disconnect(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    agent: String,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    let a = agentcfg::Agent::from_id(&agent).ok_or("unknown agent")?;
    vault_job(v, move |v| v.step_up_as(&code, "agent_disconnect")).await?;
    let result = tauri::async_runtime::spawn_blocking(move || agentcfg::disconnect(a))
        .await
        .map_err(|e| format!("the step stopped: {e}"))??;
    let state = app.state::<KeyGate>();
    let mut gate = key_gate(&state)?;
    let ids: Vec<_> = gate
        .grants()
        .into_iter()
        .filter(|r| keyhand::links::agent_id(&r.agent) == agent)
        .map(|r| r.id)
        .collect();
    let removed = gate.revoke(&ids);
    drop(gate);
    for row in removed {
        key_log(&app, &row.agent, &row.action, "revoked", "Agent disconnected");
    }
    commands::access::schedule(&app);
    Ok(result)
}

/// Choose folder: the OS folder window picks where one agent keeps its settings; agentcfg::check_dir accepts only that
/// agent's folder. The page names the agent from the fixed list and never sends a path. The vault open and a fresh code
/// first, as for Connect, because it changes which file Connect writes.
#[tauri::command]
pub(crate) async fn agent_folder_pick(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    agent: String,
    code: String,
) -> Result<Option<String>, String> {
    unlocked(&lk)?;
    let a = agentcfg::Agent::from_id(&agent).ok_or("unknown agent")?;
    vault_job(v, move |v| v.step_up_as(&code, "agent_folder_pick")).await?;
    use tauri_plugin_dialog::DialogExt;
    let start = a.place().map(|(d, _)| d).filter(|d| d.is_dir()).or_else(dirs::home_dir);
    let title = format!("Pick the folder that holds {}'s {}", a.title(), a.names().1);
    let app2 = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut d = app2.dialog().file().set_title(&title);
        if let Some(s) = start {
            d = d.set_directory(s);
        }
        d.blocking_pick_folder()
    })
    .await
    .map_err(|e| format!("the folder dialog stopped: {e}"))?;
    let Some(picked) = picked else { return Ok(None) };
    let picked = picked
        .into_path()
        .map_err(|e| format!("that folder cannot be used: {e}"))?;
    agentcfg::set_dir(a, Some(&picked)).map(Some)
}

/// Use the usual folder again for one agent. The vault open and a fresh code first.
#[tauri::command]
pub(crate) async fn agent_folder_reset(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    agent: String,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    let a = agentcfg::Agent::from_id(&agent).ok_or("unknown agent")?;
    vault_job(v, move |v| v.step_up_as(&code, "agent_folder_reset")).await?;
    agentcfg::set_dir(a, None)
}

/// Test connection for one agent (agentcfg::test). Reads only; runs only this app's own path.
#[tauri::command]
pub(crate) async fn agent_test(agent: String) -> Result<String, String> {
    let a = agentcfg::Agent::from_id(&agent).ok_or("unknown agent")?;
    let exe = app_exe()?;
    tauri::async_runtime::spawn_blocking(move || agentcfg::test(a, &exe))
        .await
        .map_err(|e| format!("the test stopped: {e}"))?
}

/// What Menu, Uninstall will remove: the workspace path it would delete, whether a vault exists, the uninstaller found.
#[derive(serde::Serialize)]
pub(crate) struct UninstallView {
    workspace: Option<String>,
    vault: bool,
    uninstaller: bool,
}

/// What the Uninstall screen shows: workspace, vault and whether an uninstaller exists.
#[tauri::command]
pub(crate) async fn uninstall_view(v: tauri::State<'_, VaultState>) -> Result<UninstallView, String> {
    let vault = vault_job(v, |v| Ok(v.status().exists)).await?;
    Ok(UninstallView {
        workspace: uninstall::workspace().map(|p| p.display().to_string()),
        vault,
        uninstaller: uninstall::uninstaller().is_some(),
    })
}

/// Menu, Uninstall: the user typed UNINSTALL; with a vault, it must be open and a fresh code must match. Shuts the
/// vault, starts Windows' uninstaller for this install with the two choices (passive: it asks nothing more) and closes
/// the app; the uninstaller's hook does the clean-up once the app is closed (windows/hooks.nsh, uninstall.rs).
#[tauri::command]
#[allow(clippy::too_many_arguments)] // a window command: each state it reads is an argument
pub(crate) async fn uninstall_run(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    g: tauri::State<'_, KeyGate>,
    keep_data: bool,
    keep_settings: bool,
    confirm: String,
    code: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    if confirm.trim() != "UNINSTALL" {
        return Err("Type UNINSTALL to confirm.".into());
    }
    let u = uninstall::uninstaller().ok_or(
        "Windows' uninstaller for this app was not found next to it. Uninstall from Windows Settings, Apps, instead.",
    )?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "uninstall_run")?;
        }
        v.lock();
        Ok(())
    })
    .await?;
    if let Ok(mut g) = g.lock() {
        g.close_all("the app is being uninstalled");
    }
    let keep = format!("/DSKEEP={}{}", u8::from(keep_data), u8::from(keep_settings));
    std::process::Command::new(&u)
        .args(["/P", &keep])
        .spawn()
        .map_err(|e| format!("Windows' uninstaller did not start: {e}"))?;
    let a = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(800));
        a.exit(0);
    });
    Ok(())
}

/// Lets a paused agent ask again.
#[tauri::command]
pub(crate) fn key_resume(
    lk: tauri::State<'_, LockState>,
    g: tauri::State<'_, KeyGate>,
    agent: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    key_gate(&g)?.resume(&agent);
    Ok(())
}

/// The test email's from and to addresses, checked; changing them needs an authenticator code.
#[tauri::command]
pub(crate) async fn key_mail_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    from: String,
    to: String,
    code: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    let (from, to) = (from.trim().to_string(), to.trim().to_string());
    if !keyhand::email_ok(&from) || !keyhand::email_ok(&to) {
        return Err("type two plain email addresses, like you@example.com".into());
    }
    vault_job(v, move |v| v.step_up_as(&code, "key_mail_set")).await?;
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    st.key_mail = Some((from, to));
    place::write(&f, &st)
}

/// Forgets the weather town.
/// Forgets the saved weather town.
#[tauri::command]
pub(crate) fn weather_place_clear(app: tauri::AppHandle) -> Result<(), String> {
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    st.weather_place = None;
    place::write(&f, &st)
}

/// The weather now, the next ten days and the forecast map at the kept town; None when no town is kept yet. No
/// argument.
#[tauri::command]
pub(crate) async fn weather_now(app: tauri::AppHandle) -> Result<Option<weather::Report>, String> {
    let st = place::read(&settings_file(&app)?);
    if st.weather_on == Some(false) {
        return Err(weather::OFF.into());
    }
    let Some(p) = st.weather_place else {
        return Ok(None);
    };
    weather::now(&p).await.map(Some)
}

/// Turns Samantha's weather on or off (`on`), or only reads it (no `on`); answers whether it is on (on unless
/// turned off).
#[tauri::command]
pub(crate) fn weather_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    on: Option<bool>,
) -> Result<bool, String> {
    unlocked(&lk)?;
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    if let Some(on) = on {
        st.weather_on = Some(on);
        place::write(&f, &st)?;
    }
    Ok(st.weather_on != Some(false))
}

/// The project's local server choice, as written (read only). No argument.
#[tauri::command]
pub(crate) async fn local_server_view(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        let mut v = engine::local_serve(&node, &ws, None)?;
        // The mission's own ports (Missions doc "Ports"): the page offers the first and checks the rest.
        if let (Some(id), Some(o)) = (workspace::mission(), v.as_object_mut()) {
            let (a, b) = missions::ports_for(&ws, &id)?;
            o.insert("block".into(), serde_json::json!([a, b]));
        }
        Ok(v)
    })
    .await
    .map_err(|e| format!("the local server step stopped: {e}"))?
}

/// Sets how the project runs on this computer: `how` one of node, dev, apache, nginx (checked), `port` 1024 to 65535,
/// and inside the boarded mission's own port block.
/// Writes a server script, an npm script or a config file inside the project only; changes no installed server.
#[tauri::command]
pub(crate) async fn local_server_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    how: String,
    port: u16,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    engine::local_job_ok(&how, port)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        // A mission on board may use only its own ten ports, so two missions never fight over one.
        if let Some(id) = workspace::mission() {
            let block = missions::ports_for(&ws, &id)?;
            if !missions::in_block(port, block) {
                return Err(format!(
                    "This mission's ports are {} to {}. Pick one of those.",
                    block.0, block.1
                ));
            }
        }
        engine::local_serve(&node, &ws, Some((&how, port)))
    })
    .await
    .map_err(|e| format!("the local server step stopped: {e}"))?
}

/// Home's summary (The Line's rocket and the summary tiles). No argument; read only.
#[tauri::command]
pub(crate) async fn home_view(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        let mut v = engine::home_view(&node, &kit, &ws)?;
        // The station carries the picked mission's own name, not its folder's.
        if let Some(id) = workspace::mission() {
            if let Some(c) = missions::cards(&ws)?.into_iter().find(|c| c.id == id) {
                if let Some(m) = v.get_mut("main").and_then(|m| m.as_object_mut()) {
                    m.insert("name".into(), serde_json::Value::String(c.name));
                }
            }
        }
        Ok(v)
    })
    .await
    .map_err(|e| format!("the home summary stopped: {e}"))?
}

/// Device review (Studio 2 step 3): the project's last device size walk and headset pictures. No argument; read only.
#[tauri::command]
pub(crate) async fn devices_view(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::devices_view(&node, &kit, &ws)
    })
    .await
    .map_err(|e| format!("the device review stopped: {e}"))?
}

/// One device review picture as base64 PNG: `kind` is "walk" or "vr", `i` its number in the view's list. Never a path.
#[tauri::command]
pub(crate) async fn devices_shot(app: tauri::AppHandle, kind: String, i: u32) -> Result<Option<String>, String> {
    if kind != "walk" && kind != "vr" {
        return Err("not a kind of picture".into());
    }
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::devices_shot(&node, &kit, &ws, &kind, i)
    })
    .await
    .map_err(|e| format!("the picture stopped: {e}"))?
}

/// The logic map (Studio 2 step 5): the project's precheck run as suites, states and links. No argument; read only.
#[tauri::command]
pub(crate) async fn logicmap_view(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::logicmap_view(&node, &kit, &ws)
    })
    .await
    .map_err(|e| format!("the logic map stopped: {e}"))?
}

/// The play tester's runs (Studio 2 step 4), newest first, and the one playing now. No argument; read only.
#[tauri::command]
pub(crate) async fn playtest_view(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::playtest_view(&node, &kit, &ws)
    })
    .await
    .map_err(|e| format!("the play tests stopped: {e}"))?
}

/// One play test run by its game id and run id (checked against the play tester's own patterns, never a path).
#[tauri::command]
pub(crate) async fn playtest_run(
    app: tauri::AppHandle,
    game: String,
    run: String,
) -> Result<Option<serde_json::Value>, String> {
    if !engine::play_ids_ok(&game, &run) {
        return Err("not a play test run".into());
    }
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::playtest_run(&node, &kit, &ws, &game, &run)
    })
    .await
    .map_err(|e| format!("the play test stopped: {e}"))?
}

/// One picture of a play test run as base64 JPEG, by its number in the run's list. Never a path.
#[tauri::command]
pub(crate) async fn playtest_shot(
    app: tauri::AppHandle,
    game: String,
    run: String,
    i: u32,
) -> Result<Option<String>, String> {
    if !engine::play_ids_ok(&game, &run) {
        return Err("not a play test run".into());
    }
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        engine::playtest_shot(&node, &kit, &ws, &game, &run, i)
    })
    .await
    .map_err(|e| format!("the picture stopped: {e}"))?
}

pub(crate) type MonitorState = std::sync::Arc<std::sync::Mutex<Option<machine::Monitor>>>;

/// Runs a job on the machine monitor off the window's thread.
pub(crate) fn with_monitor<T: Send + 'static>(
    m: MonitorState,
    f: impl FnOnce(&mut machine::Monitor) -> T + Send + 'static,
) -> Result<T, String> {
    let mut g = m.lock().map_err(|_| "the machine reader is unavailable".to_string())?;
    if g.is_none() {
        *g = Some(machine::Monitor::new()?);
    }
    Ok(f(g.as_mut().expect("set above")))
}

/// The drive the workspace is on: size, free space and its level (top bar). Reads counters only; takes nothing.
#[tauri::command]
pub(crate) async fn drive_space(
    app: tauri::AppHandle,
    mon: tauri::State<'_, MonitorState>,
) -> Result<machine::DriveSpace, String> {
    let ws = workspace_root(&app)?;
    let m = mon.inner().clone();
    tauri::async_runtime::spawn_blocking(move || with_monitor(m, move |x| x.drive_space(&ws)))
        .await
        .map_err(|e| format!("the drive reading stopped: {e}"))?
}

/// This machine's CPU, memory, disk, network, drives and busiest processes, with the harness's share (Local machine
/// tab). Reads counters only; takes nothing.
#[tauri::command]
pub(crate) async fn machine_health(
    app: tauri::AppHandle,
    mon: tauri::State<'_, MonitorState>,
) -> Result<machine::Health, String> {
    let ws = workspace_root(&app)?;
    let m = mon.inner().clone();
    tauri::async_runtime::spawn_blocking(move || with_monitor(m, move |x| x.health(&ws)))
        .await
        .map_err(|e| format!("the machine reading stopped: {e}"))?
}

/// Memory Guard's chart, its lines, what it did and the jobs it watches (This machine tab). Reads only.
#[tauri::command]
pub(crate) fn memory_guard_view() -> memguard::View {
    memguard::view()
}

/// Turns Memory Guard on or off. On needs only an unlocked app; off loosens a safety guard, so it needs a fresh 2FA
/// Auth Code. Off wakes every paused job at once.
#[tauri::command]
pub(crate) async fn memory_guard_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    on: bool,
    code: String,
) -> Result<memguard::View, String> {
    unlocked(&lk)?;
    if !on {
        vault_job(v, move |v| v.step_up_as(&code, "memory_guard_off")).await?;
    }
    let f = settings_file(&app)?;
    let mut st = place::read(&f);
    st.mem_guard = Some(on);
    place::write(&f, &st)?;
    memguard::set_on(on);
    health_note(
        &app,
        "memory",
        if on {
            "Memory Guard turned on"
        } else {
            "Memory Guard turned off by the owner"
        },
    );
    Ok(memguard::view())
}

/// Memory Guard's watch, on its own thread for the app's whole life: a reading every 30 seconds, the guard's steps,
/// each step in the health log, and a Windows notification when a job is paused or ended or new jobs are held.
pub(crate) fn memory_watch(app: tauri::AppHandle) {
    use tauri_plugin_notification::NotificationExt;
    let Ok(mut sys) = sysinfo::System::new() else {
        health_note(
            &app,
            "memory",
            "Memory Guard could not read this machine's memory, so it is not watching",
        );
        return;
    };
    memguard::set_on(
        settings_file(&app)
            .map(|f| place::read(&f).mem_guard != Some(false))
            .unwrap_or(true),
    );
    let mut memo = memguard::Memo::default();
    let cache_ok = runner::offered();
    loop {
        let r = memguard::read(&mut sys);
        let said = memguard::tick(r, &mut memo, cache_ok, &runner::cache_drop);
        for w in &said {
            health_note(&app, "memory", w);
        }
        let loud: Vec<&String> = said
            .iter()
            .filter(|w| w.contains("Paused") || w.contains("Ended") || w.contains("new jobs wait"))
            .collect();
        let quiet = settings_file(&app)
            .map(|f| place::read(&f).notify == Some(false))
            .unwrap_or(false);
        if !loud.is_empty() && !quiet {
            let body = loud.iter().map(|w| w.as_str()).collect::<Vec<_>>().join(" ");
            if let Err(e) = app
                .notification()
                .builder()
                .title("Memory Guard kept your PC safe")
                .body(body)
                .show()
            {
                health_note(&app, "notify", &format!("a notification did not show: {e}"));
            }
        }
        std::thread::sleep(memguard::EVERY);
    }
}

/// Main's newest changes on the Mission on board, to pick one to roll back.
#[tauri::command]
pub(crate) async fn rollback_list(app: tauri::AppHandle) -> Result<(String, Vec<rollback::Change>), String> {
    on_board()?;
    let dir = workspace::Workspace::open(&chosen_root(&app)?)?.project()?;
    tauri::async_runtime::spawn_blocking(move || rollback::list(&dir))
        .await
        .map_err(|e| format!("the list stopped: {e}"))?
}

/// Rolls back one of main's changes on a rollback/ branch and runs the full local check (rollback.rs). It changes the
/// Mission folder's branch, so it needs a fresh 2FA Auth Code, and a backup is made first.
#[tauri::command]
pub(crate) async fn rollback_start(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    sha: String,
    code: String,
) -> Result<rollback::Started, String> {
    unlocked(&lk)?;
    on_board()?;
    disk_floor(&app)?;
    vault_job(v, move |v| v.step_up_as(&code, "rollback_start")).await?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        safety_backup(&app, "a roll back")?;
        let dir = workspace::Workspace::open(&chosen_root(&app)?)?.project()?;
        let r = rollback::start(&dir, &node, &sha)?;
        health_note(
            &app,
            "rollback",
            &format!(
                "{} reverted on {}: check {}",
                r.reverted,
                r.branch,
                if r.green { "green" } else { "red" }
            ),
        );
        Ok(r)
    })
    .await
    .map_err(|e| format!("the roll back stopped: {e}"))?
}

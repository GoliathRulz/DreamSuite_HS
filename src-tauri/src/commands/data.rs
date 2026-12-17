//! Data connections: each Mission's read-only link to its team's Databricks SQL warehouse or Snowflake account, the
//! owner's Connection check, and the agent's data_query request.
//! Flow: the Data connection card (ui/data-conn.js) -> data_conn_view / data_conn_set (2FA) / data_conn_check; an
//! agent's data_query crosses the bridge as op "data" -> key_data -> the approval card (once, or for the session) ->
//! dataconn::run with the token read from the vault for that call only -> scrubbed rows back to the agent.
//! Works with: dataconn.rs (the checks, the request, the setting file), keyhand.rs (the gate, scrub, audit),
//! keys_and_views.rs (key_log, key_blocked, the bridge entry), devices.rs (data_dir), ui/data-conn.js.

use crate::*;

/// What the Data connection card shows: the open Mission, its setting (never the token) and whether the vault holds
/// the token that setting needs.
#[derive(serde::Serialize)]
pub(crate) struct DataView {
    mission: Option<String>,
    conn: Option<dataconn::Conn>,
    key: Option<&'static str>,
    has_key: bool,
}

/// The open Mission's id, or a plain sentence when none is open.
fn open_mission() -> Result<String, String> {
    workspace::mission().ok_or_else(|| "Open a Mission first: each Mission has its own data connection.".to_string())
}

/// The vault's token for the setting's kind, read for one call only, or why there is none.
fn data_token(app: &tauri::AppHandle, c: &dataconn::Conn) -> Result<zeroize::Zeroizing<String>, String> {
    let name = dataconn::key_name(&c.kind).ok_or("unknown kind of connection")?;
    app.state::<VaultState>()
        .lock()
        .ok()
        .and_then(|mut v| v.with_key(name, |k| zeroize::Zeroizing::new(k.to_string())))
        .ok_or(format!("the vault has no {name} key; add it in the Key vault"))
}

/// Reads the open Mission's data connection for the card.
#[tauri::command]
pub(crate) async fn data_conn_view(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
) -> Result<DataView, String> {
    unlocked(&lk)?;
    let mission = workspace::mission();
    let conn = match &mission {
        Some(m) => dataconn::load(&data_dir(&app)?, m),
        None => None,
    };
    let key = conn.as_ref().and_then(|c| dataconn::key_name(&c.kind));
    let names = v.lock().map(|mut v| v.status().names).unwrap_or_default();
    let has_key = key.is_some_and(|k| names.iter().any(|n| n == k));
    Ok(DataView {
        mission,
        conn,
        key,
        has_key,
    })
}

/// Saves (conn given) or removes (none) the open Mission's data connection. Either needs the 2FA Auth Code, since the
/// setting says where the token goes.
#[tauri::command]
pub(crate) async fn data_conn_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    conn: Option<dataconn::Conn>,
    code: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    let mission = open_mission()?;
    if let Some(c) = &conn {
        dataconn::check(c)?;
    }
    vault_job(v, move |v| v.step_up_as(&code, "data_conn_set")).await?;
    dataconn::save(&data_dir(&app)?, &mission, conn.as_ref())?;
    let what = match &conn {
        Some(c) => format!("{} at {}", c.kind, c.host),
        None => "removed".into(),
    };
    key_log(
        &app,
        "you",
        "data_connection",
        "done",
        &format!("setting saved: {what}"),
    );
    Ok(())
}

/// The owner's Connection check: one SELECT 1 through the open Mission's connection, so a trial or customer account
/// can be proven without an agent. Read only; the token stays in the vault.
#[tauri::command]
pub(crate) async fn data_conn_check(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<String, String> {
    unlocked(&lk)?;
    let mission = open_mission()?;
    let c = dataconn::load(&data_dir(&app)?, &mission).ok_or("This Mission has no data connection yet.")?;
    let token = data_token(&app, &c)?;
    let res = dataconn::run(&c, &token, "SELECT 1").await;
    let secrets = vec![token.to_string()];
    drop(token);
    let out = match res {
        Ok(t) if t.rows.len() == 1 => Ok(format!(
            "Connected: {} at {} answered a read-only check.",
            c.kind, c.host
        )),
        Ok(_) => Err(format!(
            "{} answered, but not with the one row a check expects.",
            c.host
        )),
        Err(e) => Err(keyhand::scrub(&e, &secrets)),
    };
    let outcome = if out.is_ok() { "done" } else { "failed" };
    key_log(&app, "you", "data_check", outcome, out.as_ref().unwrap_or_else(|e| e));
    out
}

/// One data_query from an agent: the app is unlocked and the vault open, the Mission has a connection, the query is
/// a single reading one (checked again here), and the user allows it (once, or for the session) on the approval card
/// that shows the query. Runs on the bridge's own thread.
pub(crate) fn key_data(app: &tauri::AppHandle, agent: &str, sql: &str) -> keyhand::Reply {
    let no = |t: String| keyhand::Reply { ok: false, text: t };
    let refuse = |why: &str| {
        key_log(app, agent, "data_query", "refused", why);
        no(format!("refused: {why}"))
    };
    if let Some(why) = key_blocked(app) {
        return refuse(&why);
    }
    let sql = match dataconn::read_only(sql) {
        Ok(s) => s,
        Err(e) => return refuse(&e),
    };
    let mission = match open_mission() {
        Ok(m) => m,
        Err(e) => return refuse(&e),
    };
    let Some(c) = data_dir(app).ok().and_then(|d| dataconn::load(&d, &mission)) else {
        return refuse("this Mission has no data connection; the user sets one up on its Data connection card");
    };
    let ask = if c.kind == "databricks" {
        &dataconn::ASK_DATABRICKS
    } else {
        &dataconn::ASK_SNOWFLAKE
    };
    let gate = app.state::<KeyGate>();
    let rx = {
        let Ok(mut g) = gate.lock() else {
            return no("the key gate is unavailable".into());
        };
        if g.paused.contains(&agent.to_string()) {
            drop(g);
            return refuse("this agent is paused after three refusals; resume it in Security, Agent keys");
        }
        if g.data_ok(agent) {
            None
        } else {
            let (id, rx) = g.open_ask(agent, ask);
            let shown: String = sql.chars().take(1500).collect();
            g.set_detail(id, &format!("{}\nOn {} ({}):\n{shown}", ask.what, c.host, mission), "");
            Some((id, rx))
        }
    };
    key_log(
        app,
        agent,
        "data_query",
        if rx.is_some() { "asked" } else { "reused" },
        "",
    );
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
    let token = match data_token(app, &c) {
        Ok(t) => t,
        Err(e) => return refuse(&e),
    };
    let res = tauri::async_runtime::block_on(dataconn::run(&c, &token, &sql));
    let secrets = vec![token.to_string()];
    drop(token);
    match res {
        Ok(t) => {
            key_log(
                app,
                agent,
                "data_query",
                "done",
                &format!("{} rows from {}", t.rows.len(), c.host),
            );
            keyhand::Reply {
                ok: true,
                text: keyhand::scrub(&dataconn::text(&t), &secrets),
            }
        }
        Err(e) => {
            let e = keyhand::scrub(&e, &secrets);
            key_log(app, agent, "data_query", "failed", e.lines().next().unwrap_or(""));
            no(e)
        }
    }
}

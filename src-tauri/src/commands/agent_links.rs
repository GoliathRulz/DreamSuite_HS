//! Connection lights for the window: which AI is connected right now and in which Mission, each Mission's list of
//! AIs that work on it, and the stop for an AI that asks from the wrong Mission or is not on its list.
//! Flow: key_request hands link_beat and link_close here (any time, even locked: they run nothing); a sweep every 30 s
//! marks a link lost when its heartbeat stops; agent_lights answers the window (Security, Missions, the top bar).
//! Event rows go to agent-links.jsonl and wait in the outbox for the next web Admin sync (devices.rs).
//! Works with: keyhand_link.rs (the rules), keys_and_views.rs (key_request), ui/app-security.js, ui/missions.js and
//! ui/app.js (the lights), docs/THREAT-MODEL.md (why a link never carries a path off this PC).

use crate::*;
use keyhand::links;
use std::time::{SystemTime, UNIX_EPOCH};

/// The live links and the rows waiting for the web Admin.
pub(crate) type LinksState = std::sync::Arc<std::sync::Mutex<links::Links>>;

/// The file each Mission's list of AIs is kept in, in the app's data folder (not in the Mission, so an AI working in
/// the Mission cannot add itself).
pub(crate) const MISSION_AIS_FILE: &str = "mission-ais.json";

/// The time now, in whole seconds since 1970.
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// The event file in the app's data folder.
pub(crate) fn link_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join(links::LINK_FILE))
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

/// Writes one event row, queues it for the web Admin and tells the window.
pub(crate) fn link_note(app: &tauri::AppHandle, e: links::Event) {
    if let Ok(f) = link_file(app) {
        links::record(&f, &e);
    }
    if let Some(s) = app.try_state::<LinksState>() {
        if let Ok(mut l) = s.lock() {
            l.send(e);
        }
    }
    use tauri::Emitter;
    let _ = app.emit("agent-link", 0);
}

/// Every Mission's id, name and folder.
pub(crate) fn mission_folders(app: &tauri::AppHandle) -> Vec<(String, String, PathBuf)> {
    let Ok(ws) = chosen_root(app).and_then(|r| workspace::Workspace::open(&r)) else {
        return vec![];
    };
    missions::cards(&ws)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|c| missions::dir_of(&ws, &c.id).ok().map(|d| (c.id, c.name, d)))
        .collect()
}

/// The Mission a folder is in, as (id, name).
fn mission_at(all: &[(String, String, PathBuf)], folder: Option<&Path>) -> Option<(String, String)> {
    let f = folder?;
    all.iter()
        .find(|(_, _, d)| links::inside(f, d))
        .map(|(i, n, _)| (i.clone(), n.clone()))
}

/// A heartbeat or a close from an AI's --mcp copy. Runs nothing, so it is taken even while the app is locked.
pub(crate) fn key_link(app: &tauri::AppHandle, q: &keyhand::Req) -> keyhand::Reply {
    let agent = links::agent_id(&q.agent);
    let Some(st) = app.try_state::<LinksState>() else {
        return keyhand::Reply {
            ok: false,
            text: "not ready".into(),
        };
    };
    let all = mission_folders(app);
    let folder = links::folder_from(&q.action);
    let name = mission_at(&all, folder.as_deref()).map(|m| m.1).unwrap_or_default();
    let ev = {
        let Ok(mut l) = st.lock() else {
            return keyhand::Reply {
                ok: false,
                text: "not ready".into(),
            };
        };
        if q.op == "link_close" {
            l.close(q.link).map(|_| "closed")
        } else {
            l.beat(q.link, agent, folder, now())
        }
    };
    if matches!(ev, Some("connected" | "back")) {
        commands::access::schedule(app);
    }
    if let Some(ev) = ev {
        link_note(app, links::Event::new(now(), agent, ev, "", &name));
    }
    keyhand::Reply {
        ok: true,
        text: String::new(),
    }
}

/// A file in the app's data folder by name.
fn data_file(app: &tauri::AppHandle, name: &str) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(name))
}

/// The file that holds when the app was last seen running (written every sweep), for a close after a crash or exit.
const ALIVE_FILE: &str = "agent-links-alive";
/// The file that holds the newest event time and request time the web Admin took, so a restart resends the rest.
const SENT_FILE: &str = "agent-links-sent.json";
/// The file whose presence turns off sharing AI connection reports with the web Admin.
const SHARE_OFF_FILE: &str = "ai-share-off";
/// A gap between sweeps longer than this means the computer slept, not that links dropped.
const SLEPT_AFTER: u64 = 120;

/// The newest event time and request time already sent, from SENT_FILE.
fn sent_mark(app: &tauri::AppHandle) -> (u64, u64) {
    data_file(app, SENT_FILE)
        .and_then(|f| std::fs::read(f).ok())
        .and_then(|b| serde_json::from_slice::<(u64, u64)>(&b).ok())
        .unwrap_or((0, 0))
}

/// At start: any AI the event file still shows connected was closed when the app last ran, so it gets a closed row
/// (app_closed) at the last time the app was seen; and every event the Admin has not taken goes back in the outbox.
fn link_start(app: &tauri::AppHandle) {
    let Ok(f) = link_file(app) else { return };
    let rows = links::read(&f, links::EVENTS_MAX);
    let alive = data_file(app, ALIVE_FILE)
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|t| t.trim().parse::<u64>().ok());
    let mut open: std::collections::BTreeMap<String, (u64, String)> = Default::default();
    for e in rows.iter().rev() {
        match e.event.as_str() {
            "connected" | "back" => {
                open.insert(e.agent.clone(), (e.at, e.mission.clone()));
            }
            "closed" | "lost" => {
                open.remove(&e.agent);
            }
            _ => {}
        }
    }
    let (sent, uses) = sent_mark(app);
    if let Some(s) = app.try_state::<LinksState>() {
        if let Ok(mut l) = s.lock() {
            l.uses_at = uses;
            for e in rows.iter().rev().filter(|e| e.at >= sent && sent > 0) {
                l.send(e.clone());
            }
        }
    }
    for (agent, (t, mission)) in open {
        let at = alive.unwrap_or(t).max(t);
        link_note(app, links::Event::new(at, &agent, "closed", "app_closed", &mission));
    }
}

/// Marks links lost when their heartbeat stops, every 30 s, for as long as the app runs. A jump in its own clock
/// means the computer slept: links are given fresh time instead of being marked lost.
pub(crate) fn link_sweep(app: tauri::AppHandle) {
    link_start(&app);
    commands::access::schedule(&app);
    let mut next_audit = now() + 3600;
    let mut tick = now();
    loop {
        std::thread::sleep(std::time::Duration::from_secs(30));
        let t = now();
        if t >= next_audit {
            commands::access::due(&app);
            next_audit = t + 3600;
        }
        let slept = t.saturating_sub(tick) > SLEPT_AFTER;
        tick = t;
        if let Some(f) = data_file(&app, ALIVE_FILE) {
            let _ = std::fs::write(f, t.to_string());
        }
        let lost = app
            .try_state::<LinksState>()
            .and_then(|s| {
                s.lock().ok().map(|mut l| {
                    if slept {
                        l.woke(t);
                    }
                    l.sweep(t)
                })
            })
            .unwrap_or_default();
        if lost.is_empty() {
            continue;
        }
        let all = mission_folders(&app);
        for l in lost {
            let name = mission_at(&all, l.folder.as_deref()).map(|m| m.1).unwrap_or_default();
            link_note(&app, links::Event::new(now(), &l.agent, "lost", "no_answer", &name));
        }
    }
}

/// Each Mission's list of AIs, by Mission id. A Mission with no entry has not been asked yet.
pub(crate) fn mission_ais_read(app: &tauri::AppHandle) -> std::collections::BTreeMap<String, Vec<String>> {
    app.path()
        .app_data_dir()
        .ok()
        .and_then(|d| std::fs::read(d.join(MISSION_AIS_FILE)).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

/// Sets which AIs work on one Mission. The ids come from the fixed list; the Mission must be in this workspace.
/// Takes DreamSuite unlocked and the 2FA Auth Code: the list decides which AIs may act in the Mission.
#[tauri::command]
pub(crate) async fn mission_ais_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    mission: String,
    agents: Vec<String>,
    code: Option<String>,
) -> Result<(), String> {
    unlocked(&lk)?;
    let code = change_code(code)?;
    vault_job(v, move |v| v.step_up_as(&code, "mission_ais")).await?;
    if !mission_folders(&app).iter().any(|(i, _, _)| *i == mission) {
        return Err("that mission is not in this workspace".into());
    }
    let mut ids: Vec<String> = agents
        .into_iter()
        .filter(|a| a != "other" && links::AGENT_IDS.contains(&a.as_str()))
        .collect();
    ids.sort();
    ids.dedup();
    let mut all = mission_ais_read(&app);
    let said = ids.join(", ");
    all.insert(mission.clone(), ids);
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::write(
        dir.join(MISSION_AIS_FILE),
        serde_json::to_vec_pretty(&all).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("cannot save the Mission's AI list: {e}"))?;
    key_log(
        &app,
        "you",
        "mission_ais",
        "done",
        &format!(
            "Mission {mission} works with: {}",
            if said.is_empty() { "none" } else { &said }
        ),
    );
    use tauri::Emitter;
    let _ = app.emit("agent-link", 0);
    Ok(())
}

/// Whether AI connection reports go to the web Admin with each sync (on unless turned off in Security).
pub(crate) fn ai_share_on(app: &tauri::AppHandle) -> bool {
    !data_file(app, SHARE_OFF_FILE).map(|f| f.exists()).unwrap_or(false)
}

/// Turns sharing AI connection reports with the web Admin on or off. Turning it off sends nothing more; turning it
/// back on sends what waited. Logged either way.
#[tauri::command]
pub(crate) fn ai_share_set(app: tauri::AppHandle, on: bool) -> Result<bool, String> {
    let f = data_file(&app, SHARE_OFF_FILE).ok_or("cannot find the app's data folder")?;
    if on {
        if let Err(e) = std::fs::remove_file(&f) {
            if e.kind() != std::io::ErrorKind::NotFound {
                return Err(e.to_string());
            }
        }
    } else {
        if let Some(d) = f.parent() {
            std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
        }
        std::fs::write(&f, b"off").map_err(|e| e.to_string())?;
    }
    key_log(
        &app,
        "you",
        "ai_share",
        "done",
        if on {
            "AI reports to the web Admin: on"
        } else {
            "AI reports to the web Admin: off"
        },
    );
    Ok(on)
}

/// Exactly what the next sync would send about AI connections, for the window's "What is sent" list, and the switch.
#[tauri::command]
pub(crate) async fn ai_share_view(app: tauri::AppHandle) -> serde_json::Value {
    let mut next = ai_report(&app).0;
    next["states"]["ollama"] = crew::local_state().await.into();
    serde_json::json!({ "on": ai_share_on(&app), "next": next })
}

/// One AI's lights for the window.
#[derive(Serialize)]
pub(crate) struct AgentLight {
    pub id: &'static str,
    pub title: &'static str,
    /// on (set up), off (not set up) or bad (its setting needs a fix).
    pub setup: &'static str,
    /// How many live links it has now.
    pub live: usize,
    /// grey, yellow or green, whatever Mission.
    pub light: &'static str,
    /// The Missions it works in now, by name.
    pub missions: Vec<String>,
    /// Seconds since its newest heartbeat, when it has a live link.
    pub seen: Option<u64>,
}

/// Every Mission's lights: for each AI on its list, grey, yellow or green.
#[derive(Serialize)]
pub(crate) struct MissionLights {
    pub id: String,
    pub name: String,
    /// None when the Mission's AI list has not been set yet.
    pub ais: Option<Vec<String>>,
    pub lights: std::collections::BTreeMap<String, &'static str>,
}

/// The whole picture for the window.
#[derive(Serialize)]
pub(crate) struct Lights {
    pub agents: Vec<AgentLight>,
    pub missions: Vec<MissionLights>,
    pub on_board: Option<String>,
    /// The top bar: green (an AI on the boarded Mission's list works in it), yellow (set up, none connected now:
    /// normal after a restart; its text starts with "!" when a link to the boarded Mission was lost), grey (no AI
    /// set up).
    pub top: &'static str,
    pub top_text: String,
}

/// The AIs the window shows, in its order.
const AGENTS: [agentcfg::Agent; 6] = [
    agentcfg::Agent::Claude,
    agentcfg::Agent::ClaudeCode,
    agentcfg::Agent::Codex,
    agentcfg::Agent::Gemini,
    agentcfg::Agent::Antigravity,
    agentcfg::Agent::LmStudio,
];

/// The lights for every AI, every Mission and the top bar. No argument; nothing secret in the answer.
#[tauri::command]
pub(crate) fn agent_lights(app: tauri::AppHandle) -> Result<Lights, String> {
    let exe = app_exe()?;
    let all = mission_folders(&app);
    let lists = mission_ais_read(&app);
    let on_board = workspace::mission();
    let t = now();
    let st = app.state::<LinksState>();
    let l = st
        .lock()
        .map_err(|_| "the connection lights are unavailable".to_string())?;
    let mut agents = vec![];
    let mut set_up = std::collections::BTreeMap::new();
    for a in AGENTS {
        let s = provider_state(&app, a, &exe);
        let live = if s.status == "on" { l.of(a.id()) } else { Vec::new() };
        set_up.insert(a.id(), s.status == "on");
        let mut ms: Vec<String> = live
            .iter()
            .filter_map(|x| mission_at(&all, x.folder.as_deref()).map(|m| m.1))
            .collect();
        ms.sort();
        ms.dedup();
        agents.push(AgentLight {
            id: a.id(),
            title: a.title(),
            setup: s.status,
            live: live.len(),
            light: links::light(s.status == "on", &live, None),
            missions: ms,
            seen: live.iter().map(|x| t.saturating_sub(x.last)).min(),
        });
    }
    let mut missions = vec![];
    for (id, name, dir) in &all {
        let ais = lists.get(id).cloned();
        let shown: Vec<String> = ais
            .clone()
            .unwrap_or_else(|| AGENTS.iter().map(|a| a.id().to_string()).collect());
        let lights = shown
            .iter()
            .filter_map(|a| {
                let su = *set_up.get(a.as_str())?;
                Some((a.clone(), links::light(su, &l.of(a), Some(dir))))
            })
            .collect();
        missions.push(MissionLights {
            id: id.clone(),
            name: name.clone(),
            ais,
            lights,
        });
    }
    let here = on_board.as_ref().and_then(|b| missions.iter().find(|m| &m.id == b));
    let lost_here = here
        .and_then(|m| all.iter().find(|(i, _, _)| *i == m.id))
        .map(|(_, _, d)| {
            l.live
                .values()
                .any(|x| x.lost && x.folder.as_deref().map(|f| links::inside(f, d)).unwrap_or(false))
        })
        .unwrap_or(false);
    let any_set = set_up.values().any(|v| *v);
    let (top, top_text) = match here {
        Some(m) if m.lights.values().any(|v| *v == "green") => {
            let who: Vec<&str> = m
                .lights
                .iter()
                .filter(|(_, v)| **v == "green")
                .filter_map(|(k, _)| AGENTS.iter().find(|a| a.id() == k).map(|a| a.title()))
                .collect();
            ("green", format!("Connected: {} in {}", who.join(", "), m.name))
        }
        Some(m) if lost_here => (
            "yellow",
            format!("! Connection lost in {}. Press for the steps to reconnect.", m.name),
        ),
        Some(m) if any_set => (
            "yellow",
            format!(
                "No AI is connected to {} right now. Open your AI in its folder, then say hello.",
                m.name
            ),
        ),
        None if any_set => (
            "yellow",
            "Board a Mission, then open your AI in its folder.".to_string(),
        ),
        _ => ("grey", "No AI is set up yet. Press to connect one.".to_string()),
    };
    Ok(Lights {
        agents,
        missions,
        on_board,
        top,
        top_text,
    })
}

/// The newest connection events, for the window's history (no paths, keys or text in them).
#[tauri::command]
pub(crate) fn agent_link_events(app: tauri::AppHandle) -> Result<Vec<links::Event>, String> {
    Ok(links::read(&link_file(&app)?, 200))
}

/// Why an AI's request must stop before it runs, or None: it works in another Mission than the one on board, or the
/// boarded Mission's list does not name it. Records a failed row with the reason.
pub(crate) fn link_stop(app: &tauri::AppHandle, q: &keyhand::Req) -> Option<String> {
    let st = app.try_state::<LinksState>()?;
    let (agent, folder) = {
        let l = st.lock().ok()?;
        match l.live.get(&q.link) {
            Some(x) => (x.agent.clone(), x.folder.clone()),
            // A session this app run never heard from (opened before an update, or an older bridge): its folder is
            // unknown, so only the Mission's list is checked.
            None => unknown_session(&q.agent),
        }
    };
    let board = workspace::mission()?;
    let all = mission_folders(app);
    let (_, bname, _) = all.iter().find(|(i, _, _)| *i == board)?.clone();
    let title = AGENTS
        .iter()
        .find(|a| a.id() == agent)
        .map(|a| a.title())
        .unwrap_or("This AI");
    if let Some((wid, wname)) = mission_at(&all, folder.as_deref()) {
        if wid != board {
            link_note(app, links::Event::new(now(), &agent, "failed", "wrong_project", &bname));
            return Some(format!(
                "{title} is working in Mission {wname}, but DreamSuite has Mission {bname} on board. In DreamSuite, \
                 open Missions and board {wname} (or open {title} in {bname}'s folder), then ask again."
            ));
        }
    }
    if unlisted(mission_ais_read(app).get(&board), &agent) {
        link_note(app, links::Event::new(now(), &agent, "failed", "unlisted", &bname));
        return Some(format!(
            "{title} is not set to work on Mission {bname}. In DreamSuite, open Missions and add it under Works \
                 with on that Mission's card, then ask again."
        ));
    }
    None
}

/// The boarded Mission's name, or empty.
pub(crate) fn board_name(app: &tauri::AppHandle) -> String {
    workspace::mission()
        .and_then(|b| mission_folders(app).into_iter().find(|(i, _, _)| *i == b))
        .map(|m| m.1)
        .unwrap_or_default()
}

/// A refused request recorded as a failed attempt, with the reason from the fixed list.
pub(crate) fn link_failed(app: &tauri::AppHandle, agent: &str, reason: &str) {
    let name = board_name(app);
    link_note(
        app,
        links::Event::new(now(), links::agent_id(agent), "failed", reason, &name),
    );
}

/// What goes to the web Admin with a sync: each Mission's lights by name, up to 100 waiting connection events and up
/// to 100 AI requests newer than the last sent (time, AI, action, outcome and Mission name only: never the detail
/// line, a key, a code, a message or a path). Returns the body and how many events and the newest request time it
/// holds, so a good answer can drop exactly those.
pub(crate) fn ai_report(app: &tauri::AppHandle) -> (serde_json::Value, usize, u64) {
    let lights = agent_lights(app.clone()).ok();
    let (events, since) = app
        .try_state::<LinksState>()
        .and_then(|s| {
            s.lock()
                .ok()
                .map(|l| (l.outbox.iter().take(100).cloned().collect::<Vec<_>>(), l.uses_at))
        })
        .unwrap_or_default();
    let (uses, newest) = audit_file(app)
        .map(|f| access_page(&f, since))
        .unwrap_or_else(|_| (vec![], since));
    let missions: Vec<serde_json::Value> = lights
        .as_ref()
        .map(|l| {
            l.missions
                .iter()
                .map(|m| serde_json::json!({ "name": m.name, "lights": m.lights, "listed": m.ais.is_some() }))
                .collect()
        })
        .unwrap_or_default();
    let agents: serde_json::Map<String, serde_json::Value> = lights
        .as_ref()
        .map(|l| {
            l.agents
                .iter()
                .map(|a| (a.id.to_string(), serde_json::json!(a.light)))
                .collect()
        })
        .unwrap_or_default();
    let states: serde_json::Map<String, serde_json::Value> = lights
        .iter()
        .flat_map(|l| l.agents.iter())
        .map(|a| {
            let state = match a.setup {
                "on" if a.live > 0 => "active",
                "on" => "idle",
                "bad" => "repair",
                _ => "off",
            };
            (a.id.to_string(), state.into())
        })
        .collect();
    let grants = app.state::<KeyGate>().lock().ok().map(|g| {
        g.grants()
            .into_iter()
            .map(|r| serde_json::json!({"agent":links::agent_id(&r.agent),"action":r.action,"remaining":r.remaining}))
            .collect::<Vec<_>>()
    });
    let baseline = commands::access::report(app);
    let n = events.len();
    (
        serde_json::json!({ "agents": agents, "states":states, "missions": missions, "events": events, "uses": uses, "grants":grants,"baseline":baseline }),
        n,
        newest,
    )
}

/// The high bit distinguishes an append-only record cursor from old second-based checkpoints.
const RECORD: u64 = 1 << 63;
/// Take the oldest unsent rows first. Preserve distinct decisions made in one second across retries.
#[cfg(test)]
fn access_batch(rows: Vec<keyhand::Row>, since: u64) -> (Vec<serde_json::Value>, u64) {
    access_stream(rows.into_iter().rev().enumerate(), since)
}

/// A volatile seek hint for this append-only file. Never advances the durable receipt.
struct Offset {
    file: std::path::PathBuf,
    count: usize,
    bytes: u64,
}

/// Stream from the last known position. A retry with an older receipt replays from the start.
fn access_page(path: &std::path::Path, since: u64) -> (Vec<serde_json::Value>, u64) {
    use std::io::{BufRead, Seek, SeekFrom};
    static OFFSET: std::sync::Mutex<Option<Offset>> = std::sync::Mutex::new(None);
    let mut hint = OFFSET.lock().unwrap_or_else(|e| e.into_inner());
    let Ok(mut file) = std::fs::File::open(path) else {
        return (vec![], since);
    };
    let mut count = 0;
    let mut bytes = 0;
    if let Some(o) = hint.as_ref().filter(|o| {
        o.file == path && since == RECORD + o.count as u64 && file.metadata().is_ok_and(|m| m.len() >= o.bytes)
    }) {
        if file.seek(SeekFrom::Start(o.bytes)).is_err() {
            return (vec![], since);
        }
        count = o.count;
        bytes = o.bytes;
    }
    let mut reader = std::io::BufReader::new(file);
    let mut line = Vec::new();
    let rows = std::iter::from_fn(|| loop {
        line.clear();
        let n = reader.read_until(b'\n', &mut line).ok()?;
        if n == 0 || line.last() != Some(&b'\n') {
            return None;
        }
        bytes += n as u64;
        if let Ok(row) = serde_json::from_slice::<keyhand::Row>(&line) {
            count += 1;
            return Some((count - 1, row));
        }
    });
    let page = access_stream(rows, since);
    *hint = Some(Offset {
        file: path.to_owned(),
        count,
        bytes,
    });
    page
}

/// Keep the original stable numbering while consuming one bounded page.
fn access_stream(rows: impl Iterator<Item = (usize, keyhand::Row)>, since: u64) -> (Vec<serde_json::Value>, u64) {
    let mut batch = vec![];
    let mut cursor = since;
    for (i, r) in rows {
        let position = RECORD + i as u64 + 1;
        if position <= since {
            continue;
        }
        cursor = position;
        if (since < RECORD && r.at < since) || links::is_person(&r.agent) {
            continue;
        }
        batch.push(serde_json::json!({"at":r.at,"part":i%1000000,"agent":links::agent_id(&r.agent),"action":r.action.chars().take(40).collect::<String>(),"outcome":r.outcome.chars().take(20).collect::<String>(),"mission":r.mission.chars().take(80).collect::<String>()}));
        if batch.len() == 100 {
            break;
        }
    }
    (batch, cursor)
}

/// A burst in one second survives paging and synchronization.
#[test]
fn access_batches_do_not_skip_same_second_or_overflow() {
    let rows: Vec<_> = (0..203)
        .map(|_| keyhand::Row {
            at: 1,
            agent: "codex".into(),
            action: "report_run".into(),
            outcome: "asked".into(),
            detail: "PRIVATE".into(),
            mission: String::new(),
        })
        .collect();
    let (a, next) = access_batch(rows.clone(), 0);
    let (b, last) = access_batch(rows.clone(), next);
    let path = std::env::temp_dir().join(format!("ds-replay-{}.jsonl", std::process::id()));
    let _ = std::fs::remove_file(&path);
    for row in &rows {
        keyhand::audit(&path, row);
    }
    assert_eq!(access_page(&path, 0).0, a);
    assert_eq!(access_page(&path, next).0, b);
    assert_eq!(access_page(&path, next).0, b);
    let (final_page, end) = access_page(&path, last);
    assert!(access_page(&path, end).0.is_empty());
    keyhand::audit(&path, &rows[0]);
    assert_eq!(access_page(&path, end).0.len(), 1);
    std::fs::remove_file(path).unwrap();
    let (c, _) = access_batch(rows, last);
    assert_eq!(final_page, c);
    assert_eq!((a.len(), b.len(), c.len()), (100, 100, 3));
    assert_ne!(a[0], b[0]);
    assert!(!a[0].to_string().contains("PRIVATE"));
}

/// After the web Admin took a report: drops the events it held and remembers the newest request sent.
pub(crate) fn ai_sent(app: &tauri::AppHandle, events: usize, newest: u64) {
    if let Some(s) = app.try_state::<LinksState>() {
        if let Ok(mut l) = s.lock() {
            let n = events.min(l.outbox.len());
            if n == 0 && newest <= l.uses_at {
                return;
            }
            let last = l.outbox.iter().take(n).map(|e| e.at).max();
            l.outbox.drain(..n);
            l.uses_at = l.uses_at.max(newest);
            let next = l.outbox.first().map(|e| e.at);
            let mark = (
                next.or(last.map(|t| t + 1)).unwrap_or_else(|| sent_mark(app).0),
                l.uses_at,
            );
            if let Some(f) = data_file(app, SENT_FILE) {
                let tmp = f.with_extension(format!("{}.tmp", std::process::id()));
                if let Ok(mut out) = std::fs::OpenOptions::new().create_new(true).write(true).open(&tmp) {
                    let ok = serde_json::to_writer(&mut out, &mark).is_ok() && out.sync_all().is_ok();
                    drop(out);
                    if !ok || std::fs::rename(&tmp, &f).is_err() {
                        let _ = std::fs::remove_file(tmp);
                    }
                }
            }
        }
    }
}

/// Require the code before any write or vault operation.
fn change_code(input: Option<String>) -> Result<String, String> {
    input
        .filter(|c| !c.trim().is_empty())
        .ok_or_else(|| "Changing which AIs work on a Mission takes your 2FA Auth Code.".into())
}
/// Keep the caller identity even without a live session.
fn unknown_session(client: &str) -> (String, Option<PathBuf>) {
    (links::agent_id(client).to_string(), None)
}
/// Apply the Mission list even without a folder.
fn unlisted(list: Option<&Vec<String>>, agent: &str) -> bool {
    list.is_some_and(|ids| !ids.iter().any(|id| id == agent))
}
#[cfg(test)]
mod permission_tests {
    use super::*;
    #[test]
    fn missing_code_stops_before_change() {
        assert!(change_code(None).is_err());
        assert!(change_code(Some("  ".into())).is_err());
    }
    #[test]
    fn unknown_session_is_stopped_unless_listed() {
        let (agent, path) = unknown_session("codex");
        assert!(path.is_none());
        assert!(unlisted(Some(&vec!["claude".into()]), &agent));
        assert!(!unlisted(Some(&vec!["codex".into()]), &agent));
    }
}

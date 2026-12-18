//! Mission role assignments and explicit model downloads.
//! Flow: resolve user picks for display and execution, then save only explicit choices locally.
//! Works with: admin_team.rs, crew.rs and ui/crew.js.
use crate::*;

/// A local roster keeps a pick from dirtying a clean project. Existing per-role picks migrate on first save.
pub(crate) type Roster = std::collections::BTreeMap<String, String>;

/// Bind assignments to a workspace and Mission without trusting paths provided by the page.
pub(crate) fn roster(
    app: &tauri::AppHandle,
    dir: &std::path::Path,
    legacy: &Roster,
) -> Result<(std::path::PathBuf, Roster), String> {
    use sha2::{Digest, Sha256};
    let key = format!("{:x}", Sha256::digest(format!("{dir:?}").as_bytes()));
    let file = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(format!("crew-{key}.json"));
    let picks = match std::fs::read(&file) {
        Ok(bytes) => {
            serde_json::from_slice(&bytes).map_err(|_| "Crew settings could not be read. Check the local file.")?
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => legacy
            .iter()
            .filter(|(id, a)| matches!(id.as_str(), "build" | "test" | "review") && crew::check_pick(id, a).is_ok())
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect(),
        Err(e) => return Err(e.to_string()),
    };
    Ok((file, picks))
}

/// Only owner-selected workers may become defaults for later Missions.
fn validated_template(saved: &Roster) -> Result<Roster, String> {
    for (role, worker) in saved {
        crew::check_pick(role, worker)?;
    }
    Ok(saved.clone())
}

/// Store only local owner preferences outside all project folders.
fn template_file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("default-crew.json"))
}

/// Validate before creating a folder so a broken file cannot leave a partial project.
pub(crate) fn default_roster(app: &tauri::AppHandle) -> Result<Roster, String> {
    match std::fs::read(template_file(app)?) {
        Ok(b) => validated_template(
            &serde_json::from_slice(&b).map_err(|_| "Cannot read the default crew. Reset it in Crew.")?,
        ),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Roster::new()),
        Err(e) => Err(e.to_string()),
    }
}

/// Snapshot the current pins and default worker for future Missions only.
#[tauri::command]
pub(crate) fn crew_template(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
    reset: bool,
) -> Result<(), String> {
    unlocked(&lk)?;
    let saved = if reset {
        Roster::new()
    } else {
        let dir = mission_dir(&app, &id)?;
        let card = missions::card_at(&dir).ok_or("Open a Mission first.")?;
        validated_template(&roster(&app, &dir, &card.crew)?.1)?
    };
    std::fs::write(
        template_file(&app)?,
        serde_json::to_vec(&saved).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}

/// Prefer a live client over an idle one. A configured bridge alone cannot run a CLI job.
pub(crate) fn connected_workers(app: &tauri::AppHandle, models: &[&str]) -> Vec<&'static str> {
    let lights = agent_lights(app.clone()).ok();
    let mut ready = Vec::new();
    for (id, program, _) in crew::AGENTS {
        if let Some(tag) = crew::local_tag(id) {
            if models.contains(&tag) {
                ready.push((2, id));
            }
        } else if let Some(a) = lights
            .as_ref()
            .and_then(|x| x.agents.iter().find(|a| a.id == id && a.setup == "on"))
        {
            if !program.is_empty() && crew::find_program(program).is_some() {
                ready.push((u8::from(a.live == 0), id));
            }
        }
    }
    ready.sort_by_key(|x| x.0);
    ready.into_iter().map(|x| x.1).collect()
}

/// The Crew tab for one Mission: the roles, who does each, which agent programs this computer has, the command Code
/// mode shows for each pick, the job running now and the Mission's last jobs.
#[tauri::command]
pub(crate) async fn crew_view(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    cs: tauri::State<'_, CrewShared>,
    id: String,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    let dir = mission_dir(&app, &id)?;
    let card = missions::card_at(&dir).ok_or("that mission is not in this workspace")?;
    let (_, picks) = roster(&app, &dir, &card.crew)?;
    let models = crew::ollama_models().await;
    let ready = connected_workers(&app, models.as_deref().unwrap_or_default());
    let roles: Vec<serde_json::Value> = crew::ROLES.iter().map(|r| {
        let (pick,auto)=crew::resolve(&picks,r.id,&ready);
        let blocked=crew::check_pick(r.id,pick).is_err();
        serde_json::json!({ "id": r.id, "title": r.title, "writes": r.writes, "what": r.what, "minutes": r.minutes, "agents": r.agents, "bot":r.bot, "auto":auto,"blocked":blocked,"agent": pick, "command": if blocked || pick.is_empty() { String::new() } else { crew::shown(pick, r.writes, r.minutes, crew::rust_mission(&dir)) } })
    }).collect();
    unlocked(&lk)?;
    let agents: Vec<serde_json::Value> = crew::AGENTS
        .iter()
        .map(|(a, prog, title)| {
            let found = match crew::local_tag(a) {
                Some(tag) => models.as_ref().is_ok_and(|tags| tags.contains(&tag)),
                None => prog.is_empty() || crew::find_program(prog).is_some(),
            };
            serde_json::json!({ "id": a, "title": title, "program": prog, "found":found })
        })
        .collect();
    let live = cs.lock().map_err(|_| "the crew state is busy")?.live.clone();
    Ok(
        serde_json::json!({ "ollama":models.ok(),"default":picks.get("default"),"roles": roles, "agents": agents, "live": live, "recent": crew::recent(&dir), "totals": crew::totals(&dir) }),
    )
}

/// Saves who does one crew role on a Mission (an empty agent clears the role). Only an agent that may take the role.
#[tauri::command]
pub(crate) fn crew_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
    role: String,
    agent: String,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    crew::check_pick(&role, &agent)?;
    let dir = mission_dir(&app, &id)?;
    let card = missions::card_at(&dir).ok_or("Open a Mission first.")?;
    let (file, mut picks) = roster(&app, &dir, &card.crew)?;
    if agent.is_empty() {
        picks.remove(&role);
    } else {
        picks.insert(role, agent);
    }
    std::fs::write(file, serde_json::to_vec(&picks).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(serde_json::json!({ "crew": picks }))
}

/// Only the unlocked main window can request either fixed model from the local Ollama server.
#[tauri::command]
pub(crate) async fn crew_model_pull(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    agent: String,
    code: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    crew::local_tag(&agent).ok_or("Choose a local model.")?;
    disk_floor(&app)?;
    app.state::<VaultState>()
        .lock()
        .map_err(|_| "The vault is busy.")?
        .step_up_as(&code, "crew_model_pull")?;
    crew::local_pull(&agent).await
}

/// Check the loopback service without sending any Mission content.
#[tauri::command]
pub(crate) async fn ollama_status(lk: tauri::State<'_, LockState>) -> Result<&'static str, String> {
    unlocked(&lk)?;
    Ok(crew::local_state().await)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn new_crew_preserves_explicit_choices_and_automates_empty_roles() {
        let saved = Roster::from([("build".into(), "codex".into())]);
        let mut next = validated_template(&saved).unwrap();
        assert_eq!(crew::resolve(&next, "build", &["claudecode"]), ("codex", false));
        assert_eq!(crew::resolve(&next, "test", &["claudecode"]), ("claudecode", true));
        next.clear();
        assert_eq!(saved.len(), 1);
        assert!(validated_template(&Roster::from([("build".into(), "unknown".into())])).is_err());
    }
}

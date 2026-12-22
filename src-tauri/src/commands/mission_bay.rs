//! Missions: the list and the pick, archive and the Bin, making, adopting and bringing in a Mission, its repository,
//! starter files, purpose, start-up approval and stack, the tech catalogue and new-tech path, and its GitHub pages and
//! releases.
//! Mission ids are names checked against the workspace's own mission folders, never paths.
//! Flow: the window calls a command with a Mission id; it is checked against the workspace, then missions.rs, stack.rs
//! or tech.rs does the work; a change that is the owner's call takes a fresh 2FA Auth Code.
//! Works with: lib.rs (shared helpers), missions.rs, bringin.rs, stack.rs, tech.rs, ui/missions.js (the pages).

use crate::*;

// MISSIONS. See missions.rs. Ids are names checked against the workspace's own mission folders, never paths.

/// Scope cached Admin limits to the pairing that supplied them.
fn mission_limit(app: &tauri::AppHandle) -> usize {
    let scoped = settings_file(app)
        .ok()
        .and_then(|path| place::read(&path).mission_limit);
    scoped
        .filter(|(origin, device, _)| {
            data_dir(app)
                .ok()
                .and_then(|d| link::read(&d))
                .is_some_and(|cfg| cfg.origin == *origin && cfg.device == *device)
        })
        .map(|x| x.2)
        .filter(|n| (1..=1637).contains(n))
        .unwrap_or(missions::DEFAULT_LIMIT)
}
/// Serialize slot checks through the actual create, import or restore.
pub(crate) fn slot(
    app: &tauri::AppHandle,
    ws: &workspace::Workspace,
    existing: Option<&str>,
) -> Result<std::sync::MutexGuard<'static, ()>, String> {
    static ADMISSION: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let guard = ADMISSION.lock().map_err(|_| "Mission list unavailable.")?;
    let cards = missions::cards(ws)?;
    let prior = cards
        .iter()
        .find(|m| Some(m.id.as_str()) == existing)
        .map(|m| m.status.as_str());
    missions::check_capacity(cards.iter().map(|m| m.status.as_str()), mission_limit(app), prior)?;
    Ok(guard)
}

/// Re-reads the pick from settings and keeps it only when that mission is in this workspace.
pub(crate) fn mission_sync(app: &tauri::AppHandle) -> Result<missions::List, String> {
    let file = settings_file(app)?;
    let s = place::read(&file);
    let ws = workspace::Workspace::open(&chosen_root(app)?)?;
    let mut l = missions::list(&ws, s.mission.as_deref())?;
    l.mission_limit = mission_limit(app);
    workspace::set_mission(l.current.clone());
    Ok(l)
}

/// Refuses a mission switch or move while the Admin Console is running.
pub(crate) fn admin_idle(a: &AdminState) -> Result<(), String> {
    let mut g = admin_lock(a)?;
    if g.as_mut().map(|r| r.alive()).unwrap_or(false) {
        return Err("Stop the Admin Console first: it is running on this mission.".into());
    }
    Ok(())
}

/// Saves the picked mission in settings and makes it the one every screen uses.
pub(crate) fn mission_save(app: &tauri::AppHandle, id: &str) -> Result<(), String> {
    let file = settings_file(app)?;
    let mut s = place::read(&file);
    s.mission = Some(id.to_string());
    place::write(&file, &s)?;
    workspace::set_mission(Some(id.to_string()));
    commands::access::schedule(app);
    Ok(())
}

/// The missions in the workspace, the picked one, and whether an old single project still waits to be moved.
#[tauri::command]
pub(crate) async fn missions_list(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        // An older setup's own files loose in the projects folder are moved aside first, so the hangar never asks the
        // owner to dock them as a project (missions::tidy_leftovers moves only what is provably the app's).
        if let Ok(ws) = workspace::Workspace::open(&chosen_root(&app)?) {
            let _ = missions::tidy_leftovers(&ws);
        }
        let l = mission_sync(&app)?;
        // Each mission's copy of the stack check and allowed list follows this app's catalogue
        // (engine::catalogue_refresh), so a mission made by an older build is never failed for tech the catalogue now
        // has. Best effort: a mission it cannot write to keeps its old copy and the check says so.
        if let (Ok(ws), Ok(allowed)) = (workspace::Workspace::open(&chosen_root(&app)?), allowed_tech(&app)) {
            for m in &l.missions {
                if let Ok(d) = missions::dir_of(&ws, &m.card.id) {
                    let _ = engine::catalogue_refresh(&d, &allowed);
                }
            }
        }
        Ok(l)
    })
    .await
    .map_err(|e| format!("the missions read stopped: {e}"))?
}

/// ARCHIVE: sets a Mission active, paused or archived. Archived ones fold into the side menu's Archived row and the
/// hangar's Archived shelf; nothing is moved or deleted.
#[tauri::command]
pub(crate) async fn mission_status_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
    status: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        let _guard = if status == "archived" {
            if place::read(&settings_file(&app)?).mission.as_deref() == Some(id.as_str()) {
                return Err("Switch to another Mission before archiving this one.".into());
            }
            None
        } else {
            Some(slot(&app, &ws, Some(&id))?)
        };
        missions::set_status(&ws, &id, &status)?;
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the change stopped: {e}"))?
}

/// DELETE A DRAFT: with the Mission's name typed exactly and a fresh 2FA Auth Code, moves its folder to the Bin for 30
/// days (missions::to_bin refuses one on board, with uncommitted changes, or with commits GitHub does not have).
/// Audited.
#[tauri::command]
pub(crate) async fn mission_bin(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    name: String,
    code: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
    let card = missions::cards(&ws)?
        .into_iter()
        .find(|c| c.id == id)
        .ok_or("that mission is not in this workspace")?;
    if name.trim() != card.name {
        return Err(format!("Type the Mission's name exactly ({}) to delete it.", card.name));
    }
    vault_job(v, move |v| v.step_up_as(&code, "mission_bin")).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let current = place::read(&settings_file(&app)?).mission;
        let b = missions::to_bin(&ws, &id, current.as_deref())?;
        key_log(
            &app,
            "the owner",
            "mission_bin",
            "done",
            &format!("{} to the Bin until {}", b.name, b.until),
        );
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the delete stopped: {e}"))?
}

/// Brings a Mission back from the Bin (no code: nothing is lost by it). Audited.
#[tauri::command]
pub(crate) async fn mission_bin_restore(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    entry: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        let name = missions::bin_restore(&ws, &entry)?;
        key_log(&app, "the owner", "mission_bin_restore", "done", &name);
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the restore stopped: {e}"))?
}

/// Switches every screen to another mission of this workspace.
#[tauri::command]
pub(crate) async fn mission_pick(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    a: tauri::State<'_, AdminState>,
    id: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    admin_idle(a.inner())?;
    tauri::async_runtime::spawn_blocking(move || {
        let l = mission_sync(&app)?;
        if !l
            .missions
            .iter()
            .any(|m| m.card.id == id && m.card.status != "archived")
        {
            return Err("that mission is not in this workspace".to_string());
        }
        mission_save(&app, &id)?;
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the switch stopped: {e}"))?
}

/// Display the private intake on demand in the unlocked desktop only.
#[tauri::command]
pub(crate) fn mission_intake(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    let dir = mission_dir(&app, &id)?;
    let state = app.state::<VaultState>();
    let mut vault = vault_lock(&state)?;
    if !vault.status().open {
        return Err("Open the vault to view the plan.".into());
    }
    let scope = vault
        .read_intake(&dir.to_string_lossy())
        .ok_or("No saved plan for this Mission.")?;
    serde_json::from_str(&scope).map_err(|_| "Cannot read Mission plan".into())
}

/// Makes a new mission from a name, a purpose and a kind (blank or one of the starter missions, checked against the
/// fixed list compiled into the app, never used as a path), and switches to it.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // a window command: each state it reads is an argument
pub(crate) async fn mission_create(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    a: tauri::State<'_, AdminState>,
    name: String,
    purpose: String,
    repo: String,
    kind: String,
    choices: Option<initiate::Choices>,
    details: Option<serde_json::Value>,
    awareness: Option<String>,
    local_only: Option<bool>,
    code: String,
    v: tauri::State<'_, VaultState>,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    admin_idle(a.inner())?;
    let mut plan = details.unwrap_or_else(|| serde_json::json!({}));
    if !plan.is_object() {
        return Err("Check the Mission fields".into());
    }
    plan["name"] = name.clone().into();
    plan["purpose"] = purpose.clone().into();
    plan["kind"] = kind.clone().into();
    let scope = keyhand::intake_scope(&plan)?;
    vault_job(v, move |v| v.step_up_as(&code, "mission_create")).await?;
    if let Some(c) = &choices {
        c.check()?;
        if kind != "dream-street" {
            return Err("the guided answers are for Dream Street".into());
        }
    }
    tauri::async_runtime::spawn_blocking(move || {
        make_mission(
            &app,
            &name,
            &purpose,
            &repo,
            &kind,
            choices,
            (&scope, awareness.as_deref(), local_only.unwrap_or(false)),
        )
        .map(|(_, l)| l)
    })
    .await
    .map_err(|e| format!("the new mission stopped: {e}"))?
}

/// Makes a mission and picks it: the folder and card, the guided answers for Dream Street, the stack check for a
/// starter. Shared by the New mission form and a Mission an agent asked for (after the owner's code).
pub(crate) fn make_mission(
    app: &tauri::AppHandle,
    name: &str,
    purpose: &str,
    repo: &str,
    kind: &str,
    choices: Option<initiate::Choices>,
    intake: (&str, Option<&str>, bool),
) -> Result<(missions::Card, missions::List), String> {
    {
        let app = app.clone();
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        let _guard = slot(&app, &ws, None)?;
        let defaults = default_roster(&app)?;
        let (scope, awareness, local_only) = intake;
        if local_only && data_dir(&app)?.join(link::FILE).try_exists().unwrap_or(true) {
            return Err("Use Prototype instead on a paired PC.".into());
        }
        let plan: serde_json::Value = serde_json::from_str(scope).map_err(|_| "Invalid Mission scope.")?;
        if plan["stage"] == "internal prototype" {
            if !repo.is_empty() {
                return Err("Prototypes start without a remote repository.".into());
            }
            let dir = ws.resolve("projects")?.join(missions::slug(name.trim()));
            commands::prototype::reserve(&app, &dir, awareness.unwrap_or_default())?;
        }
        let c = missions::create(&ws, name, purpose, repo, kind)?;
        if local_only || plan["stage"] == "internal prototype" {
            let project = missions::dir_of(&ws, &c.id)?;
            if !project.join(".gitignore").try_exists().unwrap_or(true) {
                std::fs::write(
                    project.join(".gitignore"),
                    include_bytes!("../../starter/gitignore.txt"),
                )
                .map_err(|e| e.to_string())?;
            }
            if let Err(e) = crew::git(&project, &["init", "-q", "-b", "main"]) {
                health_note(&app, "gitlite", &format!("Start local history under Missions. {e}"));
            }
        }
        let dir = missions::dir_of(&ws, &c.id)?;
        let key = dir.to_string_lossy();
        vault_lock(&app.state::<VaultState>())?
            .save_intake(&key, scope)
            .map_err(|e| format!("Folder created. Plan not saved. Check Missions before retrying. {e}"))?;
        let (file, _) = roster(&app, &dir, &c.crew)?;
        std::fs::write(file, serde_json::to_vec(&defaults).map_err(|e| e.to_string())?)
            .map_err(|e| format!("Mission created. Crew could not be saved: {e}"))?;
        // Initiate Setup Project: the answers go into the game; with VR off (or no headset said) the VR page stays out.
        if kind == "dream-street" {
            let dir = missions::dir_of(&ws, &c.id)?;
            let mut ch = choices.unwrap_or(initiate::Choices {
                theme: "space".into(),
                mood: "upbeat".into(),
                difficulty: "pilot".into(),
                levels: 5,
                jokes: true,
                clutter: "busy".into(),
                vr: false,
            });
            ch.vr = ch.vr && vr_on(&app);
            initiate::write_choices(&dir, &ch)?;
        }
        mission_save(&app, &c.id)?;
        // A starter arrives with its stack read from its files, so the harness holds it from the first precheck.
        if !c.stack.is_empty() {
            engine::stack_check_install(
                &engine::node_path()?,
                &missions::dir_of(&ws, &c.id)?,
                &allowed_tech(&app)?,
            )?;
        }
        let l = mission_sync(&app)?;
        Ok((c, l))
    }
}

/// Moves the project that sits loose in the projects folder into its first mission, only when the owner presses it.
#[tauri::command]
pub(crate) async fn mission_adopt(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    a: tauri::State<'_, AdminState>,
    name: String,
    purpose: String,
    repo: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    admin_idle(a.inner())?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        let _guard = slot(&app, &ws, None)?;
        let c = missions::adopt(&ws, &name, &purpose, &repo)?;
        mission_save(&app, &c.id)?;
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the move stopped: {e}"))?
}

/// What Bring in answers: the fresh list, the new Mission's id and what was found (bringin.rs Report).
#[derive(serde::Serialize)]
pub(crate) struct Brought {
    list: missions::List,
    id: String,
    report: bringin::Report,
}

/// Brings in a project the owner already has as a new Mission: `from` is "folder" (the folder dialog opens here, so
/// the page never sends a path; the folder is copied, never moved) or "github" (the repository is cloned). Answers
/// None when the owner closes the dialog.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // a window command: each state it reads is an argument
pub(crate) async fn mission_bring_in(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    a: tauri::State<'_, AdminState>,
    from: String,
    repo: String,
    name: String,
    purpose: String,
) -> Result<Option<Brought>, String> {
    unlocked(&lk)?;
    admin_idle(a.inner())?;
    let root = chosen_root(&app)?;
    let src = match from.as_str() {
        "folder" => {
            use tauri_plugin_dialog::DialogExt;
            let app2 = app.clone();
            let picked = tauri::async_runtime::spawn_blocking(move || {
                app2.dialog()
                    .file()
                    .set_title("Pick your project's folder (DreamSuite copies it; the original stays as it is)")
                    .blocking_pick_folder()
            })
            .await
            .map_err(|e| format!("the folder dialog stopped: {e}"))?;
            let Some(p) = picked else { return Ok(None) };
            let p = p.into_path().map_err(|e| format!("that folder cannot be used: {e}"))?;
            Some(bringin::check_source(&p, &root)?)
        }
        "github" => None,
        _ => return Err("pick a folder on this computer or a GitHub repository".into()),
    };
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        let gh = if src.is_none() {
            missions::repo_of(&repo).ok_or("give a github.com repository, such as owner/name or its address")?
        } else {
            String::new()
        };
        let source = match &src {
            Some(p) => dunce::simplified(p).display().to_string(),
            None => gh.clone(),
        };
        let name = if name.trim().is_empty() {
            bringin::default_name(&source).chars().take(60).collect()
        } else {
            name
        };
        let rep = std::cell::RefCell::new(bringin::Report {
            from: from.clone(),
            source,
            ..Default::default()
        });
        let fill = |stage: &std::path::Path| match &src {
            Some(p) => bringin::copy_tree(p, stage, &mut rep.borrow_mut()),
            None => bringin::clone(&gh, stage),
        };
        let card_repo = if src.is_none() { gh.clone() } else { repo.clone() };
        let _guard = slot(&app, &ws, None)?;
        let (c, added, aside) = missions::bring_in(&ws, &name, &purpose, &card_repo, &fill)?;
        let dir = missions::dir_of(&ws, &c.id)?;
        let mut r = rep.into_inner();
        r.added = added;
        r.had_architecture = aside.iter().any(|x| x == "docs/ARCHITECTURE.md");
        r.aside = aside;
        bringin::scan(&dir, &mut r);
        bringin::save(&dir, &r)?;
        mission_save(&app, &c.id)?;
        let list = mission_sync(&app)?;
        Ok(Some(Brought {
            list,
            id: c.id,
            report: r,
        }))
    })
    .await
    .map_err(|e| format!("bringing it in stopped: {e}"))?
}

/// Saves a mission's GitHub repository (owner/name or its github.com address); an empty text clears it.
#[tauri::command]
pub(crate) async fn mission_repo_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
    repo: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        commands::prototype::ordinary(&app, &missions::dir_of(&ws, &id)?)?;
        missions::set_repo(&ws, &id, &repo)?;
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the save stopped: {e}"))?
}

/// Adds the starter pack files a mission is missing (an adopted project keeps every file it has).
#[tauri::command]
pub(crate) async fn mission_starter(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        missions::add_starter(&ws, &id)?;
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the starter pack stopped: {e}"))?
}

/// Saves a mission's purpose from its bay.
#[tauri::command]
pub(crate) async fn mission_purpose_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
    purpose: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        missions::set_purpose(&ws, &id, &purpose)?;
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the save stopped: {e}"))?
}

/// The owner approves a mission's start-up once every step is done; with a vault it takes a fresh 2FA code.
#[tauri::command]
pub(crate) async fn mission_approve(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    code: String,
) -> Result<missions::List, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "mission_approve")
        } else {
            Ok(())
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        missions::approve(&ws, &id)?;
        mission_sync(&app)
    })
    .await
    .map_err(|e| format!("the approval stopped: {e}"))?
}

#[derive(Serialize)]
pub(crate) struct StackView {
    stack: Vec<stack::Item>,
    shape: Option<String>,
    stack_at: u64,
    found: Vec<stack::Found>,
    shapes: Vec<stack::Shape>,
    suggest: String,
    suggest_why: String,
}

/// A mission's stack for the Stack panel: what its card says, what its files name (read only, nothing is run), the
/// five starting shapes and the app's own word-list suggestion from its purpose.
#[tauri::command]
pub(crate) async fn mission_stack_view(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<StackView, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        let dir = missions::dir_of(&ws, &id)?;
        let c = missions::cards(&ws)?
            .into_iter()
            .find(|c| c.id == id)
            .ok_or("that mission is not in this workspace")?;
        let (sg, why) = stack::suggest(&c.purpose);
        Ok(StackView {
            stack: c.stack,
            shape: c.shape,
            stack_at: c.stack_at,
            found: stack::detect(&dir, &tech::approved_ids(&tech_file(&app)?)),
            shapes: stack::shapes(),
            suggest: sg.into(),
            suggest_why: why,
        })
    })
    .await
    .map_err(|e| format!("the stack read stopped: {e}"))?
}

#[derive(Serialize)]
pub(crate) struct StackSaved {
    list: missions::List,
    outside: Vec<String>,
}

/// Saves a stack on the card after a fresh 2FA Auth Code (a card change is the owner's call): `from` is "found" or a
/// shape id; the items are worked out here from the files or the fixed shape list, never taken from the page.
#[tauri::command]
pub(crate) async fn mission_stack_save(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    from: String,
    code: String,
) -> Result<StackSaved, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "mission_stack_save")
        } else {
            Ok(())
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        let (_, outside) = missions::set_stack(&ws, &id, &from, &tech::approved_ids(&tech_file(&app)?))?;
        // The harness holds the card from now on: check:stack fails on tech outside the catalogue, off the card or at
        // another version (Missions doc, new-tech path step 4).
        engine::stack_check_install(
            &engine::node_path()?,
            &missions::dir_of(&ws, &id)?,
            &allowed_tech(&app)?,
        )?;
        Ok(StackSaved {
            list: mission_sync(&app)?,
            outside,
        })
    })
    .await
    .map_err(|e| format!("the stack save stopped: {e}"))?
}

/// What a mission may use: the catalogue plus tech approved through the new-tech path, by id.
pub(crate) fn allowed_tech(app: &tauri::AppHandle) -> Result<Vec<String>, String> {
    Ok(stack::CATALOGUE
        .iter()
        .map(|(c, _)| c.to_string())
        .chain(tech::approved_ids(&tech_file(app)?))
        .collect())
}

/// The app data file that holds new-tech requests and approved tech.
pub(crate) fn tech_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("tech").join("requests.json"))
        .map_err(|e| format!("cannot find the app's data folder: {e}"))
}

#[derive(Serialize)]
pub(crate) struct TechView {
    pages: Vec<tech::Page>,
    requests: Vec<tech::Request>,
    drafts: Vec<tech::Page>,
    used_by: std::collections::BTreeMap<String, Vec<String>>,
    missions: Vec<String>,
    ecosystems: Vec<String>,
}

/// Which missions' cards use each piece of tech, by id.
pub(crate) fn tech_used_by(app: &tauri::AppHandle) -> Result<std::collections::BTreeMap<String, Vec<String>>, String> {
    let ws = workspace::Workspace::open(&chosen_root(app)?)?;
    let mut m: std::collections::BTreeMap<String, Vec<String>> = Default::default();
    for c in missions::cards(&ws)? {
        for i in &c.stack {
            m.entry(i.id.clone()).or_default().push(c.name.clone());
        }
    }
    Ok(m)
}

/// The Catalogue screen: every catalogue page, the new-tech requests with their drafted pages and check results, and
/// which missions use each item.
#[tauri::command]
pub(crate) async fn tech_view(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<TechView, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let file = tech_file(&app)?;
        let requests = tech::read(&file);
        let mut pages = tech::builtin();
        pages.extend(requests.iter().filter(|r| r.state == "approved").map(tech::draft));
        let drafts = requests
            .iter()
            .filter(|r| r.state != "approved")
            .map(tech::draft)
            .collect();
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        let missions = missions::cards(&ws)?.into_iter().map(|c| c.id).collect();
        Ok(TechView {
            pages,
            requests,
            drafts,
            used_by: tech_used_by(&app)?,
            missions,
            ecosystems: tech::ECOSYSTEMS.iter().map(|e| e.to_string()).collect(),
        })
    })
    .await
    .map_err(|e| format!("the catalogue read stopped: {e}"))?
}

/// Asks for new tech: step 1 of the new-tech path. Nothing is installed or allowed by asking.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // a window command: each state it reads is an argument
pub(crate) async fn tech_request(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    name: String,
    eco: String,
    package: String,
    version: String,
    licence: String,
    why: String,
    mission: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        missions::dir_of(&ws, &mission)?;
        tech::ask(
            &tech_file(&app)?,
            &name,
            &eco,
            &package,
            &version,
            &licence,
            &why,
            &mission,
        )
        .map(|_| ())
    })
    .await
    .map_err(|e| format!("the request stopped: {e}"))?
}

/// Runs a request's checks: licence, OSV advisories for the pinned version (the one network call, to api.osv.dev, as
/// the Security scan does) and the asking mission's threat model row.
#[tauri::command]
pub(crate) async fn tech_check(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<tech::Request, String> {
    unlocked(&lk)?;
    let file = tech_file(&app)?;
    let r = tech::read(&file)
        .into_iter()
        .find(|r| r.id == id)
        .ok_or("that request is not on the list")?;
    let pkg = security::Pkg {
        eco: r.eco.clone(),
        name: r.package.clone(),
        version: r.version.clone(),
        from: format!("new tech {}", r.name),
    };
    let osv = security::osv(&[pkg])
        .await
        .map(|v| v.into_iter().map(|a| a.id).collect::<Vec<_>>());
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        let dir = missions::dir_of(&ws, &r.mission)?;
        tech::save_checks(&file, &id, tech::run_checks(&r, &dir, osv))
    })
    .await
    .map_err(|e| format!("the check stopped: {e}"))?
}

/// Approves new tech into the catalogue with a fresh 2FA Auth Code: widening what missions may use is the owner's call.
#[tauri::command]
pub(crate) async fn tech_approve(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    code: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "tech_approve")
        } else {
            Ok(())
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || tech::approve(&tech_file(&app)?, &id).map(|_| ()))
        .await
        .map_err(|e| format!("the approval stopped: {e}"))?
}

/// Removes a request, or approved tech that no mission uses any more, with a fresh 2FA Auth Code.
#[tauri::command]
pub(crate) async fn tech_remove(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    id: String,
    code: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "tech_remove")
        } else {
            Ok(())
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        let used = tech_used_by(&app)?.remove(&id).unwrap_or_default();
        tech::remove(&tech_file(&app)?, &id, &used)
    })
    .await
    .map_err(|e| format!("the removal stopped: {e}"))?
}

/// Opens a mission's repository on github.com in the browser. The page names the mission; the address is built here
/// from the checked owner/name, so the window can never open any other site this way.
#[tauri::command]
pub(crate) async fn mission_repo_open(app: tauri::AppHandle, id: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let a2 = app.clone();
    let url = tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&a2)?)?;
        missions::repo_link(&ws, &id)
    })
    .await
    .map_err(|e| format!("the link stopped: {e}"))??;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// Open only the official signing portals and the public setup instructions.
#[tauri::command]
pub(crate) fn signing_site(app: tauri::AppHandle, lk: tauri::State<'_, LockState>, site: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    unlocked(&lk)?;
    let url = match site.as_str() {
        "azure" => "https://portal.azure.com/",
        "apple" => "https://developer.apple.com/account/",
        "instructions" => "https://github.com/GoliathRulz/DreamSuite_HS/blob/main/docs/PUBLISHER-SETUP.md",
        _ => return Err("Unknown signing destination.".into()),
    };
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// Opens an allowed settings page for the Mission's GitHub repository.
#[tauri::command]
pub(crate) async fn mission_repo_page(app: tauri::AppHandle, id: String, page: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let a2 = app.clone();
    let url = tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&a2)?)?;
        missions::repo_page_link(&ws, &id, &page)
    })
    .await
    .map_err(|e| format!("the link stopped: {e}"))??;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// Opens GitHub's new repository page for a mission, its name and purpose filled in and Private picked. The address is
/// built here from the mission's card; the page names only the mission.
#[tauri::command]
pub(crate) async fn mission_repo_new(app: tauri::AppHandle, id: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let a2 = app.clone();
    let url = tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&a2)?)?;
        commands::prototype::ordinary(&a2, &missions::dir_of(&ws, &id)?)?;
        missions::repo_new_link(&ws, &id)
    })
    .await
    .map_err(|e| format!("the link stopped: {e}"))??;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// A mission's release tags (`<mission-id>-vX.Y.Z`), read from its .git folder with no git run.
#[tauri::command]
pub(crate) async fn mission_releases(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<Vec<String>, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&app)?)?;
        missions::releases(&ws, &id)
    })
    .await
    .map_err(|e| format!("the releases read stopped: {e}"))?
}

/// Opens one of a mission's releases on github.com. The address is built here from the checked repository and a tag
/// that the mission's own tags list.
#[tauri::command]
pub(crate) async fn mission_release_open(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
    tag: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    use tauri_plugin_opener::OpenerExt;
    let a2 = app.clone();
    let url = tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&chosen_root(&a2)?)?;
        missions::release_link(&ws, &id, &tag)
    })
    .await
    .map_err(|e| format!("the link stopped: {e}"))??;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

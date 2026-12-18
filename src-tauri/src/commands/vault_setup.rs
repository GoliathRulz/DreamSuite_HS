//! The key vault's quick unlock (Windows Hello), passphrase change and authenticator recovery, the setup steps and
//! their fixes, and where the workspace goes. A vault command takes only a passphrase, a code, a key's name and value.
//! Flow: the window calls a command; it checks the lock, opens or changes the vault through vault.rs and quick.rs, or
//! runs a fixed setup step through engine.rs and preflight.rs, and answers with plain state, never a key.
//! Works with: lib.rs (shared helpers and states), vault.rs, quick.rs, preflight.rs, engine.rs, place.rs,
//! ui/app-vault.js and ui/wizard.js (the pages).

use crate::*;

// ===== Key vault: quick unlock, passphrase and authenticator recovery =====

/// Whether Windows Hello is here and which quick ways to open the vault are on.
#[tauri::command]
pub(crate) async fn vault_quick_status(v: tauri::State<'_, VaultState>) -> Result<quick::Status, String> {
    vault_job(v, |v| {
        let p = v.quick_path();
        quick::drop_old_pin(&p);
        Ok(quick::status(&quick::read(&p)))
    })
    .await
}

/// Turns Windows Hello quick unlock on: the vault open and a fresh code first, then Windows asks for face, finger or
/// PIN.
#[tauri::command]
pub(crate) async fn vault_hello_on(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<quick::Status, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if !quick::hello_here() {
            return Err("Windows Hello is not set up on this computer.".into());
        }
        v.step_up_as(&code, "vault_hello_on")?;
        let key = v.vault_key().ok_or("Open the vault first.")?;
        let p = v.quick_path();
        let mut q = quick::read(&p);
        q.hello = Some(quick::hello_wrap(&key)?);
        quick::write(&p, &q)?;
        Ok(quick::status(&q))
    })
    .await
}

/// Turns Windows Hello quick unlock off ("hello", the only quick way): the vault open and a fresh code first.
#[tauri::command]
pub(crate) async fn vault_quick_off(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    which: String,
    code: String,
) -> Result<quick::Status, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if which != "hello" {
            return Err("unknown quick unlock".into());
        }
        v.step_up_as(&code, "vault_quick_off")?;
        let p = v.quick_path();
        let mut q = quick::read(&p);
        q.hello = None;
        quick::write(&p, &q)?;
        Ok(quick::status(&q))
    })
    .await
}

/// Opens the vault with Windows Hello plus a fresh authenticator code.
#[tauri::command]
pub(crate) async fn vault_open_hello(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<vault::Status, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        let q = quick::read(&v.quick_path());
        let h = q
            .hello
            .ok_or("Windows Hello is not turned on for the vault. Open with your passphrase.")?;
        let key = quick::hello_unwrap(&h)?;
        v.unlock_with_key(key, &code)?;
        Ok(v.status())
    })
    .await
}

/// A new passphrase: the current one and a fresh code. Quick unlock wraps the old key, so it is turned off.
#[tauri::command]
pub(crate) async fn vault_change_pass(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    old: String,
    new: String,
    code: String,
) -> Result<vault::Status, String> {
    unlocked(&lk)?;
    let (old, new) = (zeroize::Zeroizing::new(old), zeroize::Zeroizing::new(new));
    vault_job(v, move |v| {
        v.change_pass(&old, &new, &code)?;
        quick::write(&v.quick_path(), &quick::Quick::default())?;
        Ok(v.status())
    })
    .await
}

/// Forgot the passphrase: deletes the vault (and its quick unlock) after the user types DELETE MY VAULT.
#[tauri::command]
pub(crate) async fn vault_forget(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    g: tauri::State<'_, KeyGate>,
    confirm: String,
) -> Result<vault::Status, String> {
    unlocked(&lk)?;
    if confirm.trim() != "DELETE MY VAULT" {
        return Err("Type DELETE MY VAULT to confirm.".into());
    }
    if let Ok(mut g) = g.lock() {
        g.close_all("the key vault was deleted");
    }
    vault_job(v, |v| {
        v.forget()?;
        quick::write(&v.quick_path(), &quick::Quick::default())?;
        Ok(v.status())
    })
    .await
}

/// Lost authenticator app: the passphrase and one recovery code start a new authenticator set-up (then vault_confirm).
#[tauri::command]
pub(crate) async fn vault_reenrol(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    g: tauri::State<'_, KeyGate>,
    pass: String,
    recovery: String,
) -> Result<vault::Enrol, String> {
    unlocked(&lk)?;
    if let Ok(mut g) = g.lock() {
        g.close_all("the key vault was closed");
    }
    let pass = zeroize::Zeroizing::new(pass);
    vault_job(v, move |v| v.reenrol(&pass, &recovery, "DreamSuite vault")).await
}

/// New recovery codes for the open vault (a fresh code first); shown once.
#[tauri::command]
pub(crate) async fn vault_recovery_new(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<Vec<String>, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| v.new_recovery(&code)).await
}

/// "Set it up" (Phase 1): does the kit's setup steps for the user. It writes into their project, so it needs the vault
/// open and a fresh authenticator code; the code is checked first, then the vault is let go while the steps run.
#[tauri::command]
pub(crate) async fn setup_run(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    a: tauri::State<'_, AdminState>,
    job: engine::SetupJob,
    code: String,
) -> Result<engine::SetupResult, String> {
    unlocked(&lk)?;
    job.check()?;
    if workspace::mission().is_none() {
        admin_idle(a.inner())?;
    }
    vault_job(v, move |v| v.step_up_as(&code, "setup_run")).await?;
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        // No mission picked: setup makes (or reuses) one named after the project, so git starts in projects/<id>.
        if workspace::mission().is_none() {
            let c = missions::for_setup(&ws, &job.project)?;
            mission_save(&app, &c.id)?;
        }
        // Each step the engine starts or finishes goes to the window at once (setup-progress), so the owner sees what
        // runs now.
        let a2 = app.clone();
        let live: engine::Live = Box::new(move |l: &str| {
            let Some(rest) = l.strip_prefix("@@") else { return };
            let Some((kind, body)) = rest.split_once(' ') else {
                return;
            };
            if !matches!(kind, "step" | "did" | "tick") || body.len() > 4000 {
                return;
            }
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(body) {
                use tauri::Emitter;
                let _ = a2.emit_to("main", "setup-progress", serde_json::json!({ "kind": kind, "at": v }));
            }
        });
        let r = engine::setup(&node, &kit, &ws, &job, Some(live))?;
        // The kit's install writes harness.config.json; a mission whose stack check is already in place gets
        // check:stack into its suites now too (adding it again changes nothing).
        let target = ws.project()?;
        if target.join(".dreamsuite").join("stack-check.mjs").is_file() {
            engine::stack_check_install(&node, &target, &allowed_tech(&app)?)?;
        }
        // The Reactor's tables and the VR checks set themselves up too (VR only when a page uses WebXR).
        let mut r = r;
        if let Ok(w) = engine::wire(&node, &kit, &target, vr_on(&app)) {
            for d in w["did"].as_array().into_iter().flatten().filter_map(|d| d.as_str()) {
                r.did.push(engine::Did {
                    id: "wire".into(),
                    ok: true,
                    what: d.to_string(),
                });
            }
        }
        Ok(r)
    })
    .await
    .map_err(|e| format!("the setup stopped: {e}"))?
}

/// The setup page's preflight (preflight.rs): Git, a workspace that takes files, free space, OneDrive and path length,
/// each with the fix the app offers. Read only; no argument.
#[tauri::command]
pub(crate) async fn setup_preflight(app: tauri::AppHandle) -> Result<Vec<preflight::Check>, String> {
    let ws = workspace_root(&app)?;
    let m = app.state::<MonitorState>().inner().clone();
    let ws2 = ws.clone();
    let drive = with_monitor(m, move |x| x.drive_space(&ws2).drive).ok().flatten();
    tauri::async_runtime::spawn_blocking(move || {
        let (git, winget, ok) = (
            preflight::git_version(),
            preflight::winget_here(),
            preflight::writable(&ws),
        );
        preflight::checks(
            &ws,
            git,
            winget,
            ok,
            drive.as_ref().map(|d| d.free),
            drive.as_ref().map(|d| d.level.as_str()),
        )
    })
    .await
    .map_err(|e| format!("the check stopped: {e}"))
}

/// Installs Git with winget (Windows' own package manager, the winget source, Git's own package id Git.Git) after a
/// fresh 2FA Auth Code when the vault exists. Fixed arguments only; the page passes the code and nothing else. Then the
/// app finds Git where its installer puts it, so setup goes on without a restart.
#[tauri::command]
pub(crate) async fn setup_fix_git(
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    if !cfg!(windows) {
        return Err("Installing Git for you works on Windows; install it with your system's package manager.".into());
    }
    if preflight::git_version().is_some() {
        return Ok("Git is already here.".into());
    }
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "setup_fix_git")
        } else {
            Ok(())
        }
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut c = std::process::Command::new("winget");
        c.args(["install", "--id", "Git.Git", "--exact", "--source", "winget", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"]);
        let (code, out) = keyhand::run_child(c, &[], std::time::Duration::from_secs(15 * 60))?;
        if preflight::git_version().is_none() {
            for d in [std::env::var_os("ProgramFiles"), std::env::var_os("LOCALAPPDATA").map(|l| std::path::PathBuf::from(l).join("Programs").into_os_string())].into_iter().flatten() {
                let cmd = std::path::PathBuf::from(d).join("Git").join("cmd");
                if cmd.join("git.exe").is_file() {
                    let path = std::env::var_os("PATH").unwrap_or_default();
                    let mut parts: Vec<std::path::PathBuf> = std::env::split_paths(&path).collect();
                    parts.insert(0, cmd);
                    if let Ok(joined) = std::env::join_paths(parts) { std::env::set_var("PATH", joined); }
                    break;
                }
            }
        }
        match preflight::git_version() {
            Some(ver) => Ok(format!("Git is installed ({ver}).")),
            None => Err(format!("winget could not install Git (exit {code}). Press Open the Git download page and install it yourself. winget said: {}", out.lines().rev().take(3).collect::<Vec<_>>().join(" / "))),
        }
    }).await.map_err(|e| format!("the install stopped: {e}"))?
}

/// Opens a fixed page for a setup fix: "git" is Git's Windows download page. No address comes from the page.
#[tauri::command]
pub(crate) fn setup_fix_open(app: tauri::AppHandle, which: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    // Fixed pages only: the page names one by id, never sends an address.
    let url = match which.as_str() {
        "claude"=>"https://claude.com/download",
        "claudecode"=>"https://code.claude.com/docs/en/setup",
        "codex"=>"https://developers.openai.com/codex/cli/",
        "gemini-migration" => "https://antigravity.google/docs/cli/gcli-migration/",
        "gemini"=>"https://geminicli.com/docs/get-started/installation/",
        "antigravity"=>"https://antigravity.google/docs/getting-started/",
        "lmstudio"=>"https://lmstudio.ai/download",
        "ollama"=>"https://ollama.com/download/windows",
        "node-lts"=>"https://nodejs.org/en/download",
        "git" => "https://git-scm.com/downloads/win",
        // Pre-filled per GitHub's docs (Managing your personal access tokens): name, description and the three
        // repository permissions the first push needs; the owner still picks the repository and presses Generate.
        "github-token" => "https://github.com/settings/personal-access-tokens/new?name=DreamSuite&description=DreamSuite%20Harness%20Studio%3A%20push%20code%2C%20open%20pull%20requests%2C%20update%20workflow%20files&contents=write&pull_requests=write&workflows=write",
        // The owner's fine-grained token list, to delete the short-lived runner setup key.
        "github-tokens" => "https://github.com/settings/personal-access-tokens",
        // Put DreamSuite on the web: Render's Deploy button page for the public repository's render.yaml (format from
        // Render's "Deploy to Render" docs), and Render's dashboard.
        "render-deploy" => "https://render.com/deploy?repo=https://github.com/GoliathRulz/DreamSuite_HS",
        "render-dashboard" => "https://dashboard.render.com/",
        _ => return Err("unknown page".into()),
    };
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// A workspace folder the user picked and has not confirmed yet. Only the app's own folder dialog fills it.
pub(crate) type PendingPlace = std::sync::Arc<std::sync::Mutex<Option<PathBuf>>>;

#[derive(Serialize)]
pub(crate) struct PlacePick {
    current: String,
    picked: String,
    needs_code: bool,
}

/// Opens the system's folder dialog (no argument from the page). The pick is checked and held until confirmed.
#[tauri::command]
pub(crate) async fn workspace_pick(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    pending: tauri::State<'_, PendingPlace>,
    v: tauri::State<'_, VaultState>,
) -> Result<Option<PlacePick>, String> {
    unlocked(&lk)?;
    use tauri_plugin_dialog::DialogExt;
    let current = workspace_root(&app)?;
    let start = current
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| current.clone());
    let a = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        a.dialog()
            .file()
            .set_title("Pick where your DreamSuite workspace goes")
            .set_directory(&start)
            .blocking_pick_folder()
    })
    .await
    .map_err(|e| format!("the folder dialog stopped: {e}"))?;
    let Some(picked) = picked else { return Ok(None) };
    let picked = picked
        .into_path()
        .map_err(|e| format!("that folder cannot be used: {e}"))?;
    let mut extra = vec![];
    if let Ok(d) = app.path().app_data_dir() {
        extra.push(d);
    }
    if let Ok(d) = app.path().resource_dir() {
        extra.push(d);
    }
    let ws = place::workspace_for(&picked, &place::system_folders(&extra))?;
    *pending.lock().map_err(|_| "restart the app".to_string())? = Some(ws.clone());
    let needs_code = vault_job(v, |v| Ok(v.status().exists)).await?;
    Ok(Some(PlacePick {
        current: current.display().to_string(),
        picked: ws.display().to_string(),
        needs_code,
    }))
}

/// Moves the workspace to the folder just picked. Once a key vault exists this needs it open and a fresh code. The old
/// folder and everything in it stay where they are.
#[tauri::command]
pub(crate) async fn workspace_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    pending: tauri::State<'_, PendingPlace>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    // The pick stays held through a wrong code, so the user only types the code again.
    let ws = pending
        .lock()
        .map_err(|_| "restart the app".to_string())?
        .clone()
        .ok_or("Pick a folder first.")?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "workspace_set")
        } else {
            Ok(())
        }
    })
    .await?;
    pending.lock().map_err(|_| "restart the app".to_string())?.take();
    let file = settings_file(&app)?;
    let root = ws.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        workspace::Workspace::open(&root)?;
        let mut s = place::read(&file);
        s.workspace = Some(root);
        place::write(&file, &s)
    })
    .await
    .map_err(|e| format!("the move stopped: {e}"))??;
    let _ = mission_sync(&app);
    Ok(ws.display().to_string())
}

/// The default place (Documents\\DreamSuite): the first run's "Use Documents", or back to it later. Same guard as a
/// move.
#[tauri::command]
pub(crate) async fn workspace_reset(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    vault_job(v, move |v| {
        if v.status().exists {
            v.step_up_as(&code, "workspace_reset")
        } else {
            Ok(())
        }
    })
    .await?;
    let file = settings_file(&app)?;
    let root = default_workspace(&app)?;
    let r2 = root.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let ws = workspace::Workspace::open(&r2)?;
        let mut s = place::read(&file);
        s.workspace = Some(ws.root().to_path_buf());
        place::write(&file, &s)
    })
    .await
    .map_err(|e| format!("the move stopped: {e}"))??;
    let _ = mission_sync(&app);
    Ok(root.display().to_string())
}

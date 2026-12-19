//! Remote start for the previously registered private runner.
//! Flow: check local registration, current policy and stopped state after vault approval.
//! Works with: devices.rs, runner.rs and web/server/lib/link.mjs.

use crate::*;

/// Whether the keep-awake child is still running.
pub(crate) fn runner_running() -> bool {
    RUNNER_CHILD
        .lock()
        .ok()
        .map(|mut g| match g.as_mut() {
            Some(c) => matches!(c.try_wait(), Ok(None)),
            None => false,
        })
        .unwrap_or(false)
}

/// Only a previously enrolled, stopped runner can accept a remote start.
fn eligible(allowed: bool, running: bool, registered: bool) -> bool {
    allowed && !running && registered
}

/// Inspect the public registration record when a local start has already launched WSL.
pub(crate) fn remember(app: &tauri::AppHandle, owner: &str, repo: &str) {
    let Ok(dir) = data_dir(app) else { return };
    let file = dir.join("local-runner.sha256");
    let Ok((0, text)) = runner::wsl(
        &[
            "-d",
            runner::DISTRO,
            "-u",
            "ci-runner",
            "-e",
            "cat",
            "/home/ci-runner/runner/.runner",
        ]
        .map(String::from),
        None,
    ) else {
        return;
    };
    let url = format!("https://github.com/{owner}/{repo}").to_ascii_lowercase();
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else {
        return;
    };
    if v["gitHubUrl"].as_str().is_some_and(|s| s.eq_ignore_ascii_case(&url)) {
        let _ = std::fs::write(file, manifest::sha256_hex(url.as_bytes()));
    }
}

/// Check the local binding without waking the runner.
pub(crate) fn registered(app: &tauri::AppHandle, owner: &str, repo: &str) -> bool {
    let Ok(dir) = data_dir(app) else { return false };
    let url = format!("https://github.com/{owner}/{repo}").to_ascii_lowercase();
    std::fs::read_to_string(dir.join("local-runner.sha256")).is_ok_and(|s| s == manifest::sha256_hex(url.as_bytes()))
}

/// Never claim a missing or unverified registration can start.
pub(crate) fn state(app: &tauri::AppHandle) -> &'static str {
    if runner_running() {
        return "running";
    }
    if runner_repo(app).is_ok_and(|(o, r)| registered(app, &o, &r)) {
        "stopped"
    } else {
        "unavailable"
    }
}

/// Use the normal private repository check and verify live permission before starting.
pub(crate) fn start(app: &tauri::AppHandle) -> Result<String, String> {
    let cfg = link::read(&data_dir(app)?).ok_or("Sync this PC first.")?;
    let (origin, stamp, allowed) = {
        let state = app.state::<LinkState>();
        let l = state.lock().map_err(|_| "Device busy")?;
        (l.stamp.0.clone(), l.stamp.1.clone(), l.runner_allowed)
    };
    if !allowed || origin != cfg.origin || runner_running() {
        return Err("Remote start unavailable.".into());
    }
    disk_floor(app)?;
    let (o, r) = tauri::async_runtime::block_on(runner_private(app))?;
    commands::managed::confirm(origin, stamp, true, "")?;
    if !eligible(allowed, runner_running(), registered(app, &o, &r)) || runner_repo(app)? != (o, r) {
        return Err("Start the registered runner locally once on this Mission.".into());
    }
    unlocked(&app.state::<LockState>())?;
    runner_keep(app)?;
    Ok("Runner start requested. Check the next device report and GitHub for job readiness.".into())
}

/// Remembers whether the owner left the runner on, so a start at sign-in can start it again.
pub(crate) fn runner_remember(app: &tauri::AppHandle, on: bool) {
    if let Ok(f) = settings_file(app) {
        let mut s = place::read(&f);
        if s.runner_auto != on {
            s.runner_auto = on;
            let _ = place::write(&f, &s);
        }
    }
}

/// Exact route used by the bundled kit.
const STOCK: &str = r#"    runs-on: ${{ vars.HARNESS_RUNNER == 'own' && fromJSON('["self-hosted","linux","x64","harness"]') || 'ubuntu-24.04' }}"#;

/// A runner label must be an assigned device ID.
fn route(line: &str) -> Option<&str> {
    if line == STOCK {
        return Some("");
    }
    line.strip_prefix("    runs-on: [self-hosted, linux, x64, ds-")?
        .strip_suffix(']')
        .filter(|s| link::valid_device(s))
}

/// Include commit and failing check names, never log text or local paths.
pub(crate) fn report(app: &tauri::AppHandle) -> serde_json::Value {
    let Ok((o, r)) = runner_repo(app) else {
        return serde_json::Value::Null;
    };
    let Ok(dir) = chosen_root(app).and_then(|root| workspace::Workspace::open(&root)?.project()) else {
        return serde_json::Value::Null;
    };
    let key = manifest::sha256_hex(format!("{o}/{r}").to_ascii_lowercase().as_bytes());
    let workflow = std::fs::read_to_string(dir.join(".github/workflows/harness.yml")).unwrap_or_default();
    let head = crew::git(&dir, &["rev-parse", "HEAD"]).unwrap_or_default();
    let row = std::fs::read_to_string(dir.join(".harness/runs.jsonl"))
        .ok()
        .and_then(|s| {
            s.lines()
                .last()
                .and_then(|l| serde_json::from_str::<serde_json::Value>(l).ok())
        })
        .unwrap_or_default();
    let failed: Vec<_> = row["suites"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|s| s["r"] == "fail")
        .filter_map(|s| s["s"].as_str())
        .take(30)
        .collect();
    serde_json::json!({"repoKey":key,"selected":workflow.lines().find_map(route),"head":head.trim(),"tested":row["git"]["commit"],"result":row["result"],"failed":failed})
}

/// Only accept the current Mission's recent assignment list.
#[tauri::command]
pub(crate) fn runner_choices(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let (_, card) = link_info(&app);
    let cfg = link::read(&data_dir(&app)?).ok_or("Link this PC to Admin first.")?;
    let state = app.state::<LinkState>();
    let lock = state.lock().map_err(|_| "Device busy")?;
    let (device, id, packet, at) = lock.context.as_ref().ok_or("Sync the Mission with Admin first.")?;
    if device != &cfg.device || id != &card || at.elapsed().as_secs() > 90 {
        return Err("Refresh the Mission report.".into());
    }
    let parsed: serde_json::Value = serde_json::from_str(packet).map_err(|_| "Invalid report")?;
    Ok(parsed["runners"].clone())
}

/// Change a single standard workflow locally for review before commit.
#[tauri::command]
pub(crate) async fn runner_route(
    app: tauri::AppHandle,
    id: String,
    code: String,
    expected_mission: String,
) -> Result<String, String> {
    unlocked(&app.state::<LockState>())?;
    if on_board()? != expected_mission {
        return Err("Refresh the active Mission.".into());
    }
    let (o, r) = runner_private(&app).await?;
    let key = manifest::sha256_hex(format!("{o}/{r}").to_ascii_lowercase().as_bytes());
    if !id.is_empty()
        && (!link::valid_device(&id)
            || !runner_choices(app.clone())?.as_array().is_some_and(|rows| {
                rows.iter()
                    .any(|row| row["id"] == id && row["repoKey"] == key && row["state"] == "running")
            }))
    {
        return Err("Runner does not match this repository.".into());
    }
    let dir = workspace::Workspace::open(&chosen_root(&app)?)?.project()?;
    let f = dreamsuite_core::under_no_link(&dir, &[".github", "workflows", "harness.yml"])?;
    let body = std::fs::read_to_string(&f).map_err(|_| "Install the Mission workflow first.")?;
    let lines: Vec<_> = body.lines().filter(|s| route(s).is_some()).collect();
    if on_board()? != expected_mission || lines.len() != 1 || runner_repo(&app)? != (o, r) {
        return Err("Custom workflow or changed Mission. Review manually.".into());
    }
    let next = if id.is_empty() {
        STOCK.into()
    } else {
        format!("    runs-on: [self-hosted, linux, x64, ds-{id}]")
    };
    app.state::<VaultState>()
        .lock()
        .map_err(|_| "Vault busy")?
        .step_up_as(&code, "runner_route")?;
    let updated = body
        .split_inclusive('\n')
        .map(|s| {
            if s.trim_end_matches(['\r', '\n']) == lines[0] {
                s.replacen(lines[0], &next, 1)
            } else {
                s.to_owned()
            }
        })
        .collect::<String>();
    std::fs::write(f, updated).map_err(|e| e.to_string())?;
    Ok("Local workflow updated. Review and commit the change before the next run.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn require_permission_and_a_stopped_matching_runner() {
        assert!(eligible(true, false, true));
        assert!(!eligible(false, false, true));
        assert!(!eligible(true, true, true));
        assert!(!eligible(true, false, false));
    }
}

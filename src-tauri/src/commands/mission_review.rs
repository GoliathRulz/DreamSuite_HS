//! Local interface review for a boarded Mission. Settings stay in app data, outside the project.
//! Flow: inspect, open a local build, approve that revision or explicitly bypass, check before deployment.
//! Works with: mission-review.js, keys_and_views.rs and missions.rs.
use crate::*;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri_plugin_opener::OpenerExt;

#[derive(Default, Serialize, Deserialize)]
struct Review {
    port: u16,
    host: String,
    bypass: bool,
    seen: String,
    approved: String,
}

/// Only accept a production hostname, never a scheme, port, credentials or path.
fn production(host: &str) -> Result<String, String> {
    if host.len() > 253
        || !host.contains('.')
        || host.split('.').any(|part| {
            part.is_empty()
                || part.len() > 63
                || part.starts_with('-')
                || part.ends_with('-')
                || !part.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
        })
        || !host
            .rsplit('.')
            .next()
            .is_some_and(|t| t.len() >= 2 && t.bytes().all(|b| b.is_ascii_alphabetic()))
        || host.ends_with(".localhost")
    {
        return Err("Enter a public hostname such as example.org.".into());
    }
    Ok(format!("https://{host}/"))
}

/// Accept a review only on the same clean revision.
fn permits(r: &Review, rev: &str) -> bool {
    r.bypass || (!rev.is_empty() && r.seen == rev && r.approved == rev)
}

/// A modified working tree cannot inherit a previous approval.
fn revision(dir: &Path) -> Result<String, String> {
    if !crew::git(dir, &["status", "--porcelain"])
        .map_err(|_| "Could not check project changes.")?
        .is_empty()
    {
        return Ok(String::new());
    }
    crew::git(dir, &["rev-parse", "--verify", "HEAD"]).map_err(|_| "Commit the project before approving it.".into())
}

/// Read only a validated public host for the Mission summary.
pub(crate) fn public_host(app: &tauri::AppHandle, dir: &Path) -> Option<String> {
    let host = read(app, dir).ok()?.0.host;
    production(&host).ok().map(|_| host)
}

/// Bind a setting to this workspace path and Mission.
fn read(app: &tauri::AppHandle, dir: &Path) -> Result<(Review, PathBuf, bool), String> {
    use sha2::{Digest, Sha256};
    let card = missions::card_at(dir).ok_or("Open a Mission with a project card first.")?;
    let id = format!("{:x}", Sha256::digest(format!("{:?}:{}", dir, card.id).as_bytes()));
    let file = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(format!("review-{id}.json"));
    let detected = matches!(card.shape.as_deref(), Some("web-game" | "web-app" | "static-site"))
        || [
            "index.html",
            "public/index.html",
            "ui/index.html",
            "web/public/index.html",
        ]
        .iter()
        .any(|f| dir.join(f).is_file());
    let r = match std::fs::read(&file) {
        Ok(raw) => serde_json::from_slice(&raw).map_err(|_| "Cannot verify review settings.")?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Review {
            port: card.ports,
            ..Default::default()
        },
        Err(e) => return Err(e.to_string()),
    };
    Ok((r, file, detected))
}

/// Apply the local review rule before using any deployment credential.
pub(crate) fn deployment(app: &tauri::AppHandle, dir: &Path) -> Result<(), String> {
    let (r, file, detected) = read(app, dir)?;
    if (detected || file.try_exists().map_err(|e| e.to_string())?) && !r.bypass && !permits(&r, &revision(dir)?) {
        return Err("Open Missions and approve this clean revision on localhost before deploying.".into());
    }
    Ok(())
}

#[derive(Deserialize)]
pub(crate) struct Request {
    suite: Option<String>,
    sha: Option<String>,
    mission: String,
    action: String,
    port: Option<u16>,
    host: Option<String>,
    code: Option<String>,
}

/// The one bundled preview belongs to its Mission and port. Closing stdin also stops it on app exit.
struct Preview {
    project: PathBuf,
    port: u16,
    child: std::process::Child,
}
static PREVIEW: std::sync::Mutex<Option<Preview>> = std::sync::Mutex::new(None);

/// Reap an expired process before inspecting its owner.
fn preview_state() -> Result<std::sync::MutexGuard<'static, Option<Preview>>, String> {
    let mut state = PREVIEW.lock().map_err(|_| "Preview service unavailable.")?;
    if let Some(p) = state.as_mut() {
        if p.child.try_wait().map_err(|e| e.to_string())?.is_some() {
            *state = None;
        }
    }
    Ok(state)
}

/// Stop only a child started by this app, never a developer's server.
fn stop_preview(dir: &Path) -> Result<(), String> {
    let mut state = preview_state()?;
    if let Some(p) = state.as_mut().filter(|p| p.project == dir) {
        p.child.kill().map_err(|e| e.to_string())?;
        p.child.wait().map_err(|e| e.to_string())?;
        *state = None;
    }
    Ok(())
}

/// Serve an explicit static entry point. Framework projects without one use their own server.
fn static_root(dir: &Path) -> Option<PathBuf> {
    ["", "dist", "build", "out", "www", "public", "ui", "web/public"]
        .iter()
        .map(|s| dir.join(s))
        .find(|p| {
            p.join("index.html").is_file()
                && p.canonicalize()
                    .ok()
                    .zip(dir.canonicalize().ok())
                    .is_some_and(|(path, base)| path.starts_with(base))
        })
}

/// Launch only our embedded module, with a bounded readiness wait and no inherited Node options.
fn start_preview(dir: &Path, port: u16) -> Result<(), String> {
    use std::io::{BufRead, BufReader};
    use std::process::{Command, Stdio};
    let root = static_root(dir).ok_or("Start your project on this local port first.")?;
    let mut state = preview_state()?;
    if state.is_some() {
        return Err("Another DreamSuite preview is open. Stop it in its Mission first.".into());
    }
    let mut cmd = Command::new(engine::node_path()?);
    cmd.current_dir(root)
        .env_clear()
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    for k in engine::KEEP_ENV {
        if let Some(v) = std::env::var_os(k) {
            cmd.env(k, v);
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child = cmd
        .args([
            "--input-type=module",
            "-e",
            include_str!("../../engine/preview.mjs"),
            &port.to_string(),
        ])
        .spawn()
        .map_err(|e| e.to_string())?;
    let (tx, rx) = std::sync::mpsc::channel();
    if let Some(stdout) = child.stdout.take() {
        std::thread::spawn(move || {
            let mut line = String::new();
            let _ = BufReader::new(stdout).read_line(&mut line);
            let _ = tx.send(line);
        });
    }
    if !rx
        .recv_timeout(std::time::Duration::from_secs(5))
        .is_ok_and(|s| s.trim() == "READY")
    {
        let _ = child.kill();
        let _ = child.wait();
        return Err(format!(
            "Could not start a static preview on port {port}. Check the port or use your development server."
        ));
    }
    *state = Some(Preview {
        project: dir.to_owned(),
        port,
        child,
    });
    Ok(())
}

/// Resolve a reviewed suite through the project's own committed mapping, never a URL from the UI.
fn target(dir: &Path, suite: &str, sha: &str, current: &str) -> Result<String, String> {
    let unavailable = "No component linked to this check. Add a local page in validation-targets.json and retest.";
    if sha != current || sha.len() != 40 || !sha.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("Open the exact clean tested revision first.".into());
    }
    let map = crew::git(dir, &["show", &format!("{sha}:validation-targets.json")]).map_err(|_| unavailable)?;
    if map.len() > 65536 {
        return Err("Review the component map size.".into());
    }
    let obj: serde_json::Value = serde_json::from_str(&map).map_err(|_| unavailable)?;
    let rel = obj.get(suite).and_then(|v| v.as_str()).ok_or(unavailable)?;
    let (page, anchor) = rel.split_once('#').unwrap_or((rel, ""));
    if rel.len() > 180
        || !page.ends_with(".html")
        || !anchor.bytes().all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c))
        || !page.split('/').all(|p| {
            !p.is_empty() && !p.starts_with('.') && p.bytes().all(|c| c.is_ascii_alphanumeric() || b"_-.".contains(&c))
        })
    {
        return Err("Use a local HTML path with an optional section ID.".into());
    }
    let root = static_root(dir).ok_or(unavailable)?;
    let actual = under_no_link(&root, &page.split('/').collect::<Vec<_>>())?;
    if !actual.is_file() {
        return Err(unavailable.into());
    }
    Ok(format!("/{rel}"))
}

/// Only the unlocked main window may change review policy or open a checked origin.
#[tauri::command]
pub(crate) async fn mission_review(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    request: Request,
) -> Result<serde_json::Value, String> {
    unlocked(&lk)?;
    let action = request.action.as_str();
    if matches!(action, "approve" | "bypass") {
        let code = request.code.unwrap_or_default();
        vault_job(v, move |v| v.step_up_as(&code, "mission_review")).await?;
    }
    unlocked(&lk)?;
    if on_board()? != request.mission {
        return Err("Mission changed. Refresh first.".into());
    }
    let dir = workspace::Workspace::open(&chosen_root(&app)?)?.project()?;
    let (mut r, file, detected) = read(&app, &dir)?;
    let rev = revision(&dir).unwrap_or_default();
    match action {
        "view" => {}
        "save" => {
            let port = request
                .port
                .filter(|p| *p >= 1024)
                .ok_or("Choose a local port from 1024 to 65535.")?;
            let host = request.host.unwrap_or_default().trim().to_ascii_lowercase();
            if !host.is_empty() {
                production(&host)?;
            }
            stop_preview(&dir)?;
            r = Review {
                port,
                host,
                ..Default::default()
            };
        }
        "stop" => stop_preview(&dir)?,
        "local" | "target" => {
            let path = if action == "target" {
                target(
                    &dir,
                    request.suite.as_deref().unwrap_or_default(),
                    request.sha.as_deref().unwrap_or_default(),
                    &rev,
                )?
            } else {
                "/".to_string()
            };
            if r.port < 1024 {
                return Err("Save a preview port first.".into());
            }
            let addr = std::net::SocketAddr::from(([127, 0, 0, 1], r.port));
            let owned = preview_state()?;
            if owned.as_ref().is_some_and(|p| p.port == r.port && p.project != dir) {
                return Err("Another Mission is using this preview port. Choose a different port.".into());
            }
            drop(owned);
            if std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(500)).is_err() {
                start_preview(&dir, r.port)?;
            }
            app.opener()
                .open_url(format!("http://127.0.0.1:{}{}", r.port, path), None::<&str>)
                .map_err(|e| e.to_string())?;
            if action == "local" {
                r.seen = rev.clone();
            }
        }
        "live" => app
            .opener()
            .open_url(production(&r.host)?, None::<&str>)
            .map_err(|e| e.to_string())?,
        "approve" if !rev.is_empty() && r.seen == rev => {
            r.approved = rev.clone();
            r.bypass = false;
        }
        "approve" => return Err("Commit changes and open that revision locally before approval.".into()),
        "bypass" => {
            r.bypass = true;
            r.approved.clear();
        }
        "require" => {
            r.bypass = false;
            r.approved.clear();
            r.seen.clear();
        }
        _ => return Err("Unknown review action.".into()),
    }
    if !matches!(action, "view" | "live" | "stop") {
        std::fs::write(&file, serde_json::to_vec(&r).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        key_log(&app, "you", "mission_review", "done", action);
    }
    Ok(
        serde_json::json!({"seen":!rev.is_empty() && r.seen==rev,"staticSite":static_root(&dir).is_some(),"running":preview_state()?.as_ref().is_some_and(|p|p.project==dir),"port":r.port,"host":r.host,"bypass":r.bypass,"approved":!r.bypass && permits(&r,&rev),"rev":rev,"detected":detected,"configured":file.exists()}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_plain_production_hosts() {
        assert_eq!(production("game.example.org").unwrap(), "https://game.example.org/");
        for h in [
            "localhost",
            "127.0.0.1",
            "a@b.org",
            "a.org/test",
            "a.org:80",
            "a.org?b",
            "a.localhost",
        ] {
            assert!(production(h).is_err());
        }
    }
    #[test]
    fn review_is_per_revision() {
        let mut r = Review::default();
        assert!(!permits(&r, ""));
        r.seen = "one".into();
        assert!(!permits(&r, "one"));
        r.approved = "one".into();
        assert!(permits(&r, "one"));
        assert!(!permits(&r, "two"));
        r.bypass = true;
        assert!(permits(&r, "two"));
    }
}

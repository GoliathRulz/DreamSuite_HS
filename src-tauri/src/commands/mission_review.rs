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
    mission: String,
    action: String,
    port: Option<u16>,
    host: Option<String>,
    code: Option<String>,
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
            r = Review {
                port,
                host,
                ..Default::default()
            };
        }
        "local" => {
            if r.port < 1024 {
                return Err("Save a preview port first.".into());
            }
            let addr = std::net::SocketAddr::from(([127, 0, 0, 1], r.port));
            std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(500))
                .map_err(|_| "Start your project on this local port first.")?;
            app.opener()
                .open_url(format!("http://127.0.0.1:{}/", r.port), None::<&str>)
                .map_err(|e| e.to_string())?;
            r.seen = rev.clone();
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
    if !matches!(action, "view" | "live") {
        std::fs::write(&file, serde_json::to_vec(&r).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        key_log(&app, "you", "mission_review", "done", action);
    }
    Ok(
        serde_json::json!({"port":r.port,"host":r.host,"bypass":r.bypass,"approved":!r.bypass && permits(&r,&rev),"rev":rev,"detected":detected,"configured":file.exists()}),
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

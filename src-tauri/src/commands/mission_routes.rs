//! Mission destinations and activity. Never return credentials, workflow inputs or raw log contents.
//! Flow: show local settings first, fetch bounded GitHub activity only on request.
//! Works with: mission-routes.js, mission_review.rs and releases_runner.rs.
use crate::*;
use serde_json::{json, Value};

/// Only show known hosting choices from a saved plan.
fn provider(plan: &Value, k: &str) -> String {
    plan[k]
        .as_str()
        .filter(|s| matches!(*s, "local" | "aws" | "azure" | "render"))
        .unwrap_or_default()
        .into()
}

/// Distinguish the selected repository, actual origin, planned servers and configured public host.
#[tauri::command]
pub(crate) fn mission_routes(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<Value, String> {
    unlocked(&lk)?;
    let dir = mission_dir(&app, &id)?;
    let card = missions::card_at(&dir).ok_or("Refresh Missions.")?;
    let plan: Value = app
        .state::<VaultState>()
        .lock()
        .ok()
        .and_then(|mut v| v.read_intake(&dir.to_string_lossy()))
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let origin = missions::repo_in_git(&dir);
    let linked = origin
        .as_deref()
        .and_then(|s| s.split_once('/'))
        .is_some_and(|(o, r)| commands::remote_runner::registered(&app, o, r));
    let runner = if !linked {
        "unavailable"
    } else if runner_running() {
        "running"
    } else {
        "stopped"
    };
    let host = commands::mission_review::public_host(&app, &dir).or_else(|| {
        card.live_url
            .as_deref()
            .and_then(|s| reqwest::Url::parse(s).ok())
            .and_then(|u| u.host_str().map(str::to_owned))
    });
    Ok(
        json!({"origin":origin,"repo":card.repo,"dev":provider(&plan,"devHost"),"prod":provider(&plan,"prodHost"),"host":host,"runner":runner,"localRunner":if linked{runner::runner_name(&std::env::var("COMPUTERNAME").unwrap_or_default())}else{String::new()}}),
    )
}

/// Use short fields from the service without branch, account, path or payload data.
fn field(v: &Value, k: &str) -> String {
    v[k].as_str()
        .unwrap_or_default()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || "-_: .".contains(*c))
        .take(64)
        .collect()
}

/// Append one bounded page of activity without copying arbitrary event payloads.
fn activity(page: &Value, runs: bool, rows: &mut Vec<String>) {
    let list = if runs { &page["workflow_runs"] } else { page };
    for row in list.as_array().into_iter().flatten().take(30) {
        let at = field(row, "created_at");
        if runs {
            let status = if row["conclusion"].is_string() {
                "conclusion"
            } else {
                "status"
            };
            rows.push(format!(
                "{at} · Workflow #{} · {} · {}",
                row["run_number"].as_u64().unwrap_or_default(),
                field(row, "event"),
                field(row, status)
            ));
        } else {
            rows.push(format!(
                "{at} · {} · {}",
                field(row, "type").trim_end_matches("Event"),
                field(&row["payload"], "action")
            ));
        }
    }
}

/// Read only the active Mission. Local history remains available without a network or token.
#[tauri::command]
pub(crate) async fn mission_transactions(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<Value, String> {
    unlocked(&lk)?;
    if id != on_board()? {
        return Err("Switch to this Mission first.".into());
    }
    let dir = mission_dir(&app, &id)?;
    let card = missions::card_at(&dir).ok_or("Refresh Missions.")?;
    let origin = missions::repo_in_git(&dir);
    let mut rows = Vec::new();
    let mut notes = Vec::new();
    if let Ok(path) = audit_file(&app) {
        for row in keyhand::audit_read(&path, 500)
            .into_iter()
            .filter(|r| {
                r.mission == card.name
                    && (r.action.starts_with("runner_")
                        || matches!(r.action.as_str(), "push" | "open_pr" | "report_run" | "deploy"))
            })
            .take(40)
        {
            rows.push(format!(
                "{} · DreamSuite · {} · {}",
                comms::iso((row.at as i64).saturating_mul(1000)),
                row.action,
                row.outcome
            ));
        }
    }
    if let Some(repo) = origin.or(card.repo).and_then(|s| missions::repo_of(&s)) {
        let token = app
            .state::<VaultState>()
            .lock()
            .ok()
            .and_then(|mut v| v.with_key("GITHUB_TOKEN", |k| zeroize::Zeroizing::new(k.to_string())));
        let client = updates::client()?;
        for (kind, runs) in [("actions/runs", true), ("events", false)] {
            let mut q = client.get(format!("https://api.github.com/repos/{repo}/{kind}?per_page=30"));
            if let Some(k) = &token {
                q = q.bearer_auth(k.as_str());
            }
            let data = match q.send().await {
                Ok(r) if r.status().is_success() => r.json::<Value>().await.ok(),
                _ => None,
            };
            if let Some(data) = data {
                activity(&data, runs, &mut rows);
            } else {
                notes.push(format!(
                    "GitHub {kind} unavailable. Check access to {repo} and the vault."
                ));
            }
        }
    }
    unlocked(&lk)?;
    if id != on_board()? {
        return Err("Mission changed. Refresh.".into());
    }
    rows.sort_unstable_by(|a, b| b.cmp(a));
    Ok(json!({"rows":rows,"notes":notes}))
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Public activity never copies a raw actor, commit message or an uploaded payload.
    #[test]
    fn activity_uses_only_summary_fields() {
        let mut rows = vec![];
        activity(
            &json!([{"type":"PushEvent","actor":"private","payload":{"message":"private"}}]),
            false,
            &mut rows,
        );
        activity(
            &json!({"workflow_runs":[{"run_number":7,"event":"push","conclusion":"success","name":"private"}]}),
            true,
            &mut rows,
        );
        assert!(rows[0].contains("Push"));
        assert!(rows[1].contains("Workflow #7") && rows[1].contains("success"));
        assert!(!rows.join("").contains("private"));
        assert_eq!(provider(&json!({"prodHost":"render"}), "prodHost"), "render");
        assert_eq!(provider(&json!({"devHost":"https://private"}), "devHost"), "");
    }
}

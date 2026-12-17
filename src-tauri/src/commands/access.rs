//! Permission evidence from fixed client settings only. Never a transcript, path from the page or raw rule.
//! Flow: startup, a new bridge, hourly due check or Scan now -> compare -> local report and shared summary.
//! Works with: agent_links.rs, keys_and_views.rs, ui/app-security.js, web/server/lib/ai.mjs.
use crate::*;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::sync::Mutex;

/// Serialize refreshes so a late result cannot replace a newer comparison.
static SCAN: Mutex<()> = Mutex::new(());
/// A week in seconds.
const WEEK: u64 = 7 * 86400;
/// Local state location, separate from project files.
fn location(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("access-check.json"))
}
/// Read only summaries previously made by this module.
fn previous(app: &tauri::AppHandle) -> Value {
    location(app)
        .ok()
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or(Value::Null)
}
/// Exclude fingerprints and local identities even in the local webview.
pub(crate) fn report(app: &tauri::AppHandle) -> Value {
    let v = previous(app);
    let rows:Vec<_>=v["rows"].as_array().into_iter().flatten().map(|r|json!({"agent":r["agent"],"source":r["source"],"mission":r["mission"],"state":r["state"],"flags":r["flags"],"changed":r["changed"],"verified":r["verified"]})).collect();
    json!({"at":v["at"],"rows":rows})
}
/// Fixed labels and a local digest, never the rules themselves.
fn classify(text: &str, codex: bool) -> Option<(Vec<&'static str>, String)> {
    let mut flags = vec![];
    let selected = if codex {
        let t = text.parse::<toml_edit::DocumentMut>().ok()?;
        let word = |k: &str| t.get(k).and_then(|x| x.as_str()).unwrap_or("");
        for mode in [word("sandbox_mode"), word("default_permissions")] {
            match mode.trim_start_matches(':') {
                "danger-full-access" => flags.push("full"),
                "workspace" | "workspace-write" => flags.push("workspace"),
                "read-only" => flags.push("read"),
                "" => (),
                _ => flags.push("custom"),
            }
        }
        if word("approval_policy") == "never" {
            flags.push("silent");
        }
        if t.get("sandbox_workspace_write")
            .and_then(|x| x.get("network_access"))
            .and_then(|x| x.as_bool())
            == Some(true)
        {
            flags.push("network");
        }
        if [
            "permissions",
            "profiles",
            "projects",
            "computer_use",
            "mcp_servers",
            "sandbox_workspace_write",
        ]
        .iter()
        .any(|k| t.get(k).is_some())
        {
            flags.push("custom");
        }
        [
            "sandbox_mode",
            "approval_policy",
            "default_permissions",
            "sandbox_workspace_write",
            "permissions",
            "profiles",
            "projects",
            "computer_use",
            "mcp_servers",
            "profile",
        ]
        .map(|k| t.get(k).map(|v| v.to_string()))
        .to_vec()
    } else {
        let v = serde_json::from_str::<Value>(text).ok()?;
        v.as_object()?;
        let p = &v["permissions"];
        if !p.is_null() && !p.is_object() {
            return None;
        }
        match p["defaultMode"].as_str() {
            Some("bypassPermissions") => flags.push("bypass"),
            Some("acceptEdits") => flags.push("edits"),
            Some("auto") => flags.push("auto"),
            _ => (),
        }
        for (k, label) in [
            ("allow", "allow"),
            ("ask", "ask"),
            ("deny", "deny"),
            ("additionalDirectories", "extra"),
        ] {
            if !p[k].is_null() && !p[k].as_array()?.is_empty() {
                flags.push(label);
            }
        }
        for rule in p["allow"].as_array().into_iter().flatten() {
            let tag = match rule.as_str()?.split('(').next()? {
                "Bash" | "PowerShell" => "shell",
                "Write" | "Edit" => "write",
                "Read" => "files",
                "WebFetch" | "WebSearch" => "network",
                _ => "custom",
            };
            if !flags.contains(&tag) {
                flags.push(tag);
            }
        }
        if v.get("hooks").is_some() || v.get("enabledMcpjsonServers").is_some() {
            flags.push("custom");
        }
        [
            "permissions",
            "hooks",
            "sandbox",
            "enabledMcpjsonServers",
            "enableAllProjectMcpServers",
            "disabledMcpjsonServers",
        ]
        .map(|k| v.get(k).map(|v| v.to_string()))
        .to_vec()
    };
    Some((
        flags,
        format!("{:x}", Sha256::digest(serde_json::to_vec(&selected).ok()?)),
    ))
}
/// Do not follow project redirects or consume device streams.
fn inspect(root: &Path, parts: &[&str], codex: bool) -> Option<(Vec<&'static str>, String)> {
    use std::io::Read;
    let mut p = root.to_path_buf();
    if !root.is_dir() {
        return None;
    }
    for part in parts {
        p.push(part);
        let m = match p.symlink_metadata() {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Some((vec![], "absent".into())),
            Err(_) => return None,
            Ok(m) => m,
        };
        if m.is_symlink() {
            return None;
        }
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if m.file_attributes() & 0x400 != 0 {
                return None;
            }
        }
    }
    if !p.is_file() || !p.canonicalize().ok()?.starts_with(root.canonicalize().ok()?) {
        return None;
    }
    let mut text = String::new();
    if std::fs::File::open(p)
        .ok()?
        .take(524289)
        .read_to_string(&mut text)
        .ok()?
        > 524288
    {
        return None;
    }
    classify(text.trim_start_matches('\u{feff}'), codex)
}
/// A failed read preserves the previous evidence, marked unverified. Changes stay dated on repeat scans.
fn compare(old: &Value, result: Option<(Vec<&str>, String)>, at: u64) -> Value {
    let Some((flags, digest)) = result else {
        return json!({"state":"unknown","flags":old["flags"],"verified":old["verified"],"digest":old["digest"],"changed":old["changed"]});
    };
    let changed = if old["digest"].as_str().is_some_and(|s| s != digest) {
        json!(at)
    } else {
        old["changed"].clone()
    };
    json!({"state":if digest=="absent"{"missing"}else{"read"},"flags":flags,"verified":at,"digest":digest,"changed":changed})
}
/// Compare each known Mission independently. Only trusted card roots and fixed relative names are used.
fn scan(app: &tauri::AppHandle) -> Result<(), String> {
    let _guard = SCAN.lock().map_err(|_| "scan unavailable")?;
    let old = previous(app);
    let at = link::now();
    let mut rows = vec![];
    let mut add = |agent: &str, source: &str, id: &str, name: &str, root: &Path, parts: &[&str]| {
        let prior = old["rows"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|r| r["id"] == id && r["agent"] == agent && r["source"] == source)
            .unwrap_or(&Value::Null);
        let mut r = compare(prior, inspect(root, parts, agent == "codex"), at);
        r["id"] = json!(id);
        r["agent"] = json!(agent);
        r["source"] = json!(source);
        r["mission"] = json!(name);
        rows.push(r);
    };
    if let Some((d, _)) = agentcfg::Agent::Codex.place() {
        add("codex", "user", "", "", &d, &["config.toml"]);
    }
    if let Some((d, _)) = agentcfg::Agent::ClaudeCode.place() {
        add("claudecode", "user", "", "", &d, &[".claude", "settings.json"]);
    }
    for (id, name, d) in mission_folders(app) {
        add("codex", "project", &id, &name, &d, &[".codex", "config.toml"]);
        add("claudecode", "project", &id, &name, &d, &[".claude", "settings.json"]);
        add(
            "claudecode",
            "local",
            &id,
            &name,
            &d,
            &[".claude", "settings.local.json"],
        );
    }
    if rows.is_empty() {
        return Err("No settings locations available".into());
    }
    let file = location(app)?;
    let tmp = file.with_extension("tmp");
    std::fs::write(&tmp, json!({"at":at,"rows":rows}).to_string())
        .and_then(|_| std::fs::rename(tmp, file))
        .map_err(|_| "Cannot save the permission report".to_owned())
}
/// Queue a background check without holding the bridge or blocking the window.
pub(crate) fn schedule(app: &tauri::AppHandle) {
    use std::sync::atomic::{AtomicBool, Ordering};
    // Many clients can start together. A single scan covers all registered Missions.
    static BUSY: AtomicBool = AtomicBool::new(false);
    if BUSY.swap(true, Ordering::AcqRel) {
        return;
    }
    let a = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(e) = scan(&a) {
            health_note(&a, "access", &e);
        }
        BUSY.store(false, Ordering::Release);
    });
}
/// Catch overdue scans after sleep. Never wait another week on a clock rollback.
pub(crate) fn due(app: &tauri::AppHandle) {
    let then = previous(app)["at"].as_u64().unwrap_or(0);
    let at = link::now();
    if at < then || at - then >= WEEK {
        schedule(app);
    }
}
/// Manual rescan from the unlocked PC.
#[tauri::command]
pub(crate) async fn access_scan(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<(), String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || scan(&app))
        .await
        .map_err(|_| "Scan interrupted".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn weekly_comparison_keeps_evidence_without_raw_rules() {
        let text = r#"{"permissions":{"allow":["Bash(PRIVATE)"],"deny":["Read"]}}"#;
        let first = compare(&Value::Null, classify(text, false), 1);
        assert!(first["flags"].to_string().contains("shell"));
        assert!(!first.to_string().contains("PRIVATE"));
        let failed = compare(&first, classify("{", false), 10);
        assert_eq!(failed["verified"], 1);
        assert_eq!(failed["state"], "unknown");
        let after = compare(&failed, classify(&text.replace("PRIVATE", "NEW"), false), 20);
        assert_eq!(after["changed"], 20);
        assert_eq!(
            compare(&after, classify(&text.replace("PRIVATE", "NEW"), false), 30)["changed"],
            20
        );
        let full = classify("sandbox_mode='danger-full-access'\napproval_policy='never'", true).unwrap();
        assert_eq!(full.0, ["full", "silent"]);
    }
}

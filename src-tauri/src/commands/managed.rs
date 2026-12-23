//! Managed updates and full local evidence before sending a Mission.
//! Flow: signed sync registers a temporary read capability. The locked client checks twice before install.
//! Works with: devices.rs, safety.rs, keyhand.rs, web/server/lib/link.mjs and Team inventory.
use crate::*;
use std::path::Path;

/// The component versions an administrator can require without seeing local files.
pub(crate) fn components(app: &tauri::AppHandle) -> String {
    let Ok(kit) = kit_dir(app).and_then(|dir| manifest::read_source(&dir)) else {
        return String::new();
    };
    let versions = installed_versions(app);
    let part = |id: &str, fallback: &str| {
        versions
            .get(id)
            .and_then(|v| v.as_ref())
            .map(ToString::to_string)
            .unwrap_or_else(|| fallback.to_owned())
    };
    format!(
        "{}/{}/{}",
        kit.version,
        part("rules", "bundled"),
        part("amazing3d", "none")
    )
}

/// A random RAM-only ticket for reading one approved public version. Never sends the signing seed.
pub(crate) struct Ticket {
    pub device: String,
    pub origin: String,
    token: zeroize::Zeroizing<String>,
}
impl Ticket {
    /// Bind the ticket to the original Admin and device.
    pub fn new(cfg: &link::Cfg) -> Option<Self> {
        let mut bytes = [0u8; 32];
        getrandom::fill(&mut bytes).ok()?;
        Some(Self {
            device: cfg.device.clone(),
            origin: cfg.origin.clone(),
            token: zeroize::Zeroizing::new(manifest::sha256_hex(&bytes)),
        })
    }
    /// Only a hash goes in signed sync.
    pub fn hash(&self) -> String {
        manifest::sha256_hex(self.token.as_bytes())
    }
    /// Do not poll an unlinked or replaced Admin.
    pub fn matches(&self, cfg: &link::Cfg) -> bool {
        self.origin == cfg.origin && self.device == cfg.device
    }
    /// A poll can return a version only. The updater supplies the signed package from its fixed source.
    pub async fn approved(&self, app: &tauri::AppHandle) -> Option<String> {
        let cfg = link::read(&data_dir(app).ok()?)?;
        if !self.matches(&cfg) || !enabled(app) || !idle(app) {
            return None;
        }
        let reply = link::client()
            .ok()?
            .post(format!("{}/api/link/away", self.origin.trim_end_matches('/')))
            .bearer_auth(self.token.as_str())
            .send()
            .await
            .ok()?
            .error_for_status()
            .ok()?;
        if reply.content_length().is_some_and(|n| n > 256) {
            return None;
        }
        let v: serde_json::Value = reply.json().await.ok()?;
        let target = v["target"].as_str()?;
        updates::Version::parse(target)?;
        Some(target.to_owned())
    }
}
/// A separate opt-in leaves ordinary self-patching unchanged for personal machines.
pub(crate) fn enabled(app: &tauri::AppHandle) -> bool {
    settings_file(app).is_ok_and(|f| place::read(&f).away_updates) && auto_patch_on(app)
}
/// Keep a busy worker, active installer or unlocked desktop running.
pub(crate) fn idle(app: &tauri::AppHandle) -> bool {
    app.state::<LockState>().lock().is_ok_and(|l| l.is_locked())
        && app.state::<CrewShared>().lock().is_ok_and(|g| g.live.is_none())
        && app.state::<InstallBusy>().lock().is_ok_and(|g| !*g)
        && !runner_running()
        && agent_lights(app.clone()).is_ok_and(|l| l.agents.iter().all(|a| a.live == 0))
}
/// Reject selected checks, cached results, accepted failures and evidence for another revision.
pub(crate) fn full_run(record: &serde_json::Value, head: &str, tree: &str) -> bool {
    let required = ["compatibility", "regression", "functional", "security", "accessibility"];
    record["kind"] == "precheck"
        && record["result"] == "pass"
        && record["scope"]["mode"] == "all"
        && record["git"]["commit"] == head
        && record["git"]["tree"] == tree
        && record["git"]["dirty"] == false
        && record["suites"].as_array().is_some_and(|rows| {
            rows.iter().all(|r| r["r"] == "pass") && required.iter().all(|name| rows.iter().any(|r| r["s"] == *name))
        })
}
/// Recheck the live revision after local checks, including a transition from standard to managed.
pub(crate) fn confirm(origin: String, stamp: String, managed: bool, deploy: &'static str) -> Result<(), String> {
    let held = "Admin policy changed or is unavailable. Sync with Admin before pushing.";
    if stamp.len() != 64 {
        return Err(held.into());
    }
    let verified = std::thread::spawn(move || {
        tauri::async_runtime::block_on(async move {
            let reply = link::client()
                .ok()?
                .post(format!("{}/api/link/policy", origin.trim_end_matches('/')))
                .timeout(std::time::Duration::from_secs(8))
                .header("X-DS-Deploy", deploy)
                .bearer_auth(stamp)
                .send()
                .await
                .ok()?
                .error_for_status()
                .ok()?;
            let v: serde_json::Value = reply.json().await.ok()?;
            Some(
                v["valid"] == true
                    && (deploy.is_empty() || v["production"] == true)
                    && (!managed || (v["admin"] == env!("CARGO_PKG_VERSION") && v["rulesCurrent"] == true)),
            )
        })
    })
    .join()
    .ok()
    .flatten();
    if verified == Some(true) {
        Ok(())
    } else {
        Err(held.into())
    }
}

/// A managed push must have a fresh policy, matching components, a clean tree and full coverage.
pub(crate) fn gate(app: &tauri::AppHandle, dir: &Path) -> Result<Option<String>, String> {
    commands::prototype::ordinary(app, dir)?;
    let Some(cfg) = link::read(&data_dir(app)?) else {
        return Ok(None);
    };
    let binding = app.state::<LinkState>();
    let state = binding.lock().map_err(|_| "Device report busy")?;
    let (origin, stamp) = state.stamp.clone();
    let policy = state.policy.clone();
    drop(state);
    let Some((device, at, managed, current, versions)) = policy else {
        return Err("Sync with the linked Admin before pushing.".into());
    };
    if cfg.origin != origin || cfg.device != device || at.elapsed().as_secs() > 90 {
        return Err("Refresh the linked Admin connection before pushing.".into());
    }
    if !managed {
        confirm(origin, stamp, false, "")?;
        return Ok(None);
    }
    if !current || versions != components(app) {
        return Err("Admin requires the current app and shared components. Update this PC and sync again.".into());
    }
    let installed = std::fs::read_to_string(dir.join("harness/CHANGELOG.md")).unwrap_or_default();
    let kit = versions.split('/').next().unwrap_or_default();
    if !installed
        .lines()
        .find(|line| line.starts_with("## "))
        .is_some_and(|line| line.split_whitespace().nth(1).map(|v| v.trim_end_matches(',')) == Some(kit))
    {
        return Err("Update the Mission kit in Setup before running enterprise checks.".into());
    }
    let head = crew::git(dir, &["rev-parse", "HEAD"])?;
    let tree = crew::git(dir, &["rev-parse", "HEAD^{tree}"])?;
    if !crew::git(dir, &["status", "--porcelain"])?.trim().is_empty() {
        return Err("Commit changes before running all checks.".into());
    }
    let held="Run all checks without reuse on this commit, including compatibility, regression, functional, security and accessibility.";
    let log = dreamsuite_core::recent_log::recent(dir, false, 1).map_err(|_| held)?;
    let record = log.lines().rev().find(|s| !s.trim().is_empty()).ok_or(held)?;
    if !full_run(
        &serde_json::from_str(record).map_err(|_| held)?,
        head.trim(),
        tree.trim(),
    ) {
        return Err(held.into());
    }
    keyhand::receipt(dir, &engine::node_path()?)?;
    confirm(origin, stamp, true, "")?;
    Ok(Some(head.trim().to_owned()))
}

/// Verify the already resolved publication head before sending a snapshot.
pub(crate) fn publish_gate(app: &tauri::AppHandle, dir: &Path, head: &str) -> Result<(), String> {
    if gate(app, dir)?.is_some_and(|sha| sha != head.trim()) {
        return Err("Commit changed during publication. Run checks again.".into());
    }
    Ok(())
}

/// Check the linked Mission and current technology review before a deployment.
pub(crate) fn production(app: &tauri::AppHandle, action: &'static str) -> Result<(), String> {
    let Some(cfg) = link::read(&data_dir(app)?) else {
        return Ok(());
    };
    let (_, card) = link_info(app);
    let state = app.state::<LinkState>();
    let l = state.lock().map_err(|_| "Device busy")?;
    if !sync_matches(l.synced.as_ref(), &cfg.device, &card) || l.stamp.0 != cfg.origin {
        return Err("Sync this device and Mission before deploying.".into());
    }
    let (origin, stamp) = l.stamp.clone();
    drop(l);
    confirm(origin, stamp, false, action).map_err(|_| {
        "Production held. Check the linked Mission, current rules and technology decisions in Admin.".into()
    })
}

/// Check the latest receipt against this exact device and Mission.
fn sync_matches(receipt: Option<&(String, String, String, std::time::Instant)>, pc: &str, card: &str) -> bool {
    receipt.is_some_and(|(device, id, _, at)| device == pc && id == card && at.elapsed().as_secs() < 90)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn solo_sync_may_be_empty_but_must_be_current_and_bound() {
        let at = std::time::Instant::now();
        let receipt = ("pc".to_string(), "mission".to_string(), String::new(), at);
        assert!(sync_matches(Some(&receipt), "pc", "mission"));
        assert!(!sync_matches(Some(&receipt), "other", "mission"));
        assert!(!sync_matches(Some(&receipt), "pc", "other"));
        assert!(!sync_matches(None, "pc", "mission"));
        let stale = (receipt.0, receipt.1, receipt.2, at - std::time::Duration::from_secs(91));
        assert!(!sync_matches(Some(&stale), "pc", "mission"));
    }
    #[test]
    fn require_every_suite_for_the_exact_clean_revision() {
        let mut r = serde_json::json!({"kind":"precheck","result":"pass","scope":{"mode":"all"},"git":{"commit":"a","tree":"b","dirty":false},"suites":[{"s":"compatibility","r":"pass"},{"s":"functional","r":"pass"},{"s":"regression","r":"pass"},{"s":"security","r":"pass"},{"s":"accessibility","r":"pass"}]});
        assert!(full_run(&r, "a", "b"));
        assert!(!full_run(&r, "x", "b"));
        assert!(!full_run(&r, "a", "x"));
        for mode in ["named", "changed"] {
            r["scope"]["mode"] = mode.into();
            assert!(!full_run(&r, "a", "b"));
        }
        r["scope"]["mode"] = "all".into();
        for result in ["kept", "fail", "running", "skip"] {
            r["suites"][0]["r"] = result.into();
            assert!(!full_run(&r, "a", "b"));
        }
        r["suites"].as_array_mut().unwrap().remove(0);
        assert!(!full_run(&r, "a", "b"));
    }
}

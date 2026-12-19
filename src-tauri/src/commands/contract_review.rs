//! Share only a specific open contract on the paired Admin.
//! Flow: persist the owner's selection, poll in the normal signed loop, apply once, confirm.
//! Works with: contracts.mjs, devices.rs, voice_comms.rs and comms.rs.
use crate::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::Path;

#[derive(Serialize, Deserialize)]
struct Ticket {
    id: String,
    binding: String,
    mission: String,
    contract: String,
    revision: String,
    expires: u64,
    receipt: String,
    #[serde(default)]
    head: String,
    #[serde(default)]
    result: String,
}

/// Pairing and workspace changes invalidate earlier consent.
fn binding(app: &tauri::AppHandle, cfg: &link::Cfg) -> Result<String, String> {
    Ok(format!(
        "{:x}",
        Sha256::digest(serde_json::to_vec(&(&cfg.origin, &cfg.device, chosen_root(app)?)).map_err(|e| e.to_string())?)
    ))
}

/// Only offer an immutable source revision with a tracked precheck entry point.
fn clean_head(dir: &Path) -> Result<String, String> {
    let dirty = crew::git(
        dir,
        &[
            "status",
            "--porcelain",
            "--untracked-files=all",
            "--",
            ".",
            ":(exclude).dreamsuite/contracts.json",
        ],
    )?;
    if !dirty.is_empty() {
        return Err("Commit project changes before offering a precheck. You can still send the contract alone.".into());
    }
    crew::git(dir, &["ls-files", "--error-unmatch", "harness/bin/precheck.mjs"])?;
    crew::git(dir, &["rev-parse", "--verify", "HEAD"])
}

/// Check again inside the worker. Only the existing local report action is reachable.
fn run_once(app: &tauri::AppHandle, t: &Ticket, dir: &Path) -> Result<bool, String> {
    let cfg = link::read(&data_dir(app)?).ok_or("PC unlinked")?;
    let ctx = key_ctx(app)?;
    if ctx.project != dir
        || t.head.is_empty()
        || link::now() >= t.expires
        || binding(app, &cfg)? != t.binding
        || clean_head(dir)? != t.head
        || key_blocked(app).is_some()
    {
        return Err("Check the Mission, signed link and vault.".into());
    }
    let a = keyhand::action("report_run").ok_or("Unknown precheck")?;
    key_log(app, "admin", a.id, "approved", &t.id);
    let reply = key_execute(app, "admin", a, &ctx);
    Ok(reply.ok && reply.text.lines().next() == Some("precheck exit code 0"))
}

/// Store no requirements, answers or credentials in the outbox.
pub(crate) fn queue(
    app: &tauri::AppHandle,
    mission: &str,
    contract: &str,
    shown: &str,
    offer: bool,
) -> Result<Vec<comms::Contract>, String> {
    let data = data_dir(app)?;
    let cfg = link::read(&data).ok_or("Link this PC to your web Admin first.")?;
    let dir = mission_dir(app, mission)?;
    let items = comms::list(&dir)?;
    let c = items
        .iter()
        .find(|c| c.id == contract && c.status == "needs-you")
        .ok_or("Refresh the open contract.")?;
    let expected: comms::Contract = serde_json::from_str(shown).map_err(|_| "Refresh this contract.")?;
    if comms::revision(c) != comms::revision(&expected) {
        return Err("This contract changed. Review it again.".into());
    }
    let mut nonce = [0u8; 32];
    getrandom::fill(&mut nonce).map_err(|_| "Cannot create a request.")?;
    let id = format!("{:x}", Sha256::digest(nonce));
    let ticket = Ticket {
        id,
        binding: binding(app, &cfg)?,
        mission: mission.into(),
        contract: contract.into(),
        revision: comms::revision(c),
        expires: link::now() + 86400,
        receipt: String::new(),
        result: String::new(),
        head: if offer { clean_head(&dir)? } else { String::new() },
    };
    // A second click must not leave two approval prompts for the same contract.
    static QUEUE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = QUEUE.lock().map_err(|_| "Review queue unavailable.")?;
    let mut count = 0;
    for entry in std::fs::read_dir(&data)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with("contract-review-"))
    {
        let Some(other) = std::fs::read(entry.path())
            .ok()
            .and_then(|b| serde_json::from_slice::<Ticket>(&b).ok())
        else {
            continue;
        };
        if other.binding == ticket.binding && other.expires > link::now() {
            if other.mission == ticket.mission && other.contract == ticket.contract && other.revision == ticket.revision
            {
                return Err("Already queued. Check Waiting for you in Admin.".into());
            }
            count += 1;
        }
    }
    if count >= 10 {
        return Err("Finish an existing review before sending another.".into());
    }
    let file = data.join(format!("contract-review-{}.json", ticket.id));
    std::fs::write(file, serde_json::to_vec(&ticket).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(items)
}

/// Re-fetch locally, never accept content or a path from the server.
async fn exchange(
    client: &reqwest::Client,
    app: &tauri::AppHandle,
    cfg: &mut link::Cfg,
    seed: &[u8; 32],
    file: &Path,
    mut t: Ticket,
) -> Result<(), String> {
    if link::now() > t.expires + 86400 {
        return std::fs::remove_file(file).map_err(|e| e.to_string());
    }
    if binding(app, cfg)? != t.binding {
        return Ok(());
    }
    let dir = mission_dir(app, &t.mission)?;
    let card = missions::card_at(&dir).ok_or("Missing Mission")?;
    let items = comms::list(&dir)?;
    let c = items.iter().find(|c| c.id == t.contract).ok_or("Missing contract")?;
    let marker = format!("Admin 2FA approval {}", t.id);
    if t.receipt.is_empty() {
        if c.history.iter().any(|l| l.words.as_ref() == Some(&marker)) {
            t.receipt = "applied".into();
        } else if t.revision != comms::revision(c) || link::now() >= t.expires {
            t.receipt = "stale".into();
        }
    }
    let mut payload = json!({"id":t.id,"revision":t.revision});
    if t.receipt.is_empty() {
        payload["work"] = json!({"mission":card.name,"contract":c.id,"title":c.title,"need":c.need,"scope":c.scope,"done":c.done,"checks":c.checks,"waits_on":c.waits_on});
    } else {
        payload["receipt"] = json!(t.receipt);
        payload["result"] = json!(if t.result.is_empty() { "unconfirmed" } else { &t.result });
    }
    if t.receipt.is_empty() && !t.head.is_empty() {
        payload["work"]["head"] = json!(t.head);
    }
    let reply = link::call::<Value>(client, cfg, seed, "/api/link/contracts", &payload).await?;
    if reply["id"] != t.id || reply["revision"] != t.revision {
        return Err("Mismatched contract receipt".into());
    }
    unlocked(&app.state::<LockState>())?;
    let current = link::read(&data_dir(app)?).ok_or("PC unlinked")?;
    if binding(app, &current)? != t.binding || mission_dir(app, &t.mission)? != dir {
        return Err("Pairing or Mission changed".into());
    }
    match reply["state"].as_str() {
        Some("approved") if t.receipt.is_empty() && link::now() < t.expires => {
            let report = reply["report"] == true;
            if report
                && (t.head.is_empty()
                    || clean_head(&dir).ok().as_ref() != Some(&t.head)
                    || key_ctx(app)?.project != dir)
            {
                t.receipt = "stale".into();
                return std::fs::write(file, serde_json::to_vec(&t).map_err(|e| e.to_string())?)
                    .map_err(|e| e.to_string());
            }
            comms::approve_revision(&dir, &t.contract, &t.revision, &marker, &comms::iso(now_ms()))?;
            t.receipt = "applied".into();
            std::fs::write(file, serde_json::to_vec(&t).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
            let _ = needs_scan(app);
            use tauri::Emitter;
            let _ = app.emit("contract-reviewed", &t.mission);
            if report {
                REPORTS
                    .lock()
                    .map_err(|_| "Report lock unavailable")?
                    .insert(file.to_owned(), "running");
                let task_app = app.clone();
                let path = file.to_owned();
                let _worker = tauri::async_runtime::spawn_blocking(move || {
                    let outcome = run_once(&task_app, &t, &dir);
                    health_note(
                        &task_app,
                        "contracts",
                        if matches!(outcome, Ok(true)) {
                            "Contract precheck passed."
                        } else {
                            "Contract precheck did not pass. Check Runs."
                        },
                    );
                    if let Ok(mut pending) = REPORTS.lock() {
                        pending.insert(
                            path,
                            if matches!(outcome, Ok(true)) {
                                "passed"
                            } else {
                                "failed"
                            },
                        );
                    }
                });
            }
        }
        Some("applied" | "declined" | "stale" | "expired") => {
            if let Ok(mut reports) = REPORTS.lock() {
                reports.remove(file);
            }
            std::fs::remove_file(file).map_err(|e| e.to_string())?;
        }
        _ => {}
    }
    Ok(())
}

/// A process restart never repeats a key use. An interrupted report remains unconfirmed.
static REPORTS: std::sync::Mutex<std::collections::BTreeMap<std::path::PathBuf, &'static str>> =
    std::sync::Mutex::new(std::collections::BTreeMap::new());

/// Use the existing sequence counter. Never run a background sign-in.
pub(crate) async fn poll(client: &reqwest::Client, app: &tauri::AppHandle, cfg: &mut link::Cfg, seed: &[u8; 32]) {
    let Ok(data) = data_dir(app) else { return };
    let Ok(entries) = std::fs::read_dir(data) else { return };
    for entry in entries
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with("contract-review-"))
    {
        let file = entry.path();
        let Some(mut ticket) = std::fs::read(&file)
            .ok()
            .and_then(|b| serde_json::from_slice::<Ticket>(&b).ok())
        else {
            continue;
        };
        if let Ok(reports) = REPORTS.lock() {
            if let Some(result) = reports.get(&file) {
                if *result == "running" {
                    continue;
                }
                ticket.result = (*result).into();
            }
        }
        if unlocked(&app.state::<LockState>()).is_err() {
            break;
        }
        if exchange(client, app, cfg, seed, &file, ticket).await.is_err() {
            health_note(
                app,
                "contracts",
                "Cannot confirm contract review. Check pairing and refresh Admin.",
            );
        }
    }
}

// An agreed contract offers one keyless local test. No signing key survives the vault lock.
struct RemoteOrder {
    id: String,
    binding: String,
    mission: String,
    contract: String,
    revision: String,
    head: String,
    token: zeroize::Zeroizing<String>,
    expires: u64,
    registered: bool,
    result: Option<&'static str>,
}

/// Keep one invitation in memory for this running PC.
static ORDER: std::sync::Mutex<Option<RemoteOrder>> = std::sync::Mutex::new(None);
/// Prevent a second local order during network or test activity.
static PROCESSING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Only an active, verified, clean Mission can offer tests while the vault is closed.
fn trusted(app: &tauri::AppHandle, mission: &str) -> Result<(std::path::PathBuf, String), String> {
    let dir = mission_dir(app, mission)?;
    if key_ctx(app)?.project != dir {
        return Err("Select this Mission first.".into());
    }
    admin::verify_install(&kit_dir(app)?, &dir.join("harness"))?;
    let head = clean_head(&dir)?;
    Ok((dir, head))
}

/// Local owner approval is required before any invitation goes to Admin.
pub(crate) fn prepare(
    app: &tauri::AppHandle,
    mission: &str,
    contract: &str,
    shown: &str,
) -> Result<Vec<comms::Contract>, String> {
    let cfg = link::read(&data_dir(app)?).ok_or("Pair this PC first.")?;
    let (dir, head) = trusted(app, mission)?;
    let items = comms::list(&dir)?;
    let c = items
        .iter()
        .find(|c| c.id == contract && c.status == "agreed")
        .ok_or("Select an agreed contract.")?;
    let expected: comms::Contract = serde_json::from_str(shown).map_err(|_| "Refresh Contracts.")?;
    if comms::revision(c) != comms::revision(&expected) {
        return Err("Refresh this changed contract.".into());
    }
    let mut bytes = zeroize::Zeroizing::new([0u8; 64]);
    getrandom::fill(&mut *bytes).map_err(|_| "Could not prepare an order.")?;
    let mut slot = ORDER.lock().map_err(|_| "Order unavailable.")?;
    if PROCESSING.load(std::sync::atomic::Ordering::SeqCst) || slot.as_ref().is_some_and(|o| link::now() < o.expires) {
        return Err("An order already exists. Check Devices in Admin.".into());
    }
    *slot = Some(RemoteOrder {
        id: manifest::sha256_hex(&bytes[..32]),
        binding: binding(app, &cfg)?,
        mission: mission.into(),
        contract: contract.into(),
        revision: comms::revision(c),
        head,
        token: zeroize::Zeroizing::new(manifest::sha256_hex(&bytes[32..])),
        expires: link::now() + 86400,
        registered: false,
        result: None,
    });
    Ok(items)
}

/// Consume only a fixed response from the original linked Admin.
async fn contact(client: &reqwest::Client, cfg: &link::Cfg, o: &RemoteOrder, action: &str) -> Option<String> {
    let answer=client.post(format!("{}/api/link/work-contact",cfg.origin.trim_end_matches('/')))
 .json(&json!({"device":cfg.device,"id":o.id,"revision":o.revision,"head":o.head,"token":o.token.as_str(),"action":action}))
 .send().await.ok()?;
    if answer.status().as_u16() == 409 {
        return Some("off".into());
    }
    let response = answer.error_for_status().ok()?;
    if !response.content_length().is_some_and(|n| n <= 512) {
        return None;
    }
    let v = response.json::<Value>().await.ok()?;
    if v["id"] != o.id {
        return None;
    }
    Some(v["state"].as_str()?.to_string())
}

/// Never start a different revision, even if it changed after the atomic claim.
fn matches_order(app: &tauri::AppHandle, o: &RemoteOrder) -> Result<std::path::PathBuf, String> {
    let cfg = link::read(&data_dir(app)?).ok_or("Device unlinked")?;
    if link::now() >= o.expires || binding(app, &cfg)? != o.binding {
        return Err("Order expired".into());
    }
    let (dir, head) = trusted(app, &o.mission)?;
    if head != o.head
        || !comms::list(&dir)?
            .iter()
            .any(|c| c.id == o.contract && c.status == "agreed" && comms::revision(c) == o.revision)
    {
        return Err("Work changed".into());
    }
    Ok(dir)
}

/// The only available operation has fixed arguments and no reporting credential.
fn perform(app: &tauri::AppHandle, o: &RemoteOrder) -> Result<bool, String> {
    let dir = matches_order(app, o)?;
    if !commands::managed::idle(app) {
        return Ok(false);
    }
    let (code, _) = keyhand::check_suites(&dir, &engine::node_path()?, true)?;
    Ok(code == 0 && matches_order(app, o).is_ok())
}

/// Register during signed sync. With no vault, poll only an already registered capability.
async fn advance(
    app: &tauri::AppHandle,
    client: &reqwest::Client,
    cfg: &mut link::Cfg,
    seed: Option<&[u8; 32]>,
    mut o: RemoteOrder,
) -> Option<RemoteOrder> {
    if link::now() >= o.expires || binding(app, cfg).ok()? != o.binding {
        return None;
    }
    if !o.registered {
        let Some(seed) = seed else { return Some(o) };
        let dir = matches_order(app, &o).ok()?;
        let card = missions::card_at(&dir)?;
        let items = comms::list(&dir).ok()?;
        let c = items.iter().find(|c| c.id == o.contract)?;
        let v = json!({"id":o.id,"revision":o.revision,"head":o.head,"proof":manifest::sha256_hex(o.token.as_bytes()),"mission":card.name,"title":c.title});
        let r = link::call::<Value>(client, cfg, seed, "/api/link/work-offer", &v)
            .await
            .ok()?;
        if r["id"] != o.id {
            return None;
        }
        o.registered = true;
    }
    if let Some(result) = o.result {
        return if contact(client, cfg, &o, result).await.is_some() {
            None
        } else {
            Some(o)
        };
    }
    match contact(client, cfg, &o, "poll").await.as_deref() {
        Some("approved") if seed.is_none() && commands::managed::idle(app) => {}
        Some("ready" | "approved") | None => return Some(o),
        _ => return None,
    }
    if matches_order(app, &o).is_err() {
        o.result = Some("stale");
        return Some(o);
    }
    if contact(client, cfg, &o, "claim").await.as_deref() != Some("claimed") {
        return None;
    }
    let task = app.clone();
    let mut finished = tauri::async_runtime::spawn_blocking(move || {
        let passed = matches!(perform(&task, &o), Ok(true));
        health_note(
            &task,
            "contracts",
            if passed {
                "Remote local check passed."
            } else {
                "Remote local check did not pass."
            },
        );
        o.result = Some(if passed { "passed" } else { "failed" });
        o
    })
    .await
    .ok()?;
    finished.expires = finished.expires.min(link::now() + 300);
    Some(finished)
}

/// One poll loop owns the slot. Restarting the PC forgets it and cannot repeat work.
pub(crate) async fn remote(
    app: &tauri::AppHandle,
    client: &reqwest::Client,
    cfg: &mut link::Cfg,
    seed: Option<&[u8; 32]>,
) {
    let Some(o) = ORDER.lock().ok().and_then(|mut slot| {
        let o = slot.take()?;
        PROCESSING.store(true, std::sync::atomic::Ordering::SeqCst);
        Some(o)
    }) else {
        return;
    };
    let next = advance(app, client, cfg, seed, o).await;
    if let Ok(mut slot) = ORDER.lock() {
        *slot = next;
    }
    PROCESSING.store(false, std::sync::atomic::Ordering::SeqCst);
}

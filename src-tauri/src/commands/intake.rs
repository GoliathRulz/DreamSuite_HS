//! One remote creation request at a time on this PC.
//! Flow: queue in memory, poll over the signed device link, consume one response before timeout.
//! Works with: devices.rs, keys_and_views.rs and web/server/lib/intake.mjs.
use crate::*;

#[derive(Clone)]
pub(crate) struct Pending {
    origin: String,
    device: String,
    id: String,
    payload: serde_json::Value,
    answer: std::sync::mpsc::Sender<Result<(), String>>,
    started: std::time::Instant,
}

/// Never fall back to a local prompt for a damaged or offline pairing.
pub(crate) fn review(app: &tauri::AppHandle, cfg: &link::Cfg, agent: &str, scope: &str) -> Result<(), String> {
    let plan: serde_json::Value = serde_json::from_str(scope).map_err(|_| "Bad Mission plan")?;
    let mut nonce = [0u8; 32];
    getrandom::fill(&mut nonce).map_err(|_| "Could not identify the request")?;
    let id = hex::encode(nonce);
    let (tx, rx) = std::sync::mpsc::channel();
    let state = app.state::<LinkState>();
    {
        let mut l = state.lock().map_err(|_| "Device busy")?;
        if l.intake.is_some() {
            return Err("A Mission request already awaits Admin review.".into());
        }
        l.intake = Some(Pending {
            device: cfg.device.clone(),
            origin: cfg.origin.clone(),
            payload: serde_json::json!({"id":id,"agent":agent,"plan":plan}),
            id: id.clone(),
            answer: tx,
            started: std::time::Instant::now(),
        });
    }
    let answer = rx.recv_timeout(keyhand::ASK_WAIT);
    let mut l = state.lock().map_err(|_| "Device busy")?;
    if l.intake.as_ref().is_some_and(|p| p.id == id) {
        l.intake = None;
    }
    drop(l);
    answer.map_err(|_| "Admin approval expired. Check the Tower and submit a new request.")??;
    let now = link::read(&data_dir(app)?).ok_or("Device unlinked")?;
    if cfg.device != now.device || cfg.origin != now.origin {
        return Err("Pairing changed".into());
    }
    Ok(())
}

/// Share the existing sequence counter so two signed PC calls never race.
pub(crate) async fn poll(app: &tauri::AppHandle, cfg: &mut link::Cfg, seed: &[u8; 32]) {
    let Some(p) = app.state::<LinkState>().lock().ok().and_then(|s| s.intake.clone()) else {
        return;
    };
    if cfg.device != p.device || cfg.origin != p.origin || p.started.elapsed() >= keyhand::ASK_WAIT {
        let _ = p.answer.send(Err("Device changed or request expired.".into()));
        return;
    }
    let result = match link::hybrid_client() {
        Ok(client) => link::call::<serde_json::Value>(&client, cfg, seed, "/api/link/intake", &p.payload).await,
        Err(e) => Err(e),
    };
    let answer = match result {
        Ok(v) if v["state"] == "waiting" => return,
        Ok(v) if v["state"] == "authorized" && v["id"] == p.id && p.started.elapsed() < keyhand::ASK_WAIT => Ok(()),
        Ok(v) if v["state"] == "disabled" => Err("Remote Mission requests are off in Admin.".into()),
        Ok(_) => Err("Request declined, cancelled or expired. Review it in Admin.".into()),
        Err(_) => Err("Secure Admin review unavailable. Check pairing and Mission details.".into()),
    };
    let _ = p.answer.send(answer);
}

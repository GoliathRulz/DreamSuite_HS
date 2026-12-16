//! The Security screen's Post-quantum tab: what in the app is already post-quantum (the HTTPS key exchange, the
//! link's signatures) and a check of the key exchange a server agrees to.
//! Flow: ui/pq.js -> pq_status (no network) and post_quantum_check (one handshake to the host typed, or the linked
//! Admin's) -> pqtls.rs.
//! Works with: pqtls.rs, link.rs, devices.rs (data_dir), lib.rs, ui/pq.js, docs/POST-QUANTUM.md.

use crate::*;

/// What the Post-quantum tab shows without going online.
#[derive(serde::Serialize)]
pub(crate) struct PqStatus {
    /// The app's HTTPS offers X25519MLKEM768 first.
    tls_hybrid: bool,
    /// The linked web Admin's host, or empty when this PC is not linked.
    admin_host: String,
}

/// Reads the Post-quantum tab's status: the app's own TLS setting and the linked Admin's host.
#[tauri::command]
pub(crate) fn pq_status(app: tauri::AppHandle) -> PqStatus {
    let admin_host = data_dir(&app)
        .ok()
        .and_then(|d| link::read(&d))
        .and_then(|c| {
            c.origin
                .strip_prefix("https://")
                .map(|h| h.split(['/', ':']).next().unwrap_or("").to_string())
        })
        .unwrap_or_default();
    PqStatus {
        tls_hybrid: pqtls::setup(),
        admin_host,
    }
}

/// Connects once to host:443 and says which key exchange it agreed to (hybrid post-quantum or not).
#[tauri::command]
pub(crate) async fn post_quantum_check(host: String) -> Result<pqtls::Found, String> {
    let host = host.trim().to_ascii_lowercase();
    tauri::async_runtime::spawn_blocking(move || pqtls::check(&host))
        .await
        .map_err(|e| e.to_string())?
}

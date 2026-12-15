//! The DreamSuite core: every part of the app that is not the desktop window, shared by the desktop app (src/lib.rs)
//! and the web edition's Node.js add-on (web/core-napi), so each security check is written and audited once (web
//! edition plan, Goliath's pick 2026-12-14: "One shared Rust core, loaded by Node.js as an add-on").
//! The module files stay in src-tauri/src, where their include_str! paths and history are; this crate compiles them
//! with #[path] and the desktop crate uses them from here. Nothing in this crate links Tauri.
//! Flow: src/lib.rs (desktop) and web/core-napi (web) call the modules below; the modules call each other as crate::x.
//! Works with: src-tauri/src/*.rs (the modules), src-tauri/Cargo.toml (the workspace), web/ (the web edition).

use std::path::{Path, PathBuf};

/// The src-tauri folder, for tests that read the kit, the samples or the bundled binaries beside it.
pub const SRC_TAURI: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/..");

/// A file under a folder the app already checked, refused when any part of the way is a link (the deep check,
/// 2026-12-14): an agent working in a Mission could otherwise plant a link that sends the app's write outside it.
pub fn under_no_link(base: &Path, parts: &[&str]) -> Result<PathBuf, String> {
    let mut p = base.to_path_buf();
    for part in parts {
        p.push(part);
        if std::fs::symlink_metadata(&p).map(|m| m.file_type().is_symlink()).unwrap_or(false) {
            return Err(format!("{} is a link, so the app will not write through it", p.display()));
        }
    }
    Ok(p)
}

/// Writes a file at a slash-separated path under a folder, refusing when the file or any folder on the way is a link.
pub fn write_no_link(base: &Path, rel: &str, bytes: &[u8]) -> Result<(), String> {
    let parts: Vec<&str> = rel.split('/').filter(|x| !x.is_empty()).collect();
    let f = under_no_link(base, &parts)?;
    if let Some(parent) = f.parent() { std::fs::create_dir_all(parent).map_err(|e| format!("cannot make {}: {e}", parent.display()))?; }
    std::fs::write(&f, bytes).map_err(|e| format!("cannot write {rel}: {e}"))
}


#[path = "../../src/admin.rs"]
pub mod admin;
#[path = "../../src/cleanup.rs"]
pub mod cleanup;
#[path = "../../src/rollback.rs"]
pub mod rollback;
#[path = "../../src/runner.rs"]
pub mod runner;
#[path = "../../src/publish.rs"]
pub mod publish;
#[path = "../../src/signkey.rs"]
pub mod signkey;
#[path = "../../src/glossary.rs"]
pub mod glossary;
#[path = "../../src/starters_gen.rs"]
pub mod starters_gen;
#[path = "../../src/health.rs"]
pub mod health;
#[path = "../../src/security.rs"]
pub mod security;
#[path = "../../src/engine.rs"]
pub mod engine;
#[path = "../../src/manifest.rs"]
pub mod manifest;
#[path = "../../src/machine.rs"]
pub mod machine;
#[path = "../../src/place.rs"]
pub mod place;
#[path = "../../src/releases.rs"]
pub mod releases;
#[path = "../../src/rules.rs"]
pub mod rules;
#[path = "../../src/rulenotes.rs"]
pub mod rulenotes;
#[path = "../../src/speech.rs"]
pub mod speech;
#[path = "../../src/totp.rs"]
pub mod totp;
#[path = "../../src/updates.rs"]
pub mod updates;
#[path = "../../src/install.rs"]
pub mod install;
#[path = "../../src/lock.rs"]
pub mod lock;
#[path = "../../src/vault.rs"]
pub mod vault;
#[path = "../../src/weather.rs"]
pub mod weather;
#[path = "../../src/keyhand.rs"]
pub mod keyhand;
#[path = "../../src/agentcfg.rs"]
pub mod agentcfg;
#[path = "../../src/uninstall.rs"]
pub mod uninstall;
#[path = "../../src/quick.rs"]
pub mod quick;
#[path = "../../src/missions.rs"]
pub mod missions;
#[path = "../../src/stack.rs"]
pub mod stack;
#[path = "../../src/tech.rs"]
pub mod tech;
#[path = "../../src/backup.rs"]
pub mod backup;
#[path = "../../src/comms.rs"]
pub mod comms;
#[path = "../../src/initiate.rs"]
pub mod initiate;
#[path = "../../src/crew.rs"]
pub mod crew;
#[path = "../../src/rustup.rs"]
pub mod rustup;
#[path = "../../src/techwatch.rs"]
pub mod techwatch;
#[path = "../../src/browser.rs"]
pub mod browser;
#[path = "../../src/watch.rs"]
pub mod watch;
/// Several devices, one Admin: the signed outbound link to the web Admin.
#[path = "../../src/link.rs"]
pub mod link;
#[path = "../../src/record.rs"]
pub mod record;
#[path = "../../src/movepc.rs"]
pub mod movepc;
#[path = "../../src/desktop_part.rs"]
pub mod desktop_part;
#[path = "../../src/preflight.rs"]
pub mod preflight;
#[path = "../../src/workspace.rs"]
pub mod workspace;

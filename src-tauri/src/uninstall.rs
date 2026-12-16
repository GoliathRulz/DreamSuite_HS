//! UNINSTALL. Two ways in, one cleaner:
//!  - In the app: Menu, Uninstall, with Keep my data and Keep my settings checkboxes; the app cleans up, then starts
//!    Windows' uninstaller for this install (passive) and closes.
//!  - From Windows (Settings, Apps): the uninstaller's hook (windows/hooks.nsh) runs this app with `--uninstall-prep`
//!    (disconnects every agent), asks the two questions, then runs `--uninstall-clean <keepdata> <keepsettings>`.
//!
//! Data = the key vault (vault.json, vault-quick.json), the agent audit log and the workspace folder. Settings = every
//!   other file in the app's data folders. Agent entries the app added are always removed: they would start a program
//!   that is gone. Nothing outside these places is touched.
//!
//! Flow: the Uninstall screen (or the installer's hook) removes the app's data folders, keeping data or settings if the
//!   boxes are ticked, then starts the Windows uninstaller.
//!
//! Works with: lib.rs (uninstall_*), windows/hooks.nsh.
use crate::agentcfg;
use crate::keyhand::IDENTIFIER;
use std::path::{Path, PathBuf};

/// The data files Keep my data keeps and a full uninstall removes.
const DATA_FILES: [&str; 3] = ["vault.json", "vault-quick.json", crate::keyhand::AUDIT_FILE];

/// The app's roaming data folder.
fn roaming() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join(IDENTIFIER))
}
/// The app's local data folder.
fn local() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join(IDENTIFIER))
}

/// The workspace folder the app made: the saved one, or Documents\DreamSuite. Only a real folder named DreamSuite
/// (never a link, a drive root or the home folder) is ever removed.
pub fn workspace() -> Option<PathBuf> {
    let saved = roaming().and_then(|r| crate::place::read(&r.join("settings.json")).workspace);
    let ws = saved.or_else(|| {
        dirs::document_dir()
            .or_else(dirs::home_dir)
            .map(|d| d.join("DreamSuite"))
    })?;
    let m = std::fs::symlink_metadata(&ws).ok()?;
    let named = ws.file_name().map(|n| n == "DreamSuite").unwrap_or(false);
    let home = dirs::home_dir();
    if m.is_dir() && !m.file_type().is_symlink() && named && ws.parent().is_some() && Some(&ws) != home.as_ref() {
        Some(ws)
    } else {
        None
    }
}

/// Removes every dreamsuite-keys entry the app added to an agent's settings. Returns one line per agent.
pub fn disconnect_all() -> Vec<String> {
    [
        agentcfg::Agent::Claude,
        agentcfg::Agent::ClaudeCode,
        agentcfg::Agent::Codex,
        agentcfg::Agent::Gemini,
        agentcfg::Agent::Antigravity,
        agentcfg::Agent::LmStudio,
    ]
    .into_iter()
    .map(|a| agentcfg::disconnect(a).unwrap_or_else(|e| format!("{}: {e}", a.title())))
    .collect()
}

/// Removes one file or folder and notes what was removed.
fn remove(p: &Path, said: &mut Vec<String>) {
    let Ok(m) = std::fs::symlink_metadata(p) else { return };
    let r = if m.is_dir() && !m.file_type().is_symlink() {
        std::fs::remove_dir_all(p)
    } else {
        std::fs::remove_file(p)
    };
    said.push(match r {
        Ok(()) => format!("Removed {}", p.display()),
        Err(e) => format!("Could not remove {}: {e}", p.display()),
    });
}

/// Cleans up for an uninstall. `keep_data` keeps the vault, the audit log and the workspace; `keep_settings` keeps
/// every other file in the app's data folders.
pub fn clean(keep_data: bool, keep_settings: bool) -> Vec<String> {
    let mut said = disconnect_all();
    let ws = workspace();
    for dir in [roaming(), local()].into_iter().flatten() {
        let Ok(rd) = std::fs::read_dir(&dir) else { continue };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let is_data = DATA_FILES.contains(&name.as_str());
            if (is_data && !keep_data) || (!is_data && !keep_settings) {
                remove(&e.path(), &mut said);
            }
        }
        if !keep_data && !keep_settings {
            let _ = std::fs::remove_dir(&dir);
        }
    }
    if !keep_data {
        if let Some(w) = ws {
            remove(&w, &mut said);
        }
    }
    if keep_data {
        said.push("Kept your workspace and your encrypted key vault.".into());
    }
    if keep_settings {
        said.push("Kept your settings.".into());
    }
    said
}

/// Windows' uninstaller for this install, beside the app.
pub fn uninstaller() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let u = exe.parent()?.join("uninstall.exe");
    u.is_file().then_some(u)
}

/// The command line ways in, from the uninstaller's hook. Returns Some(exit code) when one was asked for.
pub fn from_args() -> Option<i32> {
    let a: Vec<String> = std::env::args().collect();
    match a.get(1).map(String::as_str) {
        Some("--uninstall-prep") => {
            disconnect_all();
            Some(0)
        }
        Some("--uninstall-clean") => {
            let keep = |i: usize| a.get(i).map(|v| v != "0").unwrap_or(true);
            clean(keep(2), keep(3));
            Some(0)
        }
        _ => None,
    }
}

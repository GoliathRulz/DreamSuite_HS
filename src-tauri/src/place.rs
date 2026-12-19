//! Where the workspace lives. The choice is a folder the user picks in the system's own folder dialog, opened by the
//! app; the page never sends a path. It is kept in `settings.json` in the app's data folder.
//! Flow: lib.rs reads settings at start and writes them after a pick (workspace, mission, optional parts, deferred
//! updates); the file sits in the app's own data folder.
//! Works with: lib.rs (workspace_*, optional_set, mission_pick), workspace.rs.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// The workspace folder's name, made inside the folder the user picks.
pub const NAME: &str = "DreamSuite";

#[derive(Serialize, Deserialize, Default)]
pub struct Settings {
    #[serde(default)]
    pub workspace: Option<PathBuf>,
    /// The optional parts the user wants (first run asks). Each installs when its phase ships.
    #[serde(default)]
    pub optional: Vec<String>,
    #[serde(default)]
    pub optional_asked: bool,
    /// Updates the user chose Later for, by source id: the version they put off (asked again on a newer one).
    #[serde(default)]
    pub deferred: std::collections::BTreeMap<String, String>,
    /// Where each popped-out section's window was last (Studio 2 step 7), by section id.
    #[serde(default)]
    pub windows: std::collections::BTreeMap<String, Place>,
    /// Self-patching: signed updates install by themselves. None means on; the user can turn it off.
    #[serde(default)]
    pub auto_patch: Option<bool>,
    /// Require a paired Admin approval for automatic app restarts.
    #[serde(default)]
    pub away_updates: bool,
    /// An app update found while the user was busy: it installs when the app is locked or at the next start.
    #[serde(default)]
    pub app_update_waiting: Option<String>,
    /// Samantha's weather town (weather.rs): typed once by the user, kept here only.
    #[serde(default)]
    pub weather_place: Option<crate::weather::Place>,
    /// Samantha's weather: None means on; the user can turn it off in Settings.
    #[serde(default)]
    pub weather_on: Option<bool>,
    /// The test email's from and to addresses (keyhand.rs, Send a test email), typed by the user.
    #[serde(default)]
    pub key_mail: Option<(String, String)>,
    /// Line status for agents while the screen is locked. Read only. Off unless the owner turned it on in the app with
    /// a code.
    #[serde(default)]
    pub line_locked: bool,
    /// The PC runner was left running by the owner: a start at sign-in (--autostart) starts it again. Set by
    /// runner_start, cleared by runner_stop.
    #[serde(default)]
    pub runner_auto: bool,
    /// Consent for the named Admin and device only.
    #[serde(default)]
    pub tools: Option<(String, String, String)>,
    /// An agent's own settings folder when it is not in the usual place, by agent id. Picked in the OS folder window
    /// and checked by agentcfg::check_dir.
    #[serde(default)]
    pub agent_dirs: std::collections::BTreeMap<String, PathBuf>,
    /// The picked mission's id (missions.rs); None = the old single-project layout or nothing picked yet.
    #[serde(default)]
    pub mission: Option<String>,
    /// Windows notifications when a mission needs the operator and the app is not in front. None means on; the user can
    /// turn them off in Settings.
    #[serde(default)]
    pub notify: Option<bool>,
    /// Whether the first start has asked "Do you have a VR headset?". The answer is the "vr" optional part: without it
    /// every headset screen and button stays hidden until the Add VR wizard.
    #[serde(default)]
    pub vr_asked: bool,
    /// The second-drive folder that holds a sealed copy of every Mission's backups (backup.rs mirror). Picked in the OS
    /// folder window with a 2FA Auth Code; None = no copy.
    #[serde(default)]
    pub backup_mirror: Option<PathBuf>,
    /// What the last copy to that folder did, in words, with its time (seconds since 1970).
    #[serde(default)]
    pub backup_mirror_note: String,
    #[serde(default)]
    pub backup_mirror_at: u64,
    /// When the owner last showed the backup key for the recovery sheet (0 = never).
    #[serde(default)]
    pub backup_sheet_at: u64,
    /// Memory Guard (memguard.rs): None means on; the owner can turn it off in Security with a 2FA Auth Code.
    #[serde(default)]
    pub mem_guard: Option<bool>,
    #[serde(default)]
    pub local_memory: Option<[u8; 4]>,
    #[serde(default)]
    pub managed_memory: Option<(String, String, [u8; 4])>,
    #[serde(default)]
    pub mission_limit: Option<(String, String, usize)>,
    #[serde(default)]
    pub memory_request: Option<(String, String, String, [u8; 4])>,
}

/// The optional parts, by id. Only these ids are ever kept.
pub const OPTIONAL: [&str; 8] = [
    "amazing3d",
    "resend",
    "ai-roles",
    "local-lane",
    "vr",
    "runner",
    "speech",
    "rust",
];

/// Keeps only known optional part ids, each once, refusing anything else.
pub fn clean_optional(ids: &[String]) -> Result<Vec<String>, String> {
    let mut out: Vec<String> = Vec::new();
    for id in ids {
        if !OPTIONAL.contains(&id.as_str()) {
            return Err(format!(
                "not an optional part: {}",
                id.chars().take(40).collect::<String>()
            ));
        }
        if !out.contains(id) {
            out.push(id.clone());
        }
    }
    Ok(out)
}

/// Reads the settings file, or default settings when it is missing or broken.
pub fn read(file: &Path) -> Settings {
    std::fs::read_to_string(file)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

/// Writes the settings file through a temp file and rename.
pub fn write(file: &Path, s: &Settings) -> Result<(), String> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("cannot make the app's data folder: {e}"))?;
    }
    let tmp = file.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(s).map_err(|e| e.to_string())?)
        .map_err(|e| format!("cannot save the settings: {e}"))?;
    std::fs::rename(&tmp, file).map_err(|e| format!("cannot save the settings: {e}"))
}

/// The workspace a picked folder gives: the folder itself when it is already named DreamSuite, otherwise a DreamSuite
/// folder inside it, so the app never spreads its subfolders through a folder the user also uses for other things.
/// A drive's top folder (like D:\) gives D:\DreamSuite. Refused: a relative path, a file, a link, and the system's
/// own folders.
pub fn workspace_for(picked: &Path, refused: &[PathBuf]) -> Result<PathBuf, String> {
    if !picked.is_absolute() {
        return Err("Pick a full folder path.".into());
    }
    let meta = std::fs::symlink_metadata(picked).map_err(|e| format!("That folder cannot be read: {e}"))?;
    if meta.file_type().is_symlink() {
        return Err("That folder is a link. Pick the real folder.".into());
    }
    if !meta.is_dir() {
        return Err("Pick a folder.".into());
    }
    let real = dunce::canonicalize(picked).map_err(|e| format!("That folder cannot be read: {e}"))?;
    let ws = if real.file_name().map(|n| n == NAME).unwrap_or(false) {
        real.clone()
    } else {
        real.join(NAME)
    };
    for bad in refused {
        if let Ok(b) = dunce::canonicalize(bad) {
            if ws.starts_with(&b) {
                return Err(format!(
                    "That is inside a system folder ({}). Pick another place.",
                    b.display()
                ));
            }
        }
    }
    Ok(ws)
}

/// The system's own folders a workspace may never sit in, plus the app's own install and data folders.
pub fn system_folders(extra: &[PathBuf]) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = extra.to_vec();
    if cfg!(windows) {
        for k in ["SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramData"] {
            if let Some(p) = std::env::var_os(k) {
                v.push(PathBuf::from(p));
            }
        }
    } else {
        for p in [
            "/bin",
            "/boot",
            "/dev",
            "/etc",
            "/lib",
            "/proc",
            "/sbin",
            "/sys",
            "/usr",
            "/var",
            "/System",
            "/Library",
            "/Applications",
        ] {
            v.push(PathBuf::from(p));
        }
    }
    v
}

/// A window's last place, in physical pixels.
#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, Debug, Default, PartialEq)]
pub struct Place {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
    #[serde(default)]
    pub max: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picked_folder_gets_its_own_dreamsuite_folder() {
        let t = std::env::temp_dir().join(format!("ds-place-{}", std::process::id()));
        std::fs::create_dir_all(t.join(NAME)).unwrap();
        let real = dunce::canonicalize(&t).unwrap();
        assert_eq!(workspace_for(&t, &[]).unwrap(), real.join(NAME));
        assert_eq!(workspace_for(&t.join(NAME), &[]).unwrap(), real.join(NAME));
        assert!(workspace_for(Path::new("relative"), &[]).is_err());
        assert!(
            workspace_for(&t, std::slice::from_ref(&t)).is_err(),
            "inside a refused folder"
        );
        let f = t.join("file.txt");
        std::fs::write(&f, "x").unwrap();
        assert!(workspace_for(&f, &[]).is_err(), "a file is not a folder");
        let _ = std::fs::remove_dir_all(&t);
    }

    #[test]
    fn only_known_optional_parts_are_kept() {
        assert_eq!(
            clean_optional(&["vr".into(), "vr".into(), "amazing3d".into()]).unwrap(),
            vec!["vr".to_string(), "amazing3d".to_string()]
        );
        assert!(clean_optional(&["../x".into()]).is_err());
    }

    #[test]
    fn settings_round_trip() {
        let f = std::env::temp_dir()
            .join(format!("ds-settings-{}", std::process::id()))
            .join("settings.json");
        assert!(read(&f).workspace.is_none());
        write(
            &f,
            &Settings {
                workspace: Some(PathBuf::from("/x/DreamSuite")),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(read(&f).workspace, Some(PathBuf::from("/x/DreamSuite")));
        let _ = std::fs::remove_dir_all(f.parent().unwrap());
    }
}

//! SETUP PREFLIGHT: before Set it all up for me runs, the setup page checks what this computer needs and says how to
//! fix each gap, with a button where the app can do it. Read only: it writes one test file in the workspace and removes
//! it again.
//! Flow: lib.rs setup_preflight -> checks -> the wizard draws one row a check; lib.rs setup_fix_git installs Git
//! through winget after a 2FA Auth Code (Windows only).
//! Works with: lib.rs (setup_preflight, setup_fix_git, setup_fix_open), ui/wizard.js (the setup page), machine.rs.
use serde::Serialize;
use std::path::Path;

/// One check: its id, "ok", "warn" (setup can go on) or "stop" (setup would fail), what it found and, for a gap, the
/// fix the app offers ("git-install", "git-page", "workspace") or none.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Check {
    pub id: &'static str,
    pub state: &'static str,
    pub say: String,
    pub fix: Option<&'static str>,
}

/// Git's version line when Git answers, else None.
pub fn git_version() -> Option<String> {
    let mut c = std::process::Command::new("git");
    c.arg("--version").stdin(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    c.output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
}

/// Whether winget (Windows' own package manager) answers here.
pub fn winget_here() -> bool {
    if !cfg!(windows) {
        return false;
    }
    let mut c = std::process::Command::new("winget");
    c.arg("--version").stdin(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    c.output().map(|o| o.status.success()).unwrap_or(false)
}

/// Writes and removes one small file in the workspace: true when both worked.
pub fn writable(ws: &Path) -> bool {
    if std::fs::create_dir_all(ws).is_err() {
        return false;
    }
    let f = ws.join(format!(".ds-write-test-{}", std::process::id()));
    let ok = std::fs::write(&f, b"ok").is_ok();
    let _ = std::fs::remove_file(&f);
    ok
}

/// Every check, from what was found. git: Git's version; winget: whether the app can install Git; ok_write: the
/// workspace takes a file; free and level: the workspace drive's free bytes and level (machine.rs).
pub fn checks(
    ws: &Path,
    git: Option<String>,
    winget: bool,
    ok_write: bool,
    free: Option<u64>,
    level: Option<&str>,
) -> Vec<Check> {
    let mut out = vec![];
    out.push(match git {
        Some(v) => Check { id: "git", state: "ok", say: format!("Git is here ({v})."), fix: None },
        None if winget => Check { id: "git", state: "stop", say: "Git is not installed. Setup needs it to keep your project's history. Press Install Git for me (one 2FA Auth Code), or install it yourself from git-scm.com.".into(), fix: Some("git-install") },
        None => Check { id: "git", state: "stop", say: "Git is not installed. Setup needs it to keep your project's history. Press Open the Git download page, install it with the usual choices, then press Check again.".into(), fix: Some("git-page") },
    });
    out.push(if ok_write { Check { id: "write", state: "ok", say: format!("The workspace takes files ({}).", ws.display()), fix: None } }
        else { Check { id: "write", state: "stop", say: format!("The app cannot write in {}. Pick another workspace folder (Change, on the Setup screen), such as one in Documents.", ws.display()), fix: Some("workspace") } });
    let gb = free.map(|b| b / 1_000_000_000);
    out.push(match (level, gb) {
        (Some("critical"), Some(g)) => Check { id: "disk", state: "stop", say: format!("The workspace drive is nearly full ({g} GB free). Free some space or pick a workspace on another drive, then press Check again."), fix: Some("workspace") },
        (_, Some(g)) if g < 2 => Check { id: "disk", state: "stop", say: format!("Only {g} GB free on the workspace drive; setup needs about 2 GB. Free some space or pick another drive."), fix: Some("workspace") },
        (Some("low"), Some(g)) => Check { id: "disk", state: "warn", say: format!("The workspace drive is getting full ({g} GB free). Setup will work; free some space soon."), fix: None },
        (_, Some(g)) => Check { id: "disk", state: "ok", say: format!("{g} GB free on the workspace drive."), fix: None },
        _ => Check { id: "disk", state: "warn", say: "The workspace drive's free space could not be read.".into(), fix: None },
    });
    let text = ws.to_string_lossy();
    if text.to_ascii_lowercase().contains("onedrive") {
        out.push(Check { id: "sync", state: "warn", say: "The workspace is in a OneDrive folder. OneDrive can lock files while checks run; a folder outside OneDrive (such as C:\\DreamSuite) runs smoother.".into(), fix: Some("workspace") });
    }
    if text.chars().count() > 120 {
        out.push(Check { id: "path", state: "warn", say: format!("The workspace path is long ({} characters). Windows limits paths to 260 characters, and projects nest deep folders; a shorter one is safer.", text.chars().count()), fix: Some("workspace") });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A computer with everything passes; no Git stops setup and offers the right fix; a full drive stops it too.
    #[test]
    fn gaps_are_named_with_a_fix_and_only_real_blockers_stop() {
        let ws = Path::new("C:\\Users\\me\\Documents\\DreamSuite");
        let all = checks(
            ws,
            Some("git version 2.47".into()),
            true,
            true,
            Some(200_000_000_000),
            Some("ok"),
        );
        assert!(all.iter().all(|c| c.state == "ok"), "{all:?}");
        let c = checks(ws, None, true, true, Some(200_000_000_000), Some("ok"));
        assert_eq!((c[0].state, c[0].fix), ("stop", Some("git-install")));
        let c = checks(ws, None, false, true, Some(200_000_000_000), Some("ok"));
        assert_eq!(c[0].fix, Some("git-page"));
        let c = checks(
            ws,
            Some("v".into()),
            false,
            false,
            Some(1_000_000_000),
            Some("critical"),
        );
        assert_eq!((c[1].state, c[2].state), ("stop", "stop"));
        let od = checks(
            Path::new("C:\\Users\\me\\OneDrive\\Documents\\DreamSuite"),
            Some("v".into()),
            false,
            true,
            Some(9_000_000_000_000),
            Some("ok"),
        );
        assert!(od.iter().any(|c| c.id == "sync" && c.state == "warn"));
    }
}

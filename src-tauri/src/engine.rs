//! Runs the bundled kit with the bundled Node: always the same program, the same script and fixed flags, with a
//! short list of environment variables (no keys), a time limit, and only after the kit passes its manifest check.

use crate::manifest;
use crate::workspace::Workspace;
use serde::Serialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const LIMIT: Duration = Duration::from_secs(30);
/// The only variables the engine inherits. Keys never ride the environment wholesale.
pub(crate) const KEEP_ENV: [&str; 9] = ["PATH", "SystemRoot", "SYSTEMROOT", "HOME", "USERPROFILE", "TEMP", "TMP", "LANG", "ComSpec"];

#[derive(Serialize, Debug, PartialEq)]
pub struct Step {
    pub state: String,
    pub title: String,
    pub detail: String,
}

#[derive(Serialize, Debug)]
pub struct Status {
    pub kit_version: String,
    pub node_version: String,
    pub workspace: String,
    pub steps: Vec<Step>,
}

/// The bundled Node, which Tauri places beside the app's own program.
pub fn node_path() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| format!("cannot find the app's program: {e}"))?;
    let dir = exe.parent().ok_or("the app's program has no folder")?;
    let name = if cfg!(windows) { "node.exe" } else { "node" };
    let p = dir.join(name);
    if p.is_file() {
        Ok(p)
    } else {
        Err(format!("the bundled Node is missing at {}", p.display()))
    }
}

fn run(program: &Path, args: &[&std::ffi::OsStr], cwd: &Path) -> Result<String, String> { run_for(program, args, cwd, LIMIT) }

fn run_for(program: &Path, args: &[&std::ffi::OsStr], cwd: &Path, limit: Duration) -> Result<String, String> {
    let mut cmd = Command::new(program);
    cmd.args(args).current_dir(cwd).env_clear().stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    for k in KEEP_ENV {
        if let Some(v) = std::env::var_os(k) {
            cmd.env(k, v);
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = cmd.spawn().map_err(|e| format!("cannot start the engine: {e}"))?;
    let started = Instant::now();
    loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(status) => {
                let mut out = String::new();
                if let Some(mut s) = child.stdout.take() {
                    s.read_to_string(&mut out).map_err(|e| e.to_string())?;
                }
                if !status.success() {
                    let mut err = String::new();
                    if let Some(mut s) = child.stderr.take() {
                        let _ = s.read_to_string(&mut err);
                    }
                    return Err(format!("the engine stopped with {status}: {}", err.trim()));
                }
                return Ok(out);
            }
            None if started.elapsed() > limit => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("the engine took longer than {} seconds and was stopped", limit.as_secs()));
            }
            None => std::thread::sleep(Duration::from_millis(50)),
        }
    }
}

/// Reads `start.mjs --status` lines: two spaces, a state word padded to seven, then "Title: detail".
pub fn parse_status(text: &str) -> Vec<Step> {
    text.lines()
        .filter_map(|line| {
            let t = line.trim_start();
            let (state, rest) = t.split_once(char::is_whitespace)?;
            if !matches!(state, "done" | "todo" | "later") {
                return None;
            }
            let rest = rest.trim_start();
            let (title, detail) = rest.split_once(": ").unwrap_or((rest, ""));
            Some(Step { state: state.into(), title: title.into(), detail: detail.into() })
        })
        .collect()
}

pub fn status(node: &Path, kit: &Path, ws: &Workspace) -> Result<Status, String> {
    // Plain paths, never Windows' \\?\ form: the kit's start.mjs compares its own path with the one it was started
    // by, and a \\?\ path never matches, so it printed nothing (the 0.1.0 Windows test, 2026-12-11: "0 of 0 steps").
    let kit = dunce::simplified(kit);
    let source = manifest::verify(kit)?;
    let version = run(node, &["--version".as_ref()], ws.root())?.trim().to_string();
    let target = ws.resolve("projects")?;
    let start = kit.join("start.mjs");
    let out = run(
        node,
        &[start.as_os_str(), "--target".as_ref(), target.as_os_str(), "--status".as_ref()],
        ws.root(),
    )?;
    let steps = parse_status(&out);
    if steps.is_empty() {
        // The kit printed no step at all: never show that as "0 of 0 done".
        let first = out.lines().find(|l| !l.trim().is_empty()).unwrap_or("nothing");
        return Err(format!("the kit's setup check printed no steps (it said: {})", first.chars().take(160).collect::<String>()));
    }
    Ok(Status {
        kit_version: source.version,
        node_version: version,
        workspace: ws.root().display().to_string(),
        steps,
    })
}

/// "Set it up" (Phase 1): the app's own script, compiled in, so nothing on disk can change what it does.
const SETUP_AUTO: &str = include_str!("../engine/setup-auto.mjs");
/// The kit's selftest may take up to its own 15 minutes; the whole job gets a minute more.
const SETUP_LIMIT: Duration = Duration::from_secs(16 * 60);
pub const RUNNERS: [&str; 3] = ["hosted", "local", "cloud"];

/// What the user chose for "Set it up". Each field is checked here before the kit checks it again.
#[derive(serde::Deserialize, Serialize, Debug, Clone)]
pub struct SetupJob {
    pub project: String,
    pub branch: String,
    #[serde(default)]
    pub marker: String,
    pub runner: String,
    #[serde(default)]
    pub proof: bool,
}

impl SetupJob {
    pub fn check(&self) -> Result<(), String> {
        let name = self.project.trim();
        if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
            return Err("Give the project a name of 1 to 80 characters.".into());
        }
        let b = &self.branch;
        let branch_ok = !b.is_empty() && b.len() <= 100 && !b.starts_with('-') && !b.contains("..")
            && b.chars().all(|c| c.is_ascii_alphanumeric() || "._/-".contains(c));
        if !branch_ok { return Err("A branch name is letters, digits and . _ / - (like main).".into()); }
        let m = &self.marker;
        let marker_ok = m.is_empty() || (m.len() >= 2 && m.len() <= 61 && m.starts_with(|c: char| c.is_ascii_uppercase())
            && m.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_'));
        if !marker_ok { return Err("A production marker is a variable name in capitals (like RENDER), or leave it empty.".into()); }
        if !RUNNERS.contains(&self.runner.as_str()) { return Err("Pick where the checks run.".into()); }
        Ok(())
    }
}

#[derive(serde::Deserialize, Serialize, Debug)]
pub struct Did { pub id: String, pub ok: bool, pub what: String }

#[derive(serde::Deserialize, Serialize, Debug)]
pub struct SetupStep { pub id: String, pub state: String, pub title: String, pub detail: String }

#[derive(serde::Deserialize, Serialize, Debug)]
pub struct SetupResult { pub did: Vec<Did>, pub steps: Vec<SetupStep> }

/// Does the kit's setup steps in the workspace's project folder, after the kit passes its manifest check.
pub fn setup(node: &Path, kit: &Path, ws: &Workspace, job: &SetupJob) -> Result<SetupResult, String> {
    job.check()?;
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.resolve("projects")?;
    let job_json = serde_json::to_string(&SetupJob { project: job.project.trim().to_string(), ..job.clone() }).map_err(|e| e.to_string())?;
    let out = run_for(
        node,
        &["--input-type=module".as_ref(), "-e".as_ref(), SETUP_AUTO.as_ref(), kit.as_os_str(), target.as_os_str(), job_json.as_ref()],
        ws.root(),
        SETUP_LIMIT,
    )?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the setup gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the setup's answer could not be read: {e}"))
}

/// Gate health (dashboard): the project's run book counted by the kit's own book.mjs. Read only.
const GATE_STATS: &str = include_str!("../engine/gate-stats.mjs");

pub fn gate_stats(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.resolve("projects")?;
    let out = run(node, &["--input-type=module".as_ref(), "-e".as_ref(), GATE_STATS.as_ref(), kit.as_os_str(), target.as_os_str()], ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the gate count gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the gate count could not be read: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn job() -> SetupJob { SetupJob { project: "My App".into(), branch: "main".into(), marker: "".into(), runner: "hosted".into(), proof: false } }

    #[test]
    fn setup_choices_are_checked_before_the_kit_sees_them() {
        assert!(job().check().is_ok());
        assert!(SetupJob { project: " ".into(), ..job() }.check().is_err());
        assert!(SetupJob { project: "a\nb".into(), ..job() }.check().is_err());
        for bad in ["", "-x", "a..b", "a b", "main;rm"] { assert!(SetupJob { branch: bad.into(), ..job() }.check().is_err(), "{bad}"); }
        for bad in ["render", "R", "1ABC", "A-B"] { assert!(SetupJob { marker: bad.into(), ..job() }.check().is_err(), "{bad}"); }
        assert!(SetupJob { marker: "RENDER".into(), ..job() }.check().is_ok());
        assert!(SetupJob { runner: "mine".into(), ..job() }.check().is_err());
    }

    #[test]
    fn reads_the_kit_status_lines() {
        let text = "  done   This machine: Node 26.15.0, git found\n  todo   Install the kit: not installed yet\n  later  Amazing3D: arrives later\nnoise line\n";
        let steps = parse_status(text);
        assert_eq!(steps.len(), 3);
        assert_eq!(steps[0], Step { state: "done".into(), title: "This machine".into(), detail: "Node 26.15.0, git found".into() });
        assert_eq!(steps[2].state, "later");
    }

    /// The real script against the real kit with the Node on this machine (skipped when there is none): the steps a
    /// user would otherwise do by hand come back done, and a second run changes nothing that was done.
    #[test]
    fn set_it_up_does_the_steps() {
        let node = match std::process::Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        if std::process::Command::new("git").arg("--version").output().is_err() { return; }
        let kit = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-setup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        for _ in 0..2 {
            let r = setup(&node, &kit, &ws, &job()).unwrap();
            assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
            for id in ["machine", "install", "project", "tiles", "runner"] {
                assert_eq!(r.steps.iter().find(|s| s.id == id).map(|s| s.state.as_str()), Some("done"), "{id}");
            }
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The gate count on a project with no run book yet: found false, fourteen days of zeros, nothing invented.
    #[test]
    fn gate_stats_with_no_runs_is_all_zeros() {
        let node = match std::process::Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        let kit = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-gate-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let v = gate_stats(&node, &kit, &ws).unwrap();
        assert_eq!(v["found"], serde_json::json!(false));
        assert_eq!(v["runs"], serde_json::json!(0));
        let days = v["days"].as_array().unwrap();
        assert_eq!(days.len(), 14);
        assert!(days.iter().all(|d| d["runs"] == serde_json::json!(0)));
        let _ = std::fs::remove_dir_all(&root);
    }
}

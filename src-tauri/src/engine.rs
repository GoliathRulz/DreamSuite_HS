//! Runs the bundled kit with the bundled Node: always the same program, the same script and fixed flags, with a
//! short list of environment variables (no keys), a time limit, and only after the kit passes its manifest check.
//! Flow: lib.rs asks for a status, stats or a play test line; each runs the bundled Node on a fixed kit script with fixed
//! flags in the mission folder, under a time limit, after the kit passed its manifest check.
//! Works with: lib.rs (engine_status, gate_stats, playtest_*), manifest.rs, workspace.rs, kit/ (the scripts).

use crate::manifest;
use crate::workspace::Workspace;
use serde::{Deserialize, Serialize};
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

/// Runs the kit's program with the standard time limit and returns its output.
fn run(program: &Path, args: &[&std::ffi::OsStr], cwd: &Path) -> Result<String, String> { run_for(program, args, cwd, LIMIT) }

/// Runs a program with fixed arguments, a short safe environment and a time limit.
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

/// Starts or reads the kit engine and returns its setup steps for the dashboard.
pub fn status(node: &Path, kit: &Path, ws: &Workspace) -> Result<Status, String> {
    // Plain paths, never Windows' \\?\ form: the kit's start.mjs compares its own path with the one it was started
    // by, and a \\?\ path never matches, so it printed nothing (the 0.1.0 Windows test, 2026-12-11: "0 of 0 steps").
    let kit = dunce::simplified(kit);
    let source = manifest::verify(kit)?;
    let version = run(node, &["--version".as_ref()], ws.root())?.trim().to_string();
    let target = ws.project()?;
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
    /// Checks a setup answer before the kit gets it: project name length and characters.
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
    let target = ws.project()?;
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

/// Reads the gate's pass and fail numbers from the kit for the Gate health charts.
pub fn gate_stats(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let out = run(node, &["--input-type=module".as_ref(), "-e".as_ref(), GATE_STATS.as_ref(), kit.as_os_str(), target.as_os_str()], ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the gate count gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the gate count could not be read: {e}"))
}

const DATA_VIEW: &str = include_str!("../engine/data-view.mjs");

/// The Data page's query: fixed words for kind, result and place, a short search text and a page number.
#[derive(Deserialize, Serialize, Debug, Clone)]
pub struct DataQuery {
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub result: String,
    #[serde(default)]
    pub place: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub page: u32,
}

impl DataQuery {
    /// Checks every field against its fixed words or limits before the script sees the query.
    pub fn check(&self) -> Result<(), String> {
        let one = |v: &str, ok: &[&str], what: &str| if v.is_empty() || ok.contains(&v) { Ok(()) } else { Err(format!("pick a {what} from the list")) };
        one(&self.kind, &["all", "precheck", "gate"], "kind")?;
        one(&self.result, &["all", "pass", "fail", "cancelled", "skipped", "running"], "result")?;
        one(&self.place, &["all", "local", "cloud", "own-runner", "hosted"], "place")?;
        if self.text.chars().count() > 60 || self.text.chars().any(|c| c.is_control()) { return Err("the search is too long or holds control characters".into()); }
        if self.page > 10_000 { return Err("that page is past the end".into()); }
        Ok(())
    }
}

/// The Data page: counts of what the mission's run book holds and one page of its runs, filtered. Read only.
pub fn data_view(node: &Path, kit: &Path, ws: &Workspace, q: &DataQuery) -> Result<serde_json::Value, String> {
    q.check()?;
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let qj = serde_json::to_string(q).map_err(|e| e.to_string())?;
    let out = run(node, &["--input-type=module".as_ref(), "-e".as_ref(), DATA_VIEW.as_ref(), kit.as_os_str(), target.as_os_str(), qj.as_ref()], ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the data read gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the data read could not be read: {e}"))
}

const HOME_VIEW: &str = include_str!("../engine/home-view.mjs");

/// Home's summary: where the next change after the last one that went live is on the line, and the counts (active
/// runs, failing changes, changes in flight, what needs the owner), from the run book with the kit's own readers.
pub fn home_view(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let out = run(node, &["--input-type=module".as_ref(), "-e".as_ref(), HOME_VIEW.as_ref(), kit.as_os_str(), target.as_os_str()], ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the home summary gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the home summary could not be read: {e}"))
}

const LOCAL_SERVE: &str = include_str!("../engine/local-serve.mjs");
/// How the project runs on this computer (Goliath, 2026-12-12): Node.js (default), the framework's dev server, Apache
/// or nginx, always on 127.0.0.1. "how" and "port" are checked here before the script sees them.
pub const LOCAL_HOWS: [&str; 4] = ["node", "dev", "apache", "nginx"];

/// Checks how a local job runs and its port before they are saved.
pub fn local_job_ok(how: &str, port: u16) -> Result<(), String> {
    if !LOCAL_HOWS.contains(&how) { return Err("Pick how it runs locally.".into()); }
    if port < 1024 { return Err("Pick a port from 1024 to 65535.".into()); }
    Ok(())
}

/// Reads ("view") or writes ("set") the project's local server choice. Writes only inside the project folder.
pub fn local_serve(node: &Path, ws: &Workspace, set: Option<(&str, u16)>) -> Result<serde_json::Value, String> {
    let job = match set {
        Some((how, port)) => { local_job_ok(how, port)?; serde_json::json!({ "act": "set", "how": how, "port": port }) }
        None => serde_json::json!({ "act": "view" }),
    };
    let target = ws.project()?;
    let j = job.to_string();
    let out = run(node, &["--input-type=module".as_ref(), "-e".as_ref(), LOCAL_SERVE.as_ref(), target.as_os_str(), j.as_ref()], ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the local server step gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the local server step could not be read: {e}"))
}

const DEVICES: &str = include_str!("../engine/devices.mjs");

/// Device review: the project's last device size walk and headset pictures, as the kit's own reader gives them.
pub fn devices_view(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let out = run(node, &["--input-type=module".as_ref(), "-e".as_ref(), DEVICES.as_ref(), kit.as_os_str(), target.as_os_str(), "view".as_ref()], ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the device review gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the device review could not be read: {e}"))
}

/// One picture of the device review, by its kind and its number in the list the view gave: base64 PNG, or None.
pub fn devices_shot(node: &Path, kit: &Path, ws: &Workspace, kind: &str, i: u32) -> Result<Option<String>, String> {
    if kind != "walk" && kind != "vr" { return Err("not a kind of picture".into()); }
    if i > 9999 { return Err("no such picture".into()); }
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let n = i.to_string();
    let out = run(node, &["--input-type=module".as_ref(), "-e".as_ref(), DEVICES.as_ref(), kit.as_os_str(), target.as_os_str(), "shot".as_ref(), kind.as_ref(), n.as_ref()], ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the picture gave no answer")?;
    let v: serde_json::Value = serde_json::from_str(line).map_err(|e| format!("the picture could not be read: {e}"))?;
    Ok(v.get("png").and_then(|p| p.as_str()).map(|s| s.to_string()))
}

const PLAYTEST: &str = include_str!("../engine/playtest.mjs");

/// A game id and a run id as the play tester writes them: letters, digits and dashes; and YYYYMMDD-HHMMSS-hex6.
pub fn play_ids_ok(game: &str, run: &str) -> bool {
    let g = !game.is_empty() && game.len() <= 40 && game.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') && !game.starts_with('-');
    let r = run.len() == 22 && run.bytes().enumerate().all(|(i, b)| match i { 8 | 15 => b == b'-', 16..=21 => b.is_ascii_digit() || (b'a'..=b'f').contains(&b), _ => b.is_ascii_digit() });
    g && r
}

/// Runs one play tester line through the kit and returns its JSON.
fn playtest_line(node: &Path, kit: &Path, ws: &Workspace, args: &[&str], what: &str) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let mut all: Vec<&std::ffi::OsStr> = vec!["--input-type=module".as_ref(), "-e".as_ref(), PLAYTEST.as_ref(), kit.as_os_str(), target.as_os_str()];
    for a in args { all.push(a.as_ref()); }
    let out = run(node, &all, ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or(format!("the {what} gave no answer"))?;
    serde_json::from_str(line).map_err(|e| format!("the {what} could not be read: {e}"))
}

/// The play tester's runs, newest first, and the one playing now, as the kit's own reader gives them.
pub fn playtest_view(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    playtest_line(node, kit, ws, &["view"], "play tests list")
}

/// One run: its numbers over time, findings, moves and how many pictures; None when there is no such run.
pub fn playtest_run(node: &Path, kit: &Path, ws: &Workspace, game: &str, run_id: &str) -> Result<Option<serde_json::Value>, String> {
    if !play_ids_ok(game, run_id) { return Err("not a play test run".into()); }
    let v = playtest_line(node, kit, ws, &["run", game, run_id], "play test")?;
    Ok(v.get("run").filter(|r| !r.is_null()).cloned())
}

/// One picture of a run by its number: base64 JPEG, or None.
pub fn playtest_shot(node: &Path, kit: &Path, ws: &Workspace, game: &str, run_id: &str, i: u32) -> Result<Option<String>, String> {
    if !play_ids_ok(game, run_id) { return Err("not a play test run".into()); }
    if i > 39 { return Err("no such picture".into()); }
    let n = i.to_string();
    let v = playtest_line(node, kit, ws, &["shot", game, run_id, &n], "picture")?;
    Ok(v.get("jpg").and_then(|p| p.as_str()).map(|s| s.to_string()))
}

const LOGICMAP: &str = include_str!("../engine/logicmap.mjs");

/// The logic map (Studio 2 step 5): the project's last or running precheck as suites with their states, linked by how
/// they tie together, as the kit's own reader gives it (suite names, states and counts; never a file name).
pub fn logicmap_view(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let out = run(node, &["--input-type=module".as_ref(), "-e".as_ref(), LOGICMAP.as_ref(), kit.as_os_str(), target.as_os_str()], ws.root())?;
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or("the logic map gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the logic map could not be read: {e}"))
}

#[cfg(test)]
mod tests {

    #[test]
    fn local_server_choices_are_checked() {
        for h in LOCAL_HOWS { assert!(local_job_ok(h, 8080).is_ok()); }
        assert!(local_job_ok("iis", 8080).is_err());
        assert!(local_job_ok("node --inspect", 8080).is_err());
        assert!(local_job_ok("node", 80).is_err());
        assert!(local_job_ok("node", 65535).is_ok());
    }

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

    /// A project with pages gets device review on its first Set it up (Goliath, 2026-12-11: automatic for any project
    /// with an interface): the walk's config, its check:devices suite and the ignore line; a second run changes nothing.
    #[test]
    fn set_it_up_adds_device_review_for_a_project_with_pages() {
        let node = match std::process::Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        if std::process::Command::new("git").arg("--version").output().is_err() { return; }
        let kit = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-devices-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        std::fs::create_dir_all(target.join("public")).unwrap();
        std::fs::write(target.join("public").join("index.html"), "<!doctype html><title>My App</title>").unwrap();
        for round in 0..2 {
            let r = setup(&node, &kit, &ws, &job()).unwrap();
            assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
            assert_eq!(r.steps.iter().find(|s| s.id == "devices").map(|s| s.state.as_str()), Some("done"));
            assert_eq!(r.did.iter().any(|d| d.id == "devices"), round == 0, "{:?}", r.did);
        }
        let pkg = std::fs::read_to_string(target.join("package.json")).unwrap();
        assert!(pkg.contains("check:devices"));
        assert!(std::fs::read_to_string(target.join("adaptive.config.mjs")).unwrap().contains("serve: \"./public\""));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Device review reads the walk through the kit and serves a picture only by its number and kind.
    #[test]
    fn device_review_reads_the_walk_and_numbered_pictures_only() {
        let node = match std::process::Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        let kit = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-devview-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        std::fs::create_dir_all(&target).unwrap();
        let v = devices_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["found"], serde_json::json!(false));
        let png: &[u8] = &[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
        std::fs::create_dir_all(target.join("adaptive-report").join("shots")).unwrap();
        std::fs::write(target.join("adaptive-report").join("shots").join("p--start.png"), png).unwrap();
        std::fs::write(target.join("adaptive-report").join("results.json"), r#"{"game":"My App","results":[{"device":"p","deviceName":"A phone","group":"phone upright","w":390,"h":844,"screen":"start","variant":"guest","shot":"shots/p--start.png","findings":[]}]}"#).unwrap();
        let v = devices_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["found"], serde_json::json!(true));
        assert_eq!(v["rows"].as_array().map(|a| a.len()), Some(1));
        assert!(devices_shot(&node, &kit, &ws, "walk", 0).unwrap().is_some());
        assert!(devices_shot(&node, &kit, &ws, "walk", 1).unwrap().is_none());
        assert!(devices_shot(&node, &kit, &ws, "../x", 0).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The play tester screen reads runs (done and playing), one run's numbers, and JPEG pictures by number only.
    #[test]
    fn play_tests_read_runs_numbers_and_numbered_pictures_only() {
        assert!(play_ids_ok("acme", "20260101-000000-abc123"));
        assert!(!play_ids_ok("../x", "20260101-000000-abc123") && !play_ids_ok("acme", "20260101-000000-abc12g") && !play_ids_ok("Acme", "20260101-000000-abc123") && !play_ids_ok("acme", "../../20260101-0000"));
        let node = match std::process::Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        let kit = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-play-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        std::fs::create_dir_all(&target).unwrap();
        let v = playtest_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["found"], serde_json::json!(false));
        let run = target.join("playtest-report").join("acme").join("runs").join("20260101-000000-abc123");
        std::fs::create_dir_all(run.join("shots")).unwrap();
        std::fs::write(run.join("shots").join("01-start.jpg"), [0xff, 0xd8, 0xff, 0xe0, 1, 2]).unwrap();
        std::fs::write(run.join("report.json"), r#"{"runId":"20260101-000000-abc123","game":"acme","kind":"explore","size":{"id":"p","label":"A phone"},"side":"guest","started":"2026-01-01T00:00:00Z","seconds":30,"verdict":"explored","exit":0,"coverage":{"screens":2,"moves":9,"worked":5},"counts":{},"findings":[],"moves":[],"stats":{"series":[{"t":1,"own":{"screens":1,"moves":1,"worked":1},"m":{"coins":3}}]}}"#).unwrap();
        let v = playtest_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["runs"].as_array().map(|a| a.len()), Some(1));
        let r = playtest_run(&node, &kit, &ws, "acme", "20260101-000000-abc123").unwrap().unwrap();
        assert_eq!(r["metrics"], serde_json::json!(["coins"]));
        assert!(playtest_run(&node, &kit, &ws, "acme", "20260101-000000-abc999").unwrap().is_none());
        assert!(playtest_shot(&node, &kit, &ws, "acme", "20260101-000000-abc123", 0).unwrap().is_some());
        assert!(playtest_shot(&node, &kit, &ws, "acme", "20260101-000000-abc123", 1).unwrap().is_none());
        assert!(playtest_shot(&node, &kit, &ws, "..", "20260101-000000-abc123", 0).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The logic map: nothing yet says so; a running run's suites, states and links; never a file name.
    #[test]
    fn logic_map_reads_states_and_links_without_file_names() {
        let node = match std::process::Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        let kit = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-map-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        std::fs::create_dir_all(target.join(".harness")).unwrap();
        assert_eq!(logicmap_view(&node, &kit, &ws).unwrap()["found"], serde_json::json!(false));
        std::fs::write(target.join(".harness").join("local-map.json"), r#"{"v":1,"suites":{"check:a":{"result":"pass","inputs":{"r src/one.js":"x","r src/two.js":"y"},"deps":[]},"check:b":{"result":"fail","inputs":{"r src/one.js":"x","r src/two.js":"y"},"deps":["check:a"]}}}"#).unwrap();
        std::fs::write(target.join(".harness").join("live.json"), r#"{"v":1,"state":"running","running":"check:b","suites":[{"s":"check:a","state":"pass","sec":2},{"s":"check:b","state":"running"}]}"#).unwrap();
        let v = logicmap_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["run"]["running"], serde_json::json!("check:b"));
        assert_eq!(v["counts"]["running"], serde_json::json!(1));
        let links = v["links"].as_array().unwrap();
        assert!(links.iter().any(|l| l["kind"] == "feeds" && l["from"] == "check:a" && l["to"] == "check:b"));
        assert!(links.iter().any(|l| l["kind"] == "shares"));
        assert!(!v.to_string().contains("src/one.js"));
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

    /// Home's summary with no run book: found false, every count zero, no focus for the rocket.
    #[test]
    fn data_queries_take_only_fixed_words() {
        let ok = DataQuery { kind: "gate".into(), result: "fail".into(), place: "all".into(), text: "export".into(), page: 2 };
        assert!(ok.check().is_ok());
        for bad in [DataQuery { kind: "--eval".into(), ..ok.clone() }, DataQuery { result: "x".into(), ..ok.clone() }, DataQuery { text: "a\nb".into(), ..ok.clone() }, DataQuery { page: 99_999, ..ok.clone() }] {
            assert!(bad.check().is_err());
        }
    }

    #[test]
    fn home_view_with_no_runs_has_no_focus() {
        let node = match std::process::Command::new("node").arg("--version").output() { Ok(o) if o.status.success() => PathBuf::from("node"), _ => return };
        let kit = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-home-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let v = home_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["found"], serde_json::json!(false));
        for k in ["runs", "active", "inFlight", "fixing"] { assert_eq!(v[k], serde_json::json!(0), "{k}"); }
        assert!(v["focus"].is_null());
        let d = data_view(&node, &kit, &ws, &DataQuery { kind: "all".into(), result: "fail".into(), place: String::new(), text: "x".into(), page: 0 }).unwrap();
        assert_eq!(d["found"], serde_json::json!(false));
        assert_eq!(d["runs"], serde_json::json!(0));
        assert_eq!(d["pages"], serde_json::json!(1));
        let _ = std::fs::remove_dir_all(&root);
    }
}

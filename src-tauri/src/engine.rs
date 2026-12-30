//! Runs the bundled kit with the bundled Node: always the same program, the same script and fixed flags, with a
//! short list of environment variables (no keys), a time limit, and only after the kit passes its manifest check.
//! Flow: lib.rs asks for a status, stats or a play test line; each runs the bundled Node on a fixed kit script with
//! fixed flags in the mission folder, under a time limit, after the kit passed its manifest check.
//! Works with: lib.rs (engine_status, gate_stats, playtest_*), manifest.rs, workspace.rs, kit/ (the scripts).

use crate::manifest;
use crate::workspace::Workspace;
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// How long one engine run may take before it is stopped.
const LIMIT: Duration = Duration::from_secs(30);
/// The only variables the engine inherits. Keys never ride the environment wholesale.
pub const KEEP_ENV: [&str; 9] = [
    "PATH",
    "SystemRoot",
    "SYSTEMROOT",
    "HOME",
    "USERPROFILE",
    "TEMP",
    "TMP",
    "LANG",
    "ComSpec",
];

#[derive(Serialize, Debug, PartialEq)]
pub struct Step {
    /// The kit's step id, read back from its title (the status text carries titles only); empty when unknown.
    pub id: String,
    pub state: String,
    pub title: String,
    pub detail: String,
}

#[derive(Serialize, Debug)]
pub struct Status {
    pub kit_version: String,
    pub node_version: String,
    pub workspace: String,
    /// The picked Mission's own folder: what "setup finished" is remembered for, one Mission at a time.
    pub project: String,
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
fn run(program: &Path, args: &[&std::ffi::OsStr], cwd: &Path) -> Result<String, String> {
    run_for(program, args, cwd, LIMIT)
}

/// Runs a program with fixed arguments, a short safe environment and a time limit.
fn run_for(program: &Path, args: &[&std::ffi::OsStr], cwd: &Path, limit: Duration) -> Result<String, String> {
    let (ok, out, err, status) = run_out(program, args, cwd, limit)?;
    if !ok {
        return Err(format!("the engine stopped with {status}: {}", err.trim()));
    }
    Ok(out)
}

/// Runs a program like run_for, but hands back its output whether it passed or not: (passed, stdout, stderr, status).
fn run_out(
    program: &Path,
    args: &[&std::ffi::OsStr],
    cwd: &Path,
    limit: Duration,
) -> Result<(bool, String, String, String), String> {
    run_live(program, args, cwd, limit, None)
}

/// A line the engine prints on its error stream as it works, handed over at once (setup progress).
pub type Live = Box<dyn Fn(&str) + Send + 'static>;

/// Runs a program like run_out, handing each error-stream line to live as it comes, when given.
fn run_live(
    program: &Path,
    args: &[&std::ffi::OsStr],
    cwd: &Path,
    limit: Duration,
    live: Option<Live>,
) -> Result<(bool, String, String, String), String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .current_dir(cwd)
        .env_clear()
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for k in KEEP_ENV {
        if let Some(v) = std::env::var_os(k) {
            cmd.env(k, v);
        }
    }
    crate::browser::add_env(&mut cmd);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = crate::step::Step::spawn(&mut cmd).map_err(|e| format!("cannot start the engine: {e}"))?;
    // Both pipes are drained while the program runs: an answer over the pipe's buffer (64 KB on Linux) would
    // otherwise block the program and run it into the time limit.
    // Refuse oversized structured replies, but keep draining both pipes so the child can finish.
    let mut stdout = child.stdout.take().ok_or("Missing engine output")?;
    let out_t = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let mut block = [0u8; 8192];
        loop {
            let n = stdout.read(&mut block)?;
            if n == 0 {
                break;
            }
            let room = (32 * 1024 * 1024 + 1usize).saturating_sub(bytes.len());
            bytes.extend_from_slice(&block[..n.min(room)]);
        }
        Ok::<_, std::io::Error>(bytes)
    });
    let stderr = child.stderr.take().ok_or("Missing engine diagnostics")?;
    let err_t = std::thread::spawn(move || {
        let mut all = Vec::new();
        crate::step::lines(stderr, |line| {
            if let Some(f) = live.as_ref() {
                f(String::from_utf8_lossy(line).trim_end());
            }
            let room = (1024 * 1024usize).saturating_sub(all.len());
            all.extend_from_slice(&line[..line.len().min(room)]);
            true
        })?;
        Ok::<_, std::io::Error>(all)
    });
    let started = Instant::now();
    loop {
        let state = match child.try_wait() {
            Ok(state) => state,
            Err(error) => {
                let _ = out_t.join();
                let _ = err_t.join();
                return Err(error.to_string());
            }
        };
        match state {
            Some(status) => {
                let output = out_t.join();
                let errors = err_t.join();
                let bytes = output
                    .map_err(|_| "Output reader stopped")?
                    .map_err(|e| e.to_string())?;
                if bytes.len() > 32 * 1024 * 1024 {
                    return Err("Engine reply exceeded 32 MiB".into());
                }
                let out = String::from_utf8(bytes).map_err(|e| e.to_string())?;
                let err = String::from_utf8_lossy(
                    &errors
                        .map_err(|_| "Diagnostic reader stopped")?
                        .map_err(|e| e.to_string())?,
                )
                .into_owned();
                return Ok((status.success(), out, err, status.to_string()));
            }
            None if started.elapsed() > limit => {
                child.finish();
                let _ = out_t.join();
                let _ = err_t.join();
                return Err(format!(
                    "the engine took longer than {} seconds and was stopped",
                    limit.as_secs()
                ));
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
            Some(Step {
                id: step_id(title).into(),
                state: state.into(),
                title: title.into(),
                detail: detail.into(),
            })
        })
        .collect()
}

/// Maps a kit step title (kit/start.mjs steps()) to its id, so the page can tell the steps apart.
pub fn step_id(title: &str) -> &'static str {
    const IDS: [(&str, &str); 10] = [
        ("This machine", "machine"),
        ("Install the kit", "install"),
        ("Your project", "project"),
        ("The Admin's tiles", "tiles"),
        ("The owner", "owner"),
        ("Where the checks run", "runner"),
        ("Your AI roles", "ai"),
        ("GitHub's settings", "github"),
        ("Device review", "devices"),
        ("The proof", "proof"),
    ];
    IDS.iter().find(|(t, _)| *t == title).map(|(_, id)| *id).unwrap_or("")
}

/// Starts or reads the kit engine and returns its setup steps for the dashboard.
pub fn status(node: &Path, kit: &Path, ws: &Workspace) -> Result<Status, String> {
    // Plain paths, never Windows' \\?\ form: the kit's start.mjs compares its own path with the one it was started by,
    // and a \\?\ path never matches, so it printed nothing.
    let kit = dunce::simplified(kit);
    let source = manifest::verify(kit)?;
    let version = run(node, &["--version".as_ref()], ws.root())?.trim().to_string();
    let target = ws.project()?;
    let start = kit.join("start.mjs");
    let out = run(
        node,
        &[
            start.as_os_str(),
            "--target".as_ref(),
            target.as_os_str(),
            "--status".as_ref(),
        ],
        ws.root(),
    )?;
    let steps = parse_status(&out);
    if steps.is_empty() {
        // The kit printed no step at all: never show that as "0 of 0 done".
        let first = out.lines().find(|l| !l.trim().is_empty()).unwrap_or("nothing");
        return Err(format!(
            "the kit's setup check printed no steps (it said: {})",
            first.chars().take(160).collect::<String>()
        ));
    }
    Ok(Status {
        kit_version: source.version,
        node_version: version,
        workspace: ws.root().display().to_string(),
        project: target.display().to_string(),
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
    /// The owner says the four GitHub settings are made (the kit's "I set all four"), from the setup wizard.
    #[serde(default)]
    pub github: bool,
}

impl SetupJob {
    /// Checks a setup answer before the kit gets it: project name length and characters.
    pub fn check(&self) -> Result<(), String> {
        let name = self.project.trim();
        if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
            return Err("Give the project a name of 1 to 80 characters.".into());
        }
        let b = &self.branch;
        let branch_ok = !b.is_empty()
            && b.len() <= 100
            && !b.starts_with('-')
            && !b.contains("..")
            && b.chars().all(|c| c.is_ascii_alphanumeric() || "._/-".contains(c));
        if !branch_ok {
            return Err("A branch name is letters, digits and . _ / - (like main).".into());
        }
        let m = &self.marker;
        let marker_ok = m.is_empty()
            || (m.len() >= 2
                && m.len() <= 61
                && m.starts_with(|c: char| c.is_ascii_uppercase())
                && m.chars()
                    .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_'));
        if !marker_ok {
            return Err("A production marker is a variable name in capitals (like RENDER), or leave it empty.".into());
        }
        if !RUNNERS.contains(&self.runner.as_str()) {
            return Err("Pick where the checks run.".into());
        }
        Ok(())
    }
}

#[derive(serde::Deserialize, Serialize, Debug)]
pub struct Did {
    pub id: String,
    pub ok: bool,
    pub what: String,
}

#[derive(serde::Deserialize, Serialize, Debug)]
pub struct SetupStep {
    pub id: String,
    pub state: String,
    pub title: String,
    pub detail: String,
}

#[derive(serde::Deserialize, Serialize, Debug)]
pub struct SetupResult {
    pub did: Vec<Did>,
    pub steps: Vec<SetupStep>,
}

/// Does the kit's setup steps in the workspace's project folder, after the kit passes its manifest check.
pub fn setup(
    node: &Path,
    kit: &Path,
    ws: &Workspace,
    job: &SetupJob,
    live: Option<Live>,
) -> Result<SetupResult, String> {
    job.check()?;
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let job_json = serde_json::to_string(&SetupJob {
        project: job.project.trim().to_string(),
        ..job.clone()
    })
    .map_err(|e| e.to_string())?;
    let (ok, out, err, status) = run_live(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            SETUP_AUTO.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
            job_json.as_ref(),
        ],
        ws.root(),
        SETUP_LIMIT,
        live,
    )?;
    if !ok {
        return Err(format!(
            "the engine stopped with {status}: {}",
            err.lines()
                .filter(|l| !l.starts_with("@@"))
                .collect::<Vec<_>>()
                .join("\n")
                .trim()
        ));
    }
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the setup gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the setup's answer could not be read: {e}"))
}

/// Gate health (dashboard): the project's run book counted by the kit's own book.mjs. Read only.
const GATE_STATS: &str = concat!(
    include_str!("../engine/shared-runs.mjs"),
    "\n",
    include_str!("../engine/gate-stats.mjs")
);

/// Reads the gate's pass and fail numbers from the kit for the Gate health charts.
pub fn gate_stats(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            GATE_STATS.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
        ],
        ws.root(),
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the gate count gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the gate count could not be read: {e}"))
}

/// The Data page's reader, compiled into the app and run by the bundled Node.js.
const DATA_VIEW: &str = concat!(
    include_str!("../engine/shared-runs.mjs"),
    "\n",
    include_str!("../engine/data-view.mjs")
);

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
        let one = |v: &str, ok: &[&str], what: &str| {
            if v.is_empty() || ok.contains(&v) {
                Ok(())
            } else {
                Err(format!("pick a {what} from the list"))
            }
        };
        one(&self.kind, &["all", "precheck", "gate"], "kind")?;
        one(
            &self.result,
            &["all", "pass", "fail", "cancelled", "skipped", "running"],
            "result",
        )?;
        one(&self.place, &["all", "local", "cloud", "own-runner", "hosted"], "place")?;
        if self.text.chars().count() > 60 || self.text.chars().any(|c| c.is_control()) {
            return Err("the search is too long or holds control characters".into());
        }
        if self.page > 10_000 {
            return Err("that page is past the end".into());
        }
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
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            DATA_VIEW.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
            qj.as_ref(),
        ],
        ws.root(),
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the data read gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the data read could not be read: {e}"))
}

/// Home's summary reader, compiled into the app and run by the bundled Node.js.
const HOME_VIEW: &str = concat!(
    include_str!("../engine/shared-runs.mjs"),
    "\n",
    include_str!("../engine/home-view.mjs")
);

/// Home's summary: where the next change after the last one that went live is on the line, and the counts (active
/// runs, failing changes, changes in flight, what needs the owner), from the run book with the kit's own readers.
pub fn home_view(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            HOME_VIEW.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
        ],
        ws.root(),
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the home summary gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the home summary could not be read: {e}"))
}

/// The local server script, compiled into the app and run by the bundled Node.js.
const LOCAL_SERVE: &str = include_str!("../engine/local-serve.mjs");
/// How the project runs on this computer: Node.js (default), the framework's dev server, Apache or nginx, always on
/// 127.0.0.1. "how" and "port" are checked here before the script sees them.
pub const LOCAL_HOWS: [&str; 4] = ["node", "dev", "apache", "nginx"];

/// Checks how a local job runs and its port before they are saved.
pub fn local_job_ok(how: &str, port: u16) -> Result<(), String> {
    if !LOCAL_HOWS.contains(&how) {
        return Err("Pick how it runs locally.".into());
    }
    if port < 1024 {
        return Err("Pick a port from 1024 to 65535.".into());
    }
    Ok(())
}

/// Reads ("view") or writes ("set") the project's local server choice. Writes only inside the project folder.
pub fn local_serve(node: &Path, ws: &Workspace, set: Option<(&str, u16)>) -> Result<serde_json::Value, String> {
    let job = match set {
        Some((how, port)) => {
            local_job_ok(how, port)?;
            serde_json::json!({ "act": "set", "how": how, "port": port })
        }
        None => serde_json::json!({ "act": "view" }),
    };
    let target = ws.project()?;
    let j = job.to_string();
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            LOCAL_SERVE.as_ref(),
            target.as_os_str(),
            j.as_ref(),
        ],
        ws.root(),
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the local server step gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the local server step could not be read: {e}"))
}

/// The mission's stack check (engine/stack-check.mjs), written into each mission as .dreamsuite/stack-check.mjs.
pub const STACK_CHECK: &str = include_str!("../engine/stack-check.mjs");

/// The allowed list file the stack check reads, as DreamSuite writes it: the catalogue plus approved tech.
fn catalogue_text(allowed: &[String]) -> Result<String, String> {
    let cat = serde_json::json!({ "allowed": allowed, "note": "Written by DreamSuite from its catalogue and approved new tech. Change it in the app, not here." });
    Ok(serde_json::to_string_pretty(&cat).map_err(|e| e.to_string())? + "\n")
}

/// Brings a mission's own copy of the stack check and its allowed list up to this app's, when the mission already has
/// the stack check. It runs nothing, never touches the card (a pin stays the owner's call) and writes only a file whose
/// text differs, never through a link. Returns the files it changed.
pub fn catalogue_refresh(dir: &Path, allowed: &[String]) -> Result<Vec<String>, String> {
    let mut did = vec![];
    if !crate::under_no_link(dir, &[".dreamsuite", "stack-check.mjs"])?.is_file() {
        return Ok(did);
    }
    let want = [
        ("stack-check.mjs", STACK_CHECK.to_string()),
        ("catalogue.json", catalogue_text(allowed)?),
    ];
    for (name, text) in want {
        let f = crate::under_no_link(dir, &[".dreamsuite", name])?;
        if std::fs::read_to_string(&f)
            .map(|t| t.replace("\r\n", "\n") == text)
            .unwrap_or(false)
        {
            continue;
        }
        crate::write_no_link(dir, &format!(".dreamsuite/{name}"), text.as_bytes())?;
        did.push(format!(".dreamsuite/{name}"));
    }
    Ok(did)
}

/// Writes the stack check and the allowed list (the catalogue plus approved tech) into the mission's .dreamsuite
/// folder, then has the check add itself as check:stack to the project's package.json and harness.config.json, when
/// those exist. Returns the files it changed. Writes only inside the mission folder.
pub fn stack_check_install(node: &Path, dir: &Path, allowed: &[String]) -> Result<Vec<String>, String> {
    let cd = dir.join(".dreamsuite");
    std::fs::create_dir_all(&cd).map_err(|e| format!("cannot make .dreamsuite: {e}"))?;
    std::fs::write(cd.join("stack-check.mjs"), STACK_CHECK)
        .map_err(|e| format!("cannot write the stack check: {e}"))?;
    std::fs::write(cd.join("catalogue.json"), catalogue_text(allowed)?)
        .map_err(|e| format!("cannot write the catalogue list: {e}"))?;
    let out = run(
        node,
        &[".dreamsuite/stack-check.mjs".as_ref(), "--install".as_ref()],
        dir,
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the stack check gave no answer")?;
    let v: serde_json::Value =
        serde_json::from_str(line).map_err(|e| format!("the stack check's answer could not be read: {e}"))?;
    Ok(v["did"]
        .as_array()
        .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
        .unwrap_or_default())
}

/// The device review reader, compiled into the app and run by the bundled Node.js.
const DEVICES: &str = include_str!("../engine/devices.mjs");

/// Device review: the project's last device size walk and headset pictures, as the kit's own reader gives them.
pub fn devices_view(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            DEVICES.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
            "view".as_ref(),
        ],
        ws.root(),
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the device review gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the device review could not be read: {e}"))
}

/// The Section 508 gate's switch in the kit (section508/s508-switch.mjs), for the project on board: `what` is state,
/// on, off, view, tick or badge, with up to two plain arguments. It reads and writes the project's files only and never
/// loads the project's config or code. Returns the one line of JSON it prints.
pub fn s508(
    node: &Path,
    kit: &Path,
    ws: &Workspace,
    what: &str,
    a: &str,
    b: &str,
) -> Result<serde_json::Value, String> {
    if !["state", "on", "off", "view", "tick", "badge"].contains(&what) {
        return Err("not a Section 508 action".into());
    }
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let script = kit.join("section508").join("s508-switch.mjs");
    let out = run(
        node,
        &[
            script.as_os_str(),
            target.as_os_str(),
            what.as_ref(),
            a.as_ref(),
            b.as_ref(),
        ],
        &target,
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the Section 508 gate gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the Section 508 answer could not be read: {e}"))
}

/// The encryption level's switch in the kit (crypto/crypto-switch.mjs), for the project on board: `what` is state,
/// level (with the level in `a`) or scan. It reads and writes the project's files only and never runs the project's
/// code. Returns the one line of JSON it prints.
pub fn crypto(node: &Path, kit: &Path, ws: &Workspace, what: &str, a: &str) -> Result<serde_json::Value, String> {
    if !["state", "level", "scan"].contains(&what) {
        return Err("not an encryption action".into());
    }
    if what == "level" && !["pq", "modern", "compatible"].contains(&a) {
        return Err("not an encryption level".into());
    }
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let script = kit.join("crypto").join("crypto-switch.mjs");
    let (_, out, err, _) = run_out(
        node,
        &[script.as_os_str(), target.as_os_str(), what.as_ref(), a.as_ref()],
        &target,
        LIMIT,
    )?;
    last_json(&out, &err, "the encryption check")
}

/// Checks a live server against an encryption level with the kit's crypto/crypto-server.mjs: TLS handshakes only, to
/// the host given, no request sent. `host` is a plain host name with an optional port.
pub fn crypto_server(
    node: &Path,
    kit: &Path,
    ws: &Workspace,
    host: &str,
    level: &str,
) -> Result<serde_json::Value, String> {
    let ok_host = !host.is_empty()
        && host.len() <= 260
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == ':')
        && !host.starts_with(['-', '.', ':']);
    if !ok_host {
        return Err("type a server name such as admin.example.com".into());
    }
    if !["pq", "modern", "compatible"].contains(&level) {
        return Err("not an encryption level".into());
    }
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let script = kit.join("crypto").join("crypto-server.mjs");
    let (_, out, err, _) = run_out(
        node,
        &[
            script.as_os_str(),
            host.as_ref(),
            "--level".as_ref(),
            level.as_ref(),
            "--json".as_ref(),
        ],
        ws.root(),
        LIMIT,
    )?;
    last_json(&out, &err, "the server check")
}

/// The last line of a kit script's output that is a JSON object, read. A script that fails its check still prints
/// its answer, so the exit status is not the verdict; with no answer, its error stream says why. `what` names it.
fn last_json(out: &str, err: &str, what: &str) -> Result<serde_json::Value, String> {
    let line = out.lines().rev().find(|l| l.starts_with('{')).ok_or_else(|| {
        let why = err.trim().lines().last().unwrap_or("").trim();
        if why.is_empty() {
            format!("{what} gave no answer")
        } else {
            format!("{what} gave no answer: {why}")
        }
    })?;
    serde_json::from_str(line).map_err(|e| format!("{what}'s answer could not be read: {e}"))
}

/// One picture of the device review, by its kind and its number in the list the view gave: base64 PNG, or None.
pub fn devices_shot(node: &Path, kit: &Path, ws: &Workspace, kind: &str, i: u32) -> Result<Option<String>, String> {
    if kind != "walk" && kind != "vr" {
        return Err("not a kind of picture".into());
    }
    if i > 9999 {
        return Err("no such picture".into());
    }
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let n = i.to_string();
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            DEVICES.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
            "shot".as_ref(),
            kind.as_ref(),
            n.as_ref(),
        ],
        ws.root(),
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the picture gave no answer")?;
    let v: serde_json::Value = serde_json::from_str(line).map_err(|e| format!("the picture could not be read: {e}"))?;
    Ok(v.get("png").and_then(|p| p.as_str()).map(|s| s.to_string()))
}

/// The play tester reader, compiled into the app and run by the bundled Node.js.
const PLAYTEST: &str = include_str!("../engine/playtest.mjs");

/// A game id and a run id as the play tester writes them: letters, digits and dashes; and YYYYMMDD-HHMMSS-hex6.
pub fn play_ids_ok(game: &str, run: &str) -> bool {
    let g = !game.is_empty()
        && game.len() <= 40
        && game
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !game.starts_with('-');
    let r = run.len() == 22
        && run.bytes().enumerate().all(|(i, b)| match i {
            8 | 15 => b == b'-',
            16..=21 => b.is_ascii_digit() || (b'a'..=b'f').contains(&b),
            _ => b.is_ascii_digit(),
        });
    g && r
}

/// Runs one play tester line through the kit and returns its JSON.
fn playtest_line(
    node: &Path,
    kit: &Path,
    ws: &Workspace,
    args: &[&str],
    what: &str,
) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let mut all: Vec<&std::ffi::OsStr> = vec![
        "--input-type=module".as_ref(),
        "-e".as_ref(),
        PLAYTEST.as_ref(),
        kit.as_os_str(),
        target.as_os_str(),
    ];
    for a in args {
        all.push(a.as_ref());
    }
    let out = run(node, &all, ws.root())?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or(format!("the {what} gave no answer"))?;
    serde_json::from_str(line).map_err(|e| format!("the {what} could not be read: {e}"))
}

/// The play tester's runs, newest first, and the one playing now, as the kit's own reader gives them.
pub fn playtest_view(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    playtest_line(node, kit, ws, &["view"], "play tests list")
}

/// One run: its numbers over time, findings, moves and how many pictures; None when there is no such run.
pub fn playtest_run(
    node: &Path,
    kit: &Path,
    ws: &Workspace,
    game: &str,
    run_id: &str,
) -> Result<Option<serde_json::Value>, String> {
    if !play_ids_ok(game, run_id) {
        return Err("not a play test run".into());
    }
    let v = playtest_line(node, kit, ws, &["run", game, run_id], "play test")?;
    Ok(v.get("run").filter(|r| !r.is_null()).cloned())
}

/// One picture of a run by its number: base64 JPEG, or None.
pub fn playtest_shot(
    node: &Path,
    kit: &Path,
    ws: &Workspace,
    game: &str,
    run_id: &str,
    i: u32,
) -> Result<Option<String>, String> {
    if !play_ids_ok(game, run_id) {
        return Err("not a play test run".into());
    }
    if i > 39 {
        return Err("no such picture".into());
    }
    let n = i.to_string();
    let v = playtest_line(node, kit, ws, &["shot", game, run_id, &n], "picture")?;
    Ok(v.get("jpg").and_then(|p| p.as_str()).map(|s| s.to_string()))
}

/// The logic map reader, compiled into the app and run by the bundled Node.js.
const LOGICMAP: &str = include_str!("../engine/logicmap.mjs");

/// The logic map (Studio 2 step 5): the project's last or running precheck as suites with their states, linked by how
/// they tie together, as the kit's own reader gives it (suite names, states and counts; never a file name).
pub fn logicmap_view(node: &Path, kit: &Path, ws: &Workspace) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    let target = ws.project()?;
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            LOGICMAP.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
        ],
        ws.root(),
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the logic map gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the logic map could not be read: {e}"))
}

/// The console screens' reader, compiled into the app and run by the bundled Node.js.
const CONSOLE_VIEW: &str = concat!(
    include_str!("../engine/shared-runs.mjs"),
    "\n",
    include_str!("../engine/console-view.mjs")
);

/// The sections the app's own Console screens may ask for; anything else is refused before Node starts.
pub const CONSOLE_SECTIONS: [&str; 9] = [
    "runs", "suites", "speed", "line", "team", "chan", "reactor", "a3d", "vr",
];

/// One of the kit Console's or Admin's screens, read from the mission's own books by the kit's own code. With do_wire
/// (the main window only), the Reactor and VR screens first set up what is missing (wire); otherwise read only.
pub fn console_view(
    node: &Path,
    kit: &Path,
    ws: &Workspace,
    section: &str,
    do_wire: bool,
    vr: bool,
) -> Result<serde_json::Value, String> {
    if !CONSOLE_SECTIONS.contains(&section) {
        return Err("pick a screen from the menu".into());
    }
    let kit = dunce::simplified(kit);
    manifest::verify(kit)?;
    // Amazing3D reads only the app's own kit, so it shows before a mission is boarded.
    let target = match ws.project() {
        Ok(t) => t,
        Err(_) if section == "a3d" => ws.root().to_path_buf(),
        Err(e) => return Err(e),
    };
    // The Reactor and the VR test yard set themselves up before they are read, so nobody types a command for them.
    let wired = if do_wire && (section == "reactor" || section == "vr") {
        Some(wire(node, kit, &target, vr)?)
    } else {
        None
    };
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            CONSOLE_VIEW.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
            section.as_ref(),
        ],
        ws.root(),
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the screen gave no answer")?;
    let mut v: serde_json::Value =
        serde_json::from_str(line).map_err(|e| format!("the screen could not be read: {e}"))?;
    if let Some(e) = v.get("error").and_then(|e| e.as_str()) {
        return Err(e.to_string());
    }
    if let (Some(w), Some(o)) = (wired, v.as_object_mut()) {
        o.insert("wired_by_app".into(), w);
    }
    Ok(v)
}

/// The app's own set-up of a mission's Reactor tables and VR checks (engine/wire.mjs), compiled in.
const WIRE: &str = include_str!("../engine/wire.mjs");

/// Seeds the mission's Reactor tables from the checked kit and wires its WebXR pages into check:vr, only where
/// nothing is there yet and only inside the mission folder. VR is wired only when the user has VR on (the "vr"
/// optional part); otherwise its pages are left as they are. Returns what it did and what it found.
pub fn wire(node: &Path, kit: &Path, target: &Path, vr: bool) -> Result<serde_json::Value, String> {
    let kit = dunce::simplified(kit);
    let out = run(
        node,
        &[
            "--input-type=module".as_ref(),
            "-e".as_ref(),
            WIRE.as_ref(),
            kit.as_os_str(),
            target.as_os_str(),
            (if vr { "vr-on" } else { "vr-off" }).as_ref(),
        ],
        target,
    )?;
    let line = out
        .lines()
        .rev()
        .find(|l| l.starts_with('{'))
        .ok_or("the set-up of the Reactor and VR gave no answer")?;
    serde_json::from_str(line).map_err(|e| format!("the set-up of the Reactor and VR could not be read: {e}"))
}

/// A carrier ask the page may make: plan the pull requests named, verify a carrier branch holds them, or name the next.
#[derive(serde::Deserialize, Debug)]
pub struct CarrierAsk {
    pub what: String,
    #[serde(default)]
    pub prs: Vec<u32>,
    #[serde(default)]
    pub alone: Vec<u32>,
    #[serde(default)]
    pub branch: String,
}

impl CarrierAsk {
    /// Checks the ask before anything runs: a known verb, 1 to 30 pull request numbers, and a branch name that cannot
    /// be read as a flag or a path out of the repository. Returns the kit's arguments.
    pub fn args(&self) -> Result<Vec<String>, String> {
        let ok_n = |n: &u32| *n >= 1 && *n <= 9_999_999;
        if !self.prs.iter().all(ok_n) || !self.alone.iter().all(ok_n) {
            return Err("A pull request number is out of range.".into());
        }
        if self.prs.len() > 30 {
            return Err("Plan at most 30 pull requests at once.".into());
        }
        let mut a: Vec<String> = vec![self.what.clone()];
        match self.what.as_str() {
            "name" => {}
            "plan" => {
                if self.prs.is_empty() {
                    return Err("Name the pull requests, in the line's order.".into());
                }
                a.extend(self.prs.iter().map(u32::to_string));
                for n in &self.alone {
                    if !self.prs.contains(n) {
                        return Err(format!("#{n} is not in the list."));
                    }
                    a.push("--alone".into());
                    a.push(n.to_string());
                }
            }
            "verify" => {
                let b = &self.branch;
                let shape = !b.is_empty()
                    && b.len() <= 200
                    && !b.starts_with('-')
                    && !b.contains("..")
                    && !b.starts_with('/')
                    && b.chars().all(|c| c.is_ascii_alphanumeric() || "._/-".contains(c));
                if !shape {
                    return Err("Give the carrier's branch name: letters, digits, dots, dashes and slashes.".into());
                }
                if self.prs.is_empty() {
                    return Err("Name the pull requests the carrier holds.".into());
                }
                a.push(b.clone());
                a.extend(self.prs.iter().map(u32::to_string));
            }
            _ => return Err("not a carrier step".into()),
        }
        a.push("--json".into());
        Ok(a)
    }
}

/// Runs the mission's own kit carrier tool (harness/bin/carrier.mjs, kit P-43) and returns its JSON answer. It reads
/// git only: it fetches the pull requests' heads into refs/carrier/pr/N and merges nothing onto a branch.
pub fn carrier(node: &Path, mission: &Path, ask: &CarrierAsk) -> Result<serde_json::Value, String> {
    let args = ask.args()?;
    let tool = mission.join("harness").join("bin").join("carrier.mjs");
    let meta = std::fs::symlink_metadata(&tool).map_err(|_| {
        "This mission's harness has no carrier tool yet: run Set it up again to bring its kit up to 2.11.0.".to_string()
    })?;
    if !meta.is_file() || meta.file_type().is_symlink() {
        return Err("the mission's carrier tool is not a plain file".into());
    }
    let mut all: Vec<&std::ffi::OsStr> = vec![tool.as_os_str()];
    all.extend(args.iter().map(|x| std::ffi::OsStr::new(x.as_str())));
    let (_, out, err, _) = run_out(node, &all, mission, Duration::from_secs(300))?;
    match out.lines().rev().find(|l| l.starts_with('{')) {
        Some(line) => serde_json::from_str(line).map_err(|e| format!("the carrier answer could not be read: {e}")),
        None => Err(err
            .lines()
            .rev()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("the carrier tool gave no answer")
            .chars()
            .take(300)
            .collect()),
    }
}

#[cfg(test)]
#[path = "engine_tests.rs"]
mod tests;

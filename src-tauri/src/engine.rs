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
    let mut child = cmd.spawn().map_err(|e| format!("cannot start the engine: {e}"))?;
    // Both pipes are drained while the program runs: an answer over the pipe's buffer (64 KB on Linux) would
    // otherwise block the program and run it into the time limit.
    let drain = |p: Option<Box<dyn Read + Send>>| {
        std::thread::spawn(move || {
            let mut b = Vec::new();
            if let Some(mut r) = p {
                let _ = r.read_to_end(&mut b);
            }
            b
        })
    };
    let out_t = drain(child.stdout.take().map(|s| Box::new(s) as Box<dyn Read + Send>));
    let err_pipe = child.stderr.take();
    let err_t = std::thread::spawn(move || {
        let mut all = Vec::new();
        if let Some(r) = err_pipe {
            use std::io::BufRead;
            let mut br = std::io::BufReader::new(r);
            let mut line = Vec::new();
            while br.read_until(b'\n', &mut line).map(|n| n > 0).unwrap_or(false) {
                if let Some(f) = live.as_ref() {
                    f(String::from_utf8_lossy(&line).trim_end());
                }
                all.extend_from_slice(&line);
                line.clear();
            }
        }
        all
    });
    let started = Instant::now();
    loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(status) => {
                let out = String::from_utf8(out_t.join().unwrap_or_default()).map_err(|e| e.to_string())?;
                let err = String::from_utf8_lossy(&err_t.join().unwrap_or_default()).into_owned();
                return Ok((status.success(), out, err, status.to_string()));
            }
            None if started.elapsed() > limit => {
                let _ = child.kill();
                let _ = child.wait();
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
const GATE_STATS: &str = include_str!("../engine/gate-stats.mjs");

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

const HOME_VIEW: &str = include_str!("../engine/home-view.mjs");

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

const CONSOLE_VIEW: &str = include_str!("../engine/console-view.mjs");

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
    /// Checks the ask before anything runs: a known verb, 1 to 30 pull request numbers, and a branch name that cannot be
    /// read as a flag or a path out of the repository. Returns the kit's arguments.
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
mod tests {

    /// Every step the kit prints has an id the page knows, so the wizard never loses a step.
    #[test]
    fn every_kit_step_title_maps_to_its_id() {
        let src = std::fs::read_to_string(std::path::Path::new(crate::SRC_TAURI).join("../kit/start.mjs")).unwrap();
        let mut n = 0;
        for part in src.split("add('").skip(1) {
            let Some((id, rest)) = part.split_once("', '") else {
                continue;
            };
            if !id.chars().all(|c| c.is_ascii_lowercase()) {
                continue;
            }
            let title = rest.split("',").next().unwrap().replace("\\'", "'");
            assert_eq!(super::step_id(&title), id, "kit step {id} ({title})");
            n += 1;
        }
        assert_eq!(n, 10);
    }

    #[test]
    fn a_carrier_ask_takes_numbers_and_a_branch_name_never_a_flag() {
        let ask = |what: &str, prs: Vec<u32>, alone: Vec<u32>, branch: &str| CarrierAsk {
            what: what.into(),
            prs,
            alone,
            branch: branch.into(),
        };
        assert_eq!(
            ask("plan", vec![12, 14], vec![14], "").args().unwrap(),
            vec!["plan", "12", "14", "--alone", "14", "--json"]
        );
        assert_eq!(ask("name", vec![], vec![], "").args().unwrap(), vec!["name", "--json"]);
        assert_eq!(
            ask("verify", vec![3], vec![], "carrier-b").args().unwrap(),
            vec!["verify", "carrier-b", "3", "--json"]
        );
        assert!(ask("plan", vec![], vec![], "").args().is_err());
        assert!(ask("plan", vec![0], vec![], "").args().is_err());
        assert!(ask("plan", vec![1], vec![2], "").args().is_err());
        assert!(ask("plan", (1..=31).collect(), vec![], "").args().is_err());
        assert!(ask("rm", vec![1], vec![], "").args().is_err());
        for bad in ["--upload-pack=x", "-x", "../etc", "/abs", "a b", "a;b", ""] {
            assert!(ask("verify", vec![1], vec![], bad).args().is_err(), "{bad}");
        }
    }

    #[test]
    fn local_server_choices_are_checked() {
        for h in LOCAL_HOWS {
            assert!(local_job_ok(h, 8080).is_ok());
        }
        assert!(local_job_ok("iis", 8080).is_err());
        assert!(local_job_ok("node --inspect", 8080).is_err());
        assert!(local_job_ok("node", 80).is_err());
        assert!(local_job_ok("node", 65535).is_ok());
    }

    use super::*;

    fn job() -> SetupJob {
        SetupJob {
            project: "My App".into(),
            branch: "main".into(),
            marker: "".into(),
            runner: "hosted".into(),
            proof: false,
            github: false,
        }
    }

    #[test]
    fn setup_choices_are_checked_before_the_kit_sees_them() {
        assert!(job().check().is_ok());
        assert!(SetupJob {
            project: " ".into(),
            ..job()
        }
        .check()
        .is_err());
        assert!(SetupJob {
            project: "a\nb".into(),
            ..job()
        }
        .check()
        .is_err());
        for bad in ["", "-x", "a..b", "a b", "main;rm"] {
            assert!(
                SetupJob {
                    branch: bad.into(),
                    ..job()
                }
                .check()
                .is_err(),
                "{bad}"
            );
        }
        for bad in ["render", "R", "1ABC", "A-B"] {
            assert!(
                SetupJob {
                    marker: bad.into(),
                    ..job()
                }
                .check()
                .is_err(),
                "{bad}"
            );
        }
        assert!(SetupJob {
            marker: "RENDER".into(),
            ..job()
        }
        .check()
        .is_ok());
        assert!(SetupJob {
            runner: "mine".into(),
            ..job()
        }
        .check()
        .is_err());
    }

    #[test]
    fn reads_the_kit_status_lines() {
        let text = "  done   This machine: Node 26.15.0, git found\n  todo   Install the kit: not installed yet\n  later  Amazing3D: arrives later\nnoise line\n";
        let steps = parse_status(text);
        assert_eq!(steps.len(), 3);
        assert_eq!(
            steps[0],
            Step {
                id: "machine".into(),
                state: "done".into(),
                title: "This machine".into(),
                detail: "Node 26.15.0, git found".into()
            }
        );
        assert_eq!(steps[2].state, "later");
    }

    /// The real script against the real kit with the Node on this machine (skipped when there is none): the steps a
    /// user would otherwise do by hand come back done, and a second run changes nothing that was done.
    #[test]
    fn set_it_up_does_the_steps() {
        let node = match std::process::Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        if std::process::Command::new("git").arg("--version").output().is_err() {
            return;
        }
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-setup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        for _ in 0..2 {
            let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
            let s2 = seen.clone();
            let r = setup(
                &node,
                &kit,
                &ws,
                &job(),
                Some(Box::new(move |l: &str| s2.lock().unwrap().push(l.to_string()))),
            )
            .unwrap();
            assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
            // each step the setup starts and finishes reaches the window as it happens (setup progress)
            let lines = seen.lock().unwrap().clone();
            assert!(
                lines.iter().any(|l| l.starts_with("@@step {\"id\":\"install\""))
                    && lines.iter().any(|l| l.starts_with("@@did {\"id\":\"runner\"")),
                "{lines:?}"
            );
            for id in ["machine", "install", "project", "tiles", "runner"] {
                assert_eq!(
                    r.steps.iter().find(|s| s.id == id).map(|s| s.state.as_str()),
                    Some("done"),
                    "{id}"
                );
            }
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The Node the app ships (tools/fetch-node.mjs puts it in src-tauri/binaries), else the one on PATH, else none.
    fn shipped_node() -> Option<PathBuf> {
        let dir = Path::new(crate::SRC_TAURI).join("binaries");
        let found = std::fs::read_dir(&dir).ok().and_then(|d| {
            d.flatten().map(|e| e.path()).find(|p| {
                p.file_name()
                    .map(|n| n.to_string_lossy().starts_with("node-"))
                    .unwrap_or(false)
            })
        });
        let node = found.unwrap_or_else(|| PathBuf::from("node"));
        match std::process::Command::new(&node).arg("--version").output() {
            Ok(o) if o.status.success() => Some(node),
            _ => None,
        }
    }

    /// Runs git in the project as a throwaway author, and fails the test when git fails.
    fn git(dir: &Path, args: &[&str]) {
        let o = std::process::Command::new("git")
            .args([
                "-c",
                "user.name=DreamSuite test",
                "-c",
                "user.email=test@invalid",
                "-c",
                "core.autocrlf=false",
            ])
            .args(args)
            .current_dir(dir)
            .output()
            .unwrap();
        assert!(
            o.status.success(),
            "git {args:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
    }

    /// Runs the kit's precheck in the project the way a user's machine does (a short, plain environment, nothing sent)
    /// and says whether it passed.
    fn precheck(node: &Path, dir: &Path) -> bool {
        let mut c = std::process::Command::new(node);
        c.args(["harness/bin/precheck.mjs", "--base", "main", "--no-keep"])
            .current_dir(dir)
            .env_clear();
        for k in KEEP_ENV {
            if let Some(v) = std::env::var_os(k) {
                c.env(k, v);
            }
        }
        let o = c.output().unwrap();
        o.status.success()
    }

    /// THE FULL RUN: a fresh workspace, the training sample hello-harness as the project, Set it up through the app's
    /// own setup script with the real kit and the Node the app ships, then real prechecks on a branch: a good change
    /// passes, a broken change is caught, and the app's Data and Logic map screens read both runs back. Runs in every
    /// Windows build (cargo test), so no release goes out unless it passes there. Skipped only where there is no Node
    /// or git.
    #[test]
    fn a_real_run_goes_through_the_app_from_setup_to_a_caught_failure() {
        let Some(node) = shipped_node() else { return };
        if std::process::Command::new("git").arg("--version").output().is_err() {
            return;
        }
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
        let sample = Path::new(crate::SRC_TAURI)
            .join("..")
            .join("samples")
            .join("hello-harness");
        let root = std::env::temp_dir().join(format!("ds-fullrun-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        // The sample, copied out so it stays clean (samples/README.md).
        let mut stack = vec![sample.clone()];
        while let Some(d) = stack.pop() {
            for e in std::fs::read_dir(&d).unwrap().flatten() {
                let to = target.join(e.path().strip_prefix(&sample).unwrap());
                if e.file_type().unwrap().is_dir() {
                    std::fs::create_dir_all(&to).unwrap();
                    stack.push(e.path());
                } else {
                    std::fs::create_dir_all(to.parent().unwrap()).unwrap();
                    std::fs::write(
                        &to,
                        std::fs::read(e.path())
                            .unwrap()
                            .into_iter()
                            .filter(|b| *b != b'\r')
                            .collect::<Vec<u8>>(),
                    )
                    .unwrap();
                }
            }
        }
        // 1 Set it up, as the button does: every step it does comes back done.
        let job = SetupJob {
            project: "Hello Harness".into(),
            branch: "main".into(),
            marker: "".into(),
            runner: "local".into(),
            proof: false,
            github: false,
        };
        let r = setup(&node, &kit, &ws, &job, None).unwrap();
        assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
        for id in ["machine", "install", "project", "tiles", "runner"] {
            assert_eq!(
                r.steps.iter().find(|s| s.id == id).map(|s| s.state.as_str()),
                Some("done"),
                "{id}: {:?}",
                r.steps
            );
        }
        assert!(std::fs::read_to_string(target.join("package.json"))
            .unwrap()
            .contains("harness:check"));
        // 2 A first change on a branch: the precheck picks the suite and it passes.
        git(&target, &["add", "-A"]);
        git(&target, &["commit", "-q", "-m", "the sample, set up"]);
        git(&target, &["checkout", "-q", "-b", "first-change"]);
        let greet = target.join("src").join("greet.js");
        let good = std::fs::read_to_string(&greet).unwrap();
        std::fs::write(
            &greet,
            format!("{good}\n// A harmless note: the precheck still passes.\n"),
        )
        .unwrap();
        assert!(precheck(&node, &target), "a good change must pass the precheck");
        // 3 A broken change: the precheck must catch it.
        std::fs::write(&greet, good.replace("Hello, ${who}!", "Goodbye, ${who}!")).unwrap();
        assert!(!precheck(&node, &target), "a broken change must fail the precheck");
        // 4 The app reads both runs back: the Data screen and the Logic map.
        let d = data_view(
            &node,
            &kit,
            &ws,
            &DataQuery {
                kind: "all".into(),
                result: "all".into(),
                place: "all".into(),
                text: String::new(),
                page: 0,
            },
        )
        .unwrap();
        assert_eq!(d["runs"], serde_json::json!(2), "{d}");
        assert_eq!(d["byResult"]["pass"], serde_json::json!(1), "{d}");
        assert_eq!(d["byResult"]["fail"], serde_json::json!(1), "{d}");
        assert_eq!(d["rows"][0]["failed"][0], serde_json::json!("check:unit"), "{d}");
        let m = logicmap_view(&node, &kit, &ws).unwrap();
        assert_eq!(m["run"]["result"], serde_json::json!("fail"), "{m}");
        assert!(
            m["nodes"]
                .as_array()
                .unwrap()
                .iter()
                .any(|n| n["id"] == "check:unit" && n["state"] == "fail"),
            "{m}"
        );
        // The app's own Runs, Suites and Line screens read the same two runs, the caught failure on top.
        let r = console_view(&node, &kit, &ws, "runs", true, false).unwrap();
        assert_eq!(r["total"], serde_json::json!(2), "{r}");
        assert_eq!(r["runs"][0]["result"], serde_json::json!("fail"), "{r}");
        assert!(
            r["runs"][0]["suites"]
                .as_array()
                .unwrap()
                .iter()
                .any(|x| x["s"] == "check:unit" && x["r"] == "fail"),
            "{r}"
        );
        let su = console_view(&node, &kit, &ws, "suites", true, false).unwrap();
        assert!(
            su["suites"]
                .as_array()
                .unwrap()
                .iter()
                .any(|x| x["s"] == "check:unit" && x["fail"] == 1 && x["pass"] == 1),
            "{su}"
        );
        for s in ["speed", "line", "team", "chan", "reactor"] {
            console_view(&node, &kit, &ws, s, true, false).unwrap();
        }
        let vr = console_view(&node, &kit, &ws, "vr", true, false).unwrap();
        assert!(
            vr["checks"].as_array().unwrap().len() > 30,
            "every VR check the kit plays"
        );
        assert_eq!(vr["wired"]["config"], false);
        assert_eq!(vr["runs"].as_array().unwrap().len(), 0);
        let a = console_view(&node, &kit, &ws, "a3d", true, false).unwrap();
        assert!(
            a["rows"].as_array().unwrap().len() > 900,
            "the Amazing3D rules came back short"
        );
        assert!(console_view(&node, &kit, &ws, "../x", true, false).is_err());
        // The five measures come back with Gate health (kit P-44), each with its target.
        let g = gate_stats(&node, &kit, &ws).unwrap();
        assert_eq!(g["value"]["measures"].as_array().map(|a| a.len()), Some(5), "{g}");
        // 5 The mission's own carrier tool answers through the app (no remote here, so the first carrier is A).
        let c = carrier(
            &node,
            &target,
            &CarrierAsk {
                what: "name".into(),
                prs: vec![],
                alone: vec![],
                branch: String::new(),
            },
        )
        .unwrap();
        assert_eq!(c["next"], serde_json::json!("A"), "{c}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// THE DREAM STREET RUN: the Dream Street starter mission, written as the app writes it, set up with the real kit
    /// and the Node the app ships, then real prechecks on a branch: a harmless change passes, and a change that stops
    /// Samantha and the robot hiding is caught by the game's own tests. Skipped only where there is no Node or git.
    #[test]
    fn the_dream_street_mission_goes_through_the_harness() {
        let Some(node) = shipped_node() else { return };
        if std::process::Command::new("git").arg("--version").output().is_err() {
            return;
        }
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-dreamstreet-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        let fill = |t: &str| {
            t.replace("{{NAME}}", "Dream Street")
                .replace("{{ID}}", "dream-street")
                .replace("{{PURPOSE}}", "A hidden object game for every screen")
                .replace("{{REPO_URL}}", "https://github.com/you/dream-street")
        };
        let (_, files) = crate::starters_gen::STARTERS
            .iter()
            .find(|(k, _)| *k == "dream-street")
            .unwrap();
        for (rel, t) in files.iter() {
            let f = target.join(rel);
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::write(&f, fill(t)).unwrap();
        }
        let (_, art) = crate::starters_gen::STARTER_ART
            .iter()
            .find(|(k, _)| *k == "dream-street")
            .unwrap();
        for (rel, b) in art.iter() {
            let f = target.join(rel);
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::write(&f, b).unwrap();
        }
        let job = SetupJob {
            project: "Dream Street".into(),
            branch: "main".into(),
            marker: "".into(),
            runner: "local".into(),
            proof: false,
            github: false,
        };
        let r = setup(&node, &kit, &ws, &job, None).unwrap();
        assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
        assert!(std::fs::read_to_string(target.join("package.json"))
            .unwrap()
            .contains("harness:check"));
        // The device review is set up (the game has a screen); it needs a browser, which a build machine may not have,
        // so this run keeps to the game's own tests (the device review is run on its own, docs/TRAINING.md lesson 9).
        let cfg = target.join("harness.config.json");
        let text = std::fs::read_to_string(&cfg).unwrap();
        assert!(
            text.contains("check:devices"),
            "setup must add the device review: {text}"
        );
        let mut v: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert!(
            text.contains("check:desktop"),
            "setup must add the desktop app's check: {text}"
        );
        v["suites"] = serde_json::json!(["check:unit", "check:desktop"]);
        std::fs::write(&cfg, serde_json::to_string_pretty(&v).unwrap()).unwrap();
        git(&target, &["add", "-A"]);
        git(&target, &["commit", "-q", "-m", "Dream Street, set up"]);
        git(&target, &["checkout", "-q", "-b", "first-change"]);
        let logic = target.join("src").join("logic.js");
        let good = std::fs::read_to_string(&logic).unwrap();
        std::fs::write(
            &logic,
            format!("{good}\n// A harmless note: the precheck still passes.\n"),
        )
        .unwrap();
        assert!(
            precheck(&node, &target),
            "a good change to Dream Street must pass the precheck"
        );
        let broken = good.replace("for (const kind of GUESTS) {", "for (const kind of []) {");
        assert_ne!(broken, good, "the guests line moved: update this test");
        std::fs::write(&logic, broken).unwrap();
        assert!(
            !precheck(&node, &target),
            "losing Samantha and the robot must fail the precheck"
        );
        let d = data_view(
            &node,
            &kit,
            &ws,
            &DataQuery {
                kind: "all".into(),
                result: "all".into(),
                place: "all".into(),
                text: String::new(),
                page: 0,
            },
        )
        .unwrap();
        assert_eq!(d["runs"], serde_json::json!(2), "{d}");
        assert_eq!(d["rows"][0]["failed"][0], serde_json::json!("check:unit"), "{d}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The stack check reads the files exactly as stack.rs detect() does, and holds the card: tech outside the
    /// catalogue, tech not on the card and a version other than the pinned one each fail it.
    #[test]
    fn the_stack_check_matches_detect_and_holds_the_card() {
        let Some(node) = shipped_node() else { return };
        let d = std::env::temp_dir().join(format!("ds-stackcheck-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join(".github/workflows")).unwrap();
        std::fs::create_dir_all(d.join("src-tauri")).unwrap();
        std::fs::write(d.join("package.json"), "{\n    \"name\": \"x\",\n    \"engines\": {\"node\": \">=22\"},\n    \"dependencies\": {\"three\": \"^0.187.0\", \"pg\": \"8.11.0\"}\n}\n").unwrap();
        std::fs::write(
            d.join("src-tauri/Cargo.toml"),
            "[dependencies]\ntauri = { version = \"2.13\" }\n",
        )
        .unwrap();
        std::fs::write(d.join("requirements.txt"), "Flask==3\npsycopg[binary]\n").unwrap();
        std::fs::write(d.join("go.mod"), "module x\r\ngo 1.23\r\n").unwrap();
        std::fs::write(d.join("Dockerfile"), "FROM node:22-alpine\n").unwrap();
        std::fs::write(d.join("render.yaml"), "services: []\n").unwrap();
        std::fs::write(d.join("harness.config.json"), "{\n  \"suites\": [\"check:unit\"]\n}\n").unwrap();
        // Same findings, in the same order, as the app's own reader.
        std::fs::create_dir_all(d.join(".dreamsuite")).unwrap();
        std::fs::write(d.join(".dreamsuite/stack-check.mjs"), STACK_CHECK).unwrap();
        let js = run(&node, &[".dreamsuite/stack-check.mjs".as_ref(), "--list".as_ref()], &d).unwrap();
        let js: Vec<serde_json::Value> = serde_json::from_str(js.trim()).unwrap();
        let rs = crate::stack::detect(&d, &[]);
        assert_eq!(js.len(), rs.len(), "{js:?} vs {rs:?}");
        for (a, b) in js.iter().zip(&rs) {
            assert_eq!(
                (
                    a["id"].as_str().unwrap(),
                    a["version"].as_str().unwrap(),
                    a["found_in"].as_str().unwrap()
                ),
                (b.id.as_str(), b.version.as_str(), b.found_in.as_str())
            );
        }
        // Install adds the suite once, keeping the file's own indent.
        let allowed: Vec<String> = crate::stack::CATALOGUE.iter().map(|(id, _)| id.to_string()).collect();
        assert_eq!(
            stack_check_install(&node, &d, &allowed).unwrap(),
            vec!["package.json", "harness.config.json"]
        );
        assert!(
            stack_check_install(&node, &d, &allowed).unwrap().is_empty(),
            "a second install changes nothing"
        );
        let pkg = std::fs::read_to_string(d.join("package.json")).unwrap();
        assert!(
            pkg.contains("\n    \"scripts\": {\n        \"check:stack\": \"node .dreamsuite/stack-check.mjs\""),
            "{pkg}"
        );
        assert!(std::fs::read_to_string(d.join("harness.config.json"))
            .unwrap()
            .contains("check:stack"));
        let check = |d: &Path| {
            let o = std::process::Command::new(&node)
                .arg(".dreamsuite/stack-check.mjs")
                .current_dir(d)
                .output()
                .unwrap();
            (o.status.success(), String::from_utf8_lossy(&o.stdout).to_string())
        };
        // Only the catalogue part of the project, written on the card as the app saves it.
        for f in ["src-tauri/Cargo.toml", "requirements.txt", "go.mod", "Dockerfile"] {
            std::fs::remove_file(d.join(f)).unwrap();
        }
        let items: Vec<serde_json::Value> = crate::stack::detect(&d, &[])
            .iter()
            .map(|f| serde_json::json!({ "id": f.id, "name": f.name, "version": f.version, "source": "found" }))
            .collect();
        std::fs::write(
            d.join(".dreamsuite/mission.json"),
            serde_json::json!({ "id": "x", "name": "X", "stack": items }).to_string(),
        )
        .unwrap();
        let (ok, out) = check(&d);
        assert!(ok, "{out}");
        // A version other than the pinned one fails.
        std::fs::write(
            d.join("package.json"),
            std::fs::read_to_string(d.join("package.json"))
                .unwrap()
                .replace("^0.187.0", "^0.190.0"),
        )
        .unwrap();
        let (ok, out) = check(&d);
        assert!(!ok && out.contains("pinned at ^0.187.0"), "{out}");
        // Tech outside the catalogue fails until it is approved, then fails again until it is on the card.
        std::fs::write(
            d.join("package.json"),
            std::fs::read_to_string(d.join("package.json"))
                .unwrap()
                .replace("^0.190.0", "^0.187.0")
                .replace("\"pg\"", "\"express\": \"4\", \"pg\""),
        )
        .unwrap();
        let (ok, out) = check(&d);
        assert!(
            !ok && out.contains("Express (named in package.json) is outside the catalogue"),
            "{out}"
        );
        let mut more = allowed.clone();
        more.push("express".into());
        stack_check_install(&node, &d, &more).unwrap();
        let (ok, out) = check(&d);
        assert!(!ok && out.contains("is not on the mission card"), "{out}");
        // An older build's allowed list (no Rust) and stack check are brought up to this app's by the refresh, once.
        std::fs::write(d.join(".dreamsuite/catalogue.json"), "{\"allowed\": [\"node\"]}\n").unwrap();
        std::fs::write(d.join(".dreamsuite/stack-check.mjs"), "// old\n").unwrap();
        assert_eq!(
            catalogue_refresh(&d, &allowed).unwrap(),
            vec![".dreamsuite/stack-check.mjs", ".dreamsuite/catalogue.json"]
        );
        assert!(
            catalogue_refresh(&d, &allowed).unwrap().is_empty(),
            "a second refresh changes nothing"
        );
        assert!(std::fs::read_to_string(d.join(".dreamsuite/catalogue.json"))
            .unwrap()
            .contains("\"rust\""));
        // A mission without the stack check gets nothing written.
        let bare = std::env::temp_dir().join(format!("ds-bare-{}", std::process::id()));
        std::fs::create_dir_all(&bare).unwrap();
        assert!(catalogue_refresh(&bare, &allowed).unwrap().is_empty() && !bare.join(".dreamsuite").exists());
        let _ = std::fs::remove_dir_all(&bare);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// A project with pages gets device review on its first Set it up: the walk's config, its check:devices suite and
    /// the ignore line; a second run changes nothing.
    #[test]
    fn set_it_up_adds_device_review_for_a_project_with_pages() {
        let node = match std::process::Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        if std::process::Command::new("git").arg("--version").output().is_err() {
            return;
        }
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-devices-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        std::fs::create_dir_all(target.join("public")).unwrap();
        std::fs::write(
            target.join("public").join("index.html"),
            "<!doctype html><title>My App</title>",
        )
        .unwrap();
        for round in 0..2 {
            let r = setup(&node, &kit, &ws, &job(), None).unwrap();
            assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
            assert_eq!(
                r.steps.iter().find(|s| s.id == "devices").map(|s| s.state.as_str()),
                Some("done")
            );
            assert_eq!(r.did.iter().any(|d| d.id == "devices"), round == 0, "{:?}", r.did);
        }
        let pkg = std::fs::read_to_string(target.join("package.json")).unwrap();
        assert!(pkg.contains("check:devices"));
        assert!(std::fs::read_to_string(target.join("adaptive.config.mjs"))
            .unwrap()
            .contains("serve: \"./public\""));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Device review reads the walk through the kit and serves a picture only by its number and kind.
    #[test]
    fn device_review_reads_the_walk_and_numbered_pictures_only() {
        let node = match std::process::Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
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
        assert!(
            !play_ids_ok("../x", "20260101-000000-abc123")
                && !play_ids_ok("acme", "20260101-000000-abc12g")
                && !play_ids_ok("Acme", "20260101-000000-abc123")
                && !play_ids_ok("acme", "../../20260101-0000")
        );
        let node = match std::process::Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-play-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        std::fs::create_dir_all(&target).unwrap();
        let v = playtest_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["found"], serde_json::json!(false));
        let run = target
            .join("playtest-report")
            .join("acme")
            .join("runs")
            .join("20260101-000000-abc123");
        std::fs::create_dir_all(run.join("shots")).unwrap();
        std::fs::write(run.join("shots").join("01-start.jpg"), [0xff, 0xd8, 0xff, 0xe0, 1, 2]).unwrap();
        std::fs::write(run.join("report.json"), r#"{"runId":"20260101-000000-abc123","game":"acme","kind":"explore","size":{"id":"p","label":"A phone"},"side":"guest","started":"2026-01-01T00:00:00Z","seconds":30,"verdict":"explored","exit":0,"coverage":{"screens":2,"moves":9,"worked":5},"counts":{},"findings":[],"moves":[],"stats":{"series":[{"t":1,"own":{"screens":1,"moves":1,"worked":1},"m":{"coins":3}}]}}"#).unwrap();
        let v = playtest_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["runs"].as_array().map(|a| a.len()), Some(1));
        let r = playtest_run(&node, &kit, &ws, "acme", "20260101-000000-abc123")
            .unwrap()
            .unwrap();
        assert_eq!(r["metrics"], serde_json::json!(["coins"]));
        assert!(playtest_run(&node, &kit, &ws, "acme", "20260101-000000-abc999")
            .unwrap()
            .is_none());
        assert!(playtest_shot(&node, &kit, &ws, "acme", "20260101-000000-abc123", 0)
            .unwrap()
            .is_some());
        assert!(playtest_shot(&node, &kit, &ws, "acme", "20260101-000000-abc123", 1)
            .unwrap()
            .is_none());
        assert!(playtest_shot(&node, &kit, &ws, "..", "20260101-000000-abc123", 0).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The logic map: nothing yet says so; a running run's suites, states and links; never a file name.
    #[test]
    fn logic_map_reads_states_and_links_without_file_names() {
        let node = match std::process::Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-map-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let target = ws.project().unwrap();
        std::fs::create_dir_all(target.join(".harness")).unwrap();
        assert_eq!(
            logicmap_view(&node, &kit, &ws).unwrap()["found"],
            serde_json::json!(false)
        );
        std::fs::write(target.join(".harness").join("local-map.json"), r#"{"v":1,"suites":{"check:a":{"result":"pass","inputs":{"r src/one.js":"x","r src/two.js":"y"},"deps":[]},"check:b":{"result":"fail","inputs":{"r src/one.js":"x","r src/two.js":"y"},"deps":["check:a"]}}}"#).unwrap();
        std::fs::write(target.join(".harness").join("live.json"), r#"{"v":1,"state":"running","running":"check:b","suites":[{"s":"check:a","state":"pass","sec":2},{"s":"check:b","state":"running"}]}"#).unwrap();
        let v = logicmap_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["run"]["running"], serde_json::json!("check:b"));
        assert_eq!(v["counts"]["running"], serde_json::json!(1));
        let links = v["links"].as_array().unwrap();
        assert!(links
            .iter()
            .any(|l| l["kind"] == "feeds" && l["from"] == "check:a" && l["to"] == "check:b"));
        assert!(links.iter().any(|l| l["kind"] == "shares"));
        assert!(!v.to_string().contains("src/one.js"));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The gate count on a project with no run book yet: found false, fourteen days of zeros, nothing invented.
    #[test]
    fn gate_stats_with_no_runs_is_all_zeros() {
        let node = match std::process::Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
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
        let ok = DataQuery {
            kind: "gate".into(),
            result: "fail".into(),
            place: "all".into(),
            text: "export".into(),
            page: 2,
        };
        assert!(ok.check().is_ok());
        for bad in [
            DataQuery {
                kind: "--eval".into(),
                ..ok.clone()
            },
            DataQuery {
                result: "x".into(),
                ..ok.clone()
            },
            DataQuery {
                text: "a\nb".into(),
                ..ok.clone()
            },
            DataQuery {
                page: 99_999,
                ..ok.clone()
            },
        ] {
            assert!(bad.check().is_err());
        }
    }

    #[test]
    fn home_view_with_no_runs_has_no_focus() {
        let node = match std::process::Command::new("node").arg("--version").output() {
            Ok(o) if o.status.success() => PathBuf::from("node"),
            _ => return,
        };
        let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
        let root = std::env::temp_dir().join(format!("ds-home-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ws = Workspace::open(&root).unwrap();
        let v = home_view(&node, &kit, &ws).unwrap();
        assert_eq!(v["found"], serde_json::json!(false));
        for k in ["runs", "active", "inFlight", "fixing"] {
            assert_eq!(v[k], serde_json::json!(0), "{k}");
        }
        assert!(v["focus"].is_null());
        let d = data_view(
            &node,
            &kit,
            &ws,
            &DataQuery {
                kind: "all".into(),
                result: "fail".into(),
                place: String::new(),
                text: "x".into(),
                page: 0,
            },
        )
        .unwrap();
        assert_eq!(d["found"], serde_json::json!(false));
        assert_eq!(d["runs"], serde_json::json!(0));
        assert_eq!(d["pages"], serde_json::json!(1));
        let _ = std::fs::remove_dir_all(&root);
    }
}

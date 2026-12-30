//! Initiate Setup Project. The guided path makes the Dream Street mission from the answers, sets it up, and runs its
//! first test, one confirmed step at a time. Every answer is picked from a fixed list here, never written into a file
//! as the page sent it.
//!
//! Also the optional VR: a mission without VR gets no VR page, and the Add
//! VR wizard puts it back from the starter the app carries.
//!
//! Flow: lib.rs mission_create(choices) -> write_choices; mission_vr_add -> add_vr; first_test(step) -> commit,
//! install, browser, check. Each runs in the boarded mission's folder only.
//! Works with: missions.rs (the starter files), engine.rs (wire, KEEP_ENV), browser.rs (the signed browser),
//! ui/initiate.js (the wizard), src-tauri/starters/dream-street (src/mission.js, vr.html, src/vr.js, harness.vr.json).

use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// The only answers the Dream Street starter's questions take: theme, mood, difficulty, clutter and levels.
pub const THEMES: [&str; 3] = ["space", "street", "sea"];
pub const MOODS: [&str; 3] = ["chill", "upbeat", "spooky"];
pub const DIFFICULTIES: [&str; 3] = ["cadet", "pilot", "commander"];
pub const CLUTTERS: [&str; 3] = ["calm", "busy", "packed"];
pub const LEVELS: [u8; 3] = [3, 5, 8];
/// The VR part of the Dream Street starter: only a mission with VR on keeps these files.
pub const VR_FILES: [&str; 3] = ["vr.html", "src/vr.js", "harness.vr.json"];
const KIND: &str = "dream-street";

/// The answers to the guided questions: scope (levels, difficulty), theme, and the fun extras.
#[derive(Deserialize, Serialize, Debug, Clone)]
pub struct Choices {
    pub theme: String,
    pub mood: String,
    pub difficulty: String,
    pub levels: u8,
    pub jokes: bool,
    pub clutter: String,
    pub vr: bool,
}

impl Choices {
    /// Checks every answer against its fixed list, so only known words ever reach the mission's files.
    pub fn check(&self) -> Result<(), String> {
        if !THEMES.contains(&self.theme.as_str()) {
            return Err("pick one of the three themes".into());
        }
        if !MOODS.contains(&self.mood.as_str()) {
            return Err("pick chill, upbeat or spooky music".into());
        }
        if !DIFFICULTIES.contains(&self.difficulty.as_str()) {
            return Err("pick cadet, pilot or commander".into());
        }
        if !CLUTTERS.contains(&self.clutter.as_str()) {
            return Err("pick calm, busy or packed".into());
        }
        if !LEVELS.contains(&self.levels) {
            return Err("pick 3, 5 or 8 levels".into());
        }
        Ok(())
    }

    /// The game's src/mission.js for these answers (every value is one of the fixed words above).
    fn mission_js(&self) -> String {
        format!("// mission.js - The choices made when this game was set up as a mission in DreamSuite (Initiate Setup Project): the\n// theme, the music, the difficulty, how many levels, the crew's jokes, how busy the place is, and whether the game\n// has its VR view. DreamSuite writes this file from a fixed list of answers; the game cleans every value again\n// (settingsFor in src/logic.js), so a hand edit can only pick among the same choices.\n// Flow: src/game.js reads it for the title screen's first choices and the last level; src/vr.js only offers Enter VR\n// when vr is 'on'.\n// Works with: src/game.js, src/logic.js, src/vr.js, DreamSuite's missions.rs (writes it).\nexport const MISSION = {{ theme: '{}', mood: '{}', difficulty: '{}', levels: {}, jokes: {}, clutter: '{}', vr: '{}' }};\n",
            self.theme, self.mood, self.difficulty, self.levels, self.jokes, self.clutter, if self.vr { "on" } else { "off" })
    }
}

/// Whether a mission folder holds the Dream Street game (its mission choices file).
pub fn is_dream_street(dir: &Path) -> bool {
    std::fs::read_to_string(dir.join("src").join("mission.js"))
        .map(|t| t.contains("export const MISSION"))
        .unwrap_or(false)
}

/// Writes the answers into a new Dream Street mission, and takes the VR part out when VR is off.
pub fn write_choices(dir: &Path, c: &Choices) -> Result<(), String> {
    c.check()?;
    std::fs::write(dir.join("src").join("mission.js"), c.mission_js())
        .map_err(|e| format!("cannot write the mission's choices: {e}"))?;
    if !c.vr {
        for f in VR_FILES {
            let p = dir.join(f);
            if p.is_file() {
                std::fs::remove_file(&p).map_err(|e| format!("cannot leave out {f}: {e}"))?;
            }
        }
    }
    Ok(())
}

/// The Add VR wizard's last step for a Dream Street mission: puts the VR page back from the starter the app carries
/// (filled with the mission's name) and turns vr on in its choices. Changes nothing else.
pub fn add_vr(dir: &Path, fill: impl Fn(&str) -> String) -> Result<Vec<String>, String> {
    if !is_dream_street(dir) {
        return Err("Open VR test yard to add Orbit Lab or check an existing WebXR page".into());
    }
    let list = crate::starters_gen::STARTERS
        .iter()
        .find(|(k, _)| *k == KIND)
        .map(|(_, l)| *l)
        .ok_or("the Dream Street starter is missing from this app")?;
    let mut added = vec![];
    for f in VR_FILES {
        let p = dir.join(f);
        if p.exists() {
            continue;
        }
        let (_, t) = list
            .iter()
            .find(|(rel, _)| *rel == f)
            .ok_or_else(|| format!("{f} is missing from the starter"))?;
        if let Some(parent) = p.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::write(&p, fill(t)).map_err(|e| format!("cannot write {f}: {e}"))?;
        added.push(f.to_string());
    }
    let mj = dir.join("src").join("mission.js");
    let t = std::fs::read_to_string(&mj).map_err(|e| e.to_string())?;
    if t.contains("vr: 'off'") {
        std::fs::write(&mj, t.replace("vr: 'off'", "vr: 'on'")).map_err(|e| e.to_string())?;
        added.push("src/mission.js (vr on)".into());
    }
    Ok(added)
}

/// Report missing or preserved configuration separately from successful file creation.
pub fn wire_vr(node: &Path, kit: &Path, dir: &Path, added: &mut Vec<String>) {
    if let Ok(w) = crate::engine::wire(node, kit, dir, true) {
        match w["vr"]["state"].as_str() {
            Some("no-kit") => added.push("Install the Harness Kit in Setup before testing".into()),
            Some("there") => added
                .push("Existing VR configuration preserved. Check its page list before relying on the suite".into()),
            Some("wired") => (),
            _ => added.push("Automatic setup incomplete. Check harness.vr.json and the VR test yard".into()),
        }
        added.extend(
            w["did"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|d| d.as_str().map(str::to_string)),
        );
    } else {
        added.push("Automatic setup failed. Review the kit in Setup before testing".into());
    }
}

/// Install the standalone lab only on explicit request. Never reuse an existing directory or link.
pub fn add_lab(dir: &Path) -> Result<Vec<String>, String> {
    use std::io::Write;
    // Fixed, compiled resources. No path, source or template comes from the webview.
    const FILES: [(&str, &str); 9] = [
        ("games.js", include_str!("../vr-lab/games.js")),
        ("relay.html", include_str!("../vr-lab/relay.html")),
        ("dock.html", include_str!("../vr-lab/dock.html")),
        ("layout.js", include_str!("../vr-lab/layout.js")),
        ("lab.js", include_str!("../vr-lab/lab.js")),
        ("lab.css", include_str!("../vr-lab/lab.css")),
        ("checks.json", include_str!("../vr-lab/checks.json")),
        ("RULES.md", include_str!("../vr-lab/RULES.md")),
        ("index.html", include_str!("../vr-lab/index.html")),
    ];
    let lab = dir.join("vr-lab");
    std::fs::create_dir(&lab).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => {
            "vr-lab already exists. Review that folder before trying again. Nothing was replaced.".to_string()
        }
        _ => "Cannot create vr-lab. Check the Mission folder permissions.".to_string(),
    })?;
    for (name, text) in FILES {
        std::fs::File::create_new(lab.join(name))
            .and_then(|mut file| file.write_all(text.as_bytes()))
            .map_err(|_| format!("Stopped at {name}. Review the incomplete vr-lab folder before retrying."))?;
    }
    Ok(vec![
        "Created vr-lab/index.html. Review vr-lab/RULES.md with your crew".into()
    ])
}

#[cfg(test)]
#[test]
fn lab_preserves_existing_mission_and_rejects_collisions() {
    let root = std::env::temp_dir().join(format!(
        "ds-lab-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir(&root).unwrap();
    std::fs::write(root.join("harness.vr.json"), "custom").unwrap();
    add_lab(&root).unwrap();
    let index = root.join("vr-lab/index.html");
    assert!(std::fs::read_to_string(&index).unwrap().contains("enter-vr"));
    std::fs::write(&index, "hand edit").unwrap();
    assert!(add_lab(&root).is_err());
    assert_eq!(std::fs::read_to_string(index).unwrap(), "hand edit");
    assert_eq!(std::fs::read_to_string(root.join("harness.vr.json")).unwrap(), "custom");
    std::fs::remove_dir_all(root).unwrap();
}

/// One step of the first test run, from a fixed list (the page names the step, never a command).
pub const STEPS: [&str; 4] = ["commit", "install", "browser", "check"];

/// What a step did: passed or not, a short summary, and the last lines it printed (keys never show here: the mission
/// holds none).
#[derive(Serialize, Debug)]
pub struct StepResult {
    pub step: String,
    pub ok: bool,
    pub said: String,
    pub tail: Vec<String>,
    pub needs: Option<String>,
}

/// The environment a step's programs get: the few variables a build needs, nothing else of the app's.
const STEP_ENV: [&str; 13] = [
    "PATH",
    "SystemRoot",
    "SYSTEMROOT",
    "HOME",
    "USERPROFILE",
    "TEMP",
    "TMP",
    "LANG",
    "ComSpec",
    "APPDATA",
    "LOCALAPPDATA",
    "ProgramFiles",
    "PATHEXT",
];

/// Runs one program in the mission with a time limit and the short environment, and gives back (passed, output).
fn run(program: &Path, args: &[&str], dir: &Path, limit: Duration) -> Result<(bool, String), String> {
    run_live(program, args, dir, limit, &|_| {})
}

/// Like run, and hands each line to `live` as it is printed (the window's progress), in the order it arrived.
fn run_live(
    program: &Path,
    args: &[&str],
    dir: &Path,
    limit: Duration,
    live: &dyn Fn(&str),
) -> Result<(bool, String), String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .current_dir(dir)
        .env_clear()
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for k in STEP_ENV {
        if let Some(v) = std::env::var_os(k) {
            cmd.env(k, v);
        }
    }
    crate::browser::add_env(&mut cmd);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child =
        crate::step::Step::spawn(&mut cmd).map_err(|e| format!("cannot start {}: {e}", program.display()))?;
    let (tx, rx) = std::sync::mpsc::sync_channel::<String>(32);
    // Bounded backpressure keeps a noisy package manager from flooding the setup window.
    let pump = |p: Option<Box<dyn Read + Send>>, tx: std::sync::mpsc::SyncSender<String>| {
        std::thread::spawn(move || {
            if let Some(r) = p {
                crate::step::lines(r, |line| {
                    tx.send(String::from_utf8_lossy(line).trim_end_matches(['\r', '\n']).to_owned())
                        .is_ok()
                })
                .map_err(|e| e.to_string())?;
            }
            Ok::<_, String>(())
        })
    };
    let a = pump(
        child.stdout.take().map(|s| Box::new(s) as Box<dyn Read + Send>),
        tx.clone(),
    );
    let b = pump(child.stderr.take().map(|s| Box::new(s) as Box<dyn Read + Send>), tx);
    let start = Instant::now();
    let mut text = String::new();
    let mut overflow = false;
    let mut receive = |l: String| {
        live(&l);
        if text.len() + l.len() < 4 * 1024 * 1024 && !overflow {
            text.push_str(&l);
            text.push('\n');
        } else {
            overflow = true;
        }
    };
    let status = loop {
        let state = match child.try_wait() {
            Ok(state) => state,
            Err(error) => {
                drop(rx);
                let _ = a.join();
                let _ = b.join();
                return Err(error.to_string());
            }
        };
        if let Some(s) = state {
            break s;
        }
        if start.elapsed() > limit {
            child.finish();
            drop(rx);
            let _ = a.join();
            let _ = b.join();
            return Err(format!(
                "it took longer than {} minutes and was stopped",
                limit.as_secs() / 60
            ));
        }
        match rx.recv_timeout(Duration::from_millis(100)) {
            Ok(l) => receive(l),
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => std::thread::sleep(Duration::from_millis(20)),
            Err(_) => {}
        }
    };
    for l in rx {
        receive(l);
    }
    let first = a.join();
    let second = b.join();
    first.map_err(|_| "Setup output reader stopped")??;
    second.map_err(|_| "Setup error reader stopped")??;
    if overflow {
        return Err("Setup output exceeded 4 MiB. Review the step log before retrying.".into());
    }
    Ok((status.success(), text))
}

/// The suites a precheck run failed, read from the kit's own "[harness] <suite> FAILED in" lines.
fn failed_suites(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|l| {
            let r = l.trim().strip_prefix("[harness] ")?;
            let (name, rest) = r.split_once(' ')?;
            (rest.starts_with("FAILED in") || rest.starts_with("stopped in") || rest.starts_with("NOT RUN IN FULL"))
                .then(|| name.to_string())
        })
        .collect()
}

/// The lines that explain a failed run first: each failed suite's own last lines (up to 10) before its verdict, then
/// the run's own last lines.
fn failed_first(text: &str) -> Vec<String> {
    let lines: Vec<&str> = text
        .lines()
        .map(str::trim_end)
        .filter(|l| !l.trim().is_empty())
        .collect();
    let mut out: Vec<String> = Vec::new();
    for (i, l) in lines.iter().enumerate() {
        let Some(r) = l.trim().strip_prefix("[harness] ") else {
            continue;
        };
        let Some((name, rest)) = r.split_once(' ') else {
            continue;
        };
        if !(rest.starts_with("FAILED in") || rest.starts_with("stopped in") || rest.starts_with("NOT RUN IN FULL")) {
            continue;
        }
        // The suite's own section starts at its "[harness] <suite> (why)" line.
        let head = format!("[harness] {name} (");
        let from = lines[..i]
            .iter()
            .rposition(|x| x.trim().starts_with(&head))
            .map(|p| p + 1)
            .unwrap_or(0);
        let from = from.max(i.saturating_sub(10));
        out.push(format!("--- {name} ---"));
        out.extend(lines[from..=i].iter().map(|x| x.chars().take(240).collect::<String>()));
    }
    if !out.is_empty() {
        out.push("--- the run's last lines ---".into());
    }
    out.extend(tail(text, 6));
    out
}

/// The last lines a step printed, trimmed, for the confirmation window.
fn tail(text: &str, n: usize) -> Vec<String> {
    let lines: Vec<&str> = text
        .lines()
        .map(str::trim_end)
        .filter(|l| !l.trim().is_empty())
        .collect();
    lines[lines.len().saturating_sub(n)..]
        .iter()
        .map(|l| l.chars().take(240).collect())
        .collect()
}

/// Finds npm's own script next to the Node installed on this computer (npm comes with Node), so it runs with the
/// app's Node and no shell: the Windows layout (node.exe beside node_modules) and the usual Mac and Linux one.
fn npm_cli() -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    for d in std::env::split_paths(&path) {
        for c in [
            d.join("node_modules").join("npm").join("bin").join("npm-cli.js"),
            d.join("..")
                .join("lib")
                .join("node_modules")
                .join("npm")
                .join("bin")
                .join("npm-cli.js"),
        ] {
            if c.is_file() {
                return Some(c);
            }
        }
    }
    None
}

/// Runs git with a fixed name for the first commit only when the user has none set (so it never changes their
/// settings), and gives back (passed, output).
fn git(dir: &Path, args: &[&str]) -> Result<(bool, String), String> {
    let git = which("git").ok_or("Git is not installed. Install it from https://git-scm.com, then press Try again.")?;
    let has_name = run(&git, &["config", "user.name"], dir, Duration::from_secs(20))
        .map(|(ok, t)| ok && !t.trim().is_empty())
        .unwrap_or(false);
    let mut all: Vec<&str> = if has_name {
        vec![]
    } else {
        vec![
            "-c",
            "user.name=DreamSuite setup",
            "-c",
            "user.email=setup@dreamsuite.invalid",
        ]
    };
    all.extend_from_slice(args);
    run(&git, &all, dir, Duration::from_secs(120))
}

/// Finds a program on PATH (with Windows' .exe), the way a shell would, without starting a shell.
fn which(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .flat_map(|d| [d.join(name), d.join(format!("{name}.exe"))])
        .find(|p| p.is_file())
}

/// Runs one step of the first test in the mission folder and says what happened, with what to do when it did not pass.
pub fn first_test(node: &Path, dir: &Path, step: &str, live: &dyn Fn(&str)) -> Result<StepResult, String> {
    if !STEPS.contains(&step) {
        return Err("that is not a step of the first test".into());
    }
    let r = |ok: bool, said: String, text: &str, needs: Option<String>| {
        Ok(StepResult {
            step: step.into(),
            ok,
            said,
            tail: tail(text, 12),
            needs,
        })
    };
    match step {
        // 1 Save the mission as its first commit on main, then a branch for the first change (the harness compares a
        // change with main, so the test runs on a branch).
        "commit" => {
            let (_, st) = git(dir, &["status", "--porcelain"])?;
            if !st.trim().is_empty() {
                git(dir, &["add", "-A"])?;
                let (ok, t) = git(dir, &["commit", "-q", "-m", "The mission as DreamSuite set it up"])?;
                if !ok {
                    return r(
                        false,
                        "Git could not save the mission.".into(),
                        &t,
                        Some("Open the mission folder in a terminal and run git status to see why.".into()),
                    );
                }
            }
            let (_, b) = git(dir, &["rev-parse", "--abbrev-ref", "HEAD"])?;
            if b.trim() != "first-test" {
                let (has, _) = git(dir, &["rev-parse", "--verify", "--quiet", "first-test"])?;
                let (ok, t) = if has {
                    git(dir, &["checkout", "-q", "first-test"])?
                } else {
                    git(dir, &["checkout", "-q", "-b", "first-test"])?
                };
                if !ok {
                    return r(false, "Git could not open the first-test branch.".into(), &t, None);
                }
            }
            r(
                true,
                "Saved the mission on main, and opened the branch first-test for the test run.".into(),
                "",
                None,
            )
        }
        // 2 Install the game's tools from its own package.json (the device review's browser driver, the desktop build).
        "install" => {
            let Some(npm) = npm_cli() else {
                return r(false, "npm was not found on this computer.".into(), "", Some("Install Node.js LTS from https://nodejs.org (it brings npm), close and open DreamSuite, then press Try again.".into()));
            };
            let p = npm.to_string_lossy().to_string();
            let (ok, t) = run_live(
                node,
                &[&p, "install", "--no-audit", "--no-fund"],
                dir,
                Duration::from_secs(15 * 60),
                live,
            )?;
            r(
                ok,
                if ok {
                    "Installed the game's tools from its package.json.".into()
                } else {
                    "npm install did not finish.".into()
                },
                &t,
                if ok {
                    None
                } else {
                    Some("Check the internet connection, then press Try again. The last lines above say what npm stopped on.".into())
                },
            )
        }
        // 3 The browser the device review and the play tester drive (Playwright's own Chromium, once per computer).
        "browser" => {
            // Windows: the signed Chrome or Edge already installed, so Smart App Control has nothing to block.
            if let Some(b) = crate::browser::found() {
                crate::browser::allow_in_mission(dir);
                return r(true, format!("Using {} already on this computer for the device review and the play tester. It is signed by its maker, so nothing is downloaded.", crate::browser::name(&b)), "", None);
            }
            let cli = dir.join("node_modules").join("playwright").join("cli.js");
            if !cli.is_file() {
                return r(
                    false,
                    "Playwright is not installed in the mission yet.".into(),
                    "",
                    Some("Run the step before this one (Install the tools) first.".into()),
                );
            }
            let p = cli.to_string_lossy().to_string();
            let (ok, t) = run_live(
                node,
                &[&p, "install", "chromium"],
                dir,
                Duration::from_secs(15 * 60),
                live,
            )?;
            r(
                ok,
                if ok {
                    "Chromium is ready for the device review and the play tester.".into()
                } else {
                    "The browser download did not finish.".into()
                },
                &t,
                if ok {
                    None
                } else {
                    Some("Check the internet connection, then press Try again.".into())
                },
            )
        }
        // 4 The harness's own precheck with every suite, as a person runs it: the run goes in the run book, so Runs,
        // Data, the Logic map and Gate health fill in.
        _ => {
            // A mission written by an older DreamSuite, or touched by Git with core.autocrlf, can hold CRLF copies of
            // files Git saved with LF. The kit's own repair puts back only files whose sole change is the line
            // endings (it refuses real edits), so the check sees the bytes Git saved.
            if crate::browser::found().is_some() {
                crate::browser::allow_in_mission(dir);
            }
            if dir.join("harness/bin/checkout-bytes.mjs").is_file() {
                let _ = run(
                    node,
                    &["harness/bin/checkout-bytes.mjs", "--repair"],
                    dir,
                    Duration::from_secs(120),
                );
            }
            let (ok, t) = run_live(
                node,
                &["harness/bin/precheck.mjs", "--all", "--base", "main", "--no-keep"],
                dir,
                Duration::from_secs(20 * 60),
                live,
            )?;
            if ok {
                return r(true, "Every check passed. The run is in the run book: Runs, Data, the Logic map and Gate health show it.".into(), &t, None);
            }
            let bad = failed_suites(&t);
            let said = if bad.is_empty() {
                "A check failed. Its lines are below; the run is in the run book.".to_string()
            } else {
                format!(
                    "{} failed. Its own lines come first below; the run is in the run book.",
                    bad.join(", ")
                )
            };
            Ok(StepResult { step: step.into(), ok: false, said, tail: failed_first(&t), needs: Some("Open Runs to see the whole log of the check that failed, or ask your AI agent to fix it, then press Try again.".into()) })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_run_names_the_failed_check_and_shows_its_lines_first() {
        let t = "[harness] 2 of 2 suites: all.\n\n[harness] check:devices (changed)\nP1 sideways phone: the menu covers the score\n[harness] check:devices FAILED in 40 s\n\n[harness] check:vr (changed)\n48 passed\n[harness] check:vr passed in 59 s\n[harness] FAIL: 1 passed, 1 failed, in 99 s.\n";
        assert_eq!(failed_suites(t), vec!["check:devices".to_string()]);
        let f = failed_first(t);
        assert_eq!(f[0], "--- check:devices ---");
        assert!(f[1].contains("menu covers the score"), "{f:?}");
        assert!(f.iter().any(|l| l.contains("FAIL: 1 passed")), "{f:?}");
    }

    #[test]
    fn every_file_the_app_writes_into_a_mission_has_lf_line_endings() {
        // A Windows build checked out with CRLF would bake it into every mission.
        for (kind, list) in crate::starters_gen::STARTERS {
            for (rel, t) in *list {
                assert!(!t.contains('\r'), "{kind}/{rel} has a CR");
            }
        }
        assert!(!crate::engine::STACK_CHECK.contains('\r'), "stack-check.mjs has a CR");
    }

    #[test]
    fn only_listed_answers_are_taken_and_written_as_words() {
        let mut c = Choices {
            theme: "sea".into(),
            mood: "chill".into(),
            difficulty: "cadet".into(),
            levels: 3,
            jokes: false,
            clutter: "packed".into(),
            vr: false,
        };
        assert!(c.check().is_ok());
        let js = c.mission_js();
        assert!(
            js.contains("theme: 'sea'")
                && js.contains("levels: 3")
                && js.contains("jokes: false")
                && js.contains("vr: 'off'"),
            "{js}"
        );
        for bad in [("theme", "mars'; alert(1)//"), ("mood", "loud"), ("clutter", "x")] {
            let mut d = c.clone();
            match bad.0 {
                "theme" => d.theme = bad.1.into(),
                "mood" => d.mood = bad.1.into(),
                _ => d.clutter = bad.1.into(),
            }
            assert!(d.check().is_err(), "{bad:?}");
        }
        c.levels = 9;
        assert!(c.check().is_err());
        assert!(!STEPS.contains(&"rm -rf"));
    }

    #[test]
    fn vr_off_leaves_the_vr_page_out_and_add_vr_puts_it_back() {
        let d = std::env::temp_dir().join(format!("ds-initiate-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        let list = crate::starters_gen::STARTERS
            .iter()
            .find(|(k, _)| *k == KIND)
            .unwrap()
            .1;
        for (rel, t) in list {
            let p = d.join(rel);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, t).unwrap();
        }
        let c = Choices {
            theme: "street".into(),
            mood: "upbeat".into(),
            difficulty: "pilot".into(),
            levels: 5,
            jokes: true,
            clutter: "busy".into(),
            vr: false,
        };
        write_choices(&d, &c).unwrap();
        for f in VR_FILES {
            assert!(!d.join(f).exists(), "{f} left out");
        }
        assert!(is_dream_street(&d));
        let added = add_vr(&d, |t| t.replace("{{NAME}}", "Test Street")).unwrap();
        for f in VR_FILES {
            assert!(d.join(f).is_file(), "{f} back");
        }
        assert!(added.iter().any(|a| a.contains("vr on")));
        assert!(std::fs::read_to_string(d.join("src/mission.js"))
            .unwrap()
            .contains("vr: 'on'"));
        assert!(std::fs::read_to_string(d.join("vr.html"))
            .unwrap()
            .contains("Test Street"));
        assert!(
            add_vr(&std::env::temp_dir(), |t| t.to_string()).is_err(),
            "only Dream Street has a VR view to add"
        );
        let _ = std::fs::remove_dir_all(&d);
    }
}

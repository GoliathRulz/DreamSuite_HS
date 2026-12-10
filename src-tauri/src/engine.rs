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
const KEEP_ENV: [&str; 9] = ["PATH", "SystemRoot", "SYSTEMROOT", "HOME", "USERPROFILE", "TEMP", "TMP", "LANG", "ComSpec"];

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

fn run(program: &Path, args: &[&std::ffi::OsStr], cwd: &Path) -> Result<String, String> {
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
            None if started.elapsed() > LIMIT => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("the engine took longer than 30 seconds and was stopped".into());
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
    let source = manifest::verify(kit)?;
    let version = run(node, &["--version".as_ref()], ws.root())?.trim().to_string();
    let target = ws.resolve("projects")?;
    let start = kit.join("start.mjs");
    let out = run(
        node,
        &[start.as_os_str(), "--target".as_ref(), target.as_os_str(), "--status".as_ref()],
        ws.root(),
    )?;
    Ok(Status {
        kit_version: source.version,
        node_version: version,
        workspace: ws.root().display().to_string(),
        steps: parse_status(&out),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_kit_status_lines() {
        let text = "  done   This machine: Node 26.15.0, git found\n  todo   Install the kit: not installed yet\n  later  Amazing3D: arrives later\nnoise line\n";
        let steps = parse_status(text);
        assert_eq!(steps.len(), 3);
        assert_eq!(steps[0], Step { state: "done".into(), title: "This machine".into(), detail: "Node 26.15.0, git found".into() });
        assert_eq!(steps[2].state, "later");
    }
}

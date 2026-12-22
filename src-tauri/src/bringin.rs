//! Bring in a project: a project the owner already has (a folder on this computer or a github.com repository) becomes
//! a Mission without the original changing. A folder is copied, never moved, with its git history; a repository is
//! cloned. Folders each tool rebuilds (node_modules, Python environments, a Rust target beside Cargo.toml) and links
//! are left out. The copy is then read, never run: what it is built with, its top folders, files that usually hold a
//! secret, key shapes in its text and agent settings a crew run would refuse. The owner sees that report and two
//! messages to copy: one for the old chat (write a handoff note) and one for the AI in the new Mission (learn the
//! project and map its real architecture before any change, the project's own way winning over DreamSuite's default).
//! Flow: commands/mission_bay.rs mission_bring_in picks the source (the folder dialog runs in Rust, so the page never
//! sends a path), checks it here, then missions::bring_in fills a staging folder with copy_tree or clone, moves it into
//! place, writes the card and the missing starter files, and scan writes the report.
//! Works with: missions.rs (cards and the starter pack), stack.rs (what it is built with), security.rs and publish.rs
//! (key shapes), keyhand.rs (secret file names, running git), crew.rs (agent settings), ui/missions.js (the form).

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// Most files one copy takes; a bigger folder is refused before anything is copied.
pub const FILES_MAX: u64 = 200_000;
/// Most bytes one copy takes (4 GiB), checked before anything is copied.
pub const BYTES_MAX: u64 = 4 * 1024 * 1024 * 1024;
/// Most files whose text is read for key shapes.
const SCAN_FILES_MAX: usize = 20_000;
/// Longest a clone may take.
const CLONE_LIMIT: std::time::Duration = std::time::Duration::from_secs(15 * 60);
/// Where DreamSuite's own version of a starter file waits when the project already had that file.
pub const STARTER_ASIDE: &str = "docs/dreamsuite-starter";
/// The report kept in the Mission, read by the Start your AI guide.
pub const REPORT: &str = "brought-in.json";

/// What happened when a project was brought in, shown to the owner and kept in `.dreamsuite/brought-in.json`.
#[derive(Serialize, Deserialize, Debug, Default, Clone, PartialEq)]
pub struct Report {
    /// "folder" or "github".
    pub from: String,
    /// The folder or repository it came from, for display.
    pub source: String,
    pub files: u64,
    pub bytes: u64,
    /// Folders not copied because their tools rebuild them (relative paths).
    pub left_out: Vec<String>,
    /// Links (symbolic links, junctions) not followed.
    pub links_skipped: u64,
    /// The copy holds changes git has not committed (copied as they are).
    pub uncommitted: bool,
    /// Starter files added because the project had none.
    pub added: Vec<String>,
    /// Starter files the project already had: DreamSuite's version waits in docs/dreamsuite-starter/.
    pub aside: Vec<String>,
    /// Files whose names usually hold a secret.
    pub secret_files: Vec<String>,
    /// Key shapes found in text: where and what kind, never the text.
    pub secret_hits: Vec<crate::publish::Hit>,
    /// Agent settings a crew run refuses, or why.
    pub agent_files: Vec<String>,
    /// What its files say it is built with; outside DreamSuite's list it says "not tested by DreamSuite yet".
    pub stack: Vec<String>,
    /// Its top folders.
    pub parts: Vec<String>,
    /// It already had an architecture page (ARCHITECTURE.md or docs/ARCHITECTURE.md).
    pub had_architecture: bool,
}

/// A folder each tool rebuilds, left out of the copy: dependencies and environments, and a Rust build beside its
/// Cargo.toml.
fn rebuilt(dir: &Path, name: &str) -> bool {
    matches!(name, "node_modules" | ".venv" | "venv" | "__pycache__")
        || (name == "target" && dir.join("Cargo.toml").is_file())
}

/// Folders a project is never brought in from: the system's own folders and those holding app settings and keys.
fn system_dirs() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = [
        "SystemRoot",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
        "APPDATA",
        "LOCALAPPDATA",
    ]
    .iter()
    .filter_map(std::env::var_os)
    .map(PathBuf::from)
    .collect();
    if cfg!(unix) {
        for d in [
            "/etc", "/usr", "/bin", "/sbin", "/lib", "/var", "/proc", "/sys", "/dev", "/boot",
        ] {
            v.push(PathBuf::from(d));
        }
    }
    v.into_iter().map(|p| dunce::canonicalize(&p).unwrap_or(p)).collect()
}

/// Checks a folder the owner picked: a real folder (not a link), not a drive's top, not the home folder or above it,
/// not a system or app settings folder, and neither inside the workspace nor holding it. Returns its full path.
pub fn check_source(src: &Path, ws_root: &Path) -> Result<PathBuf, String> {
    let meta = fs::symlink_metadata(src).map_err(|e| format!("that folder cannot be read: {e}"))?;
    if meta.file_type().is_symlink() {
        return Err("that folder is a link: pick the real folder it points to".into());
    }
    if !meta.is_dir() {
        return Err("pick a folder, not a file".into());
    }
    let p = dunce::canonicalize(src).map_err(|e| format!("that folder cannot be read: {e}"))?;
    let root = dunce::canonicalize(ws_root).unwrap_or_else(|_| ws_root.to_path_buf());
    if p.starts_with(&root) || root.starts_with(&p) {
        return Err(
            "pick a project folder outside the DreamSuite workspace (a Mission already in it is on Missions)".into(),
        );
    }
    if p.parent().is_none() {
        return Err("pick the project's own folder, not the top of a drive".into());
    }
    if let Some(h) = dirs::home_dir() {
        let h = dunce::canonicalize(&h).unwrap_or(h);
        if h.starts_with(&p) {
            return Err("pick the project's own folder, not your whole user folder".into());
        }
    }
    if system_dirs().iter().any(|s| p.starts_with(s)) {
        return Err("that is a system or app settings folder, not a project".into());
    }
    Ok(p)
}

/// Walks a folder for the copy: every file and folder to make, what was left out and the links skipped. Refuses a
/// project over the limits before anything is copied.
#[allow(clippy::type_complexity)]
pub fn plan(src: &Path) -> Result<(Vec<PathBuf>, Vec<(PathBuf, u64)>, Vec<String>, u64), String> {
    let (mut dirs_out, mut files, mut left, mut links) = (Vec::new(), Vec::new(), Vec::new(), 0u64);
    let mut total = 0u64;
    let mut stack = vec![PathBuf::new()];
    while let Some(rel) = stack.pop() {
        let here = src.join(&rel);
        let rd = fs::read_dir(&here).map_err(|e| format!("cannot read {}: {e}", here.display()))?;
        for entry in rd {
            let e = entry.map_err(|_| "Cannot read a project entry. Check permissions and retry.")?;
            let name = e.file_name().into_string().map_err(|_| "Use Unicode file names.")?;
            let r = rel.join(&name);
            let m = fs::symlink_metadata(e.path()).map_err(|_| "Project changed or is unreadable. Retry.")?;
            if m.file_type().is_symlink() {
                links += 1;
            } else if m.is_dir() {
                if rel.as_os_str().is_empty() && name == crate::missions::CARD_DIR {
                    continue;
                }
                if rebuilt(&here, &name) {
                    left.push(r.to_string_lossy().replace('\\', "/"));
                    continue;
                }
                dirs_out.push(r.clone());
                stack.push(r);
            } else if m.is_file() {
                total += m.len();
                files.push((r, m.len()));
                if files.len() as u64 > FILES_MAX {
                    return Err(format!("the project has more than {FILES_MAX} files, too many to copy"));
                }
                if total > BYTES_MAX {
                    return Err("the project is over 4 GiB, too big to copy".into());
                }
            }
        }
    }
    left.sort();
    Ok((dirs_out, files, left, links))
}

/// Copies a project folder into `dst` (made here): files and folders only, links and rebuilt folders left out, the
/// original never changed. Fills the size, left-out and link parts of the report.
pub fn copy_tree(src: &Path, dst: &Path, r: &mut Report) -> Result<(), String> {
    let (dirs_out, files, left, links) = plan(src)?;
    fs::create_dir_all(dst).map_err(|e| format!("cannot make the Mission folder: {e}"))?;
    for d in &dirs_out {
        fs::create_dir_all(dst.join(d)).map_err(|e| format!("cannot make {}: {e}", d.display()))?;
    }
    for (f, size) in &files {
        fs::copy(src.join(f), dst.join(f)).map_err(|e| format!("cannot copy {}: {e}", f.display()))?;
        r.bytes += size;
    }
    r.files = files.len() as u64;
    r.left_out = left;
    r.links_skipped = links;
    Ok(())
}

/// Clones a github.com repository (checked "owner/name"; the address is built here) into `dst`. Git asks GitHub for
/// a private repository through the computer's own Git sign-in; nothing is typed in a terminal.
pub fn clone(repo: &str, dst: &Path) -> Result<(), String> {
    let url = crate::missions::repo_url(repo).ok_or("give a github.com repository, such as owner/name")? + ".git";
    let parent = dst.parent().ok_or("no folder for the copy")?;
    let mut c = std::process::Command::new("git");
    c.args([
        "-c",
        "core.fsmonitor=false",
        "clone",
        "--quiet",
        "--no-recurse-submodules",
        "--",
        &url,
    ])
    .arg(dst)
    .current_dir(parent);
    let keep: Vec<(String, String)> = ["APPDATA", "LOCALAPPDATA", "ProgramData", "ProgramFiles"]
        .iter()
        .filter_map(|k| std::env::var(k).ok().map(|v| (k.to_string(), v)))
        .collect();
    let env: Vec<(&str, &str)> = keep.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
    let (code, out) = crate::keyhand::run_child(c, &env, CLONE_LIMIT)?;
    if code != 0 {
        return Err(format!(
            "GitHub did not give the copy of {repo} (git exit {code}): {}. For a private repository, sign in to GitHub in Git on this computer first, or bring it in from its folder.",
            out.trim()
        ));
    }
    Ok(())
}

/// True when git shows changes not committed in the Mission (read only; git's file monitor stays off, so nothing in
/// the project's git settings runs).
fn uncommitted(dir: &Path) -> bool {
    if !dir.join(".git").is_dir() {
        return false;
    }
    let mut c = std::process::Command::new("git");
    c.args(["-c", "core.fsmonitor=false", "status", "--porcelain"])
        .current_dir(dir);
    matches!(crate::keyhand::run_child(c, &[], std::time::Duration::from_secs(60)), Ok((0, out)) if !out.trim().is_empty())
}

/// Reads the brought-in Mission (never runs anything in it) and fills the rest of the report.
pub fn scan(dir: &Path, r: &mut Report) {
    r.uncommitted = uncommitted(dir);
    scan_files(dir, r);
}

/// Inspect files without invoking Git or any filters configured by the project.
pub fn scan_files(dir: &Path, r: &mut Report) {
    r.had_architecture |= dir.join("ARCHITECTURE.md").is_file();
    let mut stack = vec![PathBuf::new()];
    let mut read = 0usize;
    while let Some(rel) = stack.pop() {
        let Ok(rd) = fs::read_dir(dir.join(&rel)) else { continue };
        let mut entries: Vec<_> = rd.flatten().collect();
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            let name = e.file_name().to_string_lossy().into_owned();
            let r_path = rel.join(&name);
            let slash = r_path.to_string_lossy().replace('\\', "/");
            let Ok(m) = fs::symlink_metadata(e.path()) else {
                continue;
            };
            if m.file_type().is_symlink() {
                continue;
            }
            if m.is_dir() {
                if rel.as_os_str().is_empty() && !name.starts_with('.') && r.parts.len() < 20 {
                    r.parts.push(name.clone());
                }
                if name != ".git" && name != crate::missions::CARD_DIR && !slash.starts_with(STARTER_ASIDE) {
                    stack.push(r_path);
                }
                continue;
            }
            if crate::keyhand::looks_secret(&slash) {
                r.secret_files.push(slash.clone());
            }
            if read < SCAN_FILES_MAX && m.len() <= crate::publish::FILE_MAX {
                read += 1;
                if let Ok(t) = fs::read_to_string(e.path()) {
                    crate::publish::scan_text(&slash, &t, &[], &mut r.secret_hits);
                }
            }
        }
    }
    for f in [".mcp.json", ".codex", ".gemini", ".agents"] {
        if fs::symlink_metadata(dir.join(f)).is_ok() {
            r.agent_files.push(f.to_string());
        }
    }
    if let Err(e) = crate::crew::guard(dir) {
        if r.agent_files.is_empty() {
            r.agent_files.push(e);
        }
    }
    r.stack = crate::stack::detect(dir, &[])
        .into_iter()
        .map(|f| {
            let v = if f.version.is_empty() {
                String::new()
            } else {
                format!(" {}", f.version)
            };
            let note = if f.catalogue {
                ""
            } else {
                " (not tested by DreamSuite yet)"
            };
            format!("{}{v}{note}", f.name)
        })
        .collect();
}

/// Keeps the report in the Mission's `.dreamsuite` folder.
pub fn save(dir: &Path, r: &Report) -> Result<(), String> {
    let json = serde_json::to_string_pretty(r).map_err(|e| e.to_string())?;
    crate::write_no_link(
        dir,
        &format!("{}/{REPORT}", crate::missions::CARD_DIR),
        (json + "\n").as_bytes(),
    )
}

/// The report kept in a Mission, when it was brought in.
pub fn load(dir: &Path) -> Option<Report> {
    let p = dir.join(crate::missions::CARD_DIR).join(REPORT);
    let m = fs::symlink_metadata(&p).ok()?;
    if !m.is_file() || m.len() > 1024 * 1024 {
        return None;
    }
    serde_json::from_str(&fs::read_to_string(p).ok()?).ok()
}

/// The name a Mission gets when the owner gave none: the folder's or the repository's own name.
pub fn default_name(source: &str) -> String {
    let t = source.trim_end_matches(['/', '\\']);
    let last = t.rsplit(['/', '\\']).next().unwrap_or(t);
    last.strip_suffix(".git").unwrap_or(last).to_string()
}

#[cfg(test)]
#[path = "bringin_tests.rs"]
mod tests;

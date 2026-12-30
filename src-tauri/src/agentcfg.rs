//! CONNECT BUTTONS: the app adds its own MCP entry,
//! `dreamsuite-keys` = this app with `--mcp`, to an agent's settings file, so the user never types a path.
//! Only three fixed files, each at the place its maker documents; the page names an agent, never a path:
//!  - Claude desktop app: %APPDATA%\Claude\claude_desktop_config.json (modelcontextprotocol.io, "Connect to local MCP
//!    servers"), JSON `mcpServers`.
//!  - Codex: %USERPROFILE%\.codex\config.toml (OpenAI Codex docs, "Model Context Protocol"), table
//!    `[mcp_servers.<name>]` with `command` and `args`.
//!  - LM Studio: %USERPROFILE%\.lmstudio\mcp.json (LM Studio docs as quoted in lmstudio-bug-tracker issue 1371), JSON
//!    `mcpServers` in Cursor's notation.
//!  - Claude Code (the terminal agent): ~/.claude.json, where Claude Code keeps user-scope MCP servers
//!    (code.claude.com/docs/en/mcp: "User-scoped servers are stored in ~/.claude.json"), JSON `mcpServers` with "type":
//!    "stdio", the same entry `claude mcp add --transport stdio --scope user` writes. Claude Code rewrites this file
//!    while it runs, so the user closes it first; the file can be large (it also keeps project history), so its limit
//!    is 32 MiB.
//!  - Gemini CLI: ~/.gemini/settings.json, the user scope (google-gemini/gemini-cli docs/tools/mcp-server.md), JSON
//!    `mcpServers` with command and args; its other settings are kept as they are. No `trust`: Gemini asks before each
//!    tool call, as its default.
//!  - Antigravity CLI (`agy`), which replaced Gemini CLI on 2026-06-18 (geminicli.com):
//!    ~/.gemini/config/mcp_config.json, the config Antigravity's CLI and IDE share
//!    (antigravity.google/docs/cli/gcli-migration), JSON `mcpServers` with command and args. Antigravity counts as
//!    installed when that folder or its ~/.gemini/antigravity-cli or antigravity-ide folder exists; Connect then makes
//!    only the `config` folder inside ~/.gemini when it is missing.
//!
//! CHOOSE FOLDER: the user may point an agent at another settings folder in the OS folder window (never a path from the
//!   page). check_dir accepts it only when it is a real folder (no link), outside the system folders, and it already
//!   holds that agent's settings file or carries the agent's usual folder name; it is kept in settings.json
//!   `agent_dirs` and used for that agent only, with the same file name as above. Safety: the agent's folder must
//!   already exist (the agent is installed); the file, if there, must parse, must not be a link and must be under 1
//!   MiB, or nothing is written; only the one entry is set, everything else is kept; a copy of the old file is kept
//!   beside it (`<name>.dreamsuite-backup`); the new file is written to a temporary file, then renamed.
//!
//! Flow: the Connect screen asks state for each agent; Connect adds the dreamsuite-keys entry to that agent's fixed
//!   settings file (with a backup), Disconnect removes it, Test starts the app's MCP bridge and checks the handshake.
//!
//! Works with: lib.rs (agent_connect_* commands), keyhand.rs (the MCP bridge), ui/app-security.js (the agent cards).
use std::path::{Path, PathBuf};

/// The name the app's entry has in an agent's settings, and the largest settings file it reads.
pub const NAME: &str = "dreamsuite-keys";
const MAX: u64 = 1024 * 1024;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Agent {
    Claude,
    ClaudeCode,
    Codex,
    Gemini,
    Antigravity,
    LmStudio,
}

impl Agent {
    /// Turns an agent id from the page into one of the four known agents.
    pub fn from_id(id: &str) -> Option<Agent> {
        match id {
            "claude" => Some(Agent::Claude),
            "claudecode" => Some(Agent::ClaudeCode),
            "codex" => Some(Agent::Codex),
            "gemini" => Some(Agent::Gemini),
            "antigravity" => Some(Agent::Antigravity),
            "lmstudio" => Some(Agent::LmStudio),
            _ => None,
        }
    }
    /// The short id of the agent, as the page names it.
    pub fn id(self) -> &'static str {
        match self {
            Agent::Claude => "claude",
            Agent::ClaudeCode => "claudecode",
            Agent::Codex => "codex",
            Agent::Gemini => "gemini",
            Agent::Antigravity => "antigravity",
            Agent::LmStudio => "lmstudio",
        }
    }
    /// The agent's name as shown on its card.
    pub fn title(self) -> &'static str {
        match self {
            Agent::Claude => "Claude desktop app chat",
            Agent::ClaudeCode => "Claude Code (desktop Code tab or terminal)",
            Agent::Codex => "Codex",
            Agent::Gemini => "Gemini CLI",
            Agent::Antigravity => "Antigravity CLI (Gemini)",
            Agent::LmStudio => "LM Studio",
        }
    }
    /// The usual folder name and the settings file name.
    pub fn names(self) -> (&'static str, &'static str) {
        match self {
            Agent::Claude => ("Claude", "claude_desktop_config.json"),
            Agent::ClaudeCode => (".claude", ".claude.json"),
            Agent::Codex => (".codex", "config.toml"),
            Agent::Gemini => (".gemini", "settings.json"),
            Agent::Antigravity => ("config", "mcp_config.json"),
            Agent::LmStudio => (".lmstudio", "mcp.json"),
        }
    }
    /// The agent's folder and settings file: the folder the user chose (settings.json `agent_dirs`, checked again
    /// here), else the OS's own folders. Never from the page.
    pub fn place(self) -> Option<(PathBuf, PathBuf)> {
        if self == Agent::ClaudeCode {
            return self.usual();
        }
        if let Some(d) = chosen(self) {
            let f = d.join(self.names().1);
            return Some((d, f));
        }
        if let Some(d) = found(self) {
            let f = d.join(self.names().1);
            return Some((d, f));
        }
        self.usual()
    }
    /// The documented place, ignoring any chosen folder.
    pub fn usual(self) -> Option<(PathBuf, PathBuf)> {
        let (dir, file) = match self {
            Agent::Claude => (dirs::config_dir()?.join("Claude"), "claude_desktop_config.json"),
            // The file sits in the home folder itself, beside the .claude folder Claude Code makes on first start.
            Agent::ClaudeCode => (dirs::home_dir()?, ".claude.json"),
            Agent::Codex => (dirs::home_dir()?.join(".codex"), "config.toml"),
            Agent::Gemini => (dirs::home_dir()?.join(".gemini"), "settings.json"),
            Agent::Antigravity => (dirs::home_dir()?.join(".gemini").join("config"), "mcp_config.json"),
            Agent::LmStudio => (dirs::home_dir()?.join(".lmstudio"), "mcp.json"),
        };
        let f = dir.join(file);
        Some((dir, f))
    }
}

// FOUND BY ITSELF. Only the places each agent documents for moving its settings, read the way the agent reads them,
//   never a search of the disk:
// - Codex: the CODEX_HOME environment variable ("the root directory for Codex state", default ~/.codex;
//   learn.chatgpt.com/docs/config-file/environment-variables).
// - Gemini CLI: GEMINI_CLI_HOME, the root that holds its .gemini folder (google-gemini/gemini-cli
//   docs/reference/configuration.md).
// - LM Studio: the path written in ~/.lmstudio-home-pointer, where LM Studio records a moved data folder (read the same
//   way by LM Studio plugins; not in LM Studio's own docs, so a folder it names must also hold mcp.json or be named
//   .lmstudio).
// - Claude desktop app: a Windows app package install keeps it in %LOCALAPPDATA%\Packages\Claude_<id>\LocalCache\
//   Roaming\Claude (anthropics/claude-code issue 26073); only folders named Claude_ are looked at, one level down. Each
//   place must still pass check_dir (a real folder, no link, not a system folder); the usual place wins when it is
//   there, so nothing changes for a normal install.
fn candidates(agent: Agent) -> Vec<(PathBuf, bool)> {
    let mut v: Vec<(PathBuf, bool)> = Vec::new(); // (folder, it may be named anything because the agent itself says so)
    let env = |k: &str| {
        std::env::var_os(k)
            .filter(|x| !x.is_empty())
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
    };
    match agent {
        Agent::Codex => {
            if let Some(h) = env("CODEX_HOME") {
                v.push((h, true));
            }
        }
        Agent::Gemini => {
            if let Some(h) = env("GEMINI_CLI_HOME") {
                v.push((h.join(".gemini"), false));
            }
        }
        Agent::LmStudio => {
            if let Some(home) = dirs::home_dir() {
                let ptr = home.join(".lmstudio-home-pointer");
                let small = std::fs::symlink_metadata(&ptr)
                    .map(|m| m.is_file() && m.len() < 4096)
                    .unwrap_or(false);
                if small {
                    if let Ok(t) = std::fs::read_to_string(&ptr) {
                        let p = PathBuf::from(t.trim());
                        if p.is_absolute() {
                            v.push((p, false));
                        }
                    }
                }
            }
        }
        Agent::ClaudeCode | Agent::Antigravity => {}
        Agent::Claude => {
            if cfg!(windows) {
                if let Some(pk) = dirs::data_local_dir().map(|d| d.join("Packages")) {
                    if let Ok(rd) = std::fs::read_dir(&pk) {
                        let mut hits: Vec<PathBuf> = rd
                            .flatten()
                            .filter(|e| e.file_name().to_string_lossy().starts_with("Claude_"))
                            .map(|e| e.path().join("LocalCache").join("Roaming").join("Claude"))
                            .collect();
                        hits.sort();
                        v.extend(hits.into_iter().map(|p| (p, false)));
                    }
                }
            }
        }
    }
    v
}

/// Where the agent's settings are when they are not in the usual place: the first documented place that passes.
pub fn found(agent: Agent) -> Option<PathBuf> {
    if agent.usual().map(|(d, _)| d.is_dir()).unwrap_or(false) {
        return None;
    }
    let system = crate::place::system_folders(&[]);
    candidates(agent).into_iter().find_map(|(d, any_name)| {
        if any_name {
            let m = std::fs::symlink_metadata(&d).ok()?;
            if m.file_type().is_symlink() || !m.is_dir() {
                return None;
            }
            let d = d.canonicalize().map(|p| dunce::simplified(&p).to_path_buf()).ok()?;
            if d.parent().is_none() || system.iter().any(|s| d.starts_with(s)) {
                return None;
            }
            Some(d)
        } else {
            check_dir(agent, &d, &system).ok()
        }
    })
}

/// Where the app keeps the chosen settings file for an agent such as Gemini CLI.
fn settings_path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join(crate::keyhand::IDENTIFIER).join("settings.json"))
}

/// The folder the user chose for this agent, if any and still acceptable.
pub fn chosen(agent: Agent) -> Option<PathBuf> {
    if agent == Agent::ClaudeCode {
        return None;
    }
    let d = crate::place::read(&settings_path()?)
        .agent_dirs
        .get(agent.id())?
        .clone();
    check_dir(agent, &d, &crate::place::system_folders(&[])).ok()
}

/// Accepts a folder for an agent only when it is a real folder (not a link), outside the system folders, and either
/// already holds that agent's settings file or carries the agent's usual folder name.
pub fn check_dir(agent: Agent, d: &Path, system: &[PathBuf]) -> Result<PathBuf, String> {
    if agent == Agent::ClaudeCode {
        return Err("Claude Code keeps its settings in your home folder; it has no other folder to choose.".into());
    }
    let (name, file) = agent.names();
    let m = std::fs::symlink_metadata(d).map_err(|_| "That folder cannot be read.".to_string())?;
    if m.file_type().is_symlink() || !m.is_dir() {
        return Err("That is a link or not a folder, so the app will not use it.".into());
    }
    let d = d
        .canonicalize()
        .map(|p| dunce::simplified(&p).to_path_buf())
        .map_err(|_| "That folder cannot be read.".to_string())?;
    if d.parent().is_none() {
        return Err("A whole drive cannot be an agent's settings folder.".into());
    }
    for s in system {
        let s = s
            .canonicalize()
            .map(|p| dunce::simplified(&p).to_path_buf())
            .unwrap_or_else(|_| s.clone());
        if d.starts_with(&s) {
            return Err(format!(
                "{} is a system folder, so the app will not write there.",
                d.display()
            ));
        }
    }
    let f = d.join(file);
    let has_file = std::fs::symlink_metadata(&f)
        .map(|m| m.is_file() && !m.file_type().is_symlink())
        .unwrap_or(false);
    let named = d
        .file_name()
        .map(|n| n.to_string_lossy().eq_ignore_ascii_case(name))
        .unwrap_or(false);
    if !has_file && !named {
        return Err(format!("That does not look like {}'s settings folder: it has no {file} and is not named {name}. Pick the folder that holds {file}.", agent.title()));
    }
    Ok(d)
}

/// Saves (Some) or forgets (None) the folder chosen for an agent, after check_dir.
pub fn set_dir(agent: Agent, d: Option<&Path>) -> Result<String, String> {
    let sp = settings_path().ok_or("cannot find the app's data folder")?;
    let mut s = crate::place::read(&sp);
    match d {
        Some(d) => {
            let ok = check_dir(agent, d, &crate::place::system_folders(&[]))?;
            s.agent_dirs.insert(agent.id().to_string(), ok.clone());
            crate::place::write(&sp, &s)?;
            Ok(format!("{} will use {}.", agent.title(), ok.display()))
        }
        None => {
            s.agent_dirs.remove(agent.id());
            crate::place::write(&sp, &s)?;
            Ok(format!("{} is back to its usual folder.", agent.title()))
        }
    }
}

/// One agent's light: `off` (grey, not set up), `on` (green, set up and pointing at this app), `bad` (red, set up but
/// broken; `reason` says why).
#[derive(serde::Serialize, Debug)]
pub struct State {
    pub id: &'static str,
    pub title: &'static str,
    pub installed: bool,
    pub status: &'static str,
    pub reason: String,
    pub file: String,
    pub chosen: bool,
}

/// Whether the agent is installed: its settings folder is there (Claude Code: its .claude folder or its file is).
fn installed(agent: Agent, dir: &Path, f: &Path) -> bool {
    if agent == Agent::ClaudeCode {
        return dir.join(".claude").is_dir() || f.is_file();
    }
    if agent == Agent::Antigravity {
        let g = dir.parent();
        return dir.is_dir()
            || g.map(|g| g.join("antigravity-cli").is_dir() || g.join("antigravity-ide").is_dir())
                .unwrap_or(false);
    }
    dir.is_dir()
}

/// The largest settings file the app will change for this agent.
fn max_for(f: &Path) -> u64 {
    if f.file_name().map(|n| n == ".claude.json").unwrap_or(false) {
        32 * 1024 * 1024
    } else {
        MAX
    }
}

/// Reads a small settings file, or None when it is missing; refuses big files and links.
fn read_small(f: &Path) -> Result<Option<String>, String> {
    match std::fs::symlink_metadata(f) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("cannot read the settings file: {e}")),
        Ok(m) if m.file_type().is_symlink() || !m.is_file() => {
            Err("The settings file is a link or not a file, so the app leaves it alone.".into())
        }
        Ok(m) if m.len() > max_for(f) => Err(format!(
            "The settings file is larger than {} MiB, so the app leaves it alone.",
            max_for(f) / (1024 * 1024)
        )),
        Ok(_) => std::fs::read_to_string(f)
            .map(Some)
            .map_err(|e| format!("cannot read the settings file: {e}")),
    }
}

/// The new text of the settings file with our entry set (or None when it is already exactly ours).
pub fn merged(agent: Agent, old: Option<&str>, exe: &str) -> Result<Option<String>, String> {
    match agent {
        Agent::Claude | Agent::ClaudeCode | Agent::Gemini | Agent::Antigravity | Agent::LmStudio => {
            let mut v: serde_json::Value = match old.map(str::trim).filter(|t| !t.is_empty()) {
                Some(t) => serde_json::from_str(t).map_err(|_| {
                    "The settings file is not valid JSON, so the app leaves it alone. Fix it or use Copy instead."
                        .to_string()
                })?,
                None => serde_json::json!({}),
            };
            let root = v
                .as_object_mut()
                .ok_or("The settings file is not a JSON object, so the app leaves it alone.")?;
            let servers = root.entry("mcpServers").or_insert_with(|| serde_json::json!({}));
            let servers = servers
                .as_object_mut()
                .ok_or("Its mcpServers is not an object, so the app leaves it alone.")?;
            let want = if agent == Agent::ClaudeCode {
                serde_json::json!({ "type": "stdio", "command": exe, "args": ["--mcp"], "env": {} })
            } else {
                serde_json::json!({ "command": exe, "args": ["--mcp"] })
            };
            if servers.get(NAME) == Some(&want) {
                return Ok(None);
            }
            servers.insert(NAME.into(), want);
            Ok(Some(
                serde_json::to_string_pretty(&v).map_err(|e| e.to_string())? + "\n",
            ))
        }
        Agent::Codex => {
            let mut doc: toml_edit::DocumentMut = old.unwrap_or("").parse().map_err(|_| {
                "Codex's config.toml does not read as TOML, so the app leaves it alone. Fix it or use Copy instead."
                    .to_string()
            })?;
            let before = doc.to_string();
            if !doc.contains_key("mcp_servers") {
                let mut t = toml_edit::Table::new();
                t.set_implicit(true);
                doc.insert("mcp_servers", toml_edit::Item::Table(t));
            }
            let servers = doc["mcp_servers"]
                .as_table_mut()
                .ok_or("Its mcp_servers is not a table, so the app leaves it alone.")?;
            let mut t = toml_edit::Table::new();
            t.insert("command", toml_edit::value(exe));
            let mut a = toml_edit::Array::new();
            a.push("--mcp");
            t.insert("args", toml_edit::value(a));
            servers.insert(NAME, toml_edit::Item::Table(t));
            let after = doc.to_string();
            Ok(if after == before { None } else { Some(after) })
        }
    }
}

/// The command our entry starts, when the file has one.
pub fn entry_command(agent: Agent, text: &str) -> Result<Option<String>, String> {
    match agent {
        Agent::Claude | Agent::ClaudeCode | Agent::Gemini | Agent::Antigravity | Agent::LmStudio => {
            let v: serde_json::Value =
                serde_json::from_str(text).map_err(|_| "its settings file is not valid JSON".to_string())?;
            Ok(v.get("mcpServers")
                .and_then(|m| m.get(NAME))
                .map(|e| e.get("command").and_then(|c| c.as_str()).unwrap_or("").to_string()))
        }
        Agent::Codex => {
            let d: toml_edit::DocumentMut = text
                .parse()
                .map_err(|_| "its config.toml does not read as TOML".to_string())?;
            Ok(d.get("mcp_servers")
                .and_then(|m| m.get(NAME))
                .map(|e| e.get("command").and_then(|c| c.as_str()).unwrap_or("").to_string()))
        }
    }
}

/// Whether an agent is installed and connected to this app, with the reason shown.
pub fn state(agent: Agent, exe: &str) -> State {
    let Some((dir, f)) = agent.place() else {
        return State {
            id: agent.id(),
            title: agent.title(),
            installed: false,
            status: "off",
            reason: "This computer's user folders could not be found.".into(),
            file: String::new(),
            chosen: false,
        };
    };
    let installed = installed(agent, &dir, &f);
    let is_chosen = chosen(agent).is_some();
    let auto = if !is_chosen && found(agent).is_some() {
        format!(" Found by itself at {}.", dir.display())
    } else {
        String::new()
    };
    let (status, reason) = if !installed && agent == Agent::ClaudeCode {
        ("off", "Claude Code is not installed for this user (no .claude folder in your home folder). Install it, run claude once, then press Connect.".to_string())
    } else if !installed {
        ("off", format!("No {} folder, and none of the places {} documents for moved settings has one. If it is installed somewhere else, press Choose folder.", dir.display(), agent.title()))
    } else {
        match read_small(&f) {
            Err(e) => ("bad", e),
            Ok(None) => ("off", format!("Not connected yet.{auto}")),
            Ok(Some(t)) => match entry_command(agent, &t) {
                Err(e) => ("bad", format!("{} cannot be read: {e}. Fix the file, or press Reconnect after fixing it.", agent.title())),
                Ok(None) => ("off", format!("Not connected yet.{auto}")),
                Ok(Some(c)) if c == exe => ("on", format!("Connected. Restart it after connecting so it starts dreamsuite-keys.{auto}")),
                Ok(Some(c)) if c.is_empty() => ("bad", "Its dreamsuite-keys entry has no command.".to_string()),
                Ok(Some(c)) => ("bad", format!("Its dreamsuite-keys entry starts {c}, not this app (an older install?). Reconnect points it here.")),
            },
        }
    };
    State {
        id: agent.id(),
        title: agent.title(),
        installed,
        status,
        reason,
        file: f.display().to_string(),
        chosen: is_chosen,
    }
}

/// The file's text without our entry (or None when it has none). Everything else is kept.
pub fn without(agent: Agent, text: &str) -> Result<Option<String>, String> {
    match agent {
        Agent::Claude | Agent::ClaudeCode | Agent::Gemini | Agent::Antigravity | Agent::LmStudio => {
            let mut v: serde_json::Value = serde_json::from_str(text)
                .map_err(|_| "The settings file is not valid JSON, so the app leaves it alone.".to_string())?;
            let Some(m) = v.get_mut("mcpServers").and_then(|m| m.as_object_mut()) else {
                return Ok(None);
            };
            if m.remove(NAME).is_none() {
                return Ok(None);
            }
            Ok(Some(
                serde_json::to_string_pretty(&v).map_err(|e| e.to_string())? + "\n",
            ))
        }
        Agent::Codex => {
            let mut d: toml_edit::DocumentMut = text
                .parse()
                .map_err(|_| "Codex's config.toml does not read as TOML, so the app leaves it alone.".to_string())?;
            let Some(m) = d.get_mut("mcp_servers").and_then(|m| m.as_table_mut()) else {
                return Ok(None);
            };
            if m.remove(NAME).is_none() {
                return Ok(None);
            }
            Ok(Some(d.to_string()))
        }
    }
}

/// Writes an agent's settings file after saving a backup of the old one.
fn write_with_backup(f: &Path, old: Option<&str>, new: &str) -> Result<(), String> {
    if let Some(o) = old {
        let mut b = f.to_path_buf().into_os_string();
        b.push(".dreamsuite-backup");
        std::fs::write(PathBuf::from(b), o)
            .map_err(|e| format!("cannot keep a backup, so nothing was changed: {e}"))?;
    }
    let mut t = f.to_path_buf().into_os_string();
    t.push(".dreamsuite-tmp");
    let t = PathBuf::from(t);
    std::fs::write(&t, new).map_err(|e| format!("cannot write the settings file: {e}"))?;
    std::fs::rename(&t, f).map_err(|e| {
        let _ = std::fs::remove_file(&t);
        format!("cannot write the settings file: {e}")
    })
}

/// Removes only our entry; everything else in the file stays as it is now.
pub fn disconnect(agent: Agent) -> Result<String, String> {
    let (_, f) = agent
        .place()
        .ok_or("This computer's user folders could not be found.")?;
    let Some(old) = read_small(&f)? else {
        return Ok(format!("{} was not connected.", agent.title()));
    };
    let Some(new) = without(agent, &old)? else {
        return Ok(format!("{} was not connected.", agent.title()));
    };
    write_with_backup(&f, Some(&old), &new)?;
    Ok(format!(
        "{} is disconnected. Restart it so it stops dreamsuite-keys.",
        agent.title()
    ))
}

/// Adds the entry. Returns what happened, in words for the page.
pub fn connect(agent: Agent, exe: &str) -> Result<String, String> {
    let (dir, f) = agent
        .place()
        .ok_or("This computer's user folders could not be found.")?;
    if !installed(agent, &dir, &f) {
        return Err(format!(
            "{} does not look installed here (no {} folder). Install it and open it once, then try again.",
            agent.title(),
            if agent == Agent::ClaudeCode {
                dir.join(".claude").display().to_string()
            } else {
                dir.display().to_string()
            }
        ));
    }
    // Antigravity may not have made its shared config folder yet: make only that one folder, inside its own .gemini.
    if agent == Agent::Antigravity && !dir.is_dir() {
        std::fs::create_dir(&dir).map_err(|e| format!("cannot make Antigravity's config folder: {e}"))?;
    }
    let old = read_small(&f)?;
    let Some(new) = merged(agent, old.as_deref(), exe)? else {
        return Ok(format!("{} was already connected.", agent.title()));
    };
    write_with_backup(&f, old.as_deref(), &new)?;
    Ok(format!(
        "{} is connected. Restart it so it starts dreamsuite-keys.",
        agent.title()
    ))
}

/// Test connection: runs the command saved in the agent's file exactly as the agent would (only when it is this app's
/// own path, so a changed file can never make the app run something else), does the MCP handshake, lists the tools and
/// calls list_key_actions, which asks the running app over its bridge. Each step names itself when it fails.
pub fn test(agent: Agent, exe: &str) -> Result<String, String> {
    use std::io::{BufRead, BufReader, Read, Write};
    let (_, f) = agent
        .place()
        .ok_or("This computer's user folders could not be found.")?;
    let text = read_small(&f)?
        .ok_or_else(|| format!("Step 1 failed: {} is not connected yet. Press Connect.", agent.title()))?;
    let cmd = entry_command(agent, &text)
        .map_err(|e| format!("Step 1 failed: {e}."))?
        .ok_or_else(|| {
            format!(
                "Step 1 failed: {} has no dreamsuite-keys entry. Press Connect.",
                agent.title()
            )
        })?;
    if cmd != exe {
        return Err(format!(
            "Step 1 failed: the entry starts {cmd}, not this app. Press Reconnect."
        ));
    }
    if !Path::new(&cmd).is_file() {
        return Err("Step 1 failed: the app's own file was not found at its path.".into());
    }
    let mut c = std::process::Command::new(&cmd);
    c.arg("--mcp")
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let mut child =
        crate::step::Step::spawn(&mut c).map_err(|e| format!("Step 2 failed: the command did not start: {e}"))?;
    let mut input = child.stdin.take().ok_or("Step 2 failed: no input")?;
    let out = child.stdout.take().ok_or("Step 2 failed: no output")?;
    let (tx, rx) = std::sync::mpsc::sync_channel::<String>(4);
    let reader = std::thread::spawn(move || {
        let mut stream = BufReader::new(out);
        // A probe needs only three replies. Cap both the queue and each complete JSON message.
        loop {
            let mut line = String::new();
            match stream.by_ref().take(1024 * 1024 + 1).read_line(&mut line) {
                Ok(0) | Err(_) => break,
                Ok(n) if n > 1024 * 1024 => break,
                _ => {}
            }
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    let msgs = [
        serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": { "name": "dreamsuite-test", "version": "1" } } }),
        serde_json::json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
        serde_json::json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }),
        serde_json::json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": { "name": "list_key_actions", "arguments": {} } }),
    ];
    let mut r = || -> Result<String, String> {
        for m in &msgs {
            writeln!(input, "{m}")
                .and_then(|_| input.flush())
                .map_err(|e| format!("Step 2 failed: the command stopped: {e}"))?;
        }
        let mut got = std::collections::HashMap::new();
        let until = std::time::Instant::now() + std::time::Duration::from_secs(20);
        while got.len() < 3 {
            let left = until.saturating_duration_since(std::time::Instant::now());
            if left.is_zero() {
                return Err("Step 3 failed: handshake timed out.".into());
            }
            let l = rx
                .recv_timeout(left)
                .map_err(|_| format!("Step {} failed: no answer within 20 s.", 3 + got.len()))?;
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&l) {
                if let Some(id) = v.get("id").and_then(|i| i.as_i64()) {
                    if (1..=3).contains(&id) {
                        got.insert(id, v);
                    }
                }
            }
        }
        if got[&1].pointer("/result/serverInfo").is_none() {
            return Err("Step 3 failed: the MCP handshake gave no server info.".into());
        }
        let tools = got[&2]
            .pointer("/result/tools")
            .and_then(|t| t.as_array())
            .map(|a| a.len())
            .unwrap_or(0);
        // The bridge's own tool list is the measure, so a new tool never fails the test (it said "expected 2 tools, got
        // 8" once the bridge grew past its first two).
        let want = crate::keyhand::tools_json()["tools"]
            .as_array()
            .map(|a| a.len())
            .unwrap_or(0);
        if tools != want {
            return Err(format!("Step 4 failed: expected {want} tools, got {tools}."));
        }
        let said = got[&3]
            .pointer("/result/content/0/text")
            .and_then(|t| t.as_str())
            .unwrap_or("");
        if let Some(i) = said.find(crate::keyhand::NOT_RUNNING) {
            return Err(format!("Step 5 failed: {}", said[i..].trim()));
        }
        Ok(format!("Test confirmed, operational: the {} entry starts this app, the MCP handshake works, all its tools are there and this app answered.", agent.title()))
    };
    let res = r();
    drop(input);
    drop(rx);
    child.finish();
    let _ = reader.join();
    res
}

#[cfg(test)]
mod tests {

    #[test]
    fn claude_code_gets_a_stdio_entry_and_keeps_everything_else() {
        let old = "{\"numStartups\": 3, \"projects\": {\"D:/x\": {}}, \"mcpServers\": {\"other\": {\"type\": \"stdio\", \"command\": \"a\"}}}";
        let new = merged(Agent::ClaudeCode, Some(old), "C:/DS/app.exe").unwrap().unwrap();
        let v: serde_json::Value = serde_json::from_str(&new).unwrap();
        assert_eq!(
            v["mcpServers"][NAME],
            serde_json::json!({ "type": "stdio", "command": "C:/DS/app.exe", "args": ["--mcp"], "env": {} })
        );
        assert_eq!(v["numStartups"], 3);
        assert!(v["mcpServers"]["other"].is_object());
        assert!(v["projects"]["D:/x"].is_object());
        assert_eq!(
            entry_command(Agent::ClaudeCode, &new).unwrap().as_deref(),
            Some("C:/DS/app.exe")
        );
        assert!(
            merged(Agent::ClaudeCode, Some(&new), "C:/DS/app.exe")
                .unwrap()
                .is_none(),
            "already connected"
        );
        let back: serde_json::Value =
            serde_json::from_str(&without(Agent::ClaudeCode, &new).unwrap().unwrap()).unwrap();
        assert!(back["mcpServers"].get(NAME).is_none() && back["mcpServers"]["other"].is_object());
        assert!(
            check_dir(Agent::ClaudeCode, Path::new("/"), &[]).is_err(),
            "no folder to choose"
        );
        assert_eq!(Agent::from_id("claudecode"), Some(Agent::ClaudeCode));
    }

    use super::*;
    const EXE: &str = r"E:\DreamSuite\DreamSuite Harness Studio\dreamsuite-hs.exe";

    #[test]
    fn json_keeps_other_servers_and_settings() {
        let old = r#"{"theme":"dark","mcpServers":{"fs":{"command":"npx","args":["-y","x"]}}}"#;
        let new = merged(Agent::Claude, Some(old), EXE).unwrap().unwrap();
        let v: serde_json::Value = serde_json::from_str(&new).unwrap();
        assert_eq!(v["theme"], "dark");
        assert_eq!(v["mcpServers"]["fs"]["command"], "npx");
        assert_eq!(v["mcpServers"][NAME]["command"], EXE);
        assert_eq!(v["mcpServers"][NAME]["args"][0], "--mcp");
        assert_eq!(entry_command(Agent::Claude, &new).unwrap().as_deref(), Some(EXE));
        let back = without(Agent::Claude, &new).unwrap().unwrap();
        let b: serde_json::Value = serde_json::from_str(&back).unwrap();
        assert!(
            b["mcpServers"].get(NAME).is_none() && b["mcpServers"]["fs"]["command"] == "npx" && b["theme"] == "dark"
        );
        assert!(without(Agent::Claude, &back).unwrap().is_none());
        assert!(
            merged(Agent::Claude, Some(&new), EXE).unwrap().is_none(),
            "a second press changes nothing"
        );
        assert!(merged(Agent::LmStudio, None, EXE).unwrap().unwrap().contains(NAME));
        let g = merged(Agent::Gemini, Some(r#"{"theme":"Dracula","mcpServers":{}}"#), EXE)
            .unwrap()
            .unwrap();
        let gv: serde_json::Value = serde_json::from_str(&g).unwrap();
        assert!(
            gv["theme"] == "Dracula"
                && gv["mcpServers"][NAME]["command"] == EXE
                && gv["mcpServers"][NAME].get("trust").is_none()
        );
        assert!(merged(Agent::Claude, Some("{not json"), EXE).is_err());
        assert!(merged(Agent::Claude, Some("[1]"), EXE).is_err());
    }

    #[test]
    fn toml_keeps_the_rest_and_quotes_the_path() {
        let old = "model = \"o4\"\n\n[mcp_servers.ctx]\ncommand = \"npx\"\nargs = [\"-y\"]\n";
        let new = merged(Agent::Codex, Some(old), EXE).unwrap().unwrap();
        assert!(new.starts_with("model = \"o4\""));
        assert!(new.contains("[mcp_servers.ctx]"));
        let d: toml_edit::DocumentMut = new.parse().unwrap();
        assert_eq!(d["mcp_servers"][NAME]["command"].as_str(), Some(EXE));
        assert_eq!(entry_command(Agent::Codex, &new).unwrap().as_deref(), Some(EXE));
        let back = without(Agent::Codex, &new).unwrap().unwrap();
        assert!(back.contains("[mcp_servers.ctx]") && !back.contains(NAME) && back.starts_with("model = \"o4\""));
        assert!(merged(Agent::Codex, Some(&new), EXE).unwrap().is_none());
        assert!(merged(Agent::Codex, Some("[[broken"), EXE).is_err());
    }

    #[test]
    fn agents_are_a_fixed_list() {
        for id in ["claude", "codex", "gemini", "lmstudio"] {
            assert_eq!(Agent::from_id(id).unwrap().id(), id);
        }
        assert!(Agent::from_id("../x").is_none());
    }

    #[test]
    fn codex_and_gemini_are_found_where_their_variables_point() {
        let t = std::env::temp_dir().join(format!("ds-found-{}", std::process::id()));
        let cx = t.join("my-codex-state");
        let gm = t.join("gemhome");
        std::fs::create_dir_all(&cx).unwrap();
        std::fs::create_dir_all(gm.join(".gemini")).unwrap();
        std::env::set_var("CODEX_HOME", &cx);
        std::env::set_var("GEMINI_CLI_HOME", &gm);
        if !Agent::Codex.usual().unwrap().0.is_dir() {
            assert_eq!(found(Agent::Codex).unwrap(), dunce::canonicalize(&cx).unwrap());
        }
        if !Agent::Gemini.usual().unwrap().0.is_dir() {
            assert_eq!(
                found(Agent::Gemini).unwrap(),
                dunce::canonicalize(gm.join(".gemini")).unwrap()
            );
        }
        std::env::set_var("CODEX_HOME", "relative/not/used");
        assert!(
            found(Agent::Codex).is_none() || Agent::Codex.usual().unwrap().0.is_dir(),
            "a relative CODEX_HOME is ignored"
        );
        std::env::remove_var("CODEX_HOME");
        std::env::remove_var("GEMINI_CLI_HOME");
        let _ = std::fs::remove_dir_all(t);
    }

    #[test]
    fn a_chosen_folder_must_be_that_agents() {
        let t = std::env::temp_dir().join(format!("ds-agentdir-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&t);
        let plain = t.join("stuff");
        std::fs::create_dir_all(&plain).unwrap();
        assert!(
            check_dir(Agent::Codex, &plain, &[]).is_err(),
            "no config.toml and not named .codex"
        );
        std::fs::write(plain.join("config.toml"), "").unwrap();
        assert!(check_dir(Agent::Codex, &plain, &[]).is_ok(), "holds config.toml");
        assert!(
            check_dir(Agent::Gemini, &plain, &[]).is_err(),
            "Codex's folder is not Gemini's"
        );
        let named = t.join(".gemini");
        std::fs::create_dir_all(&named).unwrap();
        assert!(check_dir(Agent::Gemini, &named, &[]).is_ok(), "usual name");
        assert!(
            check_dir(Agent::Gemini, &named, std::slice::from_ref(&t)).is_err(),
            "inside a system folder"
        );
        assert!(
            check_dir(Agent::Codex, &plain.join("config.toml"), &[]).is_err(),
            "a file is not a folder"
        );
        let _ = std::fs::remove_dir_all(&t);
    }
}

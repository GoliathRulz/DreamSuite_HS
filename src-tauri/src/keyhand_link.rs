//! CONNECTION LIGHTS: which AI is connected to this PC right now, and in which Mission folder it works.
//! Each --mcp copy an AI starts has a random link number; it tells the running app when it opens, every minute while
//! it lives (a heartbeat) and when its AI closes it. The app keeps the live links in memory and writes each change as
//! one event row (connected, closed, lost, back, failed) with a reason from a fixed list. A link whose heartbeat stops
//! while the app runs is lost; a closed AI, a shut-down PC or a locked app is normal and never counts as a drop. The
//! rows hold no message text, key, code or folder path: only the AI's row id, the event, the reason and the Mission's
//! name, so they can go to the web Admin as they are.
//! Flow: keyhand_bridge.rs (the --mcp copy sends link_open, link_beat, link_close), commands/keys_and_views.rs
//! (key_request records them and checks the Mission), commands/admin_team.rs (agent_lights for the window).
//! Works with: ui/app-security.js and ui/missions.js (the lights), commands/devices.rs (sends the rows to the Admin).

use super::*;

/// The event rows, one JSON object a line, in the app's data folder.
pub const LINK_FILE: &str = "agent-links.jsonl";
/// How often a live --mcp copy says it is still there.
pub const BEAT_EVERY: Duration = Duration::from_secs(60);
/// Retry a broken local connection promptly without replaying a tool request.
pub fn beat_delay(connected: bool) -> Duration {
    if connected {
        BEAT_EVERY
    } else {
        Duration::from_secs(5)
    }
}
/// Seconds without a heartbeat after which a link counts as lost (two missed beats and a margin).
pub const LOST_AFTER: u64 = 150;
/// Most event rows kept on this PC; past it the oldest are cut to EVENTS_KEEP in one rewrite.
pub const EVENTS_MAX: usize = 5000;
/// Rows kept after a cut.
pub const EVENTS_KEEP: usize = 4000;
/// Most rows waiting to go to the web Admin; past it the oldest waiting rows are dropped (the file keeps them).
pub const OUTBOX_MAX: usize = 500;
/// The events a row may hold.
pub const EVENTS: [&str; 5] = ["connected", "closed", "lost", "back", "failed"];
/// The reasons a row may hold; an empty reason is allowed.
pub const REASONS: [&str; 9] = [
    "app_closed",
    "locked",
    "vault_closed",
    "old_kit",
    "bad_setting",
    "check_failed",
    "wrong_project",
    "unlisted",
    "no_answer",
];
/// The AI row ids a link may name (agentcfg.rs ids, plus "other" for a program DreamSuite does not know).
pub const AGENT_IDS: [&str; 7] = [
    "claude",
    "claudecode",
    "codex",
    "gemini",
    "antigravity",
    "lmstudio",
    "other",
];

/// One change in an AI's connection. No path, key, code or message text, ever.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Event {
    pub at: u64,
    pub agent: String,
    pub event: String,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub mission: String,
}

impl Event {
    /// A row from fixed words only: an unknown agent becomes "other", an unknown reason becomes empty, and the Mission
    /// name is cut to 80 plain characters.
    pub fn new(at: u64, agent: &str, event: &'static str, reason: &str, mission: &str) -> Event {
        Event {
            at,
            agent: AGENT_IDS.iter().find(|a| **a == agent).unwrap_or(&"other").to_string(),
            event: event.to_string(),
            reason: REASONS
                .iter()
                .find(|r| **r == reason)
                .map(|r| r.to_string())
                .unwrap_or_default(),
            mission: mission.chars().filter(|c| !c.is_control()).take(80).collect(),
        }
    }
}

/// The names the app writes in the request log for the person at the PC, never an AI: left out of AI reports.
pub const PEOPLE: [&str; 4] = ["you", "owner", "the owner", ""];

/// Whether a request log name is the person at the PC rather than an AI.
pub fn is_person(agent: &str) -> bool {
    PEOPLE.contains(&agent.trim().to_lowercase().as_str())
}

/// The program a Windows link handler runs, from `reg query` output for its shell\open\command default value: the
/// first quoted path, or the first word. None when the output has no value line.
pub fn handler_exe(reg: &str) -> Option<String> {
    let line = reg
        .lines()
        .find(|l| l.contains("REG_SZ") || l.contains("REG_EXPAND_SZ"))?;
    let v = line
        .split_once("REG_EXPAND_SZ")
        .or_else(|| line.split_once("REG_SZ"))?
        .1
        .trim();
    let exe = match v.strip_prefix('"') {
        Some(r) => r.split('"').next()?,
        None => v.split_whitespace().next()?,
    };
    (!exe.is_empty()).then(|| exe.to_string())
}

/// The AI row id for the name an MCP client gives (clientInfo.name): the same mapping as the window's rowOf.
pub fn agent_id(client: &str) -> &'static str {
    let c = client.to_lowercase();
    if c.contains("claude-code") || c.contains("claude code") || c.contains("claudecode") {
        "claudecode"
    } else if c.contains("codex") {
        "codex"
    } else if c.contains("antigravity") {
        "antigravity"
    } else if c.contains("gemini") {
        "gemini"
    } else if c.contains("lm") && c.contains("studio") {
        "lmstudio"
    } else if c.contains("claude") {
        "claude"
    } else {
        "other"
    }
}

/// One live link: which AI, the folder it said it works in (None when it did not say), its last heartbeat and
/// whether it is counted lost.
#[derive(Clone, Debug)]
pub struct Live {
    pub agent: String,
    pub folder: Option<PathBuf>,
    pub opened: u64,
    pub last: u64,
    pub lost: bool,
}

/// The live links, the rows still to send to the web Admin and how far the AI requests were sent.
#[derive(Default)]
pub struct Links {
    pub live: std::collections::HashMap<u64, Live>,
    pub outbox: Vec<Event>,
    /// The newest AI request time already sent to the web Admin (0 after a start: the Admin drops repeats).
    pub uses_at: u64,
}

impl Links {
    /// A link opens, or a heartbeat comes from a link this app run has not seen (the app started after the AI):
    /// connected. A heartbeat from a lost link: back. Else it only refreshes the time.
    pub fn beat(&mut self, id: u64, agent: &str, folder: Option<PathBuf>, now: u64) -> Option<&'static str> {
        match self.live.get_mut(&id) {
            Some(l) => {
                l.last = now;
                if folder.is_some() {
                    l.folder = folder;
                }
                if l.lost {
                    l.lost = false;
                    return Some("back");
                }
                None
            }
            None => {
                if self.live.len() >= 64 {
                    return None;
                }
                self.live.insert(
                    id,
                    Live {
                        agent: agent.to_string(),
                        folder,
                        opened: now,
                        last: now,
                        lost: false,
                    },
                );
                Some("connected")
            }
        }
    }

    /// The AI closed its --mcp copy (it quit, or its chat ended): closed, a normal end, not a drop.
    pub fn close(&mut self, id: u64) -> Option<Live> {
        self.live.remove(&id)
    }

    /// Links whose heartbeat stopped: marked lost once each, returned so each gets one row.
    pub fn sweep(&mut self, now: u64) -> Vec<Live> {
        let mut out = vec![];
        for l in self.live.values_mut() {
            if !l.lost && now.saturating_sub(l.last) > LOST_AFTER {
                l.lost = true;
                out.push(l.clone());
            }
        }
        // A link lost for a day is forgotten; if it beats again it is counted connected anew.
        self.live.retain(|_, l| now.saturating_sub(l.last) < 86_400);
        out
    }

    /// The computer was asleep (the sweep's own clock jumped): every live link's time is set to now, so sleep is
    /// never counted as a drop. A link that does not beat again after waking is lost as usual.
    pub fn woke(&mut self, now: u64) {
        for l in self.live.values_mut() {
            if !l.lost {
                l.last = now;
            }
        }
    }

    /// The live (not lost) links of one AI.
    pub fn of(&self, agent: &str) -> Vec<&Live> {
        self.live.values().filter(|l| l.agent == agent && !l.lost).collect()
    }

    /// Queues a row for the web Admin, dropping the oldest past OUTBOX_MAX.
    pub fn send(&mut self, e: Event) {
        self.outbox.push(e);
        if self.outbox.len() > OUTBOX_MAX {
            let n = self.outbox.len() - OUTBOX_MAX;
            self.outbox.drain(..n);
        }
    }
}

/// Keep one verified append position, even if callers rotate between several logs.
struct Position {
    path: PathBuf,
    len: u64,
    modified: std::time::SystemTime,
    count: usize,
}
/// Serialize writers and forget the count after rotation or an external write.
static POSITION: std::sync::Mutex<Option<Position>> = std::sync::Mutex::new(None);
/// Limit recovery work even after external file corruption.
const MAX: u64 = 16 * 1024 * 1024;
/// Bound reads of a damaged or externally enlarged event file.
fn tail(file: &Path) -> std::io::Result<(String, bool)> {
    use std::io::{Read, Seek, SeekFrom};

    let mut f = std::fs::File::open(file)?;
    let offset = f.metadata()?.len().saturating_sub(MAX);
    f.seek(SeekFrom::Start(offset))?;
    let mut text = String::new();
    let mut input = std::io::BufReader::new(f.take(MAX));
    if offset > 0 {
        std::io::BufRead::skip_until(&mut input, b'\n')?;
    }
    input.read_to_string(&mut text)?;
    Ok((text, offset > 0))
}

/// Adds one row and rotates at the original count without scanning the file on each append.
pub fn record(file: &Path, e: &Event) {
    let Ok(mut line) = serde_json::to_vec(e) else { return };
    line.push(b'\n');
    let Ok(mut cache) = POSITION.lock() else { return };
    let previous = cache.take();
    let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .append(true)
        .open(file)
    else {
        return;
    };
    let Ok(before) = f.metadata() else { return };
    let known =
        previous.filter(|p| p.path == file && p.len == before.len() && Some(p.modified) == before.modified().ok());
    if known.is_none() && crate::journal::separator(&mut f).unwrap_or(true) {
        line.insert(0, b'\n');
    }
    if f.write_all(&line).is_err() {
        return;
    }
    drop(f);
    let mut count = known.map_or(EVENTS_MAX + 1, |p| p.count + 1);
    let mut expected = before.len() + line.len() as u64;
    if count > EVENTS_MAX {
        let Ok((text, large)) = tail(file) else { return };
        count = text.lines().count();
        if count > EVENTS_MAX || large {
            let keep = text
                .rsplit_terminator('\n')
                .take(EVENTS_KEEP)
                .map(|s| s.len() + 1)
                .sum::<usize>();
            let Some(last) = text.get(text.len().saturating_sub(keep)..) else {
                return;
            };
            if std::fs::write(file, last).is_err() {
                return;
            }
            expected = last.len() as u64;
            count = last.lines().count();
        }
    }
    let Ok(meta) = std::fs::metadata(file) else { return };
    if meta.len() != expected {
        return;
    }
    if let Ok(modified) = meta.modified() {
        *cache = Some(Position {
            path: file.to_owned(),
            len: expected,
            modified,
            count,
        });
    }
}

/// Read from newest to oldest and parse only enough valid rows to fill the request.
pub fn read(file: &Path, limit: usize) -> Vec<Event> {
    crate::journal::recent(file, limit, MAX)
}

/// The folder an AI says it works in, from what the --mcp copy sent: an absolute path of at most 1024 characters
/// with no control characters, else None.
pub fn folder_from(s: &str) -> Option<PathBuf> {
    if s.is_empty() || s.chars().count() > 1024 || s.chars().any(|c| c.is_control()) {
        return None;
    }
    let p = PathBuf::from(s);
    if p.is_absolute() {
        Some(p)
    } else {
        None
    }
}

/// Whether a folder is inside a Mission folder (or is it). Compared on cleaned paths, case-blind on Windows.
pub fn inside(folder: &Path, mission: &Path) -> bool {
    let norm = |p: &Path| -> String {
        let s = dunce::simplified(p).to_string_lossy().replace('\\', "/");
        let s = s.trim_end_matches('/').to_string();
        if cfg!(windows) {
            s.to_lowercase()
        } else {
            s
        }
    };
    let (f, m) = (norm(folder), norm(mission));
    !m.is_empty() && (f == m || f.starts_with(&(m + "/")))
}

/// The light for one AI on one Mission: "green" when a live link works in that Mission's folder, "yellow" when it is
/// set up (its settings hold dreamsuite-keys) but no live link is in that folder, "grey" when it is not set up.
pub fn light(set_up: bool, live: &[&Live], mission: Option<&Path>) -> &'static str {
    if !set_up {
        return "grey";
    }
    let here = live.iter().any(|l| match (mission, &l.folder) {
        (Some(m), Some(f)) => inside(f, m),
        (None, _) => true,
        _ => false,
    });
    if here {
        "green"
    } else {
        "yellow"
    }
}

// ===== the --mcp copy's side =====
/// This --mcp copy's link number, picked once at random.
pub fn link_number() -> u64 {
    static N: std::sync::OnceLock<u64> = std::sync::OnceLock::new();
    *N.get_or_init(|| {
        let mut b = [0u8; 8];
        let _ = getrandom::fill(&mut b);
        u64::from_le_bytes(b) | 1
    })
}

/// The folder this --mcp copy works in: Claude Code sets CLAUDE_PROJECT_DIR in the environment of the MCP servers it
/// starts (code.claude.com/docs/en/mcp-configuration); another AI's folder comes from MCP roots when its client
/// offers them, else it is not known.
pub fn own_folder() -> String {
    std::env::var("CLAUDE_PROJECT_DIR").unwrap_or_default()
}

/// The folder from an MCP roots/list answer: the first file:// root, as a path, else empty.
pub fn root_folder(answer: &serde_json::Value) -> String {
    let Some(uri) = answer.pointer("/result/roots/0/uri").and_then(|u| u.as_str()) else {
        return String::new();
    };
    let Some(rest) = uri.strip_prefix("file://") else {
        return String::new();
    };
    let decoded = pct_decode(rest);
    // file:///C:/x on Windows: drop the slash before the drive letter.
    let b = decoded.as_bytes();
    if b.len() > 2 && b[0] == b'/' && b[2] == b':' {
        decoded[1..].to_string()
    } else {
        decoded
    }
}

/// Percent decoding for a file URI path; a broken escape is kept as written.
fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3])
                .ok()
                .and_then(|h| u8::from_str_radix(h, 16).ok())
            {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

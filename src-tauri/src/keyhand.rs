//! AGENT KEY HANDOFF. An agent (Claude Code, Codex, LM Studio) starts this app with `--mcp` from its own config. That
//! copy speaks MCP on stdin/stdout with two tools, list_key_actions and run_key_action(action), and passes each request
//! to the running app over 127.0.0.1 with the per-start token the app wrote in its own data folder. The agent names an
//! action from the fixed list below and sends nothing else: no key, no command, no path, no address, no flag.
//!
//! In the app: the screen lock and a closed vault refuse at once; the user confirms in the window (an authenticator
//! code each time, or for the session-kind actions a 30-minute approval for that agent); the vault opens one key in
//! this process; the action runs (a fixed program and arguments with the key in that one child's environment, or one
//! fixed HTTPS call); everything the agent gets back is scrubbed of the key and key-shaped text; and one row goes to
//! the append-only audit log, shown on the Security tab. Three refusals in a row pause that agent until the user
//! resumes it.
//! Flow: an agent calls the MCP bridge (mcp_main), which asks the running app over a local socket; the app shows the
//! ask, the owner allows it (with a code where needed), and run_action borrows the one key for that one action and
//! audits it.
//! Works with: lib.rs (key_* commands and the ask window), vault.rs (keys), agentcfg.rs (agent connections).
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// The app's identifier (its data folder name), the bridge file agents read, and the append-only audit log.
pub const IDENTIFIER: &str = "io.github.goliathrulz.dreamsuite";
pub const BRIDGE_FILE: &str = "agent-bridge.json";
pub const AUDIT_FILE: &str = "key-audit.jsonl";
/// How long a session approval lasts, and how long an agent waits for the user before the request is refused.
pub const SESSION: Duration = Duration::from_secs(30 * 60);
pub const ASK_WAIT: Duration = Duration::from_secs(5 * 60);
/// How long one action may run.
const RUN_LIMIT: Duration = Duration::from_secs(15 * 60);
const OUT_CAP: usize = 64 * 1024;
const PAUSE_AFTER: u32 = 3;

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Confirm {
    Session,
    Code,
}

#[derive(Serialize, Clone, Copy, Debug)]
pub struct Action {
    pub id: &'static str,
    pub title: &'static str,
    pub key: &'static str,
    pub confirm: Confirm,
    pub what: &'static str,
}

/// The fixed list. Adding one takes a new app release, never a request.
pub const ACTIONS: [Action; 7] = [
    Action { id: "report_run", title: "Report a run to your Admin", key: "HARNESS_KEY", confirm: Confirm::Session,
        what: "Runs your project's precheck (harness/bin/precheck.mjs) and sends the run to the Admin running in this app, at 127.0.0.1." },
    Action { id: "push_branch", title: "Push a branch to GitHub", key: "GITHUB_TOKEN", confirm: Confirm::Code,
        what: "git push of the project's current branch to its github.com repository, through a one-time credential helper. main, master, the default branch and protected branches are refused." },
    Action { id: "open_pull_request", title: "Open a pull request", key: "GITHUB_TOKEN", confirm: Confirm::Session,
        what: "One GitHub API call: a pull request from the current branch into the default branch of the project's own repository, titled with the last commit's subject." },
    Action { id: "deploy_render", title: "Deploy to Render", key: "RENDER_DEPLOY_HOOK", confirm: Confirm::Code,
        what: "One HTTPS call to the Render deploy hook saved in the vault (it must start https://api.render.com/deploy/)." },
    Action { id: "send_test_email", title: "Send a test email", key: "RESEND_API_KEY", confirm: Confirm::Code,
        what: "One Resend API call: a short test email from and to the addresses saved in Security, Agent keys." },
    Action { id: "deploy_azure", title: "Deploy to Azure", key: "GITHUB_TOKEN", confirm: Confirm::Code,
        what: "Two GitHub API calls on the project's own repository: read its latest release, then start its .github/workflows/deploy-azure.yml for that release on the default branch. Azure is reached only by that workflow, signed in with GitHub's OpenID Connect token; no Azure key is on this PC." },
    Action { id: "deploy_aws", title: "Deploy to AWS", key: "GITHUB_TOKEN", confirm: Confirm::Code,
        what: "Two GitHub API calls on the project's own repository: read its latest release, then start its .github/workflows/deploy-aws.yml for that release on the default branch. AWS is reached only by that workflow, signed in with GitHub's OpenID Connect token; no AWS key is on this PC." },
];

/// PHONE APPROVALS. The actions an approval relayed through the agent may cover: none that reach live users (deploys,
/// emails stay at the computer). Off until the owner turns it on in the app with a code.
pub const RELAYABLE: [&str; 3] = ["push_branch", "open_pull_request", "report_run"];

/// Finds one of the fixed agent actions by its id.
pub fn action(id: &str) -> Option<&'static Action> {
    ACTIONS.iter().find(|a| a.id == id)
}

/// A NEW MISSION ASKED FOR BY AN AGENT. Not a key action: it is not in ACTIONS, so list_key_actions and run_key_action
/// never offer it; the agent asks with request_mission. It always needs a code, typed in the app or (phone approvals
/// on) relayed through the agent for its request number.
pub const MISSION: Action = Action { id: "create_mission", title: "Make a new Mission", key: "", confirm: Confirm::Code,
    what: "Makes a new Mission folder in your workspace with the name, purpose and kind below, and picks it. It touches no other Mission and uses no key." };

/// Finds any action an ask can name: a key action, or the new Mission ask.
pub fn any_action(id: &str) -> Option<&'static Action> {
    if id == MISSION.id {
        Some(&MISSION)
    } else {
        action(id)
    }
}

/// The kinds of Mission an agent may ask for: blank or one of the starter missions compiled into the app.
pub fn mission_kinds() -> Vec<&'static str> {
    let mut v = vec!["blank"];
    v.extend(crate::starters_gen::STARTERS.iter().map(|(k, _)| *k));
    v
}

/// What an agent asked for in a new Mission, checked: a name of 1 to 60 characters, a purpose of at most 300, no
/// control characters, and a kind from mission_kinds. Returns the canonical text kept as the ask's scope.
pub fn mission_scope(name: &str, purpose: &str, kind: &str) -> Result<String, String> {
    let (name, purpose) = (name.trim(), purpose.trim());
    let n = name.chars().count();
    if n == 0 || n > 60 {
        return Err("the Mission name must be 1 to 60 characters".into());
    }
    if purpose.chars().count() > 300 {
        return Err("the purpose must be at most 300 characters".into());
    }
    if name.chars().chain(purpose.chars()).any(|c| c.is_control()) {
        return Err("the name and purpose may not hold control characters".into());
    }
    if !mission_kinds().contains(&kind) {
        return Err(format!("the kind must be one of {}", mission_kinds().join(", ")));
    }
    serde_json::to_string(&serde_json::json!({ "name": name, "purpose": purpose, "kind": kind }))
        .map_err(|e| e.to_string())
}

/// Reads back a checked Mission scope: (name, purpose, kind).
pub fn mission_parts(scope: &str) -> Result<(String, String, String), String> {
    let v: serde_json::Value =
        serde_json::from_str(scope).map_err(|_| "the Mission request could not be read".to_string())?;
    let g = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    let (n, p, k) = (g("name"), g("purpose"), g("kind"));
    mission_scope(&n, &p, &k)?;
    Ok((n, p, k))
}

/// An agent's name as it gave it (MCP clientInfo): shown to the user, never trusted for anything else.
pub fn agent_name(s: &str) -> String {
    let t: String = s
        .chars()
        .filter(|c| c.is_alphanumeric() || " -_.".contains(*c))
        .take(40)
        .collect();
    let t = t.trim().to_string();
    if t.is_empty() {
        "an agent".into()
    } else {
        t
    }
}

// ===== the Team board for agents (Ask an agent) =====
/// The item types an agent may post to the owner, and the statuses it may set on an item sent to it.
pub const BOARD_TYPES: [&str; 6] = ["question", "decision", "review", "handoff", "work", "dependency"];
pub const BOARD_STATUSES: [&str; 4] = ["acknowledged", "working", "ready", "resolved"];

/// The board party for an agent, from the name its client gave (MCP clientInfo). It is a label, not proof: any program
/// on this computer can give any name, so a party only ever reads and writes Team board messages.
pub fn board_party(name: &str) -> String {
    let n = name.to_ascii_lowercase();
    let known = [
        ("claude-code", "claude-code"),
        ("claude code", "claude-code"),
        ("codex", "codex"),
        ("antigravity", "antigravity"),
        ("agy", "antigravity"),
        ("gemini", "gemini"),
        ("lm studio", "lm-studio"),
        ("lmstudio", "lm-studio"),
        ("lm-studio", "lm-studio"),
        ("claude", "claude"),
    ];
    if let Some((_, p)) = known.iter().find(|(k, _)| n.contains(k)) {
        return p.to_string();
    }
    let t: String = n
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .chars()
        .take(20)
        .collect();
    if t.len() >= 2 && t.starts_with(|c: char| c.is_ascii_lowercase()) && t != "owner" && t != "line" {
        t
    } else {
        "agent".into()
    }
}

/// Text an agent sends to the board: no control characters except new lines, and at most `max` characters.
fn board_text(t: &str, max: usize) -> Result<String, String> {
    let t = t.trim();
    if t.chars().count() > max {
        return Err(format!("keep it to {max} characters"));
    }
    if t.chars().any(|c| c.is_control() && c != '\n' && c != '\t') {
        return Err("no control characters".into());
    }
    Ok(t.to_string())
}

/// Checks an agent's reply (item id, words, status) and returns it as one canonical JSON text for the bridge.
pub fn reply_scope(id: &str, words: &str, status: &str) -> Result<String, String> {
    if !(id.len() == 13 && id.starts_with('t') && id[1..].bytes().all(|b| b.is_ascii_hexdigit())) {
        return Err("give the message id check_messages showed (t and 12 letters or digits)".into());
    }
    let words = board_text(words, 3000)?;
    if !status.is_empty() && !BOARD_STATUSES.contains(&status) {
        return Err(format!("status is one of {}", BOARD_STATUSES.join(", ")));
    }
    if words.is_empty() && status.is_empty() {
        return Err("send words, a status, or both".into());
    }
    Ok(serde_json::json!({ "id": id, "words": words, "status": status }).to_string())
}

/// Checks an agent's new message to the owner (title, body, type, tier) and returns it as canonical JSON.
pub fn post_scope(title: &str, body: &str, kind: &str, tier: u64) -> Result<String, String> {
    let title = board_text(title, 140)?;
    if title.is_empty() {
        return Err("give a short title".into());
    }
    let body = board_text(body, 3000)?;
    if !BOARD_TYPES.contains(&kind) {
        return Err(format!("type is one of {}", BOARD_TYPES.join(", ")));
    }
    if !(1..=3).contains(&tier) {
        return Err("tier is 1 (emergency), 2 (break and fix) or 3 (enhancement)".into());
    }
    Ok(serde_json::json!({ "title": title, "body": body, "type": kind, "tier": tier }).to_string())
}

/// The current time in seconds since 1970, for audit rows.
fn now_s() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

// ===== the audit log: one JSON line a request, appended, never rewritten =====
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Row {
    pub at: u64,
    pub agent: String,
    pub action: String,
    pub outcome: String,
    pub detail: String,
    /// The Mission on board when it was asked, by name (empty in rows from before it was kept).
    #[serde(default)]
    pub mission: String,
}

/// Appends one row to the audit log file, never rewriting older rows.
pub fn audit(file: &Path, row: &Row) {
    if let Ok(line) = serde_json::to_string(row) {
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(file) {
            let _ = f.write_all(format!("{line}\n").as_bytes());
        }
    }
}

/// The newest rows first, at most `limit`.
pub fn audit_read(file: &Path, limit: usize) -> Vec<Row> {
    let text = std::fs::read_to_string(file).unwrap_or_default();
    let mut rows: Vec<Row> = text.lines().filter_map(|l| serde_json::from_str(l).ok()).collect();
    rows.reverse();
    rows.truncate(limit);
    rows
}

// ===== the approvals =====
#[derive(Serialize, Clone, Debug)]
pub struct Ask {
    pub id: u64,
    pub agent: String,
    pub action: String,
    pub title: String,
    pub key: String,
    pub confirm: Confirm,
    pub what: String,
    pub at: u64,
    #[serde(default)]
    pub relay: bool,
    #[serde(default)]
    pub scope: String,
}

pub enum Answer {
    Yes,
    No(String),
}

/// An exact local grant. Its random handle changes on renewal, so a stale view cannot revoke a newer grant.
#[derive(Serialize, Clone)]
pub struct Grant {
    pub id: String,
    pub agent: String,
    pub action: String,
    pub remaining: u64,
}

/// The device uses monotonic time even if its wall clock changes.
struct Window {
    start: Instant,
    id: String,
}

#[derive(Default)]
pub struct Gate {
    next: u64,
    pub asks: Vec<Ask>,
    waiting: HashMap<u64, mpsc::Sender<Answer>>,
    sessions: HashMap<(String, String), Window>,
    refusals: HashMap<String, u32>,
    pub paused: Vec<String>,
}

impl Gate {
    /// Whether there is any non-data grant. Never used alone to authorize an action.
    #[cfg(test)]
    pub fn session_ok(&self, agent: &str) -> bool {
        self.permits(agent, "open_pull_request") || self.permits(agent, "report_run")
    }
    /// Check both the actual client name and the requested action.
    pub fn permits(&self, agent: &str, action: &str) -> bool {
        self.sessions
            .get(&(agent.to_owned(), action.to_owned()))
            .is_some_and(|w| w.start.elapsed() < SESSION)
    }
    /// Data access is independent of run reporting and pull requests.
    pub fn data_ok(&self, agent: &str) -> bool {
        self.permits(agent, "data_query")
    }
    /// Currently usable grants, with a stable ordering for keyboard navigation.
    pub fn grants(&self) -> Vec<Grant> {
        let mut rows: Vec<_> = self
            .sessions
            .iter()
            .filter_map(|((agent, action), w)| {
                let left = SESSION.checked_sub(w.start.elapsed())?;
                (!left.is_zero()).then(|| Grant {
                    id: w.id.clone(),
                    agent: agent.clone(),
                    action: action.clone(),
                    remaining: left.as_secs().max(1),
                })
            })
            .collect();
        rows.sort_by(|a, b| (&a.agent, &a.action).cmp(&(&b.agent, &b.action)));
        rows
    }
    /// Remove only the reviewed grants. A stale handle cannot cancel a replacement.
    pub fn revoke(&mut self, ids: &[String]) -> Vec<Grant> {
        let rows: Vec<_> = self.grants().into_iter().filter(|g| ids.contains(&g.id)).collect();
        for g in &rows {
            self.sessions.remove(&(g.agent.clone(), g.action.clone()));
        }
        rows
    }
    /// Records a new ask from an agent and returns its id and the channel its answer comes on.
    pub fn open_ask(&mut self, agent: &str, a: &Action) -> (u64, mpsc::Receiver<Answer>) {
        self.next += 1;
        let (tx, rx) = mpsc::channel();
        self.asks.push(Ask {
            id: self.next,
            agent: agent.into(),
            action: a.id.into(),
            title: a.title.into(),
            key: a.key.into(),
            confirm: a.confirm,
            what: a.what.into(),
            at: now_s(),
            relay: false,
            scope: String::new(),
        });
        self.waiting.insert(self.next, tx);
        (self.next, rx)
    }
    /// Puts the details an ask covers on its card (what it will do) and keeps its scope, for the new Mission ask.
    pub fn set_detail(&mut self, id: u64, what: &str, scope: &str) {
        if let Some(a) = self.asks.iter_mut().find(|a| a.id == id) {
            a.what = what.into();
            a.scope = scope.into();
        }
    }
    /// Records an ask that waits for a code relayed through the agent (no waiter: the agent comes back with the code).
    /// `scope` is what the request covers (mission folder and branch), checked again before it runs.
    pub fn open_relay(&mut self, agent: &str, a: &Action, scope: &str) -> u64 {
        self.next += 1;
        self.asks.push(Ask {
            id: self.next,
            agent: agent.into(),
            action: a.id.into(),
            title: a.title.into(),
            key: a.key.into(),
            confirm: a.confirm,
            what: a.what.into(),
            at: now_s(),
            relay: true,
            scope: scope.into(),
        });
        self.next
    }
    /// Takes a relayed ask for its code: it must be waiting, a relayed one, this agent's, and under 5 minutes old.
    /// It is removed either way, so one request takes one try with a code and never a second.
    pub fn take_relay(&mut self, id: u64, agent: &str) -> Result<Ask, String> {
        let ask = self
            .asks
            .iter()
            .find(|a| a.id == id && a.relay)
            .cloned()
            .ok_or("that request is not waiting for a code (it was answered, refused or never made)")?;
        self.asks.retain(|a| a.id != id);
        if ask.agent != agent {
            return Err("that request belongs to another agent".into());
        }
        if now_s().saturating_sub(ask.at) > ASK_WAIT.as_secs() {
            return Err("that request waited more than 5 minutes; ask again".into());
        }
        Ok(ask)
    }
    /// Counts a refused relay (wrong code, declined card) like a refusal at the computer: the third in a row pauses.
    pub fn refused(&mut self, agent: &str) {
        let n = self.refusals.entry(agent.to_string()).or_insert(0);
        *n += 1;
        if *n >= PAUSE_AFTER && !self.paused.contains(&agent.to_string()) {
            self.paused.push(agent.to_string());
            self.sessions.retain(|(name, _), _| name != agent);
        }
    }
    /// A relayed approval that passed clears the agent's refusals.
    pub fn passed(&mut self, agent: &str) {
        self.refusals.remove(agent);
    }
    /// Forgets an ask once it is answered or timed out.
    pub fn drop_ask(&mut self, id: u64) {
        self.asks.retain(|a| a.id != id);
        self.waiting.remove(&id);
    }
    /// The user's answer. A yes clears the agent's refusals; the third no in a row pauses it.
    pub fn answer(&mut self, id: u64, yes: bool, session: bool) -> Result<(), String> {
        let ask = self
            .asks
            .iter()
            .find(|a| a.id == id)
            .cloned()
            .ok_or("that request is no longer waiting")?;
        if ask.relay && yes {
            return Err(
                "this request waits for the code typed in the agent's chat; you can only refuse it here".into(),
            );
        }
        let mut handle = [0u8; 16];
        if yes && session && ask.confirm == Confirm::Session {
            getrandom::fill(&mut handle).map_err(|_| "could not identify this grant")?;
        }
        let tx = self.waiting.remove(&id);
        self.asks.retain(|a| a.id != id);
        if yes {
            self.refusals.remove(&ask.agent);
            if session && ask.confirm == Confirm::Session {
                self.sessions.retain(|_, w| w.start.elapsed() < SESSION);
                self.sessions.insert(
                    (ask.agent.clone(), ask.action.clone()),
                    Window {
                        start: Instant::now(),
                        id: format!("{:032x}", u128::from_le_bytes(handle)),
                    },
                );
            }
            if let Some(tx) = tx {
                let _ = tx.send(Answer::Yes);
            }
        } else {
            let n = self.refusals.entry(ask.agent.clone()).or_insert(0);
            *n += 1;
            if *n >= PAUSE_AFTER && !self.paused.contains(&ask.agent) {
                self.paused.push(ask.agent.clone());
                self.sessions.retain(|(name, _), _| name != &ask.agent);
            }
            if let Some(tx) = tx {
                let _ = tx.send(Answer::No("you refused it".into()));
            }
        }
        Ok(())
    }
    /// Lets a paused agent ask again and clears its refusal count.
    pub fn resume(&mut self, agent: &str) {
        self.paused.retain(|a| a != agent);
        self.refusals.remove(agent);
    }
    /// The screen locked or the vault closed: every waiting request is refused and every session ends.
    pub fn close_all(&mut self, why: &str) {
        for (_, tx) in self.waiting.drain() {
            let _ = tx.send(Answer::No(why.into()));
        }
        self.asks.clear();
        self.sessions.clear();
    }
}

// ===== the scrubber =====
/// Everything an agent gets back: the key itself, any vault key's value, and key-shaped text replaced.
pub fn scrub(text: &str, secrets: &[String]) -> String {
    let mut s = text.to_string();
    for v in secrets.iter().filter(|v| v.len() >= 6) {
        s = s.replace(v.as_str(), "[key removed]");
    }
    s.lines()
        .map(|l| {
            if crate::security::shapes_in(l, &[]).is_empty() {
                l.to_string()
            } else {
                "[a line with key-shaped text was removed]".to_string()
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

// ===== the project and its GitHub repository =====
/// "owner/repo" from a github.com remote (https or ssh), else None. Only letters, digits, - _ . are kept as valid.
pub fn github_repo(url: &str) -> Option<(String, String)> {
    let u = url.trim();
    let rest = u
        .strip_prefix("https://github.com/")
        .or_else(|| u.strip_prefix("git@github.com:"))
        .or_else(|| u.strip_prefix("ssh://git@github.com/"))?;
    let rest = rest.trim_end_matches('/').trim_end_matches(".git");
    let (o, r) = rest.split_once('/')?;
    let ok = |x: &str| {
        !x.is_empty()
            && x.len() <= 100
            && x.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
            && !x.starts_with('.')
    };
    if ok(o) && ok(r) {
        Some((o.into(), r.into()))
    } else {
        None
    }
}

/// A branch name git and GitHub both accept, with nothing a command line could read as a flag.
pub fn branch_ok(b: &str) -> bool {
    !b.is_empty()
        && b.len() <= 200
        && !b.starts_with('-')
        && !b.starts_with('/')
        && !b.ends_with('/')
        && !b.ends_with(".lock")
        && !b.contains("..")
        && b.chars().all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c))
}

/// WHO'S ON WHAT (1.4.0): the branch open in a project, how many commits are on no remote yet, and whether the branch
/// is on GitHub (origin). Only names and counts: no code, no file names, no commit text. None when HEAD is not on a
/// branch git or DreamSuite accepts.
pub fn branch_report(project: &Path) -> Option<(String, u32, bool)> {
    let b = git(project, &["symbolic-ref", "--short", "HEAD"]).ok()?;
    if !branch_ok(&b) || b.len() > 120 {
        return None;
    }
    let ahead: u32 = git(project, &["rev-list", "--count", "HEAD", "--not", "--remotes"])
        .ok()?
        .parse()
        .ok()?;
    let pushed = git(
        project,
        &["rev-parse", "--verify", "--quiet", &format!("refs/remotes/origin/{b}")],
    )
    .is_ok();
    Some((b, ahead, pushed))
}

/// True when the project has changes git has not committed (or git cannot tell), for the Bin's refusal.
pub fn dirty(project: &Path) -> bool {
    git(project, &["status", "--porcelain"])
        .map(|o| !o.is_empty())
        .unwrap_or(true)
}

/// MISSION BRIEF (1.4.0): checks an agent's suggested brief (1 to 20,000 characters, line breaks kept) and its short
/// note, and returns them as one canonical JSON text for the bridge. The web Admin checks again and refuses keys.
pub fn brief_scope(text: &str, note: &str) -> Result<String, String> {
    let text = board_text(text, 20000)?;
    if text.is_empty() {
        return Err("send the whole brief as you suggest it".into());
    }
    let note = board_text(note, 200)?;
    if note.contains('\n') {
        return Err("keep the note to one line".into());
    }
    Ok(serde_json::json!({ "text": text, "note": note }).to_string())
}

/// AI REVIEW (1.6.2): checks an agent's answer to one review ask (the ask id the web gave, 24 hex digits, and 1 to
/// 8,000 characters of plain text, no angle brackets) and returns them as one canonical JSON text for the bridge. The
/// web Admin checks again: the ask still waits, keys are refused and every sentence of a brief names its tickets.
pub fn review_scope(id: &str, text: &str) -> Result<String, String> {
    if !(id.len() == 24 && id.bytes().all(|b| b.is_ascii_hexdigit())) {
        return Err("give the ask id review_asks showed (24 letters and digits)".into());
    }
    let text = board_text(text, 8000)?;
    if text.is_empty() {
        return Err("send the answer's text".into());
    }
    if text.contains('<') || text.contains('>') {
        return Err("plain text only: no angle brackets".into());
    }
    Ok(serde_json::json!({ "id": id, "text": text }).to_string())
}

/// The most acceptance criteria a suggested story carries (the web's own limit).
pub const STORY_CRITERIA: usize = 20;

/// AGENT STORY DRAFTS (1.6.2): checks a suggested story (title up to 120 characters, the three "As a / I want / so
/// that" parts, details up to 4,000 and up to 20 acceptance criteria of 300) and returns it as one canonical JSON text.
/// Each one-line part is kept to one line; nothing may hold angle brackets. The web checks again and refuses keys.
pub fn story_scope(
    title: &str,
    as_a: &str,
    i_want: &str,
    so_that: &str,
    details: &str,
    criteria: &[String],
) -> Result<String, String> {
    let line = |t: &str, max: usize, what: &str| -> Result<String, String> {
        let t = board_text(t, max).map_err(|e| format!("{what}: {e}"))?;
        if t.contains('\n') || t.contains('<') || t.contains('>') {
            return Err(format!("{what}: one line of plain text"));
        }
        Ok(t)
    };
    let title = line(title, 120, "title")?;
    if title.is_empty() {
        return Err("a suggested story needs a title".into());
    }
    let details = board_text(details, 4000)?;
    if details.contains('<') || details.contains('>') {
        return Err("details: plain text only, no angle brackets".into());
    }
    if criteria.len() > STORY_CRITERIA {
        return Err(format!("up to {STORY_CRITERIA} acceptance criteria"));
    }
    let crit = criteria
        .iter()
        .map(|c| line(c, 300, "acceptance criterion"))
        .collect::<Result<Vec<_>, _>>()?
        .into_iter()
        .filter(|c| !c.is_empty())
        .collect::<Vec<_>>();
    Ok(serde_json::json!({
        "title": title,
        "as_a": line(as_a, 200, "\"As a\" part")?,
        "i_want": line(i_want, 500, "\"I want\" part")?,
        "so_that": line(so_that, 500, "\"so that\" part")?,
        "details": details,
        "criteria": crit,
    })
    .to_string())
}

/// True when an email address has a plain user@domain shape.
pub fn email_ok(e: &str) -> bool {
    let e = e.trim();
    let Some((l, d)) = e.split_once('@') else { return false };
    e.len() <= 254
        && !l.is_empty()
        && d.contains('.')
        && !d.starts_with('.')
        && !d.ends_with('.')
        && e.chars().all(|c| c.is_ascii_alphanumeric() || "@._+-".contains(c))
        && !e[1..].contains("@@")
        && e.matches('@').count() == 1
}

/// Runs git in the project folder with fixed arguments and returns its output.
fn git(project: &Path, args: &[&str]) -> Result<String, String> {
    let mut c = Command::new("git");
    c.args(args).current_dir(project);
    let r = run_child(c, &[], Duration::from_secs(30))?;
    if r.0 != 0 {
        return Err(format!("git {} failed: {}", args.first().unwrap_or(&""), r.1.trim()));
    }
    Ok(r.1.trim().to_string())
}

/// One child: its environment emptied except the plain variables a program needs, plus `env` for this run only.
/// Returns the exit code and stdout + stderr (capped), killed after `limit`.
pub fn run_child(c: Command, env: &[(&str, &str)], limit: Duration) -> Result<(i32, String), String> {
    run_child_as(c, env, limit, None)
}

/// As run_child, and with `kind` the job goes on Memory Guard's list: it may be paused (paused time does not count
/// against the limit) or ended, and it waits to start while memory is held.
pub fn run_child_as(
    mut c: Command,
    env: &[(&str, &str)],
    limit: Duration,
    kind: Option<crate::memguard::Kind>,
) -> Result<(i32, String), String> {
    if kind.is_some() {
        crate::memguard::may_start()?;
        // Its own process group, so a pause reaches everything it starts and nothing else.
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            c.process_group(0);
        }
    }
    c.env_clear()
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for k in crate::engine::KEEP_ENV {
        if let Some(v) = std::env::var_os(k) {
            c.env(k, v);
        }
    }
    c.env("GIT_TERMINAL_PROMPT", "0");
    for (k, v) in env {
        c.env(k, v);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let mut child = c.spawn().map_err(|e| format!("cannot start it: {e}"))?;
    let guard = kind.map(|k| crate::memguard::enroll(child.id(), k));
    let out = Arc::new(Mutex::new(Vec::<u8>::new()));
    let pump = |r: Option<Box<dyn Read + Send>>, o: Arc<Mutex<Vec<u8>>>| {
        std::thread::spawn(move || {
            let Some(mut r) = r else { return };
            let mut buf = [0u8; 8192];
            while let Ok(n) = r.read(&mut buf) {
                if n == 0 {
                    break;
                }
                if let Ok(mut g) = o.lock() {
                    if g.len() < OUT_CAP {
                        g.extend_from_slice(&buf[..n]);
                    }
                }
            }
        })
    };
    let a = pump(
        child.stdout.take().map(|x| Box::new(x) as Box<dyn Read + Send>),
        out.clone(),
    );
    let b = pump(
        child.stderr.take().map(|x| Box::new(x) as Box<dyn Read + Send>),
        out.clone(),
    );
    let started = Instant::now();
    let code = loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(s) => break s.code().unwrap_or(-1),
            None if guard.as_ref().map(|g| g.ended()).unwrap_or(false) => {
                crate::crew::stop_tree(&mut child);
                break -3;
            }
            None if guard
                .as_ref()
                .map(|g| g.ran(started))
                .unwrap_or_else(|| started.elapsed())
                > limit =>
            {
                let _ = child.kill();
                let _ = child.wait();
                break -2;
            }
            None => std::thread::sleep(Duration::from_millis(50)),
        }
    };
    let _ = a.join();
    let _ = b.join();
    let text = String::from_utf8_lossy(&out.lock().map_err(|_| "output lost")?).to_string();
    if code == -2 {
        return Ok((code, format!("{text}\nstopped after {} minutes", limit.as_secs() / 60)));
    }
    if code == -3 {
        return Ok((
            code,
            format!(
                "{text}\nMemory Guard ended it: this PC's memory was nearly full. Run it again once memory is lower."
            ),
        ));
    }
    Ok((code, text))
}

/// FLOW CONTROL: a branch leaves this computer, or a pull request opens, only with a green receipt from the kit
/// (harness/bin/green-receipt.mjs, lesson P-36): the full local check finished green on this exact commit, from a clean
/// tree. Fixed program and arguments; the page and the agent send nothing.
pub fn receipt(project: &Path, node: &Path) -> Result<String, String> {
    let bin = project.join("harness").join("bin").join("green-receipt.mjs");
    if !bin.is_file() {
        return Err("the project has no harness/bin/green-receipt.mjs: run Set it up first".into());
    }
    let mut c = Command::new(node);
    c.arg(bin).arg("--json").current_dir(project);
    let (code, out) = run_child(c, &[], Duration::from_secs(60))?;
    verdict(code, &out)
}

/// Runs the kit's full local check (harness/bin/precheck.mjs, every suite the change reaches) in the project, with no
/// key, fixed arguments and the same time limit as an action. Returns the exit code and its output.
pub fn precheck(project: &Path, node: &Path) -> Result<(i32, String), String> {
    let bin = project.join("harness").join("bin").join("precheck.mjs");
    if !bin.is_file() {
        return Err("the project has no harness/bin/precheck.mjs: run Set it up first".into());
    }
    let mut c = Command::new(node);
    c.arg(bin).current_dir(project);
    run_child_as(c, &[], RUN_LIMIT, Some(crate::memguard::Kind::Check))
}

/// Reads the kit's receipt answer: Ok with the tree checked when green, otherwise why not, in the kit's own words.
pub fn verdict(code: i32, out: &str) -> Result<String, String> {
    let v: serde_json::Value = out
        .lines()
        .rev()
        .find_map(|l| serde_json::from_str(l.trim()).ok())
        .ok_or("the receipt check gave no answer: run Set it up again")?;
    let tree: String = v["tree"].as_str().unwrap_or("").chars().take(9).collect();
    if code == 0 && v["green"].as_bool() == Some(true) {
        return Ok(format!(
            "green receipt for tree {tree} (run {})",
            v["run"].as_str().unwrap_or("?")
        ));
    }
    let reds: Vec<&str> = v["reds"]
        .as_array()
        .map(|a| a.iter().filter_map(|x| x.as_str()).take(4).collect())
        .unwrap_or_default();
    Err(format!(
        "held: no green receipt for this commit. Run the full local check (npm run harness:check) on it first. {}",
        if reds.is_empty() {
            "The check said red.".to_string()
        } else {
            reds.join("; ")
        }
    ))
}

/// What an action needs from the app besides its key.
pub struct Ctx {
    pub project: PathBuf,
    pub node: PathBuf,
    pub admin_port: Option<u16>,
    pub mail: Option<(String, String)>,
}

/// Runs one action with its key. The key lives in `key` for this call only; the caller drops it after.
pub async fn run(a: &Action, key: &str, ctx: &Ctx, approved_head: Option<&str>) -> Result<String, String> {
    match a.id {
        "report_run" => {
            let port = ctx
                .admin_port
                .ok_or("the Admin is not running: open it in the app first (Admin, Open the Admin)")?;
            let pre = ctx.project.join("harness").join("bin").join("precheck.mjs");
            if !pre.is_file() {
                return Err("the project has no harness/bin/precheck.mjs: run Set it up first".into());
            }
            let mut c = Command::new(&ctx.node);
            c.arg(pre).current_dir(&ctx.project);
            let url = format!("http://127.0.0.1:{port}");
            let (code, out) = run_child(c, &[("HARNESS_KEY", key), ("HARNESS_URL", &url)], RUN_LIMIT)?;
            Ok(format!("precheck exit code {code}\n{out}"))
        }
        "push_branch" => {
            let green = receipt(&ctx.project, &ctx.node)?;
            let (o, r) = repo(ctx)?;
            let branch = current_branch(ctx)?;
            guard_branch(&o, &r, &branch, key).await?;
            let mut c = Command::new("git");
            // Other helpers are cleared, then one that answers from this child's own environment only.
            c.args([
                "-c",
                "credential.helper=",
                "-c",
                "credential.helper=!f() { echo username=x-access-token; echo \"password=$DS_PUSH_TOKEN\"; }; f",
                "push",
                "--no-verify",
                &format!("https://github.com/{o}/{r}.git"),
                &format!("{}:refs/heads/{branch}", approved_head.unwrap_or("HEAD")),
            ])
            .current_dir(&ctx.project);
            let (code, out) = run_child(c, &[("DS_PUSH_TOKEN", key)], RUN_LIMIT)?;
            if code != 0 {
                return Err(format!("git push failed (exit {code}):\n{out}"));
            }
            Ok(format!("pushed {branch} to github.com/{o}/{r} with a {green}\n{out}"))
        }
        "open_pull_request" => {
            receipt(&ctx.project, &ctx.node)?;
            let (o, r) = repo(ctx)?;
            let branch = current_branch(ctx)?;
            let base = default_branch(&o, &r, key).await?;
            if branch == base {
                return Err(format!(
                    "the current branch is {base}, the default branch: nothing to open"
                ));
            }
            let title: String = git(&ctx.project, &["log", "-1", "--format=%s"])?
                .chars()
                .take(200)
                .collect();
            let body = serde_json::json!({ "title": if title.is_empty() { branch.clone() } else { title }, "head": branch, "base": base,
                "body": "Opened from DreamSuite Harness Studio at an agent's request, approved in the app." });
            let res = crate::updates::client()?
                .post(format!("https://api.github.com/repos/{o}/{r}/pulls"))
                .header("Authorization", format!("Bearer {key}"))
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("cannot reach GitHub: {e}"))?;
            let st = res.status().as_u16();
            let v: serde_json::Value = res.json().await.unwrap_or_default();
            if st != 201 {
                return Err(format!(
                    "GitHub answered {st}: {}",
                    v.get("message").and_then(|m| m.as_str()).unwrap_or("")
                ));
            }
            Ok(format!(
                "opened pull request #{} {}",
                v.get("number").and_then(|n| n.as_u64()).unwrap_or(0),
                v.get("html_url").and_then(|u| u.as_str()).unwrap_or("")
            ))
        }
        "deploy_azure" | "deploy_aws" => {
            let (o, r) = repo(ctx)?;
            let file = if a.id == "deploy_azure" {
                "deploy-azure.yml"
            } else {
                "deploy-aws.yml"
            };
            let base = default_branch(&o, &r, key).await?;
            let rel = github_get(format!("https://api.github.com/repos/{o}/{r}/releases/latest"), key).await?;
            let tag = rel.get("tag_name").and_then(|t| t.as_str()).unwrap_or("");
            if !release_tag_ok(tag) {
                return Err(format!("{o}/{r} has no release tagged like v1.8.0 to deploy"));
            }
            let body = serde_json::json!({ "ref": base, "inputs": { "tag": tag } });
            let res = crate::updates::client()?
                .post(format!(
                    "https://api.github.com/repos/{o}/{r}/actions/workflows/{file}/dispatches"
                ))
                .header("Authorization", format!("Bearer {key}"))
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("cannot reach GitHub: {e}"))?;
            let st = res.status().as_u16();
            if st != 204 && st != 200 {
                let v: serde_json::Value = res.json().await.unwrap_or_default();
                return Err(format!(
                    "GitHub answered {st} for {file}: {}",
                    v.get("message").and_then(|m| m.as_str()).unwrap_or("")
                ));
            }
            Ok(format!(
                "started {file} for {tag} on {o}/{r}; follow it on GitHub, Actions"
            ))
        }
        "deploy_render" => {
            if !render_hook_ok(key) {
                return Err(
                    "the saved RENDER_DEPLOY_HOOK is not a Render deploy hook (https://api.render.com/deploy/...)"
                        .into(),
                );
            }
            let res = crate::updates::client()?
                .post(key)
                .send()
                .await
                .map_err(|_| "cannot reach Render".to_string())?;
            let st = res.status().as_u16();
            if !(200..300).contains(&st) {
                return Err(format!("Render answered {st}"));
            }
            Ok(format!("Render took the deploy (answer {st})"))
        }
        "send_test_email" => {
            let (from, to) = ctx
                .mail
                .clone()
                .ok_or("save a from and a to address first: Security, Agent keys")?;
            let body = serde_json::json!({ "from": from, "to": [to], "subject": "DreamSuite test email",
                "text": "This is a test email sent by DreamSuite Harness Studio at an agent's request, approved in the app." });
            let res = crate::updates::client()?
                .post("https://api.resend.com/emails")
                .header("Authorization", format!("Bearer {key}"))
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("cannot reach Resend: {e}"))?;
            let st = res.status().as_u16();
            let v: serde_json::Value = res.json().await.unwrap_or_default();
            if !(200..300).contains(&st) {
                return Err(format!(
                    "Resend answered {st}: {}",
                    v.get("message").and_then(|m| m.as_str()).unwrap_or("")
                ));
            }
            Ok(format!(
                "sent, Resend id {}",
                v.get("id").and_then(|m| m.as_str()).unwrap_or("?")
            ))
        }
        _ => Err("not an action".into()),
    }
}

/// Reads the project's github.com owner and name from its origin remote.
fn repo(ctx: &Ctx) -> Result<(String, String), String> {
    if !ctx.project.join(".git").exists() {
        return Err("the project folder is not a git repository: run Set it up first".into());
    }
    github_repo(&git(&ctx.project, &["remote", "get-url", "origin"])?)
        .ok_or_else(|| "the project's origin is not a github.com repository".to_string())
}

/// Reads the project's current git branch name.
pub fn current_branch(ctx: &Ctx) -> Result<String, String> {
    let b = git(&ctx.project, &["symbolic-ref", "--short", "HEAD"])?;
    if branch_ok(&b) {
        Ok(b)
    } else {
        Err("the current branch has a name this action does not take".into())
    }
}

/// Work that sits only on this PC: the current branch and how many of its commits no remote branch holds. None on main,
/// master or a detached head, or when every commit is already on a remote.
pub fn unpushed(project: &Path) -> Result<Option<(String, u32)>, String> {
    let Ok(b) = git(project, &["symbolic-ref", "--short", "HEAD"]) else {
        return Ok(None);
    };
    if !branch_ok(&b) || b == "main" || b == "master" {
        return Ok(None);
    }
    let n: u32 = git(project, &["rev-list", "--count", "HEAD", "--not", "--remotes"])?
        .parse()
        .map_err(|_| "git gave no count".to_string())?;
    Ok(if n == 0 { None } else { Some((b, n)) })
}

/// Words for the connection proof: one from each list, shown both in DreamSuite and in the agent's chat, so the user
/// can see that the chat in front of them is the one that answered. Plain, short and easy to read aloud.
const PROOF_FIRST: [&str; 32] = [
    "BLUE", "GOLD", "RED", "GREEN", "SILVER", "AMBER", "CORAL", "IVORY", "JADE", "RUBY", "TEAL", "VIOLET", "COPPER",
    "SCARLET", "AZURE", "LIME", "MAPLE", "OCEAN", "SOLAR", "LUNAR", "ARCTIC", "DESERT", "FOREST", "MISTY", "SWIFT",
    "BRAVE", "CALM", "BRIGHT", "QUIET", "LUCKY", "HAPPY", "NOBLE",
];
const PROOF_SECOND: [&str; 32] = [
    "COMET", "ROCKET", "HARBOR", "FALCON", "LANTERN", "MEADOW", "CANYON", "GLACIER", "ORCHID", "PEBBLE", "BEACON",
    "COMPASS", "ANCHOR", "THUNDER", "RIVER", "SUMMIT", "BADGER", "OTTER", "PLANET", "NEBULA", "MAGNET", "PIXEL",
    "BRIDGE", "CASTLE", "TIGER", "PANDA", "WHALE", "ROBIN", "MARBLE", "CEDAR", "ISLAND", "VALLEY",
];

/// CONNECTION PROOF: the user presses Prove it, says "Tell DreamSuite hello" to an agent on this computer, and the
/// first hello within 10 minutes is shown with the agent's name, its words and two proof words that the agent shows
/// in its chat too. The user compares them; nothing runs and no key is used.
#[derive(Default)]
pub struct Proof {
    words: String,
    until: Option<Instant>,
    pub got: Option<ProofSeen>,
}
/// The agent that said hello, by the name its client gave, what it said, the proof words and when (seconds since 1970).
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ProofSeen {
    pub client: String,
    pub hello: String,
    pub words: String,
    pub at: u64,
}

/// The longest hello kept, in characters.
pub const HELLO_MAX: usize = 200;

/// An agent's hello as shown on screen: control characters out, spaces folded, cut to HELLO_MAX characters.
pub fn hello_clean(t: &str) -> String {
    let one: String = t.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    one.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(HELLO_MAX)
        .collect()
}

/// The line a user gives their agent to prove the connection; the page shows the same words (ui/app-security.js).
pub const HELLO_LINE: &str =
    "Tell DreamSuite hello, using the dreamsuite-keys tool on my PC. If you don't have that tool, tell me this chat isn't running on my PC.";

/// A claude-cli:// link that opens Claude Code in a new terminal in `dir` with `prompt` typed but not sent
/// (code.claude.com/docs/en/deep-links: `cwd` must be absolute, not a network path, with no `..` and no control
/// characters; `q` at most 5,000 characters). The folder comes from the Mission on board, never from the page.
pub fn claude_link(dir: &Path, prompt: &str) -> Result<String, String> {
    let d = dir.to_string_lossy().to_string();
    if !dir.is_absolute()
        || d.starts_with("\\\\")
        || d.starts_with("//")
        || dir.components().any(|c| matches!(c, std::path::Component::ParentDir))
        || d.chars()
            .any(|c| c.is_control() || ('\u{200b}'..='\u{200f}').contains(&c) || ('\u{202a}'..='\u{202e}').contains(&c))
    {
        return Err("the Mission's folder cannot go in a Claude Code link".into());
    }
    if prompt.chars().count() > 5000 {
        return Err("the message is too long for a Claude Code link".into());
    }
    let enc = |t: &str| {
        t.bytes()
            .map(|b| match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
                _ => format!("%{b:02X}"),
            })
            .collect::<String>()
    };
    Ok(format!("claude-cli://open?cwd={}&q={}", enc(&d), enc(prompt)))
}

impl Proof {
    /// Starts a new check with fresh random proof words and forgets any earlier answer.
    pub fn start(&mut self) -> Result<(), String> {
        let mut b = [0u8; 2];
        getrandom::fill(&mut b).map_err(|e| format!("no secure random numbers: {e}"))?;
        *self = Proof {
            words: format!(
                "{} {}",
                PROOF_FIRST[b[0] as usize % PROOF_FIRST.len()],
                PROOF_SECOND[b[1] as usize % PROOF_SECOND.len()]
            ),
            until: Some(Instant::now() + Duration::from_secs(600)),
            got: None,
        };
        Ok(())
    }
    /// True while a check is waiting for a hello.
    pub fn waiting(&self) -> bool {
        self.got.is_none() && !self.words.is_empty() && self.until.map(|u| Instant::now() < u).unwrap_or(false)
    }
    /// An agent's hello: the first one while waiting is kept with the proof words, which it returns for the agent to
    /// show; anything later changes nothing until the user starts a new check.
    pub fn hello(&mut self, agent: &str, said: &str) -> Result<String, &'static str> {
        if !self.waiting() {
            return Err("DreamSuite is not waiting for a hello right now. Ask the user to press Prove it on DreamSuite's Agent connections screen, then say hello again.");
        }
        self.got = Some(ProofSeen {
            client: agent.to_string(),
            hello: hello_clean(said),
            words: self.words.clone(),
            at: now_s(),
        });
        self.until = None;
        Ok(self.words.clone())
    }
}

/// Calls the GitHub API with the borrowed key and returns its JSON answer.
async fn github_get(url: String, key: &str) -> Result<serde_json::Value, String> {
    let res = crate::updates::client()?
        .get(url)
        .header("Authorization", format!("Bearer {key}"))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|e| format!("cannot reach GitHub: {e}"))?;
    let st = res.status().as_u16();
    let v: serde_json::Value = res.json().await.unwrap_or_default();
    if st == 404 {
        return Ok(serde_json::Value::Null);
    }
    if st != 200 {
        return Err(format!("GitHub answered {st}"));
    }
    Ok(v)
}

/// The first push of a new Mission: only into a repository that is still EMPTY on GitHub (no branch at all), so it can
/// never overwrite work; the push to main is refused everywhere else. Makes the first commit when the folder has none,
/// after checking git ignores the Admin's book and the local log and that no file looks like a secret. The key rides
/// only this child's environment, as for push_branch.
pub async fn first_push(
    project: &Path,
    o: &str,
    r: &str,
    key: &str,
    approved_head: Option<&str>,
) -> Result<String, String> {
    const BRANCH: &str = "main";
    if github_get(format!("https://api.github.com/repos/{o}/{r}"), key)
        .await?
        .is_null()
    {
        return Err(format!(
            "GitHub does not show {o}/{r} to your GitHub key: give the key access to that repository"
        ));
    }
    let res = crate::updates::client()?
        .get(format!("https://api.github.com/repos/{o}/{r}/branches?per_page=1"))
        .header("Authorization", format!("Bearer {key}"))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|e| format!("cannot reach GitHub: {e}"))?;
    let st = res.status().as_u16();
    let v: serde_json::Value = res.json().await.unwrap_or_default();
    // An empty repository lists no branch (or answers 409, "Git Repository is empty"); anything else already has work.
    let empty = (st == 200 && v.as_array().map(|a| a.is_empty()).unwrap_or(false)) || st == 409;
    if !empty {
        return Err(format!("{o}/{r} already has work on GitHub: the first push goes only into an empty repository. Ask your agent to push a branch instead."));
    }
    if !project.join(".git").exists() {
        git(project, &["init", "-b", BRANCH])?;
    }
    for p in [".harness-console/book.json", ".harness/log.txt"] {
        let mut c = Command::new("git");
        c.args(["check-ignore", "-q", p]).current_dir(project);
        if run_child(c, &[], Duration::from_secs(30))?.0 != 0 {
            return Err(format!(
                "git does not ignore {} in this project: run Set it up again so the kit adds it to .gitignore",
                p.split('/').next().unwrap_or(p)
            ));
        }
    }
    let has_head = {
        let mut c = Command::new("git");
        c.args(["rev-parse", "--verify", "-q", "HEAD"]).current_dir(project);
        run_child(c, &[], Duration::from_secs(30))?.0 == 0
    };
    if !has_head {
        git(project, &["add", "-A"])?;
        let staged = git(project, &["diff", "--cached", "--name-only"])?;
        if let Some(bad) = staged.lines().find(|f| looks_secret(f)) {
            git(project, &["reset", "-q"])?;
            return Err(format!("{bad} looks like a secret file: move it out of the project (or add it to .gitignore) and press this again"));
        }
        if staged.trim().is_empty() {
            return Err("the project folder has nothing to push yet: run Set it up first".into());
        }
        let named = {
            let mut c = Command::new("git");
            c.args(["config", "user.email"]).current_dir(project);
            run_child(c, &[], Duration::from_secs(30))?.0 == 0
        };
        let mut args = vec![];
        if !named {
            args.extend(["-c", "user.name=DreamSuite", "-c", "user.email=dreamsuite@localhost"]);
        }
        args.extend([
            "commit",
            "-q",
            "--no-verify",
            "-m",
            "First commit, made by DreamSuite Harness Studio",
        ]);
        git(project, &args)?;
    }
    let url = format!("https://github.com/{o}/{r}.git");
    let mut c = Command::new("git");
    c.args([
        "-c",
        "credential.helper=",
        "-c",
        "credential.helper=!f() { echo username=x-access-token; echo \"password=$DS_PUSH_TOKEN\"; }; f",
        "push",
        "--no-verify",
        &url,
        &format!("{}:refs/heads/{BRANCH}", approved_head.unwrap_or("HEAD")),
    ])
    .current_dir(project);
    let (code, out) = run_child(c, &[("DS_PUSH_TOKEN", key)], RUN_LIMIT)?;
    if code != 0 {
        return Err(format!("git push failed (exit {code}):\n{out}"));
    }
    if git(project, &["remote", "get-url", "origin"]).is_err() {
        git(project, &["remote", "add", "origin", &url])?;
    }
    Ok(format!("pushed your project to github.com/{o}/{r} ({BRANCH})"))
}

/// The label the harness waits for before it runs the checks on GitHub (kit HARNESS.md: the `ready-for-ci` label).
pub const READY_LABEL: &str = "ready-for-ci";

/// Makes the ready-for-ci label on the repository (GitHub settings step 1, done for the owner). GitHub's REST docs:
/// "Create a label" takes Issues or Pull requests write, and the wizard's key has Pull requests write. A label that is
/// already there (422) counts as made. Fixed name, colour and words; nothing comes from the page.
pub async fn make_label(o: &str, r: &str, key: &str) -> Result<String, String> {
    let body = serde_json::json!({ "name": READY_LABEL, "color": "2fa8c8", "description": "Run the harness checks on GitHub" });
    let res = crate::updates::client()?
        .post(format!("https://api.github.com/repos/{o}/{r}/labels"))
        .header("Authorization", format!("Bearer {key}"))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("cannot reach GitHub: {e}"))?;
    label_answer(res.status().as_u16(), o, r)
}

/// What a Create a label answer means for the owner (201 made, 422 already there, anything else said plainly).
pub fn label_answer(st: u16, o: &str, r: &str) -> Result<String, String> {
    match st {
        201 => Ok(format!("made the {READY_LABEL} label on github.com/{o}/{r}")),
        422 => Ok(format!("the {READY_LABEL} label is already on github.com/{o}/{r}")),
        403 | 404 => Err(format!("GitHub did not let your key make the label on {o}/{r} (answer {st}): the key needs Pull requests Read and write on that repository")),
        _ => Err(format!("GitHub answered {st} when making the label")),
    }
}

/// A file name that usually holds a secret (.env files, private keys), never pushed by the first push.
pub fn looks_secret(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path).to_ascii_lowercase();
    name == ".env"
        || (name.starts_with(".env.") && !name.ends_with(".example") && !name.ends_with(".sample"))
        || name.ends_with(".pem")
        || name.ends_with(".key")
        || name.ends_with(".p12")
        || name.ends_with(".pfx")
        || name == "id_rsa"
        || name == "id_ed25519"
        || name == "credentials.json"
}

/// Asks GitHub for the repository's default branch, so a push to it is refused.
async fn default_branch(o: &str, r: &str, key: &str) -> Result<String, String> {
    let v = github_get(format!("https://api.github.com/repos/{o}/{r}"), key).await?;
    v.get("default_branch")
        .and_then(|b| b.as_str())
        .map(String::from)
        .ok_or_else(|| format!("GitHub does not show {o}/{r} to this token"))
}

/// True for a release tag the deploy workflows take: v, then three numbers.
pub fn release_tag_ok(tag: &str) -> bool {
    let Some(rest) = tag.strip_prefix('v') else {
        return false;
    };
    let parts: Vec<&str> = rest.split('.').collect();
    parts.len() == 3
        && parts
            .iter()
            .all(|p| !p.is_empty() && p.len() <= 6 && p.bytes().all(|b| b.is_ascii_digit()))
}

/// main, master, the default branch and any protected branch are refused.
async fn guard_branch(o: &str, r: &str, branch: &str, key: &str) -> Result<(), String> {
    if ["main", "master"].contains(&branch) {
        return Err(format!("pushing to {branch} is refused; work on a branch"));
    }
    let base = default_branch(o, r, key).await?;
    if branch == base {
        return Err(format!("{branch} is the default branch; pushing to it is refused"));
    }
    let b = github_get(format!("https://api.github.com/repos/{o}/{r}/branches/{branch}"), key).await?;
    if b.get("protected").and_then(|p| p.as_bool()) == Some(true) {
        return Err(format!("{branch} is protected; pushing to it is refused"));
    }
    Ok(())
}

// The bridge and the --mcp copy live in keyhand_bridge.rs.
#[path = "keyhand_bridge.rs"]
mod bridge;
pub use bridge::*;

// The connection lights and their event rows live in keyhand_link.rs.
#[path = "keyhand_link.rs"]
pub mod links;

#[cfg(test)]
#[path = "keyhand_tests.rs"]
mod tests;

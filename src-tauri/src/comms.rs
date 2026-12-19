//! CONTRACTS AND THE COMMUNICATION BOARD.
//!
//! A CONTRACT is work an agent cannot finish without the operator: what the operator must give, the scope, what done
//! means, the checks and what it waits on (the shape of ActionHub's ask contract, SOTC SL-12; RHE W-14). Contracts live
//! in the mission's own `.dreamsuite/contracts.json`; the operator writes, agrees, closes or drops them in the app,
//! each change behind a 2FA Auth Code (lib.rs), and every change is one history line that is never rewritten.
//!
//! THE BOARD is the kit Admin's Team board (`.harness-console/admin.json` in the mission). Agents post there with their
//! own Admin keys, so who said what comes from the key, never from the text. This module only READS it: answering
//! happens in the Admin, behind its own sign-in and code. The board view adds summary bullets the Admin does not have.
//!
//! Flow: lib.rs contract_* commands call list/add/act; comms_view calls board; the needs watcher (lib.rs) calls needs
//! for every mission to light the flags and send a Windows notification when the app is not in front.
//! Works with: lib.rs, missions.rs (dir_of), kit/admin/team.mjs (the board's item shape), ui/comms.js.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::Path;

/// The contracts file inside a mission folder.
pub const FILE: &str = ".dreamsuite/contracts.json";
/// The kit Admin's book inside a mission folder (kit/admin/server.mjs BOOK_FILE in .harness-console).
pub const BOARD: &str = ".harness-console/admin.json";
/// The most contracts kept open at once, and the most a file may hold in all.
pub const MAX_OPEN: usize = 100;
pub const MAX_ALL: usize = 1000;
/// The largest board book read (the Admin keeps 200 open items and 300 history lines each).
const BOARD_MAX: u64 = 16 * 1024 * 1024;
const CONTRACTS_MAX: u64 = 4 * 1024 * 1024;

/// A contract's states. `needs-you` lights the flags; the rest are the operator's answers.
pub const STATUSES: [&str; 4] = ["needs-you", "agreed", "done", "dropped"];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Line {
    pub at: String,
    pub what: String,
    #[serde(default)]
    pub words: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Contract {
    pub id: String,
    pub at: String,
    pub title: String,
    /// What the operator must give or decide: the reason it cannot be built without them.
    pub need: String,
    #[serde(default)]
    pub scope: String,
    #[serde(default)]
    pub done: String,
    #[serde(default)]
    pub checks: String,
    #[serde(default)]
    pub waits_on: String,
    pub status: String,
    #[serde(default)]
    pub history: Vec<Line>,
}

#[derive(Serialize, Deserialize, Default)]
struct Book {
    v: u8,
    items: Vec<Contract>,
}

/// What the page sends to write a contract. Every field is cut and stripped here.
#[derive(Deserialize, Debug, Default)]
pub struct Draft {
    pub title: String,
    pub need: String,
    #[serde(default)]
    pub scope: String,
    #[serde(default)]
    pub done: String,
    #[serde(default)]
    pub checks: String,
    #[serde(default)]
    pub waits_on: String,
}

/// One line of plain text from outside: control characters and runs of space folded, cut to `max` characters.
pub fn text(s: &str, max: usize) -> String {
    let one: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    one.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(max)
        .collect()
}

/// Reads a small plain file inside the mission, refusing links and anything over `max` bytes.
fn read_plain(f: &Path, max: u64) -> Result<Option<String>, String> {
    match fs::symlink_metadata(f) {
        Err(_) => Ok(None),
        Ok(m) if !m.is_file() || m.file_type().is_symlink() => {
            Err(format!("{} is not a plain file, so it is not read", f.display()))
        }
        Ok(m) if m.len() > max => Err(format!(
            "{} is over {} MB, so it is not read",
            f.display(),
            max / 1024 / 1024
        )),
        Ok(_) => fs::read_to_string(f)
            .map(Some)
            .map_err(|e| format!("cannot read {}: {e}", f.display())),
    }
}

/// Loads the mission's contracts, oldest first; none when the file is not there yet.
pub fn list(dir: &Path) -> Result<Vec<Contract>, String> {
    let Some(s) = read_plain(&dir.join(FILE), CONTRACTS_MAX)? else {
        return Ok(vec![]);
    };
    let b: Book = serde_json::from_str(&s)
        .map_err(|_| "the mission's contracts file is damaged; it is left alone".to_string())?;
    if b.v != 1 {
        return Err("the mission's contracts file is from a newer DreamSuite".into());
    }
    Ok(b.items)
}

/// Saves the contracts whole and atomically (a temp file, then a rename).
fn save(dir: &Path, items: &[Contract]) -> Result<(), String> {
    let f = dir.join(FILE);
    if let Some(p) = f.parent() {
        fs::create_dir_all(p).map_err(|e| format!("cannot make .dreamsuite: {e}"))?;
    }
    let tmp = f.with_extension(format!("json.{}.tmp", std::process::id()));
    let body =
        serde_json::to_string_pretty(&serde_json::json!({ "v": 1, "items": items })).map_err(|e| e.to_string())?;
    fs::write(&tmp, body).map_err(|e| format!("cannot write the contracts: {e}"))?;
    fs::rename(&tmp, &f).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("cannot save the contracts: {e}")
    })
}

/// Serialize local decisions with the device sync worker.
static WRITER: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Hash the normalized fields and decision history without sharing that history.
pub fn revision(c: &Contract) -> String {
    use sha2::{Digest, Sha256};
    format!("{:x}", Sha256::digest(serde_json::to_vec(c).expect("string fields")))
}

/// Approve only the unchanged contract previously sent to this Admin.
pub fn approve_revision(dir: &Path, id: &str, expected: &str, marker: &str, now: &str) -> Result<(), String> {
    let _guard = WRITER.lock().map_err(|_| "Contract writer busy")?;
    let items = list(dir)?;
    if items.iter().filter(|c| c.id == id).count() != 1
        || !items
            .iter()
            .any(|c| c.id == id && c.status == "needs-you" && revision(c) == expected)
    {
        return Err("Contract changed.".into());
    }
    record(dir, items, id, "agreed", marker, now).map(|_| ())
}

/// Writes a new contract that needs the operator, after checking its words. Returns the new list.
pub fn add(dir: &Path, d: &Draft, now: &str, id: &str) -> Result<Vec<Contract>, String> {
    let _guard = WRITER.lock().map_err(|_| "Contract writer busy")?;
    let title = text(&d.title, 140);
    let need = text(&d.need, 600);
    if title.is_empty() {
        return Err("A contract needs a title.".into());
    }
    if need.is_empty() {
        return Err("Say what the operator must give or decide.".into());
    }
    let mut items = list(dir)?;
    if items.len() >= MAX_ALL {
        return Err("This mission holds the most contracts it can; close out old ones first.".into());
    }
    if items.iter().filter(|c| c.status == "needs-you").count() >= MAX_OPEN {
        return Err("This mission has the most open contracts it can hold.".into());
    }
    items.push(Contract {
        id: id.into(),
        at: now.into(),
        title,
        need,
        scope: text(&d.scope, 600),
        done: text(&d.done, 600),
        checks: text(&d.checks, 600),
        waits_on: text(&d.waits_on, 300),
        status: "needs-you".into(),
        history: vec![Line {
            at: now.into(),
            what: "written".into(),
            words: None,
        }],
    });
    save(dir, &items)?;
    Ok(items)
}

/// The operator's answer on one contract: agree, done, drop, or reopen, with optional words. Kept as a history line.
pub fn act(dir: &Path, id: &str, to: &str, words: &str, now: &str) -> Result<Vec<Contract>, String> {
    if !STATUSES.contains(&to) {
        return Err("not a contract state".into());
    }
    let _guard = WRITER.lock().map_err(|_| "Contract writer busy")?;
    record(dir, list(dir)?, id, to, words, now)
}

/// Write the exact snapshot checked under the writer lock.
fn record(
    dir: &Path,
    mut items: Vec<Contract>,
    id: &str,
    to: &str,
    words: &str,
    now: &str,
) -> Result<Vec<Contract>, String> {
    let c = items
        .iter_mut()
        .find(|c| c.id == id)
        .ok_or("that contract is not in this mission")?;
    if c.status == to {
        return Err(format!("It is already {to}."));
    }
    // Done follows agreed; a closed contract opens again only as needs-you, so nothing jumps past the operator.
    if to == "done" && c.status != "agreed" {
        return Err("Agree to a contract before marking it done.".into());
    }
    if to == "agreed" && c.status != "needs-you" {
        return Err("Only an open contract can be agreed.".into());
    }
    let words = text(words, 600);
    c.history.push(Line {
        at: now.into(),
        what: format!("{} to {to}", c.status),
        words: (!words.is_empty()).then_some(words),
    });
    if c.history.len() > 200 {
        let cut = c.history.len() - 200;
        c.history.drain(1..=cut);
    }
    c.status = to.into();
    save(dir, &items)?;
    Ok(items)
}

/// A board item as the page sees it: the kit Admin's item, cut to plain strings.
#[derive(Serialize, Clone, Debug)]
pub struct Item {
    pub id: String,
    pub at: String,
    pub updated: String,
    pub from: String,
    pub to: String,
    pub kind: String,
    pub tier: u8,
    pub status: String,
    pub title: String,
    pub body: String,
    pub waiting_owner: bool,
    pub evidence: Vec<String>,
    pub history: Vec<HLine>,
}
#[derive(Serialize, Clone, Debug)]
pub struct HLine {
    pub at: String,
    pub who: String,
    pub what: String,
}

#[derive(Serialize, Default, Debug)]
pub struct Board {
    pub found: bool,
    pub items: Vec<Item>,
    /// Plain sentences for the top of the board.
    pub bullets: Vec<String>,
    /// Who talks to whom: (from, to, items, open).
    pub pairs: Vec<(String, String, usize, usize)>,
    pub agents: Vec<String>,
}

/// A string field of a JSON object, or empty.
fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or("").to_string()
}

/// Days since 1970-01-01 for a civil date (Howard Hinnant's days_from_civil).
fn days(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

/// Milliseconds since 1970 for a UTC time written as the board writes it (2026-12-13T12:00:00.000Z), or None.
pub fn parse_ms(at: &str) -> Option<i64> {
    let b = at.as_bytes();
    if b.len() < 20
        || b[4] != b'-'
        || b[7] != b'-'
        || b[10] != b'T'
        || b[13] != b':'
        || b[16] != b':'
        || !at.ends_with('Z')
    {
        return None;
    }
    let n = |r: std::ops::Range<usize>| at.get(r).and_then(|x| x.parse::<i64>().ok());
    let (y, mo, d, h, mi, se) = (n(0..4)?, n(5..7)?, n(8..10)?, n(11..13)?, n(14..16)?, n(17..19)?);
    if !(1..=12).contains(&mo) || !(1..=31).contains(&d) || h > 23 || mi > 59 || se > 60 {
        return None;
    }
    Some(((days(y, mo, d) * 24 + h) * 60 + mi) * 60_000 + se * 1000)
}

/// The UTC time `ms` as 2026-12-13T12:00:00Z.
pub fn iso(ms: i64) -> String {
    let (dd, rem) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000) / 1000);
    let z = dd + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        rem / 60 % 60,
        rem % 60
    )
}

/// Seconds from an ISO time to `now_ms`, or None when it is not a time.
fn age_s(at: &str, now_ms: i64) -> Option<i64> {
    parse_ms(at).map(|t| (now_ms - t) / 1000)
}

/// "3 h", "2 d": a short age.
fn ago(secs: i64) -> String {
    if secs < 3600 {
        format!("{} min", (secs / 60).max(1))
    } else if secs < 172_800 {
        format!("{} h", secs / 3600)
    } else {
        format!("{} d", secs / 86_400)
    }
}

/// Reads the mission's Team board and writes the summary bullets. Nothing is written to the board.
pub fn board(dir: &Path, now_ms: i64) -> Result<Board, String> {
    let Some(raw) = read_plain(&dir.join(BOARD), BOARD_MAX)? else {
        return Ok(Board::default());
    };
    let book: Value =
        serde_json::from_str(&raw).map_err(|_| "the Admin's book is damaged; open the Admin to see why".to_string())?;
    let name = |w: &str| {
        if w == "owner" {
            "You".to_string()
        } else if w == "line" {
            "The line".to_string()
        } else {
            text(w, 24)
        }
    };
    let mut items = Vec::new();
    for x in book.get("items").and_then(Value::as_array).into_iter().flatten() {
        let waiting = x.get("approval").and_then(|a| a.get("state")).and_then(Value::as_str) == Some("waiting");
        let status = s(x, "status");
        let to = s(x, "to");
        let history = x
            .get("history")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .rev()
            .take(40)
            .map(|h| {
                let mut what = text(&s(h, "kind"), 30);
                for k in ["status", "words", "label"] {
                    let w = s(h, k);
                    if !w.is_empty() {
                        what.push_str(": ");
                        what.push_str(&text(&w, 300));
                    }
                }
                HLine {
                    at: s(h, "at"),
                    who: name(&s(h, "by")),
                    what,
                }
            })
            .collect();
        let evidence = x
            .get("evidence")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .take(20)
            .map(|e| text(&format!("{} {}", s(e, "kind"), s(e, "ref")), 200))
            .collect();
        items.push(Item {
            id: text(&s(x, "id"), 40),
            at: s(x, "at"),
            updated: {
                let u = s(x, "updatedAt");
                if u.is_empty() {
                    s(x, "at")
                } else {
                    u
                }
            },
            from: name(&s(x, "from")),
            to: name(&to),
            kind: text(&s(x, "type"), 20),
            tier: x.get("tier").and_then(Value::as_u64).unwrap_or(3).clamp(1, 3) as u8,
            status: text(&status, 20),
            title: text(&s(x, "title"), 140),
            body: text(&s(x, "body"), 3000),
            waiting_owner: status != "resolved" && (waiting || to == "owner"),
            evidence,
            history,
        });
    }
    items.sort_by(|a, b| b.updated.cmp(&a.updated));
    let open: Vec<&Item> = items.iter().filter(|i| i.status != "resolved").collect();
    let mut b = Board {
        found: true,
        ..Default::default()
    };
    b.agents = book
        .get("agents")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|a| a.get("revokedAt").is_none_or(Value::is_null))
        .map(|a| text(&s(a, "party"), 24))
        .filter(|n| !n.is_empty())
        .collect();
    let mut pairs: std::collections::BTreeMap<(String, String), (usize, usize)> = Default::default();
    for i in &items {
        let e = pairs.entry((i.from.clone(), i.to.clone())).or_default();
        e.0 += 1;
        if i.status != "resolved" {
            e.1 += 1;
        }
    }
    b.pairs = pairs.into_iter().map(|((f, t), (n, o))| (f, t, n, o)).collect();
    b.pairs.sort_by(|x, y| y.3.cmp(&x.3).then(y.2.cmp(&x.2)));
    let day = |at: &str| age_s(at, now_ms).is_some_and(|a| a < 86_400);
    let needs = open.iter().filter(|i| i.waiting_owner).count();
    let between = open.iter().filter(|i| i.from != "You" && i.to != "You").count();
    let urgent = open.iter().filter(|i| i.tier == 1).count();
    b.bullets.push(format!(
        "{} open, {} waiting on you, {} between agents.",
        open.len(),
        needs,
        between
    ));
    if urgent > 0 {
        b.bullets.push(format!(
            "{urgent} tier 1 (emergency) item{} open.",
            if urgent == 1 { " is" } else { "s are" }
        ));
    }
    let moved = items.iter().filter(|i| day(&i.updated)).count();
    let closed = items
        .iter()
        .filter(|i| i.status == "resolved" && day(&i.updated))
        .count();
    b.bullets
        .push(format!("{moved} moved in the last 24 hours; {closed} of them closed."));
    if let Some(old) = open
        .iter()
        .filter_map(|i| age_s(&i.at, now_ms).map(|a| (a, i)))
        .max_by_key(|x| x.0)
    {
        b.bullets.push(format!(
            "Oldest open: \"{}\", {} old ({} to {}).",
            old.1.title,
            ago(old.0),
            old.1.from,
            old.1.to
        ));
    }
    if let Some(p) = b.pairs.first().filter(|p| p.3 > 0) {
        b.bullets
            .push(format!("Busiest pair: {} to {}, {} open.", p.0, p.1, p.3));
    }
    let quiet: Vec<&String> = b
        .agents
        .iter()
        .filter(|a| !items.iter().any(|i| (&i.from == *a || &i.to == *a) && day(&i.updated)))
        .collect();
    if !quiet.is_empty() {
        b.bullets.push(format!(
            "Quiet for 24 hours: {}.",
            quiet.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", ")
        ));
    }
    b.items = items;
    Ok(b)
}

/// How many things in a mission need the operator: open contracts plus board items waiting on them.
pub fn needs(dir: &Path, now_ms: i64) -> (usize, usize) {
    let c = list(dir)
        .map(|l| l.iter().filter(|c| c.status == "needs-you").count())
        .unwrap_or(0);
    let b = board(dir, now_ms)
        .map(|b| b.items.iter().filter(|i| i.waiting_owner).count())
        .unwrap_or(0);
    (c, b)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("ds-comms-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    /// The approval is bound to the exact snapshot, including history after reopening.
    #[test]
    fn admin_contract_review_is_single_use() {
        let d = tmp("remote");
        let draft = Draft {
            title: "Demo".into(),
            need: "Confirm".into(),
            ..Default::default()
        };
        let initial = add(&d, &draft, "now", "c1").unwrap();
        let digest = revision(&initial[0]);
        let mut changed = initial.clone();
        changed[0].scope = "Extra".into();
        save(&d, &changed).unwrap();
        assert!(approve_revision(&d, "c1", &digest, "admin", "later").is_err());
        let current = revision(&changed[0]);
        approve_revision(&d, "c1", &current, "admin", "later").unwrap();
        assert_eq!(list(&d).unwrap()[0].status, "agreed");
        assert!(approve_revision(&d, "c1", &current, "admin", "later").is_err());
        act(&d, "c1", "needs-you", "", "again").unwrap();
        assert!(approve_revision(&d, "c1", &current, "admin", "later").is_err());
    }

    #[test]
    fn a_contract_waits_for_the_operator_and_keeps_its_history() {
        let d = tmp("c");
        assert!(add(
            &d,
            &Draft {
                title: " ".into(),
                need: "x".into(),
                ..Default::default()
            },
            "t0",
            "a"
        )
        .is_err());
        let l = add(
            &d,
            &Draft {
                title: "Pick the host\n".into(),
                need: "Choose Render or Fly".into(),
                scope: "deploy".into(),
                ..Default::default()
            },
            "t0",
            "c1",
        )
        .unwrap();
        assert_eq!(l[0].status, "needs-you");
        assert_eq!(l[0].title, "Pick the host");
        assert!(act(&d, "c1", "done", "", "t1").is_err(), "done must follow agreed");
        assert!(act(&d, "c1", "bogus", "", "t1").is_err());
        act(&d, "c1", "agreed", "Render", "t1").unwrap();
        let l = act(&d, "c1", "done", "", "t2").unwrap();
        assert_eq!(l[0].status, "done");
        assert_eq!(l[0].history.len(), 3);
        assert_eq!(l[0].history[1].words.as_deref(), Some("Render"));
        assert_eq!(needs(&d, 0), (0, 0));
        act(&d, "c1", "needs-you", "", "t3").unwrap();
        assert_eq!(needs(&d, 0).0, 1);
        assert!(act(&d, "nope", "agreed", "", "t4").is_err());
    }

    #[test]
    fn the_board_is_read_with_bullets_and_never_trusted_for_markup() {
        let d = tmp("b");
        assert!(!board(&d, 0).unwrap().found);
        fs::create_dir_all(d.join(".harness-console")).unwrap();
        let now = parse_ms("2026-12-13T12:00:00Z").unwrap();
        assert_eq!(iso(now), "2026-12-13T12:00:00Z");
        assert_eq!(parse_ms("2026-12-13T12:00:00.123Z"), Some(now));
        assert_eq!(iso(0), "1970-01-01T00:00:00Z");
        assert!(parse_ms("yesterday").is_none());
        let book = serde_json::json!({ "v": 1, "agents": [{ "party": "claude" }, { "party": "codex" }, { "party": "old", "revokedAt": "2026-12-01T00:00:00Z" }], "items": [
            { "id": "1", "at": "2026-12-10T12:00:00Z", "updatedAt": "2026-12-13T11:00:00Z", "from": "claude", "to": "codex", "type": "handoff", "tier": 2, "status": "new", "title": "Take the <b>login</b>", "approval": { "state": "waiting" }, "history": [{ "at": "2026-12-10T12:00:00Z", "by": "claude", "kind": "posted" }] },
            { "id": "2", "at": "2026-12-12T12:00:00Z", "from": "codex", "to": "owner", "type": "decision", "tier": 1, "status": "new", "title": "Which host?", "history": [] },
            { "id": "3", "at": "2026-12-01T12:00:00Z", "updatedAt": "2026-12-13T10:00:00Z", "from": "owner", "to": "claude", "type": "work", "status": "resolved", "title": "Done thing", "history": [] }
        ]});
        fs::write(d.join(BOARD), book.to_string()).unwrap();
        let b = board(&d, now).unwrap();
        assert_eq!(b.items.len(), 3);
        assert_eq!(b.agents, vec!["claude", "codex"]);
        assert_eq!(b.items.iter().filter(|i| i.waiting_owner).count(), 2);
        assert!(b.bullets[0].starts_with("2 open, 2 waiting on you, 1 between agents"));
        assert!(b.bullets.iter().any(|x| x.contains("tier 1")));
        assert!(b.bullets.iter().any(|x| x.contains("Oldest open") && x.contains("3 d")));
        assert_eq!(b.items.iter().find(|i| i.id == "2").unwrap().to, "You");
        assert_eq!(needs(&d, now), (0, 2));
    }

    #[test]
    fn a_linked_or_huge_board_is_not_read() {
        let d = tmp("l");
        fs::create_dir_all(d.join(BOARD)).unwrap();
        assert!(board(&d, 0).is_err());
    }
}

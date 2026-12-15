//! THE RULES STUDIO (Phase 2; plan doc "Rules studio": browse the rules, send feedback on a rule to your AI, change a
//! rule as a reviewed change).
//!
//! The kit is generated and checked file for file, so the app never edits a rule itself. The operator writes RULE
//! NOTES into the mission instead: FEEDBACK (words for the AI about how it keeps a rule) or a CHANGE (new wording, with
//! the way it moves the rule: tighten, reword or loosen). The AI reads them and makes the change as a pull request that
//! goes through the mission's own checks, so every change is reviewed. A LOOSEN is held at needs-owner until the
//! operator approves it with its own 2FA Auth Code; the AI is told never to start one before that.
//!
//! Notes live in the mission's `.dreamsuite/rule-notes.json` (the app's record, every change a history line that is
//! never rewritten) and `.dreamsuite/RULE-NOTES.md` (the same, written whole each save, for the AI to read).
//! Flow: lib.rs rule_note_list/rule_note_add/rule_note_act call list/add/act; add checks the rule id against the
//! checked kit's rules (rules.rs) first.
//! Works with: lib.rs, rules.rs, comms.rs (text, iso), ui/rulestudio.js.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

/// The notes file and the AI's copy inside a mission folder.
pub const FILE: &str = ".dreamsuite/rule-notes.json";
pub const AI_FILE: &str = ".dreamsuite/RULE-NOTES.md";
/// The most notes a mission keeps open, and in all.
pub const MAX_OPEN: usize = 100;
pub const MAX_ALL: usize = 1000;
const NOTES_MAX: u64 = 4 * 1024 * 1024;

/// The kinds of note and the ways a change moves a rule.
pub const KINDS: [&str; 2] = ["feedback", "change"];
pub const WAYS: [&str; 3] = ["tighten", "reword", "loosen"];
/// The states: open (for the AI), needs-owner (a loosen waiting on approval), approved, applied, dropped.
pub const STATUSES: [&str; 5] = ["open", "needs-owner", "approved", "applied", "dropped"];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Line {
    pub at: String,
    pub what: String,
    #[serde(default)]
    pub words: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Note {
    pub id: String,
    pub at: String,
    /// The kit rule this is about, such as "P-43", or "new" for a rule that does not exist yet.
    pub rule: String,
    /// The rule's title when the note was written, so the note still reads after the kit moves on.
    #[serde(default)]
    pub rule_title: String,
    pub kind: String,
    /// For a change: tighten, reword or loosen. Empty for feedback.
    #[serde(default)]
    pub way: String,
    /// Feedback words, or why the change is wanted.
    pub words: String,
    /// For a change: the rule's new wording.
    #[serde(default)]
    pub wording: String,
    pub status: String,
    #[serde(default)]
    pub history: Vec<Line>,
}

#[derive(Serialize, Deserialize, Default)]
struct Book {
    v: u8,
    items: Vec<Note>,
}

/// What the page sends to write a note. Every field is cut and stripped here.
#[derive(Deserialize, Debug, Default)]
pub struct Draft {
    pub rule: String,
    pub kind: String,
    #[serde(default)]
    pub way: String,
    pub words: String,
    #[serde(default)]
    pub wording: String,
}

/// True for a rule id the way the kit writes them (letters, a dash, digits) or "new".
pub fn rule_id_ok(id: &str) -> bool {
    if id == "new" {
        return true;
    }
    let mut it = id.splitn(2, '-');
    match (it.next(), it.next()) {
        (Some(a), Some(b)) => {
            !a.is_empty()
                && a.len() <= 4
                && a.chars().all(|c| c.is_ascii_uppercase())
                && !b.is_empty()
                && b.len() <= 5
                && b.chars().all(|c| c.is_ascii_digit())
        }
        _ => false,
    }
}

/// Reads the mission's notes, oldest first; none when the file is not there yet. Links and big files are refused.
pub fn list(dir: &Path) -> Result<Vec<Note>, String> {
    let f = dir.join(FILE);
    let s = match fs::symlink_metadata(&f) {
        Err(_) => return Ok(vec![]),
        Ok(m) if !m.is_file() || m.file_type().is_symlink() => {
            return Err("the rule notes file is not a plain file, so it is not read".into())
        }
        Ok(m) if m.len() > NOTES_MAX => return Err("the rule notes file is over 4 MB, so it is not read".into()),
        Ok(_) => fs::read_to_string(&f).map_err(|e| format!("cannot read the rule notes: {e}"))?,
    };
    let b: Book = serde_json::from_str(&s)
        .map_err(|_| "the mission's rule notes file is damaged; it is left alone".to_string())?;
    if b.v != 1 {
        return Err("the mission's rule notes file is from a newer DreamSuite".into());
    }
    Ok(b.items)
}

/// Writes one file inside .dreamsuite atomically (a temp file, then a rename), refusing a link in its place.
fn put(dir: &Path, rel: &str, body: &str) -> Result<(), String> {
    let f = dir.join(rel);
    if let Some(p) = f.parent() {
        fs::create_dir_all(p).map_err(|e| format!("cannot make .dreamsuite: {e}"))?;
        if fs::symlink_metadata(p)
            .map(|m| m.file_type().is_symlink())
            .unwrap_or(false)
        {
            return Err(".dreamsuite is a link, so nothing is written".into());
        }
    }
    if fs::symlink_metadata(&f)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err(format!("{rel} is a link, so nothing is written"));
    }
    let tmp = f.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, body).map_err(|e| format!("cannot write {rel}: {e}"))?;
    fs::rename(&tmp, &f).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("cannot save {rel}: {e}")
    })
}

/// The AI's copy: what to do now, then every open note in plain words.
pub fn ai_text(items: &[Note]) -> String {
    let mut o = String::from("# Rule notes from the operator\n\nWritten by DreamSuite each time the operator saves a note. Do not edit this file; \
the operator's record is rule-notes.json beside it.\n\nHow to act on these:\n\n\
1. FEEDBACK: keep the rule the way the words ask from now on, and say so on the Team board.\n\
2. A CHANGE marked open (tighten or reword): change the rule's wording in the kit's source as a pull request through \
the mission's checks; the operator marks it applied once it lands.\n\
3. A LOOSEN marked needs-owner is NOT yours to start. Wait until it shows approved, then make it like any change.\n\
4. Never loosen, skip or delete a rule any other way.\n\n");
    let open: Vec<&Note> = items
        .iter()
        .filter(|n| ["open", "needs-owner", "approved"].contains(&n.status.as_str()))
        .collect();
    if open.is_empty() {
        o.push_str("Nothing open.\n");
        return o;
    }
    for n in open {
        let what = if n.kind == "feedback" {
            "Feedback".to_string()
        } else {
            format!("Change ({})", n.way)
        };
        o.push_str(&format!(
            "## {} on {}: {}\n\n",
            what,
            n.rule,
            if n.rule_title.is_empty() {
                "a new rule"
            } else {
                &n.rule_title
            }
        ));
        o.push_str(&format!(
            "- Status: {}\n- Written: {}\n- Note id: {}\n- Words: {}\n",
            n.status, n.at, n.id, n.words
        ));
        if !n.wording.is_empty() {
            o.push_str(&format!("- New wording: {}\n", n.wording));
        }
        o.push('\n');
    }
    o
}

/// Saves the record and the AI's copy.
fn save(dir: &Path, items: &[Note]) -> Result<(), String> {
    let body =
        serde_json::to_string_pretty(&serde_json::json!({ "v": 1, "items": items })).map_err(|e| e.to_string())?;
    put(dir, FILE, &body)?;
    put(dir, AI_FILE, &ai_text(items))
}

/// Writes a new note after checking it. `title` is the rule's title from the checked kit (None: not a kit rule).
pub fn add(dir: &Path, d: &Draft, title: Option<&str>, now: &str, id: &str) -> Result<Vec<Note>, String> {
    let rule = crate::comms::text(&d.rule, 12);
    if !rule_id_ok(&rule) {
        return Err("Pick a rule from the list, or new for a rule that does not exist yet.".into());
    }
    if rule != "new" && title.is_none() {
        return Err(format!("{rule} is not one of the kit's rules."));
    }
    if !KINDS.contains(&d.kind.as_str()) {
        return Err("A note is feedback or a change.".into());
    }
    let words = crate::comms::text(&d.words, 1200);
    if words.is_empty() {
        return Err(if d.kind == "feedback" {
            "Say what your AI should do differently.".into()
        } else {
            "Say why the rule should change.".into()
        });
    }
    let (way, wording) = if d.kind == "change" {
        if !WAYS.contains(&d.way.as_str()) {
            return Err("Say whether the change tightens, rewords or loosens the rule.".into());
        }
        let w = crate::comms::text(&d.wording, 1600);
        if w.is_empty() {
            return Err("Write the rule's new wording.".into());
        }
        (d.way.clone(), w)
    } else {
        (String::new(), String::new())
    };
    if rule == "new" && way == "loosen" {
        return Err("A new rule cannot loosen anything; pick the rule it would loosen.".into());
    }
    let mut items = list(dir)?;
    if items.len() >= MAX_ALL {
        return Err("This mission holds the most rule notes it can; close out old ones first.".into());
    }
    if items
        .iter()
        .filter(|n| ["open", "needs-owner", "approved"].contains(&n.status.as_str()))
        .count()
        >= MAX_OPEN
    {
        return Err("This mission has the most open rule notes it can hold.".into());
    }
    let status = if way == "loosen" { "needs-owner" } else { "open" };
    items.push(Note {
        id: id.into(),
        at: now.into(),
        rule,
        rule_title: title.map(|t| crate::comms::text(t, 200)).unwrap_or_default(),
        kind: d.kind.clone(),
        way,
        words,
        wording,
        status: status.into(),
        history: vec![Line {
            at: now.into(),
            what: "written".into(),
            words: None,
        }],
    });
    save(dir, &items)?;
    Ok(items)
}

/// The operator's answer on a note: approve (a loosen only), applied, dropped or reopen. Kept as a history line.
pub fn act(dir: &Path, id: &str, to: &str, words: &str, now: &str) -> Result<Vec<Note>, String> {
    if !STATUSES.contains(&to) {
        return Err(format!("a note's state is one of {}", STATUSES.join(", ")));
    }
    let mut items = list(dir)?;
    let n = items
        .iter_mut()
        .find(|n| n.id == id)
        .ok_or("that note is not in this mission")?;
    let loosen = n.way == "loosen";
    let next = match (to, n.status.as_str()) {
        ("approved", "needs-owner") => "approved",
        ("approved", _) => return Err("Only a loosen waiting on you can be approved.".into()),
        ("applied", "open") if n.kind == "change" => "applied",
        ("applied", "approved") => "applied",
        ("applied", "needs-owner") => return Err("A loosen must be approved before it can be applied.".into()),
        ("applied", _) => return Err("Only an open change or an approved loosen can be marked applied.".into()),
        ("dropped", "open") | ("dropped", "needs-owner") | ("dropped", "approved") => "dropped",
        ("dropped", _) => return Err("It is already closed.".into()),
        // Reopening a loosen always goes back to needs-owner: an old approval never carries over.
        ("open", "dropped") | ("open", "applied") => {
            if loosen {
                "needs-owner"
            } else {
                "open"
            }
        }
        ("open", _) => return Err("It is already open.".into()),
        _ => return Err("not a rule note state".into()),
    };
    n.status = next.into();
    let w = crate::comms::text(words, 600);
    n.history.push(Line {
        at: now.into(),
        what: next.into(),
        words: if w.is_empty() { None } else { Some(w) },
    });
    save(dir, &items)?;
    Ok(items)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tmp(n: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("ds-rn-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn draft(rule: &str, kind: &str, way: &str) -> Draft {
        Draft {
            rule: rule.into(),
            kind: kind.into(),
            way: way.into(),
            words: "because\u{0007} the line was red".into(),
            wording: "Keep it tight.".into(),
        }
    }

    #[test]
    fn ids_are_checked() {
        assert!(rule_id_ok("P-43") && rule_id_ok("CI-1") && rule_id_ok("new"));
        assert!(
            !rule_id_ok("p-43")
                && !rule_id_ok("P43")
                && !rule_id_ok("../x")
                && !rule_id_ok("P-")
                && !rule_id_ok("ABCDE-1")
        );
    }

    #[test]
    fn feedback_and_tighten_open_and_loosen_waits() {
        let d = tmp("a");
        let v = add(&d, &draft("P-43", "feedback", ""), Some("Carriers"), "t1", "a1").unwrap();
        assert_eq!(v[0].status, "open");
        assert_eq!(v[0].way, "");
        assert_eq!(v[0].words, "because the line was red");
        let v = add(&d, &draft("P-43", "change", "tighten"), Some("Carriers"), "t2", "a2").unwrap();
        assert_eq!(v[1].status, "open");
        let v = add(&d, &draft("P-43", "change", "loosen"), Some("Carriers"), "t3", "a3").unwrap();
        assert_eq!(v[2].status, "needs-owner");
        assert_eq!(
            list(&d).unwrap().iter().filter(|n| n.status == "needs-owner").count(),
            1
        );
        let md = fs::read_to_string(d.join(AI_FILE)).unwrap();
        assert!(
            md.contains("NOT yours to start")
                && md.contains("Change (loosen) on P-43: Carriers")
                && md.contains("Status: needs-owner")
        );
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn bad_notes_are_refused() {
        let d = tmp("b");
        assert!(add(&d, &draft("P-43", "feedback", ""), None, "t", "x")
            .unwrap_err()
            .contains("not one of the kit's rules"));
        assert!(add(&d, &draft("../etc", "feedback", ""), None, "t", "x").is_err());
        assert!(add(&d, &draft("P-43", "shout", ""), Some("t"), "t", "x").is_err());
        assert!(add(&d, &draft("P-43", "change", "delete"), Some("t"), "t", "x").is_err());
        assert!(add(&d, &draft("new", "change", "loosen"), None, "t", "x").is_err());
        let mut e = draft("P-43", "change", "tighten");
        e.wording = "  ".into();
        assert!(add(&d, &e, Some("t"), "t", "x").is_err());
        assert!(!d.join(FILE).exists());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn a_loosen_needs_approval_and_never_keeps_an_old_one() {
        let d = tmp("c");
        add(&d, &draft("P-43", "change", "loosen"), Some("t"), "t", "L").unwrap();
        assert!(act(&d, "L", "applied", "", "t")
            .unwrap_err()
            .contains("approved before"));
        let v = act(&d, "L", "approved", "ok", "t").unwrap();
        assert_eq!(v[0].status, "approved");
        let v = act(&d, "L", "applied", "", "t").unwrap();
        assert_eq!(v[0].status, "applied");
        let v = act(&d, "L", "open", "", "t").unwrap();
        assert_eq!(v[0].status, "needs-owner");
        assert_eq!(v[0].history.len(), 4);
        add(&d, &draft("P-43", "feedback", ""), Some("t"), "t", "F").unwrap();
        assert!(act(&d, "F", "approved", "", "t").is_err());
        assert!(act(&d, "F", "applied", "", "t").is_err());
        assert_eq!(act(&d, "F", "dropped", "", "t").unwrap()[1].status, "dropped");
        assert!(act(&d, "nope", "dropped", "", "t").is_err());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn a_damaged_or_linked_file_is_left_alone() {
        let d = tmp("d");
        fs::create_dir_all(d.join(".dreamsuite")).unwrap();
        fs::write(d.join(FILE), "{oops").unwrap();
        assert!(list(&d).unwrap_err().contains("damaged"));
        assert!(add(&d, &draft("P-43", "feedback", ""), Some("t"), "t", "x").is_err());
        assert_eq!(fs::read_to_string(d.join(FILE)).unwrap(), "{oops");
        let _ = fs::remove_dir_all(&d);
    }
}

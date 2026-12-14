//! The kit's rules for the dashboard's Rules panel (2026-12-11, Goliath: "the right side ... give it some purpose").
//! Read from the bundled kit's LESSONS.md (its areas and every rule's id and title) and the "Before you call it done"
//! checklist, only after the whole kit passes its manifest check. Read only: changing a rule is the Rules studio's job
//! (Phase 2), as a reviewed change.
//! Flow: kit_rules in lib.rs reads the checked kit's LESSONS.md here and returns areas, rules and the done list for
//! the Rules screen.
//! THE MISSION'S OWN RULES (Goliath, 2026-12-14: "there's core rules that are part of RHE that come down from RHE, and
//! then there's rules that are specific for the project ... folks can easily get to their rules for their project and
//! manipulate them ... see them and search them and filter them"). The kit already keeps the two layers: the core in
//! harness/LESSONS.md (here, the app's checked kit), the Mission's own in PROJECT-LESSONS.md at the Mission's top,
//! under "## Rules", which a kit upgrade never touches. mission_parse/mission_render read and rewrite only that
//! section, one rule a line ("- **APP-1. Title.** words"); a rule that changes a core rule says so first
//! ("(Changes core rule W-3.)"), and saving or removing one of those takes the owner's 2FA Auth Code (lib.rs).
//! Works with: lib.rs (kit_rules, mission_rules, mission_rule_save, mission_rule_remove), manifest.rs, ui/app.js (Rules).

use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Serialize, PartialEq)]
pub struct Rule { pub id: String, pub title: String, /// the rule's full wording after its title, joined into one paragraph
    pub text: String }

#[derive(Debug, Serialize, PartialEq)]
pub struct Area { pub letter: String, pub title: String, pub rules: Vec<Rule> }

#[derive(Debug, Serialize, PartialEq)]
pub struct Rules { pub areas: Vec<Area>, pub done_checklist: Vec<String> }

/// Reads the lessons file's areas, rule ids and titles and the done checklist.
pub fn parse(text: &str) -> Rules {
    let mut areas: Vec<Area> = Vec::new();
    let mut done: Vec<String> = Vec::new();
    let mut in_done = false;
    // A rule's bold title may wrap onto the next lines: join until its closing "**".
    let mut joined: Vec<String> = Vec::new();
    let mut pending: Option<String> = None;
    for line in text.lines() {
        if let Some(p) = pending.as_mut() {
            p.push(' ');
            p.push_str(line.trim());
            if p[4..].contains("**") { joined.push(pending.take().unwrap()); }
            continue;
        }
        if line.starts_with("- **") && !line[4..].contains("**") { pending = Some(line.to_string()); continue; }
        joined.push(line.to_string());
    }
    for line in joined.iter().map(|s| s.as_str()) {
        if let Some(h) = line.strip_prefix("## ") {
            in_done = h.trim() == "Before you call it done";
            // "W. Working with AI agents and the owner"
            let mut it = h.splitn(2, ". ");
            if let (Some(l), Some(t)) = (it.next(), it.next()) {
                if l.len() == 1 && l.chars().all(|c| c.is_ascii_uppercase()) {
                    areas.push(Area { letter: l.to_string(), title: t.trim().to_string(), rules: Vec::new() });
                    continue;
                }
            }
            continue;
        }
        if in_done {
            let t = line.trim_start();
            if let Some(dot) = t.find(". ") {
                if !t.is_empty() && t[..dot].chars().all(|c| c.is_ascii_digit()) && dot > 0 {
                    done.push(t[dot + 2..].trim().to_string());
                    continue;
                }
            }
            if line.starts_with("   ") && !t.is_empty() { if let Some(last) = done.last_mut() { last.push(' '); last.push_str(t); } }
            continue;
        }
        if !line.starts_with("- **") && line.starts_with("  ") && !line.trim().is_empty() {
            if let Some(r) = areas.last_mut().and_then(|a| a.rules.last_mut()) {
                if !r.text.is_empty() { r.text.push(' '); }
                r.text.push_str(&line.trim().replace('`', ""));
            }
            continue;
        }
        if line.trim().is_empty() || line.starts_with('#') || line.starts_with("---") { continue; }
        if let Some(rest) = line.strip_prefix("- **") {
            // "W-1. Don't make stuff up.** Every number ..."
            let Some(end) = rest.find("**") else { continue };
            let head = &rest[..end];
            let Some(dot) = head.find(". ") else { continue };
            let id = &head[..dot];
            let ok = id.split_once('-').map(|(a, n)| a.len() == 1 && a.chars().all(|c| c.is_ascii_uppercase()) && !n.is_empty() && n.chars().all(|c| c.is_ascii_digit())).unwrap_or(false);
            if !ok { continue; }
            let title = head[dot + 2..].trim().trim_end_matches('.').replace('`', "");
            let first = rest[end + 2..].trim().replace('`', "");
            if let Some(a) = areas.iter_mut().rev().find(|a| id.starts_with(&a.letter)) {
                a.rules.push(Rule { id: id.to_string(), title, text: first });
            }
        }
    }
    // A long checklist line keeps its first sentence; the rule ids it names stay.
    let done = done.into_iter().map(|d| d.replace('`', "")).collect();
    Rules { areas, done_checklist: done }
}

/// Reads and parses the kit's lessons file.
pub fn read(kit: &Path) -> Result<Rules, String> {
    crate::manifest::verify(kit)?;
    let text = std::fs::read_to_string(kit.join("LESSONS.md")).map_err(|e| format!("cannot read the kit's LESSONS.md: {e}"))?;
    Ok(parse(&text))
}

/// One rule of the Mission's own, as PROJECT-LESSONS.md holds it.
#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct MissionRule {
    pub id: String,
    pub title: String,
    pub text: String,
    /// The core rule id this one changes for this Mission, if any.
    #[serde(default)]
    pub overrides: Option<String>,
}

/// The Mission's rules file, at the Mission's top.
pub const MISSION_FILE: &str = "PROJECT-LESSONS.md";
const MARK: &str = "(Changes core rule ";

/// True for a Mission rule id: 2 to 8 capital letters or digits starting with a letter, a dash and 1 to 4 digits
/// (APP-1). Two letters at least, so it never looks like a core rule (W-1).
pub fn mission_id_ok(id: &str) -> bool {
    let Some((a, n)) = id.split_once('-') else { return false };
    (2..=8).contains(&a.len()) && a.chars().next().is_some_and(|c| c.is_ascii_uppercase())
        && a.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit()) && (1..=4).contains(&n.len()) && n.chars().all(|c| c.is_ascii_digit())
}

/// The byte range of the "## Rules" section's body (after its heading line, up to the next "## " heading or the end).
fn section(text: &str) -> Option<(usize, usize)> {
    let mut at = 0usize; let mut start = None;
    for line in text.split_inclusive('\n') {
        let t = line.trim_end();
        if start.is_none() && t == "## Rules" { start = Some(at + line.len()); }
        else if let Some(s0) = start { if t.starts_with("## ") { return Some((s0, at)); } }
        at += line.len();
    }
    start.map(|s0| (s0, text.len()))
}

/// Reads the Mission's own rules from its PROJECT-LESSONS.md text.
pub fn mission_parse(text: &str) -> Vec<MissionRule> {
    let Some((a, b)) = section(text) else { return Vec::new() };
    let mut out: Vec<MissionRule> = Vec::new();
    let mut cur: Option<String> = None;
    let push = |raw: String, out: &mut Vec<MissionRule>| {
        let Some(rest) = raw.strip_prefix("- **") else { return };
        let Some(end) = rest.find("**") else { return };
        let head = &rest[..end];
        let Some(dot) = head.find(". ") else { return };
        let id = head[..dot].trim();
        if !mission_id_ok(id) { return; }
        let title = head[dot + 2..].trim().trim_end_matches('.').to_string();
        let mut words = rest[end + 2..].trim().to_string();
        let mut overrides = None;
        if let Some(r) = words.strip_prefix(MARK) {
            if let Some(close) = r.find(".)") { overrides = Some(r[..close].trim().to_string()); words = r[close + 2..].trim().to_string(); }
        }
        out.push(MissionRule { id: id.to_string(), title, text: words, overrides });
    };
    for line in text[a..b].lines() {
        if line.starts_with("- **") { if let Some(c) = cur.take() { push(c, &mut out); } cur = Some(line.trim_end().to_string()); }
        else if line.starts_with("  ") && !line.trim().is_empty() { if let Some(c) = cur.as_mut() { c.push(' '); c.push_str(line.trim()); } }
        else if let Some(c) = cur.take() { push(c, &mut out); }
    }
    if let Some(c) = cur.take() { push(c, &mut out); }
    out
}

/// Writes one rule as its single line.
pub fn mission_line(r: &MissionRule) -> String {
    let mut words = String::new();
    if let Some(o) = &r.overrides { words.push_str(&format!("{MARK}{o}.) ")); }
    words.push_str(r.text.trim());
    format!("- **{}. {}.** {}", r.id, r.title.trim().trim_end_matches('.'), words).trim_end().to_string()
}

/// The file with its "## Rules" section rewritten to these rules; everything else is kept as it was.
pub fn mission_render(text: &str, rules: &[MissionRule]) -> String {
    let body = if rules.is_empty() { "\n(None yet.)\n".to_string() } else { format!("\n{}\n", rules.iter().map(mission_line).collect::<Vec<_>>().join("\n")) };
    match section(text) {
        Some((a, b)) => { let tail = &text[b..]; format!("{}{}{}{}", &text[..a], body, if tail.is_empty() { "" } else { "\n" }, tail) }
        None => format!("{}{}## Rules\n{}", text, if text.is_empty() || text.ends_with("\n\n") { "" } else if text.ends_with('\n') { "\n" } else { "\n\n" }, body),
    }
}

/// Checks a rule before it is saved: its id, a title and words that fit on one line, and a real core rule to change.
pub fn mission_check(r: &MissionRule, core: &Rules) -> Result<(), String> {
    if !mission_id_ok(&r.id) { return Err("A Mission rule's id is 2 to 8 capital letters, a dash and a number, such as APP-1 (one letter is for core rules).".into()); }
    let t = r.title.trim();
    if t.is_empty() || t.chars().count() > 160 { return Err("Give the rule a title of up to 160 characters.".into()); }
    if r.text.chars().count() > 1600 { return Err("Keep the rule's words under 1,600 characters.".into()); }
    for f in [&r.title, &r.text] { if f.contains('\n') || f.contains('\r') || f.contains("**") { return Err("Keep the rule on one line, without ** marks.".into()); } }
    if r.text.trim_start().starts_with(MARK) { return Err("Pick the core rule it changes from the list instead of typing it.".into()); }
    if let Some(o) = &r.overrides {
        if !core.areas.iter().any(|a| a.rules.iter().any(|x| &x.id == o)) { return Err(format!("{o} is not a core rule.")); }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mission_rules_read_write_and_keep_the_rest() {
        let file = "# Dream: the project's own lessons\n\nIntro text.\n\n## Rules\n\n- **APP-1. Keep it small.** Words\n  more words.\n- **APP-2. Faster tests.** (Changes core rule T-1.) Wait 2 s here.\n- **W-9. Not ours.** x\n\n## Later\n\nkept\n";
        let r = mission_parse(file);
        assert_eq!(r.len(), 2, "a one-letter id is a core rule, never read as the Mission's");
        assert_eq!(r[0], MissionRule { id: "APP-1".into(), title: "Keep it small".into(), text: "Words more words.".into(), overrides: None });
        assert_eq!(r[1].overrides.as_deref(), Some("T-1"));
        assert_eq!(r[1].text, "Wait 2 s here.");
        let out = mission_render(file, &r);
        assert!(out.starts_with("# Dream: the project's own lessons\n\nIntro text.\n\n## Rules\n"));
        assert!(out.ends_with("## Later\n\nkept\n"), "{out}");
        assert_eq!(mission_parse(&out), r, "what is written reads back the same");
        assert!(mission_render(file, &[]).contains("## Rules\n\n(None yet.)\n"));
        let fresh = mission_render("# X\n", &r[..1]);
        assert_eq!(mission_parse(&fresh), r[..1].to_vec());
    }

    #[test]
    fn a_mission_rule_is_checked_before_it_is_saved() {
        let core = parse("## T. Checks\n\n- **T-1. Never wait a fixed time.** x\n");
        let ok = MissionRule { id: "APP-3".into(), title: "A title".into(), text: "words".into(), overrides: Some("T-1".into()) };
        assert!(mission_check(&ok, &core).is_ok());
        for bad in ["W-3", "app-1", "A-1", "TOOLONGXX-1", "APP-12345", "APP"] { assert!(!mission_id_ok(bad), "{bad}"); }
        assert!(mission_check(&MissionRule { overrides: Some("T-99".into()), ..ok.clone() }, &core).is_err());
        assert!(mission_check(&MissionRule { title: "a\nb".into(), ..ok.clone() }, &core).is_err());
        assert!(mission_check(&MissionRule { text: "**bold** x".into(), ..ok.clone() }, &core).is_err());
        assert!(mission_check(&MissionRule { text: "(Changes core rule T-1.) sneak".into(), overrides: None, ..ok.clone() }, &core).is_err());
    }

    #[test]
    fn areas_rules_and_the_done_list() {
        let t = "# L\n\n## W. Working with agents\n\n- **W-1. Don't make stuff\n  up.** Every number.\n  more\n- **W-2. `Verify` means run it.** x\n\n## P. The pipeline\n\n- **P-1. One.** y\n- not a rule\n\n## Before you call it done\n\n1. It does what was asked (W-3).\n2. Looked at on a phone,\n   and a desktop.\n";
        let r = parse(t);
        assert_eq!(r.areas.len(), 2);
        assert_eq!(r.areas[0].rules[0], Rule { id: "W-1".into(), title: "Don't make stuff up".into(), text: "Every number. more".into() });
        assert_eq!(r.areas[0].rules[1].title, "Verify means run it");
        assert_eq!(r.areas[1].rules.len(), 1);
        assert_eq!(r.done_checklist, vec!["It does what was asked (W-3).".to_string(), "Looked at on a phone, and a desktop.".to_string()]);
    }

    #[test]
    fn the_bundled_lessons_parse() {
        let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../kit/LESSONS.md")).unwrap();
        let r = parse(&text);
        assert_eq!(r.areas.len(), 6, "W P T S D R");
        let n: usize = r.areas.iter().map(|a| a.rules.len()).sum();
        assert_eq!(n, 154);
        assert!(r.areas[0].rules.iter().any(|x| x.id == "W-13" && x.title.contains("never one at the cost of")), "a wrapped title is joined");
        assert!(r.done_checklist.len() >= 5);
        // A few rules are all in their title (T-6, S-10 ...); every other one carries its wording.
        let with_text = r.areas.iter().flat_map(|a| a.rules.iter()).filter(|x| !x.text.is_empty()).count();
        assert!(with_text >= 130, "{with_text} rules carry their wording");
    }
}

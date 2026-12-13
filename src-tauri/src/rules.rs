//! The kit's rules for the dashboard's Rules panel (2026-12-11, Goliath: "the right side ... give it some purpose").
//! Read from the bundled kit's LESSONS.md (its areas and every rule's id and title) and the "Before you call it done"
//! checklist, only after the whole kit passes its manifest check. Read only: changing a rule is the Rules studio's job
//! (Phase 2), as a reviewed change.
//! Flow: kit_rules in lib.rs reads the checked kit's LESSONS.md here and returns areas, rules and the done list for
//! the Rules screen.
//! Works with: lib.rs (kit_rules), manifest.rs, ui/app.js (Rules).

use serde::Serialize;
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

#[cfg(test)]
mod tests {
    use super::*;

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
        assert_eq!(n, 152);
        assert!(r.areas[0].rules.iter().any(|x| x.id == "W-13" && x.title.contains("never one at the cost of")), "a wrapped title is joined");
        assert!(r.done_checklist.len() >= 5);
        // A few rules are all in their title (T-6, S-10 ...); every other one carries its wording.
        let with_text = r.areas.iter().flat_map(|a| a.rules.iter()).filter(|x| !x.text.is_empty()).count();
        assert!(with_text >= 130, "{with_text} rules carry their wording");
    }
}

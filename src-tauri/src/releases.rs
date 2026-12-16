//! The kit's release log for the dashboard. Read from the bundled kit's own CHANGELOG.md, only after the whole kit has
//! been checked against its manifest, so the dashboard never shows words from a changed file.
//! Flow: kit_releases in lib.rs reads the checked kit's CHANGELOG.md here and returns each release with its kind for
//! the Releases tab and its charts.
//! Works with: lib.rs (kit_releases), manifest.rs, ui/app-line.js (the Releases tab).

use serde::Serialize;
use std::path::Path;

#[derive(Debug, Serialize, PartialEq)]
pub struct Release {
    pub version: String,
    /// YYYY-MM-DD, as the heading gives it.
    pub date: String,
    /// The first "What changed" line, cut to a short sentence.
    pub summary: String,
    /// "major", "minor" or "patch" against the release before it; "first" for the oldest.
    pub kind: String,
    /// Every "What changed" line, whole, code marks dropped.
    pub changes: Vec<String>,
    /// Every "By hand" line: what an upgrade needs a person to do.
    pub by_hand: Vec<String>,
    /// True when the by-hand part says nothing beyond the usual replace ("Nothing" or "Nothing beyond ...").
    pub nothing_by_hand: bool,
    /// True when the by-hand part says how to undo the upgrade (it names a roll back or a restore).
    pub rollback: bool,
    /// Rule ids the entry names (W-3, P-35 and the like), in order, once each.
    pub rules: Vec<String>,
    /// True for the newest release: the kit this app carries.
    pub current: bool,
}

/// The longest summary line a release row shows, in characters.
const SUMMARY_MAX: usize = 120;

#[derive(PartialEq)]
enum Part {
    Other,
    Changes,
    Hand,
}

/// Every `## X.Y.Z, YYYY-MM-DD` heading, newest first, with its change and by-hand lines.
pub fn parse(text: &str) -> Vec<Release> {
    let mut out: Vec<Release> = Vec::new();
    let mut part = Part::Other;
    let mut taking = false;
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            let mut parts = rest.splitn(2, ", ");
            let (v, d) = (parts.next().unwrap_or("").trim(), parts.next().unwrap_or("").trim());
            let date_ok = d.len() == 10
                && d.chars()
                    .enumerate()
                    .all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() });
            let ver_ok = !v.is_empty() && v.chars().all(|c| c.is_ascii_digit() || c == '.');
            part = Part::Other;
            taking = date_ok && ver_ok;
            if taking {
                out.push(Release {
                    version: v.to_string(),
                    date: d.to_string(),
                    summary: String::new(),
                    kind: String::new(),
                    changes: Vec::new(),
                    by_hand: Vec::new(),
                    nothing_by_hand: false,
                    rollback: false,
                    rules: Vec::new(),
                    current: false,
                });
            }
            continue;
        }
        if !taking {
            continue;
        }
        let Some(r) = out.last_mut() else { continue };
        match line.trim() {
            "What changed:" => {
                part = Part::Changes;
                continue;
            }
            "By hand:" => {
                part = Part::Hand;
                continue;
            }
            _ => {}
        }
        if part == Part::Other {
            continue;
        }
        let list = if part == Part::Changes {
            &mut r.changes
        } else {
            &mut r.by_hand
        };
        if let Some(item) = line.strip_prefix("- ") {
            list.push(plain(item));
        } else if line.starts_with("  ") && !line.trim().is_empty() {
            if let Some(last) = list.last_mut() {
                last.push(' ');
                last.push_str(&plain(line));
            }
        } else if !line.trim().is_empty() {
            part = Part::Other;
        }
    }
    let n = out.len();
    for i in 0..n {
        let kind = if i + 1 == n {
            "first".to_string()
        } else {
            kind_of(&out[i].version, &out[i + 1].version)
        };
        let r = &mut out[i];
        r.kind = kind;
        r.current = i == 0;
        r.summary = r.changes.first().map(|c| cut(c)).unwrap_or_default();
        r.nothing_by_hand = r.by_hand.first().map(|h| h.starts_with("Nothing")).unwrap_or(true) && r.by_hand.len() <= 1;
        let hand = r.by_hand.join(" ").to_lowercase();
        r.rollback = hand.contains("roll back") || hand.contains("rollback") || hand.contains("restore");
        let all = format!("{} {}", r.changes.join(" "), r.by_hand.join(" "));
        r.rules = rule_ids(&all);
    }
    out
}

/// Trims a heading's text and drops code backticks.
fn plain(s: &str) -> String {
    s.trim().chars().filter(|&c| c != '`').collect()
}

/// Splits a version into its numbers.
fn nums(v: &str) -> Vec<u64> {
    v.split('.').map(|p| p.parse().unwrap_or(0)).collect()
}

/// Whether a release is major, minor or patch compared with the one before.
fn kind_of(v: &str, before: &str) -> String {
    let (a, b) = (nums(v), nums(before));
    let at = |x: &Vec<u64>, i: usize| x.get(i).copied().unwrap_or(0);
    if at(&a, 0) != at(&b, 0) {
        "major"
    } else if at(&a, 1) != at(&b, 1) {
        "minor"
    } else {
        "patch"
    }
    .to_string()
}

/// Ids like W-3 or P-35: one capital from the kit's areas (W, P, T, S, D, R), a dash, digits, standing alone.
fn rule_ids(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;
    while i + 2 < chars.len() {
        let c = chars[i];
        let before_ok = i == 0 || !chars[i - 1].is_alphanumeric();
        if before_ok && "WPTSDR".contains(c) && chars[i + 1] == '-' && chars[i + 2].is_ascii_digit() {
            let mut j = i + 2;
            while j < chars.len() && chars[j].is_ascii_digit() {
                j += 1;
            }
            if j == chars.len() || !chars[j].is_alphanumeric() {
                let id: String = chars[i..j].iter().collect();
                if !out.contains(&id) {
                    out.push(id);
                }
            }
            i = j;
        } else {
            i += 1;
        }
    }
    out
}

/// The first sentence, no longer than SUMMARY_MAX characters, with code marks dropped.
fn cut(s: &str) -> String {
    let plain: String = s.chars().filter(|&c| c != '`').collect();
    let first = match plain.find(". ") {
        Some(i) => &plain[..=i],
        None => plain.as_str(),
    };
    if first.chars().count() <= SUMMARY_MAX {
        return first.trim().to_string();
    }
    let short: String = first.chars().take(SUMMARY_MAX - 3).collect();
    let at = short.rfind(' ').unwrap_or(short.len());
    format!("{}...", short[..at].trim_end_matches([',', ';', ':']))
}

/// The releases of a kit that has passed its manifest check.
pub fn read(kit: &Path) -> Result<Vec<Release>, String> {
    crate::manifest::verify(kit)?;
    let text = std::fs::read_to_string(kit.join("CHANGELOG.md"))
        .map_err(|e| format!("cannot read the kit's CHANGELOG.md: {e}"))?;
    Ok(parse(&text))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "# The Harness Kit\n\nIntro line.\n\n## 2.0.0, 2026-12-10\n\nFiles: sha256 ab\n\nWhat changed:\n- The studio now opens. It works\n  offline too. More words.\n- Second line.\n\nBy hand:\n- Nothing.\n\n## 1.17.1, 2026-12-09\n\nWhat changed:\n- One `build` stage\n\n## Not a version\n- ignored\n";

    #[test]
    fn reads_versions_dates_and_first_change_newest_first() {
        let r = parse(SAMPLE);
        assert_eq!(r.len(), 2);
        assert_eq!(r[0].version, "2.0.0");
        assert_eq!(r[0].date, "2026-12-10");
        assert_eq!(r[0].summary, "The studio now opens.");
        assert_eq!(
            r[0].changes,
            vec![
                "The studio now opens. It works offline too. More words.".to_string(),
                "Second line.".to_string()
            ]
        );
        assert_eq!(r[0].by_hand, vec!["Nothing.".to_string()]);
        assert!(r[0].nothing_by_hand && r[0].current && !r[0].rollback);
        assert_eq!(r[0].kind, "major");
        assert_eq!(r[1].summary, "One build stage");
        assert_eq!(r[1].kind, "first");
        assert!(!r[1].current);
    }

    #[test]
    fn a_long_line_is_cut_at_a_word() {
        let long = format!("## 1.0.0, 2026-01-01\n\nWhat changed:\n- {}\n", "word ".repeat(80));
        let r = parse(&long);
        assert!(r[0].summary.ends_with("...") && r[0].summary.chars().count() <= SUMMARY_MAX);
    }

    #[test]
    fn kinds_rules_and_rollback() {
        let t = "## 1.2.1, 2026-01-03\n\nWhat changed:\n- Fix for P-35 and W-3, not XP-1 or P-35 again.\n\nBy hand:\n- Copy a file. To roll back, restore it.\n\n## 1.2.0, 2026-01-02\n\nWhat changed:\n- New.\n\nBy hand:\n- Copy two files.\n\n## 1.1.0, 2026-01-01\n\nWhat changed:\n- Old.\n";
        let r = parse(t);
        assert_eq!(
            (r[0].kind.as_str(), r[1].kind.as_str(), r[2].kind.as_str()),
            ("patch", "minor", "first")
        );
        assert_eq!(r[0].rules, vec!["P-35".to_string(), "W-3".to_string()]);
        assert!(r[0].rollback && !r[0].nothing_by_hand);
        assert!(!r[1].rollback && !r[1].nothing_by_hand);
        assert!(r[2].nothing_by_hand && r[2].by_hand.is_empty());
    }

    #[test]
    fn the_bundled_changelog_parses() {
        let text = std::fs::read_to_string(format!("{}{}", crate::SRC_TAURI, "/../kit/CHANGELOG.md")).unwrap();
        let r = parse(&text);
        assert!(r.len() > 10, "found {}", r.len());
        assert!(r.iter().all(|x| !x.summary.is_empty()), "every release has a summary");
    }
}

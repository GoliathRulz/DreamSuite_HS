//! The kit's release log for the dashboard (2026-12-11, Goliath: "Give me something for that spot ... Maybe the log of
//! releases? The charts of things going on"). Read from the bundled kit's own CHANGELOG.md, only after the whole kit
//! has been checked against its manifest, so the dashboard never shows words from a changed file.

use serde::Serialize;
use std::path::Path;

#[derive(Debug, Serialize, PartialEq)]
pub struct Release {
    pub version: String,
    /// YYYY-MM-DD, as the heading gives it.
    pub date: String,
    /// The first "What changed" line, cut to a short sentence.
    pub summary: String,
}

const SUMMARY_MAX: usize = 120;

/// Every `## X.Y.Z, YYYY-MM-DD` heading, newest first, with its first change line.
pub fn parse(text: &str) -> Vec<Release> {
    let mut out: Vec<Release> = Vec::new();
    let mut in_changes = false;
    let mut current: Option<String> = None;
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            let mut parts = rest.splitn(2, ", ");
            let (v, d) = (parts.next().unwrap_or("").trim(), parts.next().unwrap_or("").trim());
            let date_ok = d.len() == 10 && d.chars().enumerate().all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() });
            let ver_ok = !v.is_empty() && v.chars().all(|c| c.is_ascii_digit() || c == '.');
            if let Some(s) = current.take() { if let Some(last) = out.last_mut() { last.summary = cut(&s); } }
            in_changes = false;
            if date_ok && ver_ok {
                out.push(Release { version: v.to_string(), date: d.to_string(), summary: String::new() });
                current = None;
            }
            continue;
        }
        if out.is_empty() { continue; }
        if line.trim() == "What changed:" { in_changes = true; continue; }
        if !in_changes { continue; }
        match current.as_mut() {
            None if line.starts_with("- ") && out.last().map(|r| r.summary.is_empty()).unwrap_or(false) => {
                current = Some(line[2..].trim().to_string());
            }
            Some(s) if line.starts_with("  ") && !line.trim().is_empty() => { s.push(' '); s.push_str(line.trim()); }
            Some(_) => { let s = current.take().unwrap(); if let Some(last) = out.last_mut() { last.summary = cut(&s); } in_changes = false; }
            None => {}
        }
    }
    if let Some(s) = current.take() { if let Some(last) = out.last_mut() { last.summary = cut(&s); } }
    out
}

/// The first sentence, no longer than SUMMARY_MAX characters, with code marks dropped.
fn cut(s: &str) -> String {
    let plain: String = s.chars().filter(|&c| c != '`').collect();
    let first = match plain.find(". ") { Some(i) => &plain[..=i], None => plain.as_str() };
    if first.chars().count() <= SUMMARY_MAX { return first.trim().to_string(); }
    let short: String = first.chars().take(SUMMARY_MAX - 3).collect();
    let at = short.rfind(' ').unwrap_or(short.len());
    format!("{}...", short[..at].trim_end_matches([',', ';', ':']))
}

/// The releases of a kit that has passed its manifest check.
pub fn read(kit: &Path) -> Result<Vec<Release>, String> {
    crate::manifest::verify(kit)?;
    let text = std::fs::read_to_string(kit.join("CHANGELOG.md")).map_err(|e| format!("cannot read the kit's CHANGELOG.md: {e}"))?;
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
        assert_eq!(r[0], Release { version: "2.0.0".into(), date: "2026-12-10".into(), summary: "The studio now opens.".into() });
        assert_eq!(r[1].summary, "One build stage");
    }

    #[test]
    fn a_long_line_is_cut_at_a_word() {
        let long = format!("## 1.0.0, 2026-01-01\n\nWhat changed:\n- {}\n", "word ".repeat(80));
        let r = parse(&long);
        assert!(r[0].summary.ends_with("...") && r[0].summary.chars().count() <= SUMMARY_MAX);
    }

    #[test]
    fn the_bundled_changelog_parses() {
        let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../kit/CHANGELOG.md")).unwrap();
        let r = parse(&text);
        assert!(r.len() > 10, "found {}", r.len());
        assert!(r.iter().all(|x| !x.summary.is_empty()), "every release has a summary");
    }
}

//! THE MISSION GLOSSARY. Each Mission keeps its own words in GLOSSARY.md at its top, under "## Words", one line a word:
//! `- **Word**: meaning.` (the practice of Matt Pocock's grill-with-docs skill: tight meanings, written the moment they
//! are settled). Agents add words by editing the file, as the Mission's AGENTS.md tells them; the owner adds, changes
//! and removes them on the Rules screen. The rest of the file is kept word for word.
//! Flow: lib.rs glossary_view -> parse; glossary_save / glossary_remove -> check -> render.
//! Works with: lib.rs (glossary_view, glossary_save, glossary_remove), missions.rs (starter GLOSSARY.md),
//! ui/app-rules.js (This Mission's words), ui/samstage.js (Samantha answers from it).
use serde::{Deserialize, Serialize};

/// The glossary file at a Mission's top.
pub const FILE: &str = "GLOSSARY.md";
/// The heading of the words section.
const HEAD: &str = "## Words";
/// Most words read, so a huge file cannot slow the app.
pub const MAX: usize = 2000;

/// One word and what it means in this Mission.
#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct Word {
    pub term: String,
    pub meaning: String,
}

/// The text a new GLOSSARY.md starts with when the owner adds the first word to a Mission that has none.
pub const FRESH: &str = "# Glossary\n\nThe shared dictionary between the owner and every agent on this Mission: this project's own words, each with a\ntight meaning. Add a word the moment its meaning is settled with the owner, one line a word, and use that word every\ntime, never a near match. Meanings only, no notes on how the code works.\n\n## Words\n";

/// The byte range of the words section's body (after its heading, up to the next "## " heading or the end).
fn section(text: &str) -> Option<(usize, usize)> {
    let mut at = 0usize;
    let mut start = None;
    for line in text.split_inclusive('\n') {
        let t = line.trim_end();
        if start.is_none() && t == HEAD {
            start = Some(at + line.len());
        } else if let Some(s0) = start {
            if t.starts_with("## ") {
                return Some((s0, at));
            }
        }
        at += line.len();
    }
    start.map(|s0| (s0, text.len()))
}

/// Reads the words: lines `- **Word**: meaning` in the words section (or the whole file when it has no such heading,
/// so a glossary an agent wrote its own way still reads). A meaning may run on over indented lines.
pub fn parse(text: &str) -> Vec<Word> {
    let (a, b) = section(text).unwrap_or((0, text.len()));
    let mut out: Vec<Word> = Vec::new();
    for line in text[a..b].lines() {
        let l = line.trim_end();
        if let Some(rest) = l.trim_start().strip_prefix("- **") {
            let Some(end) = rest.find("**") else { continue };
            let term = rest[..end].trim().trim_end_matches(':').trim().to_string();
            let meaning = rest[end + 2..].trim_start().trim_start_matches(':').trim().to_string();
            if term.is_empty() {
                continue;
            }
            out.push(Word { term, meaning });
            if out.len() >= MAX {
                break;
            }
        } else if line.starts_with("  ") && !l.trim().is_empty() {
            if let Some(w) = out.last_mut() {
                w.meaning.push(' ');
                w.meaning.push_str(l.trim());
            }
        }
    }
    out
}

/// Checks a word before it is saved: a short term and a meaning on one line, without the marks the file uses.
pub fn check(w: &Word) -> Result<(), String> {
    let t = w.term.trim();
    if t.is_empty() || t.chars().count() > 80 {
        return Err("Give the word, up to 80 characters.".into());
    }
    let m = w.meaning.trim();
    if m.is_empty() || m.chars().count() > 600 {
        return Err("Say what it means, up to 600 characters.".into());
    }
    for f in [&w.term, &w.meaning] {
        if f.contains('\n') || f.contains('\r') || f.contains("**") {
            return Err("Keep it on one line, without ** marks.".into());
        }
    }
    Ok(())
}

/// Writes one word as its line.
pub fn line(w: &Word) -> String {
    let m = w.meaning.trim();
    format!(
        "- **{}**: {}{}",
        w.term.trim(),
        m,
        if m.ends_with(['.', '!', '?']) { "" } else { "." }
    )
}

/// The file with its words section rewritten, sorted A to Z; everything else is kept as it was.
pub fn render(text: &str, words: &[Word]) -> String {
    let mut sorted = words.to_vec();
    sorted.sort_by_key(|w| w.term.to_lowercase());
    let body = format!("\n{}\n", sorted.iter().map(line).collect::<Vec<_>>().join("\n"));
    let base = if text.trim().is_empty() { FRESH } else { text };
    match section(base) {
        Some((a, b)) => {
            let tail = &base[b..];
            format!(
                "{}{}{}{}",
                &base[..a],
                body,
                if tail.is_empty() { "" } else { "\n" },
                tail
            )
        }
        None => format!(
            "{}{}{HEAD}\n{}",
            base,
            if base.ends_with("\n\n") {
                ""
            } else if base.ends_with('\n') {
                "\n"
            } else {
                "\n\n"
            },
            body
        ),
    }
}

/// Adds a word, or changes the one named `was`; a second word with the same term (any case) is refused.
pub fn upsert(list: &mut Vec<Word>, w: Word, was: Option<&str>) -> Result<(), String> {
    let key = was.unwrap_or(&w.term).to_lowercase();
    let new = w.term.trim().to_lowercase();
    let clash = list
        .iter()
        .any(|x| x.term.to_lowercase() == new && (was.is_none() || x.term.to_lowercase() != key));
    if clash {
        return Err(format!("{} is already in the glossary", w.term.trim()));
    }
    let w = Word {
        term: w.term.trim().to_string(),
        meaning: w.meaning.trim().to_string(),
    };
    match list.iter_mut().find(|x| x.term.to_lowercase() == key) {
        Some(x) => *x = w,
        None if was.is_some() => return Err(format!("no word {} to change", was.unwrap_or(""))),
        None => list.push(w),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_read_and_write_back_with_the_rest_kept() {
        let t = "# Dream Street glossary\n\nIntro words.\n\n## Words\n\n- **Clue**: an object the player must find.\n- **Scene**: one dense picture\n  of a street.\n\n## Notes\nkeep me\n";
        let w = parse(t);
        assert_eq!(
            w,
            vec![
                Word {
                    term: "Clue".into(),
                    meaning: "an object the player must find.".into()
                },
                Word {
                    term: "Scene".into(),
                    meaning: "one dense picture of a street.".into()
                }
            ]
        );
        let mut list = w.clone();
        upsert(
            &mut list,
            Word {
                term: "Alley".into(),
                meaning: "a side street with hidden objects".into(),
            },
            None,
        )
        .unwrap();
        let out = render(t, &list);
        assert!(out.starts_with("# Dream Street glossary\n\nIntro words.\n\n## Words\n\n- **Alley**: a side street with hidden objects.\n- **Clue**"));
        assert!(out.ends_with("## Notes\nkeep me\n"));
        assert_eq!(parse(&out).len(), 3);
    }

    #[test]
    fn a_fresh_file_and_bad_words_are_handled() {
        let out = render(
            "",
            &[Word {
                term: "Run".into(),
                meaning: "one pass of the checks".into(),
            }],
        );
        assert!(out.starts_with("# Glossary") && out.contains("## Words\n\n- **Run**: one pass of the checks.\n"));
        assert!(check(&Word {
            term: "".into(),
            meaning: "x".into()
        })
        .is_err());
        assert!(check(&Word {
            term: "a\nb".into(),
            meaning: "x".into()
        })
        .is_err());
        let mut list = parse(&out);
        assert!(
            upsert(
                &mut list,
                Word {
                    term: "run".into(),
                    meaning: "again".into()
                },
                None
            )
            .is_err(),
            "same term, any case"
        );
        upsert(
            &mut list,
            Word {
                term: "Run".into(),
                meaning: "a new meaning".into(),
            },
            Some("Run"),
        )
        .unwrap();
        assert_eq!(list[0].meaning, "a new meaning");
    }

    #[test]
    fn a_glossary_without_the_heading_still_reads() {
        assert_eq!(parse("# G\n- **Hub**: the start screen.\n").len(), 1);
    }
}

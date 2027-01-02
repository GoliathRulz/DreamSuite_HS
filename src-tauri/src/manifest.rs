//! The bundled kit is checked against `kit/KIT-SOURCE.json` before the engine runs: every listed file must exist with
//! its recorded SHA-256, no other file may be present, and no file may be a link. A kit that fails is never run.
//! Flow: before the engine starts, check reads KIT-SOURCE.json and compares every kit file's hash; any change,
//! extra file or link stops it.
//! Works with: engine.rs and lib.rs (kit_dir), install.rs (live kit), tools/sync-kit.mjs (writes the manifest).

use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// The file in the kit folder that names the kit's source release.
pub const SOURCE_FILE: &str = "KIT-SOURCE.json";

#[derive(Deserialize, Debug, Clone)]
pub struct Source {
    pub version: String,
    #[serde(rename = "sotcCommit")]
    pub sotc_commit: String,
    pub files: BTreeMap<String, String>,
    /// Where `amazing3d/` came from (public repository, tag, commit), when the sync took it from there.
    #[serde(default)]
    pub amazing3d: Option<Pin>,
}

#[derive(Deserialize, Debug, Clone)]
pub struct Pin {
    pub version: String,
    pub commit: String,
}

/// Reads the kit's KIT-SOURCE.json manifest.
pub fn read_source(kit: &Path) -> Result<Source, String> {
    let text = fs::read_to_string(kit.join(SOURCE_FILE)).map_err(|e| format!("the kit has no {SOURCE_FILE}: {e}"))?;
    serde_json::from_str(&text).map_err(|e| format!("{SOURCE_FILE} is not valid: {e}"))
}

/// The sha256 of some bytes as hex text.
pub fn sha256_hex(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

/// The sha256 of one file as hex text.
fn sha256_file(p: &Path) -> Result<String, String> {
    let bytes = fs::read(p).map_err(|e| format!("cannot read {}: {e}", p.display()))?;
    Ok(hex::encode(Sha256::digest(&bytes)))
}

/// Every regular file under `dir`, as forward-slash paths relative to `dir`. A link anywhere is an error.
fn list_files(dir: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    let mut stack: Vec<PathBuf> = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for entry in fs::read_dir(&d).map_err(|e| format!("cannot list {}: {e}", d.display()))? {
            let entry = entry.map_err(|e| e.to_string())?;
            let meta = fs::symlink_metadata(entry.path()).map_err(|e| e.to_string())?;
            if meta.file_type().is_symlink() {
                return Err(format!("the kit holds a link, refused: {}", entry.path().display()));
            }
            if meta.is_dir() {
                stack.push(entry.path());
            } else if meta.is_file() {
                let rel = entry
                    .path()
                    .strip_prefix(dir)
                    .map_err(|e| e.to_string())?
                    .to_string_lossy()
                    .replace('\\', "/");
                out.push(rel);
            }
        }
    }
    out.sort();
    Ok(out)
}

/// Checks the kit; returns its source record when every file matches.
pub fn verify(kit: &Path) -> Result<Source, String> {
    let source = read_source(kit)?;
    if source.files.is_empty() {
        return Err("the kit's manifest lists no files".into());
    }
    let present = list_files(kit)?;
    for rel in &present {
        if rel == SOURCE_FILE {
            continue;
        }
        if !source.files.contains_key(rel) {
            return Err(format!("the kit holds a file its manifest does not list: {rel}"));
        }
    }
    for (rel, want) in &source.files {
        if rel.contains("..") || rel.starts_with('/') {
            return Err(format!("the manifest names a path outside the kit: {rel}"));
        }
        let got = sha256_file(&kit.join(rel)).map_err(|_| format!("the kit is missing {rel}"))?;
        if !got.eq_ignore_ascii_case(want) {
            return Err(format!("{rel} does not match the kit's manifest"));
        }
    }
    Ok(source)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("hs-manifest-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn write_kit(d: &Path, body: &str, listed_hash: Option<&str>) {
        fs::write(d.join("start.mjs"), body).unwrap();
        let hash = listed_hash
            .map(String::from)
            .unwrap_or_else(|| hex::encode(Sha256::digest(body.as_bytes())));
        let src = format!(r#"{{"version":"2.0.0","sotcCommit":"abc","files":{{"start.mjs":"{hash}"}}}}"#);
        fs::write(d.join(SOURCE_FILE), src).unwrap();
    }

    #[test]
    fn a_matching_kit_passes() {
        let d = temp("ok");
        write_kit(&d, "console.log(1)", None);
        assert_eq!(verify(&d).unwrap().version, "2.0.0");
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_changed_file_is_refused() {
        let d = temp("changed");
        write_kit(&d, "console.log(1)", Some(&"0".repeat(64)));
        assert!(verify(&d).unwrap_err().contains("does not match"));
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn an_extra_file_is_refused() {
        let d = temp("extra");
        write_kit(&d, "console.log(1)", None);
        fs::write(d.join("planted.mjs"), "evil()").unwrap();
        assert!(verify(&d).unwrap_err().contains("does not list"));
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_path_outside_the_kit_is_refused() {
        let d = temp("outside");
        fs::write(d.join("start.mjs"), "x").unwrap();
        fs::write(
            d.join(SOURCE_FILE),
            r#"{"version":"2.0.0","sotcCommit":"abc","files":{"start.mjs":"x","../secret":"x"}}"#,
        )
        .unwrap();
        assert!(verify(&d).is_err());
        fs::remove_dir_all(&d).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_link_is_refused() {
        let d = temp("link");
        write_kit(&d, "console.log(1)", None);
        std::os::unix::fs::symlink("/etc/hostname", d.join("link")).unwrap();
        assert!(verify(&d).unwrap_err().contains("link"));
        fs::remove_dir_all(&d).unwrap();
    }

    /// The 3D charts' three.js (ui/vendor/three/) is the npm release byte for byte, and the talking people's movement
    /// (ui/vendor/talk/) is the character rig kit's.
    #[test]
    fn vendored_scripts_are_the_recorded_releases() {
        for part in ["three", "talk"] {
            matches_its_record(part);
        }
    }

    /// Checks every file's sha256 in one ui/vendor folder against its VENDOR.json, and that nothing else is in the
    /// folder. A changed or added file fails until it is checked and recorded.
    fn matches_its_record(part: &str) {
        let dir = Path::new(crate::SRC_TAURI)
            .join("..")
            .join("ui")
            .join("vendor")
            .join(part);
        let rec: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(dir.join("VENDOR.json")).unwrap()).unwrap();
        let want = rec["sha256"].as_object().unwrap();
        for (name, sha) in want {
            assert_eq!(
                sha256_file(&dir.join(name)).unwrap(),
                sha.as_str().unwrap(),
                "{name} is not the recorded {part} file"
            );
        }
        for e in std::fs::read_dir(&dir).unwrap() {
            let n = e.unwrap().file_name().to_string_lossy().to_string();
            assert!(
                n == "VENDOR.json" || want.contains_key(&n),
                "{n} is in ui/vendor/{part} but not recorded"
            );
        }
    }

    /// The security badges (ui/badges.js) and Help's "Security badges" section say the same words, so the badge,
    /// search, Samantha's answers and her recorded voice never disagree.
    #[test]
    /// Every command the app registers is in the app manifest (build.rs) and allowed by a capability file, or the
    /// window gets "not allowed by ACL".
    fn every_registered_command_is_allowed() {
        let lib = include_str!("lib.rs");
        let build = include_str!("../build.rs");
        let caps = format!(
            "{}{}",
            include_str!("../capabilities/main.json"),
            include_str!("../capabilities/popout.json")
        );
        let list = &lib[lib.find("generate_handler![").expect("handler list") + 18..];
        let list = &list[..list.find(']').unwrap()];
        let mut n = 0;
        for c in list
            .split(|ch: char| ch == ',' || ch.is_whitespace())
            .filter(|c| !c.is_empty())
        {
            assert!(
                build.contains(&format!("\"{c}\"")),
                "{c} is registered but not in build.rs's app manifest"
            );
            let allow = format!("\"allow-{}\"", c.replace('_', "-"));
            assert!(
                caps.contains(&allow),
                "{c} is registered but no capability allows it ({allow})"
            );
            n += 1;
        }
        assert!(n > 50, "read {n} commands");
    }

    #[test]
    /// Every command that makes a window is async: Tauri documents that a synchronous one deadlocks WebView2 on
    /// Windows, leaving a blank white window.
    fn every_command_that_makes_a_window_is_async() {
        // The commands live in lib.rs and src/commands/, read as one text with the visibility words taken off.
        let mut all = include_str!("lib.rs").to_string();
        let dir = std::path::Path::new(crate::SRC_TAURI).join("src/commands");
        let mut files: Vec<_> = std::fs::read_dir(&dir)
            .expect("src/commands")
            .flatten()
            .map(|e| e.path())
            .collect();
        files.sort();
        for f in files {
            all.push('\n');
            all.push_str(&std::fs::read_to_string(&f).expect("a command file"));
        }
        let lib = all.replace("\npub(crate) ", "\n");
        let mut n = 0;
        for (at, _) in lib.match_indices("WebviewWindowBuilder::new(") {
            let before = &lib[..at];
            let f = before
                .rfind("\nfn ")
                .max(before.rfind("\nasync fn "))
                .expect("a function around the window");
            let head = &lib[f + 1..f + 60.min(lib.len() - f - 1)];
            assert!(
                head.starts_with("async fn "),
                "a window is made in a synchronous function: {head}"
            );
            n += 1;
        }
        assert!(n >= 3, "found {n} windows");
    }

    #[test]
    fn security_badges_match_the_help_page() {
        let js = include_str!("../../ui/badges.js");
        let help = include_str!("../../ui/help.html");
        let sec = &help[help
            .find("id=\"m-badges\"")
            .expect("Help has a Security badges section")..];
        let sec = &sec[..sec.find("</section>").unwrap()];
        let mut n = 0;
        // A string in single or double quotes, as the formatter picks: the quote, then the text, then the same quote.
        let unq = |l: &str, key: &str| {
            let r = l.trim().strip_prefix(key)?;
            let q = r.chars().next().filter(|c| *c == '\'' || *c == '"')?;
            let body = r[1..].trim_end_matches(" },").trim_end_matches(',').strip_suffix(q)?;
            Some(body.replace(&format!("\\{q}"), &q.to_string()))
        };
        let lines: Vec<&str> = js.lines().collect();
        for (i, line) in lines.iter().enumerate() {
            let Some(text) = unq(line, "text: ") else { continue };
            // Each badge says what it is (text) and then what that area of security does (more), on the next line.
            let more = lines
                .get(i + 1)
                .and_then(|l| unq(l, "more: "))
                .expect("every badge has a more line after its text");
            let html = format!("{text} {more}").replace('&', "&amp;").replace('<', "&lt;");
            assert!(
                sec.contains(&format!("<p>{html}</p>")),
                "Help's Security badges section lacks: {text}"
            );
            n += 1;
        }
        assert!(n >= 10, "badges.js has {n} badges");
    }

    /// Samantha's recorded voice (ui/voice/, tools/samantha-voice.mjs) is made from the help page's sentences. When
    /// the help changes, the clips are behind: this fails until the tool is run again, so she never reads old words.
    #[test]
    fn samantha_voice_matches_the_help_page() {
        // Hashed with LF line ends, as tools/samantha-voice.mjs does: a Windows checkout turns them into CRLF, and a
        // build once failed only on that.
        let help = String::from_utf8_lossy(include_bytes!("../../ui/help.html")).replace("\r\n", "\n");
        let lines = include_str!("../../ui/voice/lines.js");
        let want = sha256_hex(help.as_bytes());
        assert!(
            lines.contains(&format!("\"help_sha256\":\"{want}\"")),
            "ui/help.html changed after Samantha's voice was recorded: run node tools/samantha-voice.mjs --models <folder>"
        );
        // Every clip it names is in the folder.
        let dir = std::path::Path::new(crate::SRC_TAURI).join("../ui/voice");
        for name in lines.split('"').filter(|t| t.ends_with(".ogg")) {
            assert!(dir.join(name).is_file(), "ui/voice/{name} is missing");
        }
    }

    /// Samantha's stage (ui/samstage.js) answers from ui/help-pack.js, the help page's sections packed by
    /// tools/help-pack.mjs (the window cannot read help.html itself). When the help changes, the pack is behind.
    #[test]
    fn samanthas_stage_pack_matches_the_help_page() {
        let help = String::from_utf8_lossy(include_bytes!("../../ui/help.html")).replace("\r\n", "\n");
        let pack = include_str!("../../ui/help-pack.js");
        assert!(
            pack.contains(&format!("\"help_sha256\":\"{}\"", sha256_hex(help.as_bytes()))),
            "ui/help.html changed after ui/help-pack.js was made: run node tools/help-pack.mjs"
        );
    }
}

//! The signed browser the checks drive. On Windows the checks use Google Chrome or Microsoft Edge already installed on
//! the computer: both are signed by their makers, so Smart App Control lets them run, and nothing is downloaded. Other
//! systems keep Playwright's Chromium.
//!
//! Flow: initiate.rs (the first test's browser step and its runs) and engine.rs (every engine run) call `found` and
//! pass the path to the mission's checks as CHROME_PATH (the kit's VR runner) and CHROMIUM_PATH (the kit's device size
//! walk and play tester). `allow_in_mission` lists CHROMIUM_PATH in the mission's harness.config.json "suiteEnv", as
//! the kit asks for a variable its suites may see (kit bin/suite-env.mjs; CHROME_PATH is already on the kit's own
//! list).
//! Works with: initiate.rs, engine.rs, kit vr/chrome.mjs, kit adaptive/adaptive-run.mjs, kit playtest/engine.mjs.
use std::path::{Path, PathBuf};

/// Finds the installed Chrome or Edge, from fixed install places under Program Files only (never a path from the page).
pub fn found() -> Option<PathBuf> {
    if !cfg!(windows) {
        return None;
    }
    let mut roots: Vec<PathBuf> = Vec::new();
    for k in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Some(v) = std::env::var_os(k) {
            roots.push(PathBuf::from(v));
        }
    }
    if roots.is_empty() {
        roots.push(PathBuf::from(r"C:\Program Files"));
        roots.push(PathBuf::from(r"C:\Program Files (x86)"));
    }
    let rels = [
        ["Google", "Chrome", "Application", "chrome.exe"],
        ["Microsoft", "Edge", "Application", "msedge.exe"],
    ];
    for rel in rels {
        for r in &roots {
            let p = rel.iter().fold(r.clone(), |p, s| p.join(s));
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

/// Its plain name for the step's message: "Google Chrome" or "Microsoft Edge".
pub fn name(p: &Path) -> &'static str {
    if p.to_string_lossy().to_ascii_lowercase().ends_with("msedge.exe") {
        "Microsoft Edge"
    } else {
        "Google Chrome"
    }
}

/// Adds the browser's path to a program's environment, for the kit's two names.
pub fn add_env(cmd: &mut std::process::Command) {
    if let Some(p) = found() {
        cmd.env("CHROME_PATH", &p).env("CHROMIUM_PATH", &p);
    }
}

/// Lets the mission's suites see CHROMIUM_PATH: adds it to harness.config.json "suiteEnv" when missing. Says whether it
/// changed the file. A file that is not a JSON object is left alone.
pub fn allow_in_mission(dir: &Path) -> bool {
    let f = dir.join("harness.config.json");
    let Ok(text) = std::fs::read_to_string(&f) else {
        return false;
    };
    if text.len() > 1024 * 1024 {
        return false;
    }
    let Ok(mut v) = serde_json::from_str::<serde_json::Value>(&text) else {
        return false;
    };
    let Some(o) = v.as_object_mut() else { return false };
    let list = o.entry("suiteEnv").or_insert_with(|| serde_json::json!([]));
    let Some(a) = list.as_array_mut() else { return false };
    if a.iter().any(|x| {
        x.as_str()
            .map(|s| s.eq_ignore_ascii_case("CHROMIUM_PATH"))
            .unwrap_or(false)
    }) {
        return false;
    }
    a.push(serde_json::json!("CHROMIUM_PATH"));
    let out = serde_json::to_string_pretty(&v).unwrap_or(text) + "\n";
    std::fs::write(&f, out).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_mission_lets_its_suites_see_the_browser_once() {
        let d = std::env::temp_dir().join(format!("ds-browser-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join("harness.config.json"), "{\"suites\":[\"check:unit\"]}").unwrap();
        assert!(allow_in_mission(&d));
        assert!(!allow_in_mission(&d), "added once");
        let v: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(d.join("harness.config.json")).unwrap()).unwrap();
        assert_eq!(v["suiteEnv"], serde_json::json!(["CHROMIUM_PATH"]));
        assert_eq!(v["suites"], serde_json::json!(["check:unit"]), "nothing else changes");
        std::fs::write(d.join("harness.config.json"), "[1]").unwrap();
        assert!(!allow_in_mission(&d), "not an object: left alone");
        let _ = std::fs::remove_dir_all(&d);
        assert_eq!(name(Path::new(r"C:\x\msedge.exe")), "Microsoft Edge");
        if !cfg!(windows) {
            assert!(found().is_none(), "other systems keep Playwright's Chromium");
        }
    }
}

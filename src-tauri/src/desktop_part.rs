//! THE DESKTOP APP PART (web vs installed, 2026-12-14): turns a Mission's pages into its own installable Windows app
//! with signed updates, the same way the Dream Street starter is built. The files live in ../desktop-part/ and are
//! compiled into DreamSuite, so the page can name none of them; {{NAME}}, {{ID}} and {{CRATE}} are filled from the
//! Mission's card, and a public key the app made (signkey.rs) goes in when there is one.
//! Flow: lib.rs mission_desktop_add -> files -> fill -> lib.rs write_no_link for each file -> package_json.
//! Works with: lib.rs (mission_desktop_add), ../desktop-part/ (the files), signkey.rs (.harness/signing-key.pub).

/// Every file of the part: where it goes in the Mission, its bytes, and whether its text gets the Mission's names.
pub const FILES: &[(&str, &[u8], bool)] = &[
    (
        ".github/workflows/desktop.yml",
        include_bytes!("../desktop-part/.github/workflows/desktop.yml"),
        true,
    ),
    (
        "desktop/desktop.css",
        include_bytes!("../desktop-part/desktop/desktop.css"),
        true,
    ),
    (
        "desktop/desktop.js",
        include_bytes!("../desktop-part/desktop/desktop.js"),
        true,
    ),
    (
        "docs/DESKTOP.md",
        include_bytes!("../desktop-part/docs/DESKTOP.md"),
        true,
    ),
    (
        "icon-source.svg",
        include_bytes!("../desktop-part/icon-source.svg"),
        false,
    ),
    (
        "src-tauri/Cargo.toml",
        include_bytes!("../desktop-part/src-tauri/Cargo.toml"),
        true,
    ),
    (
        "src-tauri/build.rs",
        include_bytes!("../desktop-part/src-tauri/build.rs"),
        true,
    ),
    (
        "src-tauri/capabilities/main.json",
        include_bytes!("../desktop-part/src-tauri/capabilities/main.json"),
        true,
    ),
    (
        "src-tauri/icons/128x128.png",
        include_bytes!("../desktop-part/src-tauri/icons/128x128.png"),
        false,
    ),
    (
        "src-tauri/icons/128x128@2x.png",
        include_bytes!("../desktop-part/src-tauri/icons/128x128@2x.png"),
        false,
    ),
    (
        "src-tauri/icons/32x32.png",
        include_bytes!("../desktop-part/src-tauri/icons/32x32.png"),
        false,
    ),
    (
        "src-tauri/icons/icon.ico",
        include_bytes!("../desktop-part/src-tauri/icons/icon.ico"),
        false,
    ),
    (
        "src-tauri/icons/icon.png",
        include_bytes!("../desktop-part/src-tauri/icons/icon.png"),
        false,
    ),
    (
        "src-tauri/src/lib.rs",
        include_bytes!("../desktop-part/src-tauri/src/lib.rs"),
        true,
    ),
    (
        "src-tauri/src/main.rs",
        include_bytes!("../desktop-part/src-tauri/src/main.rs"),
        true,
    ),
    (
        "src-tauri/tauri.conf.json",
        include_bytes!("../desktop-part/src-tauri/tauri.conf.json"),
        true,
    ),
    (
        "tools/pack-desktop.mjs",
        include_bytes!("../desktop-part/tools/pack-desktop.mjs"),
        true,
    ),
];

/// The scripts the part adds to package.json (an existing script of the same name is kept as it is).
pub const SCRIPTS: &[(&str, &str)] = &[
    ("check:desktop", "node tools/pack-desktop.mjs --check"),
    ("desktop:pack", "node tools/pack-desktop.mjs"),
    ("desktop:dev", "tauri dev"),
    ("desktop:build", "tauri build"),
    ("desktop:icons", "tauri icon icon-source.svg"),
];
/// The Tauri command line, pinned to the version DreamSuite itself builds with.
pub const CLI: (&str, &str) = ("@tauri-apps/cli", "2.13.0");
/// Lines the part adds to .gitignore so packed pages and Rust builds are never committed.
pub const IGNORE: &[&str] = &["desktop-dist/", "src-tauri/target/", "src-tauri/gen/"];

/// The Mission's name as the app shows it: letters, digits, spaces and . _ - only (it goes into Rust, TOML, JSON,
/// JavaScript and YAML text, so nothing that could end a string or a comment gets in), at most 60 characters.
pub fn safe_name(name: &str, id: &str) -> String {
    let s: String = name
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '.' | '_' | '-'))
        .take(60)
        .collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.is_empty() {
        id.to_string()
    } else {
        s
    }
}

/// A public key the app made, when it looks like one (base64 only): anything else is left out.
pub fn safe_pubkey(text: &str) -> Option<String> {
    let t = text.trim();
    (t.len() >= 40
        && t.len() <= 1024
        && t.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'+' || b == b'/' || b == b'='))
    .then(|| t.to_string())
}

/// One file's bytes with the Mission's names (and public key) filled in.
pub fn fill(bytes: &[u8], text: bool, name: &str, id: &str, pubkey: Option<&str>) -> Vec<u8> {
    if !text {
        return bytes.to_vec();
    }
    let mut s = String::from_utf8_lossy(bytes)
        .replace("{{NAME}}", name)
        .replace("{{ID}}", id)
        .replace("{{CRATE}}", &id.replace('-', "_"));
    if let Some(k) = pubkey {
        s = s.replace("OWNER_PUBLIC_KEY_GOES_HERE", k);
    }
    s.into_bytes()
}

/// package.json with the part's scripts and the pinned Tauri command line added; a new one when there is none.
/// Refuses a file that is not a JSON object, so nothing of the owner's is lost.
pub fn package_json(old: Option<&str>, id: &str) -> Result<String, String> {
    let mut v: serde_json::Value = match old {
        Some(t) => serde_json::from_str(t)
            .map_err(|e| format!("package.json is not valid JSON ({e}); fix it first, then add the desktop app"))?,
        None => serde_json::json!({ "name": id, "version": "0.1.0", "private": true }),
    };
    let o = v.as_object_mut().ok_or("package.json is not a JSON object")?;
    let scripts = o.entry("scripts").or_insert_with(|| serde_json::json!({}));
    let scripts = scripts
        .as_object_mut()
        .ok_or("package.json \"scripts\" is not an object")?;
    for (k, c) in SCRIPTS {
        scripts
            .entry(*k)
            .or_insert_with(|| serde_json::Value::String((*c).into()));
    }
    let dev = o.entry("devDependencies").or_insert_with(|| serde_json::json!({}));
    let dev = dev
        .as_object_mut()
        .ok_or("package.json \"devDependencies\" is not an object")?;
    dev.entry(CLI.0)
        .or_insert_with(|| serde_json::Value::String(CLI.1.into()));
    Ok(serde_json::to_string_pretty(&v).map_err(|e| e.to_string())? + "\n")
}

/// .gitignore with the part's lines added where they are missing.
pub fn gitignore(old: &str) -> String {
    let have: Vec<&str> = old.lines().map(str::trim).collect();
    let mut out = old.to_string();
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
    for l in IGNORE {
        if !have.contains(l) {
            out.push_str(l);
            out.push('\n');
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every file in ../desktop-part/ is in FILES (a new one cannot be forgotten), and every placeholder is filled.
    #[test]
    fn every_part_file_is_listed_and_filled() {
        let root = std::path::Path::new(crate::SRC_TAURI).join("desktop-part");
        let mut on_disk = vec![];
        let mut stack = vec![root.clone()];
        while let Some(d) = stack.pop() {
            for e in std::fs::read_dir(&d).unwrap().flatten() {
                let p = e.path();
                if p.is_dir() {
                    stack.push(p)
                } else {
                    on_disk.push(p.strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/"));
                }
            }
        }
        on_disk.sort();
        let mut listed: Vec<String> = FILES.iter().map(|f| f.0.to_string()).collect();
        listed.sort();
        assert_eq!(on_disk, listed);
        for (rel, bytes, text) in FILES {
            let out = String::from_utf8_lossy(&fill(
                bytes,
                *text,
                "Notes Hub",
                "notes-hub",
                Some("dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk="),
            ))
            .to_string();
            for ph in ["{{NAME}}", "{{ID}}", "{{CRATE}}"] {
                assert!(!out.contains(ph), "{rel} still has {ph}");
            }
        }
    }

    /// A name with quotes, braces or comment marks cannot break out of the files it goes into.
    #[test]
    fn a_name_cannot_break_out_of_the_files() {
        assert_eq!(safe_name("Notes \"Hub\"'); drop */ {x}\n", "n"), "Notes Hub drop x");
        assert_eq!(safe_name("\"'`", "notes-hub"), "notes-hub");
        assert!(safe_pubkey("abc\"; evil").is_none());
        assert!(safe_pubkey("dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk=").is_some());
    }

    /// package.json keeps everything the owner had, adds only what is missing, and a broken one is refused.
    #[test]
    fn package_json_keeps_the_owners_and_adds_the_part() {
        let out = package_json(
            Some(r#"{"name":"x","scripts":{"test":"node --test","desktop:build":"mine"},"dependencies":{"a":"1"}}"#),
            "x",
        )
        .unwrap();
        let v: serde_json::Value = serde_json::from_str(&out).unwrap();
        assert_eq!(v["scripts"]["test"], "node --test");
        assert_eq!(v["scripts"]["desktop:build"], "mine");
        assert_eq!(v["scripts"]["check:desktop"], "node tools/pack-desktop.mjs --check");
        assert_eq!(v["devDependencies"]["@tauri-apps/cli"], "2.13.0");
        assert_eq!(v["dependencies"]["a"], "1");
        assert!(package_json(Some("{ not json"), "x").is_err());
        assert!(package_json(Some("[1]"), "x").is_err());
        assert_eq!(
            gitignore("node_modules/\ndesktop-dist/"),
            "node_modules/\ndesktop-dist/\nsrc-tauri/target/\nsrc-tauri/gen/\n"
        );
    }
}

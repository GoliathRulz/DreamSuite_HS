//! Tests for bringin.rs: the source check, the copy leaving the original byte for byte the same, rebuilt folders and
//! links left out, and the scan naming secrets, agent settings and what the project is built with.
//! Flow: cargo test runs each case in a throwaway folder and removes it after.
//! Works with: bringin.rs (the code under test), missions.rs (bring_in).

use super::*;

/// A throwaway folder for one case, under the build's own target folder: on Windows the system temp folder sits inside
/// AppData, which check_source refuses on purpose.
fn temp(name: &str) -> PathBuf {
    let d = Path::new(crate::SRC_TAURI)
        .join("target")
        .join(format!("hs-bi-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}

/// Every file under a folder with its bytes, to prove the original did not change.
fn snapshot(dir: &Path) -> Vec<(String, Vec<u8>)> {
    let mut out = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for e in fs::read_dir(&d).unwrap().flatten() {
            let m = fs::symlink_metadata(e.path()).unwrap();
            if m.is_dir() {
                stack.push(e.path());
            } else if m.is_file() {
                out.push((e.path().display().to_string(), fs::read(e.path()).unwrap()));
            }
        }
    }
    out.sort();
    out
}

#[test]
fn the_source_must_be_a_real_project_folder_outside_the_workspace() {
    let d = temp("src");
    let ws = d.join("ws");
    let proj = d.join("proj");
    fs::create_dir_all(ws.join("projects/x")).unwrap();
    fs::create_dir_all(&proj).unwrap();
    assert!(check_source(&proj, &ws).is_ok());
    assert!(
        check_source(&ws.join("projects/x"), &ws).is_err(),
        "inside the workspace"
    );
    assert!(check_source(&d, &ws).is_err(), "holds the workspace");
    assert!(check_source(Path::new("/"), &ws).is_err(), "a drive's top");
    fs::write(d.join("f.txt"), "x").unwrap();
    assert!(check_source(&d.join("f.txt"), &ws).is_err(), "a file");
    assert!(check_source(&d.join("missing"), &ws).is_err());
    if let Some(h) = dirs::home_dir() {
        assert!(check_source(&h, &ws).is_err(), "the home folder");
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(&proj, d.join("link")).unwrap();
        assert!(check_source(&d.join("link"), &ws).is_err(), "a link");
        assert!(check_source(Path::new("/etc"), &ws).is_err(), "a system folder");
    }
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn the_copy_leaves_the_original_unchanged_and_skips_rebuilt_folders_and_links() {
    let d = temp("copy");
    let src = d.join("proj");
    fs::create_dir_all(src.join("src")).unwrap();
    fs::create_dir_all(src.join("node_modules/lib")).unwrap();
    fs::create_dir_all(src.join("target")).unwrap();
    fs::create_dir_all(src.join("rs/target")).unwrap();
    fs::create_dir_all(src.join(".dreamsuite")).unwrap();
    fs::write(
        src.join("package.json"),
        r#"{"name":"p","dependencies":{"express":"^5"}}"#,
    )
    .unwrap();
    fs::write(src.join("src/app.js"), "console.log(1)\n").unwrap();
    fs::write(src.join("node_modules/lib/x.js"), "x").unwrap();
    fs::write(src.join("target/keep.txt"), "not rust").unwrap();
    fs::write(src.join("rs/Cargo.toml"), "[package]\nname='r'\n").unwrap();
    fs::write(src.join("rs/target/big.bin"), "bin").unwrap();
    fs::write(src.join(".dreamsuite/mission.json"), "{}").unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink("/etc", src.join("out")).unwrap();
    let before = snapshot(&src);
    let dst = d.join("copy");
    let mut r = Report::default();
    copy_tree(&src, &dst, &mut r).unwrap();
    assert_eq!(snapshot(&src), before, "the original is byte for byte the same");
    assert!(dst.join("src/app.js").is_file());
    assert!(
        dst.join("target/keep.txt").is_file(),
        "a target folder without Cargo.toml is kept"
    );
    assert!(!dst.join("node_modules").exists() && !dst.join("rs/target").exists());
    assert!(!dst.join(".dreamsuite").exists(), "an older card never comes along");
    assert_eq!(r.left_out, vec!["node_modules".to_string(), "rs/target".to_string()]);
    #[cfg(unix)]
    {
        assert_eq!(r.links_skipped, 1);
        assert!(fs::symlink_metadata(dst.join("out")).is_err());
    }
    assert_eq!(r.files, 4);
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn the_scan_names_secrets_agent_settings_and_the_stack_without_the_secret_text() {
    let d = temp("scan");
    fs::create_dir_all(d.join("server")).unwrap();
    fs::write(d.join(".env"), "TOKEN=x\n").unwrap();
    let key = format!("{}{}", "ghp_", "a".repeat(36));
    fs::write(d.join("server/config.js"), format!("const k = '{key}';\n")).unwrap();
    fs::write(d.join(".mcp.json"), "{}").unwrap();
    fs::write(d.join("requirements.txt"), "flask==3.0\n").unwrap();
    let mut r = Report::default();
    scan(&d, &mut r);
    assert_eq!(r.secret_files, vec![".env".to_string()]);
    assert!(
        r.secret_hits
            .iter()
            .any(|h| h.file == "server/config.js" && h.line == 1),
        "{:?}",
        r.secret_hits
    );
    let json = serde_json::to_string(&r).unwrap();
    assert!(!json.contains(&key), "the key text never enters the report");
    assert_eq!(r.agent_files, vec![".mcp.json".to_string()]);
    assert_eq!(r.parts, vec!["server".to_string()]);
    assert!(!r.stack.is_empty(), "requirements.txt names the stack");
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn a_missing_name_comes_from_the_folder_or_the_repository() {
    assert_eq!(default_name("C:\\Users\\me\\code\\Notes API\\"), "Notes API");
    assert_eq!(default_name("/home/me/shop"), "shop");
    assert_eq!(default_name("GoliathRulz/notes.git"), "notes");
}

#[test]
/// Clones a small public repository; runs only with DS_NET_TESTS=1, since the test machine may have no network.
fn a_public_repository_clones_and_a_look_alike_is_refused() {
    assert!(clone("https://evil.example/octocat/Hello-World", Path::new("/tmp/never")).is_err());
    if std::env::var("DS_NET_TESTS").ok().as_deref() != Some("1") {
        return;
    }
    let d = temp("clone");
    let dst = d.join("hello");
    clone("octocat/Hello-World", &dst).unwrap();
    assert!(dst.join(".git").is_dir() && dst.join("README").is_file());
    let _ = fs::remove_dir_all(&d);
}

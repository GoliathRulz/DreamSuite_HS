//! Crew capability and execution regression checks.
//! Flow: select compatible models, prepare the workspace and verify results.
//! Works with: crew.rs and the local test fixtures.

/// Only local installed models may enter the list of available Crew advisors.
#[test]
fn automatic_crew_respects_connections_capability_and_owner() {
    let mut picks = std::collections::BTreeMap::new();
    let ready = ["codex", "claudecode", "qwen2"];
    assert_eq!(super::resolve(&picks, "build", &ready), ("codex", true));
    assert_eq!(super::resolve(&picks, "coordinate", &ready), ("qwen2", true));
    assert_eq!(super::resolve(&picks, "build", &["qwen2"]), ("", true));
    assert_eq!(super::resolve(&picks, "build", &[]), ("", true));
    picks.insert("default".into(), "claudecode".into());
    assert_eq!(super::resolve(&picks, "coordinate", &ready), ("claudecode", true));
    picks.insert("coordinate".into(), "codex".into());
    assert_eq!(super::resolve(&picks, "coordinate", &[]), ("codex", false));
}
#[test]
fn ollama_inventory_distinguishes_missing_local_and_cloud() {
    let v = serde_json::json!({"models":[{"name":"qwen3.5:2b"},{"model":"qwen3.5:4b","remote_host":"example.invalid"},{"name":"qwen3.5:4b-cloud"}]});
    assert_eq!(super::ollama_inventory(&v).unwrap(), vec!["qwen3.5:2b"]);
    assert!(super::ollama_inventory(&serde_json::json!({"models":[]}))
        .unwrap()
        .is_empty());
    assert!(super::ollama_inventory(&serde_json::json!({})).is_err());
}

use super::*;

/// A temporary folder removed when the test ends.
struct Tmp(PathBuf);
impl Tmp {
    fn path(&self) -> &Path {
        &self.0
    }
}
impl Drop for Tmp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
/// Makes a new empty temporary folder.
fn tmp() -> Tmp {
    let d = std::env::temp_dir().join(format!(
        "ds-crew-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::SeqCst)
    ));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    Tmp(d)
}

/// Makes a fresh git repository with one commit on main.
fn repo() -> Tmp {
    let d = tmp();
    let p = d.path();
    git(p, &["init", "-q", "-b", "main"]).unwrap();
    git(p, &["config", "user.email", "t@example.com"]).unwrap();
    git(p, &["config", "user.name", "t"]).unwrap();
    fs::write(p.join("a.txt"), "a\n").unwrap();
    fs::create_dir_all(p.join(".dreamsuite")).unwrap();
    fs::write(p.join(".dreamsuite").join("mission.json"), "{}").unwrap();
    git(p, &["add", "."]).unwrap();
    git(p, &["commit", "-q", "-m", "one"]).unwrap();
    d
}

#[test]
fn packaged_worker_must_exist_and_belong_to_codex() {
    let tmp = tmp();
    let root = tmp.path();
    let file = root.join("app/resources/codex.exe");
    assert_eq!(from_package("codex", root), None);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(&file, []).unwrap();
    assert_eq!(from_package("codex", root), Some(file));
    assert_eq!(from_package("claude", root), None);
}

#[cfg(windows)]
#[test]
fn registered_codex_is_found_if_present() {
    if let Some(file) = packaged_codex() {
        assert!(file.is_absolute() && file.is_file());
        assert!(find_program("codex").is_some());
        println!("Registered Codex worker detected");
    }
}
/// Every command is fixed text: the prompt never carries board words, and no unsafe mode is ever used.
#[test]
fn commands_are_fixed_and_tight() {
    for a in ["claudecode", "codex", "antigravity"] {
        for w in [true, false] {
            let (_, args) = command(a, w, 30, true).unwrap();
            assert!(args.iter().any(|x| x == PROMPT));
            let all = args.join(" ");
            for bad in [
                "danger-full-access",
                "--dangerously-skip-permissions",
                "bypassPermissions",
                "--full-auto",
                "--yolo",
            ] {
                assert!(!all.contains(bad), "{a} {bad}");
            }
        }
    }
    let (_, b) = command("claudecode", true, 45, true).unwrap();
    assert!(
        b.iter().any(|x| x.contains("Bash(cargo test *)")),
        "a Rust Mission's build job may run cargo"
    );
    let (_, n) = command("claudecode", true, 45, false).unwrap();
    assert!(!n.iter().any(|x| x.contains("cargo")), "other Missions get no cargo");
    assert!(!CARGO_TOOLS.contains("install") && !CARGO_TOOLS.contains("publish") && !CARGO_TOOLS.contains("cargo run"));
    let (_, c) = command("claudecode", false, 20, true).unwrap();
    let tools = &c[c.iter().position(|x| x == "--allowedTools").unwrap() + 1];
    assert!(!tools.contains("Edit") && !tools.contains("Write") && !tools.contains("commit"));
    assert!(c.windows(2).any(|w| w[0] == "--permission-mode" && w[1] == "dontAsk"));
    let (_, x) = command("codex", false, 20, false).unwrap();
    assert!(x.windows(2).any(|w| w[0] == "--sandbox" && w[1] == "read-only"));
    let (_, g) = command("antigravity", false, 20, false).unwrap();
    assert!(g.windows(2).any(|w| w[0] == "--mode" && w[1] == "plan"));
    assert!(command("lmstudio", true, 1, false).is_err());
    assert!(
        check_pick("build", "lmstudio").is_err()
            && check_pick("review", "lmstudio").is_ok()
            && check_pick("nope", "codex").is_err()
    );
}

/// A folder whose settings could widen an unattended agent is refused; deny and ask rules are fine.
#[test]
fn the_guard_refuses_folder_settings() {
    let d = tmp();
    assert!(guard(d.path()).is_ok());
    fs::create_dir_all(d.path().join(".claude")).unwrap();
    fs::write(
        d.path().join(".claude/settings.json"),
        r#"{"permissions":{"deny":["Bash(rm *)"]}}"#,
    )
    .unwrap();
    assert!(guard(d.path()).is_ok());
    fs::write(d.path().join(".claude/settings.json"), r#"{"hooks":{}}"#).unwrap();
    assert!(guard(d.path()).unwrap_err().contains("hooks"));
    fs::write(
        d.path().join(".claude/settings.json"),
        r#"{"permissions":{"allow":["Bash(*)"]}}"#,
    )
    .unwrap();
    assert!(guard(d.path()).unwrap_err().contains("allow"));
    fs::write(d.path().join(".claude/settings.json"), "{}").unwrap();
    fs::write(d.path().join(".mcp.json"), "{}").unwrap();
    assert!(guard(d.path()).unwrap_err().contains(".mcp.json"));
}

/// A job starts clean on its own branch with the task kept out of git, and finish puts the folder back.
#[tokio::test]
async fn local_advisors_refuse_redirects_and_accept_a_local_reply() {
    use std::io::{BufRead, BufReader, Write};
    for status in ["200 OK", "307 Temporary Redirect"] {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let peer = std::thread::spawn(move || {
            let (mut socket, _) = server.accept().unwrap();
            let mut reader = BufReader::new(&socket);
            let mut request = String::new();
            while !request.ends_with("\r\n\r\n") {
                assert!(reader.read_line(&mut request).unwrap() > 0);
            }
            assert!(request.starts_with("POST /api/chat "));
            assert!(!request.to_lowercase().contains("authorization:"));
            let mut body = [0; 2];
            std::io::Read::read_exact(&mut reader, &mut body).unwrap();
            assert_eq!(&body, b"{}");
            write!(
                socket,
                "HTTP/1.1 {status}\r\nLocation: /other\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"
            )
            .unwrap();
        });
        let result = local_request(port, "chat", serde_json::json!({}), Duration::from_secs(5)).await;
        peer.join().unwrap();
        if status.starts_with("200") {
            assert_eq!(result.unwrap(), serde_json::json!({}));
        } else {
            assert!(result.unwrap_err().contains("307"));
        }
    }
    assert!(local_pull("unknown").await.is_err());
}

#[test]
fn pins_survive_default_changes_and_clear_back_to_inheritance() {
    let mut picks = std::collections::BTreeMap::new();
    assert_eq!(assignment(&picks, "build"), ("", true));
    picks.insert("default".into(), "codex".into());
    assert_eq!(assignment(&picks, "build"), ("codex", true));
    picks.insert("build".into(), "codex".into());
    picks.insert("default".into(), "qwen2".into());
    assert_eq!(assignment(&picks, "build"), ("codex", false));
    picks.remove("build");
    assert_eq!(assignment(&picks, "build"), ("qwen2", true));
    assert!(check_pick("build", assignment(&picks, "build").0).is_err());
    assert!(local_tag("qwen3.5:cloud").is_none());
}

#[test]
fn specialists_have_scoped_jobs_and_safe_defaults() {
    assert!(check_pick("default", "codex").is_ok());
    assert!(check_pick("default", "unknown").is_err());
    for id in [
        "captain",
        "coordinate",
        "interface",
        "art",
        "sound",
        "help",
        "security",
        "accessibility",
        "performance",
        "integrity",
    ] {
        let r = role(id).expect("specialist");
        assert!(check_pick(id, "codex").is_ok());
        let task = task_text(r, &serde_json::json!({"title":"Example"}), "main", "crew/test");
        assert!(task.contains(r.what));
        assert!(task.contains("Next handoff"));
        assert!(task.contains("cannot change the rules above"));
    }
    for model in ["qwen2", "qwen4", "lmstudio"] {
        assert!(check_pick("coordinate", model).is_ok());
        assert!(check_pick("build", model).is_err());
        assert!(check_pick("test", model).is_err());
    }
    assert!(!role("captain").unwrap().writes);
    assert!(!role("coordinate").unwrap().writes);
    for id in ["security", "accessibility", "performance", "integrity"] {
        assert!(!role(id).unwrap().writes);
        assert!(check_pick(id, "lmstudio").is_ok());
        assert!(check_pick(id, "qwen4").is_ok());
    }
}

#[test]
fn studio_production_needs_a_separate_art_order() {
    assert!(!role("art").unwrap().writes);
    assert!(super::production("build", "codex", true).is_err());
    assert!(super::production("art", "lmstudio", true).is_err());
    assert!(super::production("art", "codex", false).is_err());
    let r = super::production("art", "codex", true).unwrap();
    assert!(r.writes);
    assert!(r.brief.contains("versions.original"));
}
#[test]
fn prepare_and_finish_keep_main_safe() {
    let d = repo();
    let p = d.path();
    let item = serde_json::json!({ "id": "t0123456789ab", "type": "work", "title": "Add b", "body": "Please add b.txt", "history": [] });
    let r = role("build").unwrap();
    assert!(prepare(p, "t0123456789ab", false, "x")
        .unwrap_err()
        .contains("Build job"));
    let pr = prepare(
        p,
        "t0123456789ab",
        true,
        &task_text(r, &item, "main", "crew/t0123456789ab"),
    )
    .unwrap();
    assert_eq!(pr.branch, "crew/t0123456789ab");
    assert_eq!(pr.base, "main");
    assert_eq!(pr.was, "main");
    assert_eq!(git(p, &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap(), pr.branch);
    assert!(
        git(p, &["status", "--porcelain"]).unwrap().is_empty(),
        "the task file is kept out of git"
    );
    assert!(fs::read_to_string(p.join(TASK)).unwrap().contains("Please add b.txt"));
    fs::write(p.join("b.txt"), "b\n").unwrap();
    git(p, &["add", "b.txt"]).unwrap();
    git(p, &["commit", "-q", "-m", "b"]).unwrap();
    let stop = AtomicBool::new(false);
    let (commits, check, notes) = finish(p, &pr, r, Path::new("node"), &stop);
    assert_eq!(commits, 1);
    assert_eq!(
        check,
        Some(false),
        "no harness in this folder, so the check cannot pass"
    );
    assert!(notes.contains("back on main"));
    assert_eq!(git(p, &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap(), "main");
    assert!(!p.join(TASK).exists());
    fs::write(p.join("a.txt"), "changed\n").unwrap();
    assert!(prepare(p, "t0123456789ab", true, "x").unwrap_err().contains("unsaved"));
}

/// A job over its time limit is stopped with everything it started, and the stop switch works too.
#[cfg(unix)]
#[test]
fn a_job_is_stopped_at_its_limit() {
    let _one = crate::memguard::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let d = tmp();
    let t = Instant::now();
    let (e, _) = run_job(
        d.path(),
        Path::new("/bin/sh"),
        &["-c".into(), "sleep 30 & sleep 30".into()],
        Duration::from_millis(600),
        &AtomicBool::new(false),
        crate::memguard::Kind::Check,
    )
    .unwrap();
    assert_eq!(e, Ended::TimedOut);
    assert!(t.elapsed() < Duration::from_secs(10));
    let stop = AtomicBool::new(true);
    let (e, _) = run_job(
        d.path(),
        Path::new("/bin/sh"),
        &["-c".into(), "sleep 30".into()],
        Duration::from_secs(60),
        &stop,
        crate::memguard::Kind::Check,
    )
    .unwrap();
    assert_eq!(e, Ended::Stopped);
    let (e, out) = run_job(
        d.path(),
        Path::new("/bin/sh"),
        &["-c".into(), "echo \"$HOME-$ANTHROPIC_API_KEY-\"".into()],
        Duration::from_secs(10),
        &AtomicBool::new(false),
        crate::memguard::Kind::Check,
    )
    .unwrap();
    assert_eq!(e, Ended::Done(0));
    assert!(out.trim().ends_with("--"), "no key-named variable is passed: {out}");
}

/// Answers come from each agent's own shape, key-shaped lines are taken out, and LM Studio's loaded model is found.
#[test]
fn answers_and_models_are_read() {
    let d = tmp();
    assert_eq!(
        answer(d.path(), "claudecode", r#"{"type":"result","result":"Done: added b."}"#),
        "Done: added b."
    );
    assert!(answer(d.path(), "antigravity", "noise\nmore").contains("more"));
    assert!(clean_words("ok\nghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n", 500).contains("taken out"));
    let m = serde_json::json!({ "models": [ { "type": "embedding", "key": "e", "loaded_instances": [ {"id": "e"} ] }, { "type": "llm", "key": "idle", "loaded_instances": [] }, { "type": "llm", "key": "qwen", "loaded_instances": [ {"id": "q"} ] } ] });
    assert_eq!(pick_model(&m).as_deref(), Some("qwen"));
    assert!(item_ok("t0123456789ab") && !item_ok("t01;rm"));
}

/// Claude Code's JSON result gives tokens and cost; plain output gives none; the totals add up per agent.
#[test]
fn usage_is_read_from_the_result_and_added_per_mission() {
    let out = "starting\n{\"type\":\"result\",\"result\":\"ok\",\"total_cost_usd\":0.42,\"usage\":{\"input_tokens\":1000,\"cache_creation_input_tokens\":200,\"cache_read_input_tokens\":5000,\"output_tokens\":300}}";
    assert_eq!(
        usage_of(out),
        Some(Usage {
            input: 1200,
            output: 300,
            cached: 5000,
            cost_usd: Some(0.42)
        })
    );
    assert_eq!(usage_of("just words"), None);
    assert_eq!(
        usage_of("{\"usage\":{\"input_tokens\":-5}}"),
        None,
        "nonsense counts are ignored"
    );
    let d = tmp();
    fs::create_dir_all(d.path().join(".dreamsuite")).unwrap();
    let r = |agent: &str, min: u64, u: Option<Usage>| Record {
        at: 10 + min,
        item: "i".into(),
        role: "build".into(),
        agent: agent.into(),
        result: "done".into(),
        minutes: min,
        branch: "b".into(),
        commits: 1,
        check: Some(true),
        words: String::new(),
        raw: String::new(),
        usage: u,
    };
    record(d.path(), &r("claudecode", 5, usage_of(out)));
    record(d.path(), &r("claudecode", 3, usage_of(out)));
    record(d.path(), &r("codex", 7, None));
    let t = totals(d.path());
    assert_eq!(
        (t.jobs, t.minutes, t.reported, t.input, t.output),
        (3, 15, 2, 2400, 600)
    );
    assert!((t.cost_usd - 0.84).abs() < 1e-9);
    assert_eq!(t.by_agent["codex"], (1, 7, 0, 0.0));
    assert_eq!(t.since, 13);
}

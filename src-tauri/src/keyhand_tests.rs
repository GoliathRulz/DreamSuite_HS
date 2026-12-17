//! Tests for keyhand.rs: the connection proof, the fixed action list, approvals and pauses, keys never reaching the
//! agent, repository and branch checks, the first push, board and relayed requests, the bridge and the --mcp copy.
//! Flow: cargo test runs each case against the module's own functions with throwaway folders it removes after.
//! Works with: keyhand.rs and keyhand_bridge.rs (the code under test).

#[test]
fn a_hello_is_kept_once_while_prove_it_waits() {
    let mut p = Proof::default();
    assert!(p.hello("claude-code", "hi").is_err(), "nothing waiting");
    p.start().unwrap();
    assert!(p.waiting());
    let words = p.hello("claude-code", "Hello\nthere,\tready  to build").unwrap();
    assert_eq!(words.split(' ').count(), 2, "two proof words");
    let g = p.got.clone().unwrap();
    assert_eq!(g.client, "claude-code");
    assert_eq!(
        g.hello, "Hello there, ready to build",
        "control characters and extra spaces go"
    );
    assert_eq!(g.words, words, "the screen shows the words the agent got");
    assert!(!p.waiting(), "the first hello ends the wait");
    assert!(p.hello("codex", "me too").is_err(), "a later hello changes nothing");
    assert_eq!(p.got.as_ref().map(|g| g.client.as_str()), Some("claude-code"));
    p.start().unwrap();
    assert!(p.got.is_none() && p.waiting(), "a new check forgets the old answer");
    assert_eq!(hello_clean(&"x".repeat(500)).chars().count(), HELLO_MAX);
}

#[test]
fn the_bridge_passes_a_hello_to_the_app() {
    let seen = std::cell::RefCell::new(Vec::new());
    let ask = |op: &str, a: &str, who: &str, _: u64, _: &str| {
        seen.borrow_mut().push((op.to_string(), a.to_string(), who.to_string()));
        Reply {
            ok: true,
            text: "BLUE COMET".into(),
        }
    };
    let mut card = |_: &str| None;
    let mut peer = Peer {
        agent: "claude-code".into(),
        cards: false,
    };
    let call = |h: &str| serde_json::json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"say_hello","arguments":{"hello":h}}});
    let r = {
        let mut o = Out {
            ask: &ask,
            card: &mut card,
        };
        mcp_handle(&call(" \n "), &mut peer, &mut o).unwrap()
    };
    assert_eq!(r["result"]["isError"], serde_json::json!(true));
    assert!(seen.borrow().is_empty(), "an empty hello never reaches the app");
    let r = {
        let mut o = Out {
            ask: &ask,
            card: &mut card,
        };
        mcp_handle(&call("Hello from Claude"), &mut peer, &mut o).unwrap()
    };
    assert_eq!(r["result"]["isError"], serde_json::json!(false));
    assert_eq!(
        seen.borrow()[0],
        (
            "proof".to_string(),
            "Hello from Claude".to_string(),
            "claude-code".to_string()
        )
    );
    let tools = tools_json();
    let names: Vec<&str> = tools["tools"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|t| t["name"].as_str())
        .collect();
    assert!(names.contains(&"say_hello") && !names.contains(&"connection_check"));
}

#[test]
fn unpushed_counts_only_commits_no_remote_holds() {
    let d = std::env::temp_dir().join(format!("ds-unpushed-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    let g = |a: &[&str]| {
        let o = Command::new("git").args(a).current_dir(&d).output().unwrap();
        assert!(o.status.success(), "{:?}", a);
    };
    g(&["init", "-q", "-b", "main"]);
    g(&[
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "one",
    ]);
    assert_eq!(unpushed(&d).unwrap(), None, "main is never offered");
    g(&["checkout", "-q", "-b", "work"]);
    g(&[
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "two",
    ]);
    assert_eq!(unpushed(&d).unwrap(), Some(("work".to_string(), 2)));
    g(&["update-ref", "refs/remotes/origin/work", "HEAD"]);
    assert_eq!(unpushed(&d).unwrap(), None, "all on a remote");
    let _ = std::fs::remove_dir_all(&d);
}

#[test]
fn the_branch_report_gives_names_and_counts_only() {
    let d = std::env::temp_dir().join(format!("ds-branchrep-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    let g = |a: &[&str]| {
        let o = Command::new("git").args(a).current_dir(&d).output().unwrap();
        assert!(o.status.success(), "{:?}", a);
    };
    g(&["init", "-q", "-b", "main"]);
    g(&[
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "one",
    ]);
    assert_eq!(
        branch_report(&d),
        Some(("main".to_string(), 1, false)),
        "main, nothing on GitHub yet"
    );
    g(&["checkout", "-q", "-b", "feature/sign-in"]);
    g(&["update-ref", "refs/remotes/origin/feature/sign-in", "HEAD"]);
    g(&[
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "two",
    ]);
    assert_eq!(
        branch_report(&d),
        Some(("feature/sign-in".to_string(), 1, true)),
        "pushed once, one commit since"
    );
    g(&["checkout", "-q", "--detach"]);
    assert_eq!(branch_report(&d), None, "no branch, no report");
    let _ = std::fs::remove_dir_all(&d);
}

#[test]
fn an_ai_review_answer_is_checked_before_it_crosses() {
    let id = "0123456789abcdef01234567";
    assert!(review_scope("../x", "ok").is_err(), "only ask ids");
    assert!(review_scope(id, "  ").is_err(), "empty");
    assert!(review_scope(id, &"a".repeat(8001)).is_err(), "too long");
    assert!(review_scope(id, "see <script>").is_err(), "angle brackets");
    assert!(review_scope(id, "bell\u{7}").is_err(), "control characters");
    let v: serde_json::Value =
        serde_json::from_str(&review_scope(id, " Sign in fails (#4).\nTwo people (#4, #7). ").unwrap()).unwrap();
    assert_eq!(v["text"], "Sign in fails (#4).\nTwo people (#4, #7).");
}

#[test]
fn a_suggested_story_is_checked_before_it_crosses() {
    let none: Vec<String> = vec![];
    assert!(story_scope("", "", "", "", "", &none).is_err(), "needs a title");
    assert!(
        story_scope(&"t".repeat(121), "", "", "", "", &none).is_err(),
        "title too long"
    );
    assert!(
        story_scope("Two\nlines", "", "", "", "", &none).is_err(),
        "one-line title"
    );
    assert!(story_scope("ok", "", "", "", "<b>", &none).is_err(), "plain details");
    assert!(
        story_scope("ok", "", "", "", "", &vec!["c".to_string(); 21]).is_err(),
        "21 criteria"
    );
    let crit = vec!["Works on a phone".to_string(), " ".to_string()];
    let v: serde_json::Value = serde_json::from_str(
        &story_scope(
            "Faster sign in",
            "tester",
            "a code box",
            "I save time",
            "Line\nTwo",
            &crit,
        )
        .unwrap(),
    )
    .unwrap();
    assert_eq!(v["criteria"], serde_json::json!(["Works on a phone"]));
    assert_eq!(v["details"], "Line\nTwo");
}

#[test]
fn a_brief_suggestion_is_checked_before_it_crosses() {
    assert!(brief_scope("", "x").is_err(), "empty");
    assert!(brief_scope(&"a".repeat(20001), "").is_err(), "too long");
    assert!(brief_scope("ok", "two\nlines").is_err(), "one-line note");
    assert!(brief_scope("bell\u{7}", "").is_err(), "control characters");
    let v: serde_json::Value = serde_json::from_str(&brief_scope(" Line one\nLine two ", "passkeys").unwrap()).unwrap();
    assert_eq!(
        (v["text"].as_str().unwrap(), v["note"].as_str().unwrap()),
        ("Line one\nLine two", "passkeys")
    );
}

#[test]
fn a_label_answer_counts_made_and_already_there_as_done() {
    assert!(label_answer(201, "o", "r").unwrap().contains("made"));
    assert!(label_answer(422, "o", "r").unwrap().contains("already"));
    assert!(label_answer(403, "o", "r").unwrap_err().contains("Pull requests"));
    assert!(label_answer(500, "o", "r").is_err());
}

use super::*;

#[test]
fn only_a_real_render_hook_is_taken() {
    assert!(render_hook_ok("https://api.render.com/deploy/srv-abc?key=xyz"));
    for bad in [
        "http://api.render.com/deploy/srv",
        "https://api.render.com.evil.io/deploy/x",
        "https://api.render.com:8443/deploy/x",
        "https://u@api.render.com/deploy/x",
        "https://api.render.com/deploy/../v1/services",
        "https://api.render.com/other",
    ] {
        assert!(!render_hook_ok(bad), "{bad}");
    }
}

#[test]
fn the_line_status_reads_short_and_honest() {
    assert_eq!(
        line_text(&serde_json::json!({ "found": false }), "Notes"),
        "Notes: no runs on the line yet."
    );
    let v = serde_json::json!({ "found": true, "runs": 4, "active": 1, "inFlight": 2, "fixing": 1,
            "needs": { "red": 1, "amber": 0, "all": 1 }, "week": { "runs": 4, "passRate": 0.75 },
            "flights": [{ "pr": 7, "title": "Add login", "at": "gate", "word": "running", "light": "amber" }],
            "items": [{ "level": "red", "title": "Gate red on #7" }],
            "lastFail": { "kind": "gate", "branch": "login", "started": "2026-12-14T10:00:00Z", "suites": [{ "s": "check:api", "tail": ["secret line"] }] },
            "lastLive": { "title": "Fix menu", "at": "2026-12-13T09:00:00Z" } });
    let t = line_text(&v, "Notes");
    assert!(t.starts_with("Notes: 1 run going now, 2 changes in flight, 1 failing"));
    assert!(
        t.contains("- #7 Add login : at gate, running (amber)")
            && t.contains("75% passed")
            && t.contains("failed: check:api")
    );
    assert!(!t.contains("secret line"), "log lines never cross the bridge");
}

#[test]
fn the_list_is_fixed_and_whole() {
    assert_eq!(ACTIONS.len(), 7);
    assert_eq!(action("deploy_azure").unwrap().confirm, Confirm::Code);
    assert_eq!(action("deploy_aws").unwrap().confirm, Confirm::Code);
    assert!(release_tag_ok("v1.8.0") && release_tag_ok("v10.0.12"));
    for bad in ["1.8.0", "v1.8", "v1.8.0-rc1", "v1..0", "v1.8.0;x", ""] {
        assert!(!release_tag_ok(bad), "{bad}");
    }
    for a in ACTIONS {
        assert!(crate::vault::valid_name(a.key), "{}", a.key);
        assert!(action(a.id).is_some());
    }
    assert!(action("rm -rf").is_none());
    assert_eq!(action("push_branch").unwrap().confirm, Confirm::Code);
    assert_eq!(action("deploy_render").unwrap().confirm, Confirm::Code);
    assert_eq!(action("send_test_email").unwrap().confirm, Confirm::Code);
}

#[test]
fn keys_never_reach_the_agent() {
    let key = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
    let out = scrub(
        &format!("remote: token {key}\nok\nplain https://x:{key}@github.com"),
        &[key.to_string()],
    );
    assert!(!out.contains(key) && out.contains("ok"));
    let shaped = scrub("found ghp_ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ here\nfine", &[]);
    assert!(!shaped.contains("ghp_ZZZ") && shaped.ends_with("fine"));
    let hook = "https://api.render.com/deploy/srv-abc?key=secret123";
    assert!(!scrub(&format!("posted {hook}"), &[hook.to_string()]).contains("secret123"));
}

#[test]
fn repos_branches_and_addresses_are_checked() {
    assert_eq!(
        github_repo("https://github.com/GoliathRulz/DreamSuite_HS.git"),
        Some(("GoliathRulz".into(), "DreamSuite_HS".into()))
    );
    assert_eq!(github_repo("git@github.com:a/b.git"), Some(("a".into(), "b".into())));
    for bad in [
        "https://evil.com/a/b",
        "https://github.com.evil.com/a/b",
        "https://github.com/a",
        "https://github.com/a/b c",
        "https://github.com/../b",
    ] {
        assert!(github_repo(bad).is_none(), "{bad}");
    }
    assert!(branch_ok("claude/fix-1") && branch_ok("feature.x"));
    for bad in ["", "-f", "--force", "a..b", "a b", "x;rm", "a/", "/a", "a.lock", "$(x)"] {
        assert!(!branch_ok(bad), "{bad}");
    }
    assert!(
        email_ok("me@example.com") && !email_ok("me@") && !email_ok("a@b@c.com") && !email_ok("me@x.com\nBcc: y@z.com")
    );
}

#[test]
fn approvals_sessions_and_pauses() {
    let mut g = Gate::default();
    let push = action("push_branch").unwrap();
    let pr = action("open_pull_request").unwrap();
    let (id, rx) = g.open_ask("Claude Code", pr);
    g.answer(id, true, true).unwrap();
    assert!(matches!(rx.recv().unwrap(), Answer::Yes));
    assert!(g.session_ok("Claude Code") && !g.session_ok("Codex"));
    // a code-kind action never starts a session
    let (id, _rx) = g.open_ask("Codex", push);
    g.answer(id, true, true).unwrap();
    assert!(!g.session_ok("Codex"));
    // three no's in a row pause the agent
    for _ in 0..3 {
        let (id, rx) = g.open_ask("Codex", push);
        g.answer(id, false, false).unwrap();
        assert!(matches!(rx.recv().unwrap(), Answer::No(_)));
    }
    assert!(g.paused.contains(&"Codex".to_string()));
    g.resume("Codex");
    assert!(g.paused.is_empty());
    assert!(g.answer(999, true, false).is_err());
    let (_, rx) = g.open_ask("Claude Code", pr);
    g.close_all("the app locked");
    assert!(matches!(rx.recv().unwrap(), Answer::No(_)) && !g.session_ok("Claude Code") && g.asks.is_empty());
}

#[test]
fn allowing_data_queries_and_allowing_key_actions_are_separate() {
    let mut g = Gate::default();
    let pr = action("open_pull_request").unwrap();
    let (id, _rx) = g.open_ask("Claude Code", pr);
    g.answer(id, true, true).unwrap();
    assert!(g.session_ok("Claude Code") && !g.data_ok("Claude Code"));
    let (id, _rx) = g.open_ask("Codex", &crate::dataconn::ASK_SNOWFLAKE);
    g.answer(id, true, true).unwrap();
    assert!(g.data_ok("Codex") && !g.session_ok("Codex"));
    // allowing once (not for the session) opens no window
    let (id, _rx) = g.open_ask("Other", &crate::dataconn::ASK_DATABRICKS);
    g.answer(id, true, false).unwrap();
    assert!(!g.data_ok("Other"));
    g.close_all("the app locked");
    assert!(!g.data_ok("Codex"));
}

#[test]
/// Team board requests from agents are checked before they cross the bridge, and a party is only a label.
fn board_requests_are_checked_and_parties_are_labels() {
    assert_eq!(board_party("claude-code"), "claude-code");
    assert_eq!(board_party("Codex"), "codex");
    assert_eq!(board_party("LM Studio"), "lm-studio");
    assert_eq!(board_party("owner"), "agent");
    assert_eq!(board_party("<script>"), "script");
    assert!(reply_scope("t0123456789ab", "on it", "working").is_ok());
    assert!(reply_scope("t0123", "x", "").is_err());
    assert!(reply_scope("t0123456789ab", "", "deleted").is_err());
    assert!(reply_scope("t0123456789ab", "", "").is_err());
    assert!(post_scope("Need the database name", "", "question", 2).is_ok());
    assert!(post_scope("", "", "question", 2).is_err());
    assert!(post_scope("x", "", "shell", 2).is_err());
    assert!(post_scope("x", "a\u{7}b", "question", 2).is_err());
    assert!(post_scope("x", "", "question", 9).is_err());
}

#[test]
/// The first push leaves out files that usually hold secrets.
fn the_first_push_never_takes_a_secret_looking_file() {
    for f in [
        ".env",
        "app/.env.local",
        "certs/site.pem",
        "id_rsa",
        "deploy.key",
        "x/credentials.json",
    ] {
        assert!(looks_secret(f), "{f}");
    }
    for f in [".env.example", "README.md", "src/keyboard.js", "harness/HARNESS.md"] {
        assert!(!looks_secret(f), "{f}");
    }
}

#[test]
/// An agent's new Mission ask reaches the app only with a checked name, purpose and kind, as one canonical text.
fn a_mission_request_is_checked_before_it_reaches_the_app() {
    let asked = std::cell::RefCell::new(Vec::<(String, String)>::new());
    let ask = |op: &str, a: &str, _who: &str, _n: u64, _c: &str| {
        asked.borrow_mut().push((op.into(), a.into()));
        Reply {
            ok: true,
            text: format!("{RELAY_MARK}7\nRequest 7: make a new Mission"),
        }
    };
    let mut card = |_: &str| -> Option<bool> { None };
    let mut peer = Peer {
        agent: "claude-code".into(),
        cards: false,
    };
    let mut o = Out {
        ask: &ask,
        card: &mut card,
    };
    let call = |args: serde_json::Value| serde_json::json!({"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"request_mission","arguments":args}});
    for bad in [
        serde_json::json!({"name":"","kind":"blank"}),
        serde_json::json!({"name":"x".repeat(61),"kind":"blank"}),
        serde_json::json!({"name":"Ok","kind":"../etc"}),
        serde_json::json!({"name":"Bad\nname","kind":"blank"}),
    ] {
        let r = mcp_handle(&call(bad), &mut peer, &mut o).unwrap();
        assert_eq!(r.pointer("/result/isError").unwrap(), true);
    }
    assert!(asked.borrow().is_empty(), "a bad ask never reaches the app");
    let r = mcp_handle(
        &call(serde_json::json!({"name":" Moon Base ","purpose":"A test","kind":"blank"})),
        &mut peer,
        &mut o,
    )
    .unwrap();
    assert!(r
        .pointer("/result/content/0/text")
        .unwrap()
        .as_str()
        .unwrap()
        .contains("approve_request with request 7"));
    let (op, scope) = asked.borrow()[0].clone();
    assert_eq!(op, "mission");
    assert_eq!(
        mission_parts(&scope).unwrap(),
        ("Moon Base".into(), "A test".into(), "blank".into())
    );
    assert!(
        any_action("create_mission").is_some() && action("create_mission").is_none(),
        "not a key action"
    );
}

#[test]
fn mcp_speaks_two_tools_and_takes_only_an_action_id() {
    let asked = std::cell::RefCell::new(Vec::<(String, String, String, String)>::new());
    let ask = |op: &str, a: &str, who: &str, _n: u64, code: &str| {
        asked.borrow_mut().push((op.into(), a.into(), who.into(), code.into()));
        Reply {
            ok: true,
            text: "done".into(),
        }
    };
    let mut card = |_: &str| -> Option<bool> { panic!("no card for a client without them") };
    let mut peer = Peer {
        agent: "an agent".into(),
        cards: false,
    };
    let init = serde_json::json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","clientInfo":{"name":"claude-code<script>"}}});
    let mut o = Out {
        ask: &ask,
        card: &mut card,
    };
    let r = mcp_handle(&init, &mut peer, &mut o).unwrap();
    assert_eq!(r.pointer("/result/protocolVersion").unwrap(), "2025-06-18");
    assert_eq!(peer.agent, "claude-codescript");
    assert!(!peer.cards);
    assert!(mcp_handle(
        &serde_json::json!({"jsonrpc":"2.0","method":"notifications/initialized"}),
        &mut peer,
        &mut o
    )
    .is_none());
    let l = mcp_handle(
        &serde_json::json!({"jsonrpc":"2.0","id":2,"method":"tools/list"}),
        &mut peer,
        &mut o,
    )
    .unwrap();
    assert_eq!(l.pointer("/result/tools").unwrap().as_array().unwrap().len(), 15);
    let bad = mcp_handle(&serde_json::json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"run_key_action","arguments":{"action":"git push --force"}}}), &mut peer, &mut o).unwrap();
    assert_eq!(bad.pointer("/result/isError").unwrap(), true);
    assert!(asked.borrow().is_empty(), "an unknown action never reaches the app");
    let good = mcp_handle(&serde_json::json!({"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"run_key_action","arguments":{"action":"deploy_render","key":"x","cmd":"y"}}}), &mut peer, &mut o).unwrap();
    assert_eq!(good.pointer("/result/isError").unwrap(), false);
    assert_eq!(
        asked.borrow()[0],
        (
            "run".into(),
            "deploy_render".into(),
            "claude-codescript".into(),
            String::new()
        )
    );
    let wrong = mcp_handle(&serde_json::json!({"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"approve_request","arguments":{"request":4,"code":"12a456"}}}), &mut peer, &mut o).unwrap();
    assert_eq!(
        wrong.pointer("/result/isError").unwrap(),
        true,
        "a code must be 6 digits"
    );
    mcp_handle(&serde_json::json!({"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"approve_request","arguments":{"request":4,"code":"123456"}}}), &mut peer, &mut o).unwrap();
    assert_eq!(
        asked.borrow()[1],
        ("relay".into(), "".into(), "claude-codescript".into(), "123456".into())
    );
}

#[test]
fn a_relayed_request_shows_a_card_and_a_decline_refuses_it() {
    let asked = std::cell::RefCell::new(Vec::<String>::new());
    let ask = |op: &str, _a: &str, _w: &str, n: u64, _c: &str| {
        asked.borrow_mut().push(format!("{op} {n}"));
        if op == "run" {
            Reply {
                ok: true,
                text: format!("{RELAY_MARK}7\nRequest 7: Push a branch to GitHub, branch level-4 of dream-street"),
            }
        } else {
            Reply {
                ok: true,
                text: "refused".into(),
            }
        }
    };
    let shown = std::cell::RefCell::new(String::new());
    let mut card = |line: &str| {
        *shown.borrow_mut() = line.to_string();
        Some(false)
    };
    let mut peer = Peer {
        agent: "codex".into(),
        cards: false,
    };
    let mut o = Out {
        ask: &ask,
        card: &mut card,
    };
    mcp_handle(
        &serde_json::json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"capabilities":{"elicitation":{}},"clientInfo":{"name":"codex"}}}),
        &mut peer,
        &mut o,
    );
    assert!(peer.cards, "an empty elicitation object means form cards");
    let r = mcp_handle(&serde_json::json!({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"run_key_action","arguments":{"action":"push_branch"}}}), &mut peer, &mut o).unwrap();
    assert!(shown.borrow().contains("Request 7"));
    assert_eq!(r.pointer("/result/isError").unwrap(), true);
    assert_eq!(*asked.borrow(), vec!["run 0".to_string(), "decline 7".to_string()]);
    // Without cards the line goes to the chat and the code is asked for.
    let mut none = |_: &str| -> Option<bool> { None };
    let mut peer = Peer {
        agent: "gemini".into(),
        cards: false,
    };
    let mut o = Out {
        ask: &ask,
        card: &mut none,
    };
    let r = mcp_handle(&serde_json::json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"run_key_action","arguments":{"action":"push_branch"}}}), &mut peer, &mut o).unwrap();
    let t = r.pointer("/result/content/0/text").unwrap().as_str().unwrap();
    assert!(
        t.starts_with("Request 7: Push a branch") && t.contains("approve_request with request 7"),
        "{t}"
    );
}

#[test]
fn a_relayed_ask_takes_one_try_from_its_own_agent_only() {
    let mut g = Gate::default();
    let a = action("push_branch").unwrap();
    let id = g.open_relay("claude-code", a, "x");
    assert!(
        g.answer(id, true, false).is_err(),
        "a relayed ask cannot be allowed at the computer"
    );
    assert!(g.take_relay(id, "codex").is_err(), "another agent's request");
    assert!(g.take_relay(id, "claude-code").is_err(), "gone after one try");
    let id = g.open_relay("claude-code", a, "x");
    assert_eq!(g.take_relay(id, "claude-code").unwrap().action, "push_branch");
    for _ in 0..3 {
        g.refused("claude-code");
    }
    assert!(g.paused.contains(&"claude-code".to_string()));
    assert!(
        RELAYABLE.iter().all(|r| action(r).is_some())
            && !RELAYABLE.contains(&"deploy_render")
            && !RELAYABLE.contains(&"send_test_email")
            && !RELAYABLE.contains(&"deploy_azure")
            && !RELAYABLE.contains(&"deploy_aws")
    );
}

#[test]
fn the_bridge_refuses_a_wrong_token_and_the_audit_appends() {
    let dir = std::env::temp_dir().join(format!("ds-bridge-{}", std::process::id()));
    listen(
        &dir,
        Arc::new(|q: Req| Reply {
            ok: true,
            text: format!("op {}", q.op),
        }),
    )
    .unwrap();
    let b: BridgeFile = serde_json::from_slice(&std::fs::read(dir.join(BRIDGE_FILE)).unwrap()).unwrap();
    assert_eq!(b.token.len(), 64);
    let call = |tok: &str| {
        let mut s = std::net::TcpStream::connect(("127.0.0.1", b.port)).unwrap();
        writeln!(
            s,
            "{}",
            serde_json::to_string(&Req {
                token: tok.into(),
                op: "list".into(),
                action: String::new(),
                agent: String::new(),
                id: 0,
                code: String::new(),
                link: 0
            })
            .unwrap()
        )
        .unwrap();
        let mut l = String::new();
        BufReader::new(s).read_line(&mut l).unwrap();
        serde_json::from_str::<Reply>(&l).unwrap()
    };
    assert!(!call("0".repeat(64).as_str()).ok);
    assert!(call(&b.token).ok);
    assert!(same("abc", "abc") && !same("abc", "abd") && !same("abc", "ab"));
    let f = dir.join(AUDIT_FILE);
    for i in 0..3 {
        audit(
            &f,
            &Row {
                at: i,
                agent: "a".into(),
                action: "push_branch".into(),
                outcome: "refused".into(),
                detail: String::new(),
                mission: String::new(),
            },
        );
    }
    let rows = audit_read(&f, 2);
    assert_eq!((rows.len(), rows[0].at), (2, 2));
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn nothing_leaves_without_a_green_receipt() {
    assert!(verdict(
        0,
        "{\"green\":true,\"tree\":\"abcdef1234567\",\"run\":\"r9\",\"reds\":[]}"
    )
    .unwrap()
    .contains("abcdef123"));
    let e = verdict(
        1,
        "noise\n{\"green\":false,\"tree\":\"abc\",\"run\":null,\"reds\":[\"no finished preflight on this tree\"]}",
    )
    .unwrap_err();
    assert!(e.starts_with("held:") && e.contains("no finished preflight"));
    assert!(
        verdict(1, "{\"green\":true,\"tree\":\"abc\"}").is_err(),
        "a red exit code is never green"
    );
    assert!(verdict(0, "not json").is_err());
    let dir = std::env::temp_dir().join(format!("hs-rcpt-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    assert!(receipt(&dir, Path::new("node")).unwrap_err().contains("Set it up"));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_link_connects_beats_is_lost_comes_back_and_closes_normally() {
    use super::links::*;
    let mut l = Links::default();
    let f = std::env::temp_dir().join("ds-mission-a");
    assert_eq!(l.beat(7, "claudecode", Some(f.clone()), 1000), Some("connected"));
    assert_eq!(l.beat(7, "claudecode", None, 1060), None);
    assert!(l.sweep(1060 + LOST_AFTER).is_empty());
    let lost = l.sweep(1061 + LOST_AFTER);
    assert_eq!(lost.len(), 1);
    assert!(l.of("claudecode").is_empty());
    assert!(l.sweep(1300).is_empty(), "lost is counted once");
    assert_eq!(l.beat(7, "claudecode", None, 1400), Some("back"));
    assert_eq!(l.of("claudecode")[0].folder.as_deref(), Some(f.as_path()));
    assert!(l.close(7).is_some());
    assert!(l.of("claudecode").is_empty());
    assert!(l.close(7).is_none());
}

#[test]
fn lights_are_green_only_in_the_mission_folder_the_ai_works_in() {
    use super::links::*;
    let root = std::env::temp_dir().join("ds-lights");
    let (a, b) = (root.join("alpha"), root.join("beta"));
    let mut l = Links::default();
    l.beat(1, "codex", Some(a.join("src")), 10);
    l.beat(2, "claudecode", None, 10);
    assert_eq!(light(true, &l.of("codex"), Some(&a)), "green");
    assert_eq!(light(true, &l.of("codex"), Some(&b)), "yellow");
    assert_eq!(
        light(true, &l.of("claudecode"), Some(&a)),
        "yellow",
        "an unknown folder is never green"
    );
    assert_eq!(light(true, &l.of("claudecode"), None), "green");
    assert_eq!(light(false, &l.of("codex"), Some(&a)), "grey");
    assert_eq!(light(true, &l.of("gemini"), Some(&a)), "yellow");
    assert!(!inside(&root.join("alphabet"), &a), "a longer name is not inside");
}

#[test]
fn event_rows_hold_only_fixed_words_and_stay_bounded() {
    use super::links::*;
    let e = Event::new(5, "made-up", "failed", "a reason with C:\\Users\\x", "Mission\none");
    assert_eq!(e.agent, "other");
    assert_eq!(e.reason, "");
    assert_eq!(e.mission, "Missionone");
    assert_eq!(agent_id("claude-code"), "claudecode");
    assert_eq!(agent_id("claude-ai"), "claude");
    assert_eq!(agent_id("codex-mcp-client"), "codex");
    let dir = std::env::temp_dir().join(format!("ds-links-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let f = dir.join(LINK_FILE);
    let _ = std::fs::remove_file(&f);
    for i in 0..(EVENTS_MAX as u64 + 1) {
        record(&f, &Event::new(i, "codex", "connected", "", ""));
    }
    let n = std::fs::read_to_string(&f).unwrap().lines().count();
    assert_eq!(n, EVENTS_KEEP);
    assert_eq!(read(&f, 1)[0].at, EVENTS_MAX as u64);
    let mut l = Links::default();
    for i in 0..(OUTBOX_MAX + 3) {
        l.send(Event::new(i as u64, "codex", "lost", "no_answer", ""));
    }
    assert_eq!(l.outbox.len(), OUTBOX_MAX);
    assert_eq!(l.outbox[0].at, 3);
    std::fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn a_folder_comes_from_a_file_root_and_odd_values_are_refused() {
    use super::links::*;
    let v = serde_json::json!({ "result": { "roots": [{ "uri": "file:///C:/Users/me/My%20Mission" }] } });
    assert_eq!(root_folder(&v), "C:/Users/me/My Mission");
    let v = serde_json::json!({ "result": { "roots": [{ "uri": "file:///home/me/m%2" }] } });
    assert_eq!(root_folder(&v), "/home/me/m%2");
    let v = serde_json::json!({ "result": { "roots": [{ "uri": "https://x" }] } });
    assert_eq!(root_folder(&v), "");
    assert!(folder_from("relative/path").is_none());
    assert!(folder_from("/a\u{7}b").is_none());
    assert!(folder_from("").is_none());
}

/// Sleep is not a drop; the person at the PC is never counted as an AI; the Claude Code handler path is read right.
#[test]
fn link_sleep_people_and_handler() {
    use super::links::*;
    let mut l = Links::default();
    l.beat(1, "claudecode", None, 100);
    l.woke(100 + 8 * 3600);
    assert!(l.sweep(100 + 8 * 3600 + 30).is_empty(), "8 hours asleep is not a drop");
    assert!(is_person("you") && is_person("owner") && is_person("The owner") && !is_person("claude-code"));
    let reg = "\r\nHKEY_CURRENT_USER\\Software\\Classes\\claude-cli\\shell\\open\\command\r\n    (Default)    REG_SZ    \"C:\\Users\\me\\AppData\\Local\\claude\\claude.exe\" \"%1\"\r\n";
    assert_eq!(
        handler_exe(reg).as_deref(),
        Some("C:\\Users\\me\\AppData\\Local\\claude\\claude.exe")
    );
    assert_eq!(
        handler_exe("    (Default)    REG_SZ    C:\\x\\c.exe %1").as_deref(),
        Some("C:\\x\\c.exe")
    );
    assert_eq!(handler_exe("nothing here"), None);
}

#[test]
fn access_is_per_action_and_revocation_targets_only_the_reviewed_grants() {
    let mut g = Gate::default();
    for (who, a) in [
        ("Codex", action("report_run").unwrap()),
        ("Codex", action("open_pull_request").unwrap()),
        ("Claude Code", &crate::dataconn::ASK_SNOWFLAKE),
    ] {
        let (id, _rx) = g.open_ask(who, a);
        g.answer(id, true, true).unwrap();
        if a.id == "report_run" {
            assert!(!g.permits("Codex", "open_pull_request"));
        }
    }
    let all = g.grants();
    assert_eq!(all.len(), 3);
    let one = all.iter().find(|r| r.action == "report_run").unwrap().id.clone();
    assert_eq!(g.revoke(&[one]).len(), 1);
    assert!(!g.permits("Codex", "report_run"));
    assert!(g.permits("Codex", "open_pull_request") && g.data_ok("Claude Code"));
    let (id, _rx) = g.open_ask("Codex", action("report_run").unwrap());
    g.answer(id, true, true).unwrap();
    assert_eq!(g.revoke(&all.into_iter().map(|r| r.id).collect::<Vec<_>>()).len(), 2);
    assert!(g.permits("Codex", "report_run"));
    assert!(!g.data_ok("Claude Code"));
    g.close_all("lock");
    assert!(g.grants().is_empty());
}

#[test]
fn a_restarted_app_recovers_a_surviving_bridge_without_replaying_work() {
    use super::links::*;
    let mut fresh = Links::default();
    assert_eq!(fresh.beat(42, "codex", None, 600), Some("connected"));
    assert_eq!(fresh.beat(42, "codex", None, 610), None);
    assert_eq!(fresh.of("codex").len(), 1);
    assert_eq!(beat_delay(false).as_secs(), 5);
    assert_eq!(beat_delay(true), BEAT_EVERY);
}

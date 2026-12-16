//! Tests for engine.rs: the kit's step names and status lines, checked choices and carrier asks, set it up, the views
//! (device review, play tests, logic map, gate stats, Home) and a real run from setup to a caught failure.
//! Flow: cargo test runs each case against engine.rs's functions, with the bundled kit or throwaway folders.
//! Works with: engine.rs (the code under test).

/// Every step the kit prints has an id the page knows, so the wizard never loses a step.
#[test]
fn every_kit_step_title_maps_to_its_id() {
    let src = std::fs::read_to_string(std::path::Path::new(crate::SRC_TAURI).join("../kit/start.mjs")).unwrap();
    let mut n = 0;
    for part in src.split("add('").skip(1) {
        let Some((id, rest)) = part.split_once("', '") else {
            continue;
        };
        if !id.chars().all(|c| c.is_ascii_lowercase()) {
            continue;
        }
        let title = rest.split("',").next().unwrap().replace("\\'", "'");
        assert_eq!(super::step_id(&title), id, "kit step {id} ({title})");
        n += 1;
    }
    assert_eq!(n, 10);
}

#[test]
fn a_carrier_ask_takes_numbers_and_a_branch_name_never_a_flag() {
    let ask = |what: &str, prs: Vec<u32>, alone: Vec<u32>, branch: &str| CarrierAsk {
        what: what.into(),
        prs,
        alone,
        branch: branch.into(),
    };
    assert_eq!(
        ask("plan", vec![12, 14], vec![14], "").args().unwrap(),
        vec!["plan", "12", "14", "--alone", "14", "--json"]
    );
    assert_eq!(ask("name", vec![], vec![], "").args().unwrap(), vec!["name", "--json"]);
    assert_eq!(
        ask("verify", vec![3], vec![], "carrier-b").args().unwrap(),
        vec!["verify", "carrier-b", "3", "--json"]
    );
    assert!(ask("plan", vec![], vec![], "").args().is_err());
    assert!(ask("plan", vec![0], vec![], "").args().is_err());
    assert!(ask("plan", vec![1], vec![2], "").args().is_err());
    assert!(ask("plan", (1..=31).collect(), vec![], "").args().is_err());
    assert!(ask("rm", vec![1], vec![], "").args().is_err());
    for bad in ["--upload-pack=x", "-x", "../etc", "/abs", "a b", "a;b", ""] {
        assert!(ask("verify", vec![1], vec![], bad).args().is_err(), "{bad}");
    }
}

#[test]
fn local_server_choices_are_checked() {
    for h in LOCAL_HOWS {
        assert!(local_job_ok(h, 8080).is_ok());
    }
    assert!(local_job_ok("iis", 8080).is_err());
    assert!(local_job_ok("node --inspect", 8080).is_err());
    assert!(local_job_ok("node", 80).is_err());
    assert!(local_job_ok("node", 65535).is_ok());
}

use super::*;

fn job() -> SetupJob {
    SetupJob {
        project: "My App".into(),
        branch: "main".into(),
        marker: "".into(),
        runner: "hosted".into(),
        proof: false,
        github: false,
    }
}

#[test]
fn setup_choices_are_checked_before_the_kit_sees_them() {
    assert!(job().check().is_ok());
    assert!(SetupJob {
        project: " ".into(),
        ..job()
    }
    .check()
    .is_err());
    assert!(SetupJob {
        project: "a\nb".into(),
        ..job()
    }
    .check()
    .is_err());
    for bad in ["", "-x", "a..b", "a b", "main;rm"] {
        assert!(
            SetupJob {
                branch: bad.into(),
                ..job()
            }
            .check()
            .is_err(),
            "{bad}"
        );
    }
    for bad in ["render", "R", "1ABC", "A-B"] {
        assert!(
            SetupJob {
                marker: bad.into(),
                ..job()
            }
            .check()
            .is_err(),
            "{bad}"
        );
    }
    assert!(SetupJob {
        marker: "RENDER".into(),
        ..job()
    }
    .check()
    .is_ok());
    assert!(SetupJob {
        runner: "mine".into(),
        ..job()
    }
    .check()
    .is_err());
}

#[test]
fn reads_the_kit_status_lines() {
    let text = "  done   This machine: Node 26.15.0, git found\n  todo   Install the kit: not installed yet\n  later  Amazing3D: arrives later\nnoise line\n";
    let steps = parse_status(text);
    assert_eq!(steps.len(), 3);
    assert_eq!(
        steps[0],
        Step {
            id: "machine".into(),
            state: "done".into(),
            title: "This machine".into(),
            detail: "Node 26.15.0, git found".into()
        }
    );
    assert_eq!(steps[2].state, "later");
}

/// The real script against the real kit with the Node on this machine (skipped when there is none): the steps a
/// user would otherwise do by hand come back done, and a second run changes nothing that was done.
#[test]
fn set_it_up_does_the_steps() {
    let node = match std::process::Command::new("node").arg("--version").output() {
        Ok(o) if o.status.success() => PathBuf::from("node"),
        _ => return,
    };
    if std::process::Command::new("git").arg("--version").output().is_err() {
        return;
    }
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-setup-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    for _ in 0..2 {
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let s2 = seen.clone();
        let r = setup(
            &node,
            &kit,
            &ws,
            &job(),
            Some(Box::new(move |l: &str| s2.lock().unwrap().push(l.to_string()))),
        )
        .unwrap();
        assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
        // each step the setup starts and finishes reaches the window as it happens (setup progress)
        let lines = seen.lock().unwrap().clone();
        assert!(
            lines.iter().any(|l| l.starts_with("@@step {\"id\":\"install\""))
                && lines.iter().any(|l| l.starts_with("@@did {\"id\":\"runner\"")),
            "{lines:?}"
        );
        for id in ["machine", "install", "project", "tiles", "runner"] {
            assert_eq!(
                r.steps.iter().find(|s| s.id == id).map(|s| s.state.as_str()),
                Some("done"),
                "{id}"
            );
        }
    }
    let _ = std::fs::remove_dir_all(&root);
}

/// The Node the app ships (tools/fetch-node.mjs puts it in src-tauri/binaries), else the one on PATH, else none.
fn shipped_node() -> Option<PathBuf> {
    let dir = Path::new(crate::SRC_TAURI).join("binaries");
    let found = std::fs::read_dir(&dir).ok().and_then(|d| {
        d.flatten().map(|e| e.path()).find(|p| {
            p.file_name()
                .map(|n| n.to_string_lossy().starts_with("node-"))
                .unwrap_or(false)
        })
    });
    let node = found.unwrap_or_else(|| PathBuf::from("node"));
    match std::process::Command::new(&node).arg("--version").output() {
        Ok(o) if o.status.success() => Some(node),
        _ => None,
    }
}

/// Runs git in the project as a throwaway author, and fails the test when git fails.
fn git(dir: &Path, args: &[&str]) {
    let o = std::process::Command::new("git")
        .args([
            "-c",
            "user.name=DreamSuite test",
            "-c",
            "user.email=test@invalid",
            "-c",
            "core.autocrlf=false",
        ])
        .args(args)
        .current_dir(dir)
        .output()
        .unwrap();
    assert!(
        o.status.success(),
        "git {args:?}: {}",
        String::from_utf8_lossy(&o.stderr)
    );
}

/// Runs the kit's precheck in the project the way a user's machine does (a short, plain environment, nothing sent)
/// and says whether it passed.
fn precheck(node: &Path, dir: &Path) -> bool {
    let mut c = std::process::Command::new(node);
    c.args(["harness/bin/precheck.mjs", "--base", "main", "--no-keep"])
        .current_dir(dir)
        .env_clear();
    for k in KEEP_ENV {
        if let Some(v) = std::env::var_os(k) {
            c.env(k, v);
        }
    }
    let o = c.output().unwrap();
    o.status.success()
}

/// THE FULL RUN: a fresh workspace, the training sample hello-harness as the project, Set it up through the app's
/// own setup script with the real kit and the Node the app ships, then real prechecks on a branch: a good change
/// passes, a broken change is caught, and the app's Data and Logic map screens read both runs back. Runs in every
/// Windows build (cargo test), so no release goes out unless it passes there. Skipped only where there is no Node
/// or git.
#[test]
fn a_real_run_goes_through_the_app_from_setup_to_a_caught_failure() {
    let Some(node) = shipped_node() else { return };
    if std::process::Command::new("git").arg("--version").output().is_err() {
        return;
    }
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let sample = Path::new(crate::SRC_TAURI)
        .join("..")
        .join("samples")
        .join("hello-harness");
    let root = std::env::temp_dir().join(format!("ds-fullrun-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let target = ws.project().unwrap();
    // The sample, copied out so it stays clean (samples/README.md).
    let mut stack = vec![sample.clone()];
    while let Some(d) = stack.pop() {
        for e in std::fs::read_dir(&d).unwrap().flatten() {
            let to = target.join(e.path().strip_prefix(&sample).unwrap());
            if e.file_type().unwrap().is_dir() {
                std::fs::create_dir_all(&to).unwrap();
                stack.push(e.path());
            } else {
                std::fs::create_dir_all(to.parent().unwrap()).unwrap();
                std::fs::write(
                    &to,
                    std::fs::read(e.path())
                        .unwrap()
                        .into_iter()
                        .filter(|b| *b != b'\r')
                        .collect::<Vec<u8>>(),
                )
                .unwrap();
            }
        }
    }
    // 1 Set it up, as the button does: every step it does comes back done.
    let job = SetupJob {
        project: "Hello Harness".into(),
        branch: "main".into(),
        marker: "".into(),
        runner: "local".into(),
        proof: false,
        github: false,
    };
    let r = setup(&node, &kit, &ws, &job, None).unwrap();
    assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
    for id in ["machine", "install", "project", "tiles", "runner"] {
        assert_eq!(
            r.steps.iter().find(|s| s.id == id).map(|s| s.state.as_str()),
            Some("done"),
            "{id}: {:?}",
            r.steps
        );
    }
    assert!(std::fs::read_to_string(target.join("package.json"))
        .unwrap()
        .contains("harness:check"));
    // 2 A first change on a branch: the precheck picks the suite and it passes.
    git(&target, &["add", "-A"]);
    git(&target, &["commit", "-q", "-m", "the sample, set up"]);
    git(&target, &["checkout", "-q", "-b", "first-change"]);
    let greet = target.join("src").join("greet.js");
    let good = std::fs::read_to_string(&greet).unwrap();
    std::fs::write(
        &greet,
        format!("{good}\n// A harmless note: the precheck still passes.\n"),
    )
    .unwrap();
    assert!(precheck(&node, &target), "a good change must pass the precheck");
    // 3 A broken change: the precheck must catch it.
    std::fs::write(&greet, good.replace("Hello, ${who}!", "Goodbye, ${who}!")).unwrap();
    assert!(!precheck(&node, &target), "a broken change must fail the precheck");
    // 4 The app reads both runs back: the Data screen and the Logic map.
    let d = data_view(
        &node,
        &kit,
        &ws,
        &DataQuery {
            kind: "all".into(),
            result: "all".into(),
            place: "all".into(),
            text: String::new(),
            page: 0,
        },
    )
    .unwrap();
    assert_eq!(d["runs"], serde_json::json!(2), "{d}");
    assert_eq!(d["byResult"]["pass"], serde_json::json!(1), "{d}");
    assert_eq!(d["byResult"]["fail"], serde_json::json!(1), "{d}");
    assert_eq!(d["rows"][0]["failed"][0], serde_json::json!("check:unit"), "{d}");
    let m = logicmap_view(&node, &kit, &ws).unwrap();
    assert_eq!(m["run"]["result"], serde_json::json!("fail"), "{m}");
    assert!(
        m["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .any(|n| n["id"] == "check:unit" && n["state"] == "fail"),
        "{m}"
    );
    // The app's own Runs, Suites and Line screens read the same two runs, the caught failure on top.
    let r = console_view(&node, &kit, &ws, "runs", true, false).unwrap();
    assert_eq!(r["total"], serde_json::json!(2), "{r}");
    assert_eq!(r["runs"][0]["result"], serde_json::json!("fail"), "{r}");
    assert!(
        r["runs"][0]["suites"]
            .as_array()
            .unwrap()
            .iter()
            .any(|x| x["s"] == "check:unit" && x["r"] == "fail"),
        "{r}"
    );
    let su = console_view(&node, &kit, &ws, "suites", true, false).unwrap();
    assert!(
        su["suites"]
            .as_array()
            .unwrap()
            .iter()
            .any(|x| x["s"] == "check:unit" && x["fail"] == 1 && x["pass"] == 1),
        "{su}"
    );
    for s in ["speed", "line", "team", "chan", "reactor"] {
        console_view(&node, &kit, &ws, s, true, false).unwrap();
    }
    let vr = console_view(&node, &kit, &ws, "vr", true, false).unwrap();
    assert!(
        vr["checks"].as_array().unwrap().len() > 30,
        "every VR check the kit plays"
    );
    assert_eq!(vr["wired"]["config"], false);
    assert_eq!(vr["runs"].as_array().unwrap().len(), 0);
    let a = console_view(&node, &kit, &ws, "a3d", true, false).unwrap();
    assert!(
        a["rows"].as_array().unwrap().len() > 900,
        "the Amazing3D rules came back short"
    );
    assert!(console_view(&node, &kit, &ws, "../x", true, false).is_err());
    // The five measures come back with Gate health (kit P-44), each with its target.
    let g = gate_stats(&node, &kit, &ws).unwrap();
    assert_eq!(g["value"]["measures"].as_array().map(|a| a.len()), Some(5), "{g}");
    // 5 The mission's own carrier tool answers through the app (no remote here, so the first carrier is A).
    let c = carrier(
        &node,
        &target,
        &CarrierAsk {
            what: "name".into(),
            prs: vec![],
            alone: vec![],
            branch: String::new(),
        },
    )
    .unwrap();
    assert_eq!(c["next"], serde_json::json!("A"), "{c}");
    let _ = std::fs::remove_dir_all(&root);
}

/// THE DREAM STREET RUN: the Dream Street starter mission, written as the app writes it, set up with the real kit
/// and the Node the app ships, then real prechecks on a branch: a harmless change passes, and a change that stops
/// Samantha and the robot hiding is caught by the game's own tests. Skipped only where there is no Node or git.
#[test]
fn the_dream_street_mission_goes_through_the_harness() {
    let Some(node) = shipped_node() else { return };
    if std::process::Command::new("git").arg("--version").output().is_err() {
        return;
    }
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-dreamstreet-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let target = ws.project().unwrap();
    let fill = |t: &str| {
        t.replace("{{NAME}}", "Dream Street")
            .replace("{{ID}}", "dream-street")
            .replace("{{PURPOSE}}", "A hidden object game for every screen")
            .replace("{{REPO_URL}}", "https://github.com/you/dream-street")
    };
    let (_, files) = crate::starters_gen::STARTERS
        .iter()
        .find(|(k, _)| *k == "dream-street")
        .unwrap();
    for (rel, t) in files.iter() {
        let f = target.join(rel);
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        std::fs::write(&f, fill(t)).unwrap();
    }
    let (_, art) = crate::starters_gen::STARTER_ART
        .iter()
        .find(|(k, _)| *k == "dream-street")
        .unwrap();
    for (rel, b) in art.iter() {
        let f = target.join(rel);
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        std::fs::write(&f, b).unwrap();
    }
    let job = SetupJob {
        project: "Dream Street".into(),
        branch: "main".into(),
        marker: "".into(),
        runner: "local".into(),
        proof: false,
        github: false,
    };
    let r = setup(&node, &kit, &ws, &job, None).unwrap();
    assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
    assert!(std::fs::read_to_string(target.join("package.json"))
        .unwrap()
        .contains("harness:check"));
    // The device review is set up (the game has a screen); it needs a browser, which a build machine may not have,
    // so this run keeps to the game's own tests (the device review is run on its own, docs/TRAINING.md lesson 9).
    let cfg = target.join("harness.config.json");
    let text = std::fs::read_to_string(&cfg).unwrap();
    assert!(
        text.contains("check:devices"),
        "setup must add the device review: {text}"
    );
    let mut v: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert!(
        text.contains("check:desktop"),
        "setup must add the desktop app's check: {text}"
    );
    v["suites"] = serde_json::json!(["check:unit", "check:desktop"]);
    std::fs::write(&cfg, serde_json::to_string_pretty(&v).unwrap()).unwrap();
    git(&target, &["add", "-A"]);
    git(&target, &["commit", "-q", "-m", "Dream Street, set up"]);
    git(&target, &["checkout", "-q", "-b", "first-change"]);
    let logic = target.join("src").join("logic.js");
    let good = std::fs::read_to_string(&logic).unwrap();
    std::fs::write(
        &logic,
        format!("{good}\n// A harmless note: the precheck still passes.\n"),
    )
    .unwrap();
    assert!(
        precheck(&node, &target),
        "a good change to Dream Street must pass the precheck"
    );
    let broken = good.replace("for (const kind of GUESTS) {", "for (const kind of []) {");
    assert_ne!(broken, good, "the guests line moved: update this test");
    std::fs::write(&logic, broken).unwrap();
    assert!(
        !precheck(&node, &target),
        "losing Samantha and the robot must fail the precheck"
    );
    let d = data_view(
        &node,
        &kit,
        &ws,
        &DataQuery {
            kind: "all".into(),
            result: "all".into(),
            place: "all".into(),
            text: String::new(),
            page: 0,
        },
    )
    .unwrap();
    assert_eq!(d["runs"], serde_json::json!(2), "{d}");
    assert_eq!(d["rows"][0]["failed"][0], serde_json::json!("check:unit"), "{d}");
    let _ = std::fs::remove_dir_all(&root);
}

/// The stack check reads the files exactly as stack.rs detect() does, and holds the card: tech outside the
/// catalogue, tech not on the card and a version other than the pinned one each fail it.
#[test]
fn the_stack_check_matches_detect_and_holds_the_card() {
    let Some(node) = shipped_node() else { return };
    let d = std::env::temp_dir().join(format!("ds-stackcheck-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(d.join(".github/workflows")).unwrap();
    std::fs::create_dir_all(d.join("src-tauri")).unwrap();
    std::fs::write(d.join("package.json"), "{\n    \"name\": \"x\",\n    \"engines\": {\"node\": \">=22\"},\n    \"dependencies\": {\"three\": \"^0.187.0\", \"pg\": \"8.11.0\"}\n}\n").unwrap();
    std::fs::write(
        d.join("src-tauri/Cargo.toml"),
        "[dependencies]\ntauri = { version = \"2.13\" }\n",
    )
    .unwrap();
    std::fs::write(d.join("requirements.txt"), "Flask==3\npsycopg[binary]\n").unwrap();
    std::fs::write(d.join("go.mod"), "module x\r\ngo 1.23\r\n").unwrap();
    std::fs::write(d.join("Dockerfile"), "FROM node:22-alpine\n").unwrap();
    std::fs::write(d.join("render.yaml"), "services: []\n").unwrap();
    std::fs::write(d.join("harness.config.json"), "{\n  \"suites\": [\"check:unit\"]\n}\n").unwrap();
    // Same findings, in the same order, as the app's own reader.
    std::fs::create_dir_all(d.join(".dreamsuite")).unwrap();
    std::fs::write(d.join(".dreamsuite/stack-check.mjs"), STACK_CHECK).unwrap();
    let js = run(&node, &[".dreamsuite/stack-check.mjs".as_ref(), "--list".as_ref()], &d).unwrap();
    let js: Vec<serde_json::Value> = serde_json::from_str(js.trim()).unwrap();
    let rs = crate::stack::detect(&d, &[]);
    assert_eq!(js.len(), rs.len(), "{js:?} vs {rs:?}");
    for (a, b) in js.iter().zip(&rs) {
        assert_eq!(
            (
                a["id"].as_str().unwrap(),
                a["version"].as_str().unwrap(),
                a["found_in"].as_str().unwrap()
            ),
            (b.id.as_str(), b.version.as_str(), b.found_in.as_str())
        );
    }
    // Install adds the suite once, keeping the file's own indent.
    let allowed: Vec<String> = crate::stack::CATALOGUE.iter().map(|(id, _)| id.to_string()).collect();
    assert_eq!(
        stack_check_install(&node, &d, &allowed).unwrap(),
        vec!["package.json", "harness.config.json"]
    );
    assert!(
        stack_check_install(&node, &d, &allowed).unwrap().is_empty(),
        "a second install changes nothing"
    );
    let pkg = std::fs::read_to_string(d.join("package.json")).unwrap();
    assert!(
        pkg.contains("\n    \"scripts\": {\n        \"check:stack\": \"node .dreamsuite/stack-check.mjs\""),
        "{pkg}"
    );
    assert!(std::fs::read_to_string(d.join("harness.config.json"))
        .unwrap()
        .contains("check:stack"));
    let check = |d: &Path| {
        let o = std::process::Command::new(&node)
            .arg(".dreamsuite/stack-check.mjs")
            .current_dir(d)
            .output()
            .unwrap();
        (o.status.success(), String::from_utf8_lossy(&o.stdout).to_string())
    };
    // Only the catalogue part of the project, written on the card as the app saves it.
    for f in ["src-tauri/Cargo.toml", "requirements.txt", "go.mod", "Dockerfile"] {
        std::fs::remove_file(d.join(f)).unwrap();
    }
    let items: Vec<serde_json::Value> = crate::stack::detect(&d, &[])
        .iter()
        .map(|f| serde_json::json!({ "id": f.id, "name": f.name, "version": f.version, "source": "found" }))
        .collect();
    std::fs::write(
        d.join(".dreamsuite/mission.json"),
        serde_json::json!({ "id": "x", "name": "X", "stack": items }).to_string(),
    )
    .unwrap();
    let (ok, out) = check(&d);
    assert!(ok, "{out}");
    // A version other than the pinned one fails.
    std::fs::write(
        d.join("package.json"),
        std::fs::read_to_string(d.join("package.json"))
            .unwrap()
            .replace("^0.187.0", "^0.190.0"),
    )
    .unwrap();
    let (ok, out) = check(&d);
    assert!(!ok && out.contains("pinned at ^0.187.0"), "{out}");
    // Tech outside the catalogue fails until it is approved, then fails again until it is on the card.
    std::fs::write(
        d.join("package.json"),
        std::fs::read_to_string(d.join("package.json"))
            .unwrap()
            .replace("^0.190.0", "^0.187.0")
            .replace("\"pg\"", "\"express\": \"4\", \"pg\""),
    )
    .unwrap();
    let (ok, out) = check(&d);
    assert!(
        !ok && out.contains("Express (named in package.json) is outside the catalogue"),
        "{out}"
    );
    let mut more = allowed.clone();
    more.push("express".into());
    stack_check_install(&node, &d, &more).unwrap();
    let (ok, out) = check(&d);
    assert!(!ok && out.contains("is not on the mission card"), "{out}");
    // An older build's allowed list (no Rust) and stack check are brought up to this app's by the refresh, once.
    std::fs::write(d.join(".dreamsuite/catalogue.json"), "{\"allowed\": [\"node\"]}\n").unwrap();
    std::fs::write(d.join(".dreamsuite/stack-check.mjs"), "// old\n").unwrap();
    assert_eq!(
        catalogue_refresh(&d, &allowed).unwrap(),
        vec![".dreamsuite/stack-check.mjs", ".dreamsuite/catalogue.json"]
    );
    assert!(
        catalogue_refresh(&d, &allowed).unwrap().is_empty(),
        "a second refresh changes nothing"
    );
    assert!(std::fs::read_to_string(d.join(".dreamsuite/catalogue.json"))
        .unwrap()
        .contains("\"rust\""));
    // A mission without the stack check gets nothing written.
    let bare = std::env::temp_dir().join(format!("ds-bare-{}", std::process::id()));
    std::fs::create_dir_all(&bare).unwrap();
    assert!(catalogue_refresh(&bare, &allowed).unwrap().is_empty() && !bare.join(".dreamsuite").exists());
    let _ = std::fs::remove_dir_all(&bare);
    let _ = std::fs::remove_dir_all(&d);
}

/// A project with pages gets device review on its first Set it up: the walk's config, its check:devices suite and
/// the ignore line; a second run changes nothing.
#[test]
fn set_it_up_adds_device_review_for_a_project_with_pages() {
    let node = match std::process::Command::new("node").arg("--version").output() {
        Ok(o) if o.status.success() => PathBuf::from("node"),
        _ => return,
    };
    if std::process::Command::new("git").arg("--version").output().is_err() {
        return;
    }
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-devices-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let target = ws.project().unwrap();
    std::fs::create_dir_all(target.join("public")).unwrap();
    std::fs::write(
        target.join("public").join("index.html"),
        "<!doctype html><title>My App</title>",
    )
    .unwrap();
    for round in 0..2 {
        let r = setup(&node, &kit, &ws, &job(), None).unwrap();
        assert!(r.did.iter().all(|d| d.ok), "{:?}", r.did);
        assert_eq!(
            r.steps.iter().find(|s| s.id == "devices").map(|s| s.state.as_str()),
            Some("done")
        );
        assert_eq!(r.did.iter().any(|d| d.id == "devices"), round == 0, "{:?}", r.did);
    }
    let pkg = std::fs::read_to_string(target.join("package.json")).unwrap();
    assert!(pkg.contains("check:devices"));
    assert!(std::fs::read_to_string(target.join("adaptive.config.mjs"))
        .unwrap()
        .contains("serve: \"./public\""));
    let _ = std::fs::remove_dir_all(&root);
}

/// Device review reads the walk through the kit and serves a picture only by its number and kind.
#[test]
fn device_review_reads_the_walk_and_numbered_pictures_only() {
    let node = match std::process::Command::new("node").arg("--version").output() {
        Ok(o) if o.status.success() => PathBuf::from("node"),
        _ => return,
    };
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-devview-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let target = ws.project().unwrap();
    std::fs::create_dir_all(&target).unwrap();
    let v = devices_view(&node, &kit, &ws).unwrap();
    assert_eq!(v["found"], serde_json::json!(false));
    let png: &[u8] = &[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
    std::fs::create_dir_all(target.join("adaptive-report").join("shots")).unwrap();
    std::fs::write(target.join("adaptive-report").join("shots").join("p--start.png"), png).unwrap();
    std::fs::write(target.join("adaptive-report").join("results.json"), r#"{"game":"My App","results":[{"device":"p","deviceName":"A phone","group":"phone upright","w":390,"h":844,"screen":"start","variant":"guest","shot":"shots/p--start.png","findings":[]}]}"#).unwrap();
    let v = devices_view(&node, &kit, &ws).unwrap();
    assert_eq!(v["found"], serde_json::json!(true));
    assert_eq!(v["rows"].as_array().map(|a| a.len()), Some(1));
    assert!(devices_shot(&node, &kit, &ws, "walk", 0).unwrap().is_some());
    assert!(devices_shot(&node, &kit, &ws, "walk", 1).unwrap().is_none());
    assert!(devices_shot(&node, &kit, &ws, "../x", 0).is_err());
    let _ = std::fs::remove_dir_all(&root);
}

/// The play tester screen reads runs (done and playing), one run's numbers, and JPEG pictures by number only.
#[test]
fn play_tests_read_runs_numbers_and_numbered_pictures_only() {
    assert!(play_ids_ok("acme", "20260101-000000-abc123"));
    assert!(
        !play_ids_ok("../x", "20260101-000000-abc123")
            && !play_ids_ok("acme", "20260101-000000-abc12g")
            && !play_ids_ok("Acme", "20260101-000000-abc123")
            && !play_ids_ok("acme", "../../20260101-0000")
    );
    let node = match std::process::Command::new("node").arg("--version").output() {
        Ok(o) if o.status.success() => PathBuf::from("node"),
        _ => return,
    };
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-play-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let target = ws.project().unwrap();
    std::fs::create_dir_all(&target).unwrap();
    let v = playtest_view(&node, &kit, &ws).unwrap();
    assert_eq!(v["found"], serde_json::json!(false));
    let run = target
        .join("playtest-report")
        .join("acme")
        .join("runs")
        .join("20260101-000000-abc123");
    std::fs::create_dir_all(run.join("shots")).unwrap();
    std::fs::write(run.join("shots").join("01-start.jpg"), [0xff, 0xd8, 0xff, 0xe0, 1, 2]).unwrap();
    std::fs::write(run.join("report.json"), r#"{"runId":"20260101-000000-abc123","game":"acme","kind":"explore","size":{"id":"p","label":"A phone"},"side":"guest","started":"2026-01-01T00:00:00Z","seconds":30,"verdict":"explored","exit":0,"coverage":{"screens":2,"moves":9,"worked":5},"counts":{},"findings":[],"moves":[],"stats":{"series":[{"t":1,"own":{"screens":1,"moves":1,"worked":1},"m":{"coins":3}}]}}"#).unwrap();
    let v = playtest_view(&node, &kit, &ws).unwrap();
    assert_eq!(v["runs"].as_array().map(|a| a.len()), Some(1));
    let r = playtest_run(&node, &kit, &ws, "acme", "20260101-000000-abc123")
        .unwrap()
        .unwrap();
    assert_eq!(r["metrics"], serde_json::json!(["coins"]));
    assert!(playtest_run(&node, &kit, &ws, "acme", "20260101-000000-abc999")
        .unwrap()
        .is_none());
    assert!(playtest_shot(&node, &kit, &ws, "acme", "20260101-000000-abc123", 0)
        .unwrap()
        .is_some());
    assert!(playtest_shot(&node, &kit, &ws, "acme", "20260101-000000-abc123", 1)
        .unwrap()
        .is_none());
    assert!(playtest_shot(&node, &kit, &ws, "..", "20260101-000000-abc123", 0).is_err());
    let _ = std::fs::remove_dir_all(&root);
}

/// The logic map: nothing yet says so; a running run's suites, states and links; never a file name.
#[test]
fn logic_map_reads_states_and_links_without_file_names() {
    let node = match std::process::Command::new("node").arg("--version").output() {
        Ok(o) if o.status.success() => PathBuf::from("node"),
        _ => return,
    };
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-map-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let target = ws.project().unwrap();
    std::fs::create_dir_all(target.join(".harness")).unwrap();
    assert_eq!(
        logicmap_view(&node, &kit, &ws).unwrap()["found"],
        serde_json::json!(false)
    );
    std::fs::write(target.join(".harness").join("local-map.json"), r#"{"v":1,"suites":{"check:a":{"result":"pass","inputs":{"r src/one.js":"x","r src/two.js":"y"},"deps":[]},"check:b":{"result":"fail","inputs":{"r src/one.js":"x","r src/two.js":"y"},"deps":["check:a"]}}}"#).unwrap();
    std::fs::write(target.join(".harness").join("live.json"), r#"{"v":1,"state":"running","running":"check:b","suites":[{"s":"check:a","state":"pass","sec":2},{"s":"check:b","state":"running"}]}"#).unwrap();
    let v = logicmap_view(&node, &kit, &ws).unwrap();
    assert_eq!(v["run"]["running"], serde_json::json!("check:b"));
    assert_eq!(v["counts"]["running"], serde_json::json!(1));
    let links = v["links"].as_array().unwrap();
    assert!(links
        .iter()
        .any(|l| l["kind"] == "feeds" && l["from"] == "check:a" && l["to"] == "check:b"));
    assert!(links.iter().any(|l| l["kind"] == "shares"));
    assert!(!v.to_string().contains("src/one.js"));
    let _ = std::fs::remove_dir_all(&root);
}

/// The gate count on a project with no run book yet: found false, fourteen days of zeros, nothing invented.
#[test]
fn gate_stats_with_no_runs_is_all_zeros() {
    let node = match std::process::Command::new("node").arg("--version").output() {
        Ok(o) if o.status.success() => PathBuf::from("node"),
        _ => return,
    };
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-gate-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let v = gate_stats(&node, &kit, &ws).unwrap();
    assert_eq!(v["found"], serde_json::json!(false));
    assert_eq!(v["runs"], serde_json::json!(0));
    let days = v["days"].as_array().unwrap();
    assert_eq!(days.len(), 14);
    assert!(days.iter().all(|d| d["runs"] == serde_json::json!(0)));
    let _ = std::fs::remove_dir_all(&root);
}

/// Home's summary with no run book: found false, every count zero, no focus for the rocket.
#[test]
fn data_queries_take_only_fixed_words() {
    let ok = DataQuery {
        kind: "gate".into(),
        result: "fail".into(),
        place: "all".into(),
        text: "export".into(),
        page: 2,
    };
    assert!(ok.check().is_ok());
    for bad in [
        DataQuery {
            kind: "--eval".into(),
            ..ok.clone()
        },
        DataQuery {
            result: "x".into(),
            ..ok.clone()
        },
        DataQuery {
            text: "a\nb".into(),
            ..ok.clone()
        },
        DataQuery {
            page: 99_999,
            ..ok.clone()
        },
    ] {
        assert!(bad.check().is_err());
    }
}

#[test]
fn home_view_with_no_runs_has_no_focus() {
    let node = match std::process::Command::new("node").arg("--version").output() {
        Ok(o) if o.status.success() => PathBuf::from("node"),
        _ => return,
    };
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-home-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let v = home_view(&node, &kit, &ws).unwrap();
    assert_eq!(v["found"], serde_json::json!(false));
    for k in ["runs", "active", "inFlight", "fixing"] {
        assert_eq!(v[k], serde_json::json!(0), "{k}");
    }
    assert!(v["focus"].is_null());
    let d = data_view(
        &node,
        &kit,
        &ws,
        &DataQuery {
            kind: "all".into(),
            result: "fail".into(),
            place: String::new(),
            text: "x".into(),
            page: 0,
        },
    )
    .unwrap();
    assert_eq!(d["found"], serde_json::json!(false));
    assert_eq!(d["runs"], serde_json::json!(0));
    assert_eq!(d["pages"], serde_json::json!(1));
    let _ = std::fs::remove_dir_all(&root);
}

/// The Section 508 switch goes through the kit: on writes the config, script and suite once, view reads a run, off
/// keeps the files, and an unknown action or a badge without a passing run is refused.
#[test]
fn section_508_switch_runs_through_the_kit() {
    let node = match std::process::Command::new("node").arg("--version").output() {
        Ok(o) if o.status.success() => PathBuf::from("node"),
        _ => return,
    };
    let kit = Path::new(crate::SRC_TAURI).join("..").join("kit");
    let root = std::env::temp_dir().join(format!("ds-s508-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let ws = Workspace::open(&root).unwrap();
    let target = ws.project().unwrap();
    std::fs::create_dir_all(target.join("harness").join("section508")).unwrap();
    std::fs::create_dir_all(target.join("public")).unwrap();
    std::fs::write(target.join("harness").join("section508").join("s508-run.mjs"), "").unwrap();
    std::fs::write(
        target.join("public").join("index.html"),
        "<!doctype html><title>x</title>",
    )
    .unwrap();
    std::fs::write(target.join("harness.config.json"), r#"{"project":"T","suites":[]}"#).unwrap();
    std::fs::write(target.join("package.json"), r#"{"name":"t"}"#).unwrap();
    assert!(s508(&node, &kit, &ws, "rm", "", "").is_err());
    let first = s508(&node, &kit, &ws, "on", "", "").unwrap();
    assert_eq!(first["ok"], true, "{first}");
    assert_eq!(first["done"].as_array().map(|a| a.len()), Some(4), "{first}");
    let again = s508(&node, &kit, &ws, "on", "", "").unwrap();
    assert_eq!(again["done"].as_array().map(|a| a.len()), Some(0), "{again}");
    let v = s508(&node, &kit, &ws, "view", "", "").unwrap();
    assert_eq!(v["on"], true);
    assert!(v["run"].is_null());
    let b = s508(&node, &kit, &ws, "badge", "1", "").unwrap();
    assert_eq!(b["ok"], false);
    let off = s508(&node, &kit, &ws, "off", "", "").unwrap();
    assert_eq!(off["ok"], true);
    assert!(target.join("section508.config.mjs").exists());
    assert_eq!(s508(&node, &kit, &ws, "state", "", "").unwrap()["on"], false);
    let _ = std::fs::remove_dir_all(&root);
}

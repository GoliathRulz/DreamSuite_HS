//! Tests for missions.rs: ids are names never paths, create and adopt, ports and cards, archive and the Bin, the first
//! push, GitHub repositories and release tags, and every starter Mission arriving working and documented.
//! Flow: cargo test runs each case in a throwaway workspace folder and removes it after.
//! Works with: missions.rs (the code under test).

#[test]
fn the_first_push_counts_as_done_only_when_origin_is_the_cards_repository() {
    assert!(!pushed_to(Some("GoliathRulz/dream-street"), None));
    assert!(pushed_to(
        Some("GoliathRulz/dream-street"),
        Some("goliathrulz/Dream-Street")
    ));
    assert!(!pushed_to(Some("GoliathRulz/dream-street"), Some("GoliathRulz/other")));
    assert!(pushed_to(None, Some("GoliathRulz/dream-street")));
}

use super::*;
#[test]
fn mission_capacity_counts_active_and_paused_but_allows_archive_and_existing_work() {
    assert!(check_capacity(["active", "paused", "archived"], 2, None).is_err());
    assert!(check_capacity(["active", "archived"], 2, None).is_ok());
    assert!(check_capacity(["active", "active", "active"], 2, Some("active")).is_ok());
    assert!(check_capacity(["active", "active", "archived"], 2, Some("archived")).is_err());
    assert!(check_capacity(["active"; 21], 21, None).is_err());
}

#[test]
/// The new-repository link is github.com/new with the mission's id, purpose and Private, every other byte encoded.
fn the_new_repository_link_fills_in_the_mission() {
    let (d, ws) = temp("repo-new");
    let c = create(&ws, "Dream Street", "A game & more", "", "blank").unwrap();
    let u = repo_new_link(&ws, &c.id).unwrap();
    assert!(u.starts_with("https://github.com/new?name="), "{u}");
    assert!(
        u.contains("description=A%20game%20%26%20more") && u.ends_with("&visibility=private"),
        "{u}"
    );
    assert!(repo_new_link(&ws, "../x").is_err());
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn each_mission_gets_its_own_port_block_and_a_copied_card_is_moved() {
    let (d, ws) = temp("ports");
    let a = create(&ws, "Alpha", "", "", "blank").unwrap();
    let b = create(&ws, "Beta", "", "", "blank").unwrap();
    assert_eq!(a.ports, PORT_FIRST);
    assert_eq!(b.ports, PORT_FIRST + PORT_BLOCK);
    assert_eq!(ports_for(&ws, "alpha").unwrap(), (49160, 49169));
    assert!(fs::read_to_string(d.join("projects/alpha/MISSION.md"))
        .unwrap()
        .contains("49160 to 49169 on 127.0.0.1"));
    // Beta's card copied with Alpha's block: the later one gets a free block, the earlier keeps its own.
    let f = d.join("projects/beta/.dreamsuite/mission.json");
    let mut card: Card = serde_json::from_str(&fs::read_to_string(&f).unwrap()).unwrap();
    card.ports = PORT_FIRST;
    fs::write(&f, serde_json::to_string(&card).unwrap()).unwrap();
    assert_eq!(ports_for(&ws, "alpha").unwrap().0, PORT_FIRST);
    assert_eq!(
        ports_for(&ws, "beta").unwrap().0,
        PORT_FIRST + PORT_BLOCK,
        "the lowest block no other mission holds"
    );
    // A card from before blocks (0) or with a hand-typed odd number gets a proper one.
    card.ports = 50001;
    fs::write(&f, serde_json::to_string(&card).unwrap()).unwrap();
    assert!(block_ok(ports_for(&ws, "beta").unwrap().0));
    assert!(in_block(49165, (49160, 49169)) && !in_block(49170, (49160, 49169)));
    assert_eq!(free_block(&[]).unwrap(), 49160);
    let all: Vec<u16> = (0..)
        .map(|i| PORT_FIRST + i * PORT_BLOCK)
        .take_while(|p| *p <= PORT_LAST_START)
        .collect();
    assert!(free_block(&all).is_err());
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn setup_makes_its_own_mission_never_the_projects_folder() {
    let (d, ws) = temp("forsetup");
    let c = for_setup(&ws, "My Game").unwrap();
    assert_eq!(c.id, "my-game");
    assert!(d.join("projects/my-game/.dreamsuite/mission.json").is_file());
    // A second run reuses it instead of failing on the existing folder.
    assert_eq!(for_setup(&ws, "My Game").unwrap().id, "my-game");
    // A loose old project is refused, never adopted silently.
    fs::write(d.join("projects/loose.txt"), "x").unwrap();
    assert!(for_setup(&ws, "Other").unwrap_err().contains("move it into a mission"));
    let _ = fs::remove_dir_all(&d);
}

fn temp(name: &str) -> (PathBuf, Workspace) {
    let d = std::env::temp_dir().join(format!("hs-mi-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    let ws = Workspace::open(&d).unwrap();
    (d, ws)
}

#[test]
/// Archive is a status; a draft goes to the Bin and comes back; on board, uncommitted or unpushed work is refused.
fn archive_bin_and_restore() {
    let (d, ws) = temp("bin");
    let a = create(&ws, "Alpha", "", "", "blank").unwrap();
    let b = create(&ws, "Beta Draft", "", "", "blank").unwrap();
    assert_eq!(set_status(&ws, &a.id, "archived").unwrap().status, "archived");
    assert!(set_status(&ws, &a.id, "gone").is_err());
    assert!(to_bin(&ws, &b.id, Some(&b.id)).unwrap_err().contains("on board"));
    assert!(
        to_bin(&ws, &b.id, None).unwrap_err().contains("Archive"),
        "only an archived Mission goes to the Bin"
    );
    set_status(&ws, &b.id, "archived").unwrap();
    let dir = d.join("projects").join(&b.id);
    let g = |a: &[&str]| {
        let o = std::process::Command::new("git")
            .args(a)
            .current_dir(&dir)
            .output()
            .unwrap();
        assert!(o.status.success(), "{:?}", a);
    };
    g(&["init", "-q", "-b", "main"]);
    g(&["add", "-A"]);
    g(&["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "one"]);
    fs::write(dir.join("notes.txt"), "x").unwrap();
    assert!(to_bin(&ws, &b.id, None).unwrap_err().contains("not committed"));
    fs::remove_file(dir.join("notes.txt")).unwrap();
    g(&["remote", "add", "origin", "https://github.com/example/beta"]);
    assert!(
        to_bin(&ws, &b.id, None).unwrap_err().contains("GitHub does not have"),
        "commits never pushed"
    );
    g(&["update-ref", "refs/remotes/origin/main", "HEAD"]);
    let binned = to_bin(&ws, &b.id, None).unwrap();
    assert_eq!(
        (binned.name.as_str(), binned.until - binned.binned),
        ("Beta Draft", BIN_DAYS * 86400)
    );
    assert!(!dir.exists());
    let l = list(&ws, None).unwrap();
    assert_eq!(l.missions.len(), 1);
    assert_eq!(l.bin.len(), 1);
    assert_eq!(l.bin[0].name, "Beta Draft");
    assert_eq!(bin_restore(&ws, &binned.entry).unwrap(), "Beta Draft");
    assert!(dir.join(".dreamsuite").join("mission.json").is_file());
    assert!(bin_list(&ws).unwrap().is_empty());
    // An entry past its 30 days is removed for good when the Bin is read.
    let old = format!("{}.{}", b.id, now() - BIN_DAYS * 86400 - 5);
    fs::create_dir_all(d.join(BIN).join(&old)).unwrap();
    assert!(bin_list(&ws).unwrap().is_empty());
    assert!(!d.join(BIN).join(&old).exists());
    let _ = fs::remove_dir_all(&d);
}

#[test]
/// The app's own leftovers in the projects folder are moved aside; anything else keeps the dock offer.
fn the_apps_own_leftovers_are_moved_aside_never_deleted() {
    let (d, ws) = temp("leftovers");
    let p = projects(&ws).unwrap();
    fs::write(
        p.join("serve.mjs"),
        "// Made by DreamSuite Harness Studio (local server).\nimport x from 'y';\n",
    )
    .unwrap();
    fs::write(
        p.join("package.json"),
        r#"{"name":"projects","private":true,"scripts":{"serve":"node serve.mjs"}}"#,
    )
    .unwrap();
    fs::create_dir_all(p.join(".harness-local")).unwrap();
    fs::write(p.join(".harness-local/local.json"), "{}").unwrap();
    assert_eq!(tidy_leftovers(&ws).unwrap(), 3);
    assert!(legacy_entries(&ws).unwrap().is_empty());
    let kept = fs::read_dir(ws.root().join(".dreamsuite-leftovers"))
        .unwrap()
        .flatten()
        .next()
        .unwrap()
        .path();
    assert!(kept.join("serve.mjs").is_file(), "moved, not deleted");
    // A real project file among them: nothing moves.
    fs::write(
        p.join("serve.mjs"),
        "// Made by DreamSuite Harness Studio (local server).\n",
    )
    .unwrap();
    fs::write(p.join("index.html"), "<p>mine</p>").unwrap();
    assert_eq!(tidy_leftovers(&ws).unwrap(), 0);
    assert_eq!(legacy_entries(&ws).unwrap().len(), 2);
    // A package.json with the owner's own script is not ours.
    fs::remove_file(p.join("index.html")).unwrap();
    fs::write(
        p.join("package.json"),
        r#"{"name":"x","scripts":{"serve":"node serve.mjs","build":"vite build"}}"#,
    )
    .unwrap();
    assert_eq!(tidy_leftovers(&ws).unwrap(), 0);
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn ids_are_names_never_paths() {
    assert!(valid_id("sotc") && valid_id("dream-suite-2"));
    for bad in ["", "a", "../x", "A", "x/y", "-x", "x-", "a--b", "a b", &"x".repeat(33)] {
        assert!(!valid_id(bad), "{bad}");
    }
    assert_eq!(slug("Shadows of the Corn!"), "shadows-of-the-corn");
    assert_eq!(slug("  ../../etc  "), "etc");
    assert_eq!(slug("..."), "");
}

#[test]
fn create_lists_and_refuses_a_twin() {
    let (d, ws) = temp("create");
    let c = create(&ws, "Notes API", "A small API", "", "blank").unwrap();
    assert_eq!(c.id, "notes-api");
    assert!(ws.root().join("projects/notes-api/MISSION.md").is_file());
    for f in [
        "AGENTS.md",
        "CLAUDE.md",
        ".gitignore",
        "docs/STARTUP.md",
        "docs/THREAT-MODEL.md",
        "docs/briefings/README.md",
    ] {
        assert!(ws.root().join("projects/notes-api").join(f).is_file(), "starter {f}");
    }
    let agents = fs::read_to_string(ws.root().join("projects/notes-api/AGENTS.md")).unwrap();
    assert!(
        agents.contains("Notes API") && !agents.contains("{{"),
        "templates filled"
    );
    let l = list(&ws, Some("notes-api")).unwrap();
    assert_eq!(l.current.as_deref(), Some("notes-api"));
    assert!(!l.legacy);
    assert_eq!(l.missions.len(), 1);
    assert!(create(&ws, "notes api", "", "", "blank").is_err(), "same id twice");
    assert!(create(&ws, "x\u{7}y", "", "", "blank").is_err(), "control characters");
    assert_eq!(
        list(&ws, Some("gone")).unwrap().current,
        None,
        "a pick that is not a mission is dropped"
    );
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn adopt_moves_the_old_project_in_whole() {
    let (d, ws) = temp("adopt");
    let p = ws.root().join("projects");
    fs::create_dir_all(p.join("harness")).unwrap();
    fs::write(p.join("harness/a.txt"), "a").unwrap();
    fs::write(p.join("README.md"), "r").unwrap();
    fs::create_dir_all(p.join(".git")).unwrap();
    fs::write(
        p.join(".git/config"),
        "[core]\n\tbare = false\n[remote \"origin\"]\n\turl = git@github.com:GoliathRulz/Shadows_of_the_Corn.git\n",
    )
    .unwrap();
    create(&ws, "Other", "", "", "blank").unwrap();
    let l = list(&ws, None).unwrap();
    assert!(l.legacy);
    assert_eq!(
        l.legacy_items,
        vec![".git".to_string(), "README.md".to_string(), "harness".to_string()]
    );
    let c = adopt(&ws, "Shadows of the Corn", "Browser game", "").unwrap();
    assert!(p.join("shadows-of-the-corn/harness/a.txt").is_file());
    assert!(p.join("shadows-of-the-corn/README.md").is_file());
    assert_eq!(
        c.repo.as_deref(),
        Some("GoliathRulz/Shadows_of_the_Corn"),
        "found in its git settings"
    );
    assert_eq!(
        repo_link(&ws, &c.id).unwrap(),
        "https://github.com/GoliathRulz/Shadows_of_the_Corn"
    );
    assert!(
        p.join("other/MISSION.md").is_file(),
        "another mission is left where it is"
    );
    assert!(!p.join("harness").exists());
    let l = list(&ws, Some(&c.id)).unwrap();
    assert!(!l.legacy);
    assert_eq!(l.missions.len(), 2);
    assert!(adopt(&ws, "Again", "", "").is_err(), "nothing left to move");
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn startup_follows_the_folder_and_approval_waits_for_it() {
    let (d, ws) = temp("startup");
    let c = create(&ws, "Lab", "A test lab", "o/lab", "blank").unwrap();
    let dir = ws.root().join("projects/lab");
    let st = |ws: &Workspace| list(ws, None).unwrap().missions.into_iter().next().unwrap().startup;
    let s = st(&ws);
    assert!(s.iter().find(|x| x.id == "rules").unwrap().done, "starter pack is in");
    assert!(
        !s.iter().find(|x| x.id == "docs").unwrap().done,
        "FILL markers still there"
    );
    assert!(approve(&ws, &c.id).is_err(), "not before the steps are done");
    for f in FILLED {
        let p = dir.join(f);
        let t = fs::read_to_string(&p).unwrap();
        fs::write(&p, t.replace("<!-- FILL", "filled <!-- done")).unwrap();
    }
    fs::create_dir_all(dir.join(".git")).unwrap();
    fs::create_dir_all(dir.join("harness")).unwrap();
    fs::write(dir.join("docs/briefings/next.md"), "x").unwrap();
    assert!(
        !st(&ws).iter().find(|x| x.id == "card").unwrap().done,
        "no stack picked yet"
    );
    set_stack(&ws, &c.id, "api", &[]).unwrap();
    assert!(
        st(&ws).iter().filter(|x| x.id != "approved").all(|x| x.done),
        "{:?}",
        st(&ws)
    );
    approve(&ws, &c.id).unwrap();
    assert!(st(&ws).iter().all(|x| x.done));
    fs::write(dir.join("AGENTS.md"), "my own rules").unwrap();
    assert!(
        add_starter(&ws, &c.id).unwrap().is_empty(),
        "nothing missing, nothing written"
    );
    assert_eq!(
        fs::read_to_string(dir.join("AGENTS.md")).unwrap(),
        "my own rules",
        "never overwritten"
    );
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn releases_are_this_missions_version_tags_newest_first() {
    let (d, ws) = temp("rels");
    create(&ws, "Rocket", "", "o/rocket", "blank").unwrap();
    let g = ws.root().join("projects/rocket/.git");
    assert!(releases(&ws, "rocket").unwrap().is_empty());
    fs::create_dir_all(g.join("refs/tags")).unwrap();
    for t in [
        "rocket-v1.2.0",
        "rocket-v1.10.0",
        "other-v9.0.0",
        "rocket-v1.2",
        "rocket-vx.1.2",
    ] {
        fs::write(g.join("refs/tags").join(t), "abc").unwrap();
    }
    fs::write(
        g.join("packed-refs"),
        "# pack-refs\nabc refs/tags/rocket-v0.9.1\nabc refs/tags/rocket-v1.2.0\n",
    )
    .unwrap();
    assert_eq!(
        releases(&ws, "rocket").unwrap(),
        vec!["rocket-v1.10.0", "rocket-v1.2.0", "rocket-v0.9.1"]
    );
    assert_eq!(
        release_link(&ws, "rocket", "rocket-v1.2.0").unwrap(),
        "https://github.com/o/rocket/releases/tag/rocket-v1.2.0"
    );
    assert!(release_link(&ws, "rocket", "other-v9.0.0").is_err());
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn only_github_repositories_are_taken() {
    for ok in [
        "a/b",
        "https://github.com/a-b/c.d_e.git",
        "github.com/a/b/",
        "git@github.com:a/b.git",
        "ssh://git@github.com/a/b",
    ] {
        assert!(repo_of(ok).is_some(), "{ok}");
    }
    for bad in [
        "https://gitlab.com/a/b",
        "https://github.com.evil.io/a/b",
        "https://evil.io/github.com/a/b",
        "a",
        "a/b/c",
        "-a/b",
        "a/..",
        "a/b c",
        "javascript:alert(1)",
        "file:///a/b",
    ] {
        assert!(repo_of(bad).is_none(), "{bad}");
    }
    assert_eq!(
        repo_url("https://github.com/o/r.git").as_deref(),
        Some("https://github.com/o/r")
    );
    let (d, ws) = temp("repo");
    create(&ws, "Notes", "", "", "blank").unwrap();
    assert!(repo_link(&ws, "notes").is_err());
    assert!(set_repo(&ws, "notes", "https://gitlab.com/x/y").is_err());
    set_repo(&ws, "notes", "x/y").unwrap();
    assert_eq!(repo_link(&ws, "notes").unwrap(), "https://github.com/x/y");
    assert!(fs::read_to_string(ws.root().join("projects/notes/MISSION.md"))
        .unwrap()
        .contains("https://github.com/x/y"));
    assert!(set_repo(&ws, "../x", "x/y").is_err());
    fs::remove_dir_all(&d).unwrap();
}

#[cfg(unix)]
#[test]
fn a_linked_folder_is_never_a_mission() {
    let (d, ws) = temp("link");
    let other = std::env::temp_dir().join(format!("hs-mi-out-{}", std::process::id()));
    fs::create_dir_all(other.join(CARD_DIR)).unwrap();
    fs::write(other.join(CARD_DIR).join(CARD), r#"{"id":"evil","name":"Evil"}"#).unwrap();
    std::os::unix::fs::symlink(&other, ws.root().join("projects/evil")).unwrap();
    assert!(cards(&ws).unwrap().is_empty());
    fs::remove_dir_all(&d).unwrap();
    fs::remove_dir_all(&other).unwrap();
}

#[test]
fn each_starter_mission_arrives_working_and_documented() {
    let (d, ws) = temp("kinds");
    assert!(create(&ws, "Bad", "", "", "../etc").is_err(), "unknown kind");
    assert!(
        fs::symlink_metadata(d.join("projects/bad")).is_err(),
        "nothing made for a refused kind"
    );
    for (kind, must) in [
        ("hello-harness", "src/greet.js"),
        ("captains-log", "src/server.js"),
        ("asteroid-run", "src/logic.js"),
        ("dream-street", "art/samantha.webp"),
    ] {
        let c = create(&ws, &format!("Try {kind}"), "Learning", "", kind).unwrap();
        let dir = d.join("projects").join(&c.id);
        assert!(dir.join(must).is_file(), "{kind}: {must}");
        assert!(
            dir.join("AGENTS.md").is_file() && dir.join("docs/STARTUP.md").is_file(),
            "{kind}: generic pack fills the gaps"
        );
        let steps = startup(&dir, &c);
        let docs = steps.iter().find(|s| s.id == "docs").unwrap();
        assert!(docs.done, "{kind}: docs already filled: {}", docs.why);
        assert!(
            steps.iter().find(|s| s.id == "briefing").unwrap().done,
            "{kind}: first briefing"
        );
        for (rel, _) in starter_files(kind).unwrap() {
            let t = fs::read_to_string(dir.join(rel)).unwrap();
            // A workflow's own ${{ ... }} expressions are GitHub's, not ours.
            assert!(
                !t.replace("${{", "").contains("{{"),
                "{kind}: {rel} keeps a placeholder"
            );
        }
    }
    let _ = fs::remove_dir_all(&d);
}

#[test]
/// A brought-in project keeps its own files; DreamSuite's version of each waits aside; a failed copy leaves nothing.
fn bring_in_keeps_the_projects_files_and_a_failed_copy_leaves_nothing() {
    let (d, ws) = temp("bring-in");
    let fill = |stage: &Path| -> Result<(), String> {
        fs::create_dir_all(stage.join("src")).map_err(|e| e.to_string())?;
        fs::write(stage.join("AGENTS.md"), "our own rules\n").map_err(|e| e.to_string())?;
        fs::write(
            stage.join("package.json"),
            r#"{"name":"n","dependencies":{"express":"^5"}}"#,
        )
        .map_err(|e| e.to_string())
    };
    let (c, added, aside) = bring_in(&ws, "Notes API", "An API", "", &fill).unwrap();
    let dir = dir_of(&ws, &c.id).unwrap();
    assert_eq!(fs::read_to_string(dir.join("AGENTS.md")).unwrap(), "our own rules\n");
    assert_eq!(aside, vec!["AGENTS.md".to_string()]);
    assert!(dir.join("docs/dreamsuite-starter/AGENTS.md").is_file());
    assert!(added.contains(&"docs/ARCHITECTURE.md".to_string()));
    assert!(!c.stack.is_empty(), "the stack is read from its files");
    assert!(card_at(&dir).is_some());
    let bad = |stage: &Path| -> Result<(), String> {
        fs::create_dir_all(stage).map_err(|e| e.to_string())?;
        fs::write(stage.join("half.txt"), "x").map_err(|e| e.to_string())?;
        Err("copy failed".into())
    };
    assert!(bring_in(&ws, "Half", "", "", &bad).is_err());
    assert!(!ws.root().join("projects/half").exists());
    assert!(!ws.root().join(".dreamsuite-incoming/half").exists());
    assert!(bring_in(&ws, "Notes API", "", "", &fill).is_err(), "the name is taken");
    let _ = fs::remove_dir_all(&d);
}

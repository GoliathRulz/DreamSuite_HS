//! Publishing to the public twin, signing keys for public releases, the PC runner and start with Windows, clean-up,
//! VR test setup, the first test, optional parts, app updates and opening a game.
//! Flow: the window calls a command; publish.rs checks and pushes the public twin, signkey.rs makes the key, runner.rs
//! sets up and keeps the runner awake, updates.rs and install.rs check and install signed updates.
//! Works with: lib.rs (shared helpers), publish.rs, signkey.rs, runner.rs, cleanup.rs, updates.rs, install.rs,
//! ui/app.js and ui/app-machine.js (the pages).

use crate::*;

/// The keep-awake child of the PC runner's distro, while the runner should take jobs (runner.rs).
pub(crate) static RUNNER_CHILD: std::sync::Mutex<Option<std::process::Child>> = std::sync::Mutex::new(None);
/// One runner setup at a time.
pub(crate) static RUNNER_BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Whether the keep-awake child is still running.
pub(crate) fn runner_running() -> bool {
    RUNNER_CHILD
        .lock()
        .ok()
        .map(|mut g| match g.as_mut() {
            Some(c) => matches!(c.try_wait(), Ok(None)),
            None => false,
        })
        .unwrap_or(false)
}

/// The Mission on board's github.com repository, from its origin remote.
pub(crate) fn runner_repo(app: &tauri::AppHandle) -> Result<(String, String), String> {
    on_board()?;
    let dir = workspace::Workspace::open(&chosen_root(app)?)?.project()?;
    let url = crew::git(&dir, &["remote", "get-url", "origin"])
        .map_err(|_| "the Mission has no GitHub repository yet: finish Put it on GitHub in setup first".to_string())?;
    keyhand::github_repo(&url).ok_or_else(|| "the Mission's origin is not a github.com repository".to_string())
}

/// Calls the GitHub API with the vault's GITHUB_TOKEN (read here, for this call only) and returns (status, JSON).
pub(crate) async fn runner_api(
    app: &tauri::AppHandle,
    method: reqwest::Method,
    path: &str,
    body: Option<serde_json::Value>,
) -> Result<(u16, serde_json::Value), String> {
    let key = app.state::<VaultState>().lock().ok().and_then(|mut v| v.with_key("GITHUB_TOKEN", |k| zeroize::Zeroizing::new(k.to_string())))
        .ok_or("open the vault: the runner needs your GITHUB_TOKEN (with Administration and Variables access to this repository)")?;
    let mut rq = updates::client()?
        .request(method, format!("https://api.github.com/{path}"))
        .header("Authorization", format!("Bearer {}", key.as_str()))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28");
    if let Some(b) = body {
        rq = rq.json(&b);
    }
    let res = rq.send().await.map_err(|e| format!("cannot reach GitHub: {e}"))?;
    let st = res.status().as_u16();
    let v: serde_json::Value = res.json().await.unwrap_or_default();
    Ok((st, if st == 404 { serde_json::Value::Null } else { v }))
}

/// Checks GitHub says the Mission's repository is private (the only place the PC runner is offered).
pub(crate) async fn runner_private(app: &tauri::AppHandle) -> Result<(String, String), String> {
    let (o, r) = runner_repo(app)?;
    let (_, v) = runner_api(app, reqwest::Method::GET, &format!("repos/{o}/{r}"), None).await?;
    runner::private_ok(&v)?;
    Ok((o, r))
}

/// The vault's open values, by name, only to look for them in what leaves the computer (never shown or logged).
pub(crate) fn vault_values(app: &tauri::AppHandle) -> Vec<(String, String)> {
    let mut out = Vec::new();
    if let Some(v) = app.try_state::<VaultState>() {
        if let Ok(mut g) = v.lock() {
            let st = g.status();
            if st.open {
                for n in st.names {
                    if let Some(val) = g.with_key(&n, |x| x.to_string()) {
                        out.push((n, val));
                    }
                }
            }
        }
    }
    out
}

/// Words for findings of the secrets scan: where and what kind, never the text.
pub(crate) fn hits_text(hits: &[publish::Hit]) -> String {
    hits.iter()
        .take(8)
        .map(|h| format!("{} line {}: {}", h.file, h.line, h.kind))
        .collect::<Vec<_>>()
        .join("; ")
}

/// Secrets scan before every push: the lines a push would add, against key shapes and the vault's own values. Any find
/// holds the push.
pub(crate) fn push_scan(app: &tauri::AppHandle, dir: &Path) -> Result<(), String> {
    let hits = publish::scan_push(dir, &vault_values(app))?;
    if hits.is_empty() {
        return Ok(());
    }
    Err(format!("held: the secrets scan found {} possible key{} in what this push would send ({}). Remove it, rewrite that commit, then push again.",
        hits.len(), if hits.len() == 1 { "" } else { "s" }, hits_text(&hits)))
}

/// One public release, kept in the Mission's .harness/publish.json for Deep Space on the line.
#[derive(serde::Serialize, serde::Deserialize, Clone, Default)]
pub(crate) struct PublicRecord {
    version: String,
    public: String,
    private_sha: String,
    public_sha: String,
    at: u64,
    url: String,
}

/// What the Publish to public card shows without the network.
#[derive(serde::Serialize, Default)]
pub(crate) struct PublishStatus {
    offered: bool,
    repo: Option<String>,
    public: Option<String>,
    last: Option<PublicRecord>,
    note: String,
}

/// The Mission's publish record file.
pub(crate) fn publish_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    under_no_link(
        &workspace::Workspace::open(&chosen_root(app)?)?.project()?,
        &[".harness", "publish.json"],
    )
}

/// Says whether the boarded Mission can publish (its repository name ends in _private) and its last public release.
#[tauri::command]
pub(crate) fn publish_status(app: tauri::AppHandle) -> Result<PublishStatus, String> {
    let mut s = PublishStatus::default();
    let Ok((o, r)) = runner_repo(&app) else {
        s.note = "Board a Mission that is on GitHub first.".into();
        return Ok(s);
    };
    s.repo = Some(format!("{o}/{r}"));
    match publish::public_name(&r) {
        Some(p) => {
            s.offered = true;
            s.public = Some(format!("{o}/{p}"));
        }
        None => {
            s.note = format!(
                "Only a private Mission publishes: its repository name ends in {} (this one is {r}).",
                publish::SUFFIX
            )
        }
    }
    s.last = publish_file(&app)
        .ok()
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|t| serde_json::from_str(&t).ok());
    Ok(s)
}

/// The checks before a public release, in the walkthrough's order. Each is (what, passed, words).
#[derive(serde::Serialize, Default)]
pub(crate) struct PublishCheck {
    version: String,
    public: String,
    steps: Vec<(String, bool, String)>,
    ready: bool,
    new_repo: String,
}

/// The local half of Publish to public's checks: HEAD, whether main is clean, the branch, the licence check, the green
/// receipt and the secrets scan (how many lines and what it found).
pub(crate) type LocalChecks = (
    String,
    bool,
    String,
    Result<String, String>,
    Result<String, String>,
    Result<(u64, Vec<publish::Hit>), String>,
);

/// Runs every check of Publish to public without changing anything: private repository, public twin, clean main
/// matching GitHub, green receipt, licence, secrets scan of the whole snapshot, and the next major version.
pub(crate) async fn publish_checks(
    app: &tauri::AppHandle,
) -> Result<(PublishCheck, PathBuf, String, String, String, String), String> {
    let mut c = PublishCheck::default();
    let (o, r) = runner_repo(app)?;
    let p = publish::public_name(&r).ok_or_else(|| {
        format!(
            "only a private Mission publishes: its repository name ends in {}",
            publish::SUFFIX
        )
    })?;
    c.public = format!("{o}/{p}");
    c.new_repo = format!("https://github.com/new?owner={o}&name={p}&visibility=public");
    let mut ok = true;
    let mut step = |what: &str, pass: bool, words: String| {
        ok &= pass;
        c.steps.push((what.to_string(), pass, words));
    };
    let (_, v) = runner_api(app, reqwest::Method::GET, &format!("repos/{o}/{r}"), None).await?;
    let private = v["private"].as_bool() == Some(true);
    step(
        "Private repository",
        private,
        if private {
            format!("{o}/{r} is private")
        } else {
            format!("{o}/{r} is not private: keep all work in a private repository")
        },
    );
    let (st, pv) = runner_api(app, reqwest::Method::GET, &format!("repos/{o}/{p}"), None).await?;
    let branch = pv["default_branch"].as_str().unwrap_or("main").to_string();
    let pub_ok = st == 200
        && pv["private"].as_bool() == Some(false)
        && pv["owner"]["login"].as_str().map(|x| x.eq_ignore_ascii_case(&o)) == Some(true);
    step(
        "Public repository",
        pub_ok,
        if st == 404 {
            format!("{o}/{p} does not exist yet: make it on GitHub, public and empty (the button opens the form filled in), and let your GitHub token write to it")
        } else if pub_ok {
            format!("{o}/{p} is public")
        } else {
            format!("{o}/{p} is private or not yours: it must be public, under {o}")
        },
    );
    let dir = workspace::Workspace::open(&chosen_root(app)?)?.project()?;
    let d2 = dir.clone();
    let node = engine::node_path()?;
    let secrets = vault_values(app);
    let local = tauri::async_runtime::spawn_blocking(move || -> Result<LocalChecks, String> {
        let head = crew::git(&d2, &["rev-parse", "HEAD"])?;
        let on = crew::git(&d2, &["symbolic-ref", "--short", "HEAD"]).unwrap_or_default();
        let clean = crew::git(&d2, &["status", "--porcelain"])
            .map(|s| s.trim().is_empty())
            .unwrap_or(false);
        let _ = crew::git(&d2, &["fetch", "--quiet", "origin", &on]);
        let remote = crew::git(&d2, &["rev-parse", &format!("origin/{on}")]).unwrap_or_default();
        let proven = clean && (on == "main" || on == "master") && remote.trim() == head.trim();
        let why = if !clean {
            "the Mission folder has changes not committed".to_string()
        } else if on != "main" && on != "master" {
            format!("the Mission is on {on}: switch to main")
        } else if remote.trim() != head.trim() {
            "main here is not the same as main on GitHub: push it, prove it in private, then publish".to_string()
        } else {
            format!("main {} is on GitHub", &head.trim()[..7.min(head.trim().len())])
        };
        let receipt = keyhand::receipt(&d2, &node);
        let lic = publish::licence(&d2, head.trim());
        let scan = publish::scan_tree(&d2, head.trim(), &secrets);
        Ok((head.trim().to_string(), proven, why, receipt, lic, scan))
    })
    .await
    .map_err(|e| e.to_string())??;
    let (head, proven, why, receipt, lic, scan) = local;
    step("Proven in private", proven, why);
    step(
        "Full local check",
        receipt.is_ok(),
        match &receipt {
            Ok(g) => g.clone(),
            Err(e) => e.clone(),
        },
    );
    step(
        "Open source licence",
        lic.is_ok(),
        match &lic {
            Ok(l) => l.clone(),
            Err(e) => e.clone(),
        },
    );
    match &scan {
        Ok((n, hits)) if hits.is_empty() => step(
            "Secrets scan",
            true,
            format!("{n} files read, nothing that looks like a key"),
        ),
        Ok((n, hits)) => step(
            "Secrets scan",
            false,
            format!(
                "{n} files read; {} possible key{}: {}",
                hits.len(),
                if hits.len() == 1 { "" } else { "s" },
                hits_text(hits)
            ),
        ),
        Err(e) => step("Secrets scan", false, e.clone()),
    }
    let tags: Vec<String> = if st == 200 {
        let (_, t) = runner_api(
            app,
            reqwest::Method::GET,
            &format!("repos/{o}/{p}/tags?per_page=100"),
            None,
        )
        .await?;
        t.as_array()
            .map(|a| a.iter().filter_map(|x| x["name"].as_str().map(String::from)).collect())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    c.version = publish::next_major(&tags);
    c.ready = ok;
    Ok((c, dir, head, o, p, branch))
}

/// Checks a public release without making it, for the walkthrough's list.
#[tauri::command]
pub(crate) async fn publish_check(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
) -> Result<PublishCheck, String> {
    unlocked(&lk)?;
    on_board()?;
    Ok(publish_checks(&app).await?.0)
}

/// Publish to public: with a fresh 2FA Auth Code, runs every check again, backs up, pushes ONE commit holding the
/// snapshot of private main to the public repository (no private history), makes the next MAJOR release there and
/// records it for Deep Space on the line.
#[tauri::command]
pub(crate) async fn publish_public(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<PublicRecord, String> {
    unlocked(&lk)?;
    on_board()?;
    disk_floor(&app)?;
    vault_job(v, move |v| v.step_up_as(&code, "publish_public")).await?;
    let (c, dir, head, o, p, branch) = publish_checks(&app).await?;
    commands::managed::publish_gate(&app, &dir, &head)?;
    if !c.ready {
        let bad: Vec<String> = c
            .steps
            .iter()
            .filter(|s| !s.1)
            .map(|s| format!("{}: {}", s.0, s.2))
            .collect();
        return Err(format!("held: {}", bad.join(". ")));
    }
    let a2 = app.clone();
    tauri::async_runtime::spawn_blocking(move || safety_backup(&a2, "a public release"))
        .await
        .map_err(|e| e.to_string())??;
    let key = app
        .state::<VaultState>()
        .lock()
        .ok()
        .and_then(|mut v| v.with_key("GITHUB_TOKEN", |k| zeroize::Zeroizing::new(k.to_string())))
        .ok_or("open the vault: publishing needs your GITHUB_TOKEN")?;
    let work = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("publish")
        .join(&p);
    let who = crew::git(&dir, &["log", "-1", "--format=%an%n%ae", &head]).unwrap_or_default();
    let mut wl = who.lines();
    let (name, email) = (
        wl.next().unwrap_or("DreamSuite").to_string(),
        wl.next().unwrap_or("dreamsuite@users.noreply.github.com").to_string(),
    );
    let (version, d2, h2, k2, url) = (
        c.version.clone(),
        dir.clone(),
        head.clone(),
        key.to_string(),
        format!("https://github.com/{o}/{p}.git"),
    );
    let public_sha = tauri::async_runtime::spawn_blocking(move || {
        let s = publish::Snap {
            version: &version,
            from: &h2,
            name: &name,
            email: &email,
            branch: &branch,
        };
        publish::push_snapshot(&d2, &h2, &work, &url, Some(&k2), &s)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| keyhand::scrub(&e, std::slice::from_ref(&*key)))?;
    drop(key);
    let body = serde_json::json!({ "tag_name": c.version, "target_commitish": public_sha, "name": format!("{p} {}", c.version), "make_latest": "true",
        "body": format!("Major release {} of {p}, published from DreamSuite Harness Studio after a green full local check, an open source licence check and a secrets scan.", c.version) });
    let (st, rel) = runner_api(
        &app,
        reqwest::Method::POST,
        &format!("repos/{o}/{p}/releases"),
        Some(body),
    )
    .await?;
    if st != 201 {
        return Err(format!("the code is on {o}/{p} but GitHub answered {st} to the release: {}. Make the release {} by hand on GitHub.", rel["message"].as_str().unwrap_or(""), c.version));
    }
    let rec = PublicRecord {
        version: c.version,
        public: format!("{o}/{p}"),
        private_sha: head,
        public_sha,
        at: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        url: rel["html_url"].as_str().unwrap_or("").to_string(),
    };
    if let Ok(f) = publish_file(&app) {
        if let Some(par) = f.parent() {
            let _ = std::fs::create_dir_all(par);
        }
        let _ = std::fs::write(f, serde_json::to_vec_pretty(&rec).unwrap_or_default());
    }
    health_note(&app, "publish", &format!("{} {} is public", rec.public, rec.version));
    Ok(rec)
}

/// Opens GitHub's new repository form filled in for the public twin ("new"), or the last public release ("release").
/// The address is built here from the Mission's own repository; the page names only which one.
#[tauri::command]
pub(crate) fn publish_open(app: tauri::AppHandle, which: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let (o, r) = runner_repo(&app)?;
    let p = publish::public_name(&r).ok_or("only a private Mission publishes")?;
    let url = match which.as_str() {
        "new" => format!("https://github.com/new?owner={o}&name={p}&visibility=public"),
        "release" => format!("https://github.com/{o}/{p}/releases/latest"),
        // Signing keys: where the secrets live, and where a fine-grained token gets "Secrets: Read and write".
        "secrets" => format!("https://github.com/{o}/{p}/settings/secrets/actions"),
        "token" => "https://github.com/settings/personal-access-tokens".to_string(),
        _ => return Err("not a page this opens".into()),
    };
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

// ===== SIGNING KEYS FOR PUBLIC RELEASES (signkey.rs) =====
#[derive(serde::Serialize, Default)]
pub(crate) struct SigningStatus {
    offered: bool,
    public: Option<String>,
    pubkey: Option<String>,
    pq_pubkey: Option<String>,
    key_name: String,
    pass_name: String,
    note: String,
}

/// Where the public key is kept in the Mission (safe to share; the private half is never written to the Mission).
pub(crate) fn signing_pub_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    under_no_link(
        &workspace::Workspace::open(&chosen_root(app)?)?.project()?,
        &[".harness", "signing-key.pub"],
    )
}

/// Where the post-quantum public key is kept in the Mission, to be committed: the release run checks each signature
/// against it before publishing.
pub(crate) fn signing_pq_pub_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    under_no_link(
        &workspace::Workspace::open(&chosen_root(app)?)?.project()?,
        &["keys", "release-mldsa65.pub.pem"],
    )
}

/// Whether the boarded Mission can have a signing key made (only one headed for a public repository) and its public
/// key if one was made. No argument; read only.
#[tauri::command]
pub(crate) fn signing_key_status(app: tauri::AppHandle) -> Result<SigningStatus, String> {
    let p = publish_status(app.clone())?;
    let pubkey = signing_pub_file(&app)
        .ok()
        .and_then(|f| std::fs::read_to_string(f).ok())
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty() && t.len() < 4096);
    let pq_pubkey = signing_pq_pub_file(&app)
        .ok()
        .and_then(|f| std::fs::read_to_string(f).ok())
        .filter(|t| t.starts_with("-----BEGIN PUBLIC KEY-----") && t.len() < 8192);
    Ok(SigningStatus {
        offered: p.offered,
        public: p.public,
        pubkey,
        pq_pubkey,
        key_name: signkey::KEY_NAME.into(),
        pass_name: signkey::PASS_NAME.into(),
        note: if p.offered { String::new() } else { p.note },
    })
}

/// Makes a signing key for the Mission's public repository and puts it there as GitHub Actions secrets, sealed to the
/// repository's own key, after a fresh 2FA Auth Code: the updater's Ed25519 key and its password, and the post-quantum
/// ML-DSA-65 key (RELEASE_PQ_SIGNING_KEY) for a second signature on each release. Never replaces a secret that already
/// exists: a Mission with a working key gets only the post-quantum one added. Each new key goes to the vault and the
/// Mission first (the Ed25519 public key in .harness/signing-key.pub, the ML-DSA one in keys/release-mldsa65.pub.pem,
/// to commit), then to GitHub, so a try that fails halfway finishes with the same keys when pressed again.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // a window command: each state it reads is an argument
pub(crate) async fn signing_key_make(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    key_name: String,
    pass_name: String,
    password: String,
    again: String,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    let password = zeroize::Zeroizing::new(password);
    let again = zeroize::Zeroizing::new(again);
    if !signkey::name_ok(&key_name) || !signkey::name_ok(&pass_name) || key_name == pass_name {
        return Err("Secret names are capitals, digits and _ (up to 60, not starting with GITHUB_ or a digit), and the two must differ.".into());
    }
    let st = publish_status(app.clone())?;
    let public = st.public.filter(|_| st.offered).ok_or(
        "Only a Mission headed for a public repository gets a signing key: its repository name ends in _private.",
    )?;
    vault_job(v, move |v| v.step_up_as(&code, "signing_key_make")).await?;
    // The public repository must exist and be public: the key is for its releases.
    let (s0, r0) = runner_api(&app, reqwest::Method::GET, &format!("repos/{public}"), None).await?;
    if s0 == 404 {
        return Err(format!(
            "{public} does not exist yet: press Make the public repository on this card, then come back."
        ));
    }
    if s0 != 200 || r0["private"].as_bool() != Some(false) {
        return Err(format!(
            "{public} is not a public repository GitHub shows (answer {s0})."
        ));
    }
    let perm = "Your GITHUB_TOKEN cannot manage this repository's secrets. Press Open token settings, edit the token, add the public repository under Repository access, set Repository permissions, Secrets, to Read and write, save, then try again.";
    let pq_name = signkey::PQ_KEY_NAME.to_string();
    if key_name == pq_name || pass_name == pq_name {
        return Err(format!("{pq_name} is kept for the post-quantum key: pick other names."));
    }
    let names = [key_name.clone(), pass_name.clone(), pq_name.clone()];
    let mut on_github = [false; 3];
    for (i, n) in names.iter().enumerate() {
        let (st, _) = runner_api(
            &app,
            reqwest::Method::GET,
            &format!("repos/{public}/actions/secrets/{n}"),
            None,
        )
        .await?;
        on_github[i] = match st {
            404 => false,
            200 => true,
            401 | 403 => return Err(perm.into()),
            _ => return Err(format!("GitHub answered {st} for the secret {n}; nothing was changed.")),
        };
    }
    let pending_file = data_dir(&app)?.join(signkey::PENDING_FILE);
    let resume = signkey::pending_read(&pending_file).filter(|p| p.matches(&public, &names));
    let plan = signkey::plan(on_github, resume.is_some()).map_err(|e| e.replace("{public}", &public))?;
    let (sk, k) = runner_api(
        &app,
        reqwest::Method::GET,
        &format!("repos/{public}/actions/secrets/public-key"),
        None,
    )
    .await?;
    if sk == 401 || sk == 403 {
        return Err(perm.into());
    }
    let (key_id, repo_key) = (
        k["key_id"].as_str().unwrap_or("").to_string(),
        k["key"].as_str().unwrap_or("").to_string(),
    );
    if sk != 200 || key_id.is_empty() || repo_key.is_empty() {
        return Err(format!("GitHub did not give the repository's secrets key ({sk})."));
    }
    // Fresh keys go to the vault and the Mission first, then a note that the upload is under way: if GitHub fails
    // halfway, pressing the button again sends the same keys instead of making new ones.
    if plan.make_ed {
        signkey::pass_ok(&password, &again)?;
        let pw = password.clone();
        let pair = tauri::async_runtime::spawn_blocking(move || signkey::generate(&pw))
            .await
            .map_err(|e| format!("the key maker stopped: {e}"))??;
        let made = [
            (key_name.as_str(), pair.private.as_str()),
            (pass_name.as_str(), password.as_str()),
        ];
        keep_in_vault(&app, &made)?;
        signkey::write_pub(&signing_pub_file(&app)?, &format!("{}\n", pair.public), "public key")?;
    }
    if plan.make_pq {
        let pq = tauri::async_runtime::spawn_blocking(signkey::generate_pq)
            .await
            .map_err(|e| format!("the key maker stopped: {e}"))??;
        keep_in_vault(&app, &[(&pq_name, &pq.private_pem)])?;
        signkey::write_pub(&signing_pq_pub_file(&app)?, &pq.public_pem, "post-quantum public key")?;
    }
    signkey::pending_write(&pending_file, &public, &names)?;
    let mut sent = Vec::new();
    for (i, n) in names.iter().enumerate() {
        if on_github[i] {
            continue;
        }
        let val = app
            .state::<VaultState>()
            .lock()
            .map_err(|_| "the vault is busy".to_string())?
            .with_key(n, |v| zeroize::Zeroizing::new(v.to_string()))
            .ok_or("Open the vault first: the key is kept there before it goes to GitHub.")?;
        let body =
            serde_json::json!({ "encrypted_value": signkey::seal(&repo_key, val.as_bytes())?, "key_id": key_id });
        let (st, _) = runner_api(
            &app,
            reqwest::Method::PUT,
            &format!("repos/{public}/actions/secrets/{n}"),
            Some(body),
        )
        .await?;
        if st == 401 || st == 403 {
            return Err(perm.into());
        }
        if st != 201 && st != 204 {
            return Err(format!("GitHub answered {st} when adding {n}. Nothing is lost: your vault keeps the keys. Press the button again to finish sending the same keys."));
        }
        sent.push(n.clone());
    }
    let _ = std::fs::remove_file(&pending_file);
    let list = sent.join(", ");
    key_log(
        &app,
        "the owner",
        "signing_key",
        "done",
        &format!("{list} added to {public}"),
    );
    Ok(format!("Done. {public} now has {list}, and your vault keeps a copy of each. Commit keys/release-mldsa65.pub.pem: each release is checked against it."))
}

/// Keeps freshly made keys in the vault before anything goes to GitHub, so a key is never only on GitHub, where it
/// cannot be read back.
fn keep_in_vault(app: &tauri::AppHandle, items: &[(&str, &str)]) -> Result<(), String> {
    let state = app.state::<VaultState>();
    let mut v = state.lock().map_err(|_| "the vault is busy".to_string())?;
    for (n, val) in items {
        v.put_made(n, val)
            .map_err(|e| format!("The key could not be kept in your vault ({e}); nothing went to GitHub."))?;
    }
    Ok(())
}

/// What the PC runner looks like now (Settings).
#[tauri::command]
pub(crate) async fn runner_status(app: tauri::AppHandle) -> Result<runner::Info, String> {
    let running = runner_running();
    let mut i = tauri::async_runtime::spawn_blocking(move || runner::probe(running))
        .await
        .map_err(|e| e.to_string())?;
    if let Ok((o, r)) = runner_repo(&app) {
        i.repo = Some(format!("{o}/{r}"));
    }
    i.kit = kit_dir(&app)
        .map(|d| d.join("runner").join("wsl-runner-setup.sh").is_file())
        .unwrap_or(false);
    Ok(i)
}

/// Sets up the PC runner for the Mission on board (runner.rs): private repositories only, a fresh 2FA Auth Code, the
/// distro imported after a hash check, the kit's script run with the token on standard input, HARNESS_RUNNER=own set,
/// then started. Progress goes to the window as runner-progress.
#[tauri::command]
pub(crate) async fn runner_setup(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    if !runner::offered() {
        return Err("the PC runner is for Windows for now".into());
    }
    disk_floor(&app)?;
    vault_job(v, move |v| v.step_up_as(&code, "runner_setup")).await?;
    if RUNNER_BUSY.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return Err("the runner is already being set up".into());
    }
    let r = runner_setup_steps(&app).await;
    RUNNER_BUSY.store(false, std::sync::atomic::Ordering::SeqCst);
    match &r {
        Ok(m) => health_note(&app, "runner", m),
        Err(e) => health_note(&app, "runner", &format!("setup stopped: {e}")),
    }
    r
}

/// The runner setup's steps, in order.
pub(crate) async fn runner_setup_steps(app: &tauri::AppHandle) -> Result<String, String> {
    use tauri::Emitter;
    let say = {
        let a = app.clone();
        move |m: String| {
            let _ = a.emit("runner-progress", m);
        }
    };
    say("Checking GitHub says the repository is private".into());
    let (o, r) = runner_private(app).await?;
    let info = tauri::async_runtime::spawn_blocking(|| runner::probe(false))
        .await
        .map_err(|e| e.to_string())?;
    if !info.wsl {
        return Err(info.note);
    }
    if !info.distro {
        let root = chosen_root(app)?;
        let dir = runner::disk_dir(&root);
        std::fs::create_dir_all(&dir).map_err(|e| format!("cannot make {}: {e}", dir.display()))?;
        say("Reading Canonical's hash list".into());
        let sums = updates::get_bytes(&updates::client()?, runner::SUMS_URL, "Canonical's hash list").await?;
        let want = runner::sum_for(&String::from_utf8_lossy(&sums), runner::IMAGE_NAME)
            .ok_or("Canonical's hash list does not name the Ubuntu 24.04 WSL image")?;
        let tar = root.join("runner").join("ubuntu.rootfs.tar.gz");
        runner::download(runner::IMAGE_URL, &tar, &want, &say).await?;
        say("Importing Ubuntu into its own WSL distro".into());
        let args = vec![
            "--import".into(),
            runner::DISTRO.into(),
            dir.display().to_string(),
            tar.display().to_string(),
            "--version".into(),
            "2".into(),
        ];
        let (c, out) = tauri::async_runtime::spawn_blocking(move || runner::wsl(&args, None))
            .await
            .map_err(|e| e.to_string())??;
        let _ = std::fs::remove_file(&tar);
        if c != 0 {
            return Err(format!("wsl --import failed: {}", out.trim()));
        }
    }
    let script = std::fs::read(kit_dir(app)?.join("runner").join("wsl-runner-setup.sh"))
        .map_err(|_| "this app's kit has no runner/wsl-runner-setup.sh (kit 2.14.0 or newer)".to_string())?;
    let copy = vec![
        "-d".into(),
        runner::DISTRO.into(),
        "-u".into(),
        "root".into(),
        "-e".into(),
        "sh".into(),
        "-c".into(),
        "cat > /root/wsl-runner-setup.sh".into(),
    ];
    let (c, out) = tauri::async_runtime::spawn_blocking(move || runner::wsl(&copy, Some(&script)))
        .await
        .map_err(|e| e.to_string())??;
    if c != 0 {
        return Err(format!("the setup script could not be copied in: {}", out.trim()));
    }
    say("Asking GitHub for a one-hour registration token".into());
    let (st, tv) = runner_api(
        app,
        reqwest::Method::POST,
        &format!("repos/{o}/{r}/actions/runners/registration-token"),
        None,
    )
    .await?;
    let token = zeroize::Zeroizing::new(tv.get("token").and_then(|t| t.as_str()).unwrap_or("").to_string());
    if st != 201 || token.is_empty() {
        return Err(format!("GitHub answered {st} for a registration token: your GITHUB_TOKEN needs Administration (write) on {o}/{r}. To fix it: on github.com make a short-lived fine-grained token for only {o}/{r} with Contents, Pull requests, Workflows, Administration and Variables each Read and write, save it in Security, Add a key, GITHUB_TOKEN (it replaces the old one), then press Set it up again. Administration and Variables are used only by this setup: afterwards put your everyday key (no Administration) back and delete the short-lived one on GitHub."));
    }
    let host = std::env::var("COMPUTERNAME").unwrap_or_default();
    let args = runner::setup_args(&format!("https://github.com/{o}/{r}"), &runner::runner_name(&host));
    let mut last = String::new();
    for round in 0..3 {
        say(if round == 0 {
            "Setting up the runner inside the distro (packages, Chrome, GitHub's runner app). This takes a while."
                .into()
        } else {
            "Restarting the distro and running the setup again".into()
        });
        let (a, input) = (args.clone(), format!("{}\n", token.as_str()).into_bytes());
        let (c, out) = tauri::async_runtime::spawn_blocking(move || runner::wsl(&a, Some(&input)))
            .await
            .map_err(|e| e.to_string())??;
        last = keyhand::scrub(&out, std::slice::from_ref(&*token));
        if c == 0 && last.contains("RUNNER READY") {
            break;
        }
        if last.contains("RESTART NEEDED") {
            let t = vec!["--terminate".to_string(), runner::DISTRO.to_string()];
            let _ = tauri::async_runtime::spawn_blocking(move || runner::wsl(&t, None)).await;
            continue;
        }
        return Err(format!(
            "the runner setup stopped: {}",
            last.lines()
                .rev()
                .take(4)
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect::<Vec<_>>()
                .join(" ")
        ));
    }
    drop(token);
    if !last.contains("RUNNER READY") {
        return Err("the runner setup did not finish after restarting the distro twice".into());
    }
    say("Sending the gate to this PC (HARNESS_RUNNER = own)".into());
    let body = serde_json::json!({ "name": "HARNESS_RUNNER", "value": "own" });
    let (st, _) = runner_api(
        app,
        reqwest::Method::POST,
        &format!("repos/{o}/{r}/actions/variables"),
        Some(body.clone()),
    )
    .await?;
    if st == 409 {
        let (st2, _) = runner_api(
            app,
            reqwest::Method::PATCH,
            &format!("repos/{o}/{r}/actions/variables/HARNESS_RUNNER"),
            Some(body),
        )
        .await?;
        if st2 != 204 {
            return Err(format!("GitHub answered {st2} setting HARNESS_RUNNER"));
        }
    } else if st != 201 {
        return Err(format!("GitHub answered {st} setting HARNESS_RUNNER: your GITHUB_TOKEN needs Variables (write). To fix it: on github.com make a short-lived fine-grained token for only {o}/{r} with Contents, Pull requests, Workflows, Administration and Variables each Read and write, save it in Security, Add a key, GITHUB_TOKEN (it replaces the old one), then press Set it up again. Administration and Variables are used only by this setup: afterwards put your everyday key (no Administration) back and delete the short-lived one on GitHub."));
    }
    runner_keep(app)?;
    Ok(format!("The runner is set up for {o}/{r} and taking jobs."))
}

/// Starts the keep-awake child (the runner's service runs while its distro does).
pub(crate) fn runner_keep(_app: &tauri::AppHandle) -> Result<(), String> {
    let mut g = RUNNER_CHILD
        .lock()
        .map_err(|_| "the runner state is busy".to_string())?;
    if let Some(c) = g.as_mut() {
        if matches!(c.try_wait(), Ok(None)) {
            return Ok(());
        }
    }
    *g = Some(runner::keep_awake()?);
    Ok(())
}

/// Starts the PC runner, after GitHub confirms again that the repository is private.
#[tauri::command]
pub(crate) async fn runner_start(app: tauri::AppHandle, lk: tauri::State<'_, LockState>) -> Result<(), String> {
    unlocked(&lk)?;
    disk_floor(&app)?;
    runner_private(&app).await?;
    runner_keep(&app)?;
    runner_remember(&app, true);
    Ok(())
}

/// Remembers whether the owner left the runner on, so a start at sign-in can start it again.
pub(crate) fn runner_remember(app: &tauri::AppHandle, on: bool) {
    if let Ok(f) = settings_file(app) {
        let mut s = place::read(&f);
        if s.runner_auto != on {
            s.runner_auto = on;
            let _ = place::write(&f, &s);
        }
    }
}

/// AUTO START: whether the app starts when the user signs in to the computer (the plugin writes the Windows Run key)
/// and whether the runner comes back with it. No argument; read only.
#[tauri::command]
pub(crate) fn autostart_get(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    use tauri_plugin_autostart::ManagerExt;
    let on = app
        .autolaunch()
        .is_enabled()
        .map_err(|e| format!("cannot read the start setting: {e}"))?;
    Ok(serde_json::json!({ "on": on, "runner": place::read(&settings_file(&app)?).runner_auto }))
}

/// Turns starting at sign-in on or off. The app must be unlocked; the window has no autostart permission of its own.
#[tauri::command]
pub(crate) fn autostart_set(app: tauri::AppHandle, lk: tauri::State<'_, LockState>, on: bool) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    unlocked(&lk)?;
    let m = app.autolaunch();
    if on { m.enable() } else { m.disable() }.map_err(|e| format!("cannot change the start setting: {e}"))?;
    health_note(
        &app,
        "start",
        if on {
            "starts at sign-in"
        } else {
            "no longer starts at sign-in"
        },
    );
    Ok(on)
}

/// Waits the given seconds without holding a thread.
pub(crate) async fn tokio_sleep(secs: u64) {
    let _ =
        tauri::async_runtime::spawn_blocking(move || std::thread::sleep(std::time::Duration::from_secs(secs))).await;
}

/// The privacy check without a key, for a start at sign-in while the vault is still shut: GitHub answers an anonymous
/// read of a private repository with 404 (and of a public one with the repository, private false). So 404 is the only
/// answer that lets the runner start; a public repository is refused, and anything else waits for the owner.
pub(crate) async fn runner_not_public(app: &tauri::AppHandle) -> Result<(), String> {
    let (o, r) = runner_repo(app)?;
    let res = updates::client()?
        .get(format!("https://api.github.com/repos/{o}/{r}"))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|e| format!("cannot reach GitHub: {e}"))?;
    match res.status().as_u16() {
        404 => Ok(()),
        200 => Err(format!("{o}/{r} is public now: the runner stays off (a public repository could run strangers' code on this computer)")),
        st => Err(format!("GitHub answered {st}; press Start once you are back")),
    }
}

/// After a start at sign-in: the runner the owner left on starts again, once an anonymous read shows GitHub does not
/// serve the repository publicly and the disk has room. A press of Start later checks again with the owner's key.
pub(crate) async fn autostart_resume(app: tauri::AppHandle) {
    if !place::read(&settings_file(&app).unwrap_or_default()).runner_auto {
        return;
    }
    // Right after sign-in the network may not be up yet: try for about five minutes before giving up.
    let mut r = Err(String::new());
    for _ in 0..10 {
        r = async {
            disk_floor(&app)?;
            runner_not_public(&app).await?;
            runner_keep(&app)
        }
        .await;
        match &r {
            Err(e) if e.starts_with("cannot reach GitHub") => tokio_sleep(30).await,
            _ => break,
        }
    }
    health_note(
        &app,
        "runner",
        &match r {
            Ok(()) => "started again after sign-in".to_string(),
            Err(e) => format!("did not start after sign-in: {e}"),
        },
    );
}

/// Stops the PC runner: the keep-awake child ends and the distro is shut down.
#[tauri::command]
pub(crate) async fn runner_stop(app: tauri::AppHandle) -> Result<(), String> {
    runner_remember(&app, false);
    if let Ok(mut g) = RUNNER_CHILD.lock() {
        if let Some(mut c) = g.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
    if runner::offered() {
        let t = vec!["--terminate".to_string(), runner::DISTRO.to_string()];
        let _ = tauri::async_runtime::spawn_blocking(move || runner::wsl(&t, None)).await;
    }
    Ok(())
}

/// The disk floor: new runs and crew jobs are held while the workspace drive is under 5% free.
pub(crate) fn disk_floor(app: &tauri::AppHandle) -> Result<(), String> {
    let ws = workspace_root(app)?;
    let m = app.state::<MonitorState>().inner().clone();
    let level = with_monitor(m, move |x| x.drive_space(&ws).drive.map(|d| d.level))?;
    cleanup::floor(level.as_deref())
}

/// The newest clean up's report, kept for the Data screen until the app closes.
pub(crate) static LAST_CLEAN: std::sync::Mutex<Option<cleanup::Report>> = std::sync::Mutex::new(None);

/// Tidies the Mission on board and the temp folder now (cleanup.rs), keeps the report and notes it in the log.
pub(crate) fn cleanup_now(app: &tauri::AppHandle) -> Result<cleanup::Report, String> {
    let dir = match workspace::mission() {
        Some(_) => Some(workspace::Workspace::open(&chosen_root(app)?)?.project()?),
        None => None,
    };
    let r = cleanup::run(dir.as_deref(), &std::env::temp_dir());
    let mb = r.bytes_freed / (1024 * 1024);
    if r.temp_removed + r.branches_removed.len() + r.targets_cleared.len() > 0 {
        health_note(
            app,
            "cleanup",
            &format!(
                "{} temp folders, {} merged branches, {} build folders, {mb} MB freed",
                r.temp_removed,
                r.branches_removed.len(),
                r.targets_cleared.len()
            ),
        );
    }
    if let Ok(mut g) = LAST_CLEAN.lock() {
        *g = Some(r.clone());
    }
    Ok(r)
}

/// Clean up now (Data screen). Deletes only what git or Cargo can make again; takes nothing from the page.
#[tauri::command]
pub(crate) async fn cleanup_run(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
) -> Result<cleanup::Report, String> {
    unlocked(&lk)?;
    tauri::async_runtime::spawn_blocking(move || cleanup_now(&app))
        .await
        .map_err(|e| format!("the clean up stopped: {e}"))?
}

/// The newest clean up's report, or none yet this run.
#[tauri::command]
pub(crate) fn cleanup_view() -> Option<cleanup::Report> {
    LAST_CLEAN.lock().ok().and_then(|g| g.clone())
}

/// Whether the user has a VR headset set up (the "vr" optional part). Read fresh from the settings each time.
pub(crate) fn vr_on(app: &tauri::AppHandle) -> bool {
    settings_file(app)
        .map(|f| place::read(&f).optional.iter().any(|o| o == "vr"))
        .unwrap_or(false)
}

/// The first start's question, and the Add VR wizard's last step: VR on or off. Off hides every headset screen and
/// button; the VR parts still ship and update with every release. No argument but the answer.
#[tauri::command]
pub(crate) fn vr_choose(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    on: bool,
) -> Result<Vec<String>, String> {
    unlocked(&lk)?;
    let file = settings_file(&app)?;
    let mut s = place::read(&file);
    s.optional.retain(|o| o != "vr");
    if on {
        s.optional.push("vr".into());
    }
    s.vr_asked = true;
    place::write(&file, &s)?;
    Ok(s.optional)
}

/// The Add VR wizard: puts Dream Street's VR view back into the boarded mission and wires it into check:vr.
#[tauri::command]
pub(crate) async fn mission_vr_add(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
) -> Result<Vec<String>, String> {
    unlocked(&lk)?;
    if !vr_on(&app) {
        return Err("turn VR on first (Add VR)".into());
    }
    let kit = kit_dir(&app)?;
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let ws = workspace::Workspace::open(&root)?;
        let id = workspace::mission().ok_or("board a mission first")?;
        let l = missions::list(&ws, Some(&id))?;
        let card = l
            .missions
            .iter()
            .find(|m| m.card.id == id)
            .map(|m| m.card.clone())
            .ok_or("that mission is not in this workspace")?;
        let dir = missions::dir_of(&ws, &id)?;
        let mut added = initiate::add_vr(&dir, |t| missions::fill_for(t, &card))?;
        if let Ok(w) = engine::wire(&node, &kit, &dir, true) {
            added.extend(
                w["did"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|d| d.as_str().map(str::to_string)),
            );
        }
        Ok(added)
    })
    .await
    .map_err(|e| format!("adding VR stopped: {e}"))?
}

/// One step of Initiate Setup Project's first test run in the boarded mission (commit, install, browser or check).
#[tauri::command]
pub(crate) async fn first_test(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    step: String,
) -> Result<initiate::StepResult, String> {
    unlocked(&lk)?;
    if !initiate::STEPS.contains(&step.as_str()) {
        return Err("that is not a step of the first test".into());
    }
    let root = chosen_root(&app)?;
    let node = engine::node_path()?;
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        use tauri::Emitter;
        let ws = workspace::Workspace::open(&root)?;
        let dir = ws.project()?;
        let Some(mid) = workspace::mission() else {
            return Err("board a mission first".to_string());
        };
        // Before the first test runs its checks: the mission's stack card and allowed list are read again from its
        // files and this app's catalogue, so a mission made by an older build (one whose catalogue lacked a piece, such
        // as Rust for the desktop app) is not failed for it. Only catalogue items the files name go on the card.
        if step == "check" && dir.join(".dreamsuite").join("stack-check.mjs").is_file() {
            let approved = tech::approved_ids(&tech_file(&app)?);
            missions::set_stack(&ws, &mid, "found", &approved)?;
            engine::stack_check_install(&node, &dir, &allowed_tech(&app)?)?;
        }
        // Each printed line goes to the main window as it comes, for the step's live progress.
        let live = |l: &str| {
            let _ = app.emit_to("main", "ds-first-line", l.chars().take(300).collect::<String>());
        };
        initiate::first_test(&node, &dir, &step, &live)
    })
    .await
    .map_err(|e| format!("the first test stopped: {e}"))?
}

/// Records which optional parts the user wants (first run, or later from Optional installs). Only known ids are kept;
/// nothing is installed here: each part installs, behind its own guard, when its phase ships.
#[tauri::command]
pub(crate) fn optional_set(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    ids: Vec<String>,
) -> Result<Vec<String>, String> {
    unlocked(&lk)?;
    let ids = place::clean_optional(&ids)?;
    let file = settings_file(&app)?;
    let mut s = place::read(&file);
    s.optional = ids.clone();
    s.optional_asked = true;
    place::write(&file, &s)?;
    Ok(ids)
}

/// The last update check, so Later and "What's new" act on what the user saw, never on a version the page sends.
pub(crate) type UpdatesState = std::sync::Arc<std::sync::Mutex<Vec<updates::Item>>>;

/// The installed versions of the app, Amazing3D and the rules package, for the update check.
pub(crate) fn installed_versions(
    app: &tauri::AppHandle,
) -> std::collections::BTreeMap<&'static str, Option<updates::Version>> {
    let mut m = std::collections::BTreeMap::new();
    m.insert("app", updates::Version::parse(&app.package_info().version.to_string()));
    let a3d = kit_dir(app)
        .ok()
        .and_then(|k| manifest::read_source(&k).ok())
        .and_then(|s| s.amazing3d)
        .and_then(|p| updates::Version::parse(&p.version));
    m.insert("amazing3d", a3d);
    let rules = content_dir(app)
        .ok()
        .and_then(|d| install::current(&d, "rules"))
        .and_then(|v| updates::Version::parse(&v));
    m.insert("rules", rules);
    m
}

/// Is anything newer? Asks GitHub (fixed public repositories, HTTPS only) for the app, Amazing3D and the rules
/// package. Takes nothing from the page.
#[tauri::command]
pub(crate) async fn updates_check(
    app: tauri::AppHandle,
    last: tauri::State<'_, UpdatesState>,
) -> Result<Vec<updates::Item>, String> {
    let have = installed_versions(&app);
    let deferred = place::read(&settings_file(&app)?).deferred;
    let items = with_tools(updates::check(&have, &deferred).await?).await;
    let mut l = last.lock().map_err(|_| "update state is broken")?;
    *l = updates::merge(&l, items);
    Ok(l.clone())
}

/// Adds the watched technologies (techwatch.rs: bundled Node.js, Rust and Cargo) to the update items, and marks the app
/// update Required when it is how a required fix arrives.
pub(crate) async fn with_tools(mut items: Vec<updates::Item>) -> Vec<updates::Item> {
    let cargo = tauri::async_runtime::spawn_blocking(rustup::cargo_version)
        .await
        .ok()
        .flatten();
    let tools = techwatch::items(cargo).await;
    let need_app: Vec<String> = tools
        .iter()
        .filter(|t| t.required && t.action == "app")
        .filter_map(|t| t.why.clone())
        .collect();
    if let Some(a) = items.iter_mut().find(|i| i.id == "app" && i.newer) {
        if !need_app.is_empty() {
            a.required = true;
            a.deferred = false;
            a.why = Some(need_app.join("; "));
        }
    }
    items.extend(tools);
    items
}

/// The newer version the last update check found for one source, or an error to check first.
pub(crate) fn seen(last: &UpdatesState, id: &str) -> Result<(&'static updates::Source, String), String> {
    let src = updates::source(id).ok_or("not an update source")?;
    let items = last.lock().map_err(|_| "update state is broken")?;
    let latest = items
        .iter()
        .find(|i| i.id == id)
        .and_then(|i| if i.newer { i.latest.clone() } else { None })
        .ok_or("check for updates first")?;
    Ok((src, latest))
}

/// One install at a time.
pub(crate) type InstallBusy = std::sync::Arc<std::sync::Mutex<bool>>;

/// Install now, for Amazing3D or the rules package: downloads the version the user saw from its fixed repository,
/// checks the signature and every file, keeps the copy before it. Progress goes to the window as `update-progress`.
#[tauri::command]
pub(crate) async fn updates_install(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    id: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    install_content(&app, &id).await
}

/// Downloads, checks and installs a signed Amazing3D or rules update the last check found (updates_install, and the
/// self-patching watcher). Nothing is placed unless the signature and every file check out; the copy before is kept.
pub(crate) async fn install_content(app: &tauri::AppHandle, id: &str) -> Result<String, String> {
    use tauri::Emitter;
    let id = id.to_string();
    if id == "app" {
        return Err("The app updates itself through its own signed updater.".into());
    }
    let last = app.state::<UpdatesState>();
    let busy = app.state::<InstallBusy>();
    // A check that ran in the background since the card was drawn (self-patching, the update before setup) may have
    // replaced what this card saw. Check again here instead of asking the user to, and say plainly when nothing newer
    // is left to install.
    let (src, version) = match seen(last.inner(), &id) {
        Ok(found) => found,
        Err(_) => {
            let have = installed_versions(app);
            let deferred = settings_file(app).map(|f| place::read(&f).deferred).unwrap_or_default();
            let items = with_tools(updates::check(&have, &deferred).await?).await;
            let now = match last.lock() {
                Ok(mut l) => {
                    *l = updates::merge(&l, items);
                    l.iter().find(|i| i.id == id).cloned()
                }
                Err(_) => None,
            };
            match seen(last.inner(), &id) {
                Ok(found) => found,
                // Nothing newer: it was installed meanwhile (the self-patch or the update before setup). Not a failure.
                Err(_) => {
                    return match now {
                        Some(i) if i.error.is_some() && i.latest.is_none() => Err(format!(
                            "Could not check for updates: {}. Try again in a few minutes.",
                            i.error.unwrap_or_default()
                        )),
                        // The card shows it as installed: its version, then "Update complete".
                        Some(i) => Ok(i.installed.unwrap_or_else(|| "(newest)".into())),
                        None => Err("Could not check for updates. Try again in a few minutes.".into()),
                    };
                }
            }
        }
    };
    if updates::UPDATE_PUBKEY.is_empty() {
        return Err("Updates install only when signed, and the signing key is not set up yet.".into());
    }
    {
        let mut b = busy.lock().map_err(|_| "install state is broken")?;
        if *b {
            return Err("Another install is running.".into());
        }
        *b = true;
    }
    let say = |step: &str, pct: Option<u8>, done: bool, error: Option<String>| {
        let _ = app.emit(
            "update-progress",
            install::Progress {
                id: id.clone(),
                step: step.into(),
                pct,
                done,
                error,
            },
        );
    };
    let result = async {
        let client = install::client()?;
        let (sums_url, sig_url, arc_url) = install::urls(src, &version);
        say("Downloading the signed file list", None, false, None);
        let sums = install::download(&client, &sums_url, install::MAX_LIST, |_| {}).await?;
        let sig = install::download(&client, &sig_url, 64 << 10, |_| {}).await?;
        let sig = String::from_utf8(sig).map_err(|_| "the signature is not text")?;
        say("Downloading", Some(0), false, None);
        let archive = install::download(&client, &arc_url, install::MAX_ARCHIVE, |p| {
            say("Downloading", p, false, None)
        })
        .await?;
        let store = content_dir(app)?;
        let (app2, id2, v2) = (app.clone(), id.clone(), version.clone());
        tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            let mut step = |s: &str| {
                let _ = app2.emit(
                    "update-progress",
                    install::Progress {
                        id: id2.clone(),
                        step: s.into(),
                        pct: None,
                        done: false,
                        error: None,
                    },
                );
            };
            let placed = install::place(
                &store,
                &id2,
                &v2,
                &sums,
                &sig,
                &archive,
                updates::UPDATE_PUBKEY,
                &mut step,
            )?;
            if id2 == "amazing3d" {
                step("Building the kit with the new Amazing3D");
                let sums_dir = store.join("amazing3d").join(format!("{v2}.sums"));
                install::build_live(&bundled_kit(&app2)?, &placed, &sums_dir, &live_dir(&app2)?, &v2)?;
                step("Checking the kit");
                install::check_live(&bundled_kit(&app2)?, &live_dir(&app2)?, updates::UPDATE_PUBKEY)?;
                if let Ok(mut c) = LIVE_KIT.lock() {
                    *c = None;
                }
            }
            Ok(())
        })
        .await
        .map_err(|e| format!("the install stopped: {e}"))??;
        Ok::<(), String>(())
    }
    .await;
    if let Ok(mut b) = busy.lock() {
        *b = false;
    }
    match result {
        Ok(()) => {
            say("Installed", Some(100), true, None);
            Ok(version)
        }
        Err(e) => {
            say("Not installed", None, true, Some(e.clone()));
            Err(e)
        }
    }
}

#[derive(Serialize)]
pub(crate) struct InstalledCopy {
    id: String,
    name: String,
    current: Option<String>,
    previous: Option<String>,
}

/// The installed Amazing3D and rules package copies: the one in use and the one kept for roll back. No argument.
#[tauri::command]
pub(crate) fn updates_installed(app: tauri::AppHandle) -> Result<Vec<InstalledCopy>, String> {
    let store = content_dir(&app)?;
    Ok(["amazing3d", "rules"]
        .iter()
        .filter_map(|id| updates::source(id))
        .map(|src| InstalledCopy {
            id: src.id.into(),
            name: src.name.into(),
            current: install::current(&store, src.id),
            previous: install::previous(&store, src.id),
        })
        .collect())
}

/// ROLL BACK: puts the kept copy of Amazing3D or the rules package back in use, after checking its signature and
/// every file again; Amazing3D's live kit is rebuilt from it (or the bundled kit is used when it is as new). The
/// version rolled back from is remembered as put off, so self-patching does not put it straight back; a newer
/// release still comes. `id` is "amazing3d" or "rules".
#[tauri::command]
pub(crate) async fn updates_roll_back(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    busy: tauri::State<'_, InstallBusy>,
    id: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    if id != "amazing3d" && id != "rules" {
        return Err("not something that can be rolled back".into());
    }
    if updates::UPDATE_PUBKEY.is_empty() {
        return Err("the signing key is not set up".into());
    }
    {
        let mut b = busy.lock().map_err(|_| "install state is broken")?;
        if *b {
            return Err("An install is running; try again when it is done.".into());
        }
        *b = true;
    }
    let app2 = app.clone();
    let id2 = id.clone();
    let res = tauri::async_runtime::spawn_blocking(move || -> Result<(String, String), String> {
        let store = content_dir(&app2)?;
        let (from, to) = install::roll_back(&store, &id2, updates::UPDATE_PUBKEY)?;
        if id2 == "amazing3d" {
            let placed = store.join("amazing3d").join(&to);
            let sums_dir = store.join("amazing3d").join(format!("{to}.sums"));
            install::build_live(&bundled_kit(&app2)?, &placed, &sums_dir, &live_dir(&app2)?, &to)?;
            if let Ok(mut c) = LIVE_KIT.lock() {
                *c = None;
            }
        }
        let file = settings_file(&app2)?;
        let mut s = place::read(&file);
        s.deferred.insert(id2.clone(), from.clone());
        place::write(&file, &s)?;
        Ok((from, to))
    })
    .await
    .map_err(|e| format!("the roll back stopped: {e}"));
    if let Ok(mut b) = busy.lock() {
        *b = false;
    }
    let (from, to) = res??;
    health_note(&app, "updates", &format!("rolled {id} back from {from} to {to}"));
    Ok(to)
}

/// Later: remembers the version the user put off; the banner asks again only when a newer one is out.
#[tauri::command]
pub(crate) fn updates_later(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    last: tauri::State<'_, UpdatesState>,
    id: String,
) -> Result<(), String> {
    unlocked(&lk)?;
    let (src, latest) = seen(last.inner(), &id)?;
    let file = settings_file(&app)?;
    let mut s = place::read(&file);
    s.deferred.insert(src.id.to_string(), latest);
    place::write(&file, &s)
}

/// What's new: opens the version's page on GitHub in the browser. The address is built from the fixed repository.
#[tauri::command]
pub(crate) fn updates_open(
    app: tauri::AppHandle,
    last: tauri::State<'_, UpdatesState>,
    id: String,
) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let (src, latest) = seen(last.inner(), &id)?;
    let url = updates::page(src, &latest).ok_or("no page for that version")?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

/// Opens the Shadows of the Corn website, a fixed address built in.
#[tauri::command]
pub(crate) fn open_game(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(GAME_URL, None::<&str>)
        .map_err(|e| format!("could not open the browser: {e}"))
}

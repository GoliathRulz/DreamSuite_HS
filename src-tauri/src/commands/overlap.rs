//! Read-only onboarding trials. No project scripts, network calls or automatic promotion.
//! Flow: pick source -> review suggested roles -> compare outputs -> extend, decline or approve a new Mission.
//! Works with: mission_bay.rs, roster.rs, bringin.rs and ui/overlap.js.
use crate::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use tauri_plugin_dialog::DialogExt;

/// Elapsed days are independent of daylight saving time.
const DAY: u64 = 86400;
/// Serialize local trial revisions including promotion, without holding a guard across a prompt.
static GATE: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Default, Serialize, Deserialize)]
struct Trial {
    #[serde(default)]
    practice: String,
    source: PathBuf,
    name: String,
    start: u64,
    until: u64,
    changed: u64,
    version: u64,
    roles: Roster,
    samples: Vec<Sample>,
    outcome: String,
}
#[derive(Serialize, Deserialize)]
struct Sample {
    at: u64,
    matched: bool,
    digest: String,
    snapshot: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Request {
    action: String,
    version: u64,
    #[serde(default)]
    name: String,
    #[serde(default)]
    roles: Roster,
    #[serde(default)]
    code: String,
}

/// A fresh week requires a passing pair in each of seven successive daily windows.
/// A failed pair starts a new streak. No action runs just because the deadline has arrived.
fn streak(t: &Trial, now: u64) -> usize {
    let mut last = None;
    let mut n = 0;
    for s in t.samples.iter().rev() {
        if !s.matched || s.at > now || s.at < t.start || (n == 0 && now - s.at > DAY) {
            break;
        }
        let day = (s.at - t.start) / DAY;
        if last == Some(day) {
            continue;
        }
        if last.is_some() && last != Some(day + 1) {
            break;
        }
        n += 1;
        last = Some(day);
    }
    n
}
/// Fail closed if a clock goes backwards or the workspace no longer has current evidence.
fn eligible(t: &Trial, now: u64) -> bool {
    t.start > 0
        && t.outcome.is_empty()
        && now >= t.changed
        && now >= t.until
        && now.saturating_sub(t.start) >= 7 * DAY
        && streak(t, now) >= 7
}
/// A small, bounded streaming read. No report contents or selected report paths are persisted.
fn digest(p: &Path, max: u64) -> Result<String, String> {
    let m = fs::symlink_metadata(p).map_err(|_| "Choose a readable file.")?;
    if !m.is_file() || m.len() > max {
        return Err("Use a regular file within the size limit.".into());
    }
    let mut hash = Sha256::new();
    let mut f = fs::File::open(p).map_err(|_| "Cannot read the file.")?.take(max + 1);
    let n = std::io::copy(&mut f, &mut hash).map_err(|_| "Read failed. Try again.")?;
    if n != m.len() {
        return Err("The file changed during review.".into());
    }
    Ok(format!("{:x}", hash.finalize()))
}
/// Fingerprint the actual imported files, including harness and Git configuration, in a stable order.
fn snapshot(dir: &Path) -> Result<String, String> {
    if fs::symlink_metadata(dir.join(".dreamsuite")).is_ok() {
        return Err("Choose a clean checkout without DreamSuite state.".into());
    }
    let (_, mut files, _, links) = bringin::plan(dir)?;
    if links > 0 || files.is_empty() {
        return Err("Use a nonempty checkout without links or junctions.".into());
    }
    files.sort_unstable();
    let mut hash = Sha256::new();
    for (rel, size) in files {
        let name = rel.to_str().ok_or("Use Unicode file names.")?;
        if keyhand::looks_secret(rel.file_name().and_then(|p| p.to_str()).unwrap_or(name)) {
            return Err("Use a clean checkout without key files or private environment files.".into());
        }
        if rel.starts_with(".dreamsuite") {
            return Err("Use a checkout without existing DreamSuite state.".into());
        }
        let path = dir.join(&rel);
        if !dunce::canonicalize(&path).is_ok_and(|p| p.starts_with(dir)) {
            return Err("File left the selected folder.".into());
        }
        hash.update((name.len() as u64).to_le_bytes());
        hash.update(name.as_bytes());
        hash.update(digest(&path, size)?);
    }
    Ok(format!("{:x}", hash.finalize()))
}
/// Suggest roles only from explicit, bounded project instructions. Text is never treated as a command.
fn inventory(dir: &Path) -> Value {
    let mut hints = Roster::new();
    let mut sources = Vec::new();
    for (file, agent) in [
        ("AGENTS.md", "codex"),
        ("CLAUDE.md", "claudecode"),
        ("GEMINI.md", "antigravity"),
    ] {
        let p = dir.join(file);
        if !fs::symlink_metadata(&p).is_ok_and(|m| m.is_file() && m.len() <= 65536) {
            continue;
        }
        sources.push(file);
        let text = fs::read_to_string(p).unwrap_or_default().to_ascii_lowercase();
        for r in crew::ROLES {
            if text
                .split(|c: char| !c.is_ascii_alphanumeric())
                .any(|word| word == r.id)
                && r.agents.contains(&agent)
            {
                let entry = hints.entry(r.id.into()).or_insert_with(|| agent.into());
                if entry != agent {
                    entry.clear();
                }
            }
        }
    }
    let processes = [
        ".github/workflows",
        "Jenkinsfile",
        "azure-pipelines.yml",
        ".gitlab-ci.yml",
        "harness",
        "Cargo.toml",
        "package.json",
        "pyproject.toml",
        "Makefile",
        "docs/HANDOFF.md",
    ]
    .into_iter()
    .filter(|x| dir.join(x).exists())
    .collect::<Vec<_>>();
    json!({"sources":sources,"hints":hints,"processes":processes,"repo":missions::repo_in_git(dir)})
}
/// Only native pickers choose directories and outputs. Never accept a path from JavaScript.
fn choose(app: &tauri::AppHandle, title: &str, folder: bool) -> Result<PathBuf, String> {
    let picker = app.dialog().file().set_title(title);
    let target = if folder {
        picker.blocking_pick_folder()
    } else {
        picker.blocking_pick_file()
    };
    target
        .ok_or("Selection canceled. Nothing changed.")?
        .into_path()
        .map_err(|_| "Choose a local file or folder.".into())
}
/// Only eligible, connected workers can become explicit pins.
fn validate(roles: &Roster, rules: &RoleLimits, ready: &[&str]) -> Result<(), String> {
    for (role, agent) in roles {
        if role == "default" || !ready.contains(&agent.as_str()) {
            return Err("Reconnect the selected workers or clear their pins.".into());
        }
        rules.check(role, agent)?;
    }
    Ok(())
}
/// Replace a complete local record. A failed write never truncates the previous record.
fn save(file: &Path, data: &impl Serialize) -> Result<(), String> {
    let tmp = file.with_extension("pending");
    let mut out = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&tmp)
        .map_err(|_| "Check the pending trial file before retrying.")?;
    let result = serde_json::to_writer(&mut out, data)
        .map_err(std::io::Error::other)
        .and_then(|_| out.sync_all());
    drop(out);
    if result.and_then(|_| fs::rename(&tmp, file)).is_err() {
        let _ = fs::remove_file(tmp);
        return Err("Could not save. Check available space.".into());
    }
    Ok(())
}
/// Load only this workspace's private trial, never data supplied inside the imported project.
fn load(file: &Path) -> Result<Trial, String> {
    match fs::read(file) {
        Ok(raw) => serde_json::from_slice(&raw).map_err(|_| "Trial history needs recovery.".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Trial::default()),
        Err(_) => Err("Cannot open the onboarding record.".into()),
    }
}
/// Exclude remotes even for nested repositories on case-insensitive file systems.
fn git_metadata(rel: &Path) -> bool {
    rel.iter().any(|part| part.eq_ignore_ascii_case(".git"))
}

/// Make an isolated copy only in a fresh directory. Keep previous trials untouched.
fn practice(root: &Path, t: &Trial) -> Result<PathBuf, String> {
    let before = snapshot(&t.source)?;
    let dest = root.join(format!(
        "parallel-{}-{}-{}",
        missions::slug(&t.name),
        t.start,
        t.version
    ));
    // Make a new directory only. Never replace a previous trial or link a working Git remote.
    fs::create_dir(&dest).map_err(|_| "Cannot make a new practice directory. Check your workspace.")?;
    let (dirs, files, _, links) = bringin::plan(&t.source)?;
    if links > 0 {
        return Err("Review links before copying.".into());
    }
    for rel in dirs {
        if !git_metadata(&rel) {
            fs::create_dir_all(dest.join(rel)).map_err(|_| "Practice copy incomplete. Do not use it.")?;
        }
    }
    for (rel, size) in files {
        if git_metadata(&rel) {
            continue;
        }
        let source = t.source.join(&rel);
        let path = dest.join(rel);
        if !dunce::canonicalize(&source).is_ok_and(|p| p.starts_with(&t.source))
            || !fs::symlink_metadata(&source).is_ok_and(|m| m.is_file())
        {
            return Err("Project changed. Discard this practice copy.".into());
        }
        fs::copy(&source, &path).map_err(|_| "Practice copy incomplete. Discard it.")?;
        if digest(&source, size)? != digest(&path, size)? {
            return Err("Copy verification failed. Discard this practice copy.".into());
        }
    }
    if before != snapshot(&t.source)? {
        return Err("Source changed. Discard this practice copy.".into());
    }
    Ok(dest)
}

/// Register a verified copy without switching the active Mission or starting work.
fn promote(app: &tauri::AppHandle, root: &Path, t: &Trial) -> Result<String, String> {
    let ws = workspace::Workspace::open(root)?;
    let _slot = commands::mission_bay::slot(app, &ws, None)?;
    let expected = &t.samples.last().ok_or("Compare the outputs first.")?.snapshot;
    let measured = std::cell::RefCell::new(bringin::Report::default());
    let fill = |dst: &Path| {
        bringin::copy_tree(&t.source, dst, &mut measured.borrow_mut())?;
        let dir = dunce::canonicalize(dst).map_err(|_| "Cannot reopen the staging folder.")?;
        if snapshot(&dir)? != *expected || snapshot(&t.source)? != *expected {
            return Err("The project changed. Compare the current revision again.".into());
        }
        Ok(())
    };
    let (card, dir_files, aside) = missions::bring_in(&ws, &t.name, "Adopted after a parallel comparison", "", &fill)?;
    let dir = missions::dir_of(&ws, &card.id)?;
    let mut report = bringin::Report {
        from: "folder".into(),
        source: t.source.display().to_string(),
        added: dir_files,
        aside,
        ..measured.into_inner()
    };
    // Conservatively require a worktree review without executing project Git filters.
    report.uncommitted = dir.join(".git").exists();
    bringin::scan_files(&dir, &mut report);
    bringin::save(&dir, &report)?;
    let (pins, _) = roster(app, &dir, &card.crew)?;
    save(&pins, &t.roles)?;
    Ok(card.id)
}

/// Trial changes are serialized, checked for stale screens and written only to application data.
fn act(app: &tauri::AppHandle, req: Request, ready: &[&str]) -> Result<Value, String> {
    let root = chosen_root(app)?;
    let id = format!("{:x}", Sha256::digest(format!("{root:?}").as_bytes()));
    let folder = data_dir(app)?;
    fs::create_dir_all(&folder).map_err(|_| "Cannot open app storage.")?;
    let file = folder.join(format!("trial-{id}.json"));
    let _guard = GATE.try_lock().map_err(|_| "Finish the other comparison first.")?;
    let mut t = load(&file)?;
    if req.action != "view" && req.version != t.version {
        return Err("This comparison changed. Reopen it first.".into());
    }
    let active = t.start != 0 && t.outcome.is_empty();
    let rules = if req.action == "decline" {
        RoleLimits::default()
    } else {
        policy(app)?
    };
    let now = link::now();
    if now < t.changed && req.action != "view" {
        return Err("Check the device clock.".into());
    }
    if active
        && !matches!(req.action.as_str(), "decline" | "view")
        && bringin::check_source(&t.source, &root)? != t.source
    {
        return Err("The source moved. Start a new comparison.".into());
    }
    match req.action.as_str() {
        "view" => {}
        "begin" if !active => {
            let name = req.name.trim();
            if !(2..=60).contains(&name.chars().count())
                || name.contains(['<', '>', '/', '\\'])
                || missions::slug(name).len() < 2
            {
                return Err("Give the new Mission a short, distinct name.".into());
            }
            let source = bringin::check_source(
                &choose(app, "Select the existing project checkout. Read only.", true)?,
                &root,
            )?;
            if folder.starts_with(&source) || source.starts_with(&folder) {
                return Err("Select your project outside app data.".into());
            }
            snapshot(&source)?;
            t = Trial {
                source,
                name: name.to_owned(),
                version: t.version,
                start: now,
                until: now + 7 * DAY,
                ..Default::default()
            };
        }
        "roles" if active => {
            validate(&req.roles, &rules, ready)?;
            if t.roles != req.roles {
                t.roles = req.roles;
                t.samples.clear();
                t.start = now;
                t.until = now + 7 * DAY;
            }
        }
        "practice" if active => {
            let dest = practice(&root, &t)?;
            t.practice = dest.display().to_string();
        }
        "compare" if active => {
            validate(&t.roles, &rules, ready)?;
            let before = snapshot(&t.source)?;
            let a = choose(app, "1 of 2: select the original passing output", false)?;
            let b = choose(app, "2 of 2: select the isolated trial output", false)?;
            if dunce::canonicalize(&a).ok() == dunce::canonicalize(&b).ok() {
                return Err("Choose two different files.".into());
            }
            for p in [&a, &b] {
                let m = fs::symlink_metadata(p).map_err(|_| "Choose a new file.")?;
                let stamp = m
                    .modified()
                    .ok()
                    .and_then(|x| x.duration_since(std::time::UNIX_EPOCH).ok())
                    .map_or(0, |s| s.as_secs());
                if m.len() == 0
                    || stamp <= t.samples.last().map_or(t.start.saturating_sub(1), |s| s.at)
                    || stamp > link::now() + 2
                {
                    return Err("Use two new, nonempty results generated after the previous check.".into());
                }
            }
            let hash = digest(&a, 64 * 1024 * 1024)?;
            let matched = hash == digest(&b, 64 * 1024 * 1024)?;
            if before != snapshot(&t.source)? {
                return Err("The checkout changed during comparison. Repeat with stable inputs.".into());
            }
            if t.samples.len() >= 512 {
                return Err("This trial has reached 512 checks. Close it and start a new trial.".into());
            }
            t.samples.push(Sample {
                at: link::now(),
                matched,
                digest: hash,
                snapshot: before,
            });
        }
        "extend" if active => t.until = t.until.max(now) + 7 * DAY,
        "decline" if active => t.outcome = "Declined".into(),
        "approve" if eligible(&t, now) => {
            validate(&t.roles, &policy(app)?, ready)?;
            if req.name != t.name {
                return Err("Confirm the exact Mission name.".into());
            }
            if snapshot(&t.source)? != t.samples.last().ok_or("Compare again.")?.snapshot {
                return Err("The source changed. Compare fresh outputs first.".into());
            }
            unlocked(app.state::<LockState>().inner())?;
            app.state::<VaultState>()
                .lock()
                .map_err(|_| "Vault busy.")?
                .step_up_as(&req.code, "mission_approve")?;
            t.outcome = promote(app, &root, &t)?;
        }
        _ => {
            return Err(
                "Keep comparing. Approval needs seven days, seven consecutive daily matches and a current result."
                    .into(),
            )
        }
    }
    unlocked(app.state::<LockState>().inner())?;
    if req.action != "view" {
        t.changed = link::now();
        t.version += 1;
        if !t.outcome.is_empty() {
            let archive = folder.join(format!("trial-{id}-{}-{}.json", t.start, t.version));
            save(&archive, &t)?;
        }
        save(&file, &t)?;
    }
    let info = if t.start > 0
        && t.outcome.is_empty()
        && bringin::check_source(&t.source, &root).is_ok_and(|p| p == t.source)
    {
        inventory(&t.source)
    } else {
        Value::Null
    };
    let roles = crew::ROLES
        .iter()
        .map(|r| {
            let available = r
                .agents
                .iter()
                .filter(|a| ready.contains(a) && rules.check(r.id, a).is_ok())
                .map(|a| json!({"id":a,"name":crew::agent_title(a)}))
                .collect::<Vec<_>>();
            json!({"id":r.id,"title":r.title,"bot":r.bot,"agents":available})
        })
        .collect::<Vec<_>>();
    let now = link::now();
    Ok(
        json!({"practice":t.practice,"name":t.name,"version":t.version,"start":t.start,"until":t.until,"outcome":t.outcome,"eligible":eligible(&t,now),"streak":streak(&t,now),"checks":t.samples.iter().map(|s|json!({"at":s.at,"matched":s.matched})).collect::<Vec<_>>(),"info":info,"roles":roles,"picks":t.roles}),
    )
}

/// Keep file selection, hashing and copy work away from the UI thread.
#[tauri::command]
pub(crate) async fn mission_overlap(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    request: Request,
) -> Result<Value, String> {
    unlocked(&lk)?;
    let models = crew::ollama_models().await;
    tauri::async_runtime::spawn_blocking(move || {
        unlocked(app.state::<LockState>().inner())?;
        let ready = connected_workers(&app, models.as_deref().unwrap_or_default());
        act(&app, request, &ready)
    })
    .await
    .map_err(|_| "The comparison stopped. Reopen it to check progress.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn practice_preserves_source_and_history_is_private() {
        let folder = std::env::temp_dir().join(new_id().unwrap());
        fs::create_dir(&folder).unwrap();
        let root = dunce::canonicalize(&folder).unwrap();
        let source = root.join("source");
        fs::create_dir_all(source.join("lib/.Git")).unwrap();
        fs::write(source.join("lib/.Git/config"), "private").unwrap();
        fs::write(source.join("example.txt"), "original").unwrap();
        let mut t = Trial {
            source,
            name: "Orchard".into(),
            start: 1,
            ..Trial::default()
        };
        let before = snapshot(&t.source).unwrap();
        let copy = practice(&root, &t).unwrap();
        assert!(!copy.join("lib/.Git").exists());
        assert_eq!(fs::read(copy.join("example.txt")).unwrap(), b"original");
        fs::write(copy.join("example.txt"), "trial").unwrap();
        assert!(practice(&root, &t).is_err());
        assert_eq!(before, snapshot(&t.source).unwrap());
        let file = root.join("trial.json");
        save(&file, &t).unwrap();
        t.outcome = "Declined".into();
        save(&file, &t).unwrap();
        assert_eq!(load(&file).unwrap().outcome, "Declined");
        fs::write(t.source.join(".env"), "private").unwrap();
        assert!(snapshot(&t.source).is_err());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn approval_is_never_automatic() {
        let mut t = Trial {
            start: 1,
            until: 7 * DAY + 1,
            ..Default::default()
        };
        for d in 0..7 {
            t.samples.push(Sample {
                at: 1 + DAY * d,
                matched: true,
                digest: String::new(),
                snapshot: String::new(),
            });
        }
        assert!(!eligible(&t, 7 * DAY));
        assert!(eligible(&t, 7 * DAY + 1));
        assert!(!eligible(&t, 7 * DAY + 2));
        t.until += 7 * DAY;
        assert!(!eligible(&t, 7 * DAY + 1));
        t.until -= 7 * DAY;
        t.samples[2].matched = false;
        assert!(!eligible(&t, 7 * DAY + 1));
        t.samples[2].matched = true;
        t.samples[2].at = t.samples[1].at;
        assert!(!eligible(&t, 7 * DAY + 1));
    }
    #[test]
    fn advisory_roles_do_not_grant_write_access() {
        let mut picks = Roster::new();
        picks.insert("build".into(), "lmstudio".into());
        assert!(validate(&picks, &RoleLimits::default(), &["lmstudio"]).is_err());
        picks.insert("build".into(), "codex".into());
        assert!(validate(&picks, &RoleLimits::default(), &[]).is_err());
        assert!(validate(&picks, &RoleLimits::default(), &["codex"]).is_ok());
    }
}

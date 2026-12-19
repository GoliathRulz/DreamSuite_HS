//! Missions: many projects under one workspace. A mission is a folder `projects/<id>/` that holds
//! `.dreamsuite/mission.json` (its card) and a readable `MISSION.md`. Before missions, the whole `projects` folder was
//! one project: `adopt` moves that project into its first mission, and only when the owner presses the button. Ids are
//! names, never paths: lower case letters, digits and dashes.
//! Flow: the Missions screen calls a command in lib.rs, which calls list, create, adopt, set_repo, add_starter,
//! set_purpose or approve here; each reads or writes only inside `projects/<id>` and returns the fresh list for the
//! screen.
//! Works with: lib.rs (the mission_* commands), workspace.rs (the chosen mission), starters_gen.rs and
//! src-tauri/starter/ (the start-up pack), ui/missions.js (the hangar).

use crate::workspace::Workspace;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// The folder and file in each Mission that hold its card.
pub const CARD_DIR: &str = ".dreamsuite";
pub const CARD: &str = "mission.json";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Card {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub purpose: String,
    /// active, paused or archived.
    #[serde(default = "active")]
    pub status: String,
    /// Seconds since 1970 (UTC) when the mission was made.
    #[serde(default)]
    pub created: u64,
    /// Its GitHub repository as "owner/name". Only github.com.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo: Option<String>,
    /// The owner approved the start-up (docs/STARTUP.md step 7), and when (seconds since 1970).
    #[serde(default)]
    pub approved: bool,
    #[serde(default)]
    pub approved_at: u64,
    /// The starting shape the owner picked (web-game, web-app, api, static-site, desktop-app), when the stack came from
    /// one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shape: Option<String>,
    /// What it is built with: catalogue items only, each saying where it came from (stack.rs).
    #[serde(default)]
    pub stack: Vec<crate::stack::Item>,
    /// When the stack was last saved (seconds since 1970).
    #[serde(default)]
    pub stack_at: u64,
    /// The first of the mission's own ten local ports (Missions doc "Ports"; 0 until one is given): each mission
    /// reserves a block of ten in the dynamic range 49152 to 65535 (RFC 6335), so no two missions clash.
    #[serde(default)]
    pub ports: u16,
    /// The crew: which AI agent does each role (crew.rs ROLES to an agent id), set on the Missions screen's Crew tab.
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub crew: std::collections::BTreeMap<String, String>,
    /// The live site's address (https only, watch.rs url_ok), checked after each deploy by the post-deploy watch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub live_url: Option<String>,
}

/// The first block starts here (a round number inside the dynamic range, RFC 6335 section 6).
pub const PORT_FIRST: u16 = 49160;
/// Ports per mission.
pub const PORT_BLOCK: u16 = 10;
/// The last block that still ends at or below 65535.
const PORT_LAST_START: u16 = 65520;

/// The lowest block start that no other mission's card holds.
fn free_block(taken: &[u16]) -> Result<u16, String> {
    let mut p = PORT_FIRST;
    while p <= PORT_LAST_START {
        if !taken.contains(&p) {
            return Ok(p);
        }
        p += PORT_BLOCK;
    }
    Err("every port block from 49160 to 65529 is taken by a mission".into())
}

/// True when `start` is a block this app would give: in range and on a block boundary.
fn block_ok(start: u16) -> bool {
    (PORT_FIRST..=PORT_LAST_START).contains(&start) && (start - PORT_FIRST).is_multiple_of(PORT_BLOCK)
}

/// The mission's port block as (first, last), giving it one when it has none, or a new one when its card's block is
/// not a valid block or clashes with a mission made earlier (a copied card, say). The card is saved when it changes.
pub fn ports_for(ws: &Workspace, id: &str) -> Result<(u16, u16), String> {
    let all = cards(ws)?;
    let mut c = all
        .iter()
        .find(|c| c.id == id)
        .cloned()
        .ok_or("no mission by that id")?;
    let clash = all
        .iter()
        .any(|o| o.id != c.id && o.ports == c.ports && (o.created, &o.id) < (c.created, &c.id));
    if !block_ok(c.ports) || clash {
        let taken: Vec<u16> = all.iter().filter(|o| o.id != c.id).map(|o| o.ports).collect();
        c.ports = free_block(&taken)?;
        write_card(&dir_of(ws, id)?, &c)?;
    }
    Ok((c.ports, c.ports + PORT_BLOCK - 1))
}

/// True when `port` lies in the block (first, last).
pub fn in_block(port: u16, block: (u16, u16)) -> bool {
    port >= block.0 && port <= block.1
}

/// One step of a mission's start-up checklist (the starter pack's docs/STARTUP.md), as the bay shows it.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Step {
    pub id: &'static str,
    pub title: &'static str,
    pub done: bool,
    /// What is still missing, in plain words; empty when done.
    pub why: String,
}

/// The starter pack every new mission is launched with: the AI's rules, the start-up checklist, the documents it must
/// fill in and the security basics. Path in the mission, then the template.
const STARTER: [(&str, &str); 13] = [
    ("AGENTS.md", include_str!("../starter/AGENTS.md")),
    ("CLAUDE.md", include_str!("../starter/CLAUDE.md")),
    ("README.md", include_str!("../starter/README.md")),
    ("SECURITY.md", include_str!("../starter/SECURITY.md")),
    ("GLOSSARY.md", include_str!("../starter/GLOSSARY.md")),
    (".gitignore", include_str!("../starter/gitignore.txt")),
    (".gitattributes", include_str!("../starter/gitattributes.txt")),
    ("docs/STARTUP.md", include_str!("../starter/docs/STARTUP.md")),
    ("docs/ARCHITECTURE.md", include_str!("../starter/docs/ARCHITECTURE.md")),
    ("docs/CI-CD.md", include_str!("../starter/docs/CI-CD.md")),
    ("docs/THREAT-MODEL.md", include_str!("../starter/docs/THREAT-MODEL.md")),
    (
        "docs/CODE-STANDARD.md",
        include_str!("../starter/docs/CODE-STANDARD.md"),
    ),
    (
        "docs/briefings/README.md",
        include_str!("../starter/docs/briefings/README.md"),
    ),
];

/// The documents the AI must fill in during start-up: none may keep a `<!-- FILL` marker.
const FILLED: [&str; 5] = [
    "README.md",
    "docs/ARCHITECTURE.md",
    "docs/CI-CD.md",
    "docs/THREAT-MODEL.md",
    "SECURITY.md",
];

/// The same filling for a starter file written later (the Add VR wizard).
pub fn fill_for(t: &str, c: &Card) -> String {
    fill(t, c)
}

/// Fills a template's {{NAME}}, {{ID}}, {{PURPOSE}} and {{REPO_URL}} from the card.
fn fill(t: &str, c: &Card) -> String {
    let purpose = if c.purpose.is_empty() {
        "<!-- FILL: what this project is for, in a sentence or two. -->".to_string()
    } else {
        c.purpose.clone()
    };
    let repo = c
        .repo
        .as_deref()
        .and_then(repo_url)
        .unwrap_or_else(|| "not linked yet (link it on the mission's bay in DreamSuite)".into());
    t.replace("{{NAME}}", &c.name)
        .replace("{{ID}}", &c.id)
        .replace("{{PURPOSE}}", &purpose)
        .replace("{{REPO_URL}}", &repo)
}

/// Writes every starter file the mission does not have yet and returns their paths. An existing file is never
/// changed, so an adopted project keeps its own AGENTS.md, README and the rest.
fn write_starter(dir: &Path, c: &Card) -> Result<Vec<String>, String> {
    let mut added = Vec::new();
    for (rel, t) in STARTER {
        if fs::symlink_metadata(dir.join(rel)).is_ok() {
            continue;
        }
        crate::write_no_link(dir, rel, fill(t, c).as_bytes())?;
        added.push(rel.to_string());
    }
    Ok(added)
}

/// Reads a small text file inside the mission, or None when it is missing, a link or too big.
fn small_text(f: &Path) -> Option<String> {
    let m = fs::symlink_metadata(f).ok()?;
    if !m.file_type().is_file() || m.len() > 512 * 1024 {
        return None;
    }
    fs::read_to_string(f).ok()
}

/// The start-up checklist for one mission, from what is really in its folder (docs/STARTUP.md, steps 1 to 7).
pub fn startup(dir: &Path, c: &Card) -> Vec<Step> {
    let has = |rel: &str| small_text(&dir.join(rel)).is_some();
    let missing = |list: &[&str]| {
        list.iter()
            .filter(|r| !has(r))
            .map(|r| r.to_string())
            .collect::<Vec<_>>()
    };
    let unfilled: Vec<String> = FILLED
        .iter()
        .filter(|r| {
            small_text(&dir.join(r))
                .map(|t| t.contains("<!-- FILL"))
                .unwrap_or(true)
        })
        .map(|r| r.to_string())
        .collect();
    let arch_parts = small_text(&dir.join("docs/ARCHITECTURE.md"))
        .map(|t| !t.contains("<!-- FILL: each part"))
        .unwrap_or(false);
    let repo = c.repo.clone().or_else(|| repo_in_git(dir));
    let git = fs::symlink_metadata(dir.join(".git"))
        .map(|m| m.is_dir())
        .unwrap_or(false);
    let rules = missing(&["AGENTS.md", "docs/STARTUP.md", "docs/CODE-STANDARD.md"]);
    let ignore = small_text(&dir.join(".gitignore"))
        .map(|t| t.lines().any(|l| l.trim() == ".env"))
        .unwrap_or(false);
    let harness = fs::symlink_metadata(dir.join("harness"))
        .map(|m| m.is_dir())
        .unwrap_or(false);
    let briefing = fs::read_dir(dir.join("docs/briefings"))
        .map(|r| {
            r.flatten().any(|e| {
                let n = e.file_name().to_string_lossy().into_owned();
                n == "next.md" || (n.starts_with('v') && n.ends_with(".md"))
            })
        })
        .unwrap_or(false);
    let step = |id, title, done: bool, why: String| Step {
        id,
        title,
        done,
        why: if done { String::new() } else { why },
    };
    let mut steps = vec![
        step(
            "card",
            "Mission card: purpose and stack",
            !c.purpose.is_empty() && !c.stack.is_empty() && arch_parts,
            match (c.purpose.is_empty(), c.stack.is_empty(), arch_parts) {
                (true, _, _) => "Write its purpose on the card.".into(),
                (_, true, _) => {
                    "Pick its stack in the Stack panel: use what was found in its files, or a starting shape.".into()
                }
                _ => "List the stack under Parts in docs/ARCHITECTURE.md.".into(),
            },
        ),
        step(
            "rules",
            "The AI's rules and start-up checklist",
            rules.is_empty(),
            format!("Missing: {}. Press Add the starter pack.", rules.join(", ")),
        ),
        step(
            "repo",
            "GitHub repository linked",
            repo.is_some() && git,
            if repo.is_none() {
                "Link its github.com repository on the bay.".into()
            } else {
                "Make the folder a git repository pushed to it (git init).".into()
            },
        ),
        step(
            "docs",
            "Start-up documents filled in",
            unfilled.is_empty(),
            format!("Still to fill in: {}.", unfilled.join(", ")),
        ),
        step(
            "security",
            "Security basics",
            ignore && has("SECURITY.md") && has("docs/THREAT-MODEL.md"),
            "Needs SECURITY.md, docs/THREAT-MODEL.md and a .gitignore that keeps .env files out.".into(),
        ),
        step(
            "checks",
            "Harness checks set up",
            harness,
            "Run Setup on this mission so its checks run on every change.".into(),
        ),
        step(
            "briefing",
            "First release briefing written",
            briefing,
            "Write docs/briefings/next.md with the six sections.".into(),
        ),
    ];
    let ready = steps.iter().all(|s| s.done);
    steps.push(step(
        "approved",
        "Owner approved the start-up",
        c.approved,
        if ready {
            "Review it and press Approve start-up.".into()
        } else {
            "Comes after every step above is done.".into()
        },
    ));
    steps
}

/// One mission as the page sees it: its card, plus the repository found in its own git settings when the card has
/// none yet (shown so the owner can save it).
#[derive(Serialize, Debug)]
pub struct Shown {
    #[serde(flatten)]
    pub card: Card,
    pub repo_found: Option<String>,
    /// True once the mission's git settings point origin at its repository: the first push adds origin only after
    /// GitHub took the push, so this is how the setup wizard knows "Send your project up" is done.
    #[serde(default)]
    pub pushed: bool,
    pub startup: Vec<Step>,
    /// The mission's folder on this computer, shown so the owner can open it in an agent (display only).
    #[serde(default)]
    pub dir: String,
    /// It was brought in from a project the owner already had (bringin.rs), so Start your AI adds the first steps.
    #[serde(default)]
    pub brought_in: bool,
}

/// The status a new mission starts with, also used when an old card has none.
fn active() -> String {
    "active".into()
}

#[derive(Serialize, Debug)]
pub struct List {
    pub mission_limit: usize,
    pub current: Option<String>,
    /// The `projects` folder still holds a project of its own that is not in a mission yet.
    pub legacy: bool,
    /// What that project holds, for the move question (first 8 names).
    pub legacy_items: Vec<String>,
    pub missions: Vec<Shown>,
    /// Missions in the Bin (deleted drafts), newest first, each restorable until its 30 days are up.
    #[serde(default)]
    pub bin: Vec<Binned>,
}

/// One Mission in the Bin: its folder name there, its id and name, when it went in and when it goes for good.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Binned {
    pub entry: String,
    pub id: String,
    pub name: String,
    pub binned: u64,
    pub until: u64,
}

/// The Bin: <workspace>/.dreamsuite-bin/<id>.<seconds>/ holds a deleted draft Mission's whole folder for 30 days.
pub const BIN: &str = ".dreamsuite-bin";
/// How long a Mission waits in the Bin before it is removed for good.
pub const BIN_DAYS: u64 = 30;

/// 2 to 32 characters: lower case letters, digits and single dashes, starting with a letter or digit.
pub fn valid_id(s: &str) -> bool {
    let b = s.as_bytes();
    (2..=32).contains(&b.len())
        && b[0].is_ascii_alphanumeric()
        && !s.ends_with('-')
        && !s.contains("--")
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

/// The id a name makes: "Shadows of the Corn" -> "shadows-of-the-corn" (cut to 32).
pub fn slug(name: &str) -> String {
    let mut out = String::new();
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
        if out.len() >= 32 {
            break;
        }
    }
    out.trim_end_matches('-').to_string()
}

/// Trims a typed name or purpose and refuses control characters or text longer than max.
fn clean(s: &str, max: usize, what: &str) -> Result<String, String> {
    let t = s.trim();
    if t.chars().any(|c| c.is_control()) {
        return Err(format!("the {what} may not hold control characters"));
    }
    if t.chars().count() > max {
        return Err(format!("the {what} is longer than {max} characters"));
    }
    Ok(t.to_string())
}

/// The workspace's projects folder, where every mission folder lives.
fn projects(ws: &Workspace) -> Result<PathBuf, String> {
    ws.resolve("projects")
}

/// True only for a real folder, never a link that points somewhere else.
fn is_real_dir(p: &Path) -> bool {
    fs::symlink_metadata(p).map(|m| m.file_type().is_dir()).unwrap_or(false)
}

/// The card in `dir`, when it is a mission folder whose card names the folder.
fn card_in(dir: &Path) -> Option<Card> {
    let name = dir.file_name()?.to_str()?;
    if !valid_id(name) || !is_real_dir(dir) {
        return None;
    }
    let f = dir.join(CARD_DIR).join(CARD);
    let meta = fs::symlink_metadata(&f).ok()?;
    if !meta.file_type().is_file() || meta.len() > 64 * 1024 {
        return None;
    }
    let c: Card = serde_json::from_str(&fs::read_to_string(&f).ok()?).ok()?;
    (c.id == name).then_some(c)
}

/// Reads every mission card in the projects folder, skipping folders that are not real missions.
pub fn cards(ws: &Workspace) -> Result<Vec<Card>, String> {
    let mut out: Vec<Card> = fs::read_dir(projects(ws)?)
        .map_err(|e| format!("cannot read the projects folder: {e}"))?
        .flatten()
        .filter_map(|e| card_in(&e.path()))
        .collect();
    out.sort_by_key(|a| a.name.to_lowercase());
    Ok(out)
}

/// Everything in `projects` that is not a mission folder: the old single project.
fn legacy_entries(ws: &Workspace) -> Result<Vec<PathBuf>, String> {
    let mut out: Vec<PathBuf> = fs::read_dir(projects(ws)?)
        .map_err(|e| format!("cannot read the projects folder: {e}"))?
        .flatten()
        .map(|e| e.path())
        .filter(|p| card_in(p).is_none())
        .collect();
    out.sort();
    Ok(out)
}

/// LEFTOVERS FROM AN OLDER SETUP: an older build's local server step wrote serve.mjs, package.json and .harness-local/
/// straight into the projects folder. When every loose entry is one of those and each is provably the app's own
/// (serve.mjs starts with the app's mark, package.json holds only a name, private, version and the app's own serve
/// script, .harness-local holds only the app's local.json and server configs), they are moved, never deleted, to
/// <workspace>/.dreamsuite-leftovers/<time>/. Anything else loose, or anything not provably ours, is left for the
/// owner.
pub fn tidy_leftovers(ws: &Workspace) -> Result<usize, String> {
    let loose = legacy_entries(ws)?;
    if loose.is_empty() || !loose.iter().all(|p| app_made(p)) {
        return Ok(0);
    }
    let to = ws.root().join(".dreamsuite-leftovers").join(now().to_string());
    fs::create_dir_all(&to).map_err(|e| format!("cannot make the leftovers folder: {e}"))?;
    let mut n = 0;
    for p in loose {
        let Some(name) = p.file_name() else { continue };
        fs::rename(&p, to.join(name)).map_err(|e| format!("cannot move {}: {e}", name.to_string_lossy()))?;
        n += 1;
    }
    Ok(n)
}

/// Whether one loose entry of the projects folder is provably a file the app's local server step made.
fn app_made(p: &Path) -> bool {
    let Ok(m) = fs::symlink_metadata(p) else { return false };
    if m.file_type().is_symlink() {
        return false;
    }
    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let small = |f: &Path| {
        fs::symlink_metadata(f)
            .map(|m| m.is_file() && m.len() < 64 * 1024)
            .unwrap_or(false)
    };
    match name.as_str() {
        "serve.mjs" => {
            small(p)
                && fs::read_to_string(p)
                    .map(|t| t.starts_with("// Made by DreamSuite Harness Studio (local server)."))
                    .unwrap_or(false)
        }
        "package.json" => {
            small(p)
                && fs::read_to_string(p)
                    .ok()
                    .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
                    .map(|v| {
                        let Some(o) = v.as_object() else { return false };
                        let keys_ok = o
                            .keys()
                            .all(|k| ["name", "private", "version", "scripts"].contains(&k.as_str()));
                        let scripts_ok = o
                            .get("scripts")
                            .and_then(|s| s.as_object())
                            .map(|s| {
                                !s.is_empty()
                                    && s.iter().all(|(k, v)| {
                                        (k == "serve" || k == "serve:local")
                                            && v.as_str()
                                                .map(|c| c == "node serve.mjs" || c.contains("127.0.0.1"))
                                                .unwrap_or(false)
                                    })
                            })
                            .unwrap_or(false);
                        keys_ok && scripts_ok
                    })
                    .unwrap_or(false)
        }
        ".harness-local" => {
            m.is_dir()
                && fs::read_dir(p)
                    .map(|rd| {
                        rd.flatten().all(|e| {
                            let n = e.file_name().to_string_lossy().to_string();
                            ["local.json", "apache-localhost.conf", "nginx-localhost.conf"].contains(&n.as_str())
                                && small(&e.path())
                        })
                    })
                    .unwrap_or(false)
        }
        _ => false,
    }
}

/// Builds what the Missions screen shows: every mission with its repository and start-up steps, the current pick and
/// any loose old project.
pub fn list(ws: &Workspace, current: Option<&str>) -> Result<List, String> {
    let root = projects(ws)?;
    // Every mission holds its own port block, older cards included (given here once, then kept on the card).
    for c in cards(ws)? {
        ports_for(ws, &c.id)?;
    }
    let missions: Vec<Shown> = cards(ws)?
        .into_iter()
        .map(|c| {
            let dir = root.join(&c.id);
            let origin = repo_in_git(&dir);
            let pushed = pushed_to(c.repo.as_deref(), origin.as_deref());
            let repo_found = if c.repo.is_none() { origin } else { None };
            let startup = startup(&dir, &c);
            Shown {
                card: c,
                repo_found,
                pushed,
                startup,
                brought_in: crate::bringin::load(&dir).is_some(),
                dir: dunce::simplified(&dir).display().to_string(),
            }
        })
        .collect();
    let current = current
        .filter(|c| missions.iter().any(|m| m.card.id == *c))
        .map(str::to_string);
    let legacy = legacy_entries(ws)?;
    let legacy_items = legacy
        .iter()
        .take(8)
        .filter_map(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
        .collect();
    Ok(List {
        mission_limit: DEFAULT_LIMIT,
        current,
        legacy: !legacy.is_empty(),
        legacy_items,
        missions,
        bin: bin_list(ws).unwrap_or_default(),
    })
}

/// Turns what the owner typed or git holds into "owner/name" when it is a github.com repository, else None. Takes
/// `owner/name`, `https://github.com/owner/name`, `github.com/owner/name` and `git@github.com:owner/name`, with or
/// without `.git` and a trailing slash. Any other host is refused, so a look-alike address cannot get in.
pub fn repo_of(input: &str) -> Option<String> {
    let t = input.trim().trim_end_matches('/');
    let rest = if let Some(r) = t.strip_prefix("https://github.com/") {
        r
    } else if let Some(r) = t.strip_prefix("http://github.com/") {
        r
    } else if let Some(r) = t.strip_prefix("github.com/") {
        r
    } else if let Some(r) = t.strip_prefix("git@github.com:") {
        r
    } else if let Some(r) = t.strip_prefix("ssh://git@github.com/") {
        r
    } else if !t.contains(':') && !t.contains("//") {
        t
    } else {
        return None;
    };
    let rest = rest.strip_suffix(".git").unwrap_or(rest);
    let (owner, name) = rest.split_once('/')?;
    let owner_ok = (1..=39).contains(&owner.len())
        && !owner.starts_with('-')
        && !owner.ends_with('-')
        && owner.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-');
    let name_ok = (1..=100).contains(&name.len())
        && name != "."
        && name != ".."
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_' || c == b'.');
    (owner_ok && name_ok).then(|| format!("{owner}/{name}"))
}

/// The address the link opens, built here from a checked "owner/name", never taken from the page.
pub fn repo_url(repo: &str) -> Option<String> {
    repo_of(repo).map(|r| format!("https://github.com/{r}"))
}

/// Whether the first push is done: origin is set (only after a push GitHub took) and, when the card names a
/// repository, it is that one (compared without case, as GitHub names are).
pub fn pushed_to(card: Option<&str>, origin: Option<&str>) -> bool {
    match (card, origin) {
        (_, None) => false,
        (None, Some(_)) => true,
        (Some(c), Some(o)) => c.eq_ignore_ascii_case(o),
    }
}

/// The github.com repository named by the mission's own `.git/config` remote "origin", when there is one.
pub fn repo_in_git(dir: &Path) -> Option<String> {
    let f = dir.join(".git").join("config");
    let meta = fs::symlink_metadata(&f).ok()?;
    if !meta.file_type().is_file() || meta.len() > 64 * 1024 {
        return None;
    }
    let text = fs::read_to_string(&f).ok()?;
    let mut in_origin = false;
    for line in text.lines() {
        let l = line.trim();
        if l.starts_with('[') {
            in_origin = l == "[remote \"origin\"]";
            continue;
        }
        if in_origin {
            if let Some(v) = l
                .strip_prefix("url")
                .map(str::trim_start)
                .and_then(|v| v.strip_prefix('='))
            {
                return repo_of(v);
            }
        }
    }
    None
}

/// A mission's releases (Missions plan step 4): its git tags named `<mission-id>-vX.Y.Z`, read straight from
/// `.git/refs/tags` and `.git/packed-refs` with no git run, newest version first. Other tags are left out.
pub fn releases(ws: &Workspace, id: &str) -> Result<Vec<String>, String> {
    let dir = dir_of(ws, id)?;
    let git = dir.join(".git");
    if !fs::symlink_metadata(&git).map(|m| m.is_dir()).unwrap_or(false) {
        return Ok(vec![]);
    }
    let prefix = format!("{id}-v");
    let mut tags: Vec<(Vec<u64>, String)> = Vec::new();
    let mut take = |name: &str| {
        let Some(v) = name.strip_prefix(&prefix) else { return };
        let parts: Vec<u64> = v
            .split('.')
            .filter_map(|p| {
                if p.chars().all(|c| c.is_ascii_digit()) && !p.is_empty() && p.len() < 10 {
                    p.parse().ok()
                } else {
                    None
                }
            })
            .collect();
        if parts.len() == 3 && v.split('.').count() == 3 && !tags.iter().any(|(_, n)| n == name) {
            tags.push((parts, name.to_string()));
        }
    };
    let refs = git.join("refs").join("tags");
    let real = fs::symlink_metadata(&refs).map(|m| m.is_dir()).unwrap_or(false);
    if let Ok(rd) = fs::read_dir(&refs)
        .map_err(|_| ())
        .and_then(|r| if real { Ok(r) } else { Err(()) })
    {
        for e in rd.flatten() {
            if e.file_type().map(|t| t.is_file()).unwrap_or(false) {
                take(&e.file_name().to_string_lossy());
            }
        }
    }
    if let Some(t) = small_text(&git.join("packed-refs")) {
        for l in t.lines() {
            if let Some(n) = l.split_once(" refs/tags/").map(|(_, n)| n) {
                take(n.trim());
            }
        }
    }
    tags.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(tags.into_iter().take(50).map(|(_, n)| n).collect())
}

/// The github.com page of one of a mission's release tags, built here from the checked repository and a tag that
/// `releases` lists, so the page can never open any other address.
pub fn release_link(ws: &Workspace, id: &str, tag: &str) -> Result<String, String> {
    if !releases(ws, id)?.iter().any(|t| t == tag) {
        return Err("that release is not one of this mission's tags".into());
    }
    Ok(format!("{}/releases/tag/{}", repo_link(ws, id)?, tag))
}

/// Default number of non-archived Missions per workspace.
pub const DEFAULT_LIMIT: usize = 21;
/// Existing work stays usable after a policy decrease. Paused Missions retain a slot.
pub fn check_capacity<'a>(
    statuses: impl IntoIterator<Item = &'a str>,
    limit: usize,
    prior: Option<&str>,
) -> Result<(), String> {
    if prior.is_some_and(|s| s != "archived") {
        return Ok(());
    }
    if statuses.into_iter().filter(|s| *s != "archived").count() >= limit {
        return Err(format!(
            "All {limit} active Mission slots are in use. Archive a Mission in Bays or ask Admin to adjust the limit."
        ));
    }
    Ok(())
}

/// ARCHIVE: sets a Mission's status to active, paused or archived. Nothing is moved or deleted.
pub fn set_status(ws: &Workspace, id: &str, status: &str) -> Result<Card, String> {
    if !["active", "paused", "archived"].contains(&status) {
        return Err("a status is active, paused or archived".into());
    }
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    let mut c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    c.status = status.to_string();
    write_card(&dir, &c)?;
    Ok(c)
}

/// The Bin folder in the workspace (made when first needed).
fn bin_dir(ws: &Workspace) -> Result<PathBuf, String> {
    let d = ws.root().join(BIN);
    if fs::symlink_metadata(&d)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err("the Bin folder is a link; DreamSuite will not use it".into());
    }
    Ok(d)
}

/// DELETE A DRAFT: moves a Mission's whole folder into the Bin. Refused for the Mission on board, for one not archived,
/// for one with changes not committed, and for one whose GitHub copy is behind (commits never pushed), so work is never
/// lost by accident.
/// The caller checks the typed name and the 2FA Auth Code first.
pub fn to_bin(ws: &Workspace, id: &str, current: Option<&str>) -> Result<Binned, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    if current == Some(id) {
        return Err("This Mission is on board. Board another Mission first.".into());
    }
    let dir = projects(ws)?.join(id);
    let c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    if c.status != "archived" {
        return Err(format!(
            "Archive {} first. Only an archived Mission can be deleted.",
            c.name
        ));
    }
    if dir.join(".git").exists() {
        if crate::keyhand::dirty(&dir) {
            return Err(format!(
                "{} has changes that are not committed. Commit and push them, or remove them, first.",
                c.name
            ));
        }
        if repo_in_git(&dir).is_some() {
            if let Some((b, ahead, _)) = crate::keyhand::branch_report(&dir) {
                if ahead > 0 {
                    return Err(format!("{} has {ahead} commit{} on {b} that GitHub does not have. Push them first, so nothing is lost.", c.name, if ahead == 1 { "" } else { "s" }));
                }
            }
        }
    }
    let bin = bin_dir(ws)?;
    fs::create_dir_all(&bin).map_err(|e| format!("cannot make the Bin: {e}"))?;
    let at = now();
    let entry = format!("{id}.{at}");
    fs::rename(&dir, bin.join(&entry)).map_err(|e| format!("cannot move {} to the Bin: {e}", c.name))?;
    Ok(Binned {
        entry,
        id: c.id,
        name: c.name,
        binned: at,
        until: at + BIN_DAYS * 86400,
    })
}

/// What is in the Bin, newest first. Entries whose 30 days are up are removed for good here, first.
pub fn bin_list(ws: &Workspace) -> Result<Vec<Binned>, String> {
    let bin = bin_dir(ws)?;
    let Ok(rd) = fs::read_dir(&bin) else { return Ok(vec![]) };
    let now = now();
    let mut out = vec![];
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let Some((id, at)) = name.rsplit_once('.') else {
            continue;
        };
        let (Ok(at), true) = (at.parse::<u64>(), valid_id(id)) else {
            continue;
        };
        let p = e.path();
        if !is_real_dir(&p) {
            continue;
        }
        if now >= at + BIN_DAYS * 86400 {
            let _ = fs::remove_dir_all(&p);
            continue;
        }
        let shown = binned_name(&p, id).unwrap_or_else(|| id.to_string());
        let id = id.to_string();
        out.push(Binned {
            entry: name.clone(),
            id,
            name: shown,
            binned: at,
            until: at + BIN_DAYS * 86400,
        });
    }
    out.sort_by_key(|b| std::cmp::Reverse(b.binned));
    Ok(out)
}

/// The name on a binned Mission's card, when its card is a plain small file whose id matches.
fn binned_name(dir: &Path, id: &str) -> Option<String> {
    let f = dir.join(CARD_DIR).join(CARD);
    let meta = fs::symlink_metadata(&f).ok()?;
    if !meta.file_type().is_file() || meta.len() > 64 * 1024 {
        return None;
    }
    let c: Card = serde_json::from_str(&fs::read_to_string(&f).ok()?).ok()?;
    (c.id == id).then_some(c.name)
}

/// Brings a Mission back from the Bin to its own folder, unless a Mission by that id exists again.
pub fn bin_restore(ws: &Workspace, entry: &str) -> Result<String, String> {
    let item = bin_list(ws)?
        .into_iter()
        .find(|b| b.entry == entry)
        .ok_or("that is not in the Bin (or its 30 days are up)")?;
    let to = projects(ws)?.join(&item.id);
    if fs::symlink_metadata(&to).is_ok() {
        return Err(format!(
            "There is a Mission folder named {} again. Rename or delete it first.",
            item.id
        ));
    }
    fs::rename(bin_dir(ws)?.join(&item.entry), &to).map_err(|e| format!("cannot bring {} back: {e}", item.name))?;
    Ok(item.name)
}

/// Saves (or clears, with an empty text) a mission's repository on its card after checking it is github.com.
pub fn set_repo(ws: &Workspace, id: &str, repo: &str) -> Result<Card, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    let mut c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    c.repo = if repo.trim().is_empty() {
        None
    } else {
        Some(repo_of(repo).ok_or("give a github.com repository, such as owner/name or https://github.com/owner/name")?)
    };
    write_card(&dir, &c)?;
    Ok(c)
}

/// Adds the starter files a mission is missing (never changing one it has) and returns what was added.
pub fn add_starter(ws: &Workspace, id: &str) -> Result<Vec<String>, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    let c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    write_starter(&dir, &c)
}

/// Saves a mission's purpose (shown on its card and in MISSION.md).
pub fn set_purpose(ws: &Workspace, id: &str, purpose: &str) -> Result<Card, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    let mut c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    c.purpose = clean(purpose, 200, "purpose")?;
    write_card(&dir, &c)?;
    Ok(c)
}

/// Saves the live site's address (checked by watch.rs url_ok); an empty one clears it.
pub fn set_live_url(ws: &Workspace, id: &str, url: &str) -> Result<Card, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    let mut c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    c.live_url = if url.trim().is_empty() {
        None
    } else {
        Some(crate::watch::url_ok(url)?)
    };
    write_card(&dir, &c)?;
    Ok(c)
}

/// The card of the mission in `dir`, when `dir` is a real mission folder.
pub fn card_at(dir: &Path) -> Option<Card> {
    card_in(dir)
}

/// Saves who does one crew role (an empty agent clears it); the role and agent were checked by crew.rs.
pub fn set_crew(ws: &Workspace, id: &str, role: &str, agent: &str) -> Result<Card, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    let mut c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    if agent.is_empty() {
        c.crew.remove(role);
    } else {
        c.crew.insert(role.to_string(), agent.to_string());
    }
    write_card(&dir, &c)?;
    Ok(c)
}

/// Records the owner's approval of the start-up, only once every other start-up step is done.
pub fn approve(ws: &Workspace, id: &str) -> Result<Card, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    let mut c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    let open: Vec<&str> = startup(&dir, &c)
        .into_iter()
        .filter(|s| !s.done && s.id != "approved")
        .map(|s| s.title)
        .collect();
    if !open.is_empty() {
        return Err(format!("not ready yet: {}", open.join("; ")));
    }
    c.approved = true;
    c.approved_at = now();
    write_card(&dir, &c)?;
    Ok(c)
}

/// The mission's folder, checked to be a real mission in this workspace.
pub fn dir_of(ws: &Workspace, id: &str) -> Result<PathBuf, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    card_in(&dir).ok_or("that mission is not in this workspace")?;
    Ok(dir)
}

/// Saves a stack on the card: the catalogue items found in its files ("found") or a starting shape's items. Returns
/// the names left off because they are outside the catalogue (they need the new-tech path).
pub fn set_stack(ws: &Workspace, id: &str, from: &str, approved: &[String]) -> Result<(Card, Vec<String>), String> {
    let dir = dir_of(ws, id)?;
    let mut c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    let (items, shape, outside) = crate::stack::pick(&dir, from, approved)?;
    c.stack = items;
    if shape.is_some() || from == "found" {
        c.shape = shape;
    }
    c.stack_at = now();
    write_card(&dir, &c)?;
    Ok((c, outside))
}

/// The link of a mission's repository: the card's, else the one its git settings name.
pub fn repo_link(ws: &Workspace, id: &str) -> Result<String, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let dir = projects(ws)?.join(id);
    let c = card_in(&dir).ok_or("that mission is not in this workspace")?;
    c.repo
        .or_else(|| repo_in_git(&dir))
        .and_then(|r| repo_url(&r))
        .ok_or_else(|| "this mission has no GitHub repository yet".to_string())
}

/// One of the four GitHub settings pages the setup wizard opens for a mission's repository (the kit's setup page names
/// the same four): labels, branches, secrets or variables. A fixed list, so the page can never open another address.
pub fn repo_page_link(ws: &Workspace, id: &str, page: &str) -> Result<String, String> {
    let tail = match page {
        "environments" => "/settings/environments",
        "labels" => "/labels",
        "branches" => "/settings/branches",
        "secrets" => "/settings/secrets/actions",
        "variables" => "/settings/variables/actions",
        _ => return Err("unknown GitHub page".into()),
    };
    Ok(format!("{}{tail}", repo_link(ws, id)?.trim_end_matches('/')))
}

/// GitHub's "new repository" page with this mission's name and purpose filled in and Private picked (GitHub's
/// documented pre-fill fields name, description and visibility, github.blog changelog 2023-04-27). The owner still
/// presses GitHub's own Create button; the app holds no right to make repositories.
pub fn repo_new_link(ws: &Workspace, id: &str) -> Result<String, String> {
    if !valid_id(id) {
        return Err("that mission is not in this workspace".into());
    }
    let c = card_in(&projects(ws)?.join(id)).ok_or("that mission is not in this workspace")?;
    let enc = |t: &str| {
        t.bytes()
            .map(|b| {
                if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
                    (b as char).to_string()
                } else {
                    format!("%{b:02X}")
                }
            })
            .collect::<String>()
    };
    let desc: String = c.purpose.chars().filter(|ch| !ch.is_control()).take(300).collect();
    Ok(format!(
        "https://github.com/new?name={}&description={}&visibility=private",
        enc(id),
        enc(&desc)
    ))
}

/// The current time in seconds since 1970, for card dates.
fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Saves a mission card as .dreamsuite/mission.json and rewrites its readable MISSION.md page from it.
fn write_card(dir: &Path, c: &Card) -> Result<(), String> {
    let json = serde_json::to_string_pretty(c).map_err(|e| e.to_string())?;
    crate::write_no_link(dir, &format!("{CARD_DIR}/{CARD}"), (json + "\n").as_bytes())?;
    let purpose = if c.purpose.is_empty() {
        "No purpose written yet.".to_string()
    } else {
        c.purpose.clone()
    };
    let stack = if c.stack.is_empty() {
        "not picked yet".to_string()
    } else {
        c.stack
            .iter()
            .map(|i| {
                if i.version.is_empty() {
                    i.name.clone()
                } else {
                    format!("{} {}", i.name, i.version)
                }
            })
            .collect::<Vec<_>>()
            .join(", ")
    };
    let ports = if c.ports == 0 {
        "not given yet".to_string()
    } else {
        format!("{} to {} on 127.0.0.1", c.ports, c.ports + PORT_BLOCK - 1)
    };
    let md = format!(
        "# {}\n\n{}\n\n- Id: `{}`\n- Status: {}\n- GitHub: {}\n- Stack: {}\n- Local ports: {}\n\nDreamSuite writes this page from `.dreamsuite/mission.json`; change the card in the app.\n",
        c.name, purpose, c.id, c.status,
        c.repo.as_deref().and_then(repo_url).unwrap_or_else(|| "not linked yet".into()), stack, ports
    );
    crate::write_no_link(dir, "MISSION.md", md.as_bytes())
}

/// Checks the name, purpose and repository and makes the new card and its folder path, refusing a folder that already
/// exists.
fn new_card(ws: &Workspace, name: &str, purpose: &str, repo: &str) -> Result<(Card, PathBuf), String> {
    let name = clean(name, 60, "name")?;
    let purpose = clean(purpose, 200, "purpose")?;
    let id = slug(&name);
    if !valid_id(&id) {
        return Err("give the mission a name with at least two letters or digits".into());
    }
    let dir = projects(ws)?.join(&id);
    if fs::symlink_metadata(&dir).is_ok() {
        return Err(format!("there is already a folder named {id} in projects"));
    }
    let repo = if repo.trim().is_empty() {
        None
    } else {
        Some(repo_of(repo).ok_or("give a github.com repository, such as owner/name or https://github.com/owner/name")?)
    };
    let taken: Vec<u16> = cards(ws)?.iter().map(|c| c.ports).collect();
    let ports = free_block(&taken)?;
    Ok((
        Card {
            id,
            name,
            purpose,
            status: active(),
            created: now(),
            repo,
            approved: false,
            approved_at: 0,
            shape: None,
            stack: vec![],
            stack_at: 0,
            ports,
            crew: Default::default(),
            live_url: None,
        },
        dir,
    ))
}

/// The files of one starter project, or None for "blank" (and for a kind that does not exist).
fn starter_files(kind: &str) -> Option<&'static [(&'static str, &'static str)]> {
    crate::starters_gen::STARTERS
        .iter()
        .find(|(k, _)| *k == kind)
        .map(|(_, f)| *f)
}

/// Writes a starter project's own files (code, tests and its filled-in docs), then the generic start-up pack fills
/// whatever the starter does not carry (AGENTS.md, docs/STARTUP.md and the rest).
fn write_kind(dir: &Path, c: &Card, kind: &str) -> Result<(), String> {
    if let Some(list) = starter_files(kind) {
        for (rel, t) in list {
            crate::write_no_link(dir, rel, fill(t, c).as_bytes())?;
        }
        // A starter's pictures go in byte for byte (Dream Street hides Samantha and the robot).
        if let Some((_, art)) = crate::starters_gen::STARTER_ART.iter().find(|(k, _)| *k == kind) {
            for (rel, bytes) in art.iter() {
                crate::write_no_link(dir, rel, bytes)?;
            }
        }
    }
    write_starter(dir, c).map(|_| ())
}

/// Makes a new mission: "blank" gets the start-up pack only, a starter kind (hello-harness, captains-log,
/// asteroid-run, dream-street) gets a small working project too. Anything else is refused before a folder is made.
pub fn create(ws: &Workspace, name: &str, purpose: &str, repo: &str, kind: &str) -> Result<Card, String> {
    if kind != "blank" && starter_files(kind).is_none() {
        return Err("pick Blank or one of the starter missions".into());
    }
    let (c, dir) = new_card(ws, name, purpose, repo)?;
    fs::create_dir(&dir).map_err(|e| format!("cannot make the mission folder: {e}"))?;
    if let Err(e) = write_card(&dir, &c).and_then(|_| write_kind(&dir, &c, kind)) {
        let _ = fs::remove_dir_all(&dir);
        return Err(e);
    }
    // A starter arrives with its files, so its stack is read from them at once (catalogue items only).
    if kind != "blank" {
        if let Ok((items, _, _)) = crate::stack::pick(&dir, "found", &[]) {
            let mut c = c;
            c.stack = items;
            c.stack_at = now();
            write_card(&dir, &c)?;
            return Ok(c);
        }
    }
    Ok(c)
}

/// Moves the old single project (everything in `projects` that is not a mission) into a new mission. Each entry is
/// renamed, never copied; if one move fails, every entry already moved goes back and the new folder is removed.
pub fn adopt(ws: &Workspace, name: &str, purpose: &str, repo: &str) -> Result<Card, String> {
    let entries = legacy_entries(ws)?;
    if entries.is_empty() {
        return Err("there is no project in the projects folder to move".into());
    }
    let (mut c, dir) = new_card(ws, name, purpose, repo)?;
    fs::create_dir(&dir).map_err(|e| format!("cannot make the mission folder: {e}"))?;
    let mut moved: Vec<(PathBuf, PathBuf)> = Vec::new();
    for from in entries {
        let Some(n) = from.file_name() else { continue };
        let to = dir.join(n);
        if let Err(e) = fs::rename(&from, &to) {
            for (a, b) in moved.iter().rev() {
                let _ = fs::rename(b, a);
            }
            let _ = fs::remove_dir(&dir);
            return Err(format!(
                "could not move {} ({e}); nothing was moved. Close anything using the project (an editor, a terminal, a run) and try again.",
                n.to_string_lossy()
            ));
        }
        moved.push((from, to));
    }
    if c.repo.is_none() {
        c.repo = repo_in_git(&dir);
    }
    write_card(&dir, &c)?;
    Ok(c)
}

/// Brings in a project the owner already has: `fill` puts it (a copy of a folder, or a clone) into a staging folder
/// outside `projects`, which then moves into place in one rename, so a failed copy never leaves a half Mission. The
/// card is written, every starter file the project lacks is added, and for each one it already has DreamSuite's
/// version goes to docs/dreamsuite-starter/ for the AI to merge (the project's own file is never changed). The stack
/// is read from its files. Returns the card, the starter files added and those set aside.
pub fn bring_in(
    ws: &Workspace,
    name: &str,
    purpose: &str,
    repo: &str,
    fill: &dyn Fn(&Path) -> Result<(), String>,
) -> Result<(Card, Vec<String>, Vec<String>), String> {
    let (mut c, dir) = new_card(ws, name, purpose, repo)?;
    let stage = ws.root().join(".dreamsuite-incoming").join(&c.id);
    let _ = fs::remove_dir_all(&stage);
    fs::create_dir_all(ws.root().join(".dreamsuite-incoming"))
        .map_err(|e| format!("cannot make the staging folder: {e}"))?;
    if let Err(e) =
        fill(&stage).and_then(|_| fs::rename(&stage, &dir).map_err(|e| format!("cannot move the copy into place: {e}")))
    {
        let _ = fs::remove_dir_all(&stage);
        return Err(e);
    }
    if c.repo.is_none() {
        c.repo = repo_in_git(&dir);
    }
    let mut aside = Vec::new();
    for (rel, t) in STARTER {
        if fs::symlink_metadata(dir.join(rel)).is_ok() {
            crate::write_no_link(
                &dir,
                &format!("{}/{rel}", crate::bringin::STARTER_ASIDE),
                fill_for(t, &c).as_bytes(),
            )?;
            aside.push(rel.to_string());
        }
    }
    let added = write_starter(&dir, &c)?;
    if let Ok((items, _, _)) = crate::stack::pick(&dir, "found", &[]) {
        c.stack = items;
        c.stack_at = now();
    }
    write_card(&dir, &c)?;
    Ok((c, added, aside))
}

/// The mission Set it up works on when none is picked yet. It reuses the mission named like the project, or makes a
/// blank one, so setup never turns `projects` itself into one git repository. A loose old project is refused: the owner
/// moves it into a mission first.
pub fn for_setup(ws: &Workspace, name: &str) -> Result<Card, String> {
    if !legacy_entries(ws)?.is_empty() {
        return Err("Your old project still sits loose in the projects folder. Open Missions and move it into a mission first, then press Set it up again.".into());
    }
    let id = slug(name.trim());
    if let Some(c) = cards(ws)?.into_iter().find(|c| c.id == id) {
        return Ok(c);
    }
    create(ws, name, "", "", "blank")
}

#[cfg(test)]
#[path = "missions_tests.rs"]
mod tests;

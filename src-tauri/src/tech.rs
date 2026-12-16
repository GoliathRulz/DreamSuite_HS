//! The tech catalogue and the new-tech path. The catalogue is what DreamSuite runs or connects to today, one page each
//! in src-tauri/tech/<id>.md, compiled into the app. New tech enters through one path: it is asked for with a reason,
//! its page is drafted from what was asked, then the app checks it (licence approved by the Open Source Initiative, no
//! known advisories for the pinned version on OSV, a threat model row in the mission that asked) and only then can the
//! owner approve it with a 2FA Auth Code. Approved tech is kept in the app's data folder (tech/requests.json) and
//! counts as catalogue for every mission's stack.
//! Flow: lib.rs tech_view/tech_request/tech_check/tech_approve/tech_remove call here; the check's OSV call goes through
//! security.rs; stack.rs asks `approved_ids` so approved tech can go on a card.
//! Works with: stack.rs, missions.rs (who uses what), security.rs (OSV), ui/tech.js (the Catalogue screen).

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

/// The catalogue pages compiled into the app.
const PAGES: [&str; 11] = [
    include_str!("../tech/node.md"),
    include_str!("../tech/threejs.md"),
    include_str!("../tech/postgresql.md"),
    include_str!("../tech/render.md"),
    include_str!("../tech/github.md"),
    include_str!("../tech/github-actions.md"),
    include_str!("../tech/resend.md"),
    include_str!("../tech/tauri.md"),
    include_str!("../tech/rust.md"),
    include_str!("../tech/cargo.md"),
    include_str!("../tech/lmstudio.md"),
];

/// Licences approved by the Open Source Initiative that a request may name, by SPDX id
/// (https://opensource.org/licenses). A licence missing here is refused, not guessed: the owner can still ask for it to
/// be added.
const OSI: [&str; 22] = [
    "MIT",
    "Apache-2.0",
    "BSD-2-Clause",
    "BSD-3-Clause",
    "ISC",
    "MPL-2.0",
    "0BSD",
    "Zlib",
    "PostgreSQL",
    "BSL-1.0",
    "EPL-2.0",
    "Artistic-2.0",
    "Unlicense",
    "UPL-1.0",
    "GPL-2.0-only",
    "GPL-2.0-or-later",
    "GPL-3.0-only",
    "GPL-3.0-or-later",
    "LGPL-2.1-only",
    "LGPL-3.0-only",
    "AGPL-3.0-only",
    "MIT-0",
];

/// The package ecosystems a request may name, as OSV spells them.
pub const ECOSYSTEMS: [&str; 4] = ["npm", "crates.io", "PyPI", "Go"];

/// One catalogue page: its facts from the front matter, and its text.
#[derive(Serialize, Debug, Clone)]
pub struct Page {
    pub id: String,
    pub name: String,
    pub area: String,
    pub kind: String,
    pub licence: String,
    pub osi: String,
    pub version: String,
    pub hosts: String,
    pub ports: String,
    pub keys: String,
    pub sources: String,
    pub body: String,
    /// "built in" for the app's own pages, "approved" for tech approved through the new-tech path.
    pub origin: String,
}

/// Reads one page's front matter (`key: value` lines between two `---` lines) and its body.
/// A Windows checkout may turn the line ends into CRLF, so they are made plain first.
fn parse(text: &str, origin: &str) -> Option<Page> {
    let text = text.replace("\r\n", "\n");
    let rest = text.strip_prefix("---\n")?;
    let (head, body) = rest.split_once("\n---\n")?;
    let get = |k: &str| {
        head.lines()
            .find_map(|l| l.strip_prefix(&format!("{k}: ")))
            .unwrap_or("")
            .trim()
            .to_string()
    };
    Some(Page {
        id: get("id"),
        name: get("name"),
        area: get("area"),
        kind: get("kind"),
        licence: get("licence"),
        osi: get("osi"),
        version: get("version"),
        hosts: get("hosts"),
        ports: get("ports"),
        keys: get("keys"),
        sources: get("sources"),
        body: body.trim().to_string(),
        origin: origin.into(),
    })
}

/// Reads the catalogue pages compiled into the app.
pub fn builtin() -> Vec<Page> {
    PAGES.iter().filter_map(|t| parse(t, "built in")).collect()
}

/// One request for new tech, with its check results and state.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Request {
    pub id: String,
    pub name: String,
    pub eco: String,
    pub package: String,
    pub version: String,
    pub licence: String,
    pub why: String,
    /// The mission that asked; its threat model must carry a row for the tech.
    pub mission: String,
    pub at: u64,
    /// asked, checked, approved.
    pub state: String,
    #[serde(default)]
    pub checks: Vec<Check>,
    #[serde(default)]
    pub checked_at: u64,
    #[serde(default)]
    pub approved_at: u64,
}

/// One check of a request: what was checked, whether it passed and what was found.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Check {
    pub name: String,
    pub ok: bool,
    pub detail: String,
}

/// The most requests the app keeps, so the file stays small.
const MAX_REQUESTS: usize = 100;

/// The time now, in seconds since 1970 (UTC).
fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Reads the saved requests; a missing or unreadable file is an empty list.
pub fn read(file: &Path) -> Vec<Request> {
    let ok = fs::symlink_metadata(file)
        .map(|m| m.is_file() && m.len() < 1024 * 1024)
        .unwrap_or(false);
    if !ok {
        return vec![];
    }
    fs::read_to_string(file)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

/// Writes the requests through a temp file and a rename, so the file is never half written.
fn write(file: &Path, list: &[Request]) -> Result<(), String> {
    if let Some(d) = file.parent() {
        fs::create_dir_all(d).map_err(|e| format!("cannot make {}: {e}", d.display()))?;
    }
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, serde_json::to_string_pretty(list).map_err(|e| e.to_string())?)
        .map_err(|e| format!("cannot save the tech requests: {e}"))?;
    fs::rename(&tmp, file).map_err(|e| format!("cannot save the tech requests: {e}"))
}

/// The ids of tech approved through the new-tech path.
pub fn approved_ids(file: &Path) -> Vec<String> {
    read(file)
        .into_iter()
        .filter(|r| r.state == "approved")
        .map(|r| r.id)
        .collect()
}

/// The page drafted for a request from what was asked, shown before approval and kept with it after.
pub fn draft(r: &Request) -> Page {
    Page { id: r.id.clone(), name: r.name.clone(), area: "Added".into(), kind: "library".into(), licence: r.licence.clone(),
        osi: if OSI.contains(&r.licence.as_str()) { "yes".into() } else { "no".into() },
        version: format!("{} (pinned)", r.version), hosts: "none named yet".into(), ports: "none named yet".into(), keys: "none named yet".into(),
        sources: format!("https://osv.dev/list?ecosystem={}&q={}", r.eco, r.package),
        body: format!("## What it is\n{} ({} package {}, version {}).\n\n## Why it was asked for\n{}\n\n## Asked by\nThe mission {}.", r.name, r.eco, r.package, r.version, r.why, r.mission),
        origin: if r.state == "approved" { "approved".into() } else { "asked".into() } }
}

/// Plain text that is short and has no control characters.
fn clean(s: &str, max: usize, what: &str) -> Result<String, String> {
    let t = s.trim();
    if t.is_empty() {
        return Err(format!("give the {what}"));
    }
    if t.chars().any(|c| c.is_control()) || t.chars().count() > max {
        return Err(format!("the {what} is too long or holds control characters"));
    }
    Ok(t.to_string())
}

/// A package name or version as package managers spell them: letters, digits and . _ - / @ + only.
fn plain_token(s: &str, what: &str) -> Result<String, String> {
    let t = s.trim();
    if t.is_empty() || t.len() > 100 || !t.chars().all(|c| c.is_ascii_alphanumeric() || "._-/@+".contains(c)) {
        return Err(format!("the {what} may hold only letters, digits and . _ - / @ +"));
    }
    Ok(t.to_string())
}

/// Saves a new request after checking every field. Tech already in the catalogue or already asked for is refused.
#[allow(clippy::too_many_arguments)] // each argument is one plain input, kept apart on purpose
pub fn ask(
    file: &Path,
    name: &str,
    eco: &str,
    package: &str,
    version: &str,
    licence: &str,
    why: &str,
    mission: &str,
) -> Result<Request, String> {
    let name = clean(name, 60, "name")?;
    let id = crate::missions::slug(&name);
    if !crate::missions::valid_id(&id) {
        return Err("give the tech a name with at least two letters or digits".into());
    }
    if builtin()
        .iter()
        .any(|p| p.id == id || p.name.eq_ignore_ascii_case(&name))
    {
        return Err(format!("{name} is already in the catalogue"));
    }
    if !ECOSYSTEMS.contains(&eco) {
        return Err("pick npm, crates.io, PyPI or Go".into());
    }
    if !crate::missions::valid_id(mission) {
        return Err("pick the mission that needs it".into());
    }
    let r = Request {
        id: id.clone(),
        name,
        eco: eco.into(),
        package: plain_token(package, "package name")?,
        version: plain_token(version, "version")?,
        licence: plain_token(licence, "licence")?,
        why: clean(why, 300, "reason the catalogue does not cover the need")?,
        mission: mission.into(),
        at: now(),
        state: "asked".into(),
        checks: vec![],
        checked_at: 0,
        approved_at: 0,
    };
    let mut list = read(file);
    if list.iter().any(|x| x.id == id) {
        return Err(format!("{} has already been asked for", r.name));
    }
    if list.len() >= MAX_REQUESTS {
        return Err("there are 100 requests already; remove an old one first".into());
    }
    list.push(r.clone());
    write(file, &list)?;
    Ok(r)
}

/// The checks that need no network: licence and the asking mission's threat model row. The OSV result is passed in.
pub fn run_checks(r: &Request, mission_dir: &Path, osv: Result<Vec<String>, String>) -> Vec<Check> {
    let lic = OSI.contains(&r.licence.as_str());
    let tm = fs::symlink_metadata(mission_dir.join("docs/THREAT-MODEL.md"))
        .map(|m| m.is_file() && m.len() < 512 * 1024)
        .unwrap_or(false)
        && fs::read_to_string(mission_dir.join("docs/THREAT-MODEL.md"))
            .map(|t| t.to_lowercase().contains(&r.name.to_lowercase()))
            .unwrap_or(false);
    vec![
        Check {
            name: "Page drafted".into(),
            ok: true,
            detail: "drafted from the request; it lists the pinned version and where advisories are tracked".into(),
        },
        Check {
            name: "Licence".into(),
            ok: lic,
            detail: if lic {
                format!("{} is approved by the Open Source Initiative", r.licence)
            } else {
                format!(
                    "{} is not on the app's list of OSI-approved licences (SPDX ids)",
                    r.licence
                )
            },
        },
        match osv {
            Ok(v) if v.is_empty() => Check {
                name: "Known advisories".into(),
                ok: true,
                detail: format!("OSV lists none for {} {} {}", r.eco, r.package, r.version),
            },
            Ok(v) => Check {
                name: "Known advisories".into(),
                ok: false,
                detail: format!("OSV lists {} for this version: {}", v.len(), v.join(", ")),
            },
            Err(e) => Check {
                name: "Known advisories".into(),
                ok: false,
                detail: format!("could not ask OSV: {e}"),
            },
        },
        Check {
            name: "Threat model row".into(),
            ok: tm,
            detail: if tm {
                format!("docs/THREAT-MODEL.md in {} names it", r.mission)
            } else {
                format!("add a row naming {} to docs/THREAT-MODEL.md in the mission {}: the hosts it calls, the ports it opens, the data it keeps and the keys it needs", r.name, r.mission)
            },
        },
    ]
}

/// Saves check results on a request.
pub fn save_checks(file: &Path, id: &str, checks: Vec<Check>) -> Result<Request, String> {
    let mut list = read(file);
    let r = list
        .iter_mut()
        .find(|r| r.id == id)
        .ok_or("that request is not on the list")?;
    if r.state == "approved" {
        return Err("that tech is already approved".into());
    }
    r.checks = checks;
    r.checked_at = now();
    r.state = "checked".into();
    let out = r.clone();
    write(file, &list)?;
    Ok(out)
}

/// Approves a request (the 2FA Auth Code is checked by the caller first): every check must have passed within the
/// last 24 hours, so an old pass never stands in for a fresh one.
pub fn approve(file: &Path, id: &str) -> Result<Request, String> {
    let mut list = read(file);
    let r = list
        .iter_mut()
        .find(|r| r.id == id)
        .ok_or("that request is not on the list")?;
    if r.checks.is_empty() || !r.checks.iter().all(|c| c.ok) {
        return Err("every check must pass first: press Check it".into());
    }
    if now().saturating_sub(r.checked_at) > 24 * 3600 {
        return Err("the checks are more than a day old: press Check it again".into());
    }
    r.state = "approved".into();
    r.approved_at = now();
    let out = r.clone();
    write(file, &list)?;
    Ok(out)
}

/// Removes a request, or approved tech when no mission's card uses it any more (the new-tech path in reverse).
pub fn remove(file: &Path, id: &str, used_by: &[String]) -> Result<(), String> {
    if !used_by.is_empty() {
        return Err(format!(
            "still used by {}; take it off their stacks first",
            used_by.join(", ")
        ));
    }
    let mut list = read(file);
    let n = list.len();
    list.retain(|r| r.id != id);
    if list.len() == n {
        return Err("that request is not on the list".into());
    }
    write(file, &list)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_built_in_page_reads_and_matches_the_stack_catalogue() {
        let pages = builtin();
        assert_eq!(pages.len(), PAGES.len());
        for p in &pages {
            assert!(
                !p.name.is_empty() && !p.licence.is_empty() && !p.body.is_empty(),
                "{} is missing a field",
                p.id
            );
            assert!(
                crate::stack::in_catalogue(&p.id),
                "{} has a page but is not in stack::CATALOGUE",
                p.id
            );
        }
        for (id, _) in crate::stack::CATALOGUE {
            assert!(
                pages.iter().any(|p| p.id == id),
                "{id} is in the catalogue but has no page"
            );
        }
    }

    #[test]
    fn new_tech_needs_every_check_then_approval_and_leaves_in_reverse() {
        let d = std::env::temp_dir().join(format!("hs-tech-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("m/docs")).unwrap();
        let f = d.join("tech/requests.json");
        assert!(ask(&f, "Node.js", "npm", "node", "1.0.0", "MIT", "x", "m1")
            .unwrap_err()
            .contains("already in the catalogue"));
        assert!(ask(&f, "Express", "pip", "express", "4.19.2", "MIT", "x", "m1").is_err());
        assert!(ask(&f, "Express", "npm", "express; rm", "4.19.2", "MIT", "x", "m1").is_err());
        let r = ask(
            &f,
            "Express",
            "npm",
            "express",
            "4.19.2",
            "MIT",
            "A small web server",
            "m1",
        )
        .unwrap();
        assert!(
            parse("---\r\nid: x\r\nname: X\r\n---\r\nbody\r\n", "built in").is_some(),
            "CRLF pages read too"
        );
        assert_eq!(r.id, "express");
        // No threat model row yet: the check fails and approval is refused.
        let c = run_checks(&r, &d.join("m"), Ok(vec![]));
        assert!(!c.iter().all(|x| x.ok));
        save_checks(&f, "express", c).unwrap();
        assert!(approve(&f, "express").is_err());
        fs::write(d.join("m/docs/THREAT-MODEL.md"), "| Express | binds 127.0.0.1 |").unwrap();
        // A known advisory also blocks it.
        assert!(!run_checks(&r, &d.join("m"), Ok(vec!["GHSA-x".into()]))
            .iter()
            .all(|x| x.ok));
        save_checks(&f, "express", run_checks(&r, &d.join("m"), Ok(vec![]))).unwrap();
        approve(&f, "express").unwrap();
        assert_eq!(approved_ids(&f), vec!["express".to_string()]);
        assert!(remove(&f, "express", &["m1".into()]).is_err());
        remove(&f, "express", &[]).unwrap();
        assert!(approved_ids(&f).is_empty());
        let _ = fs::remove_dir_all(&d);
    }
}

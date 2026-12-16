//! The Security tab's scans. Three scans, all read only:
//!
//! 1. Itself: the bundled kit file for file against its manifest, an installed live kit against the owner's signature,
//!    Samantha's speech files against their compiled-in hashes, and whether the settings file reads.
//! 2. Its open source: every package version the app is built from (the Rust crates in Cargo.lock, the npm packages of
//!    the speech engine, three.js) asked of OSV (https://api.osv.dev, the open source vulnerability database run by
//!    Google; ecosystems `crates.io` and `npm`, per the OSV schema). Only names and versions are sent.
//! 3. Its runs: every file the harness writes in the workspace's projects (`.harness/` folders) for well-known key
//!    shapes and, while the vault is open, for any key value from the vault. A finding names the file and line and the
//!    kind of key, never the text.
//!
//! Each scan's totals are kept (the last 60) for the tab's charts.
//! Flow: a scan runs the self checks, asks OSV about every package version, and looks for keys in run logs; the report
//!   is saved with totals history for the Security charts.
//! Works with: lib.rs (security_scan, security_view), manifest.rs, install.rs, ui/app-security.js (the Security tab).

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// What the open source scan checks: the Rust lock file, the speech pins and three.js, compiled in, and the OSV
/// addresses it asks.
const CARGO_LOCK: &str = include_str!("../Cargo.lock");
const SPEECH_PINS: &str = include_str!("../speech-pins.json");
const THREE_VENDOR: &str = include_str!("../../ui/vendor/three/VENDOR.json");
const OSV_BATCH: &str = "https://api.osv.dev/v1/querybatch";
const OSV_VULN: &str = "https://api.osv.dev/v1/vulns/";
/// Answers read from OSV are capped.
const MAX_BODY: usize = 8 << 20;
/// At most this many advisories are looked up for their details in one scan.
const DETAILS_MAX: usize = 60;
/// Files read by the runs scan, and the largest one read.
const RUN_FILES_MAX: usize = 4000;
const RUN_FILE_BYTES: u64 = 4 << 20;
pub const HISTORY_KEEP: usize = 60;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Pkg {
    pub eco: String,
    pub name: String,
    pub version: String,
    pub from: String,
}

/// Everything the app is built from that OSV knows, deduplicated.
pub fn inventory() -> Vec<Pkg> {
    let mut out = Vec::new();
    // Cargo.lock: crates from the registry (the app's own crate has no source line)
    for block in CARGO_LOCK.split("[[package]]").skip(1) {
        let field = |k: &str| {
            block.lines().find_map(|l| {
                l.strip_prefix(&format!("{k} = \""))
                    .and_then(|r| r.strip_suffix('"'))
                    .map(String::from)
            })
        };
        if let (Some(name), Some(version), Some(src)) = (field("name"), field("version"), field("source")) {
            if src.starts_with("registry+") {
                out.push(Pkg {
                    eco: "crates.io".into(),
                    name,
                    version,
                    from: "the app (Rust)".into(),
                });
            }
        }
    }
    // speech engine npm packages, from their pinned registry addresses
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(SPEECH_PINS) {
        for s in v.get("sources").and_then(|s| s.as_array()).into_iter().flatten() {
            if let Some(url) = s.get("url").and_then(|u| u.as_str()) {
                if let Some(p) = npm_of(url) {
                    out.push(Pkg {
                        from: "speech engine".into(),
                        ..p
                    });
                }
            }
        }
    }
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(THREE_VENDOR) {
        if let (Some(n), Some(ver)) = (
            v.get("name").and_then(|x| x.as_str()),
            v.get("version").and_then(|x| x.as_str()),
        ) {
            out.push(Pkg {
                eco: "npm".into(),
                name: n.into(),
                version: ver.into(),
                from: "3D views".into(),
            });
        }
    }
    out.sort();
    out.dedup_by(|a, b| a.eco == b.eco && a.name == b.name && a.version == b.version);
    out
}

/// `https://registry.npmjs.org/<name>/-/<base>-<version>.tgz` (scoped names `@s/n` too).
fn npm_of(url: &str) -> Option<Pkg> {
    let rest = url.strip_prefix("https://registry.npmjs.org/")?;
    let (name, file) = rest.split_once("/-/")?;
    let base = name.rsplit('/').next()?;
    let version = file.strip_prefix(base)?.strip_prefix('-')?.strip_suffix(".tgz")?;
    if version.is_empty() || !version.chars().next()?.is_ascii_digit() {
        return None;
    }
    Some(Pkg {
        eco: "npm".into(),
        name: name.into(),
        version: version.into(),
        from: String::new(),
    })
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Advisory {
    pub id: String,
    pub eco: String,
    pub name: String,
    pub version: String,
    pub from: String,
    pub severity: String,
    pub summary: String,
    pub fixed: Option<String>,
}

/// The HTTPS client used to ask OSV about packages, with fixed time limits.
fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("DreamSuite-Harness-Studio")
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| format!("cannot start the open source check: {e}"))
}

/// Reads an answer's JSON up to a size cap, so a huge reply cannot fill memory.
async fn read_capped(mut res: reqwest::Response) -> Result<serde_json::Value, String> {
    if !res.status().is_success() {
        return Err(format!("OSV answered {}", res.status().as_u16()));
    }
    let mut body = Vec::new();
    while let Some(c) = res.chunk().await.map_err(|e| format!("OSV's answer broke off: {e}"))? {
        if body.len() + c.len() > MAX_BODY {
            return Err("OSV's answer is too large".into());
        }
        body.extend_from_slice(&c);
    }
    serde_json::from_slice(&body).map_err(|_| "OSV's answer is not JSON".to_string())
}

/// Asks OSV about every package; returns the advisories that affect these exact versions.
pub async fn osv(pkgs: &[Pkg]) -> Result<Vec<Advisory>, String> {
    let client = client()?;
    let mut hits: Vec<(String, Pkg)> = Vec::new();
    for chunk in pkgs.chunks(500) {
        let queries: Vec<_> = chunk
            .iter()
            .map(|p| serde_json::json!({ "package": { "ecosystem": p.eco, "name": p.name }, "version": p.version }))
            .collect();
        let res = client
            .post(OSV_BATCH)
            .header("content-type", "application/json")
            .body(serde_json::json!({ "queries": queries }).to_string())
            .send()
            .await
            .map_err(|e| format!("cannot reach OSV: {e}"))?;
        let v = read_capped(res).await?;
        let results = v
            .get("results")
            .and_then(|r| r.as_array())
            .ok_or("OSV's answer has no results")?;
        if results.len() != chunk.len() {
            return Err("OSV answered a different number of results".into());
        }
        for (p, r) in chunk.iter().zip(results) {
            for id in r
                .get("vulns")
                .and_then(|x| x.as_array())
                .into_iter()
                .flatten()
                .filter_map(|x| x.get("id").and_then(|i| i.as_str()))
            {
                if valid_id(id) {
                    hits.push((id.to_string(), p.clone()));
                }
            }
        }
    }
    let mut out = Vec::new();
    for (i, (id, p)) in hits.into_iter().enumerate() {
        let (mut severity, mut summary, mut fixed) = ("unknown".to_string(), String::new(), None);
        if i < DETAILS_MAX {
            if let Ok(res) = client.get(format!("{OSV_VULN}{id}")).send().await {
                if let Ok(d) = read_capped(res).await {
                    (severity, summary, fixed) = details(&d, &p.name);
                }
            }
        }
        out.push(Advisory {
            id,
            eco: p.eco,
            name: p.name,
            version: p.version,
            from: p.from,
            severity,
            summary,
            fixed,
        });
    }
    Ok(out)
}

/// OSV ids are letters, digits and dashes (GHSA-..., RUSTSEC-..., CVE-...): anything else is not used in an address.
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
}

/// Severity from the advisory's database record (GitHub's LOW, MODERATE, HIGH, CRITICAL), its summary, and the first
/// version that fixes it.
fn details(d: &serde_json::Value, name: &str) -> (String, String, Option<String>) {
    let sev = d
        .pointer("/database_specific/severity")
        .and_then(|s| s.as_str())
        .map(|s| s.to_lowercase())
        .map(|s| if s == "moderate" { "medium".to_string() } else { s })
        .filter(|s| ["low", "medium", "high", "critical"].contains(&s.as_str()))
        .unwrap_or_else(|| {
            if d.pointer("/database_specific/informational").is_some() {
                "info".into()
            } else {
                "unknown".into()
            }
        });
    let summary: String = d
        .get("summary")
        .and_then(|s| s.as_str())
        .unwrap_or("")
        .chars()
        .take(200)
        .collect();
    let fixed = d
        .get("affected")
        .and_then(|a| a.as_array())
        .into_iter()
        .flatten()
        .filter(|a| a.pointer("/package/name").and_then(|n| n.as_str()) == Some(name))
        .flat_map(|a| a.get("ranges").and_then(|r| r.as_array()).cloned().unwrap_or_default())
        .flat_map(|r| r.get("events").and_then(|e| e.as_array()).cloned().unwrap_or_default())
        .find_map(|e| e.get("fixed").and_then(|f| f.as_str()).map(String::from));
    (sev, summary, fixed)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Check {
    pub name: String,
    pub ok: bool,
    pub detail: String,
    pub files: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct RunHit {
    pub project: String,
    pub file: String,
    pub line: u64,
    pub kind: String,
}

/// Key shapes looked for in run output: (kind, prefix, length of the rest, characters allowed in the rest).
const SHAPES: [(&str, &str, usize); 7] = [
    ("GitHub token", "ghp_", 36),
    ("GitHub token", "gho_", 36),
    ("GitHub token", "ghs_", 36),
    ("GitHub fine-grained token", "github_pat_", 60),
    ("AWS access key", "AKIA", 16),
    ("Google API key", "AIza", 35),
    ("Slack token", "xoxb-", 20),
];

/// True when the rest of a possible key looks like that kind of key, to cut false finds.
fn rest_ok(kind: &str, b: &[u8]) -> bool {
    if kind == "AWS access key" {
        b.iter().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
    } else {
        b.iter().all(|c| c.is_ascii_alphanumeric() || *c == b'_' || *c == b'-')
    }
}

/// The kinds of key found in one line (never the text itself).
pub fn shapes_in(line: &str, secrets: &[(String, String)]) -> Vec<String> {
    let mut out = Vec::new();
    let b = line.as_bytes();
    for (kind, pre, n) in SHAPES {
        let mut from = 0;
        while let Some(i) = line[from..].find(pre) {
            let s = from + i + pre.len();
            if s + n <= b.len() && rest_ok(kind, &b[s..s + n]) {
                out.push(kind.to_string());
                break;
            }
            from = from + i + pre.len();
        }
    }
    if pem_private_header(line) {
        out.push("Private key".into());
    }
    for (name, value) in secrets {
        if value.len() >= 8 && line.contains(value.as_str()) {
            out.push(format!("Vault key {name}"));
        }
    }
    out.sort();
    out.dedup();
    out
}

/// True when the line holds a real PEM private key header: `-----BEGIN `, words of capitals (RSA, EC, OPENSSH,
/// ENCRYPTED, PGP...), then `PRIVATE KEY-----` or `PRIVATE KEY BLOCK-----`. A pattern written to FIND such headers,
/// like the kit's own `-----BEGIN (RSA |EC )?PRIVATE KEY-----`, is not one. Every real header still matches, PGP blocks
/// now too.
fn pem_private_header(line: &str) -> bool {
    let mut from = 0;
    while let Some(i) = line[from..].find("-----BEGIN ") {
        let s = from + i + "-----BEGIN ".len();
        if let Some(j) = line[s..].find("PRIVATE KEY") {
            let words = &line[s..s + j];
            let after = &line[s + j + "PRIVATE KEY".len()..];
            if words.bytes().all(|c| c.is_ascii_uppercase() || c == b' ')
                && (after.starts_with("-----") || after.starts_with(" BLOCK-----"))
            {
                return true;
            }
        }
        from = s;
    }
    false
}

/// Scans every project's `.harness/` folder under `projects`. Returns (files read, findings).
pub fn scan_runs(projects: &Path, secrets: &[(String, String)]) -> (u64, Vec<RunHit>) {
    let mut files = 0u64;
    let mut hits = Vec::new();
    let Ok(rd) = std::fs::read_dir(projects) else {
        return (0, hits);
    };
    for p in rd.flatten() {
        let Ok(ft) = p.file_type() else { continue };
        if !ft.is_dir() {
            continue;
        }
        let project = p.file_name().to_string_lossy().to_string();
        let root = p.path().join(".harness");
        let mut stack = vec![root.clone()];
        while let Some(d) = stack.pop() {
            let Ok(rd) = std::fs::read_dir(&d) else { continue };
            for e in rd.flatten() {
                if files as usize >= RUN_FILES_MAX {
                    return (files, hits);
                }
                let Ok(ft) = e.file_type() else { continue };
                if ft.is_symlink() {
                    continue;
                }
                if ft.is_dir() {
                    stack.push(e.path());
                    continue;
                }
                if !ft.is_file() || e.metadata().map(|m| m.len() > RUN_FILE_BYTES).unwrap_or(true) {
                    continue;
                }
                let Ok(bytes) = std::fs::read(e.path()) else { continue };
                files += 1;
                let text = String::from_utf8_lossy(&bytes);
                let rel = e
                    .path()
                    .strip_prefix(&root)
                    .map(|r| r.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_default();
                for (n, line) in text.lines().enumerate() {
                    for kind in shapes_in(line, secrets) {
                        hits.push(RunHit {
                            project: project.clone(),
                            file: format!(".harness/{rel}"),
                            line: n as u64 + 1,
                            kind,
                        });
                    }
                }
            }
        }
    }
    (files, hits)
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Totals {
    pub at: u64,
    pub self_ok: u32,
    pub self_bad: u32,
    pub packages: u32,
    pub advisories: u32,
    pub critical: u32,
    pub high: u32,
    pub medium: u32,
    pub low: u32,
    pub other: u32,
    pub run_files: u64,
    pub run_hits: u32,
    pub osv_error: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Report {
    pub totals: Totals,
    pub checks: Vec<Check>,
    pub packages: Vec<Pkg>,
    pub advisories: Vec<Advisory>,
    pub osv_error: Option<String>,
    pub runs: Vec<RunHit>,
    pub vault_checked: bool,
}

/// Adds up a scan's findings into the totals the charts show.
pub fn totals(
    at: u64,
    checks: &[Check],
    pkgs: usize,
    adv: &[Advisory],
    osv_error: bool,
    run_files: u64,
    runs: usize,
) -> Totals {
    let count = |s: &str| adv.iter().filter(|a| a.severity == s).count() as u32;
    let (critical, high, medium, low) = (count("critical"), count("high"), count("medium"), count("low"));
    Totals {
        at,
        self_ok: checks.iter().filter(|c| c.ok).count() as u32,
        self_bad: checks.iter().filter(|c| !c.ok).count() as u32,
        packages: pkgs as u32,
        advisories: adv.len() as u32,
        critical,
        high,
        medium,
        low,
        other: adv.len() as u32 - critical - high - medium - low,
        run_files,
        run_hits: runs as u32,
        osv_error,
    }
}

#[derive(Serialize, Deserialize, Default)]
pub struct Store {
    pub last: Option<Report>,
    pub history: Vec<Totals>,
}

/// Reads the saved scan history, or an empty one.
pub fn read_store(f: &Path) -> Store {
    std::fs::read_to_string(f)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

/// Saves a scan report and its totals in the history, keeping it bounded.
pub fn save(f: &Path, report: Report) -> Result<(), String> {
    let mut s = read_store(f);
    s.history.push(report.totals.clone());
    while s.history.len() > HISTORY_KEEP {
        s.history.remove(0);
    }
    s.last = Some(report);
    let tmp: PathBuf = f.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec(&s).map_err(|e| e.to_string())?)
        .map_err(|e| format!("cannot save the scan: {e}"))?;
    std::fs::rename(&tmp, f).map_err(|e| format!("cannot save the scan: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_inventory_has_the_rust_crates_the_speech_packages_and_three() {
        let inv = inventory();
        assert!(inv.iter().filter(|p| p.eco == "crates.io").count() > 100);
        assert!(inv.iter().any(|p| p.eco == "crates.io" && p.name == "tauri"));
        assert!(
            !inv.iter().any(|p| p.name == "dreamsuite-hs"),
            "the app's own crate is not asked about"
        );
        assert!(inv.iter().any(|p| p.eco == "npm" && p.name == "onnxruntime-node"));
        assert!(inv
            .iter()
            .any(|p| p.eco == "npm" && p.name == "three" && p.version == "0.187.0"));
    }

    #[test]
    fn npm_addresses_read_as_name_and_version() {
        let p = npm_of("https://registry.npmjs.org/phonemizer/-/phonemizer-1.2.1.tgz").unwrap();
        assert_eq!((p.name.as_str(), p.version.as_str()), ("phonemizer", "1.2.1"));
        let s = npm_of("https://registry.npmjs.org/@scope/pkg/-/pkg-2.0.0.tgz").unwrap();
        assert_eq!((s.name.as_str(), s.version.as_str()), ("@scope/pkg", "2.0.0"));
        assert!(npm_of("https://github.com/x/y/releases/download/a/b.onnx").is_none());
    }

    #[test]
    fn only_plain_advisory_ids_are_used_in_an_address() {
        assert!(valid_id("GHSA-xxxx-yyyy-zzzz") && valid_id("RUSTSEC-2024-0001"));
        assert!(!valid_id("../x") && !valid_id("a/b") && !valid_id("a?b") && !valid_id(""));
    }

    #[test]
    fn severity_summary_and_fix_come_from_the_record() {
        let d = serde_json::json!({ "summary": "bad thing", "database_specific": { "severity": "MODERATE" },
            "affected": [{ "package": { "name": "foo" }, "ranges": [{ "events": [{ "introduced": "0" }, { "fixed": "1.2.3" }] }] }] });
        assert_eq!(
            details(&d, "foo"),
            ("medium".into(), "bad thing".into(), Some("1.2.3".into()))
        );
        assert_eq!(details(&serde_json::json!({}), "foo").0, "unknown");
    }

    #[test]
    fn key_shapes_and_vault_values_are_found_without_their_text() {
        let tok = format!("ghp_{}", "a".repeat(36));
        assert_eq!(
            shapes_in(&format!("token={tok} end"), &[]),
            vec!["GitHub token".to_string()]
        );
        assert!(shapes_in("ghp_short", &[]).is_empty());
        assert_eq!(
            shapes_in("x AKIAABCDEFGHIJKLMNOP y", &[]),
            vec!["AWS access key".to_string()]
        );
        assert!(shapes_in("AKIAabcdefghijklmnop", &[]).is_empty());
        assert_eq!(
            shapes_in("-----BEGIN OPENSSH PRIVATE KEY-----", &[]),
            vec!["Private key".to_string()]
        );
        for h in [
            "-----BEGIN PRIVATE KEY-----",
            "-----BEGIN RSA PRIVATE KEY-----",
            "x -----BEGIN ENCRYPTED PRIVATE KEY----- y",
            "-----BEGIN PGP PRIVATE KEY BLOCK-----",
        ] {
            assert_eq!(shapes_in(h, &[]), vec!["Private key".to_string()], "{h}");
        }
        // The kit's own finder pattern is not a key (it once held up the first push of a new project).
        assert!(shapes_in(
            "  ['a private key', new RegExp('-----BEGIN (RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----')],",
            &[]
        )
        .is_empty());
        assert!(shapes_in("-----BEGIN PUBLIC KEY-----", &[]).is_empty());
        let v = vec![("RENDER_KEY".to_string(), "s3cret-value-123".to_string())];
        assert_eq!(
            shapes_in("log: s3cret-value-123", &v),
            vec!["Vault key RENDER_KEY".to_string()]
        );
        assert!(shapes_in("nothing here", &v).is_empty());
    }

    #[test]
    fn the_runs_scan_reads_only_harness_folders_and_reports_place_not_text() {
        let d = std::env::temp_dir().join(format!("ds-sec-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join("p1/.harness/runs")).unwrap();
        std::fs::write(
            d.join("p1/.harness/runs/a.log"),
            format!("ok\nkey ghp_{}\n", "b".repeat(36)),
        )
        .unwrap();
        std::fs::write(d.join("p1/notes.txt"), format!("ghp_{}", "c".repeat(36))).unwrap();
        let (files, hits) = scan_runs(&d, &[]);
        assert_eq!(files, 1);
        assert_eq!(hits.len(), 1);
        assert_eq!(
            (hits[0].project.as_str(), hits[0].file.as_str(), hits[0].line),
            ("p1", ".harness/runs/a.log", 2)
        );
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn totals_count_by_severity_and_history_is_capped() {
        let a = |s: &str| Advisory {
            id: "X".into(),
            eco: "npm".into(),
            name: "n".into(),
            version: "1".into(),
            from: String::new(),
            severity: s.into(),
            summary: String::new(),
            fixed: None,
        };
        let t = totals(1, &[], 10, &[a("high"), a("high"), a("unknown")], false, 3, 0);
        assert_eq!((t.high, t.other, t.advisories), (2, 1, 3));
        let d = std::env::temp_dir().join(format!("ds-secstore-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let f = d.join("security.json");
        for _ in 0..(HISTORY_KEEP + 5) {
            save(&f, Report::default()).unwrap();
        }
        assert_eq!(read_store(&f).history.len(), HISTORY_KEEP);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// The kit a new project gets must never hold its own first push: no line of any kit file may look like a key to
    /// the push scan.
    #[test]
    fn the_bundled_kit_holds_nothing_the_push_scan_calls_a_key() {
        fn walk(d: &std::path::Path, hits: &mut Vec<String>) {
            for e in std::fs::read_dir(d).unwrap().flatten() {
                let p = e.path();
                if p.is_dir() {
                    walk(&p, hits);
                    continue;
                }
                let Ok(text) = std::fs::read_to_string(&p) else {
                    continue;
                };
                for (n, line) in text.lines().enumerate() {
                    let found = super::shapes_in(line, &[]);
                    if !found.is_empty() {
                        hits.push(format!("{}:{} {:?}", p.display(), n + 1, found));
                    }
                }
            }
        }
        let mut hits = Vec::new();
        walk(
            &std::path::Path::new(crate::SRC_TAURI).join("..").join("kit"),
            &mut hits,
        );
        assert!(hits.is_empty(), "kit lines the push scan would hold: {hits:?}");
    }
}

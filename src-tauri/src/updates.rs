//! Updates.
//!
//! Three things can be newer than what is installed: the app itself, Amazing3D (public repository
//! GoliathRulz/Amazing3D) and the rules package (public repository GoliathRulz/Reactive_Harness_Engineering). The
//! sources are fixed here; the window only asks "is anything newer?" and gets back versions and a page to read. Only
//! plain release tags count (`vX.Y.Z`); a tag that is older than or equal to what is installed is never offered.
//!
//! What is checked before anything downloaded is used (install comes in its own change):
//! every file must be in the release's `SHA256SUMS` and match it, nothing extra, and (once the owner's key is set)
//! `SHA256SUMS` itself must carry a minisign signature from that key.
//! Flow: check asks the GitHub API for each fixed source's newest plain vX.Y.Z tag, compares it with what is installed
//! and with Later choices, and returns the items the banner shows; install.rs does the install.
//! Works with: lib.rs (updates_check and friends), install.rs, ui/app-machine.js (the updates banner).

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::path::Path;

/// What can be updated. The repository and its page are fixed per id.
pub struct Source {
    pub id: &'static str,
    pub name: &'static str,
    pub repo: &'static str,
    /// "releases": the newest release (prereleases included, the app's builds are prereleases).
    /// "tags": the newest plain version tag.
    pub kind: &'static str,
}

/// The three fixed public repositories the app checks for updates.
pub const SOURCES: [Source; 3] = [
    Source {
        id: "app",
        name: "DreamSuite Harness Studio",
        repo: "GoliathRulz/DreamSuite_HS",
        kind: "releases",
    },
    Source {
        id: "amazing3d",
        name: "Amazing3D",
        repo: "GoliathRulz/Amazing3D",
        kind: "tags",
    },
    Source {
        id: "rules",
        name: "Rules package (RHE)",
        repo: "GoliathRulz/Reactive_Harness_Engineering",
        kind: "tags",
    },
];

/// Finds one of the fixed update sources by its id.
pub fn source(id: &str) -> Option<&'static Source> {
    SOURCES.iter().find(|s| s.id == id)
}

/// A version as three numbers. Anything else (pre-release words, four parts, app-vX tags) is not a version here.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Version(pub u64, pub u64, pub u64);

impl Version {
    /// Reads a plain X.Y.Z or vX.Y.Z version, refusing anything else.
    pub fn parse(text: &str) -> Option<Version> {
        let t = text.trim();
        let t = t.strip_prefix('v').unwrap_or(t);
        let parts: Vec<&str> = t.split('.').collect();
        if parts.len() != 3 {
            return None;
        }
        let mut n = [0u64; 3];
        for (i, p) in parts.iter().enumerate() {
            if p.is_empty() || p.len() > 9 || !p.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            if p.len() > 1 && p.starts_with('0') {
                return None;
            }
            n[i] = p.parse().ok()?;
        }
        Some(Version(n[0], n[1], n[2]))
    }
}

impl std::fmt::Display for Version {
    /// Writes the version as X.Y.Z.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}.{}.{}", self.0, self.1, self.2)
    }
}

/// The newest tag that is a plain version (`vX.Y.Z`); other tags are ignored.
pub fn newest(tags: &[String]) -> Option<Version> {
    tags.iter()
        .filter(|t| t.starts_with('v'))
        .filter_map(|t| Version::parse(t))
        .max()
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Item {
    pub id: String,
    pub name: String,
    pub installed: Option<String>,
    pub latest: Option<String>,
    /// True only when `latest` is newer than `installed` (or nothing is installed yet and a version is out).
    pub newer: bool,
    /// The user chose Later for exactly this version: the banner stays quiet until a newer one comes out.
    pub deferred: bool,
    /// Set when the check could not be made (offline, rate limit); the item is then left out of the banner.
    pub error: Option<String>,
    /// A security release is out for what is installed: shown as Required, with no Later.
    pub required: bool,
    /// Why it is required, in plain words (the advisory or release that says so).
    pub why: Option<String>,
    /// How it updates: "install" (signed content), "app" (the app's signed updater, which also brings Node) or
    /// "rust" (rustup update stable).
    pub action: &'static str,
    /// Where the newest version was read, named on the Help page's sources list.
    pub source: &'static str,
}

/// Builds one banner item from what is installed, the latest version and any Later choice.
pub fn item(
    src: &Source,
    installed: Option<Version>,
    latest: Option<Version>,
    deferred: Option<&str>,
    error: Option<String>,
) -> Item {
    let newer = match (installed, latest) {
        (Some(i), Some(l)) => l > i,
        (None, Some(_)) => true,
        _ => false,
    };
    let latest_s = latest.map(|v| v.to_string());
    let deferred = newer
        && latest_s.is_some()
        && deferred
            .and_then(Version::parse)
            .map(|d| Some(d) >= latest)
            .unwrap_or(false);
    let action = if src.id == "app" { "app" } else { "install" };
    Item {
        id: src.id.into(),
        name: src.name.into(),
        installed: installed.map(|v| v.to_string()),
        latest: latest_s,
        newer,
        deferred,
        error,
        required: false,
        why: None,
        action,
        source: "GitHub releases",
    }
}

/// The page that says what a version holds. Built here from the fixed repository, never taken from the window.
pub fn page(src: &Source, version: &str) -> Option<String> {
    let v = Version::parse(version)?;
    Some(match src.kind {
        "releases" => format!("https://github.com/{}/releases/tag/v{}", src.repo, v),
        _ => format!("https://github.com/{}/tree/v{}", src.repo, v),
    })
}

/// Reads a `SHA256SUMS` file (`<64 hex>  <path>` per line, as `sha256sum` writes it; `*` binary marker allowed).
/// Refused: a path that is absolute, has `..`, a backslash, or is listed twice.
#[cfg_attr(not(test), allow(dead_code))] // used by install (next change)
pub fn parse_sums(text: &str) -> Result<BTreeMap<String, String>, String> {
    let mut out = BTreeMap::new();
    for (n, line) in text.lines().enumerate() {
        if line.trim().is_empty() {
            continue;
        }
        let (hash, rest) = line.split_at(
            line.find(' ')
                .ok_or_else(|| format!("SHA256SUMS line {} has no path", n + 1))?,
        );
        let path = rest.trim_start_matches(' ').trim_start_matches('*');
        if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(format!("SHA256SUMS line {} has no SHA-256", n + 1));
        }
        let path = path.strip_prefix("./").unwrap_or(path);
        if path.is_empty()
            || path.starts_with('/')
            || path.contains('\\')
            || path.split('/').any(|p| p == ".." || p.is_empty())
        {
            return Err(format!("SHA256SUMS line {} names an unsafe path", n + 1));
        }
        if out.insert(path.to_string(), hash.to_ascii_lowercase()).is_some() {
            return Err(format!("SHA256SUMS lists {path} twice"));
        }
    }
    if out.is_empty() {
        return Err("SHA256SUMS is empty".into());
    }
    Ok(out)
}

/// Checks a downloaded folder against its `SHA256SUMS`: every file listed and matching, none missing, no links,
/// nothing extra (the `SHA256SUMS` file itself and `.sig` beside it excepted).
#[cfg_attr(not(test), allow(dead_code))]
pub fn verify_tree(root: &Path, sums: &BTreeMap<String, String>) -> Result<usize, String> {
    let mut seen = 0usize;
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in std::fs::read_dir(&dir).map_err(|e| format!("cannot read {}: {e}", dir.display()))? {
            let entry = entry.map_err(|e| e.to_string())?;
            let ft = entry.file_type().map_err(|e| e.to_string())?;
            let path = entry.path();
            let rel = path
                .strip_prefix(root)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            if ft.is_symlink() {
                return Err(format!("{rel} is a link"));
            }
            if ft.is_dir() {
                stack.push(path);
                continue;
            }
            if rel == "SHA256SUMS" || rel == "SHA256SUMS.sig" {
                continue;
            }
            let want = sums.get(&rel).ok_or_else(|| format!("{rel} is not in SHA256SUMS"))?;
            let bytes = std::fs::read(&path).map_err(|e| format!("cannot read {rel}: {e}"))?;
            if hex::encode(Sha256::digest(&bytes)) != *want {
                return Err(format!("{rel} does not match SHA256SUMS"));
            }
            seen += 1;
        }
    }
    if seen != sums.len() {
        return Err(format!("{} listed file(s) are missing", sums.len() - seen));
    }
    Ok(seen)
}

/// The owner's public update key (minisign key id 0DD73B131FEE3564), base64 as `tauri signer generate` prints it.
/// Its secret half lives only in GitHub secrets and on the owner's machine. Were this empty, nothing would install.
pub const UPDATE_PUBKEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDBERDczQjEzMUZFRTM1NjQKUldSa05lNGZFenZYRFFvVGlkRkYwZEFIRTVxOUdmNExBVzFFZ3hydWVPT09wTlhrWkQrUk1lNFYK";

/// Checks a minisign signature (base64 text as `tauri signer sign` writes it) over `data` with a base64 public key.
#[cfg_attr(not(test), allow(dead_code))]
pub fn verify_sig(data: &[u8], sig_b64: &str, pubkey_b64: &str) -> Result<(), String> {
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD;
    if pubkey_b64.trim().is_empty() {
        return Err("the update signing key is not set yet".into());
    }
    let pk_text = String::from_utf8(
        b64.decode(pubkey_b64.trim())
            .map_err(|_| "the update key is not base64")?,
    )
    .map_err(|_| "the update key is not text")?;
    let sig_text = String::from_utf8(b64.decode(sig_b64.trim()).map_err(|_| "the signature is not base64")?)
        .map_err(|_| "the signature is not text")?;
    let pk = minisign_verify::PublicKey::decode(&pk_text).map_err(|e| format!("the update key cannot be read: {e}"))?;
    let sig =
        minisign_verify::Signature::decode(&sig_text).map_err(|e| format!("the signature cannot be read: {e}"))?;
    pk.verify(data, &sig, false)
        .map_err(|_| "the signature does not match the owner's key".to_string())
}

/// Largest answer read from GitHub for a check.
const MAX_BODY: usize = 2 << 20;

/// Calls a fixed GitHub API address and returns its JSON, with a size cap.
pub async fn get_json(client: &reqwest::Client, url: &str) -> Result<serde_json::Value, String> {
    let body = get_bytes(client, url, "GitHub").await?;
    serde_json::from_slice(&body).map_err(|_| "GitHub's answer is not JSON".to_string())
}

/// Calls a fixed HTTPS address and returns its body, with a size cap; `who` names the site in errors.
pub async fn get_bytes(client: &reqwest::Client, url: &str, who: &str) -> Result<Vec<u8>, String> {
    let mut res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("cannot reach {who}: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("{who} answered {}", res.status().as_u16()));
    }
    let mut body: Vec<u8> = Vec::new();
    while let Some(chunk) = res
        .chunk()
        .await
        .map_err(|e| format!("{who}'s answer broke off: {e}"))?
    {
        if body.len() + chunk.len() > MAX_BODY {
            return Err(format!("{who}'s answer is too large"));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

/// The version tags a source has published: tag names for "tags", release tags for "releases" (drafts left out).
async fn published(client: &reqwest::Client, src: &Source) -> Result<Vec<String>, String> {
    let url = match src.kind {
        "releases" => format!("https://api.github.com/repos/{}/releases?per_page=30", src.repo),
        _ => format!("https://api.github.com/repos/{}/tags?per_page=100", src.repo),
    };
    let v = get_json(client, &url).await?;
    let list = v.as_array().ok_or("GitHub's answer is not a list")?;
    let key = if src.kind == "releases" { "tag_name" } else { "name" };
    Ok(list
        .iter()
        .filter(|r| !r.get("draft").and_then(|d| d.as_bool()).unwrap_or(false))
        .filter_map(|r| r.get(key).and_then(|t| t.as_str()).map(String::from))
        .collect())
}

/// The HTTPS client used for update checks, with fixed time limits.
pub fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("DreamSuite-Harness-Studio")
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("cannot start the update check: {e}"))
}

/// Folds a new check into the last one: a source whose new check failed (offline, GitHub's rate limit) keeps what the
/// last good check found, with the failure noted, so a passing hiccup never turns a waiting update into "up to date".
/// Whatever is installed is still checked against its signature and every file first.
pub fn merge(old: &[Item], new: Vec<Item>) -> Vec<Item> {
    new.into_iter()
        .map(|n| {
            match (
                &n.error,
                old.iter()
                    .find(|o| o.id == n.id && o.error.is_none() && o.latest.is_some()),
            ) {
                (Some(e), Some(o)) => Item {
                    error: Some(e.clone()),
                    ..o.clone()
                },
                _ => n,
            }
        })
        .collect()
}

/// Checks every source. `installed` and `deferred` are by id.
pub async fn check(
    installed: &BTreeMap<&str, Option<Version>>,
    deferred: &BTreeMap<String, String>,
) -> Result<Vec<Item>, String> {
    let client = client()?;
    let mut out = Vec::new();
    for src in SOURCES.iter() {
        let have = installed.get(src.id).copied().flatten();
        let d = deferred.get(src.id).map(String::as_str);
        out.push(match published(&client, src).await {
            Ok(tags) => item(src, have, newest(&tags), d, None),
            Err(e) => item(src, have, None, d, Some(e)),
        });
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn versions_are_three_plain_numbers() {
        assert_eq!(Version::parse("v1.0.0"), Some(Version(1, 0, 0)));
        assert_eq!(Version::parse("0.1.15"), Some(Version(0, 1, 15)));
        for bad in [
            "v1.0",
            "v1.0.0-rc1",
            "1.0.0.0",
            "app-v1.0.0",
            "v01.0.0",
            "",
            "v1..0",
            "v+1.0.0",
        ] {
            assert_eq!(Version::parse(bad), None, "{bad}");
        }
        assert!(Version(0, 1, 15) > Version(0, 1, 9));
    }

    #[test]
    fn newest_takes_only_plain_tags() {
        assert_eq!(
            newest(&s(&["v1.0.0", "app-v9.0.0", "v1.0.1", "v2.0.0-beta", "nightly"])),
            Some(Version(1, 0, 1))
        );
        assert_eq!(newest(&s(&["app-v1.0.0"])), None);
    }

    #[test]
    fn a_failed_check_keeps_the_last_good_answer() {
        let a = &SOURCES[1];
        let good = item(a, Some(Version(1, 19, 0)), Some(Version(1, 24, 1)), None, None);
        let bad = item(
            a,
            Some(Version(1, 19, 0)),
            None,
            None,
            Some("GitHub answered 403".into()),
        );
        let m = merge(std::slice::from_ref(&good), vec![bad.clone()]);
        assert!(m[0].newer && m[0].latest.as_deref() == Some("1.24.1") && m[0].error.is_some());
        assert!(
            !merge(&[], vec![bad])[0].newer,
            "with nothing good before, a failure offers nothing"
        );
    }

    #[test]
    fn only_newer_is_offered_and_later_holds_until_the_next() {
        let a = source("amazing3d").unwrap();
        assert!(!item(a, Some(Version(1, 0, 0)), Some(Version(1, 0, 0)), None, None).newer);
        assert!(
            !item(a, Some(Version(1, 0, 1)), Some(Version(1, 0, 0)), None, None).newer,
            "never offers a downgrade"
        );
        let up = item(a, Some(Version(1, 0, 0)), Some(Version(1, 0, 1)), None, None);
        assert!(up.newer && !up.deferred);
        assert!(item(a, Some(Version(1, 0, 0)), Some(Version(1, 0, 1)), Some("1.0.1"), None).deferred);
        assert!(
            !item(a, Some(Version(1, 0, 0)), Some(Version(1, 1, 0)), Some("1.0.1"), None).deferred,
            "a newer one asks again"
        );
        assert!(item(source("rules").unwrap(), None, Some(Version(1, 4, 0)), None, None).newer);
    }

    #[test]
    fn pages_come_from_the_fixed_repository() {
        assert_eq!(
            page(source("app").unwrap(), "0.1.15").unwrap(),
            "https://github.com/GoliathRulz/DreamSuite_HS/releases/tag/v0.1.15"
        );
        assert_eq!(
            page(source("amazing3d").unwrap(), "v1.0.1").unwrap(),
            "https://github.com/GoliathRulz/Amazing3D/tree/v1.0.1"
        );
        assert!(page(source("rules").unwrap(), "../evil").is_none());
    }

    #[test]
    fn sums_refuse_unsafe_paths_and_doubles() {
        let h = "a".repeat(64);
        let ok = parse_sums(&format!("{h}  amazing3d/rules.json\n{h} *LICENSE\n")).unwrap();
        assert_eq!(ok.len(), 2);
        for bad in ["../x", "/etc/passwd", "a\\b", "a//b", "./"] {
            assert!(parse_sums(&format!("{h}  {bad}\n")).is_err(), "{bad}");
        }
        assert!(parse_sums(&format!("{h}  a\n{h}  a\n")).is_err());
        assert!(parse_sums("abc  a\n").is_err());
        assert!(parse_sums("").is_err());
    }

    #[test]
    fn tree_must_match_exactly() {
        let dir = std::env::temp_dir().join(format!("ds-upd-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("a")).unwrap();
        std::fs::write(dir.join("a/x.txt"), b"hello").unwrap();
        std::fs::write(dir.join("SHA256SUMS"), b"ignored").unwrap();
        let good = hex::encode(Sha256::digest(b"hello"));
        let mut sums = parse_sums(&format!("{good}  a/x.txt\n")).unwrap();
        assert_eq!(verify_tree(&dir, &sums).unwrap(), 1);
        std::fs::write(dir.join("extra"), b"x").unwrap();
        assert!(verify_tree(&dir, &sums).unwrap_err().contains("not in SHA256SUMS"));
        std::fs::remove_file(dir.join("extra")).unwrap();
        sums.insert("a/missing".into(), good.clone());
        assert!(verify_tree(&dir, &sums).unwrap_err().contains("missing"));
        sums.remove("a/missing");
        std::fs::write(dir.join("a/x.txt"), b"changed").unwrap();
        assert!(verify_tree(&dir, &sums).unwrap_err().contains("does not match"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn no_key_means_nothing_verifies() {
        assert!(verify_sig(b"x", "", "").unwrap_err().contains("not set"));
        assert!(verify_sig(b"x", "!!!", "also-not-base64!!").is_err());
    }
    #[test]
    fn the_app_updater_uses_the_same_key_and_one_fixed_address() {
        let c: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(
            c.pointer("/plugins/updater/pubkey").and_then(|v| v.as_str()),
            Some(UPDATE_PUBKEY)
        );
        let ends = c
            .pointer("/plugins/updater/endpoints")
            .and_then(|v| v.as_array())
            .unwrap();
        assert_eq!(ends.len(), 1);
        assert_eq!(
            ends[0].as_str(),
            Some("https://github.com/GoliathRulz/DreamSuite_HS/releases/download/updater/latest.json")
        );
        assert_eq!(
            c.pointer("/bundle/createUpdaterArtifacts").and_then(|v| v.as_bool()),
            Some(true)
        );
    }
    #[test]
    fn the_owner_key_is_set_and_reads() {
        use base64::Engine;
        let text = String::from_utf8(base64::engine::general_purpose::STANDARD.decode(UPDATE_PUBKEY).unwrap()).unwrap();
        assert!(text.contains("minisign public key: 0DD73B131FEE3564"));
        assert!(minisign_verify::PublicKey::decode(&text).is_ok());
        // A good signature made by the throwaway test key (below) is refused under the owner's key.
        let sig = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVSM0V4TnVBNXhqVGp6SWtJZUJmdyt3SzZNSVBpQW9SNjBZTDNia215QTFnT1N0dG9lMHEwc0tTcVhIazg0K3gyVDIwNXpUYk5RVUdWcDVobWN5TDR2Y3AvUU4ybFJGN0FrPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk2OTk1MzkyCWZpbGU6ZGF0YS50eHQKTTRaNDQ1VDRxcUFQY0E0Z01MNHdXRVRnZnd6NkpjZlRMY1VGMnYwVmhrdlBJKzY0Mko1TUVXQWV3ekJvSWpLeU56dW95UTZWLzkzZEVLY0k3dy8rQXc9PQo=";
        assert!(verify_sig(b"hello sums\n", sig, UPDATE_PUBKEY).is_err());
    }
    #[test]
    fn a_real_tauri_signature_verifies_and_a_changed_file_does_not() {
        // A throwaway key made for this test only (`tauri signer generate`, then `tauri signer sign`); its secret half
        // was deleted. Never the owner's key.
        let pk = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDRFNjM5QzAzNkUxMzEzNzcKUldSM0V4TnVBNXhqVGljZVZranJOdnVjenZ1TW1MaDNuVkNmUTNRd1B3N2pac0NhSEs4aDBQbU4K";
        let sig = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVSM0V4TnVBNXhqVGp6SWtJZUJmdyt3SzZNSVBpQW9SNjBZTDNia215QTFnT1N0dG9lMHEwc0tTcVhIazg0K3gyVDIwNXpUYk5RVUdWcDVobWN5TDR2Y3AvUU4ybFJGN0FrPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk2OTk1MzkyCWZpbGU6ZGF0YS50eHQKTTRaNDQ1VDRxcUFQY0E0Z01MNHdXRVRnZnd6NkpjZlRMY1VGMnYwVmhrdlBJKzY0Mko1TUVXQWV3ekJvSWpLeU56dW95UTZWLzkzZEVLY0k3dy8rQXc9PQo=";
        assert!(verify_sig(b"hello sums\n", sig, pk).is_ok());
        assert!(verify_sig(b"hello sums!\n", sig, pk)
            .unwrap_err()
            .contains("does not match"));
    }
}

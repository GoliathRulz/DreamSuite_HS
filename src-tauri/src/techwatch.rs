//! TECH WATCH (the sources must be "credible open source listings that are documented in the help section").
//!
//! Beside the app, Amazing3D and the rules (updates.rs), two included technologies are watched:
//! - Node.js, bundled with the app (pinned in tools/fetch-node.mjs). Source: nodejs.org's own release list
//!   (https://nodejs.org/dist/index.json), which marks each security release with `"security": true`. A newer release
//!   in the same major line is offered; if any newer one is a security release, it is Required. Node comes with the
//!   app, so the fix is an app update (and, until a build carries it, the item says so).
//! - Rust and Cargo, once installed with the bundled rustup. Source: the Rust project's stable channel manifest
//!   (https://static.rust-lang.org/dist/channel-rust-stable.toml, the file rustup itself reads), its `[pkg.rust]`
//!   version. Offered with an Update button (`rustup update stable`).
//!
//! Security advisories for the app's own packages come from OSV.dev (security.rs).
//!
//! Flow: lib.rs updates_check and the 6-hourly self-patch call items and add them to the Updates list.
//! Works with: updates.rs (Item, Version, get_bytes, client), lib.rs, ui/app.js (the Updates card), ui/help.html.

use crate::updates::{Item, Version};

/// The Node.js version the app bundles, read from the one place it is pinned (tools/fetch-node.mjs).
pub fn node_bundled() -> Option<Version> {
    let text = include_str!("../../tools/fetch-node.mjs");
    let at = text.find("NODE_VERSION = '")? + "NODE_VERSION = '".len();
    Version::parse(&text[at..at + text[at..].find('\'')?])
}

/// Reads nodejs.org's release list: the newest release in `have`'s major line, and the newest security release
/// newer than `have` in that line, if any.
pub fn node_from_index(index: &serde_json::Value, have: Version) -> (Option<Version>, Option<Version>) {
    let mut newest: Option<Version> = None;
    let mut security: Option<Version> = None;
    for r in index.as_array().into_iter().flatten() {
        let Some(v) = r.get("version").and_then(|v| v.as_str()).and_then(Version::parse) else {
            continue;
        };
        if v.0 != have.0 {
            continue;
        }
        if newest.map(|n| v > n).unwrap_or(true) {
            newest = Some(v);
        }
        if v > have
            && r.get("security").and_then(|s| s.as_bool()).unwrap_or(false)
            && security.map(|s| v > s).unwrap_or(true)
        {
            security = Some(v);
        }
    }
    (newest, security)
}

/// The Node.js item for the Updates list.
pub fn node_item(have: Version, newest: Option<Version>, security: Option<Version>, error: Option<String>) -> Item {
    let newer = newest.map(|n| n > have).unwrap_or(false);
    Item {
        id: "node".into(),
        name: "Node.js (bundled)".into(),
        installed: Some(have.to_string()),
        latest: newest.map(|v| v.to_string()),
        newer,
        deferred: false,
        error,
        required: security.is_some(),
        why: security.map(|s| format!("Node.js {s} is a security release")),
        action: "app",
        source: "nodejs.org release list",
    }
}

/// Reads the version from `cargo --version`.
pub fn cargo_semver(line: &str) -> Option<Version> {
    line.split_whitespace().nth(1).and_then(Version::parse)
}

/// The stable Rust version in the channel manifest: the `version` line under `[pkg.rust]` ("1.100.1 (hash date)").
pub fn rust_from_channel(toml: &str) -> Option<Version> {
    let mut lines = toml.lines().skip_while(|l| l.trim() != "[pkg.rust]").skip(1);
    lines
        .find_map(|l| l.trim().strip_prefix("version = \""))
        .and_then(|v| v.split_whitespace().next())
        .and_then(|v| Version::parse(v.trim_end_matches('"')))
}

/// The Rust and Cargo item, when Rust is installed.
pub fn rust_item(have: Version, latest: Option<Version>, error: Option<String>) -> Item {
    Item {
        id: "rust".into(),
        name: "Rust and Cargo".into(),
        installed: Some(have.to_string()),
        latest: latest.map(|v| v.to_string()),
        newer: latest.map(|l| l > have).unwrap_or(false),
        deferred: false,
        error,
        required: false,
        why: None,
        action: "rust",
        source: "Rust's stable channel (static.rust-lang.org)",
    }
}

/// Checks the watched technologies (fixed addresses, HTTPS, size capped) and returns their items.
pub async fn items(cargo: Option<String>) -> Vec<Item> {
    let mut out = Vec::new();
    let Ok(client) = crate::updates::client() else {
        return out;
    };
    if let Some(have) = node_bundled() {
        out.push(
            match crate::updates::get_bytes(&client, "https://nodejs.org/dist/index.json", "nodejs.org")
                .await
                .and_then(|b| {
                    serde_json::from_slice::<serde_json::Value>(&b)
                        .map_err(|_| "nodejs.org's answer is not JSON".to_string())
                }) {
                Ok(index) => {
                    let (n, s) = node_from_index(&index, have);
                    node_item(have, n, s, None)
                }
                Err(e) => node_item(have, None, None, Some(e)),
            },
        );
    }
    if let Some(have) = cargo.as_deref().and_then(cargo_semver) {
        out.push(
            match crate::updates::get_bytes(
                &client,
                "https://static.rust-lang.org/dist/channel-rust-stable.toml",
                "static.rust-lang.org",
            )
            .await
            {
                Ok(b) => rust_item(have, rust_from_channel(&String::from_utf8_lossy(&b)), None),
                Err(e) => rust_item(have, None, Some(e)),
            },
        );
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundled_node_is_read_from_its_pin() {
        let v = node_bundled().expect("NODE_VERSION in tools/fetch-node.mjs");
        assert!(v.0 >= 20);
    }

    #[test]
    fn a_newer_security_release_in_the_line_is_required() {
        let idx = serde_json::json!([
            { "version": "v27.0.0", "security": true },
            { "version": "v26.16.1", "security": false },
            { "version": "v26.16.0", "security": true },
            { "version": "v26.15.0", "security": false },
            { "version": "v26.14.0", "security": true },
        ]);
        let have = Version(26, 15, 0);
        let (n, s) = node_from_index(&idx, have);
        assert_eq!(
            n,
            Some(Version(26, 16, 1)),
            "the newest in the same major line, never a new major"
        );
        assert_eq!(s, Some(Version(26, 16, 0)));
        let i = node_item(have, n, s, None);
        assert!(i.newer && i.required && i.why.unwrap().contains("26.16.0") && i.action == "app");
        let (_, s2) = node_from_index(&idx, Version(26, 16, 0));
        assert_eq!(s2, None, "an older security release is not a reason");
        assert!(!node_item(Version(26, 16, 1), Some(Version(26, 16, 1)), None, None).newer);
    }

    #[test]
    fn rust_is_read_from_cargo_and_offered_when_newer() {
        assert_eq!(
            cargo_semver("cargo 1.92.0 (344c4567c 2026-10-21)"),
            Some(Version(1, 92, 0))
        );
        assert_eq!(cargo_semver("cargo 1.93.0-nightly (x)"), None);
        let toml = "manifest-version = \"2\"\n[pkg.cargo]\nversion = \"0.101.0 (3acc79c0c 2026-11-05)\"\n[pkg.rust]\nversion = \"1.100.1 (20ddd0171 2026-11-25)\"\n";
        assert_eq!(
            rust_from_channel(toml),
            Some(Version(1, 100, 1)),
            "the rust package, not cargo's own number"
        );
        assert_eq!(rust_from_channel("[pkg.cargo]\nversion = \"0.1.0\"\n"), None);
        let i = rust_item(Version(1, 92, 0), Some(Version(1, 93, 0)), None);
        assert!(i.newer && !i.required && i.action == "rust");
    }
}

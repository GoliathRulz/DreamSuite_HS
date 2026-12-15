//! The post-deploy watch (Goliath, 2026-12-14, "Do them all"): after a deploy, the app checks the Mission's live site
//! every 30 seconds for 15 minutes. Three failed checks in a row mark it failing, with a Windows notification and an
//! offer to roll the release back (rollback.rs); a full 15 minutes without that marks it healthy.
//! Flow: lib.rs watch_start (by hand, or after an approved deploy_render) runs `probe` in a loop and `judge`s the
//! probes; each finished watch is appended to the Mission's .dreamsuite/deploy-watch.jsonl.
//! Works with: src-tauri/src/lib.rs (mission_site_set, watch_start, watch_view, watch_stop), src-tauri/src/missions.rs
//! (Card.live_url), src-tauri/src/updates.rs (client: https only, no redirects, 15 s), ui/data.js.
use serde::{Deserialize, Serialize};
use std::path::Path;

/// Seconds between checks.
pub const EVERY: u64 = 30;
/// How long a watch lasts, in seconds.
pub const SPAN: u64 = 15 * 60;
/// Failed checks in a row that mark the site failing.
pub const FAILS: usize = 3;

/// One check of the live site.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Probe { pub at: u64, pub status: u16, pub ms: u64, pub ok: bool, pub note: String }

/// One watch: the site, when it started and ends, its checks and the verdict so far.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Watch { pub mission: String, pub url: String, pub why: String, pub started: u64, pub until: u64, pub probes: Vec<Probe>, pub verdict: String }

/// Checks a live site address the owner typed: https only, a real host name (no user name, no IP address, no
/// localhost), at most 300 characters. Returns it tidied.
pub fn url_ok(s: &str) -> Result<String, String> {
    let s = s.trim();
    let bad = || "Type the live site's full address, starting with https:// (for example https://my-game.onrender.com).".to_string();
    if s.len() > 300 || s.chars().any(|c| c.is_control() || c.is_whitespace()) { return Err(bad()); }
    let u = reqwest::Url::parse(s).map_err(|_| bad())?;
    if u.scheme() != "https" || !u.username().is_empty() || u.password().is_some() { return Err(bad()); }
    let d = u.host_str().unwrap_or("").to_ascii_lowercase();
    let ip = d.trim_start_matches('[').trim_end_matches(']').parse::<std::net::IpAddr>().is_ok();
    if ip || !d.contains('.') || d == "localhost" || d.ends_with(".localhost") || d.ends_with(".local") || d.ends_with(".internal") || d.ends_with(".lan") {
        return Err("Use the site's public name, not an IP address or a name on this network.".into());
    }
    Ok(u.to_string())
}

/// What a watch says now: failing after FAILS failed checks in a row, healthy once the span has passed, else watching.
pub fn judge(probes: &[Probe], now: u64, until: u64) -> &'static str {
    if probes.len() >= FAILS && probes[probes.len() - FAILS..].iter().all(|p| !p.ok) { return "failing"; }
    if now >= until { return if probes.iter().any(|p| p.ok) { "healthy" } else { "failing" }; }
    "watching"
}

/// One check: a GET of the site. Any answer from 200 to 399 counts as up; anything else, or no answer, is a fail.
pub async fn probe(client: &reqwest::Client, url: &str, now: u64) -> Probe {
    let t = std::time::Instant::now();
    match client.get(url).send().await {
        Ok(r) => { let st = r.status().as_u16(); let ok = (200..400).contains(&st); Probe { at: now, status: st, ms: t.elapsed().as_millis() as u64, ok, note: if ok { String::new() } else { format!("answered {st}") } } }
        Err(e) => Probe { at: now, status: 0, ms: t.elapsed().as_millis() as u64, ok: false, note: if e.is_timeout() { "no answer in 15 s".into() } else { "could not connect".into() } },
    }
}

/// Appends a finished watch to the Mission's record (one line each, never a rewrite), refusing a planted link.
pub fn record(dir: &Path, w: &Watch) -> Result<(), String> {
    use std::io::Write;
    let p = crate::under_no_link(dir, &[".dreamsuite", "deploy-watch.jsonl"])?;
    if let Some(parent) = p.parent() { std::fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    let line = serde_json::to_string(w).map_err(|e| e.to_string())?;
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(p).map_err(|e| format!("cannot keep the watch record: {e}"))?;
    writeln!(f, "{line}").map_err(|e| e.to_string())
}

/// The Mission's last finished watches, newest first (at most 10).
pub fn recent(dir: &Path) -> Vec<Watch> {
    let t = std::fs::read_to_string(dir.join(".dreamsuite").join("deploy-watch.jsonl")).unwrap_or_default();
    t.lines().rev().take(10).filter_map(|l| serde_json::from_str(l).ok()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Only a public https address is taken.
    #[test]
    fn only_a_public_https_site_is_watched() {
        assert_eq!(url_ok(" https://my-game.onrender.com ").unwrap(), "https://my-game.onrender.com/");
        assert!(url_ok("https://shadowsofthecorn.com/play?x=1").is_ok());
        for bad in ["http://a.com", "https://u:p@a.com", "https://127.0.0.1", "https://[::1]/", "https://localhost", "https://printer.local", "https://intranet", "ftp://a.com", "https://a .com", "javascript:alert(1)"] {
            assert!(url_ok(bad).is_err(), "{bad}");
        }
    }

    /// Three fails in a row fail it; a full span with an answer passes it; otherwise it keeps watching.
    #[test]
    fn three_fails_in_a_row_fail_the_watch() {
        let p = |ok: bool| Probe { at: 0, status: if ok { 200 } else { 502 }, ms: 1, ok, note: String::new() };
        assert_eq!(judge(&[p(true), p(false), p(false)], 10, 100), "watching");
        assert_eq!(judge(&[p(true), p(false), p(false), p(false)], 10, 100), "failing");
        assert_eq!(judge(&[p(false), p(true), p(false), p(false)], 100, 100), "healthy");
        assert_eq!(judge(&[p(false)], 100, 100), "failing");
        assert_eq!(judge(&[], 5, 100), "watching");
    }

    /// A finished watch is appended and read back newest first; a planted link is refused.
    #[test]
    fn watches_are_kept_one_line_each() {
        let d = std::env::temp_dir().join(format!("hs-watch-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        for v in ["healthy", "failing"] { record(&d, &Watch { mission: "m".into(), verdict: v.into(), ..Default::default() }).unwrap(); }
        let r = recent(&d);
        assert_eq!(r.iter().map(|w| w.verdict.as_str()).collect::<Vec<_>>(), vec!["failing", "healthy"]);
        #[cfg(unix)]
        {
            let e = d.join("e"); std::fs::create_dir_all(e.join("x")).unwrap();
            std::os::unix::fs::symlink(e.join("x"), e.join(".dreamsuite")).unwrap();
            assert!(record(&e, &Watch::default()).is_err());
        }
        let _ = std::fs::remove_dir_all(&d);
    }
}

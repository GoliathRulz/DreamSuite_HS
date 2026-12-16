//! The post-deploy watch: after a deploy, the app checks the Mission's live site every 30 seconds for 15 minutes. Three
//! failed checks in a row mark it failing, with a Windows notification and an offer to roll the release back
//! (rollback.rs); a full 15 minutes without that marks it healthy.
//! Flow: lib.rs watch_start (by hand, or after an approved deploy_render) runs `probe` in a loop and `judge`s the
//! probes; each finished watch is appended to the Mission's .dreamsuite/deploy-watch.jsonl.
//! Also the web Admin check: `web_origin`, `dns_light` and `web_check` tell the owner, one light each, whether their
//! DreamSuite web address is found, has working HTTPS and answers DreamSuite's health check.
//! Works with: src-tauri/src/lib.rs (mission_site_set, watch_start, watch_view, watch_stop, web_site_check),
//! src-tauri/src/missions.rs (Card.live_url), src-tauri/src/updates.rs (client: https only, no redirects, 15 s),
//! ui/data.js, ui/webhelp.js.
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
pub struct Probe {
    pub at: u64,
    pub status: u16,
    pub ms: u64,
    pub ok: bool,
    pub note: String,
}

/// One watch: the site, when it started and ends, its checks and the verdict so far.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Watch {
    pub mission: String,
    pub url: String,
    pub why: String,
    pub started: u64,
    pub until: u64,
    pub probes: Vec<Probe>,
    pub verdict: String,
}

/// Checks a live site address the owner typed: https only, a real host name (no user name, no IP address, no
/// localhost), at most 300 characters. Returns it tidied.
pub fn url_ok(s: &str) -> Result<String, String> {
    let s = s.trim();
    let bad = || {
        "Type the live site's full address, starting with https:// (for example https://my-game.onrender.com)."
            .to_string()
    };
    if s.len() > 300 || s.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(bad());
    }
    let u = reqwest::Url::parse(s).map_err(|_| bad())?;
    if u.scheme() != "https" || !u.username().is_empty() || u.password().is_some() {
        return Err(bad());
    }
    let d = u.host_str().unwrap_or("").to_ascii_lowercase();
    let ip = d
        .trim_start_matches('[')
        .trim_end_matches(']')
        .parse::<std::net::IpAddr>()
        .is_ok();
    if ip
        || !d.contains('.')
        || d == "localhost"
        || d.ends_with(".localhost")
        || d.ends_with(".local")
        || d.ends_with(".internal")
        || d.ends_with(".lan")
    {
        return Err("Use the site's public name, not an IP address or a name on this network.".into());
    }
    Ok(u.to_string())
}

/// One light of the web Admin check: what was checked, whether it passed and one plain sentence.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Light {
    pub what: String,
    pub ok: bool,
    pub say: String,
}

/// The web Admin's address as DREAMSUITE_ORIGIN wants it: https, a public name, no path, query or port other than
/// 443. Returns it as `https://name`.
pub fn web_origin(s: &str) -> Result<String, String> {
    let s = s.trim().trim_end_matches('/');
    let u = reqwest::Url::parse(&url_ok(s)?).map_err(|e| e.to_string())?;
    if u.path() != "/" || u.query().is_some() || u.fragment().is_some() || u.port().is_some() {
        return Err("Type only the address, with no path after it: for example https://admin.example.com".into());
    }
    Ok(format!("https://{}", u.host_str().unwrap_or("").to_ascii_lowercase()))
}

/// True for an address that is not on the public internet (this PC, a home or office network, link-local, shared
/// carrier space, unique-local IPv6, unspecified). A web Admin that resolves to one is refused before any request.
pub fn private_ip(ip: &std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(a) => {
            let o = a.octets();
            a.is_private()
                || a.is_loopback()
                || a.is_link_local()
                || a.is_unspecified()
                || a.is_broadcast()
                || (o[0] == 100 && (64..128).contains(&o[1]))
        }
        std::net::IpAddr::V6(a) => {
            let s = a.segments();
            if let Some(v4) = a.to_ipv4_mapped() {
                return private_ip(&std::net::IpAddr::V4(v4));
            }
            a.is_loopback() || a.is_unspecified() || (s[0] & 0xfe00) == 0xfc00 || (s[0] & 0xffc0) == 0xfe80
        }
    }
}

/// The first light: the name was found (DNS), and points only at public addresses.
pub fn dns_light(host: &str, found: &Result<Vec<std::net::IpAddr>, String>) -> Light {
    let what = "The name is found on the internet".to_string();
    match found {
        Err(_) => Light { what, ok: false, say: format!("{host} is not found yet. Check the DNS record at your domain company (a CNAME named after the part before your domain, pointing at your Render address). New records can take a few minutes, sometimes hours.") },
        Ok(a) if a.is_empty() => Light { what, ok: false, say: format!("{host} has no address yet. Check the DNS record at your domain company.") },
        Ok(a) if a.iter().any(private_ip) => Light { what, ok: false, say: format!("{host} points at a private address, not the internet. DreamSuite does not check it there; fix the DNS record.") },
        Ok(a) => Light { what, ok: true, say: format!("Found ({} address{}).", a.len(), if a.len() == 1 { "" } else { "es" }) },
    }
}

/// The last two lights: HTTPS works with a valid certificate, and the health check says DreamSuite is running. Reads
/// at most 4 KB of the answer and keeps nothing of it.
pub async fn web_check(client: &reqwest::Client, origin: &str) -> Vec<Light> {
    let tls = "HTTPS works, with a valid certificate".to_string();
    let health = "DreamSuite answers its health check".to_string();
    let mut r = match client.get(format!("{origin}/healthz")).send().await {
        Ok(r) => r,
        Err(e) => {
            let say = if e.is_timeout() {
                "No answer in 15 seconds. If you just deployed, wait for Render to say Live, then check again."
                    .to_string()
            } else {
                "No HTTPS answer yet. Right after a domain is added, Render needs a few minutes to issue its certificate; press Verify beside the domain in Render, then check again.".to_string()
            };
            return vec![
                Light {
                    what: tls,
                    ok: false,
                    say,
                },
                Light {
                    what: health,
                    ok: false,
                    say: "Waits for HTTPS.".into(),
                },
            ];
        }
    };
    let st = r.status().as_u16();
    let mut body = Vec::new();
    while body.len() < 4096 {
        match r.chunk().await {
            Ok(Some(c)) => body.extend_from_slice(&c),
            _ => break,
        }
    }
    body.truncate(4096);
    let ok = st == 200
        && serde_json::from_slice::<serde_json::Value>(&body)
            .ok()
            .and_then(|v| v.get("ok").and_then(|b| b.as_bool()))
            == Some(true);
    let say = if ok {
        "Running.".to_string()
    } else if (300..400).contains(&st) {
        format!("It answered with a redirect ({st}). Use the address DreamSuite is served at, exactly.")
    } else if st == 404 {
        "Something answers, but not DreamSuite (no health check there). Check that the domain is added to the DreamSuite service in Render.".to_string()
    } else if st >= 500 {
        format!("The server answered {st}: DreamSuite is not running. Open the service's Logs in Render; a line names the setting to fix.")
    } else {
        format!("It answered {st}, not DreamSuite's health check.")
    };
    vec![
        Light {
            what: tls,
            ok: true,
            say: "Working.".into(),
        },
        Light { what: health, ok, say },
    ]
}

/// What a watch says now: failing after FAILS failed checks in a row, healthy once the span has passed, else watching.
pub fn judge(probes: &[Probe], now: u64, until: u64) -> &'static str {
    if probes.len() >= FAILS && probes[probes.len() - FAILS..].iter().all(|p| !p.ok) {
        return "failing";
    }
    if now >= until {
        return if probes.iter().any(|p| p.ok) {
            "healthy"
        } else {
            "failing"
        };
    }
    "watching"
}

/// One check: a GET of the site. Any answer from 200 to 399 counts as up; anything else, or no answer, is a fail.
pub async fn probe(client: &reqwest::Client, url: &str, now: u64) -> Probe {
    let t = std::time::Instant::now();
    match client.get(url).send().await {
        Ok(r) => {
            let st = r.status().as_u16();
            let ok = (200..400).contains(&st);
            Probe {
                at: now,
                status: st,
                ms: t.elapsed().as_millis() as u64,
                ok,
                note: if ok { String::new() } else { format!("answered {st}") },
            }
        }
        Err(e) => Probe {
            at: now,
            status: 0,
            ms: t.elapsed().as_millis() as u64,
            ok: false,
            note: if e.is_timeout() {
                "no answer in 15 s".into()
            } else {
                "could not connect".into()
            },
        },
    }
}

/// Appends a finished watch to the Mission's record (one line each, never a rewrite), refusing a planted link.
pub fn record(dir: &Path, w: &Watch) -> Result<(), String> {
    use std::io::Write;
    let p = crate::under_no_link(dir, &[".dreamsuite", "deploy-watch.jsonl"])?;
    if let Some(parent) = p.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let line = serde_json::to_string(w).map_err(|e| e.to_string())?;
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(p)
        .map_err(|e| format!("cannot keep the watch record: {e}"))?;
    writeln!(f, "{line}").map_err(|e| e.to_string())
}

/// The Mission's last finished watches, newest first (at most 10).
pub fn recent(dir: &Path) -> Vec<Watch> {
    let t = std::fs::read_to_string(dir.join(".dreamsuite").join("deploy-watch.jsonl")).unwrap_or_default();
    t.lines()
        .rev()
        .take(10)
        .filter_map(|l| serde_json::from_str(l).ok())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Only a public https address is taken.
    #[test]
    fn only_a_public_https_site_is_watched() {
        assert_eq!(
            url_ok(" https://my-game.onrender.com ").unwrap(),
            "https://my-game.onrender.com/"
        );
        assert!(url_ok("https://shadowsofthecorn.com/play?x=1").is_ok());
        for bad in [
            "http://a.com",
            "https://u:p@a.com",
            "https://127.0.0.1",
            "https://[::1]/",
            "https://localhost",
            "https://printer.local",
            "https://intranet",
            "ftp://a.com",
            "https://a .com",
            "javascript:alert(1)",
        ] {
            assert!(url_ok(bad).is_err(), "{bad}");
        }
    }

    /// Only a bare https address with a public name is a web Admin address.
    #[test]
    fn a_web_admin_address_is_https_and_a_bare_name() {
        assert_eq!(
            web_origin(" https://Admin.Example.com/ ").unwrap(),
            "https://admin.example.com"
        );
        for bad in [
            "http://admin.example.com",
            "https://admin.example.com/web",
            "https://admin.example.com?x=1",
            "https://admin.example.com:8443",
            "https://10.0.0.5",
            "https://localhost",
        ] {
            assert!(web_origin(bad).is_err(), "{bad}");
        }
    }

    /// Private, loopback, link-local and shared addresses are refused; public ones pass.
    #[test]
    fn private_addresses_are_not_checked() {
        for a in [
            "10.1.2.3",
            "192.168.1.9",
            "172.16.0.1",
            "127.0.0.1",
            "169.254.1.1",
            "100.64.0.1",
            "0.0.0.0",
            "::1",
            "fd00::1",
            "fe80::1",
            "::ffff:192.168.1.1",
        ] {
            assert!(private_ip(&a.parse().unwrap()), "{a}");
        }
        for a in ["216.24.57.1", "8.8.8.8", "2606:4700::1111"] {
            assert!(!private_ip(&a.parse().unwrap()), "{a}");
        }
        let ips = |v: &[&str]| Ok(v.iter().map(|x| x.parse().unwrap()).collect::<Vec<std::net::IpAddr>>());
        assert!(dns_light("a.example.com", &ips(&["216.24.57.1"])).ok);
        assert!(!dns_light("a.example.com", &ips(&["216.24.57.1", "10.0.0.1"])).ok);
        assert!(!dns_light("a.example.com", &ips(&[])).ok);
        assert!(!dns_light("a.example.com", &Err("no".into())).ok);
    }

    /// Three fails in a row fail it; a full span with an answer passes it; otherwise it keeps watching.
    #[test]
    fn three_fails_in_a_row_fail_the_watch() {
        let p = |ok: bool| Probe {
            at: 0,
            status: if ok { 200 } else { 502 },
            ms: 1,
            ok,
            note: String::new(),
        };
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
        for v in ["healthy", "failing"] {
            record(
                &d,
                &Watch {
                    mission: "m".into(),
                    verdict: v.into(),
                    ..Default::default()
                },
            )
            .unwrap();
        }
        let r = recent(&d);
        assert_eq!(
            r.iter().map(|w| w.verdict.as_str()).collect::<Vec<_>>(),
            vec!["failing", "healthy"]
        );
        #[cfg(unix)]
        {
            let e = d.join("e");
            std::fs::create_dir_all(e.join("x")).unwrap();
            std::os::unix::fs::symlink(e.join("x"), e.join(".dreamsuite")).unwrap();
            assert!(record(&e, &Watch::default()).is_err());
        }
        let _ = std::fs::remove_dir_all(&d);
    }
}

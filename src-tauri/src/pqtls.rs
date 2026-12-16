//! POST-QUANTUM HTTPS: every HTTPS call the app makes (reqwest, through rustls) uses AWS-LC, whose first key exchange
//! is X25519MLKEM768, a hybrid of X25519 and ML-KEM-768 (FIPS 203): a recording of the traffic stays safe unless both
//! are broken. setup() pins that provider for the whole process at start, so no other library can swap in one without
//! ML-KEM; check() connects to an address the way the app does and says which key exchange the server agreed to, for
//! the Security screen's Post-quantum check. A server that does not offer ML-KEM gets X25519 alone (said so plainly).
//! Flow: lib.rs run() -> setup() once; the post_quantum_check command -> check(host) on a worker thread.
//! Works with: link.rs (the link's ML-DSA signatures), updates.rs, dataconn.rs and every reqwest client, lib.rs,
//! docs/POST-QUANTUM.md.
use std::io::{Read, Write};
use std::sync::Arc;

/// The name of the hybrid key exchange the app offers first.
pub const HYBRID: &str = "X25519MLKEM768";

/// Pins AWS-LC as this process's TLS provider and says whether its first key exchange is the hybrid one.
pub fn setup() -> bool {
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
    rustls::crypto::CryptoProvider::get_default()
        .and_then(|p| p.kx_groups.first().map(|g| g.name()))
        .is_some_and(|n| n == rustls::NamedGroup::X25519MLKEM768)
}

/// What a check found: the server, the TLS version and the key exchange it agreed to, and whether that is hybrid.
#[derive(Debug, Clone, serde::Serialize)]
pub struct Found {
    pub host: String,
    pub tls: String,
    pub group: String,
    pub hybrid: bool,
}

/// True for a plain host name: lower-case letters, digits, dots and dashes, with a dot, at most 253 characters.
pub fn host_ok(h: &str) -> bool {
    h.len() <= 253
        && h.contains('.')
        && !h.starts_with(['.', '-'])
        && h.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
}

/// Connects to host:443 with the app's own TLS settings and the system's certificate check, finishes the handshake and
/// reports the agreed key exchange. Sends nothing but the handshake and a HEAD request, and reads at most 1 KB.
pub fn check(host: &str) -> Result<Found, String> {
    use rustls_platform_verifier::BuilderVerifierExt;
    if !host_ok(host) {
        return Err("type a host name only, such as admin.example.com".into());
    }
    setup();
    let provider = rustls::crypto::CryptoProvider::get_default()
        .cloned()
        .ok_or("no TLS provider")?;
    let cfg = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|e| e.to_string())?
        .with_platform_verifier()
        .map_err(|e| e.to_string())?
        .with_no_client_auth();
    let name = rustls::pki_types::ServerName::try_from(host.to_string()).map_err(|_| "not a host name".to_string())?;
    let conn = rustls::ClientConnection::new(Arc::new(cfg), name).map_err(|e| e.to_string())?;
    let addr = std::net::ToSocketAddrs::to_socket_addrs(&(host, 443u16))
        .map_err(|_| format!("cannot find {host}"))?
        .next()
        .ok_or(format!("cannot find {host}"))?;
    let sock = std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_secs(10))
        .map_err(|_| format!("cannot reach {host}"))?;
    sock.set_read_timeout(Some(std::time::Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;
    let mut tls = rustls::StreamOwned::new(conn, sock);
    write!(tls, "HEAD / HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n")
        .map_err(|e| format!("the secure connection to {host} failed: {e}"))?;
    let mut buf = [0u8; 1024];
    let _ = tls.read(&mut buf);
    let c = &tls.conn;
    let group = c
        .negotiated_key_exchange_group()
        .map(|g| format!("{:?}", g.name()))
        .ok_or("no key exchange was agreed")?;
    let tls_v = c.protocol_version().map(|v| format!("{v:?}")).unwrap_or_default();
    Ok(Found {
        host: host.to_string(),
        tls: tls_v,
        hybrid: group == HYBRID,
        group,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_app_offers_the_hybrid_key_exchange_first() {
        assert!(
            setup(),
            "AWS-LC with X25519MLKEM768 first is this process's TLS provider"
        );
        let p = rustls::crypto::CryptoProvider::get_default().unwrap();
        assert_eq!(format!("{:?}", p.kx_groups[0].name()), HYBRID);
        assert!(p.kx_groups.iter().any(|g| g.name() == rustls::NamedGroup::X25519));
    }

    #[test]
    fn only_a_plain_host_name_is_checked() {
        assert!(host_ok("admin.dreamsuitehe.com"));
        for bad in [
            "localhost",
            "https://a.example",
            "a.example:8443",
            "A.EXAMPLE",
            "-a.example",
            "a.example/x",
            "",
        ] {
            assert!(!host_ok(bad), "{bad}");
        }
        assert!(check("not a host").is_err());
    }

    /// Run by hand on a computer with a direct connection (not through an inspecting proxy):
    /// cargo test -p dreamsuite-core pqtls::tests::live -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live() {
        for h in ["admin.dreamsuitehe.com", "dreamsuitehe.com", "github.com"] {
            println!("{h}: {:?}", check(h));
        }
    }
}

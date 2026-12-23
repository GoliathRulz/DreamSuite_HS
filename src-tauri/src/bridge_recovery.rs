//! Recover the private app socket without resending an action.
//! Flow: retry discovery and connection only. A failed exchange may already have taken effect.
//! Works with: keyhand_bridge.rs, the per-launch bridge file and MCP link heartbeats.

use super::*;
use std::net::TcpStream;

/// Re-read the current startup token on each attempt, including after a restart.
fn dial(file: &Path) -> Option<(TcpStream, BridgeFile)> {
    let bytes = std::fs::read(file).ok()?;
    let b: BridgeFile = serde_json::from_slice(&bytes).ok()?;
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], b.port));
    let socket = TcpStream::connect_timeout(&addr, Duration::from_millis(400)).ok()?;
    Some((socket, b))
}

/// Never retry a tool once any request bytes might have reached the application.
pub(super) fn send(file: &Path, op: &str, action: &str, agent: &str, wait: impl Fn(Duration)) -> Reply {
    let heartbeat = matches!(op, "link_beat" | "link_close");
    let mut opened = dial(file);
    if op != "link_close" {
        for delay in [150, 350, 750, 1500] {
            if opened.is_some() {
                break;
            }
            wait(Duration::from_millis(delay));
            opened = dial(file);
        }
    }
    let Some((mut socket, b)) = opened else {
        return Reply{ok:false,text:"DreamSuite is unavailable. Open DreamSuite on this PC. The connector will retry automatically. This request was not sent.".into()};
    };
    let exchange = || -> Option<Reply> {
        let timeout = if heartbeat {
            Duration::from_secs(4)
        } else {
            ASK_WAIT + RUN_LIMIT + Duration::from_secs(30)
        };
        socket.set_read_timeout(Some(timeout)).ok()?;
        socket.set_write_timeout(Some(Duration::from_secs(4))).ok()?;
        let q = Req {
            token: b.token,
            op: op.into(),
            action: action.into(),
            agent: agent.into(),
            link: links::link_number(),
        };
        writeln!(socket, "{}", serde_json::to_string(&q).ok()?).ok()?;
        let mut line = String::new();
        BufReader::new(socket.take(1024 * 1024)).read_line(&mut line).ok()?;
        serde_json::from_str(&line).ok()
    };
    exchange().unwrap_or_else(||Reply{ok:false,text:"Connection interrupted. Delivery is uncertain. Check Mission activity before trying again. DreamSuite did not replay the request.".into()})
}

/// Periodic client ping. Only a reply or a fresh client request confirms a responsive pipe.
pub(super) fn probe(sequence: u64) -> serde_json::Value {
    serde_json::json!({"jsonrpc":"2.0","id":format!("ds-health-{sequence}"),"method":"ping"})
}

/// Ignore unrelated replies and old heartbeat responses.
pub(super) fn confirms(msg: &serde_json::Value, sequence: u64) -> bool {
    msg.get("method").and_then(|v| v.as_str()).is_some()
        || (sequence > 0
            && msg.get("id").and_then(|v| v.as_str()) == Some(format!("ds-health-{sequence}").as_str())
            && msg.get("result").is_some_and(|v| v.is_object())
            && msg.get("error").is_none())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::net::TcpListener;

    /// Simulate a reboot between attempts and check the response in both directions.
    #[test]
    fn reconnect_all_clients_without_replaying_work() {
        for (name, id) in [
            ("Claude", "claude"),
            ("Claude Code", "claudecode"),
            ("Codex", "codex"),
            ("Gemini", "gemini"),
            ("Antigravity", "antigravity"),
            ("LM Studio", "lmstudio"),
            ("Custom", "other"),
        ] {
            assert_eq!(links::agent_id(name), id);
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let port = listener.local_addr().unwrap().port();
            let file = std::env::temp_dir().join(format!("ds-recovery-{}-{port}-{id}", std::process::id()));
            let server = std::thread::spawn(move || {
                for op in ["link_beat", "reply", "link_close"] {
                    let (s, _) = listener.accept().unwrap();
                    let mut reader = BufReader::new(s);
                    let mut data = String::new();
                    reader.read_line(&mut data).unwrap();
                    let req: Req = serde_json::from_str(&data).unwrap();
                    assert_eq!(
                        (req.op.as_str(), req.agent.as_str(), req.token.as_str()),
                        (op, name, "new")
                    );
                    if op != "reply" {
                        writeln!(reader.get_mut(), "{}", json!({"ok":true,"text":"ready"})).unwrap();
                    }
                }
            });
            let resume = send(&file, "link_beat", "", name, |_| {
                std::fs::write(&file, json!({"port":port,"token":"new"}).to_string()).unwrap();
            });
            assert!(resume.ok);
            assert_eq!(resume.text, "ready");
            let lost = send(&file, "reply", "sample", name, |_| {
                panic!("must not retry after dispatch")
            });
            assert!(!lost.ok && lost.text.contains("uncertain"));
            assert!(send(&file, "link_close", "", name, |_| panic!("close never reopens")).ok);
            server.join().unwrap();
            std::fs::remove_file(file).unwrap();
        }
    }

    /// A missing app must return in a bounded time without changing configuration.
    #[test]
    fn exhausted_retries_and_late_pongs_do_not_claim_success() {
        let calls = std::cell::Cell::new(0);
        let result = send(Path::new(""), "run", "sample", "Codex", |_| calls.set(calls.get() + 1));
        assert_eq!(calls.get(), 4);
        assert!(!result.ok && result.text.contains("not sent"));
        let answer = json!({"id":probe(2)["id"],"result":{}});
        assert!(confirms(&answer, 2));
        assert!(!confirms(&answer, 3));
        assert!(!confirms(&json!({"id":"ds-health-2","error":{}}), 2));
    }
}

//! The 2FA action record export: every 2FA Auth Code the app asked for (what for, when, taken or refused; never the
//! code) and every agent key action from the audit log, merged by time into one CSV file the owner saves where they
//! choose, with its SHA-256 so a later copy can be checked against it.
//! Flow: vault.rs step_up_as writes 2fa-record.jsonl; keyhand.rs audit writes key-audit.jsonl; lib.rs
//! code_record_export reads both, calls `csv` and saves the file through the OS save window.
//! Works with: src-tauri/src/vault.rs (CODE_RECORD, step_up_as), src-tauri/src/keyhand.rs (audit, Row),
//! src-tauri/src/comms.rs (iso), ui/app-security.js (Security, Export the 2FA record).

/// One CSV cell: quoted, inner quotes doubled, and a leading = + - @ or tab made plain text with a ' so a spreadsheet
/// never runs it as a formula (OWASP CSV injection).
fn cell(s: &str) -> String {
    let s: String = s.chars().filter(|c| !c.is_control()).take(300).collect();
    let s = if s.starts_with(['=', '+', '-', '@']) {
        format!("'{s}")
    } else {
        s
    };
    format!("\"{}\"", s.replace('"', "\"\""))
}

/// Builds the CSV from the two records' lines (JSON one per line; broken lines are left out and counted).
/// Columns: time (UTC), kind, action, result, agent, detail. Oldest first.
pub fn csv(codes: &str, audit: &str) -> (String, usize) {
    let mut rows: Vec<(u64, [String; 5])> = Vec::new();
    let mut bad = 0usize;
    for l in codes.lines().filter(|l| !l.trim().is_empty()) {
        match serde_json::from_str::<serde_json::Value>(l) {
            Ok(v) => rows.push((
                v["at"].as_u64().unwrap_or(0),
                [
                    "2FA Auth Code".into(),
                    v["what"].as_str().unwrap_or("").into(),
                    if v["ok"].as_bool() == Some(true) {
                        "taken".into()
                    } else {
                        "refused".into()
                    },
                    String::new(),
                    String::new(),
                ],
            )),
            Err(_) => bad += 1,
        }
    }
    for l in audit.lines().filter(|l| !l.trim().is_empty()) {
        match serde_json::from_str::<crate::keyhand::Row>(l) {
            Ok(r) => rows.push((
                r.at,
                ["agent key action".into(), r.action, r.outcome, r.agent, r.detail],
            )),
            Err(_) => bad += 1,
        }
    }
    rows.sort_by_key(|r| r.0);
    let mut out = String::from("time_utc,kind,action,result,agent,detail\r\n");
    for (at, f) in rows {
        out.push_str(&cell(&crate::comms::iso(at as i64 * 1000)));
        for x in f.iter() {
            out.push(',');
            out.push_str(&cell(x));
        }
        out.push_str("\r\n");
    }
    (out, bad)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Both records merge oldest first, the code is never in it, and a formula-looking cell is made plain.
    #[test]
    fn the_record_merges_by_time_and_is_safe_in_a_spreadsheet() {
        let codes = "{\"at\":200,\"what\":\"publish_public\",\"ok\":true}\n{\"at\":50,\"what\":\"backup_sheet\",\"ok\":false}\nnot json\n";
        let audit = "{\"at\":100,\"agent\":\"=cmd|calc\",\"action\":\"push_branch\",\"outcome\":\"done\",\"detail\":\"he said \\\"hi\\\"\"}\n";
        let (c, bad) = csv(codes, audit);
        assert_eq!(bad, 1);
        let lines: Vec<&str> = c.split("\r\n").collect();
        assert_eq!(lines[0], "time_utc,kind,action,result,agent,detail");
        assert!(lines[1].contains("backup_sheet") && lines[1].contains("refused"));
        assert!(
            lines[2].contains("push_branch")
                && lines[2].contains("\"'=cmd|calc\"")
                && lines[2].contains("\"he said \"\"hi\"\"\"")
        );
        assert!(lines[3].contains("publish_public") && lines[3].starts_with("\"1970-01-01T00:03:20Z\""));
    }
}

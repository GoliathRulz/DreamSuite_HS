//! Tests for dataconn.rs: the address and name checks, the reading-only rule, the request each service gets, reading
//! each service's answer, stand-in servers on this computer and the per-Mission setting file.
//! Flow: cargo test runs each case against the module's own functions; stand-ins and folders are removed after.
//! Works with: dataconn.rs (the code under test).
use super::*;

fn dbx() -> Conn {
    Conn {
        kind: "databricks".into(),
        host: "dbc-1234abcd-5678.cloud.databricks.com".into(),
        warehouse: "abc123def456".into(),
        database: "main".into(),
        schema: "sales".into(),
        ..Default::default()
    }
}

fn snow() -> Conn {
    Conn {
        kind: "snowflake".into(),
        host: "myorg-acct.snowflakecomputing.com".into(),
        warehouse: "COMPUTE_WH".into(),
        role: "ANALYST_RO".into(),
        database: "SALES".into(),
        schema: "PUBLIC".into(),
    }
}

#[test]
fn the_token_only_goes_to_the_services_own_address() {
    assert!(check(&dbx()).is_ok());
    assert!(check(&snow()).is_ok());
    for host in [
        "evil.example.com",
        "cloud.databricks.com.evil.com",
        ".cloud.databricks.com",
        "a..cloud.databricks.com",
        "x.cloud.databricks.com/path",
        "x.cloud.databricks.com:8443",
        "X.CLOUD.DATABRICKS.COM",
        "user@x.cloud.databricks.com",
    ] {
        assert!(
            check(&Conn {
                host: host.into(),
                ..dbx()
            })
            .is_err(),
            "{host}"
        );
    }
    assert!(check(&Conn {
        host: "adb-123.4.azuredatabricks.net".into(),
        ..dbx()
    })
    .is_ok());
    assert!(check(&Conn {
        host: "acct.snowflakecomputing.com.evil.io".into(),
        ..snow()
    })
    .is_err());
    assert!(
        check(&Conn {
            role: String::new(),
            ..snow()
        })
        .is_err(),
        "Snowflake needs its read-only role"
    );
    assert!(check(&Conn {
        warehouse: "a b".into(),
        ..dbx()
    })
    .is_err());
    assert!(check(&Conn {
        schema: "x;drop".into(),
        ..snow()
    })
    .is_err());
    assert!(check(&Conn {
        kind: "mysql".into(),
        ..dbx()
    })
    .is_err());
    assert_eq!(key_name("snowflake"), Some("SNOWFLAKE_TOKEN"));
    assert_eq!(key_name("other"), None);
}

#[test]
fn only_one_reading_statement_runs() {
    for ok in [
        "SELECT 1",
        "select * from t;",
        "  WITH a AS (SELECT 1) SELECT * FROM a  ",
        "show tables",
        "DESCRIBE TABLE sales.orders",
        "explain select 1",
        "select 'drop table x; delete' as words",
        "select \"update\" from t -- delete everything\n",
        "select /* insert */ 1",
        "select $$ grant all $$",
    ] {
        assert!(read_only(ok).is_ok(), "{ok}");
    }
    assert_eq!(read_only("select 1;").unwrap(), "select 1");
    for bad in [
        "",
        "delete from t",
        "select 1; drop table t",
        "select 1;;",
        "with x as (select 1) insert into t select * from x",
        "update t set a = 1",
        "create table t as select 1",
        "call proc()",
        "use role accountadmin",
        "set x = 1",
        "select 'open",
        "select /* open",
        "copy into @s from t",
        "merge into t using s on 1=1 when matched then delete",
        "select 1\u{0}",
        "grant select on t to role r",
    ] {
        assert!(read_only(bad).is_err(), "{bad}");
    }
    assert!(read_only(&"x".repeat(SQL_MAX + 1)).is_err());
}

#[test]
fn each_service_gets_its_own_request() {
    let (url, b) = request(&dbx(), "select 1");
    assert_eq!(
        url,
        "https://dbc-1234abcd-5678.cloud.databricks.com/api/2.0/sql/statements"
    );
    assert_eq!(b["warehouse_id"], "abc123def456");
    assert_eq!(b["disposition"], "INLINE");
    assert_eq!(b["format"], "JSON_ARRAY");
    assert_eq!(b["on_wait_timeout"], "CANCEL");
    assert_eq!(b["row_limit"], ROWS_MAX);
    assert_eq!(b["catalog"], "main");
    let (url, b) = request(&snow(), "select 1");
    assert_eq!(url, "https://myorg-acct.snowflakecomputing.com/api/v2/statements");
    assert_eq!(b["role"], "ANALYST_RO");
    assert_eq!(b["parameters"]["MULTI_STATEMENT_COUNT"], "1");
    assert_eq!(b["timeout"], WAIT_S);
}

#[test]
fn answers_become_tables_or_plain_errors() {
    let d = serde_json::json!({
        "status": { "state": "SUCCEEDED" },
        "manifest": { "schema": { "columns": [{ "name": "id" }, { "name": "name" }] } },
        "result": { "data_array": [["1", "Ada"], ["2", null]] }
    });
    let t = table("databricks", 200, &d).unwrap();
    assert_eq!(t.columns, vec!["id", "name"]);
    assert_eq!(
        t.rows,
        vec![vec!["1".to_string(), "Ada".into()], vec!["2".into(), String::new()]]
    );
    assert!(!t.cut);
    let failed = serde_json::json!({ "status": { "state": "FAILED", "error": { "message": "no such table" } } });
    assert!(table("databricks", 200, &failed).unwrap_err().contains("no such table"));
    assert!(table(
        "databricks",
        200,
        &serde_json::json!({ "status": { "state": "RUNNING" } })
    )
    .is_err());
    assert!(table("databricks", 403, &serde_json::json!({ "message": "bad token" }))
        .unwrap_err()
        .contains("403"));
    let s = serde_json::json!({
        "resultSetMetaData": { "numRows": 3, "rowType": [{ "name": "N" }] },
        "data": [["1"], ["2"]]
    });
    let t = table("snowflake", 200, &s).unwrap();
    assert_eq!(t.rows.len(), 2);
    assert!(t.cut, "Snowflake said 3 rows, 2 came");
    assert!(table("snowflake", 202, &serde_json::json!({})).is_err());
    assert!(table(
        "snowflake",
        422,
        &serde_json::json!({ "message": "SQL compilation error" })
    )
    .unwrap_err()
    .contains("compilation"));
    let many: Vec<serde_json::Value> = (0..ROWS_MAX + 5).map(|i| serde_json::json!([i.to_string()])).collect();
    let big = serde_json::json!({ "resultSetMetaData": { "rowType": [{ "name": "N" }] }, "data": many });
    let t = table("snowflake", 200, &big).unwrap();
    assert_eq!(t.rows.len(), ROWS_MAX as usize);
    assert!(t.cut);
    let out = text(&t);
    assert!(out.starts_with("N\n0\n1"));
    assert!(out.ends_with("(200 rows, cut: more exist)"));
    let tab = Table {
        columns: vec!["a\tb".into()],
        rows: vec![vec!["x\ny".into()]],
        cut: false,
    };
    assert_eq!(text(&tab), "a b\nx y\n(1 rows)");
}

/// A stand-in for the service on this computer: answers one request with `status` and `answer`, and hands back what
/// it was sent (request line, headers and body) once the test is done.
fn stand_in(status: u16, answer: serde_json::Value) -> (String, std::thread::JoinHandle<String>) {
    use std::io::{Read, Write};
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/q", l.local_addr().unwrap());
    let h = std::thread::spawn(move || {
        let (mut s, _) = l.accept().unwrap();
        let mut got = Vec::new();
        let mut buf = [0u8; 8192];
        loop {
            let n = s.read(&mut buf).unwrap();
            got.extend_from_slice(&buf[..n]);
            let t = String::from_utf8_lossy(&got).to_string();
            if let Some(i) = t.find("\r\n\r\n") {
                let len = t[..i]
                    .lines()
                    .find_map(|x| {
                        x.to_ascii_lowercase()
                            .strip_prefix("content-length: ")
                            .map(|v| v.trim().to_string())
                    })
                    .and_then(|v| v.parse::<usize>().ok())
                    .unwrap_or(0);
                if got.len() >= i + 4 + len {
                    break;
                }
            }
        }
        let body = answer.to_string();
        let _ = write!(
            s,
            "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        String::from_utf8_lossy(&got).to_string()
    });
    (url, h)
}

/// A plain-HTTP client for the stand-in only, never through a proxy.
fn local() -> reqwest::Client {
    reqwest::Client::builder().no_proxy().build().unwrap()
}

#[tokio::test(flavor = "current_thread")]
async fn a_databricks_stand_in_gets_the_documented_request_and_its_rows_come_back() {
    let (url, h) = stand_in(
        200,
        serde_json::json!({
            "statement_id": "01ef", "status": { "state": "SUCCEEDED" },
            "manifest": { "schema": { "columns": [ { "name": "region" }, { "name": "n" } ] }, "truncated": false },
            "result": { "data_array": [["east", "3"], ["west", null]] }
        }),
    );
    let t = run_at(
        &local(),
        &url,
        &dbx(),
        "tok-dbx-123",
        "SELECT region, count(*) AS n FROM t GROUP BY 1",
    )
    .await
    .unwrap();
    assert_eq!(t.columns, vec!["region", "n"]);
    assert_eq!(t.rows, vec![vec!["east", "3"], vec!["west", ""]]);
    let sent = h.join().unwrap();
    assert!(sent.starts_with("POST /q "));
    assert!(sent.to_ascii_lowercase().contains("authorization: bearer tok-dbx-123"));
    let body: serde_json::Value = serde_json::from_str(&sent[sent.find("\r\n\r\n").unwrap() + 4..]).unwrap();
    assert_eq!(body["warehouse_id"], "abc123def456");
    assert_eq!(body["disposition"], "INLINE");
    assert_eq!(body["format"], "JSON_ARRAY");
    assert_eq!(body["on_wait_timeout"], "CANCEL");
    assert_eq!(body["row_limit"], ROWS_MAX);
    assert_eq!(body["catalog"], "main");
}

#[tokio::test(flavor = "current_thread")]
async fn a_snowflake_stand_in_gets_the_token_type_and_role_and_errors_read_plainly() {
    let (url, h) = stand_in(
        200,
        serde_json::json!({
            "resultSetMetaData": { "numRows": 3, "rowType": [ { "name": "ID" } ] },
            "data": [["1"], ["2"]], "code": "090001", "statementHandle": "abc"
        }),
    );
    let t = run_at(&local(), &url, &snow(), "pat-snow-456", "select id from orders")
        .await
        .unwrap();
    assert_eq!(t.rows.len(), 2);
    assert!(t.cut, "3 rows exist and 2 came back");
    let sent = h.join().unwrap().to_ascii_lowercase();
    assert!(sent.contains("x-snowflake-authorization-token-type: programmatic_access_token"));
    assert!(sent.contains("\"role\":\"analyst_ro\""));
    assert!(sent.contains("\"multi_statement_count\":\"1\""));
    // A 422 from the service comes back as its own sentence; a write never leaves the computer.
    let (url, h) = stand_in(422, serde_json::json!({ "message": "SQL compilation error" }));
    let e = run_at(&local(), &url, &snow(), "pat", "select nope").await.unwrap_err();
    assert!(e.contains("422") && e.contains("SQL compilation error"));
    h.join().unwrap();
    let e = run_at(
        &local(),
        "http://127.0.0.1:9/never",
        &snow(),
        "pat",
        "delete from orders",
    )
    .await
    .unwrap_err();
    assert!(!e.contains("cannot reach"), "refused before sending: {e}");
}

#[test]
fn each_missions_setting_is_kept_apart_and_a_bad_one_is_never_saved() {
    let d = std::env::temp_dir().join(format!("ds-dataconn-{}", std::process::id()));
    std::fs::create_dir_all(&d).unwrap();
    save(&d, "m1", Some(&dbx())).unwrap();
    save(&d, "m2", Some(&snow())).unwrap();
    assert_eq!(load(&d, "m1"), Some(dbx()));
    assert_eq!(load(&d, "m2"), Some(snow()));
    let mut bad = dbx();
    bad.host = "evil.example.com".into();
    assert!(save(&d, "m1", Some(&bad)).is_err());
    assert_eq!(load(&d, "m1"), Some(dbx()));
    save(&d, "m1", None).unwrap();
    assert_eq!(load(&d, "m1"), None);
    let text = std::fs::read_to_string(d.join(FILE)).unwrap();
    assert!(!text.to_ascii_lowercase().contains("token"));
    std::fs::remove_dir_all(&d).unwrap();
}

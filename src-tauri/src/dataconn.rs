//! DATA CONNECTIONS: read-only queries from a Mission to its team's Databricks SQL warehouse or Snowflake account,
//! for agents that need to look at real data while they build. The token lives in the PC vault (DATABRICKS_TOKEN or
//! SNOWFLAKE_TOKEN) and only for the call; the address must be the service's own (so a changed setting can never send
//! the token anywhere else); one statement at a time, and only a reading one (SELECT, WITH, SHOW, DESCRIBE, EXPLAIN),
//! checked here before it leaves, with the service's own read-only role as the real wall; at most ROWS_MAX rows and
//! BYTES_MAX bytes come back, with any saved key removed. Databricks: the Statement Execution API
//! (POST /api/2.0/sql/statements). Snowflake: the SQL API (POST /api/v2/statements) with a programmatic access token.
//! Flow: the Mission's data connection setting (kind, host, warehouse, role, catalog or database, schema) -> check()
//! -> read_only(sql) -> run() -> table text for the agent's data_query tool or the app's Connection check.
//! Works with: keyhand.rs (scrub, the vault key), keyhand_bridge.rs (data_query), commands/data.rs,
//! docs/DATA.md, docs/THREAT-MODEL.md.
use serde::{Deserialize, Serialize};

/// The most rows a query returns to the agent.
pub const ROWS_MAX: u32 = 200;
/// The most bytes of results a query returns.
pub const BYTES_MAX: u64 = 1024 * 1024;
/// The longest the service may run a query, in seconds (Databricks waits up to 50 seconds in one call).
pub const WAIT_S: u32 = 30;
/// The largest answer read from the service, in bytes, before it is cut to BYTES_MAX for the agent.
pub const ANSWER_MAX: usize = 16 * 1024 * 1024;
/// The longest statement accepted, in characters.
pub const SQL_MAX: usize = 20_000;

/// One Mission's data connection: which service and where, never the token.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct Conn {
    /// "databricks" or "snowflake".
    pub kind: String,
    /// The workspace or account host, such as dbc-1234.cloud.databricks.com or myorg-acct.snowflakecomputing.com.
    pub host: String,
    /// Databricks: the SQL warehouse id. Snowflake: the warehouse name.
    pub warehouse: String,
    /// Snowflake: the read-only role the token is restricted to. Empty for Databricks.
    #[serde(default)]
    pub role: String,
    /// Databricks: the catalog. Snowflake: the database. May be empty.
    #[serde(default)]
    pub database: String,
    /// The schema. May be empty.
    #[serde(default)]
    pub schema: String,
}

/// The vault key a kind of connection uses.
pub fn key_name(kind: &str) -> Option<&'static str> {
    match kind {
        "databricks" => Some("DATABRICKS_TOKEN"),
        "snowflake" => Some("SNOWFLAKE_TOKEN"),
        _ => None,
    }
}

/// True for a host name made of lower-case letters, digits, dots and dashes, ending in one of the endings given.
fn host_on(host: &str, endings: &[&str]) -> bool {
    host.len() <= 200
        && host
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
        && !host.starts_with(['.', '-'])
        && !host.contains("..")
        && endings.iter().any(|e| host.ends_with(e) && host.len() > e.len())
}

/// True for a Snowflake or Databricks object name: letters, digits, _ and $, 1 to 255 characters.
fn name_ok(s: &str) -> bool {
    !s.is_empty() && s.len() <= 255 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'$')
}

/// Checks a connection setting; the token can only ever go to the service's own address.
pub fn check(c: &Conn) -> Result<(), String> {
    let optional = |s: &str, what: &str| {
        if s.is_empty() || name_ok(s) {
            Ok(())
        } else {
            Err(format!("the {what} is letters, digits, _ and $ only"))
        }
    };
    match c.kind.as_str() {
        "databricks" => {
            if !host_on(
                &c.host,
                &[".cloud.databricks.com", ".azuredatabricks.net", ".gcp.databricks.com"],
            ) {
                return Err("the Databricks host is your workspace's own address, such as \
                            dbc-1234abcd-5678.cloud.databricks.com or adb-123.4.azuredatabricks.net"
                    .into());
            }
            if c.warehouse.len() > 64
                || c.warehouse.is_empty()
                || !c.warehouse.bytes().all(|b| b.is_ascii_alphanumeric())
            {
                return Err("the SQL warehouse id is letters and digits (SQL Warehouses, Connection details)".into());
            }
        }
        "snowflake" => {
            if !host_on(&c.host, &[".snowflakecomputing.com"]) {
                return Err("the Snowflake host is your account's own address, such as \
                            myorg-myaccount.snowflakecomputing.com"
                    .into());
            }
            if !name_ok(&c.warehouse) {
                return Err("the Snowflake warehouse name is letters, digits, _ and $ only".into());
            }
            if !name_ok(&c.role) {
                return Err("give the read-only role the token is restricted to (letters, digits, _ and $)".into());
            }
        }
        _ => return Err("a data connection is databricks or snowflake".into()),
    }
    optional(&c.database, if c.kind == "databricks" { "catalog" } else { "database" })?;
    optional(&c.schema, "schema")
}

/// The words a reading statement may start with.
const READ_STARTS: [&str; 6] = ["select", "with", "show", "describe", "desc", "explain"];
/// Words that change data, grants or the session; refused anywhere outside quotes and comments.
const WRITE_WORDS: [&str; 26] = [
    "insert", "update", "delete", "merge", "create", "alter", "drop", "truncate", "grant", "revoke", "copy", "put",
    "get", "call", "execute", "exec", "use", "set", "unset", "unload", "remove", "replace", "undrop", "optimize",
    "vacuum", "refresh",
];

/// Removes quoted text, quoted names and comments, keeping their places as spaces, so words inside them are not
/// read as SQL.
fn bare(sql: &str) -> Result<String, String> {
    let b: Vec<char> = sql.chars().collect();
    let mut out = String::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let c = b[i];
        if c == '-' && b.get(i + 1) == Some(&'-') {
            while i < b.len() && b[i] != '\n' {
                i += 1;
            }
            out.push(' ');
        } else if c == '/' && b.get(i + 1) == Some(&'*') {
            i += 2;
            while i < b.len() && !(b[i] == '*' && b.get(i + 1) == Some(&'/')) {
                i += 1;
            }
            if i >= b.len() {
                return Err("a comment is not closed".into());
            }
            i += 2;
            out.push(' ');
            continue;
        } else if c == '\'' || c == '"' || c == '`' {
            i += 1;
            loop {
                if i >= b.len() {
                    return Err("a quote is not closed".into());
                }
                if b[i] == '\\' && c == '\'' {
                    i += 2;
                    continue;
                }
                if b[i] == c {
                    if b.get(i + 1) == Some(&c) {
                        i += 2;
                        continue;
                    }
                    break;
                }
                i += 1;
            }
            out.push_str(" x ");
        } else if c == '$' && b.get(i + 1) == Some(&'$') {
            i += 2;
            while i < b.len() && !(b[i] == '$' && b.get(i + 1) == Some(&'$')) {
                i += 1;
            }
            if i >= b.len() {
                return Err("a $$ block is not closed".into());
            }
            i += 1;
            out.push_str(" x ");
        } else {
            out.push(c);
        }
        i += 1;
    }
    Ok(out)
}

/// Accepts one reading statement and returns it trimmed (one trailing semicolon dropped); refuses anything else with a
/// plain sentence. The service's read-only role still decides what the query may see.
pub fn read_only(sql: &str) -> Result<String, String> {
    let s = sql.trim();
    if s.is_empty() {
        return Err("send one SQL statement".into());
    }
    if s.chars().count() > SQL_MAX {
        return Err(format!("a statement is at most {SQL_MAX} characters"));
    }
    if s.chars().any(|c| c.is_control() && c != '\n' && c != '\r' && c != '\t') {
        return Err("the statement holds control characters".into());
    }
    let s = s.strip_suffix(';').unwrap_or(s).trim_end();
    let b = bare(s)?.to_ascii_lowercase();
    if b.contains(';') {
        return Err("one statement at a time".into());
    }
    let words: Vec<&str> = b
        .split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
        .filter(|w| !w.is_empty())
        .collect();
    match words.first() {
        Some(w) if READ_STARTS.contains(w) => {}
        _ => return Err("only reading statements run here: SELECT, WITH, SHOW, DESCRIBE or EXPLAIN".into()),
    }
    if let Some(w) = words.iter().find(|w| WRITE_WORDS.contains(w)) {
        return Err(format!("\"{w}\" changes something; only reading statements run here"));
    }
    Ok(s.to_string())
}

/// The URL and JSON body for one statement on that service.
pub fn request(c: &Conn, sql: &str) -> (String, serde_json::Value) {
    if c.kind == "databricks" {
        let mut b = serde_json::json!({
            "statement": sql, "warehouse_id": c.warehouse, "wait_timeout": format!("{WAIT_S}s"),
            "on_wait_timeout": "CANCEL", "disposition": "INLINE", "format": "JSON_ARRAY",
            "row_limit": ROWS_MAX, "byte_limit": BYTES_MAX,
        });
        if !c.database.is_empty() {
            b["catalog"] = c.database.clone().into();
        }
        if !c.schema.is_empty() {
            b["schema"] = c.schema.clone().into();
        }
        (format!("https://{}/api/2.0/sql/statements", c.host), b)
    } else {
        let mut b = serde_json::json!({
            "statement": sql, "timeout": WAIT_S, "warehouse": c.warehouse, "role": c.role,
            "parameters": { "MULTI_STATEMENT_COUNT": "1" },
        });
        if !c.database.is_empty() {
            b["database"] = c.database.clone().into();
        }
        if !c.schema.is_empty() {
            b["schema"] = c.schema.clone().into();
        }
        (format!("https://{}/api/v2/statements", c.host), b)
    }
}

/// A query's answer: column names, rows as text, and whether rows were cut.
#[derive(Debug, Clone, Serialize, PartialEq, Default)]
pub struct Table {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub cut: bool,
}

/// One cell as text: a string as itself, null as empty, anything else as JSON.
fn cell(v: &serde_json::Value) -> String {
    match v {
        serde_json::Value::Null => String::new(),
        serde_json::Value::String(s) => s.chars().take(2000).collect(),
        x => x.to_string(),
    }
}

/// Reads the service's answer (status and JSON) into a table, or a plain sentence for an error.
pub fn table(kind: &str, status: u16, v: &serde_json::Value) -> Result<Table, String> {
    let msg = |v: &serde_json::Value, path: &[&str]| {
        let mut x = v;
        for p in path {
            x = &x[*p];
        }
        x.as_str().unwrap_or("").chars().take(300).collect::<String>()
    };
    let (cols, rows) = if kind == "databricks" {
        if !(200..300).contains(&status) {
            return Err(format!("Databricks answered {status}: {}", msg(v, &["message"])));
        }
        match v["status"]["state"].as_str().unwrap_or("") {
            "SUCCEEDED" => {}
            "FAILED" | "CANCELED" | "CLOSED" => {
                return Err(format!("Databricks: {}", msg(v, &["status", "error", "message"])));
            }
            s => {
                return Err(format!(
                    "Databricks did not finish within {WAIT_S} seconds (state {s}); ask a narrower question"
                ))
            }
        }
        (&v["manifest"]["schema"]["columns"], &v["result"]["data_array"])
    } else {
        match status {
            200 => {}
            202 => {
                return Err(format!(
                    "Snowflake did not finish within {WAIT_S} seconds; ask a narrower question"
                ))
            }
            _ => return Err(format!("Snowflake answered {status}: {}", msg(v, &["message"]))),
        }
        (&v["resultSetMetaData"]["rowType"], &v["data"])
    };
    let columns: Vec<String> = cols
        .as_array()
        .map(|a| a.iter().map(|c| cell(&c["name"])).collect())
        .unwrap_or_default();
    let all = rows.as_array().cloned().unwrap_or_default();
    let cut = all.len() > ROWS_MAX as usize
        || v["result"]["truncated"].as_bool() == Some(true)
        || v["manifest"]["truncated"].as_bool() == Some(true)
        || v["resultSetMetaData"]["numRows"]
            .as_u64()
            .is_some_and(|n| n > all.len() as u64);
    let rows = all
        .iter()
        .take(ROWS_MAX as usize)
        .map(|r| r.as_array().map(|a| a.iter().map(cell).collect()).unwrap_or_default())
        .collect();
    Ok(Table { columns, rows, cut })
}

/// The table as tab-separated text for an agent, at most BYTES_MAX bytes, with a line saying when rows were cut.
pub fn text(t: &Table) -> String {
    let clean = |s: &str| s.replace(['\t', '\n', '\r'], " ");
    let mut out = t.columns.iter().map(|c| clean(c)).collect::<Vec<_>>().join("\t");
    let mut cut = t.cut;
    for r in &t.rows {
        let line = r.iter().map(|c| clean(c)).collect::<Vec<_>>().join("\t");
        if out.len() + line.len() + 1 > BYTES_MAX as usize {
            cut = true;
            break;
        }
        out.push('\n');
        out.push_str(&line);
    }
    out.push_str(&format!(
        "\n({} rows{})",
        t.rows.len(),
        if cut { ", cut: more exist" } else { "" }
    ));
    out
}

/// Runs one checked reading statement with the token for this call only and returns the table.
pub async fn run(c: &Conn, token: &str, sql: &str) -> Result<Table, String> {
    let (url, _) = request(c, "");
    let client = reqwest::Client::builder()
        .user_agent("DreamSuite-Harness-Studio")
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(u64::from(WAIT_S) + 20))
        .build()
        .map_err(|e| format!("cannot start the query: {e}"))?;
    run_at(&client, &url, c, token, sql).await
}

/// run() with the client and address given, so the tests can point it at a stand-in server over plain HTTP on this
/// computer; the app always passes run()'s HTTPS-only client and request()'s address.
pub(crate) async fn run_at(
    client: &reqwest::Client,
    url: &str,
    c: &Conn,
    token: &str,
    sql: &str,
) -> Result<Table, String> {
    check(c)?;
    let sql = read_only(sql)?;
    let (_, body) = request(c, &sql);
    let mut rq = client
        .post(url)
        .header("Authorization", format!("Bearer {token}"))
        .header("Accept", "application/json")
        .json(&body);
    if c.kind == "snowflake" {
        rq = rq.header("X-Snowflake-Authorization-Token-Type", "PROGRAMMATIC_ACCESS_TOKEN");
    }
    let res = rq.send().await.map_err(|_| format!("cannot reach {}", c.host))?;
    let st = res.status().as_u16();
    let body = res.bytes().await.map_err(|_| format!("{} stopped answering", c.host))?;
    if body.len() > ANSWER_MAX {
        return Err(format!("{} sent more than 16 MB; ask a narrower question", c.host));
    }
    let v: serde_json::Value = serde_json::from_slice(&body).unwrap_or_default();
    table(&c.kind, st, &v)
}

// ===== the setting, one per Mission, and the approval =====
/// The file in the app's data folder that holds every Mission's data connection setting (never a token).
pub const FILE: &str = "data-connections.json";

/// The Mission's data connection setting, or None when it has none.
pub fn load(dir: &std::path::Path, mission: &str) -> Option<Conn> {
    let all: std::collections::BTreeMap<String, Conn> =
        serde_json::from_slice(&std::fs::read(dir.join(FILE)).ok()?).ok()?;
    all.get(mission).cloned()
}

/// Saves (Some) or removes (None) the Mission's setting; a setting is checked before it is kept.
pub fn save(dir: &std::path::Path, mission: &str, c: Option<&Conn>) -> Result<(), String> {
    let f = dir.join(FILE);
    let mut all: std::collections::BTreeMap<String, Conn> = std::fs::read(&f)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    match c {
        Some(c) => {
            check(c)?;
            all.insert(mission.to_string(), c.clone());
        }
        None => {
            all.remove(mission);
        }
    }
    let text = serde_json::to_vec_pretty(&all).map_err(|e| e.to_string())?;
    std::fs::write(&f, text).map_err(|e| format!("cannot save the data connection: {e}"))
}

/// What the approval card says a Databricks query does; the app adds the query itself to the card.
pub const ASK_DATABRICKS: crate::keyhand::Action = crate::keyhand::Action {
    id: "data_query",
    title: "Read data from the Mission's Databricks warehouse",
    key: "DATABRICKS_TOKEN",
    confirm: crate::keyhand::Confirm::Session,
    what: "One read-only query (SELECT, WITH, SHOW, DESCRIBE or EXPLAIN), at most 200 rows.",
};
/// What the approval card says a Snowflake query does; the app adds the query itself to the card.
pub const ASK_SNOWFLAKE: crate::keyhand::Action = crate::keyhand::Action {
    id: "data_query",
    title: "Read data from the Mission's Snowflake account",
    key: "SNOWFLAKE_TOKEN",
    confirm: crate::keyhand::Confirm::Session,
    what: "One read-only query (SELECT, WITH, SHOW, DESCRIBE or EXPLAIN), at most 200 rows.",
};

#[cfg(test)]
#[path = "dataconn_tests.rs"]
mod tests;

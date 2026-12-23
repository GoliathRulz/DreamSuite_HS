//! Local Mission validation. Only fixed status words and totals may leave the internal view.
//! Flow: bounded history -> current Git revision -> classify evidence -> authorize a specific redacted output.
//! Works with: recent_log.rs, managed.rs, devices.rs and ui/validation.js.
use crate::*;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::io::Write;

/// Stable machine keys and report captions shared by desktop and Admin. Require explicit evidence.
const AREAS: &[(&str, &str)] = &[
    ("code-review", "Code review"),
    ("accessibility", "Accessibility"),
    ("usability", "Usability"),
    ("functional", "Functionality"),
    ("integration", "Integration"),
    ("regression", "Regression"),
    ("compatibility", "Compatibility"),
    ("security", "Security"),
    ("memory", "Memory"),
    ("cpu", "CPU"),
    ("data-integrity", "Data integrity"),
    ("sync", "Synchronization"),
    ("performance", "Performance"),
    ("memory-optimization", "Memory optimization"),
    ("cpu-optimization", "CPU optimization"),
];

/// Include the optional simulation in the same evidence and export paths as the base checks.
fn report_labels(vr: bool) -> Vec<(&'static str, &'static str)> {
    let mut labels = AREAS.to_vec();
    if vr {
        labels.push(("vr", "VR simulation"));
    }
    labels
}

/// Accept explicit suite identifiers, never infer success from free text.
fn area(name: &str) -> &str {
    match name {
        "check:vr" => "vr",
        "508" | "s508" | "section-508" => "accessibility",
        "functionality" => "functional",
        "synchronization" => "sync",
        "code_review" => "code-review",
        _ => name,
    }
}

/// Fail closed on stale, partial, reused, waived, missing and inconsistent evidence.
fn summarize(run: &Value, head: &str, tree: &str, clean: bool, configured_vr: bool) -> Value {
    let rows = run["suites"].as_array().map(Vec::as_slice).unwrap_or_default();
    let current = clean
        && !head.is_empty()
        && !tree.is_empty()
        && run["git"]["commit"] == head
        && run["git"]["tree"] == tree
        && run["git"]["dirty"] == false;
    let mut states = BTreeMap::new();
    let mut passed = 0;
    let vr = configured_vr
        || rows
            .iter()
            .any(|row| matches!(row["s"].as_str(), Some("check:vr" | "vr")));
    let labels = report_labels(vr);
    for &(key, _) in &labels {
        let mut state = "missing";
        for row in rows.iter().filter(|s| area(s["s"].as_str().unwrap_or("")) == key) {
            if row["r"] == "fail" {
                state = "failed";
                break;
            }
            state = if row["r"] != "pass" || state == "incomplete" {
                "incomplete"
            } else {
                "passed"
            };
        }
        if !current && state != "missing" {
            state = "stale";
        }
        if state == "passed" {
            passed += 1;
        }
        states.insert(key, state);
    }
    let scope = &run["scope"]["picked"];
    let covered = scope.as_array().is_some_and(|p| {
        !p.is_empty() && p.len() == rows.len() && p.iter().all(|s| s.is_string() && rows.iter().any(|r| r["s"] == *s))
    });
    let complete = current && covered && passed == labels.len() && commands::managed::full_run(run, head, tree);
    json!({"areas":states,"passed":passed,"complete":complete,"current":current,"total":labels.len()})
}

/// Resolve only the active project. Source files and check output never enter the web view.
fn project(app: &tauri::AppHandle) -> Result<(String, PathBuf), String> {
    let id = workspace::mission().ok_or("Choose a Mission first.")?;
    let ws = workspace::Workspace::open(&chosen_root(app)?)?;
    let dir = missions::dir_of(&ws, &id)?;
    Ok((id, dir))
}

/// Take the latest local evidence. Check the commit again after reading working tree status.
fn inspect(dir: &Path, history: bool) -> Result<Value, String> {
    let data = match dreamsuite_core::recent_log::recent(dir, false, if history { 30 } else { 1 }) {
        Ok(v) => v,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(_) => return Err("Cannot read this Mission's latest evidence. Refresh before reporting.".into()),
    };
    let mut lines = data.lines().rev().filter(|l| !l.trim().is_empty());
    let latest = lines.next().unwrap_or("null");
    let run: Value =
        serde_json::from_str(latest).map_err(|_| "Incomplete run record. Wait for the writer and refresh.")?;
    let rev = || crew::git(dir, &["rev-parse", "HEAD", "HEAD^{tree}"]).unwrap_or_default();
    let git = rev();
    let mut ids = git.lines();
    let head = ids.next().unwrap_or("");
    let tree = ids.next().unwrap_or("");
    let clean = !run.is_null()
        && !head.is_empty()
        && crew::git(
            dir,
            &[
                "--no-optional-locks",
                "-c",
                "core.fsmonitor=false",
                "status",
                "--porcelain",
            ],
        )
        .is_ok_and(|s| s.trim().is_empty())
        && git == rev();
    let configured_vr = dir.join("harness.vr.json").is_file() || dir.join("vr-lab/checks.json").is_file();
    let summary = summarize(&run, head, tree, clean, configured_vr);
    let labels = report_labels(summary["areas"].get("vr").is_some());
    if !history {
        return Ok(summary);
    }
    let mut records = Vec::new();
    for line in std::iter::once(latest).chain(lines).take(30) {
        if line == "null" {
            continue;
        }
        let Ok(item) = serde_json::from_str::<Value>(line) else {
            return Err("Incomplete history. Check the run log.".into());
        };
        let sha = item["git"]["commit"]
            .as_str()
            .filter(|x| x.len() == 40 && x.bytes().all(|b| b.is_ascii_hexdigit()))
            .unwrap_or("");
        let mut checks = Vec::new();
        let suites = item["suites"].as_array().map(Vec::as_slice).unwrap_or_default();
        for s in suites.iter().take(200) {
            let label = s["s"]
                .as_str()
                .filter(|s| s.len() <= 80 && security::shapes_in(s, &[]).is_empty())
                .unwrap_or("Private check");
            let result = match s["r"].as_str() {
                Some("pass") => "passed",
                Some("fail") => "failed",
                _ => "incomplete",
            };
            checks.push(json!({"suite":label,"group":area(label),"status":result}));
        }
        let at = item["started"]
            .as_str()
            .filter(|s| s.len() <= 30 && s.bytes().all(|c| c.is_ascii_digit() || b"-:.TZ".contains(&c)))
            .unwrap_or("");
        records.push(json!({"sha":sha,"at":at,"checks":checks,"count":suites.len(),"seconds":item["seconds"].as_u64(),"full":item["scope"]["mode"]=="all","passed":item["result"]=="pass"}));
    }
    Ok(
        json!({"summary":summary,"records":records,"head":head,"evidence":manifest::sha256_hex(data.as_bytes()),"labels":labels}),
    )
}

/// Only counts and enumerated values are permitted on the authenticated sync channel.
pub(crate) fn rollup(dir: &Path) -> Option<Value> {
    let mut report = inspect(dir, false).ok()?;
    report["checkedAt"] = json!(link::now());
    Some(report)
}

/// Append before authorizing output. Never record the code, log contents, paths or report details.
fn audit(app: &tauri::AppHandle, id: &str, action: &str, evidence: &str, scope: &str) -> Result<(), String> {
    let path = data_dir(app)?.join("validation-output.jsonl");
    let fail = "Output blocked. Cannot record the audit event.";
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|_| fail)?;
    let event = json!({"at":link::now(),"mission":manifest::sha256_hex(id.as_bytes()),"action":action,"record":evidence,"scope":scope});
    f.write_all(format!("{event}\n").as_bytes())
        .and_then(|_| f.sync_data())
        .map_err(|_| fail.into())
}

/// Make a high-level snapshot from an allowlist. No free text, service identifiers or hashes.
fn public_text(summary: &Value, scope: &str) -> String {
    let mut text = String::from("DreamSuite | Verification summary\n\n");
    text.push_str(if summary["complete"] == true {
        "All required checks passed for the reviewed revision."
    } else {
        "Verification is incomplete. Review gaps before release."
    });
    text.push_str(" These results describe automated checks. They do not establish full Section 508 conformance or cover every environment.\n\n");
    for (key, label) in report_labels(summary["areas"].get("vr").is_some()) {
        if scope == "all" || key == scope {
            text.push_str(&format!(
                "{label}   {}\n",
                summary["areas"][key].as_str().unwrap_or("missing")
            ));
        }
    }
    text
}

/// Single-page ASCII report from fixed labels. Offsets are byte counts, never caller data.
fn pdf(text: &str) -> Vec<u8> {
    use std::fmt::Write as _;
    let mut stream=String::from("0.08 0.07 0.2 rg 0 702 612 90 re f BT /F1 21 Tf 1 1 1 rg 42 738 Td (DreamSuite   /   Validation) Tj ET\nBT /F1 11 Tf 0.1 0.09 0.22 rg 42 672 Td 20 TL\n");
    for line in text.lines() {
        let mut column = 0;
        stream.push('(');
        for word in line.split_whitespace() {
            if column + word.len() > 78 {
                stream.push_str(") Tj T* (");
                column = 0;
            }
            if column > 0 {
                stream.push(' ');
            }
            for c in word.chars() {
                if matches!(c, '(' | ')' | '\\') {
                    stream.push('\\');
                }
                stream.push(c);
            }
            column += word.len() + 1;
        }
        stream.push_str(") Tj T*\n");
    }
    stream.push_str("ET\n");
    let objects=[
  "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
  "<< /Type /Pages /Count 1 /Kids [3 0 R] >>".to_string(),
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>".to_string(),
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
  format!("<< /Length {} >>\nstream\n{stream}endstream",stream.len())
 ];
    let mut out = String::from("%PDF-1.4\n");
    let mut xref = String::from("xref\n0 6\n0000000000 65535 f \n");
    for (i, obj) in objects.iter().enumerate() {
        let _ = writeln!(xref, "{:010} 00000 n ", out.len());
        let _ = writeln!(out, "{} 0 obj\n{obj}\nendobj", i + 1);
    }
    let start = out.len();
    let _ = writeln!(
        out,
        "{xref}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{start}\n%%EOF"
    );
    out.into_bytes()
}

/// Save a public-safe companion page. Never modify project files or publish from a background task.
fn page(app: &tauri::AppHandle, text: &str, as_pdf: bool) -> Result<(), String> {
    use tauri_plugin_dialog::DialogExt;
    let ext = if as_pdf { "pdf" } else { "html" };
    let path = app
        .dialog()
        .file()
        .set_file_name(format!("verification.{ext}"))
        .add_filter("Verification", &[ext])
        .blocking_save_file()
        .ok_or("Save canceled.")?
        .into_path()
        .map_err(|_| "Choose a local folder.")?;
    if path.extension().and_then(|p| p.to_str()) != Some(ext) {
        return Err("Choose a new file with the requested extension.".into());
    }
    unlocked(app.state::<LockState>().inner())?;
    let mut f = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(|_| "Choose a new file. Existing files are preserved.")?;
    let bytes = if as_pdf {
        pdf(text)
    } else {
        include_str!("verification.html")
            .replace("REPORT_TEXT", text)
            .into_bytes()
    };
    f.write_all(&bytes)
        .and_then(|_| f.sync_all())
        .map_err(|_| "Could not finish the page.".into())
}

/// Each print or save consumes a fresh code for the same Mission and reviewed snapshot.
#[tauri::command]
pub(crate) async fn validation_report(
    app: tauri::AppHandle,
    action: String,
    scope: String,
    token: String,
    code: String,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        unlocked(app.state::<LockState>().inner())?;
        let (id, dir) = project(&app)?;
        let data = inspect(&dir, true)?;
        let stamp = manifest::sha256_hex(
            format!(
                "{}:{id}:{}:{}:{}",
                dir.display(),
                data["evidence"],
                data["head"],
                data["summary"]
            )
            .as_bytes(),
        );
        if project(&app)? != (id.clone(), dir.clone()) {
            return Err("Mission changed. Refresh.".into());
        }
        unlocked(app.state::<LockState>().inner())?;
        if action == "read" {
            return Ok(json!({"data":data,"token":stamp,"mission":id}));
        }
        if token != stamp || (scope != "all" && scope != "vr" && !AREAS.iter().any(|a| a.0 == scope)) {
            return Err("Evidence changed. Refresh first.".into());
        }
        let purpose = match action.as_str() {
            "print" => "validation_print",
            "pdf" => "validation_pdf",
            "page" => "validation_page",
            _ => return Err("Unknown output.".into()),
        };
        app.state::<VaultState>()
            .lock()
            .map_err(|_| "Vault busy.")?
            .step_up_as(&code, purpose)?;
        audit(&app, &id, purpose, &stamp, &scope)?;
        let text = public_text(&data["summary"], &scope);
        if action != "print" {
            page(&app, &text, action == "pdf")?;
            audit(
                &app,
                &id,
                if action == "pdf" { "pdf_saved" } else { "page_saved" },
                &stamp,
                &scope,
            )?;
            return Ok(Value::Null);
        }
        Ok(Value::String(text))
    })
    .await
    .map_err(|_| "Review interrupted.")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn report_does_not_pass_missing_or_reused_evidence() {
        let names: Vec<_> = AREAS.iter().map(|a| a.0).collect();
        let mut run = json!({"kind":"precheck","git":{"commit":"abc","tree":"tree","dirty":false},"scope":{"mode":"all","picked":names},"result":"pass","suites":names.iter().map(|n|json!({"s":n,"r":"pass"})).collect::<Vec<_>>(),"secret":"hidden_value"});
        let missing = summarize(&run, "abc", "tree", true, true);
        assert_eq!(missing["areas"]["vr"], "missing");
        assert_eq!(missing["complete"], false);
        let mut xr = run.clone();
        xr["suites"]
            .as_array_mut()
            .unwrap()
            .push(json!({"s":"check:vr","r":"pass"}));
        xr["scope"]["picked"].as_array_mut().unwrap().push(json!("check:vr"));
        let simulated = summarize(&xr, "abc", "tree", true, true);
        assert_eq!(simulated["areas"]["vr"], "passed");
        assert_eq!(simulated["total"], 16);
        assert!(public_text(&simulated, "vr").contains("VR simulation"));
        xr["suites"][15]["r"] = json!("fail");
        assert_eq!(summarize(&xr, "abc", "tree", true, false)["areas"]["vr"], "failed");
        let good = summarize(&run, "abc", "tree", true, false);
        assert_eq!(good["complete"], true);
        assert!(!public_text(&good, "all").contains("hidden_value"));
        assert_eq!(summarize(&run, "xyz", "tree", true, false)["complete"], false);
        assert_eq!(summarize(&run, "abc", "tree", false, false)["complete"], false);
        run["suites"][0]["r"] = json!("kept");
        assert_eq!(summarize(&run, "abc", "tree", true, false)["complete"], false);
        run["suites"].as_array_mut().unwrap().clear();
        assert_eq!(summarize(&run, "abc", "tree", true, false)["complete"], false);
    }
}

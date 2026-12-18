//! Runner Pack is a dedicated Windows station without the Studio editor or AI clients.
//! Flow: local enrollment, private runner installation, signed sync and fixed 2FA jobs.
//! Works with: runner.rs, vault.rs, link.rs and the web Admin.
use dreamsuite_core::{link, pqtls, runner, updates, vault::Vault, watch};
use serde_json::{json, Value};
use std::{io::Write, path::Path, time::Duration};
use zeroize::Zeroizing;

type Outcome<T> = Result<T, String>;
/// Separate guest for dedicated runner stations.
const HOST: &str = "DreamSuite-Runner-Pack";

/// Read one visible nonsecret setup answer.
fn ask(prompt: &str) -> Outcome<String> {
    print!("{prompt}  ");
    std::io::stdout().flush().map_err(|e| e.to_string())?;
    let mut answer = String::new();
    std::io::stdin().read_line(&mut answer).map_err(|e| e.to_string())?;
    let answer = answer.trim();
    if answer.is_empty() || answer.chars().any(char::is_control) {
        return Err("An answer is required.".into());
    }
    Ok(answer.to_string())
}

/// Keep all passwords and codes out of arguments, logs and shell history.
fn secret(prompt: &str) -> Outcome<Zeroizing<String>> {
    rpassword::prompt_password(prompt)
        .map(Zeroizing::new)
        .map_err(|e| e.to_string())
}

/// Limit all repository calls to an owner and repository under github.com.
fn repository(s: &str) -> Outcome<String> {
    let (a, b) = s.split_once('/').ok_or("Use owner/repository")?;
    if [a, b].iter().any(|p| {
        p.is_empty()
            || p.len() > 100
            || p.starts_with('.')
            || !p.bytes().all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
    }) {
        return Err("Check the repository name.".into());
    }
    Ok(s.to_ascii_lowercase())
}

/// Query only the chosen private repository with a local vault credential.
async fn private(repo: &str, token: &str) -> Outcome<()> {
    let v: Value = link::client()?
        .get(format!("https://api.github.com/repos/{repo}"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|_| "Cannot reach GitHub.")?
        .error_for_status()
        .map_err(|_| "Cannot verify the repository. Check the read key.")?
        .json()
        .await
        .map_err(|_| "GitHub did not return repository information.")?;
    if !v["full_name"].as_str().is_some_and(|s| s.eq_ignore_ascii_case(repo)) {
        return Err("Repository changed.".into());
    }
    runner::private_ok(&v)
}

/// Execute only fixed service operations in this station's isolated distro.
fn guest(args: &[&str], input: Option<&[u8]>) -> Outcome<String> {
    let cmd = ["-d", HOST, "-u", "root", "-e"]
        .iter()
        .chain(args)
        .map(|s| s.to_string())
        .collect::<Vec<_>>();
    let (code, out) = runner::wsl(&cmd, input)?;
    if code != 0 {
        return Err("Runner service did not confirm the operation.".into());
    }
    Ok(out)
}

/// Terminate only this kit's distro. Never shut down the host or another distribution.
fn stop() -> Outcome<()> {
    if runner::wsl(&["--terminate".into(), HOST.into()], None)?.0 != 0 {
        return Err("Could not stop the runner distro.".into());
    }
    Ok(())
}

/// Check the service unit name before using it as an argument.
fn service() -> Outcome<String> {
    let unit = guest(&["cat", "/home/ci-runner/runner/.service"], None)?;
    let unit = unit.trim();
    if !unit.starts_with("actions.runner.")
        || !unit.ends_with(".service")
        || !unit.bytes().all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
    {
        return Err("Unknown runner service.".into());
    }
    Ok(unit.to_owned())
}

/// Install a fresh isolated WSL image and pass the one-use runner token on stdin.
async fn install(root: &Path, repo: &str, label: &str) -> Outcome<()> {
    let list = runner::wsl(&["--list".into(), "--quiet".into()], None)?;
    if list.0 != 0 {
        return Err("Enable WSL 2 and restart Windows before setup.".into());
    }
    let dir = root.join("wsl");
    if !list.1.lines().any(|l| l.trim() == HOST) {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let sums = updates::get_bytes(&updates::client()?, runner::SUMS_URL, "Ubuntu checksums").await?;
        let want =
            runner::sum_for(&String::from_utf8_lossy(&sums), runner::IMAGE_NAME).ok_or("Missing Ubuntu checksum.")?;
        let tar = root.join("image.tar.gz");
        runner::download(runner::IMAGE_URL, &tar, &want, &|s| println!("{s}")).await?;
        let args = [
            "--import",
            HOST,
            &dir.display().to_string(),
            &tar.display().to_string(),
            "--version",
            "2",
        ]
        .map(String::from);
        if runner::wsl(&args, None)?.0 != 0 {
            return Err("Could not import Ubuntu into WSL 2.".into());
        }
        let _ = std::fs::remove_file(tar);
    } else if !dir.join("ext4.vhdx").is_file() {
        return Err("Existing distro is outside Runner Pack. Setup stopped.".into());
    }
    let script = include_str!("../../../../kit/runner/wsl-runner-setup.sh").replace("\r\n", "\n");
    if script.matches("./svc.sh start").count() != 1 {
        return Err("Unexpected worker setup script.".into());
    }
    let script = script.replace("./svc.sh start", "systemctl disable \"$(cat .service)\"");
    guest(
        &["sh", "-c", "cat > /root/wsl-runner-setup.sh"],
        Some(script.as_bytes()),
    )?;
    let mut args = runner::setup_args(&format!("https://github.com/{repo}"), label);
    for arg in &mut args {
        if arg == runner::DISTRO {
            *arg = HOST.into()
        }
        if arg.starts_with("RUNNER_LABELS=") {
            *arg = format!("RUNNER_LABELS={label}")
        }
        if arg.starts_with("WSL_DISTRO_NAME=") {
            *arg = format!("WSL_DISTRO_NAME={HOST}")
        }
    }
    println!("In the private repository open Settings > Actions > Runners > New self-hosted runner > Linux x64. Copy the temporary registration token only.");
    let mut token = secret("Registration token: ")?;
    token.push('\n');
    for _ in 0..3 {
        let (code, out) = runner::wsl(&args, Some(token.as_bytes()))?;
        if code == 0 && out.contains("RUNNER READY") {
            let unit = service()?;
            guest(&["systemctl", "disable", "--now", &unit], None)?;
            protect_worker(&unit)?;
            return Ok(());
        }
        if !out.contains("RESTART NEEDED") {
            break;
        }
        stop()?;
    }
    Err("Runner setup did not finish. Check WSL and retry with a fresh registration token.".into())
}
/// Read the worker process state without waking a stopped guest.
fn status() -> &'static str {
    let Ok((0, list)) = runner::wsl(&["--list".into(), "--running".into(), "--quiet".into()], None) else {
        return "unknown";
    };
    if !list.lines().any(|s| s.trim() == HOST) {
        return "stopped";
    }
    let Ok(unit) = service() else { return "unknown" };
    if guest(&["systemctl", "is-active", &unit], None).is_err() {
        return "paused";
    }
    if guest(&["pgrep", "-x", "Runner.Worker"], None).is_ok() {
        "busy"
    } else {
        "running"
    }
}

/// Check the runner is still registered to the exact approved repository.
fn matches_repo(repo: &str, label: &str) -> bool {
    let Ok(raw) = guest(&["cat", "/home/ci-runner/runner/.runner"], None) else {
        return false;
    };
    let Ok(v) = serde_json::from_str::<Value>(&raw) else {
        return false;
    };
    v["gitHubUrl"]
        .as_str()
        .is_some_and(|s| s.eq_ignore_ascii_case(&format!("https://github.com/{repo}")))
        && v["agentName"] == label
}

/// Require a live permission just before changing the worker.
async fn allowed(c: &reqwest::Client, cfg: &link::Cfg, report: &Value, action: &str) -> Outcome<()> {
    let grant = if action == "restart_runner" {
        "runnerAllowed"
    } else {
        "runnerManage"
    };
    if report[grant] != true || report["linked"] != true {
        return Err("Admin has not allowed this operation.".into());
    }
    let stamp = report["stamp"].as_str().ok_or("No policy receipt.")?;
    let v: Value = c
        .post(format!("{}/api/link/policy", cfg.origin))
        .bearer_auth(stamp)
        .send()
        .await
        .map_err(|_| "Cannot confirm policy.")?
        .json()
        .await
        .map_err(|_| "Invalid policy response.")?;
    if v["valid"] != true || (action == "restart_runner" && v["rulesCurrent"] != true) {
        return Err("Permission changed. Refresh Admin.".into());
    }
    Ok(())
}

/// Permit only current revisions from PCs explicitly using this runner for its private repository.
fn revisions(packet: &Value, id: &str, repo: &str) -> Vec<String> {
    if packet["repoKey"] != fingerprint(repo)
        || packet["mission"].as_str().is_none_or(str::is_empty)
        || !packet["runners"]
            .as_array()
            .is_some_and(|rows| rows.iter().any(|r| r["id"] == id))
    {
        return Vec::new();
    }
    packet["receipts"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|p| p["selected"] == id)
        .filter_map(|p| p["head"].as_str())
        .filter(|s| s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .map(str::to_owned)
        .collect()
}

/// Install a fixed job check under root ownership. Only revision IDs cross the worker boundary.
fn refresh_lease(commits: &[String]) -> Outcome<()> {
    if commits.is_empty() {
        return Err("Select this runner in an assigned Mission first.".into());
    }
    let script = r#"set -eu
umask 022
cat > /run/ds-revisions.new
mv -f /run/ds-revisions.new /run/ds-revisions"#;
    guest(
        &["sh", "-c", script],
        Some(format!("{}\n", commits.join("\n")).as_bytes()),
    )?;
    Ok(())
}

/// Attach the check to the unit before starting the listener.
fn protect_worker(unit: &str) -> Outcome<()> {
    let setup = r#"set -eu
umask 022
cat >/usr/local/bin/ds-before-job <<'HOOK'
#!/bin/sh
set -eu
file=/run/ds-revisions
age=$(( $(date +%s) - $(stat -c %Y "$file") ))
[ "$age" -ge 0 ] && [ "$age" -lt 90 ] || exit 1
grep -Fxq -- "${GITHUB_SHA:?}" "$file"
HOOK
chmod 755 /usr/local/bin/ds-before-job
dir="/etc/systemd/system/$1.d"
mkdir -p "$dir"
printf '%s\n' '[Service]' 'Environment=ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/bin/ds-before-job' >"$dir/mission.conf"
systemctl daemon-reload"#;
    guest(&["sh", "-c", setup, "sh", unit], None)?;
    Ok(())
}

/// Keep the control channel alive while the worker is paused or stopped.
async fn control(
    action: &str,
    repo: &str,
    label: &str,
    vault: &mut Vault,
    c: &reqwest::Client,
    cfg: &link::Cfg,
    report: &Value,
) -> Outcome<String> {
    let state = status();
    if action == "restart_runner" && matches!(state, "stopped" | "paused") {
        let key = vault
            .with_key("GITHUB_TOKEN", |s| Zeroizing::new(s.to_string()))
            .ok_or("Missing repository key.")?;
        private(repo, &key).await?;
        allowed(c, cfg, report, action).await?;
        if !matches_repo(repo, label) {
            return Err("Local registration changed.".into());
        }
        let unit = service()?;
        let commits: Vec<String> =
            serde_json::from_value(report["permitted"].clone()).map_err(|_| "Missing revisions")?;
        protect_worker(&unit)?;
        refresh_lease(&commits)?;
        allowed(c, cfg, report, action).await?;
        guest(&["systemctl", "start", &unit], None)?;
        guest(&["systemctl", "is-active", &unit], None)?;
    } else if action == "pause_runner" && state == "running" {
        allowed(c, cfg, report, action).await?;
        let unit = service()?;
        if status() != "running" {
            return Err("Wait for the current job to finish.".into());
        }
        guest(&["systemctl", "stop", &unit], None)?;
    } else if action == "stop_runner" && matches!(state, "busy" | "running" | "paused") {
        allowed(c, cfg, report, action).await?;
        stop()?;
    } else {
        return Err("Runner state changed or the requested action is unavailable.".into());
    }
    Ok(format!("Runner reports {}.", status()))
}

/// Initialize the station once and use its encrypted local key for outgoing sync.
async fn run() -> Outcome<()> {
    if !cfg!(windows) {
        return Err("Runner Pack requires Windows x64 with WSL 2.".into());
    }
    pqtls::setup();
    let root = dirs::data_local_dir()
        .ok_or("Missing application directory.")?
        .join("DreamSuite Runner Pack");
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let _lock = std::fs::File::create(root.join("station.lock")).map_err(|e| e.to_string())?;
    if std::env::args().nth(1).as_deref() == Some("--resume") {
        _lock.lock().map_err(|e| e.to_string())?;
    } else {
        _lock.try_lock().map_err(|_| "Runner Pack is already running.")?;
    }
    let c = link::hybrid_client()?;
    let mut vault = Vault::new(root.join("station.vault"));
    println!(
        "DreamSuite Runner Pack {} | Windows x64 | WSL 2",
        env!("CARGO_PKG_VERSION")
    );
    if !vault.status().exists {
        let pass = secret("Choose a runner vault passphrase: ")?;
        let e = vault.create(&pass, "DreamSuite Runner Pack")?;
        println!(
            "Add this setup key to your authenticator: {}\nStore recovery codes privately: {}",
            e.secret,
            e.recovery.join(" ")
        );
        vault.confirm(&secret("Authenticator code: ")?)?;
        print!("\x1b[2J\x1b[3J\x1b[H");
    } else {
        vault.unlock(&secret("Runner vault passphrase: ")?, &secret("Authenticator code: ")?)?
    }
    let mut cfg = if let Some(cfg) = link::read(&root) {
        cfg
    } else {
        let origin = watch::web_origin(&ask("Admin HTTPS address")?)?;
        let name = link::device_name(&ask("Runner name")?)?;
        let pair = link::pair_key(&secret("One-use Admin pairing code: ")?)?;
        vault.step_up_as(&secret("Fresh runner authenticator code: ")?, "runner_pair")?;
        let seed = Zeroizing::new(link::new_seed()?);
        let p = link::pair(&c, &origin, &pair, &name, &seed).await?;
        vault.put_made(link::KEY_NAME, &hex::encode(seed.as_ref()))?;
        vault.put_made("RUNNER_ORIGIN", &origin)?;
        let cfg = link::Cfg {
            origin,
            device: p.device,
            name: p.name,
            seq: 0,
        };
        link::write(&root, &cfg)?;
        cfg
    };
    if vault.with_key("RUNNER_ORIGIN", |s| s == cfg.origin) != Some(true) {
        return Err("Admin address changed.".into());
    }
    let label = format!("ds-{}", cfg.device);
    let repo = if let Some(repo) = vault.with_key("RUNNER_REPO", |s| s.to_owned()) {
        repository(&repo)?
    } else {
        let repo = repository(&ask("Private GitHub repository (owner/repository)")?)?;
        let key = secret("Repository metadata read token for privacy checks: ")?;
        private(&repo, &key).await?;
        vault.step_up_as(&secret("Fresh code to install the worker: ")?, "install_runner")?;
        install(&root, &repo, &label).await?;
        if !matches_repo(&repo, &label) {
            stop()?;
            return Err("Runner binding did not match.".into());
        }
        vault.put_made("GITHUB_TOKEN", &key)?;
        vault.put_made("RUNNER_REPO", &repo)?;
        repo
    };
    println!("{} | {repo} | {label}\nAdmin: {} | TLS 1.3 + X25519MLKEM768 | Ed25519 + ML-DSA-65\nUse Admin to control the worker. Leave this window open.",cfg.name,cfg.origin);
    let mut digest = String::new();
    let mut selected = Vec::<String>::new();
    let mut results = Vec::<Value>::new();
    let mut previous = String::new();
    loop {
        let state = status();
        let seed = Zeroizing::new(
            vault
                .with_key(link::KEY_NAME, link::seed_from_hex)
                .ok_or("Runner vault closed.")??,
        );
        let body = json!({"digest":digest,"wait":true,"results":results,"runner":state,"pack":true,"repoKey":fingerprint(&repo),"info":{"app":env!("CARGO_PKG_VERSION"),"os":"Windows Runner Pack","vault":true,"mission":repo}});
        let reply = link::call::<Value>(&c, &mut cfg, &seed, "/api/link/sync", &body).await;
        link::write(&root, &cfg)?;
        let mut report = match reply {
            Ok(v) if v["linked"] == true => v,
            Ok(_) => {
                let _ = stop();
                return Err("Runner unlinked by Admin.".into());
            }
            Err(e) => {
                if matches!(state, "running" | "busy") {
                    stop()?;
                }
                if previous != "offline" {
                    println!("Admin offline. Retrying. {e}");
                    previous = "offline".into()
                }
                tokio::time::sleep(Duration::from_secs(15)).await;
                continue;
            }
        };
        let expected = report["expected"].as_str().unwrap_or_default();
        let confirmed = expected == digest && !expected.is_empty();
        if expected != digest {
            selected.clear();
            digest.clear();
            if !expected.is_empty() {
                let packet = link::context(&mut cfg, &seed, expected).await;
                link::write(&root, &cfg)?;
                if let Ok(body) = packet {
                    let packet: Value = serde_json::from_str(&body).map_err(|_| "Bad Mission context")?;
                    selected = revisions(&packet, &cfg.device, &repo);
                    digest = expected.to_owned();
                } else {
                    eprintln!("Context unavailable. Check the Admin connection.");
                }
            }
        }
        let permitted = if confirmed && report["admin"] == env!("CARGO_PKG_VERSION") {
            selected.clone()
        } else {
            vec![]
        };
        if matches!(state, "running" | "busy") {
            if selected.is_empty() || report["admin"] != env!("CARGO_PKG_VERSION") {
                stop()?;
            } else if !confirmed {
                guest(&["sh", "-c", "truncate -s 0 /run/ds-revisions"], None)?;
            } else {
                refresh_lease(&permitted)?;
            }
        }
        report["permitted"] = json!(permitted);
        if previous != state {
            println!("Admin connected | Worker: {state}");
            previous = state.into()
        }
        results.clear();
        for job in report["jobs"].as_array().into_iter().flatten() {
            let action = job["action"].as_str().unwrap_or_default();
            let code = job["code"].as_str().unwrap_or_default();
            let result = match vault.step_up_as(code, "runner_control") {
                Ok(()) if action == "update_runner" => {
                    async {
                        if !matches!(status(), "stopped" | "paused") {
                            return Err("Pause the worker before updating.".into());
                        }
                        allowed(&c, &cfg, &report, action).await?;
                        let target = report["admin"].as_str().ok_or("No signed version requested.")?;
                        let dest = stage(&root, target).await?;
                        allowed(&c, &cfg, &report, action).await?;
                        if !matches!(status(), "stopped" | "paused") {
                            return Err("Worker changed during download.".into());
                        }
                        std::process::Command::new(dest)
                            .arg("--resume")
                            .spawn()
                            .map_err(|e| e.to_string())?;
                        Ok(format!(
                            "Runner Pack {target} verified. Unlock the runner vault to resume."
                        ))
                    }
                    .await
                }
                Ok(()) => control(action, &repo, &label, &mut vault, &c, &cfg, &report).await,
                Err(_) => Err("Runner 2FA refused.".into()),
            };
            let ok = result.is_ok();
            if ok && action == "update_runner" {
                let done = json!({"info":{"app":env!("CARGO_PKG_VERSION"),"mission":repo},"pack":true,"runner":status(),"results":[{"job":job["id"],"ok":true,"text":"Verified update launched. Waiting for new version report."}]});
                let _ = link::call::<Value>(&c, &mut cfg, &seed, "/api/link/sync", &done).await;
                link::write(&root, &cfg)?;
                return Ok(());
            }
            let text = result.unwrap_or_else(|e| e);
            println!("{text}");
            results.push(json!({"job":job["id"],"ok":ok,"text":text}));
        }
    }
}

/// Match runner and Mission without exchanging repository credentials.
fn fingerprint(s: &str) -> String {
    use sha2::{Digest, Sha256};
    hex::encode(Sha256::digest(s.to_ascii_lowercase().as_bytes()))
}

/// Present a readable failure when started from Explorer.
#[tokio::main(flavor = "current_thread")]
async fn main() {
    if let Err(e) = run().await {
        eprintln!("{e}");
        let _ = ask("Press Enter to close.");
        std::process::exit(1)
    }
}

/// Download only a newer official runner and verify both release signatures before saving it.
async fn stage(root: &Path, target: &str) -> Outcome<std::path::PathBuf> {
    use dreamsuite_core::relkey;
    let version = updates::Version::parse(target).ok_or("Invalid Runner Pack version.")?;
    if version.to_string() != target
        || version <= updates::Version::parse(env!("CARGO_PKG_VERSION")).ok_or("Invalid current version.")?
    {
        return Err("No newer signed Runner Pack.".into());
    }
    let name = format!("DreamSuite-Runner-Pack_{target}_x64.exe");
    let url = format!("https://github.com/GoliathRulz/DreamSuite_HS/releases/download/v{target}/{name}");
    let client = updates::client()?;
    let mut response = client
        .get(&url)
        .send()
        .await
        .map_err(|_| "Download failed.")?
        .error_for_status()
        .map_err(|_| "No Runner Pack for that release.")?;
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "Download interrupted.")? {
        if data.len() + chunk.len() > 80 * 1024 * 1024 {
            return Err("Unexpected Runner Pack size.".into());
        }
        data.extend_from_slice(&chunk);
    }
    let sig = updates::get_bytes(&client, &format!("{url}.sig"), "Runner signature").await?;
    let pq = updates::get_bytes(&client, &format!("{url}.mldsa"), "Runner second signature").await?;
    updates::verify_sig(&data, &String::from_utf8_lossy(&sig), updates::UPDATE_PUBKEY)?;
    if !relkey::verify(
        &relkey::public_from_pem(relkey::RELEASE_PUBLIC_PEM)?,
        &name,
        &data,
        String::from_utf8_lossy(&pq).trim(),
    ) {
        return Err("Runner signature mismatch.".into());
    }
    let dest = root.join(name);
    if dest.exists() {
        if std::fs::read(&dest).map_err(|e| e.to_string())? != data {
            return Err("Unexpected file at update location.".into());
        }
    } else {
        let mut output = std::fs::File::create_new(&dest).map_err(|e| e.to_string())?;
        output.write_all(&data).map_err(|e| e.to_string())?;
        output.sync_all().map_err(|e| e.to_string())?;
    }
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_selected_pcs_can_supply_runner_revisions() {
        let id = "a".repeat(24);
        let key = fingerprint("owner/game");
        let rev = "c".repeat(40);
        let packet =
            json!({"mission":"Demo","repoKey":key,"runners":[{"id":id}],"receipts":[{"selected":id,"head":rev}]});
        assert_eq!(revisions(&packet, &id, "owner/game"), vec![rev]);
        assert!(revisions(&packet, &id, "other/game").is_empty());
        assert!(revisions(&packet, &"b".repeat(24), "owner/game").is_empty());
        let mut stale = packet;
        stale["receipts"][0]["selected"] = "".into();
        assert!(revisions(&stale, &id, "owner/game").is_empty());
    }
    #[test]
    fn repository_binding_rejects_untrusted_paths() {
        assert_eq!(repository("One/Game").unwrap(), "one/game");
        for bad in ["../game", "a/b/c", "https://github.com", "a/../c", "a/b?key", "/game"] {
            assert!(repository(bad).is_err())
        }
    }
}

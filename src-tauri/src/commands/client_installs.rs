//! Install a named command-line client from Connections after a fresh owner decision.
//! Flow: validate the id, verify 2FA, run the fixed package manager and report the result.
//! Works with: ui/app-security.js, vault_setup.rs and crew.rs.
use crate::*;
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;

/// The caller cannot supply a package, executable, flags or download address.
fn package(id: &str) -> Option<&'static str> {
    match id {
        "claudecode" => Some("Anthropic.ClaudeCode"),
        "codex" => Some("OpenAI.Codex"),
        "gemini" => Some("@google/gemini-cli"),
        "antigravity" => Some("Google.AntigravityCLI"),
        _ => None,
    }
}

/// Resolve the official Node Windows installation without executing a project-local shell wrapper.
fn npm_install(package: &str) -> Result<Command, String> {
    let missing = "Install Node.js LTS from the Node.js site first. Reopen DreamSuite and retry.";
    let system = PathBuf::from(std::env::var_os("SystemRoot").ok_or(missing)?).join("System32");
    let mut query = Command::new(system.join("reg.exe"));
    query.args(["query", r"HKLM\SOFTWARE\Node.js", "/v", "InstallPath"]);
    let (_, text) = keyhand::run_child(query, &[], Duration::from_secs(10))?;
    let path = PathBuf::from(
        text.lines()
            .find_map(|l| l.split_once("REG_SZ"))
            .ok_or(missing)?
            .1
            .trim(),
    );
    let node = path.join("node.exe");
    let npm = path.join("node_modules/npm/bin/npm-cli.js");
    if !path.is_absolute() || !node.is_file() || !npm.is_file() {
        return Err(missing.into());
    }
    let mut version = Command::new(&node);
    version.arg("--version").env_remove("NODE_OPTIONS");
    let (rc, v) = keyhand::run_child(version, &[], Duration::from_secs(10))?;
    if rc != 0
        || v.trim()
            .trim_start_matches('v')
            .split('.')
            .next()
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0)
            < 20
    {
        return Err(missing.into());
    }
    let prefix = PathBuf::from(std::env::var_os("APPDATA").ok_or(missing)?).join("npm");
    let mut cmd = Command::new(node);
    cmd.current_dir(system)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .arg(npm)
        .args([
            "install",
            "--global",
            "--ignore-scripts",
            "--no-fund",
            "--no-audit",
            "--registry=https://registry.npmjs.org/",
            "--prefix",
        ])
        .arg(prefix)
        .arg(package);
    Ok(cmd)
}

/// Run one selected installer only after an explicit fresh vault check.
#[tauri::command]
pub(crate) async fn client_install(
    app: tauri::AppHandle,
    lk: tauri::State<'_, LockState>,
    v: tauri::State<'_, VaultState>,
    agent: String,
    code: String,
) -> Result<String, String> {
    unlocked(&lk)?;
    let name = package(&agent).ok_or("Unknown client.")?;
    vault_job(v, move |v| v.step_up_as(&code, "client_install")).await?;
    unlocked(&lk)?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _guard = super::toolsets::reserve().ok_or("Another inventory or installation is running.")?;
        if agent != "gemini" {
            super::toolsets::install_client(name)?;
            return Ok(format!(
                "{name} verified by Windows. Sign in from a new terminal, then connect here."
            ));
        }
        let command = npm_install(name)?;
        let (rc, _) = keyhand::run_child(command, &[], Duration::from_secs(15 * 60))
            .map_err(|_| "Installer stopped. Check your connection and the official guide.")?;
        if rc != 0 {
            return Err(format!(
                "{name} was not confirmed. Check installed apps or use the official guide. Installer exit {rc}."
            ));
        }
        super::toolsets::changed();
        let version = super::toolsets::legacy_version().ok_or("Gemini CLI version could not be confirmed.")?;
        Ok(format!(
            "{name} {version} installed. Sign in from a new terminal. Reopen DreamSuite if it cannot find the command."
        ))
    })
    .await
    .map_err(|_| "Installer interrupted.")?;
    key_log(
        &app,
        "owner",
        "client_install",
        if result.is_ok() { "installed" } else { "failed" },
        name,
    );
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_fixed_cli_packages_are_installable() {
        assert_eq!(package("claudecode"), Some("Anthropic.ClaudeCode"));
        assert_eq!(package("codex"), Some("OpenAI.Codex"));
        assert_eq!(package("gemini"), Some("@google/gemini-cli"));
        assert_eq!(package("antigravity"), Some("Google.AntigravityCLI"));
        for id in [
            "",
            "claude",
            "codex --force",
            "https://example.org",
            "../../other",
            "node",
            "lmstudio",
            "ollama",
        ] {
            assert_eq!(package(id), None);
        }
    }
}

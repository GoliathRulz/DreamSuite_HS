//! YOUR PC AS THE GATE'S RUNNER. The Mission's gate runs on this PC instead of GitHub's paid machines, the way the
//! Tower runs Shadows of the Corn's: a Linux runner inside a WSL distro of its own (DreamSuite-CI), set up by the kit's
//! own runner/wsl-runner-setup.sh (kit 2.14.0). Private repositories only: GitHub warns a self-hosted runner on a
//! public repository can run a stranger's pull request on your machine, so the app checks GitHub says the repository is
//! private before it sets up, and again at every start. What the app does, each step with fixed programs and arguments
//! and nothing from the page: 1. checks WSL answers (`wsl.exe --version`); installing WSL needs an administrator and a
//! restart, so it says how; 2. imports Canonical's Ubuntu 24.04 WSL image into <workspace>/runner/wsl, after checking
//! it against Canonical's SHA256SUMS from the same folder (the Tower's documented route); 3. copies the kit's script
//! into the distro and runs it as root with the runner app's pinned version and hash; the one-hour registration token
//! (GitHub's API, with the vault's GITHUB_TOKEN) goes in on standard input only; a "RESTART NEEDED" answer is followed
//! by `wsl --terminate` and a second run, as the script asks; 4. sets the repository variable HARNESS_RUNNER to own, so
//! the kit's gate asks for this runner; 5. keeps the distro awake with one `sleep infinity` while the runner should
//! take jobs (WSL stops an idle distro).
//!
//! Flow: lib.rs runner_status / runner_setup / runner_start / runner_stop call the functions here.
//!
//! Works with: lib.rs (runner_* commands), keyhand.rs (github_repo), kit runner/wsl-runner-setup.sh, updates.rs
//!
//! (client).
use serde::Serialize;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// GitHub's runner app for Linux x64, pinned: version and the SHA-256 of
/// https://github.com/actions/runner/releases/download/v2.339.0/actions-runner-linux-x64-2.339.0.tar.gz, measured
/// (checked on 2026-12-14) from GitHub's download. The build checks it against the release's own published hashes.
pub const RUNNER_VERSION: &str = "2.339.0";
pub const RUNNER_SHA256: &str = "f0838d46be1acab720e7d01fdb60ff7b3b5b6c763c3de9d045aadfcbbb4a1599";
/// The distro the runner lives in, and Canonical's Ubuntu 24.04 WSL image with its hash list beside it.
pub const DISTRO: &str = "DreamSuite-CI";
pub const IMAGE_URL: &str =
    "https://cloud-images.ubuntu.com/wsl/releases/24.04/current/ubuntu-noble-wsl-amd64-24.04lts.rootfs.tar.gz";
pub const SUMS_URL: &str = "https://cloud-images.ubuntu.com/wsl/releases/24.04/current/SHA256SUMS";
pub const IMAGE_NAME: &str = "ubuntu-noble-wsl-amd64-24.04lts.rootfs.tar.gz";
/// The labels the kit's gate asks for when HARNESS_RUNNER is own: self-hosted, linux, x64 come with the runner.
pub const LABELS: &str = "harness";
/// The largest image accepted (Canonical's is a few hundred MB).
const IMAGE_MAX: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Debug, Serialize, Clone, Default)]
pub struct Info {
    /// Only offered on Windows x64.
    pub offered: bool,
    pub wsl: bool,
    pub distro: bool,
    pub running: bool,
    pub repo: Option<String>,
    pub private: Option<bool>,
    /// Whether this app's kit carries runner/wsl-runner-setup.sh (kit 2.14.0 or newer).
    pub kit: bool,
    pub note: String,
}

/// Whether this build offers the PC runner (Windows x64 only for now).
pub fn offered() -> bool {
    cfg!(all(windows, target_arch = "x86_64"))
}

/// Reads a Windows tool's output: wsl.exe writes UTF-16LE, most others UTF-8.
pub fn text(bytes: &[u8]) -> String {
    if bytes.len() >= 2 && bytes.iter().skip(1).step_by(2).take(8).all(|b| *b == 0) {
        let u: Vec<u16> = bytes
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16_lossy(&u).replace('\u{feff}', "")
    } else {
        String::from_utf8_lossy(bytes).to_string()
    }
}

/// Whether `wsl.exe --list --quiet` names the runner's distro.
pub fn has_distro(list: &str) -> bool {
    list.lines().any(|l| l.trim().trim_matches('\0') == DISTRO)
}

/// Memory Guard's first step: when the runner's distro is running (wsl.exe --list --running --quiet names it), writes
/// its dirty pages out and drops its clean file cache (Linux /proc/sys/vm/drop_caches, 1 = page cache only), so the
/// WSL machine needs less of the PC's memory. A distro that is not running is never started for this. True when done.
pub fn cache_drop() -> bool {
    if !offered() {
        return false;
    }
    let running = wsl(&["--list".into(), "--running".into(), "--quiet".into()], None)
        .map(|(_, t)| has_distro(&t))
        .unwrap_or(false);
    if !running {
        return false;
    }
    let args: Vec<String> = [
        "-d",
        DISTRO,
        "-u",
        "root",
        "-e",
        "sh",
        "-c",
        "sync; echo 1 > /proc/sys/vm/drop_caches",
    ]
    .iter()
    .map(|x| x.to_string())
    .collect();
    wsl(&args, None).map(|(c, _)| c == 0).unwrap_or(false)
}

/// The hash Canonical's SHA256SUMS gives for the image, if it lists it.
pub fn sum_for(sums: &str, name: &str) -> Option<String> {
    sums.lines().find_map(|l| {
        let (h, n) = l.split_once(char::is_whitespace)?;
        (n.trim().trim_start_matches('*') == name && h.len() == 64 && h.chars().all(|c| c.is_ascii_hexdigit()))
            .then(|| h.to_ascii_lowercase())
    })
}

/// GitHub's answer about a repository: Ok only when it says private, the one place a self-hosted runner is offered.
pub fn private_ok(v: &serde_json::Value) -> Result<(), String> {
    if v.is_null() {
        return Err("GitHub does not show this repository to your GitHub key".into());
    }
    if v.get("private").and_then(|p| p.as_bool()) == Some(true) {
        return Ok(());
    }
    Err("held: this repository is public. A runner on your PC is only for private repositories: on a public one anyone could open a pull request that runs on your machine (GitHub's own warning). Work in <name>_private, and Publish to public sends the finished version out.".into())
}

/// The runner's name on GitHub: dreamsuite- and this computer's name, letters, digits and dashes only.
pub fn runner_name(host: &str) -> String {
    let h: String = host
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(40)
        .collect();
    format!(
        "dreamsuite-{}",
        if h.is_empty() {
            "pc".into()
        } else {
            h.to_ascii_lowercase()
        }
    )
}

/// The fixed arguments that run the kit's script in the distro as root.
pub fn setup_args(repo_url: &str, name: &str) -> Vec<String> {
    ["-d", DISTRO, "-u", "root", "-e", "env"]
        .iter()
        .map(|s| s.to_string())
        .chain([
            format!("REPO_URL={repo_url}"),
            format!("RUNNER_VERSION={RUNNER_VERSION}"),
            format!("RUNNER_SHA256={RUNNER_SHA256}"),
            format!("RUNNER_NAME={name}"),
            format!("RUNNER_LABELS={LABELS}"),
            "IMAGE_OS=dreamsuite-pc".into(),
            "INSTALL_CHROME=1".into(),
            format!("WSL_DISTRO_NAME={DISTRO}"),
            "bash".into(),
            "/root/wsl-runner-setup.sh".into(),
        ])
        .collect()
}

/// The folder the distro's disk lives in: runner/wsl in the workspace (the owner's operations drive).
pub fn disk_dir(workspace: &Path) -> PathBuf {
    workspace.join("runner").join("wsl")
}

/// Runs wsl.exe with fixed arguments, `input` on its standard input, and returns (exit code, output as text).
pub fn wsl(args: &[String], input: Option<&[u8]>) -> Result<(i32, String), String> {
    let mut c = Command::new("wsl.exe");
    c.args(args)
        .stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let mut ch = c.spawn().map_err(|e| format!("wsl.exe could not start: {e}"))?;
    if let (Some(i), Some(mut sin)) = (input, ch.stdin.take()) {
        let _ = sin.write_all(i);
    }
    let mut out = Vec::new();
    let mut err = Vec::new();
    if let Some(mut o) = ch.stdout.take() {
        let _ = o.read_to_end(&mut out);
    }
    if let Some(mut e) = ch.stderr.take() {
        let _ = e.read_to_end(&mut err);
    }
    let code = ch.wait().map_err(|e| e.to_string())?.code().unwrap_or(-1);
    Ok((code, format!("{}{}", text(&out), text(&err))))
}

/// What the PC has now: WSL, the distro, and whether the keep-awake child is running.
pub fn probe(running: bool) -> Info {
    let mut i = Info {
        offered: offered(),
        running,
        ..Default::default()
    };
    if !i.offered {
        i.note = "The PC runner is for Windows for now.".into();
        return i;
    }
    i.wsl = wsl(&["--version".into()], None).map(|(c, _)| c == 0).unwrap_or(false);
    if !i.wsl {
        i.note = "WSL is not installed. Open PowerShell as administrator, run: wsl --install --no-distribution, then restart the PC.".into();
        return i;
    }
    i.distro = wsl(&["--list".into(), "--quiet".into()], None)
        .map(|(_, t)| has_distro(&t))
        .unwrap_or(false);
    i
}

/// Downloads `url` into `dest` and checks its SHA-256 against `want` before keeping it; a mismatch leaves nothing.
pub async fn download(url: &str, dest: &Path, want: &str, say: &(dyn Fn(String) + Sync)) -> Result<(), String> {
    use sha2::{Digest, Sha256};
    let client = reqwest::Client::builder()
        .user_agent("DreamSuite-Harness-Studio")
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(1800))
        .build()
        .map_err(|e| e.to_string())?;
    let mut res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("cannot reach {url}: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("{url} answered {}", res.status()));
    }
    let total = res.content_length().unwrap_or(0);
    if total > IMAGE_MAX {
        return Err("the image is larger than expected; nothing was kept".into());
    }
    let part = dest.with_extension("partial");
    let mut f = std::fs::File::create(&part).map_err(|e| format!("cannot write {}: {e}", part.display()))?;
    let (mut h, mut got, mut shown) = (Sha256::new(), 0u64, 0u64);
    while let Some(chunk) = res.chunk().await.map_err(|e| format!("the download stopped: {e}"))? {
        got += chunk.len() as u64;
        if got > IMAGE_MAX {
            drop(f);
            let _ = std::fs::remove_file(&part);
            return Err("the image is larger than expected; nothing was kept".into());
        }
        h.update(&chunk);
        f.write_all(&chunk).map_err(|e| e.to_string())?;
        if got - shown > 20 * 1024 * 1024 {
            shown = got;
            say(format!("Downloading Ubuntu: {} of {} MB", got >> 20, total >> 20));
        }
    }
    drop(f);
    let hex: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if hex != want {
        let _ = std::fs::remove_file(&part);
        return Err("the Ubuntu image does not match Canonical's published hash; nothing was imported".into());
    }
    std::fs::rename(&part, dest).map_err(|e| e.to_string())
}

/// A keep-awake child: holds the distro running while the runner should take jobs.
pub fn keep_awake() -> Result<std::process::Child, String> {
    let mut c = Command::new("wsl.exe");
    c.args(["-d", DISTRO, "-u", "root", "-e", "sleep", "infinity"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    c.spawn()
        .map_err(|e| format!("the runner's distro could not start: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wsl_lists_in_utf16_are_read() {
        let raw: Vec<u8> = "Ubuntu\r\nDreamSuite-CI\r\n"
            .encode_utf16()
            .flat_map(|u| u.to_le_bytes())
            .collect();
        assert!(has_distro(&text(&raw)));
        assert!(!has_distro(&text(b"Ubuntu\nDreamSuite-CI-old\n")));
        assert_eq!(text(b"plain"), "plain");
    }

    #[test]
    fn the_image_hash_comes_from_canonicals_list() {
        let sums = "2a790896740b14d637dbdc583cce1ba081ac53b9e9cdb46dc09a2f73abbd9934  ubuntu-noble-wsl-amd64-24.04lts.rootfs.tar.gz\nd393  short\n";
        assert_eq!(
            sum_for(sums, IMAGE_NAME).unwrap(),
            "2a790896740b14d637dbdc583cce1ba081ac53b9e9cdb46dc09a2f73abbd9934"
        );
        assert!(sum_for(sums, "other.tar.gz").is_none());
    }

    #[test]
    fn a_public_repository_never_gets_the_runner() {
        assert!(private_ok(&serde_json::json!({"private": true})).is_ok());
        assert!(private_ok(&serde_json::json!({"private": false}))
            .unwrap_err()
            .starts_with("held:"));
        assert!(private_ok(&serde_json::json!({})).is_err());
        assert!(private_ok(&serde_json::Value::Null).is_err());
    }

    #[test]
    fn the_script_gets_fixed_settings_and_no_token() {
        let a = setup_args("https://github.com/o/r_private", &runner_name("TOWER PC!"));
        assert_eq!(&a[..6], &["-d", DISTRO, "-u", "root", "-e", "env"]);
        assert!(a.contains(&"RUNNER_NAME=dreamsuite-towerpc".to_string()));
        assert!(a.contains(&format!("RUNNER_SHA256={RUNNER_SHA256}")));
        assert!(!a.iter().any(|x| x.to_lowercase().contains("token")));
        assert_eq!(a.last().unwrap(), "/root/wsl-runner-setup.sh");
        assert_eq!(runner_name(""), "dreamsuite-pc");
    }
}

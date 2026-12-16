//! RUST AND CARGO, ONE TAP (his card pick: "Installer carries rustup, one tap").
//!
//! The app's installer carries the official rustup-init.exe, pinned by version and SHA-256 (tools/fetch-rustup.mjs).
//! One tap checks that hash again and runs it with fixed arguments: no prompt, the stable toolchain, the minimal
//! profile plus rustfmt and clippy. rustup then downloads Rust and Cargo from static.rust-lang.org itself (rustup
//! checks what it downloads; that is rustup's own behaviour, not re-checked here). With Microsoft's C++ build tools
//! found (vswhere), the default MSVC host is used; without them the GNU host, which needs no Visual Studio (INFERRED to
//! build pure Rust projects; Rust's docs say MSVC needs the build tools, unverified for every crate on GNU).
//!
//! Flow: lib.rs rust_status reads offered/bundled/installed; rust_install checks the hash, runs the installer with
//! args, streams its lines as `rust-progress`, then reads `cargo --version` from ~/.cargo/bin.
//! Works with: lib.rs (rust_status, rust_install), tools/fetch-rustup.mjs (the pins), tauri.conf.json (resources
//! "rustup/"), crew.rs (cargo commands for Rust Missions), ui/app-machine.js (the Rust card), docs/THREAT-MODEL.md.

use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

/// The bundled rustup version (the same pin as tools/fetch-rustup.mjs).
pub const VERSION: &str = "1.29.3";
/// SHA-256 of the bundled Windows x64 rustup-init.exe, from static.rust-lang.org's .sha256 file.
pub const WIN_SHA256: &str = "38027d51d69a5d05493627a0634dbea52d6cd793c8f072d2373d3f4163eec7db";

/// True where the app carries the installer: Windows on x64.
pub fn offered() -> bool {
    cfg!(all(windows, target_arch = "x86_64"))
}

/// Where the bundled installer sits inside the app's resources.
pub fn bundled(resources: &Path) -> PathBuf {
    resources.join("rustup").join("rustup-init.exe")
}

/// Checks a file against the pinned hash; an error names what went wrong.
pub fn check(file: &Path, want: &str) -> Result<(), String> {
    let bytes = std::fs::read(file).map_err(|e| format!("the bundled Rust installer is missing: {e}"))?;
    let got = hex::encode(Sha256::digest(&bytes));
    if got != want {
        return Err(format!(
            "the bundled Rust installer does not match its pinned SHA-256 (got {got}); reinstall the app"
        ));
    }
    Ok(())
}

/// Cargo's home: CARGO_HOME, else .cargo in the user's home folder (rustup's own default).
pub fn cargo_home() -> Option<PathBuf> {
    std::env::var_os("CARGO_HOME")
        .map(PathBuf::from)
        .or_else(|| dirs::home_dir().map(|h| h.join(".cargo")))
}

/// The cargo program rustup puts in place, if it is there.
pub fn cargo_program() -> Option<PathBuf> {
    let p = cargo_home()?
        .join("bin")
        .join(if cfg!(windows) { "cargo.exe" } else { "cargo" });
    p.is_file().then_some(p)
}

/// Runs `cargo --version` and returns its one line, if cargo is installed.
pub fn cargo_version() -> Option<String> {
    let p = cargo_program()?;
    let mut c = std::process::Command::new(p);
    c.arg("--version");
    hide(&mut c);
    let out = c.output().ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).trim().chars().take(120).collect())
}

/// True when Microsoft's C++ build tools are installed (Visual Studio's own vswhere finds the x64 compiler).
pub fn has_msvc() -> bool {
    let Some(pf) = std::env::var_os("ProgramFiles(x86)") else {
        return false;
    };
    let vswhere = PathBuf::from(pf)
        .join("Microsoft Visual Studio")
        .join("Installer")
        .join("vswhere.exe");
    if !vswhere.is_file() {
        return false;
    }
    let mut c = std::process::Command::new(vswhere);
    c.args([
        "-products",
        "*",
        "-requires",
        "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
        "-property",
        "installationPath",
    ]);
    hide(&mut c);
    c.output()
        .map(|o| o.status.success() && !o.stdout.iter().all(|b| b.is_ascii_whitespace()))
        .unwrap_or(false)
}

/// The installer's fixed arguments: no prompt, stable, minimal plus rustfmt and clippy; the GNU host without MSVC.
pub fn args(msvc: bool) -> Vec<&'static str> {
    let mut a = vec![
        "-y",
        "--profile",
        "minimal",
        "--component",
        "rustfmt,clippy",
        "--default-toolchain",
        "stable",
    ];
    if !msvc {
        a.extend(["--default-host", "x86_64-pc-windows-gnu"]);
    }
    a
}

/// Keeps a console window from flashing up on Windows.
pub fn hide(c: &mut std::process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    #[cfg(not(windows))]
    let _ = c;
}

/// One readable progress line from rustup's output: ANSI colours and progress-bar carriage returns taken out.
pub fn line(raw: &str) -> Option<String> {
    let last = raw.rsplit('\r').find(|s| !s.trim().is_empty())?;
    let mut out = String::new();
    let mut esc = false;
    for ch in last.chars() {
        if esc {
            if ch.is_ascii_alphabetic() {
                esc = false;
            }
            continue;
        }
        if ch == '\u{1b}' {
            esc = true;
            continue;
        }
        if !ch.is_control() {
            out.push(ch);
        }
    }
    let t = out.trim();
    (!t.is_empty()).then(|| t.chars().take(160).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_installer_args_are_fixed_and_pick_the_host() {
        let a = args(true);
        assert_eq!(
            a,
            vec![
                "-y",
                "--profile",
                "minimal",
                "--component",
                "rustfmt,clippy",
                "--default-toolchain",
                "stable"
            ]
        );
        let g = args(false);
        assert_eq!(&g[g.len() - 2..], &["--default-host", "x86_64-pc-windows-gnu"]);
        assert!(
            !g.iter().any(|x| x.contains("no-modify-path")),
            "cargo goes on the user's PATH so agents find it"
        );
    }

    #[test]
    fn the_bundled_hash_is_checked() {
        let dir = std::env::temp_dir().join(format!("ds-rustup-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("rustup-init.exe");
        std::fs::write(&f, b"hi").unwrap();
        let hi = "8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4";
        assert!(check(&f, hi).is_ok());
        assert!(check(&f, WIN_SHA256).unwrap_err().contains("does not match"));
        assert!(check(&dir.join("gone.exe"), hi).unwrap_err().contains("missing"));
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(WIN_SHA256.len(), 64);
    }

    #[test]
    fn the_pins_match_the_fetch_tool() {
        let tool = std::fs::read_to_string(format!("{}{}", crate::SRC_TAURI, "/../tools/fetch-rustup.mjs")).unwrap();
        assert!(tool.contains(&format!("RUSTUP_VERSION = '{VERSION}'")));
        assert!(tool.contains(WIN_SHA256));
    }

    #[test]
    fn progress_lines_are_plain_text() {
        assert_eq!(
            line("\u{1b}[1minfo:\u{1b}[0m downloading component 'cargo'").as_deref(),
            Some("info: downloading component 'cargo'")
        );
        assert_eq!(
            line(" 10 MiB /  20 MiB\r 20 MiB /  20 MiB").as_deref(),
            Some("20 MiB /  20 MiB")
        );
        assert_eq!(line("   \r  "), None);
    }
}

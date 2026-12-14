---
id: cargo
name: Cargo (with rustup)
area: Build tool
kind: bundled
licence: MIT OR Apache-2.0
osi: yes
version: rustup 1.29.3 installer bundled with DreamSuite; Cargo and Rust are the newest stable it installs
hosts: static.rust-lang.org while installing or updating; crates.io while a Rust Mission builds
ports: none
keys: none
sources: https://rust-lang.org/tools/install/, https://rust-lang.github.io/rustup/, https://doc.rust-lang.org/cargo/
---
## What it is
Cargo is Rust's build tool and package manager: it builds, checks, tests, formats (cargo fmt) and lints (cargo clippy) a Rust project. It comes with Rust, which the official installer, rustup, puts in place. DreamSuite's installer carries rustup itself, pinned by version and fingerprint, so one tap in Settings (or on the Setup screen) installs Rust and Cargo with a progress bar.

## In a mission
A Mission with a Cargo.toml (at its top or in src-tauri/) is a Rust Mission. Its crew's Build and Test agents may run cargo build, check, test, fmt and clippy, nothing else of Cargo's (no install, publish or run). Updates shows a newer stable Rust with an Update button (rustup update stable).

## Security
The bundled installer's SHA-256 is checked before it runs. rustup downloads Rust from static.rust-lang.org over HTTPS and checks what it downloads. Crates a Mission uses are pinned in its Cargo.lock and checked against OSV like the app's own. Without Microsoft's C++ build tools the GNU host is used, which needs no Visual Studio (inferred to build pure Rust projects; some crates need the C++ tools).

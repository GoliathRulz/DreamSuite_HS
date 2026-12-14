---
version: next
date: 2026-12-14
codename: next
base: ffc27a9aff5a74a90fa0c90d30befe2889e887c8
---
## Summary
Rust and Cargo come with the app: the installer carries the official rustup, and one tap in Settings or on the Setup
screen installs them with a progress bar. Agents on a Rust Mission can build and test with Cargo. The Updates list now
watches every technology built in (Node.js and Rust beside the app, Amazing3D and the rules), and a security release
makes its update Required. Security shows the platform status and the last scan.

## What's new
- Rust and Cargo (Settings, and Install Rust and Cargo on the Setup screen): the installer carries rustup 1.29.3,
  pinned by SHA-256. One tap checks it again and runs it with fixed choices (stable, minimal plus rustfmt and clippy,
  the GNU host when Microsoft's C++ build tools are missing). rustup's lines show under a progress bar; the card then
  shows the Cargo version.
- Cargo in the Catalogue, and Rust and Cargo in Optional installs.
- The crew's Build and Test agents on a Rust Mission (a Cargo.toml at its top or in src-tauri/) may run cargo build,
  check, test, fmt and clippy.
- Updates watches Node.js (bundled; nodejs.org's release list) and, once installed, Rust and Cargo (Rust's stable
  channel), each with where it was checked. Rust updates with one button (rustup update stable).
- Required security updates: when a source marks a newer version as a security release, the update shows Required,
  security, has no Later, and a red bar on every screen stays until it is installed. A Node.js security release makes
  the app update Required, since Node.js comes inside the app.
- Help: Where updates and security alerts come from (OSV.dev, nodejs.org, Rust's stable channel, our own signed
  releases), and Rust and Cargo.

## Changes to earlier features
- Security's header reads Platform status, counts a required security update, and says the scan runs every 6 hours.
- Self-patching installs only signed content updates (the new tool items are never installed by it).
- Help covers the setup changes of 0.1.67: Updating before setup, Close for now, Finish setup and Play the demo.

## How it was validated
- New Rust tests: the installer's arguments are fixed and pick the host; the bundled file's SHA-256 is checked
  (match, mismatch, missing); the pins match tools/fetch-rustup.mjs; rustup's progress lines come out as plain text.
- Tech watch tests: the bundled Node.js version is read from its pin; a newer security release in the same major
  line is Required, an older one is not, and a new major line is never offered; Rust's version is read from the
  stable channel's rust package, not Cargo's own number.
- Crew tests: a Rust Mission's build job gets the five Cargo commands, others get none, and no install or publish.
- rustup-init 1.29.3's flags were read from its own --help, and its Windows and Linux files matched the published
  SHA-256 (2026-12-14). nodejs.org's list and Rust's channel file were read live to confirm their fields.

## Quality check
- Four new threat model rows: a swapped Rust installer, the Rust update, the two new read-only hosts (nodejs.org and
  static.rust-lang.org), and agents running Cargo.
- Nothing from the page reaches a command line; every address is built in.

## Known issues
- Not yet run on Windows by hand: the Rust install (both hosts), its PATH change, and Rust's update.
- The GNU host building most Rust projects is inferred; some crates need Microsoft's C++ build tools.
- OSV findings for the app's own packages still need a new app build to fix; the scan names them.

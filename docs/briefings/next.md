---
version: next
date: 2026-12-14
codename: Next
base: 7a396cb16dc3734c4dea03b4ef1e3d1b5265ebd0
---
## Summary
Dream Street's first test passes the stack check: Rust joins the catalogue.

## What's new
- Rust has a catalogue page (licence MIT OR Apache-2.0, OSI): a desktop app mission names it in src-tauri/Cargo.toml beside Tauri.

## Changes to earlier features
- Run the first test reads the mission's stack card and allowed list again from its files and this app's catalogue before its checks, so a mission made by an older build is not failed for a missing catalogue piece. Only catalogue items its files name go on the card.

## How it was validated
- npm test: 150 Rust tests pass; the stack detector and the mission's stack check both name Rust as rust, the catalogue id.
- Owner's Windows run (0.1.59) showed check:stack failing on Rust; the other four checks passed.

## Quality check
- Not yet.

## Known issues
- None new.

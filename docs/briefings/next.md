---
version: next
date: 2026-12-14
codename: next
base: eca35bcec3df5fc57db2588fc5ab1e206f86d57d
---
## Summary
A deep bug and intrusion check of 0.1.71 found five things to fix, and all five are fixed and tested: one known
weakness in a library, a way to flood the agent bridge, a wrong-try wait that a restart cleared, and two kinds of app
write that a planted link could send somewhere else. The dependency audit now shows no known vulnerabilities.

## What's new
- Nothing new to use. This release is the fixes from the deep check, ahead of calling DreamSuite 1.0.

## Changes to earlier features
- Signing key (Publish to public): the sealing step that sends the key to GitHub now uses dryoc 2.1 instead of
  crypto_box 0.9. crypto_box held curve25519-dalek 4, which has a published weakness (RUSTSEC-2026-0620, fixed in
  5.1.0); dryoc uses 5.1. The sealed result is the same libsodium sealed box GitHub expects.
- Agent bridge: at most 16 requests are handled at once; more are dropped instead of each taking a thread.
- Vault: the wait after wrong tries is kept in vault-tries.json, so closing and opening the app no longer clears it.
- Mission writes: the Mission card, MISSION.md, starter files, the Mission's Reactor rules, the publish record, the
  signing public key, the crew task file, the crew job log and the crew's git exclude list all refuse to write through
  a link. A crew branch that commits its task file as a link to another file can no longer make the app write there.

## How it was validated
- cargo audit: 0 vulnerabilities (4 unmaintained-crate warnings remain, all pulled in by Tauri itself: chrono,
  zbus_names, zvariant, zvariant_derive). npm audit: 0.
- New tests: the sealed key opens with the matching secret key and not with another; a new vault on the same folder
  still makes you wait after wrong tries; a planted folder link stops a Mission rules or publish write; a planted file
  link is never written through and its target stays unchanged.
- cargo test: 206 passed, 1 ignored. npm test (briefing, starters, demo, code docs, screens, Rust) passed.
- Also reviewed with no change needed: the window's CSP and permissions, page inputs, the local servers (127.0.0.1
  only), backup unpack, Mission ids, downloads (every one checked by hash or signature), TOTP replay, and the repo
  for secrets (only test fixtures).

## Quality check
- Each fix is the smallest change that closes it, with its own test. The threat model has a row for planted links and
  updated rows for the vault wait, the bridge and the signing key.

## Known issues
- Windows hand checks still owed on a real PC: Publish to public, Start with Windows, line status, signing key, PC
  runner setup.
- A link swapped in between the app's check and its write, by a program already running as you, is not stopped (that
  program could write those files itself).

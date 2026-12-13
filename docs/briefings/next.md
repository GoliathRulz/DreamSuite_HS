---
version: next
date: 2026-12-13
codename: Sealed Bay
base: e287bcc12b919f5aad403002d4efd58d501a48f9
---
## Summary
The harness now holds each mission to its approved stack, backups are now sealed with a key kept in your vault, each mission has its own block of local ports, the Data screen shows every precheck run on this machine, and every Windows build now runs a real harness run from Set it up to a caught failure before an installer is made.

## What's new
- Sealed backups: each new backup and its file list are sealed with AES-256-GCM in 64 KiB chunks under a backup key the app makes once and keeps inside the vault. The vault must be open to make, test or restore one; a copy of the backups folder shows no file names or contents.
- Port blocks: every mission holds ten local ports of its own (49160 to 49169 for the first, then the next ten, in the dynamic range 49152 to 65535). The launch checklist and MISSION.md show them; How it runs locally offers the first and refuses any other.
- check:stack: saving a mission's stack now writes a stack check into the mission and adds it as the suite check:stack, so every precheck and gate fails on tech outside the catalogue, tech not on the mission card, or a version other than the pinned one.
- The full run test: every Windows build sets up the hello-harness sample in a fresh workspace through the app's own setup script with the Node it ships, runs a real precheck that passes, breaks the code, checks the precheck catches it, and reads both runs back through the Data and Logic map screens. No installer is built unless it passes.

## Changes to earlier features
- Data: the run book also reads this machine's own run log (.harness/runs.jsonl), so prechecks that were never sent to a console show, each run once.
- Backups made before this release stay unsealed and still restore; their line says so.
- Test restore with the vault shut refuses a sealed backup instead of recording a failed test.

## How it was validated
- cargo test: sealed chunk round trip at 0, 1, 64 KiB and odd sizes; a cut, swapped or changed chunk and a wrong key fail; an old plain backup still restores; port blocks given in order, a copied card moved, a full range refused.
- check:stack: its reading matches stack.rs detect() on a project naming every kind of tech; it passes on a saved card and fails on a changed pin, tech outside the catalogue, and approved tech not yet on the card.
- The full run test passed in the cloud on Linux with the shipped Node 26 (setup, pass, caught failure, Data and Logic map).
- npm test (code standard, help pack, Samantha voice re-recorded for the changed help).

## Quality check
- Security: the backup key never leaves the vault and is never a command; restore still needs a fresh 2FA Auth Code; port blocks only narrow what How it runs locally accepts.
- Comments: every new function carries its comment (tools/check-code-docs.mjs).

## Known issues
- Losing the vault loses the key to its sealed backups (recovery codes and a passphrase change keep it).
- The new screens have not yet been checked on Windows by hand.

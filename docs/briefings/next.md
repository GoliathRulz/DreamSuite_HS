---
version: next
date: 2026-12-16
codename: Shields and Stories
base: a9db49f7b518d92cb3220936d322629e3ed6f447
---
## Summary
Help reads like a guide now: each long section opens with an In short summary, details fold away, diagrams and screenshots sit beside the steps, and Read it to me reads a section aloud. The Mission on board gets an encryption level (Post-quantum, Modern or Compatible) with Scan this Mission and Check my server, its signing key card also makes a post-quantum key, and the web Admin installs full screen on a phone.

Update: the web Admin first (Render: Manual Deploy, then Deploy latest commit), then each PC with its Update button. No database change.

## What's new
- Help: In short summaries on the long sections, Show details folds (search opens them, print shows all), Read it to me with Pause and Stop and the sentence being read highlighted, flow diagrams drawn in code and screenshots from sample data.
- Security, Post-quantum: This Mission's encryption level (Post-quantum, Modern, Compatible), with what each one asks of the project, applied with Apply this level (a lower level says what it gives up, takes the 2FA Auth Code and is written to the security record); Scan this Mission lists weak or old encryption it finds (file and line); Check my server tries the handshakes a server offers and says which levels it supports.
- Mission signing key card: also makes an ML-DSA-65 (FIPS 204) key, RELEASE_PQ_SIGNING_KEY, sealed into the repository's secrets like the others, and writes its public half to keys/release-mldsa65.pub.pem. A Mission that already has a key gets only the post-quantum one added; keys reach the vault before GitHub, so a retry after a failure finishes with the same keys. The Dream Street starter's release then adds a .mldsa signature beside the installer and checks it.
- Web Admin: after a page's tour, Walk me through this page becomes a small play button at the top right of the banner, and the last stop says so. Account has Show me the tours again.
- Web Admin installs to a phone's home screen and opens full screen, with safe-area padding at the edges.
- Help and manual guide "Solo developer: work away from your desk".
- Harness Kit 2.28.1: the encryption levels (2.28.1 stops the scan reading the word export in code as a broken cipher, reads an unknown level as an error and checks every kit file is installed) (crypto/: scan, server check, switch, LEVELS.md), the Galaxy S23 Ultra as a core device, and the rest since 2.24.0.

## Changes to earlier features
- Setup: once a Mission has finished setup (remembered per Mission, so a new Mission still gets its setup), the setup wizard and Setup screen no longer take over the app when a step needs attention later; a newer kit is shown as Update the kit (the studio stays open). The Setup screen's buttons have their own names (Set up my project, Save local server), Do it for me takes you to the answers with the cursor in the code box, and Set up my project shows each step as it runs. A project with its own serve.mjs keeps it and setup goes on. A kit file lost from the project now shows Install the kit as to do (kit 2.28.1).
- Updates card: after the app installs an update by itself it checks again and shows the new version; a check that could not reach the release page keeps the last good answer and never reads as Already up to date.
- DreamSuite's own release now carries a second, post-quantum signature (.mldsa) beside the installer, made in the release job and checked before upload.
- Help, the manual, the Admin card hint and docs/ADMIN-SUITE.md name all six web jobs: push this branch, open a pull request, deploy to Render, Azure or AWS, send a test email (they named four).

## How it was validated
- The full `npm test`: versions, lint, the web Admin walk check, the phone fit test (20 pages at 13 core touch devices), the packs, the code docs check, screen tests (axe-core WCAG A and AA), Help shape (no section longer than its baseline without a summary or picture), the wizard test (now also returns to a set-up Mission with an old kit, a finished one with a step open, a control that must still get the wizard, a second new Mission and an old workspace-wide mark), the update tests (now also the Updates card after a self-install) and the Rust tests, including the post-quantum key proving itself.
- The web Admin's own suite on PostgreSQL.
- The kit's crypto selftest (every case holds, including export and unknown-level cases); the scan on DreamSuite's own repository (404 findings with kit 2.28.0, 19 with 2.28.1, all test inputs and URL parsing); npm audit (0) and cargo audit (0 vulnerabilities; 4 unmaintained crates under Tauri, watched in docs/PHASE-0.md) and a real-key signing run on GitHub (sign, then verify against the public key in the app).
- tools/check-kit-source.mjs: the kit matches what SOTC merged, file for file.

## Quality check
- For the user: Help answers first and details second, and the encryption level says plainly what a project and its server must support.
- For security: lowering a level takes the 2FA Auth Code and is recorded; the level switch and scans run only the kit's own scripts on the Mission's folder; Check my server accepts a host name only and says when only a partial check could run (THREAT-MODEL rows for the crypto commands and the post-quantum key).
- Not yet: a check by hand with Narrator and NVDA (in the final test round).

## Known issues
- Carried from 1.11.0 until fixed: see v1.11.0.
- The updater checks the post-quantum signature only from the release after this one, so every PC has the key first.

# Phase 1: the vault and the setup done for you

What this phase has built so far, how it was checked, and what it still owes. The plan is in [PLAN.md](PLAN.md); every
new command has its rows in [THREAT-MODEL.md](THREAT-MODEL.md).

## Built

- **Key vault** (`src-tauri/src/vault.rs`, `totp.rs`). One file, `vault.json`, in the app's own data folder (not the
  workspace agents read). Argon2id with 64 MiB, 3 passes and 4 lanes (RFC 9106, second recommended option) turns the
  passphrase (12 to 256 characters) into the key; AES-256-GCM seals the keys with a fresh 12-byte nonce on every save;
  the header (format, settings, salt) is the authenticated data. Saves go to a temporary file, then a rename.
- **Two-factor** (RFC 6238 TOTP: SHA1, 30 s, 6 digits, one step of drift either side). Making the vault shows a QR
  code (drawn by the page from plain module data) and the key in text; nothing is written until the first code
  matches. Opening, adding a key and removing one each need a fresh code; a code is never accepted twice. Three wrong
  tries start a wait of 1 s, doubling to 300 s. The vault shuts after 15 minutes idle.
- **Commands**: `vault_status`, `vault_create`, `vault_confirm`, `vault_unlock`, `vault_close`, `vault_set`,
  `vault_remove`. They take only a passphrase, a code, a key name (`[A-Z_][A-Z0-9_]{0,63}`) and a value (up to 16 KiB).
  No command returns a key's value.
- **Set it up** (`setup_run`, `src-tauri/engine/setup-auto.mjs`, compiled into the app). With the vault open and a
  fresh code, it does the kit's steps 1 to 4, 6 and 9 for the user through the kit's own setup handler: makes the
  project folder a git repository (`git init -b <branch>`), installs the kit, names the project, turns on the Admin's
  ready tiles (only if not chosen before), records where the checks run and runs the kit's selftest. The user gives
  four answers; the folder, program and script are fixed by the app.

- **First run** asks where the workspace goes (any drive and folder through the system's folder dialog, or Documents)
  and which optional parts the user wants, before anything is made on disk. Later: Change beside Workspace, and Menu,
  Optional installs. Choices are kept in `settings.json` in the app's data folder.
- **Gate health** (`gate_stats`, `src-tauri/engine/gate-stats.mjs`): KPI tiles (pass rate 7 days, gate pass rate and
  first-try pass rate 30 days, median gate run, reds caught before the gate, flaky checks), passed and failed per day
  and median gate minutes per day (14 days, one measure per chart), and the five slowest checks, all counted by the
  kit's own `book.mjs` from the project's run book. Pass and fail colours checked with a palette validator.
- **Tabs under the Line** (2026-12-11): Gate health first, Kit releases second. `kit_releases` now gives each release
  its kind (major, minor, patch against the one before), every change line, its by-hand steps, whether those need
  nothing extra, whether they say how to roll back, the rule ids it names, and which release is the kit in this app;
  the tab has KPI tiles, the weekly chart, a search over every word and Kind / Upgrade / When filters with counts.
- **Help diagrams** (2026-12-11): drawn no wider than 780 px, so full screen keeps their words at reading size. Every
  box (27) opens a card with what the step does and "Read the full explanation", which goes to its own section under
  "Every step, explained" (searchable by Avalon and Samantha). Keyboard: Tab, Enter, Esc.
- **Backdrop** reaches the whole window: two more glows drift in the lower half and the base gradient stays coloured.
- **Drive storage** in the header (`drive_space`, every 30 s): the share of the workspace's drive that is free, teal,
  yellow under 10% free, red under 5% (Goliath, 2026-12-11).
- **Local machine tab** (`machine_health`, `src-tauri/src/machine.rs`, sysinfo 0.40, every 2 s while open): CPU,
  memory, disk activity, network, programs and the workspace drive, each with the harness's slice (this app and every
  process it started) against the rest of the machine; 2-minute charts for CPU, memory and disk; every core; every
  drive with its level; the busiest programs. Harness and rest-of-machine colours passed the palette checks.
- **Owed with the optional installs** (Goliath, 2026-12-11): ticking a part today only saves the choice; when each
  part's installer is built, its install shows a progress bar and a live status line.
- **Windows fixes from the first test**: plain paths instead of `\\?\` (the kit printed no steps, "0 of 0"), and the
  release chart drawn in real pixels (full screen no longer enlarges its text).

## Checked

- `cargo test`: 22 pass, among them the RFC 6238 test vectors, a vault round trip, a wrong passphrase and a changed
  header refused, the slow-down after three wrong codes, the setup answers refused before the kit sees them, and the
  real script run twice against the bundled kit (every step it does comes back done; the second run changes nothing).
- The selftest step took about 18 s on a Linux cloud machine (Node 22).
- The vault dialog and Set it up were driven in Chromium with a stand-in for the app bridge (make, scan, wrong code
  refused and the value field cleared, add two keys, shut; Set it up refused until the vault is open, then the steps
  listed). Not yet run in the Windows app itself.

- Amazing3D now comes from the public repository GoliathRulz/Amazing3D (Apache 2.0), pinned to tag v1.0.0 (ffdb8ae) in `tools/amazing3d.lock.json`. `npm run kit:sync` needs `--amazing3d <checkout>` and checks every file against the repository's `SHA256SUMS`; its LICENSE and NOTICE ship as `kit/AMAZING3D-LICENSE.txt` and `kit/AMAZING3D-NOTICE.txt`. `npm run check:amazing3d` fails when a newer tag is published.

- Updates banner (Goliath, 2026-12-11): at start and every 6 hours the app checks GitHub for a newer DreamSuite build, Amazing3D tag and rules package (Reactive_Harness_Engineering, confirmed by Goliath 2026-12-11) tag; each newer one shows a row with What's new (Get it for the app) and Later, which hides that version until a newer one is out. Install now (Amazing3D and the rules package; Goliath picked signed lists on 2026-12-11): a progress bar and status per row; installs only when `SHA256SUMS` carries the owner's signature and every file matches; the copy before is kept. Amazing3D then runs from a checked live kit in the app's data folder. The rules package is stored in the app's data folder; offering its improvements one by one in the workspace (its UPDATES.md) is still to build. The rules repository publishes `vX.Y.Z` releases with `SHA256SUMS` since its PR 7; until the owner's key is set, releases are unsigned and the app installs nothing.

- Studio shell (Goliath, 2026-12-11: "way more structured", "Don't scroll forever", toolbar, filters, pagination, a dreamland look, collapsible menus with icons; his card "Build it as shown"): a toolbar (search with Ctrl K over sections, rules and releases; drive storage; updates with a count; vault; help; engine state; menu), a left menu in five groups that fold and a slim icon mode (both kept on this computer), one view at a time with a landscape banner, a status bar, and Samantha's tip for each view (can be hidden). Rules and releases show one page at a time (10, 20 or 50) and a new search or filter goes back to page 1. Sections marked "soon" are the ActionHub parts still to bring in. No new command: the shell only calls the ones listed above.
- The five landscape pictures (`ui/art-*.webp`) were made for this app with Google's Gemini image model at the owner's request (2026-12-11). The app makes no pictures itself and has no image model. Their licence position must be checked before the free signing application (every bundled part needs an OSI-approved licence).

- Screen lock (Goliath, 2026-12-11: optional, dreamy, PIN, 2FA or passcode; "30 min lock with no user input. It keeps running in the background though"): Settings, Screen lock. Locks after 30 minutes with no input, from Lock now, and at start once set up; nothing that changes something can run until it is opened, and work keeps running. Opens with the PIN or passcode, the vault's authenticator code while the vault is open, or the vault's passphrase and a code. Details and limits: THREAT-MODEL.md.

## Owed in Phase 1

- The owner (made on the Admin with its own authenticator), the AI roles (the agents the user picks) and GitHub's
  settings (sign-in), so the setup screen can finish on its own.
- Handing a key from the vault to the one process that needs it, for one call (`Vault::with_key`).
- Windows Hello as a second way to confirm (unverified in the webview).
- Signing the kit's own manifest; an append-only audit log of every sensitive step.
- The wait after wrong tries resets when the app restarts; the passphrase's Argon2id cost still limits offline guessing.

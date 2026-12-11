# Phase 0: a signed window that runs the kit

Gate: the window installs and runs signed on Windows, and the open facts below are written down with their sources.

## Built (2026-12-10)

- Tauri 2.13 app; the window may call exactly two commands, `app_info` and `engine_status`, neither taking an
  argument (`src-tauri/build.rs`, `src-tauri/capabilities/main.json`). No file system, shell or network plugin.
- The kit (2.0.0 from SOTC `5be4628cc`, 230 files) is bundled with `KIT-SOURCE.json`; every engine call first checks
  every file's SHA-256, refuses unlisted files and links (`src-tauri/src/manifest.rs`).
- Node v26.15.0 (LTS) bundled as the sidecar, checked against nodejs.org's published SHA-256 when fetched
  (`tools/fetch-node.mjs`).
- The engine runs `start.mjs --status` with a cleared environment (nine named variables kept, no keys), a 30 s limit,
  and no console window on Windows (`src-tauri/src/engine.rs`).
- The workspace `Documents/DreamSuite` (home folder where Linux has no Documents) with `projects`, `kit`,
  `amazing3d`, `runs`, `backups`, `quarantine`; paths that leave it or run through a link are refused
  (`src-tauri/src/workspace.rs`).
- Strict content security policy, frozen prototypes, text drawn with `textContent` only, reduced motion respected.

Proved on Linux (Ubuntu 24.04, Xvfb): 9 Rust tests pass; the window shows kit 2.0.0 verified, Node v26.15.0 and the
kit's nine setup steps; a single byte appended to the bundled `start.mjs` makes the engine refuse to start
("start.mjs does not match the kit's manifest").

Scan (2026-12-10, `cargo audit`, 1,640 advisories, 412 crates): no vulnerabilities; one warning, `chrono` 0.4.46 is
unmaintained (RUSTSEC-2026-0543, no fixed version), pulled in by Tauri's own dependencies. Watched, not ours to swap.

Rename and About (2026-12-10, Goliath: "Go with DreamSuite ... Make the name match the repository. And give me a cool
logo and backdrop/background that looks dreamy"; and the suite was built using Shadows of the Corn as its foundation of
validation, with a link or button to the game). The name is DreamSuite Harness Studio; the mark is `ui/mark.svg`
(icons regenerated from it); the window has a dreamy backdrop (CSS only, still under reduced motion) and an About
popup, opened from a button in the header (Goliath, 2026-12-11 00:22Z: "the about is way to blatant on the front ...
Couldn't we do a button and a popup for that?"); the spot it held now lists the optional installs, each off, with the
phase that brings it. Above them, Kit releases (2026-12-11, Goliath: "Maybe the log of releases? The charts of
things going on"): a bar chart of releases per week over the last eight weeks and the newest five, read by the
no-argument command `kit_releases` from the bundled kit's `CHANGELOG.md` only after the whole kit passes its manifest
check (`src-tauri/src/releases.rs`, 3 tests). Logs: Phase 0 keeps none; the workspace's `runs/` folder is where each
run's log will go, and a Runs page (history, each run's log, its charts) is Proposed for Phase 2 with the dashboard.
Help (2026-12-11, Goliath: a full user's manual and help guide off the main screen with Avalon search, a write-up of
Harness Engineering and RHE and how they are in the package, sources credited at the end including Michael Frenchik's
work, with flow charts and graphics): `ui/help.html` from the header's Help link, 19 sections, four diagrams (people
shown in every one), APA references; search is the kit's pinned Avalon copied to `ui/avalon/` by `tools/sync-kit.mjs`.
Setup first (2026-12-11, Goliath: "Setup should be a screen before you get into the live app and goes away once all
steps are done correct? Then the right side ... give it some purpose"): the setup screen shows until every kit step is
done, then the studio opens by itself (a preview button lets you in meanwhile, since Phase 0 cannot do the steps);
the right side is The rules: the kit's 142 rules in 6 areas and its "Before you call it done" list, read by the
no-argument command `kit_rules` after the manifest check (`src-tauri/src/rules.rs`, 2 tests). A Menu drop-down
holds About, Help, HE/RHE, what is next, Setup and Play.
Its "Play Shadows of the Corn" button calls one new command, `open_game`, with no argument: the address is a
constant in Rust (`GAME_URL`), opened through `tauri-plugin-opener`, and the window holds no opener permission of its
own, so its page can open nothing else. Scan after it (`cargo audit`, 449 crates): still no vulnerabilities; the
opener brings `zbus` on Linux, whose `zvariant`, `zvariant_derive` and `zbus_names` are marked unmaintained
(RUSTSEC-2026-0370, -0371, -0372, warnings, not vulnerabilities). Watched; Windows does not use them.

## Still owed for the gate

- [ ] Windows build and run on the Tower (NSIS installer, per-user install).
- [ ] Self-signed code signing certificate for Goliath's machines (free; Windows trusts it only where it is installed).
- [ ] Check `SHASUMS256.txt`'s own signature against the Node release keys in `tools/fetch-node.mjs`.
- [ ] Updater signing key (Tauri's updater refuses unsigned updates); key kept offline, never in the repository.
- [ ] Switch the kit pin to 2.1.0 once SOTC PR #1059 lands.

## Facts checked (2026-12-10)

| Question | Answer | Source |
|---|---|---|
| Do GitHub artifact attestations stop the Windows warning? | No. SmartScreen weighs the signing certificate and the file's own download history; Microsoft's page names no other provenance | [SmartScreen reputation](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation) |
| Free signing for the public release | SignPath Foundation: OSI licence for every part, no proprietary parts, already released, automated CI build, a code signing policy page, MFA, author, reviewer and approver roles | [SignPath terms](https://signpath.org/terms) |
| Can Codex be held to the workspace? | Partly. `workspace-write` limits writes to the workspace plus `writable_roots`, enforced by the OS (Seatbelt on macOS, bubblewrap on Linux, a native sandbox on Windows); reads are not described as limited | [Codex sandboxing](https://learn.chatgpt.com/docs/sandboxing.md) |
| Can Claude Code be held to the workspace? | Partly. `Read` and `Edit` deny rules cover its file tools and recognised shell commands; its OS sandbox limits writes to the working folders but runs only on macOS, Linux and WSL2, not native Windows, and lets reads reach most of the computer | [Permissions](https://code.claude.com/docs/en/permissions.md), [Sandboxing](https://code.claude.com/docs/en/sandboxing.md) |
| Windows Hello or Touch ID in the app window | Not yet proved. Windows has a native WebAuthn API the Rust side could call directly instead of the web page (inferred, to test on the Tower) | [WebAuthn APIs on Windows](https://learn.microsoft.com/en-us/windows/security/identity-protection/hello-for-business/webauthn-apis) |

What it means for the plan: an agent's own tools can read outside the workspace on every platform, and Claude Code's
writes are not OS-limited on native Windows. So the vault never puts keys where an agent can read them (it never
writes them to disk in the clear and never puts them in an agent's environment), and **Locked mode** (agents run as a
separate OS user or under WSL2) moves up from Phase 5 to Phase 2 for anyone who wants the folder lock to hold against
the agent too.

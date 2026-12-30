# Releasing DreamSuite, and taking over the work

This is the page an AI agent (Claude, Codex or any other) reads to take over DreamSuite and ship a proper release
with no one to ask. Read [AGENTS.md](../AGENTS.md), [PLAN.md](PLAN.md), [THREAT-MODEL.md](THREAT-MODEL.md) and
[CODE-STANDARD.md](CODE-STANDARD.md) first, then the private HQ repository's `notes/NEXT-WORK.md` (what to build next) and
[ART-AND-LOOK.md](ART-AND-LOOK.md) (art and theme rules). Where this page and those differ, those win.

## Publisher checks before dispatch

Before every Windows publication or signed Mac build, use a clean checkout of the merged revision on the
owner Tower with the existing isolated PostgreSQL setup and bundled Node. Run `node tools/tower-release.mjs`
instead of the ordinary queue. It runs the full guarded queue and posts only the result to the commit.
Missing memory readings, restore, screen, Admin database or live sync evidence and skipped required cases
block publication. Both workflows reject a stale status after 72 hours or a different revision. Retain
the detailed logs privately and investigate pressure or growth before releasing. Rehearsals without
credentials can still run before merge.

Follow [Publisher setup](PUBLISHER-SETUP.md). Run the Windows signing rehearsal on protected main before first
publication and after provider changes. Only a reviewed release may request publication. Mac verification builds
both architectures separately. Only the optional protected signing job creates notarized review artifacts.
After signing, the install jobs each run on a fresh GitHub-hosted Mac without signing credentials.
They verify the native image and ticket, copy to Applications, detach the disk, check Gatekeeper,
open a visible window twice with normal quit and remove the app. Require both jobs to pass before
publishing the exact tested images and SHA256SUMS. This checks startup, not all desktop interactions.
Do not replace a previously shipped tag or change the Windows updater feed for a Mac-only download.
Verify installation on a clean device before any public Mac listing.

## 1. The takeover rule

Every major or minor release (x.y.0) ships with everything another agent needs to take over: this page kept true,
the release's briefing, the user manual and Help for every change, the threat model rows, and the business notes in
the HQ repository (`DreamSuiteHE_HQ`, `notes/HANDOFF.md`: releases table, what is open, what comes next). If this
computer or this conversation is lost, nothing should live only in a chat, a local folder or a shared drive.
A patch release (x.y.z) updates whatever it changed on this page and in `notes/HANDOFF.md`.

## 2. Where things live

| What | Where |
| --- | --- |
| Desktop app (Tauri 2, Rust + plain JS) | this repository: `src-tauri/`, `ui/` |
| Web Admin (Node, Postgres) | `web/` here; runs at admin.dreamsuitehe.com on Render |
| Public website, business notes, handoff | `DreamSuiteHE_HQ`: `site/`, `notes/HANDOFF.md`, `tools/releases.py` |
| Harness Kit the app carries | `kit/`, generated from Shadows of the Corn (`npm run kit:sync`); never hand-edit |
| Release briefings | `docs/briefings/next.md` (the coming release), `docs/briefings/vX.Y.Z.md` (shipped) |
| Release build | `.github/workflows/build.yml` (Windows installer, signing, updater feed) |

## 3. Before every commit

The first time in a fresh copy, from this repository's folder (Rust and Node versions: `README.md`, Build it):

```
npm ci
npm ci --prefix web
npx playwright install chromium
npm run node:fetch
```

The last line puts the pinned Node in `src-tauri/binaries/`; without it every Rust check stops at
`resource path binaries... doesn't exist`. On Windows run it in PowerShell, not Git Bash, whose `tar` cannot unpack it.
`kit/` is already in the repository, so `npm run kit:sync` is only for taking a newer kit. The second
line is needed by `npm test` too. The license check reads the web Admin's packages.

DreamSuite applies source comments from `tools/kit-notes/` during sync. File and line references identify the
original upstream bytes. The source and output hashes bind each edit to its reviewed version. The sync stops
before replacing the kit if those hashes or target paths change. For a new upstream version, compare the
affected files with their documented copies, revise the notes and review both digests before syncing again.
Keep the separately pinned Amazing3D tree unchanged. Run the first-install check and harness self-tests after sync.

`npm test` holds every rule (versions, Prettier, ESLint, rustfmt, clippy, web Admin pages and walks, phone fit, the
packs, code docs, every screen with axe, Samantha, lessons, Help shape, wizard, update, connect, setup, `cargo test`).
In a cloud container it can pass the 10 minute tool limit; run it in two halves, each must pass:

```
node tools/check-versions.mjs && npm run lint && node tools/check-web-admin.mjs && node tools/phone-fit-test.mjs \
  && node tools/briefing-pack.mjs && node tools/starters-pack.mjs && node tools/demo-pack.mjs \
  && node tools/sam3d-pack.mjs && node tools/licenses-pack.mjs && node tools/check-code-docs.mjs \
  && node tools/screen-test.mjs
node tools/sam3d-test.mjs && node tools/lessons-test.mjs && node tools/help-shape.mjs && node tools/wizard-test.mjs \
  && node tools/preup-test.mjs && node tools/connect-test.mjs && node tools/setup-test.mjs \
  && cargo test --workspace --manifest-path src-tauri/Cargo.toml
```

Run from the repository root with rustup. The project pins Rust 1.99.0 with Clippy and rustfmt.
Clippy 1.100.1 overflowed its stack on Windows while checking the core crate. Before changing the pin,
run the full workspace lint with warnings denied and the complete test suite on Windows.
Every installer build reports toolchain updates and requires the pinned Clippy check across all targets.
Review stable Rust, rustfmt and Clippy together on every release. Record the versions and the first
failure if the candidate cannot replace the pin. Never silence a lint or relax tests to take an update.

Web Admin tests need a throwaway Postgres (never a real database):

```
node web/server/build-core.mjs --debug
cd web && DREAMSUITE_TEST_DB=postgresql://<user>@127.0.0.1:<port>/<testdb> npm test
```

Any change to `web/` runs these too. A change that adds a database table adds a numbered migration in
`web/server/lib/db.mjs` and a line in `docs/WEB-EDITION.md`.

## 4. Help, the manual, Samantha and her voice

Help is the whole manual. Samantha answers only with sentences from it, and every sentence she can say is recorded
ahead of time. So one change to the words means this chain, in this order:

1. Edit `docs/USER-MANUAL.md` and/or `ui/help.html` (a new section needs a picture, an "In short" line and a TOC link;
   `tools/help-shape.mjs` says what is missing).
2. `node tools/manual-pack.mjs --write`
3. `node tools/help-pack.mjs --write`
4. `node tools/briefing-pack.mjs --write` (after any briefing edit)
5. `node tools/samantha-voice.mjs --models <folder> --python <venv python>`: speaks only new sentences, offline, with
   Kokoro `af_heart` at speed 0.94 (the voice standard; never any other voice or an online text to speech service).
   `<folder>` holds `kokoro-v1.0.onnx` and `voices-v1.0.bin`, checked against the hashes in the tool. Needs Python with
   kokoro-onnx 0.6.1 and soundfile, ffmpeg and Playwright. Where the model files and tools sit on the owner's own
   machines is in the private HQ repository's `notes/HANDOFF.md`. Skipping this step fails `cargo test`
   (`samantha_voice_matches_the_help_page`).
6. `node tools/help-shape.mjs`

Writing for her voice: write sentences, not symbols. Avoid web addresses with `://` and quoted questions inside a
sentence; she reads them badly. Her persona (hellos, treats, cat jokes) is `ui/persona.js`; every line there is
recorded too. A screen walk ("Show me") is in `ui/tours.js` / `ui/walks.js`, a web Admin walk in `ui/webtours.js`;
`tools/check-web-admin.mjs` checks every web page has its walk and Help section.

**Voice in the app.** DreamSuite speaks; it does not listen. There are no voice commands and no microphone use
(checked: no speech recognition or microphone code in `ui/` or `src-tauri/src/`). Speaking is: her recorded clips
(`ui/voice/`), "Read it to me" on Help (`ui/helpshow.js`), and the optional speech engine in Settings that says any
text in the same voice, on the computer, with no network once installed ([SPEECH.md](SPEECH.md)). Settings,
"Samantha talks to me" turns her voice and weather on or off. Adding listening would be a new permission: threat
model row and the owner's yes first.

## 5. The help desk

The help desk is part of the web Admin (`web/server/lib/helpdesk.mjs`, `web/public/desk.js`), switched on per Mission.
Tickets are filed only by signed-in team members with 2FA (never an open form), screenshots are re-drawn as clean WebP
and the original is never kept, and only someone who decides on the Mission's Requirements turns a ticket into a
story. The full rules are in the file's header and in `docs/WEB-EDITION.md`. Changes there run the web tests above.

## 6. Shipping a release

1. **Version in every place.** `tools/check-versions.mjs` lists them: `package.json`, `package-lock.json` (twice),
   the three `Cargo.toml` files, `Cargo.lock` (three crates), `tauri.conf.json`, `web/package.json`,
   `web/package-lock.json` (twice).
2. **Briefing.** `docs/briefings/next.md` describes the coming release (`version: next`, a codename, `base:` = the
   commit of the newest published release). Never rename it before the release: the release job reads it and stops
   if it is missing or its base is wrong. `npm run briefings` after editing.
3. **Docs.** Manual, Help (and Samantha's voice), `WEB-EDITION.md`, `THREAT-MODEL.md` for every change.
4. **Tests** green (section 3) and the pull request merged to `main` (squash).
5. **Tower check.** The owner's test PC runs the release checks on the pushed code; wait for its result when a
   release changes setup, connections or the installer.
6. **Build.** `gh api -X POST repos/GoliathRulz/DreamSuite_HS/actions/workflows/build.yml/dispatches -f ref=main
   -f 'inputs[version]=X.Y.Z'`. The job tests every screen in Edge, builds and signs the installer (updater key and
   the post-quantum key, in the `release-signing` environment; keys are GitHub secrets only, never anywhere else),
   publishes it as Latest with `.sig` and `.mldsa`, and keeps the newest two releases.
7. **Rotate the briefing after it is out:** move `next.md` to `vX.Y.Z.md` (fill validation and quality), write a fresh
   `next.md` whose `base:` is the release's commit, `npm run briefings`, commit through a pull request.
8. **Web Admin.** If `web/` changed, the owner presses Manual Deploy on Render (auto-deploy is off); migrations run on
   start. Each deploy drops the site for a few minutes.
9. **Website.** In `DreamSuiteHE_HQ`: pull the app subtree, `python3 tools/releases.py`, add the release row to
   `notes/HANDOFF.md`, update `site/validation.html` if test results changed, then a pull request to `main` (the site
   deploys from `main`).
10. **Tell the owner** what is live, what each person does (Update on each PC, Render deploy), in plain words.

## 7. Never

Never edit `kit/` by hand; never put a key, code, token or path of the owner's in the repository, a log or a chat;
never skip, weaken or disable a test to get green; never force push `main`; never say "quantum-proof", certified,
guaranteed or unbreakable; never put the key tool on the internet; never open the vault or repair anything silently.
A change that widens what the app can reach needs a threat model row and, if it is the owner's ask that opens a
hole, a plain warning and a safer way first.

### Memory-aware Tower queue

Run npm test from the root for the platform, or npm run test:tower for platform plus Admin after
building the native module and setting DREAMSUITE_TEST_DB to an isolated PostgreSQL test cluster.
The Admin-only queue is npm run test:admin. Never target a customer database. The test fixture resets
its schema. Read current pressure with npm run test:memory.

One queue owns the local scheduling slot at a time. The console records each stage and reading.
On Windows it compares physical memory and commit pressure using the active device settings.
The queue defers starts at the warning line. At the pause line no new stages start until below the
recovery threshold. It lets the current stage finish safely unless emergency pressure requires stopping
its own child tree. A failure remains a failure. Fix the problem and restart validation. Do not lower
the recovery requirement to make the release pass. Other programs and independent CI launchers are
outside this scheduler.

## Required data and memory evidence

Apply [release core B-1 through B-4](RELEASE-CORE.md) to each release. Run the guarded Tower suite
on the final revision against disposable PostgreSQL with the matching native core. Any missing suite,
skipped required case, stale result or unexplained growth blocks publication. Keep baseline, peak,
post-recovery and repeated-cycle readings in private validation. Windows queue summaries retain numeric
peaks only. Summed resident bytes count shared pages more than once. Use physical and commit pressure
for scheduling. Record the before and after observations separately. Confirm an interrupted append,
an unchanged read, retry after a lost response and an out-of-order screen refresh in the same run.

## Windows 2.0.9 publisher notice

While Microsoft setup is pending, the named 2.0.9 release alone can use the explicit pending_209 input on main.
The protected publisher review, Tower evidence, clean install, Ed25519 and ML-DSA-65 signatures still apply.
Windows may show Unknown publisher. Keep SmartScreen enabled and follow local policy. Verify the file hash against
the public validation page. A configured provider, a different version or a signing failure cannot select this path.

### Amazing3D parity

Run `node tools/check-amazing3d.mjs` before packaging and immediately before posting Mac downloads.
For DreamSuite 2.0.9 the initial rules stay at Amazing3D 1.17.16. Check its exact tag, commit and file hashes.
Later packs can be applied after installation. A later tag alone does not change this release.
For other releases, track the newest stable rules tag (v) and separate desktop tag (app-v) with their commits. Update the
lock, use kit:sync with the pinned sources and retest the viewer and crew workflow. Desktop is a separate
optional install. Its version is recorded for compatibility, never used to label the bundled rules.

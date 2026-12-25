# How the line runs

The harness is the environment your AI agents work in: the rules they read first, the checks that stand between a
change and your users, the record of every run, and the habit of turning every failure into a rule. The model writes
the code; the harness decides what ships. This file is the playbook. The rules it cites are in
[`LESSONS.md`](./LESSONS.md); the install and the design are in the manual (`harness/manual/`, or the console's
Install guide and Design manual).

## 1. The line

```
Plan -> Build -> Our checks -> Ready -> The gate -> Merge -> Live
         agent    harness:check  label   hosted CI   one at   deploy step
                  (local, free)          (paid)      a time   tells the console
```

Every change gets four lights in the console: **our checks** (the precheck on our own machine), **the pull request
gate**, **the default branch's gate**, and **live**. Green passed, red failed, yellow running, grey not run. A change
is done when all four are green.

## 2. The pieces

| Piece | File | What it does |
|---|---|---|
| The rules | `CLAUDE.md`, `harness/LESSONS.md`, `PROJECT-LESSONS.md` | What every agent reads before it builds, and the done list |
| The task contract | `.github/pull_request_template.md` | The ask, the impact map, the evidence, the lessons, the docs |
| The settings | `harness.config.json` | The suites in order, `alwaysRun`, `resetPaths`, `freshHours`, `refuseOnEnv`, `speed` (the console's speed allowance and double green target, P-40) |
| The precheck | `harness/bin/precheck.mjs` (`npm run harness:check`) | Runs the suites a change can reach, as the gate does, on our own machine |
| The tracer | `harness/bin/trace-reads.cjs` | Records every file each suite reads |
| The green receipt | `harness/bin/green-receipt.mjs` | Says GREEN or RED for a label from the precheck log: a finished, all-green run on this exact head (P-36) |
| Housekeeping | `harness/bin/housekeep.mjs` | Sweeps a runner machine's plainly temporary leftovers on a schedule and after each run, and names a drive under its free-space floor (R-16) |
| Memory steps | `harness/bin/mem-act.mjs` | Acts on the host's memory while jobs run: drops the guests' cache, pauses then ends a registered job, a stress run last; resumes it under the resume line (R-16) |
| Game-time waits | `harness/bin/game-time-wait.mjs` | A check of a live game waits in the game's own time: a game-time budget, a wall cap, a still clock is a failure, ending on the state it waits for (T-1) |
| Replay and fingerprint | `harness/bin/sim-fingerprint.mjs` | A game's rules replay from a seed and a tape; a seeded random and a step clock for the page; a fingerprint each seed must keep, twice (T-41) |
| Scoped suites | `harness/bin/scope-skip.mjs` | Leaves a feature's slow suites out when the change touches nothing that launches the feature; never a red one (P-37) |
| The chooser | `harness/bin/proven-suites.mjs` | Keeps a pass only when nothing it read changed |
| The gate's steps | `harness/bin/proven-gate.mjs` | Fetches and trusts the records, estimates, forecasts and writes the record, outside the chooser's key (P-4) |
| The meter | `harness/bin/suite-cost.mjs` | What each suite costs (CPU, threads), its budget with the last ten's spread, the run's estimate and alert, a quiet suite named before its wall limit, the heavy slots (P-26, P-30) |
| Ask the harness | `harness/bin/harness-ask.mjs` (`npm run harness:ask -- "<question>"`), `harness.ask.json` | Answers a question from the rules with the lessons and guide sections that hold it: a search, offline, with no AI call, no key and no network, so an agent reads one short answer instead of whole files (W-20). The engine is `harness/ai/avalon.js` (Avalon, Apache 2.0) |
| The tripwire | `harness/bin/gate-loosen.mjs` (`--base origin/main`) | Names every change on a branch that loosens a gate, before its label (P-29) |
| The trail | `harness/bin/decision-log.mjs` | One row per decision for long or unattended work, audited instead of the whole session (W-18) |
| The Reactor | `harness/bin/reactor.mjs` (`next`, `lint`, `init`), `harness/REACTOR.md` | Reactive Harness Engineering: the mechanical rules as small decision tables; says what applies to a change and why, marks a person's decisions, changes nothing (P-35) |
| Carriers | `harness/bin/carrier.mjs` (`plan`, `verify`, `name`) | Plans which ready pull requests land together as Carrier A, B ... (trial merges, stacks, shared files, the ones that go alone and why), checks a carrier TIGHT before its label, and names the next one (P-43) |
| The five measures | `harness/console/value.mjs` | Efficiency, speed to release, accuracy, quality and security from the console's runs, this week against last, each ok, watch or act, so a slide is named before it is a miss (P-44) |
| Requirements channels | `harness/CHANNELS.md` | One channel per goal: the owner's seed, a contract an AI drafts and the owner approves, then the work's pull requests and deployments until the owner closes it. Work started anywhere else joins a channel before it builds. The routes that let a console start an AI, with their requirements and limits. |
| The frame cap | `harness/bin/frame-cap.mjs` | Caps a browser check's page at 15 frames a second (`SUITE_FPS`), for checks that draw 3D (P-26) |
| The sender | `harness/bin/send-run.mjs` | Tells the console about runs, deploys and the read map |
| The gate | `.github/workflows/harness.yml` | The one check before a deploy |
| The console | `harness/console/` (`npm run harness:console`) | The log, the four lights, the meters, what needs you, the runner keys |
| The Admin | `harness/admin/` (`npm run harness:admin`) | The console as its first tile, the Team board between the owner and the AI agents, requirements channels and major releases, Device review (every page as phones, tablets, laptops and desktops), Play tests (the play tester's runs, live), Logic map (a run's suites and how they tie together, live), Security, Server health (a smoke test after each deploy), Page errors, Kit, Accounts, Invite codes, the four inboxes, AI roles, the audit log, your own tiles (`harness/admin/README.md`) |
| The AI roles | `harness/ai/` (`npm run harness:ai`) | Which AI does art, code and QC from one file, `ai.roles.json`; ask by role, never by provider; keys only in environment variables; tokens logged (`harness/ai/README.md`) |
| The agent roles | `harness/AGENT-ROLES.md` | Every role on the line (the AI roles, the advisory model, the driver, the line keeper, the second reviewer, the automated workers, the people), what each may do and where it must stop |
| The setup page | `harness/start.mjs` (`npm run harness:setup`) | Walks every setup step in the browser, checking each one, and writes `harness/SETUP-REPORT.md` |
| The encoder | `harness/bin/encoder.mjs` (`node harness/bin/encoder.mjs --check`) | The one video and audio encoder, FFmpeg, fetched once from a pinned PyPI file and checked by two SHA-256 hashes every time; nothing installed system-wide |
| The selftest | `harness/selftest/run.mjs` (`npm run harness:selftest`) | Proves all of the above on this machine |
| Speech | `harness/speech/` (`npm run harness:speech -- install`, then `say`; `openSpeaker()` from code) | Offline text to speech for a project's apps, spoken walkthroughs and narrated reports: Kokoro 82M (Apache 2.0) on ONNX Runtime (MIT), eSpeak NG (GPL) for words to sounds. Every address, size and SHA-256 is pinned in `pins.json`; nothing downloads until the install; every kept file is checked again before each start (`harness/speech/README.md`) |
| The device size walk | `harness/adaptive/` (`node harness/adaptive/adaptive-run.mjs`; `node harness/adaptive/adaptive-run.mjs selftest` proves it) | For any page people use: each phone upright and sideways, tablet, laptop and desktop in `devices.json`, measured against the Adaptive Framework's rules and photographed, a report that ranks what to fix; the device review point at the precheck and before a merge (`harness/adaptive/README.md`) |
| The Section 508 gate | `harness/section508/` (`node harness/section508/s508-run.mjs --config section508.config.mjs`; `node harness/section508/s508-run.mjs selftest` proves it) | Optional, off until a project turns it on: every listed screen at a desktop and a phone size against the Required rules of `harness/section508/RULES.md` (axe-core WCAG 2.0 A and AA, keyboard reach, no trap, visible focus, motion, captions), a report for screen and print with an ACR draft and the manual list; "tested against", never "certified" |
| Encryption levels | `harness/crypto/` (`node harness/crypto/crypto-scan.mjs .`; `node harness/crypto/crypto-server.mjs <host>`; `node harness/crypto/selftest/run.mjs` proves it) | Holds code and settings to the project's level in `crypto.config.json`: Post-quantum (default; TLS 1.3 with X25519MLKEM768), Modern (TLS 1.3) or Compatible (TLS 1.2 or 1.3, AEAD with forward secrecy), above a floor nobody goes below (no plaintext, no TLS below 1.2, no broken ciphers or hashes, certificate checks on); step-downs per part with their reason; the server check says what visitors really get (`harness/crypto/LEVELS.md`) |
| The validation report | `harness/validation/` (`node harness/validation/validate.mjs`; `node harness/validation/selftest/run.mjs` proves it) | Turns what the checks already wrote (the precheck's suites, the Section 508 report, the encryption scan, `npm audit`) into one hashed report: every test, what it tested, how it came out, its risk and fix, with Security, Bugs and functionality and Section 508 scores and an overall score; any open Critical or High finding is red; exceptions never cover a leaked key, a way round sign-in or a failed installer signature (P-51, `harness/validation/README.md`) |
| The play tester | `harness/playtest/` (`npm run playtest`; `node harness/playtest/play.mjs selftest` proves it) | Plays your pages in Chromium at the walk's devices on a copy on this machine, every move picked here with no model: every screen and control, what went wrong, and your game's numbers over time, live; the Admin's Play tests tile shows each run (`harness/playtest/README.md`) |
| The VR checks | `harness/vr/` (`node harness/vr/run.mjs`; `node harness/vr/selftest.mjs` proves them) | For a WebXR page: a stand-in Meta Quest 3 and a stand-in Apple Vision Pro in a headless browser press Enter VR and hold 36 checks of getting in, comfort and speed, hands (and a look and a pinch), placement, passthrough and sound (`harness/vr/README.md`) |

## 3. The spending procedure (every push, merge, rerun and dispatch)

The hosted CI bills by the minute and every run is time someone waits. The procedure spends minutes only where
something changed, and never gives up a check to do it (W-13).

1. **Before a push,** run `npm run harness:check`. It picks the suites whose read maps reach your changed files
   (committed, staged, unstaged and new), the `alwaysRun` suites, and any suite it has no map for; runs each with an
   empty `resetPaths`; and logs the run. `--dry --why` lists them first. Push once, when they pass. One pull request
   per ask; asks that are ready together share one pull request and one run.
2. **Then run `node harness/bin/gate-loosen.mjs --base origin/main`.** A change it names (a raised limit, a skipped
   test, an ignored failure, a new exemption, a suite taken out) needs the owner's go-ahead and a second reviewer,
   recorded on the branch, or comes out (P-29). **Then run `node harness/bin/green-receipt.mjs`:** it answers from the
   precheck log alone, GREEN only for a finished, all-green run on this exact head (P-36); a fold, a merge or a new
   commit makes it stale, so it runs again before every label and every push onto a labelled pull request.
   **Then put the `ready-for-ci` label on the pull request.** That starts its one hosted run (P-5). No label before the
   work is done. A resolved conflict is pushed at once, before the local checks end: without the label that push runs
   nothing (W-10). After the label, set a check-in for when the run should be done, and read its state then (P-12).
3. **Never push onto a run that is going,** unless the push is needed now: the push cancels it (P-7). Docs and
   evidence commits ride with the next code push.
4. **Merge the default branch into a pull request only for a conflict or just before merging it,** not to stay
   current: each merge is a new run. Merged onto an unmoved default branch, the branch's own run ends in about a minute
   (P-7).
5. **A red run:** find the failing suite from the annotations (P-11), fix it, prove the fix locally, push once. The
   next run reruns the failure and anything whose files changed and keeps the rest. Never rerun to see if it passes;
   never dispatch the whole gate by hand to get a fresh look (a run started by hand runs every suite).
6. **Expensive builds** (a mobile store build, a Mac runner): no dispatch until the build is finished, its local
   checks pass and the owner has seen the screenshots. Never use a paid run to try a fix.
7. **Weekly, and before saying a saving worked,** measure: the console's meters (minutes ours and hosted, where the
   work ran, reds caught before CI, passes kept), the hosted CI's own run list, the always-on host's bill, the AI's
   spend and the time people gave. Write the numbers down (W-1, R-14).
8. **The agents' own tokens:** ask for 5 to 10 runs or pull requests at a time with only the fields needed; save a big
   result to a file and search it; subscribe to events instead of polling; read the docs that govern the task, not all
   of them (W-7).

## 4. Where work runs

Every job has a cheapest safe place, and the line puts it there (`LESSONS.md`, area R):

| Place | Does | Never does |
|---|---|---|
| Your own machines (workstations, a self-hosted runner) | The checks, builds, git work and heavy compute (R-1) | Hold a production secret it does not need (R-11) |
| The always-on host | Serves users; keeps the console, timers and small endpoints (R-2) | Run a check or code under test (P-8; the precheck's `refuseOnEnv` refuses it) |
| The hosted CI | The gate, once per change, when it is ready (P-5) | Try a fix, or run what a kept pass already proves (P-4) |
| Rules in code | Every job with a right answer (R-4) | Guess |
| A small model | Advice where rules fall short, as a note (R-5) | Act on its own |
| The AI agent | Judgement: fixes, design, conflicts, checking the automation (R-6) | Decide what changes the goal or cannot be undone (R-7) |
| People | Decisions that change the goal or cannot be undone, asked once with a recommendation (R-7) | Babysit a run: a check-in does that (P-12) |

A new automated step runs watch-only first and has one switch back to manual (R-9, R-10). Measure the split every week
(R-14): the console's "Where the work ran" meter gives the machine minutes and the hosted cost; add the host's bill,
the AI's spend and people's time in the weekly measure (section 3, step 7). A saving that causes a bug is a fail
(R-13).

## 5. Keeping a pass

A suite keeps its pass from an earlier run only when all of these hold (P-4):

1. The record comes from this repository's harness workflow, and the CI host (not the record) shows that the recording
   run's commit had this run's workflow, tracer, chooser, settings (the suite list aside), `package.json` (its scripts
   aside), `.npmrc` and lockfile.
2. The record was made on the same machine, read whole (P-4, P-6): Node's own binary, the runner image, the system,
   the browser's files and the installed fonts. A machine whose identity cannot be read whole (no font inventory, or
   Windows) keeps no pass, and every suite runs.
3. The suite passed there less than `freshHours` ago, and its trace saw everything it did: no shell or other program,
   no network address but its own loopback servers and version-pinned packages, and an npm script of `node` commands
   only.
4. Every file it read has the same git blob now, every folder it listed holds the same names, everything under a
   folder it copied is the same, and every `git ls-files` it asked for gives the same answer.

Everything else runs. The `alwaysRun` suites run on every push whatever the record says: put every sign-in, account,
admin, money and security suite there, and keep them quick. Every suite starts with its `resetPaths` folders empty, so
no suite sees what another left behind. A suite that reads what another wrote outside those folders brings that suite
along. Missing records, or any error, mean every suite runs.

**Known limits** (choices, D-3): a suite that depends on the date or on chance can keep a pass for up to `freshHours`
after the day it would have failed (give such suites a fixed input, T-3, T-10); what a browser fetches inside a page is
not traced; records are trusted from this repository's own branches only, never from a fork's pull request; a Node
older than 22.15 cannot report module loads, so there every suite runs every time.

## 6. The merge line

1. **One merge at a time,** in an order everyone can see. Each pull request merges the default branch in first and
   waits for green on its final head (P-2).
2. **The next one gets ready while the current one runs:** its local checks pass and its label waits for its slot.
3. **Watch the runner.** A single self-hosted runner takes one job at a time; before an urgent merge, look for a run
   holding it (P-13).
4. **Every open pull request has a driver.** When a driver leaves, name the next one the same day (P-14).
5. **After a merge,** confirm the deploy (P-1): the console's fourth light goes green when the deploy step reports the
   commit.
6. **Stacked pull requests:** when the base merges as a squash, take the base's last tip first (P-21). Search for
   conflict markers before every merge commit (P-20).
7. **Catch up only when it matters, and hold at the third.** Bring the default branch in only when its new commits
   could change what the pull request does (a conflict, a file both changed, a change to which checks run or to
   something it calls); if it would be the third catch-up for one pull request, the line's owner orders the colliding
   work first (P-31). The line keeps a decision trail (`harness/bin/decision-log.mjs`): label, run, red, rerun, merge,
   one row each, with the run or commit as evidence (W-18).

## 7. Checkpoints and handoff

After every major step, update the handoff file (what was built, what was validated and how, what remains, the next
action) and the affected docs, and commit them on the working branch. The checkpoint rides the next code push, never
a push of its own (D-4). A person's check on a real device is recorded apart from the automated checks. A new session
reads, in order: the release notes, the next steps, the architecture map, then `harness/LESSONS.md` and
`PROJECT-LESSONS.md`.

## 8. The console

`npm run harness:console` starts it on `127.0.0.1:8787`. Put it behind your https proxy (set `HARNESS_TRUST_PROXY=1`
there) and keep its data folder (`HARNESS_CONSOLE_DATA`) on a disk that is backed up. The first start prints a
one-time setup code in its own log; the owner uses it once, with a password of 12 characters or more and an
authenticator app.

- **Builds:** every change with its four lights. Click a light for its run.
- **What needs you:** a red default branch, a change that passed and is not live, a run that went quiet, flaky suites,
  a change our checks passed and the gate failed (the precheck missed something), no runner key, no run in a week.
- **Meters:** runs and pass rate this week; minutes on our machines and on the hosted CI, with what ours would have
  cost there (an estimate, labelled as one); reds caught before CI; passes kept and the minutes they saved; the median
  run; the slowest and the flaky suites.
- **Flow log** (P-42): what the harness found in its own flow (flaky suites, suites the precheck let through, a red
  default branch, quiet runs, machine faults), what it did about each, and whether that held: the failure share
  before and after, Fixed once the next runs stay clean, Came back when it happens again. It only makes checks
  stricter on its own: a suite the precheck let through runs in every precheck for 14 days (the precheck reads that
  list with its runner key, `GET /api/harness/flow`). Loosening any check is the owner's call.
- **Runner keys:** one per machine or CI secret. A key is shown once, kept as a hash, sends 240 runs an hour at most,
  and can only add runs, deploys and the read map. Making or cancelling one takes a fresh code.
- **Keeping** (W-14): runs 400 days and 3,000 at most, a red suite's last lines 30 days, prechecks 90 days, deploys 400.
- **Lost authenticator:** on the console's machine, stop it and run `node harness/console/server.mjs --reset-owner`.
  Runs and keys stay; the next start prints a new setup code.

The Admin (`npm run harness:admin`, `harness/admin/README.md`) runs this same console as its first tile at `/console/`,
with the same owner, book and keys, and adds the Team board (an item between two agents waits for the owner's
go-ahead; a red gate run lands there as tier 1), agent keys, the audit log and the project's own tiles. Run one or
the other on the same data folder, not both at once.

## 9. What never to do

- Never skip, disable, quarantine or weaken a check to get green (W-10, W-13).
- Never call a time saving a win until it is measured, and never keep one that caused a bug: write it down as a
  failure (W-13).
- Never run the checks on the production host (P-8).
- Never rerun a red run to see if it passes, push an empty commit, or close and reopen a pull request to start CI
  (P-10, P-11).
- Never force-push a shared branch or rewrite someone else's branch (P-3).
- Never paste a key or a secret in a chat, a log or a tracked file (S-3).
- Never let a test post outward or reach a live service (S-4).
- Never trust a pass record from a fork, or one the CI host cannot confirm (P-4).
- Never write a claim nobody checked (W-1), and name each claim's rung on the evidence ladder (W-18).
- Never let a change that loosens a gate reach its label unnamed, and never write its OK line for an owner who has
  not given it (P-29).

## 10. Upgrading the kit

Download the new kit and run its installer on the repository again. It replaces `harness/` and touches nothing else
of yours: `harness.config.json`, `CLAUDE.md`, `PROJECT-LESSONS.md` and your workflow stay as they are. Compare
`harness/templates/harness.yml` with your workflow and take what changed. The first gate run after an upgrade runs
every suite once (the tools changed, so no old pass is trusted).

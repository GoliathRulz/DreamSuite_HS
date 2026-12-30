# Upgrading the Harness Kit

Written so an AI agent (or a person) can upgrade a repository's harness from any earlier version to this one without
losing the project's own settings. Do each step in order and stop at the first that fails. Never paste a key in a
chat, and never upgrade on a production host.

## Version 2.51.0: a call with a time limit leaves nothing behind

Replace `harness/` as usual. `bin/bounded-run.mjs` is new and nothing calls it until your own code does: send each
timed call that starts a console program through `runBoundedSync`, and have the host watcher end piles found by
`orphanConsoles` (`CHANGELOG.md` 2.51.0). Roll back by calling the program directly again; a watcher switch that only
alarms undoes the cleaning alone.

## Version 2.47.0: motion in the studio's physics

Replace `harness/` as usual. `amazing3d/studio/physics.js` has three more functions (`plantedFoot`, `keepApart`,
`createPuffs`) and nothing calls them until you do. Roll back with the older folder.

## Version 2.44.0: real materials in the studio

Replace `harness/` as usual. The studio has a Real materials button in its inspector (`amazing3d/studio/realism.js`); it
changes no file and nothing runs until it is pressed. Roll back with the older folder.

## Version 2.62.0: the software renderer's settings are part of a pass

Replace `harness/` as usual. On a machine that sets any of the six renderer settings (`CHANGELOG.md` 2.62.0), the
first run after the upgrade keeps no earlier pass, once; elsewhere nothing changes. Roll back by putting back 2.50.0's
`bin/proven-suites.mjs`.

## Version 2.35.0: the eyes agree as the head moves

Replace `harness/` as usual. `harness/vr/` has one more should check, `eyes-agree`, played on every VR page; a warning
fails nothing. Roll back by listing it in a page's `skip`.

## Version 2.33.0: one full run at a time

Replace `harness/` as usual. `bin/suite-cost.mjs` gains `otherRuns()`; nothing calls it until your own runner does.
To use it, have the runner wait before its first suite while `otherRuns()` names any run (P-47). Roll back by
removing that call.

## Version 2.31.0: a local model server with no login, on this machine only

Replace `harness/` as usual. Nothing changes unless `ai.roles.json` sets `"auth": "none"` on the `local` provider, which
is accepted only for a loopback address.

## Version 2.30.0: the validation report

Replace `harness/` as usual. `harness/validation/` is new and nothing reads it until you add the suite
`"validate": "node harness/validation/validate.mjs"` and put `validation-report/` in `.gitignore`
(`harness/validation/README.md`). Roll back by removing the suite.

## Version 2.29.0: package.json's engines line is not a gate key

Replace `harness/` as usual. The first gate after it keeps no pass, once, since the chooser changed; after that a
change to `engines` alone keeps every pass. Nothing to wire.

## Version 2.28.1: fewer false alarms in the encryption scan

Replace `harness/` as usual. Run `check:crypto` again: findings for the word `export` are gone. A waiver you wrote for
one of them can go. No other change.

## Version 2.28.0: encryption levels

Replace `harness/` as usual. `harness/crypto/` is new and nothing else reads it until you add the suite
`"check:crypto": "node harness/crypto/crypto-scan.mjs ."`. With no `crypto.config.json` the level is Post-quantum:
run the scan once and either fix what it finds, step a part down with its reason, or pick another level
(`harness/crypto/README.md`). Roll back by removing the suite.

## Version 2.27.0: licenses are told before outside work enters a build

Replace `harness/` as usual. `LESSONS.md` gains W-22 and line 10 of the done list. If your pull request template
copies the done list, add that line. No script changes.

## Version 2.26.0: post-quantum hybrid signatures for passes and releases

Replace `harness/` as usual. The harness now needs Node 24.8 or later (ML-DSA in `node:crypto`). Nothing else changes
until you turn signing on:

1. On the runner, as the runner's account, in its checkout: `node harness/bin/hybrid-sig.mjs setup-runner --trusted
   <your trusted keys file>`. It makes the key once at `~/.harness/runner-signing.key` (0600), which the precheck reads
   with no setting, and lists its public half in the trusted file (shape: `harness/templates/trusted-keys.example.json`).
   `HARNESS_SIGNING_KEY` (a file) or `HARNESS_KEY_HOME` (a folder) puts the key elsewhere.
2. Commit the trusted file and pass `--trusted <file>` to `green-receipt.mjs`. From then on, only signed runs count.

Roll back by removing the key from the trusted keys file (runs count as before), then deleting the key file.

## Version 2.25.0: the Galaxy S23 Ultra joins the core devices

Replace `harness/` as usual. The device review's core tier now runs two more devices (16, was 14): a Galaxy S23 Ultra
in Samsung Internet upright (384 x 824) and sideways (824 x 384). A suite that names its devices with `--devices
id,id` keeps its own list: add `galaxy-s23ultra-up` and `galaxy-s23ultra-side` to it by hand. Expect two more
screenshots per screen; to leave them out for now, name your devices with `--devices`.

## Version 2.23.0: the Section 508 fix loop, badges, add-ons and switch

Replace `harness/` as usual. Nothing changes unless the Section 508 gate is on. With it on, a run also writes
`loop.json`; `s508-loop.mjs`, `s508-lint.mjs`, `s508-badge.mjs`, `s508-switch.mjs` and `addons/` are new and only run
when called (`harness/section508/README.md`). Roll back by replacing `harness/section508/` with the 2.22.0 copy.

## Version 2.22.0: the Section 508 gate (optional)

Replace `harness/` as usual. Nothing changes until you turn it on: `harness/section508/` is new and nothing else reads
it. To use it, `npm i -D playwright axe-core`, run its selftest, copy `section508.config.example.mjs` to
`section508.config.mjs` (or add a `section508` block to `adaptive.config.mjs`) and add the `check:508` suite
(`harness/section508/README.md`). Roll back by removing the suite.

## Version 2.19.0: the Reactor's hard stops

Replace `harness/` as usual. Nothing changes until you name a row: `reactor.mjs shadow --enforce <row id>` makes that
REFUSE row fail the precheck. Take it back by removing the id.

## Version 2.15.0: Amazing3D's studio gains a Rig workspace

Replace `harness/` as usual. Nothing by hand.

## Version 2.14.0: a runner on a Windows PC inside WSL

Replace `harness/` as usual. Nothing by hand: `runner/wsl-runner-setup.sh` and its guide in `runner/RUNNER.md` are new
and nothing else reads them.

## Version 2.13.2: the device review manual gives the selftest count 25

Replace `harness/` as usual. Nothing by hand: a documentation fix only.

## Version 2.13.1: Ask the harness in a "type": "module" project

Replace `harness/` as usual. Nothing by hand: `bin/harness-ask.mjs` now loads its engine in a project whose package.json
says `"type": "module"` (P-50). Roll back by restoring the old `bin/harness-ask.mjs`.

## Version 2.13.0: a stopped run keeps what it finished, and gives way to the gate

Replace `harness/` as usual. A stop now halts the running suites at once and every finished suite keeps its row; a
run killed hard leaves `partial-<ref>.json` in the log folder, which the next sending run logs and sends once (P-46).
`bin/suite-cost.mjs` gains `watchGate`, `stressBlocked` and their parts (P-47): a project with a stress mode calls
`stressBlocked({ patterns })` before it starts, with its own list of heavy job names, and `watchGate({ onFound })` for
the run. `HARNESS_STRESS_MEM_FLOOR_MB` sets the memory floor (4096 by default). Add
`node harness/bin/fixed-wait-scan.mjs --base origin/main` to the pre-label chain (T-1). Prove it with
`npm run harness:selftest`. To roll back, restore the previous `bin/precheck.mjs` and `bin/suite-cost.mjs`; the scan
has no state to undo.

## Version 2.12.1: the device review works on a fresh project

Replace `harness/` as usual: the device review's own server now serves a folder's index.html once, so a screen at
"/" no longer answers 404 (P-45). Then copy the step "Browser for the device review" from
`harness/templates/harness.yml` into `.github/workflows/harness.yml`, right after "Install the project's packages", so
the gate installs Chromium when the project has `check:devices`. A screen written as "/index.html" to work around the
old server may go back to "/". Prove it with `npm run check:devices` on your machine and one gate run. To roll back,
restore the previous `adaptive/adaptive-run.mjs` and remove the step.

## Version 2.10.5: a lost keep says why

Replace `harness/` as usual: the precheck names why recent passes were not kept (P-4). Nothing to set. Prove it with
`npm run harness:selftest`. To roll back, restore the previous `bin/precheck.mjs`.

## Version 2.10.4: a closing browser is never other work

Replace `harness/` as usual: `bin/suite-cost.mjs`'s mid-run watch keeps counting a process that left the run's tree
while it lives (T-37). Nothing to set. Prove it with `npm run harness:selftest`. To roll back, restore the previous
`bin/suite-cost.mjs`.

## Version 2.10.3: frame time under load is measured, not judged

Replace `harness/` as usual: `vr/run.mjs` reads `HARNESS_STRESS_LOAD` (T-37). If your precheck has a stress mode, set
it in each suite's environment to the busy processes beside it, and keep a quiet pass of the same commit in your
receipt; without it nothing changes. Prove it with `npm run harness:selftest`. To roll back, restore the previous
`vr/run.mjs`.

## Version 2.10.2: the run's own work is never other work

Replace `harness/` as usual: `bin/suite-cost.mjs`'s mid-run watch counts only work outside the run's own process tree
as other work (T-37). Nothing to set. Prove it with `npm run harness:selftest`. To roll back, restore the previous
`bin/suite-cost.mjs`.

## Version 2.10.1: a pass under load counts when it was kept

Replace `harness/` as usual: `bin/green-receipt.mjs` counts a flaky suite's kept row in a load run on the tree as a
pass under load (P-36). Nothing to set. It matters only if your precheck keeps passes in its load runs (by the load in
its identity). Prove it with `npm run harness:selftest`. To roll back, restore the previous `bin/green-receipt.mjs`.

## Version 2.10.0: the Flow log

Replace `harness/` as usual. The console gains a Flow log card and a runner-key read, `GET /api/harness/flow`; the
precheck reads it and runs every suite the precheck let through lately, until its date (P-42). Nothing to set: with no
console the precheck uses its last list in `.harness/flow-force.json`, or none. Prove it with
`npm run harness:selftest`. To roll back, keep the 2.9.0 `harness/` (the book is unchanged; the log is computed from
the runs, so nothing is stored or migrated).

## Version 2.9.0: the precheck runs suites side by side

Replace `harness/` as usual: `bin/precheck.mjs` now runs up to 4 suites at once on a machine of 16 threads or more
(P-41), each in its own worktree of the commit beside the checkout (`.<checkout>-lanes/`, removed when the run ends).
Your suites must be safe side by side, as the gate's lanes already need (P-33): no fixed port shared by two suites, no
file outside the checkout written by two. Prove it with `npm run harness:selftest`, then one `npm run harness:check --
--all` on a clean checkout. To roll back, set `HARNESS_LANES=1` (or pass `--lanes=1`); no file to restore.
## Version 2.8.0: the self-run recipe book

Copy `amazing3d/selfrun.mjs`. Nothing you keep changes: the learned book stays where it is, and its old lines are read
as before. Teach it a recipe built by hand with `--learn <recipe.json>`, and start a new model with `--draft <piece>
--family <family> --front .. --side .. --back .. --out <recipe.json>` (`amazing3d/SELF-RUN.md`). Kit steps need a Character
Rig Kit with recipe.py's `kit` step (L1072). Prove it with `npm run harness:selftest`. To roll back, restore the previous
`amazing3d/selfrun.mjs`; recipe lines in the book are then ignored.
## Version 2.7.0: Amazing3D's rules from rig kit c4a1a66

Replace `harness/` as usual. Only Amazing3D's rule copies change (`amazing3d/rules.json`, `amazing3d/source.json`,
`amazing3d/studio/rules.js`, `amazing3d/studio/kit-source.js`); nothing you keep is touched. Prove it by opening the
rules desk: it names rig kit commit c4a1a66 and holds 984 rules.
## Version 2.6.1: a suite that times its own work never runs on a busy machine

Replace `harness/` as usual. `bin/suite-cost.mjs` gains the strict idle wait (`strict`, `strictNeed`) and the mid-run
watch (`watchIdle`, `busyFloor`); nothing you keep changes until your precheck calls them (T-37). Prove it with
`npm run harness:selftest`. To roll back, call `waitIdle` without `strict` and drop the watch.

## Version 2.6.0: the logic map

Replace `harness/` as usual: the precheck now writes `.harness/live.json` as it runs, and the Admin has a new tile,
Logic map (turn it off in `admin.tiles.json` `off`). Nothing to set. Prove it with `npm run harness:selftest`. To roll
back, restore the previous `harness/` and delete `.harness/live.json` (it is only this machine's last run).

## Version 2.5.0: the play tester

Replace `harness/` as usual: it now has `harness/playtest/` and `harness/admin/playtest.mjs`, and the Admin has a new
tile, Play tests (turn it off in `admin.tiles.json` `off`). For a project with pages, take the setup page's Device
review step again (`npm run harness:setup`): it adds the script `"playtest": "node harness/playtest/play.mjs --config
adaptive.config.mjs"` and `playtest-report/` to `.gitignore`, or add both by hand. It needs Playwright's Chromium, as
the size walk does. Prove it with `node harness/playtest/play.mjs selftest` and `npm run harness:selftest`. To roll
back, restore the previous `harness/`, drop the script and delete `playtest-report/` (it is only this machine's runs).

## Version 2.4.0: speed, double green, let through; channels and releases in the Admin; the device size walk

Replace `harness/` as usual: it now has `harness/console/speed.mjs`, `harness/admin/channels.mjs` and
`harness/admin/releases.mjs`, and the Admin has two new tiles, Requirements channels and Releases (turn either off in
`admin.tiles.json` `off`). Channels are kept under the Admin's folder in `channels/`; nothing to move. The console's board shows the speed chart, double
green and the let-through list with no setup; to change the limits add `"speed": { "allowancePercent": 150,
"slackMinutes": 10, "doubleGreenPercent": 98 }` to `harness.config.json`. Restart the console (or the Admin) to read
it. Prove the kit with `npm run harness:selftest`. To roll back, restore the previous `harness/` and drop `speed`.

The new `harness/adaptive/` (the device size walk) does nothing until you use it: for a project with pages, run
`npm run harness:setup` and take the Device review step (or copy `harness/adaptive/adaptive.config.example.mjs` to
`adaptive.config.mjs`, describe your pages and add the `check:devices` suite by hand, `harness/adaptive/README.md`).
Playwright's Chromium is needed, as for the VR checks. The Admin's Device review tile then shows the pictures.
## Version 2.3.1: a stress run gives a suite that waits for idle cores only the gate's load

Replace `harness/` as usual. `bin/suite-cost.mjs` gains `stressFor`; a precheck with a stress mode uses it for each
suite's busy-process count (T-37). Nothing you keep changes. Prove it with `npm run harness:selftest`. To roll back,
give every suite the whole stress count again.

## Version 2.3.0: Speech

Replace `harness/` as usual: it now has `harness/speech/` (optional, offline text to speech). Run the installer again
(or add by hand) for the script `harness:speech`, `node harness/speech/cli.mjs`. Nothing is downloaded until someone
runs `npm run harness:speech -- install`; it goes to `SPEECH_DIR` or the user's cache folder, never the repository.
Prove the kit with `npm run harness:selftest`. To roll back, restore the previous `harness/` and drop the script; delete
the speech folder (`npm run harness:speech -- where` says where) to free its 420 MB.

## Version 2.2.1: the precheck measures against a fresh default branch

Replace `harness/` as usual. Nothing else changes by hand. A reporting precheck now runs
`git fetch origin +refs/heads/<defaultBranch>:refs/remotes/origin/<defaultBranch>` before measuring, so the machine
needs read access to the remote it already pulls from. To roll back, restore the previous `harness/bin/precheck.mjs`.

## Version 2.2.0: Amazing3D's rules from the rig kit's newest commit

Replace `harness/` as usual. Only Amazing3D's rule copies change (`amazing3d/rules.json`, `amazing3d/source.json`,
`amazing3d/studio/rules.js`, `amazing3d/studio/kit-source.js`); nothing you keep is touched. Prove it by opening the
rules desk: it names rig kit commit 505d56e.

## Version 2.1.0: Ask the harness, a local model, idle suites together

Replace `harness/` as usual. New files: `harness/bin/harness-ask.mjs`, `harness/ai/avalon.js` with
`harness/ai/LICENSE-avalon.txt`, `harness/ai/local.mjs`. Run the installer again (or add by hand) for the script
`harness:ask` and the file `harness.ask.json`; list in it your own guides, as `{"path": "...", "kind": "sections"}`, and
lesson files, as `"kind": "lessons"`. Prove it with `npm run harness:ask -- "when do I label"`.
In `.github/workflows/harness.yml`, the suite loop now reads
`for s in $(node harness/bin/proven-suites.mjs order | node harness/bin/suite-cost.mjs together); do`: copy that line from
`harness/templates/harness.yml` to run the needs-idle suites in one block (T-39). In your `scope.json` for scoped suites,
add `"notes": [...]` with your release notes and lesson folders (P-38). A local model needs `providers.local` with a
private `url`, a `model` and a token in `LOCAL_AI_TOKEN` (`harness/ai/README.md`). Prove all of it with
`npm run harness:selftest`. To roll back, restore the previous `harness/` and the workflow line; `harness.ask.json`
can stay.

## Version 2.0.0: the Amazing3D studio in the Admin

Replace `harness/` as usual. The new files arrive in `harness/amazing3d/` (`studio/`, `help/`, `ground/`,
`STUDIO-GUIDE.md`, `REQUIREMENTS.md`, `HOW-TO-ADD.md`, `help-pack.mjs`) and `harness/admin/amazing3d-studio.mjs`.
One thing changes at once: the Amazing3D tile opens the studio at `/amazing3d/` instead of the rules desk, which stays
at `/amazing3d.html`; change any link of your own to the desk. Who can open it does not change (the owner and the
`admin` role, `amazing3d:read`). To see your models, keep them under `assets/models/` and list them in
`assets/models/library.json` (`harness/amazing3d/HOW-TO-ADD.md` step 6 shows its shape); without it the studio opens on an
empty library. The studio's pages send their own security policy; a proxy in front of the Admin must not replace it.
Read `harness/amazing3d/REQUIREMENTS.md` for the browser and build machine. Prove it with `npm run harness:selftest`,
then open `/amazing3d/` signed in as the owner. To roll back, restore the previous `harness/admin/` and
`harness/amazing3d/`; the library file can stay.

## Version 1.17.1: the self-run build stage

Copy `amazing3d/selfrun.mjs`. Nothing you keep changes. To use the new `build` stage, set `AMAZING3D_KIT` to a
Character Rig Kit checkout that has `tools/recipe.py` and `AMAZING3D_PYTHON` to a Python with bpy, and keep any settings
learned by hand in `learned-seed.jsonl` beside the self-run work folder (`amazing3d/SELF-RUN.md`). Prove it with
`npm run harness:selftest`. To roll back, restore the previous `amazing3d/selfrun.mjs`.

## Version 1.17.0: the VR stand-in waits for each frame to be drawn

Copy `vr/headset.js`, `vr/chrome.mjs`, `vr/run.mjs` and `vr/selftest.mjs` (T-36). Nothing in your VR config changes.
The layer is now drawn at half its old size, so a project check of its own that counted pixels or compared pictures
by size needs its numbers looked at; the kit's own checks read a 32 by 32 grid an eye and are unchanged. Prove it with
`node harness/vr/selftest.mjs`. To roll back, restore the four files.

## Version 1.16.1: sound and effects, the self-run dashboard, the picture decoder

Replace `harness/` as usual: the new files arrive in `harness/amazing3d/` (`cues.js`, `cues-data.js`, `glb-bitmaps.js`,
`selfrun-report.mjs`, `SOUND-AND-FX.md`, and `engine/amazing3d-fx.min.js` with its four licences). Nothing you keep
changes and no script is added. A site that wants sound and effects serves `cues.js`, `cues-data.js` and `engine/`
from its own files; a page with `connect-src 'self'` registers `glb-bitmaps.js` on its GLTFLoader
(`SOUND-AND-FX.md`). Prove it with `npm run harness:selftest`. To roll back, restore the previous `harness/amazing3d/`.

## Version 1.16.0: "local" is the owner's machine, and runner machines clean up on their own

Copy `bin/housekeep.mjs`, `bin/precheck.mjs`, `bin/suite-cost.mjs` (the idle wait now needs half the cores,
T-37; `SUITE_IDLE_CORES` still overrides), `selftest/housekeep.mjs`, `selftest/run.mjs`, `HARNESS.md` and
`LESSONS.md` (R-1 extended, R-16 new). One behaviour changes at once: in a cloud session (`CLAUDE_CODE_REMOTE` or
`CODESPACES`, or `HARNESS_PLACE=cloud`) a precheck that reports now refuses to start (exit 2) unless it is given
`--cloud-why "<why the owner's machine cannot take it>"`, and the reason goes in the run's record as `cloudWhy`. A
`--dry` or `--no-send` run needs none. Tell your agents, or set `HARNESS_PLACE=local` where a cloud session really is
the owner's machine. `bin/housekeep.mjs` is pure functions and changes nothing until you call it: write your sweeps
(folder, name patterns, age in days), protected paths (backups, another agent's checkout) and floors, call
`planSweeps` then `applyPlan` at the end of each precheck and from a scheduled task, and `checkFloors` before a run
starts, refusing it under a floor. List what it plans before the first apply, and show the owner anything old that is
not plainly temporary. To roll back, restore the previous `bin/precheck.mjs` (the cloud refusal) and remove the calls.

## Version 1.15.2: a scope's own bookkeeping does not count as the feature

Copy `bin/scope-skip.mjs` and `selftest/scope-skip.mjs` (P-37). In your callers, pass `scopeFileNew: true` to
`scopeTouched` when the change's base has no scope file, and in your gate leave out a scoped suite that has no record
yet without carrying anything into the run's record (a red one still runs). Your scope may add `ignore` (the rule's own
code, named for the feature) and `tokenIn` (the file endings to read tokens in). To roll back, restore 1.15.1's files.

## Version 1.15.1: a feature's slow suites run only when the feature changes

Copy `bin/scope-skip.mjs`, `selftest/scope-skip.mjs`, `selftest/run.mjs`, `HARNESS.md` and `LESSONS.md` (P-37).
Nothing changes until you use it: it is pure functions. To use it, write a scope file (the shape is in the script's
header) naming a feature's suites and what launches it, then in your precheck's changed-files mode call
`scopeTouched` with the changed files and drop what `splitByScope` leaves out; in your gate, do the same against the
commit's first parent, and pass each suite's newest recorded result so a red one always runs, carrying the left-out
suite's last pass into the run's record. Keep a run by hand or an idle refresh that runs them. It loosens what a run
checks: record the owner's go-ahead first (P-29). To roll back, remove the calls; the scope file can stay.

## Version 1.15.0: Amazing3D's self-run loop

Replace `harness/` as usual: the loop arrives in `harness/amazing3d/` (`selfrun.mjs`, `selfrun-fit.mjs`, `selfrun/`,
`project.mjs`, `SELF-RUN.md`). Add `"harness:selfrun": "node harness/amazing3d/selfrun.mjs"` to `package.json` scripts
if it is not there. Nothing you keep changes: the loop writes only under `.harness/amazing3d-selfrun/` (or
`AMAZING3D_WORK`), which `.gitignore` already leaves out, and starts with an empty learned book. Prove it with
`npm run harness:selftest`. To roll back, restore the previous `harness/amazing3d/` and remove the script.

## Version 1.14.1: every Chrome call has a deadline

Copy `vr/chrome.mjs` and `vr/selftest.mjs` (T-1). Each DevTools call now fails by its deadline, naming the call: 60 s
by default (`launch({ callMs })` or `HARNESS_CDP_CALL_MS` sets it), an eval's own timeout plus 15 s, closing a page
15 s and the browser 10 s before Chrome is killed. A check that waited for good on a page promise that never settles
now fails in seconds and says which call it was. If a check of yours legitimately waits longer than 60 s in one call,
pass a longer timeout to that `eval`. To roll back, restore the two files.

## Version 1.14.0: a green receipt before every label, and the public package follows

Copy `bin/green-receipt.mjs`, `bin/precheck.mjs`, `selftest/green-receipt.mjs`, `selftest/run.mjs`, `HARNESS.md` and
`LESSONS.md` (P-36, W-19). The precheck now records each run's `scope` (how its suites were chosen and the merge base),
which the receipt needs: runs logged before the upgrade are never a receipt, so run `npm run harness:check` once on the
head you mean to label. Then call `node harness/bin/green-receipt.mjs` from the step that applies your label and from
any batch check (`--commit <sha>` for a head not checked out). If an environment of yours is always red on a suite the
gate passes, list it in a file of the shape the script's header shows and pass `--accepted <file>`; each entry needs the
owner's go-ahead, gate proof and an expiry. Pass `--flaky <file>` (a JSON list of suite names) if your console tracks
flaky suites. If you publish your harness rules, follow W-19: version and release-note the public copy in the same
change. Nothing else moves. To roll back, restore these six files: the extra `scope` field is ignored by older readers.

## Version 1.13.6: checkout byte preflight and headless WSL context

Copy `bin/checkout-bytes.mjs`, `bin/headless-environment.mjs`, `bin/precheck.mjs`, `bin/proven-suites.mjs`,
`selftest/checkout-bytes.mjs`, `selftest/headless-environment.mjs` and `selftest/run.mjs`. Precheck now stops before
suites when checkout conversion changed committed LF bytes; run `node harness/bin/checkout-bytes.mjs --repair` to
restore only unchanged, byte-equivalent files (real edits are preserved and reported). WSL precheck rejects inherited
desktop bindings; run it in a child using `env -u DISPLAY -u WAYLAND_DISPLAY -u XDG_RUNTIME_DIR` rather than changing
the desktop. Reuse identity now includes those three variables on every platform, so old proofs cannot be reused;
let normal selection obtain new proof. No Git configuration, data or host configuration changes. Roll back these
seven files as a unit.

## Version 1.13.5: event-driven lane fixture

Copy `selftest/run.mjs` and run the kit selftest on Linux. Copies become ready after the second suite starts;
a slow first suite and bounded third-suite handshake exercise ordering and overlap without a readiness timer.
No production workflow or budget changes. Restore the prior selftest to roll back.

## Version 1.13.2: bounded VR selftest concurrency

Copy `vr/selftest.mjs` to `harness/vr/`. All sample scenarios and injected faults still run; only browser concurrency
changes, using four available CPUs per browser and at most four browsers. No settings or test thresholds change.
To roll back, restore the 1.13.1 `vr/selftest.mjs`; no data or host configuration needs restoring.

## Version 1.13.1: the Reactor's shadow (phase 2)

Copy `bin/reactor.mjs` to `harness/bin/`. To run the shadow, add
`node harness/bin/reactor.mjs shadow --tables harness/reactor.json --dir <a git-ignored folder>` as the last step of
your precheck (never with `|| true`: the tool owns its exit 0). It records and never enforces. To roll back, take
that step out; the day files it wrote can be deleted.

## Version 1.13.0: one package with Amazing3D and RHE

1. The installer adds `harness/amazing3d/`, `harness/packs/` and `INSTALL.md`, and two scripts when missing:
   `harness:3d` and `harness:reactor`. An older `package.json` keeps its own; add those two by hand if you want them.
2. The Admin gains two tiles, Reactor and Amazing3D, on by default. Switch either off in `admin.tiles.json`
   (`"off": ["amazing3d"]`) if the project does not use it.
3. Nothing else changes: your `harness/reactor.json` and every settings file are kept.

## Version 1.11.19: the VR runner's Chrome is gone before its profile is

Copy `vr/chrome.mjs` to `harness/vr/`. No setting changes. To roll back, copy the 1.11.18 file back.

## Version 1.11.18: test what will land

Copy `bin/fresh-merge.mjs` to `harness/bin/` and add the step "Test against the default branch as it is now" from
`templates/harness.yml` before "Tell the console this run started". It needs no new secret: it reads with the run's
own read-only token. To roll back, delete the step.

## Version 1.11.17: a missed press names its target

Carry the new T-38 into agent instructions. Nothing to copy or migrate: when a browser test of yours presses a
target, have it read the element at the press spot just before pressing, say it in a miss, and keep any running count
from what the page kept.

## Version 1.11.16: lanes

Copy `templates/harness.yml` over `.github/workflows/harness.yml`, keeping your own edits; the next run reruns every
suite once, since the workflow's key changed. Lanes stay off until the repository variable `HARNESS_LANES` is set above
1. Before you set it, check every suite takes its ports from the system (port 0) or is on the needs-idle list, then
compare one run at 2 lanes with one at 1 on the same commit. To roll back, set `HARNESS_LANES` to 1 (or delete it).

## Version 1.11.14: transaction retry evidence

Carry expanded T-35 into transaction browser fixtures. Replace arbitrary attempt ceilings
only with actual refusal evidence, unchanged deadlines, stable idempotency keys and exact
payment/grant assertions. Exercise enough real conflicts to cross retry batches. Retain
throttling and failure logs. No production configuration or proof migration is required.

## Version 1.11.13: checkout-order preflight

Add `node harness/bin/checkout-order.mjs --base origin/main --workflow <workflow>`
to the project's pre-release command. It reads Git and the working workflow only.
Use its `addedLiterals` export with the project's authoritative ordered-pattern
matcher to reject new assets shadowed by later exclusions, before a browser run.
Preserve existing sparse entries in order when adding assets. It does not replace
input tracing or authorize reuse. Carry the expanded P-32 and T-36 into agent
instructions: configured browser identity, complete measurement windows and
legal game-driving fixtures. No credentials, production data or proof migration.

## Version 1.11.11: browser readiness and navigation evidence

Carry the expanded T-36 guidance into browser checks only when their failure
evidence calls for it. Preserve geometry, hit tests and time limits, follow
committed navigation loaders across redirects, and retain actual game-route
coverage. No runtime, credentials or runner configuration change is needed.
Carry W-13's one-shot canvas measurement guidance into performance investigations;
a context hint is a candidate optimization, not evidence that a stall is repaired.

For an evidenced headless display fault, compare the same source with inherited
desktop display settings removed only from the isolated browser process. Keep the
old launcher for rollback. Give the repaired launcher its own fingerprinted path
and content, then obtain fresh normal validation; never carry old-environment
proof into the new configuration. This is conditional guidance, not an instruction
to alter a working desktop or production host.

## Version 1.11.7: bulk Blender projection guidance

Carry the character-authoring snapshot and bulk attribute-write guidance into
projection recipes. No runner, credentials or acceptance threshold changes.

## Version 1.11.6: precise model sizing

Use `char-rig/model-scale.mjs` with the project's own pinned THREE instance when
fitting detached actors. It measures posed surfaces, scales uniformly and grounds
them once at load. Retain failed-load stand-ins and verify actual exported models.
This does not repair a changed rig or replace visual/device acceptance.

## Version 1.11.5: explicit character tiers

Carry the updated game-model acceptance procedure into each game's design.
Every used character requires Original, PC Version and Phone Version library roles.
Implement device-aware selection before download; preserve identity and world size
across tiers. Runtime integration and device evidence remain project work.
No runner or credentials change.

## Version 1.11.4: game-model acceptance

Copy `char-rig/GAME-MODEL-ACCEPTANCE.md` and the updated character authoring entry point.
Before approving game assets, record target-game sizes, preserve original masters,
protect faces during optimization and require equipped PC/mobile resource and
populated-device evidence. Existing assets are not grandfathered into approval.
This documentation update changes no runner, credential or suite-selection code.

## What you need

Version 1.11.15 excludes incomplete and stress work from CPU baselines. Keep all run journals.
The unchanged budget needs three completed passing measurements. Run the mixed-history selftest.


Version 1.11.5 makes lesson checks read CRLF and LF identically, including their
stale-holder checks and generated index. No configuration or data migration is needed.

Version 1.11.3 bounds the console's statistics working memory by processing one tree and
tool environment at a time. Retained runs, storage format, authentication and pass reuse
are unchanged. No host heap setting or data migration is needed. The selftest includes
3,000 runs of 400 suites under a 256 MB heap cap.

- The new kit, unzipped beside the repository (the folder that holds `install.mjs`, `CHANGELOG.md` and
  `VERSION.json`).
- The repository checked out on a new branch with no uncommitted changes (`git status` is clean). The upgrade is one
  pull request, so it can be reverted alone (LESSONS.md R-15).
- Node 20 or later and git.

## The steps

1. **Read the versions.** The new kit's version is in its `VERSION.json` ("version") and the newest heading of its
   `CHANGELOG.md`. The installed one is in the repository's `harness/VERSION.json`; if that file has no "version",
   the installed kit is 1.0.0 or earlier. Write both down: they go in the pull request.
2. **Dry run.** `node <kit>/install.mjs --target <repository> --dry`. It prints the two versions, every change
   between them with its BY HAND steps, whether the gate workflow differs from the new template, and any settings
   the new version has that `harness.config.json` lacks. It changes nothing. If it says DOWNGRADE, stop: the
   repository has a newer kit than the one you were given.
3. **Install.** `node <kit>/install.mjs --target <repository> --add-config-keys`. It replaces `harness/` whole, adds
   only the settings that are missing (with their defaults, keeping every value already there), and never touches
   your workflow, `CLAUDE.md`, `PROJECT-LESSONS.md` or the pull request template beyond what the dry run said.
4. **The gate workflow.** The installer never overwrites `.github/workflows/harness.yml`. Compare it with
   `harness/templates/harness.yml` (`git diff --no-index .github/workflows/harness.yml harness/templates/harness.yml`)
   and bring in every change the changelog names, keeping the project's own lines (its branch, extra setup steps,
   secrets). If the project never changed its workflow, copying the template over it is the whole step.
5. **The steps by hand.** Do each BY HAND line the dry run printed, for every version between the two.
5a. **From before 1.10.0:** the Admin is new. `npm run harness:admin` replaces `npm run harness:console` (same
   owner, book and runner keys); the installer adds the `harness:admin`, `harness:setup` and `harness:ai` scripts when missing.
   Running `npm run harness:setup` afterwards walks the new steps (the Admin's tiles and your live site's address)
   and changes nothing done. Security, Server health and Page errors read the site from `admin.tiles.json` "site"
   (`harness/admin/README.md`, "Your live site"); without it they say "not set up". The Console and the Team board
   are the owner's only from 1.10.0: a project that gave them to another role in its own copy of `roles.mjs` keeps
   its change by hand.
   The AI roles are new too: the setup page's AI roles step writes `ai.roles.json` (provider and model names and key
   variable names, never a key); put each key in its environment variable and run `npm run harness:ai -- check --live`.
6. **Prove it.** `npm run harness:selftest` (the kit works on this machine), then `npm run harness:check` (the
   project's suites, as the gate will run them). A suite named as leaving files in its temp folder is a fault to fix
   in that suite. If the project has VR pages (from 1.3.0, `harness/vr/`): `node harness/vr/selftest.mjs`, then `node
   harness/vr/run.mjs`, which plays them on both stand-in headsets from the project's own `harness.vr.json` (an upgrade
   never changes that file). A check that newly fails is a fault in the page, as the changelog's BY HAND lines say;
   never skip it to get green.
7. **Open the pull request.** Its description names: the version before and after, each BY HAND step and how it was
   done, the selftest and precheck results, and anything left for a person (for example a key to rotate on the CI
   host). Label it for the hosted CI the way the project's rules say.
8. **If something regresses,** revert that one pull request on a fresh branch from the default branch (LESSONS.md
   R-15) and report what failed; never edit a check or its record to make it pass.

## What an upgrade never does

It never deletes anything outside `harness/`, never overwrites `harness.config.json` values, the workflow,
`CLAUDE.md`, `PROJECT-LESSONS.md` or the pull request template, never sends a key anywhere, and never runs a check on
a host whose production marker (`refuseOnEnv`) is set.
For frozen headless timelines, bin/rendered-operation.mjs provides bounded real frame requests and discarded 320x200 JPEG output. Keep the existing assertion deadline and geometry. The caller owns browser cleanup. Do not combine it with an unnecessary PNG polling loop.

For 1.11.12 console users: active credentials are the default Runner keys view.
Canceled keys move to Key Trash Bin and expire seven days after cancellation on
the next board read or save. No migration is needed. Historical runs remain; a
rollback never restores an expired credential.

Version 1.13.3 fixes Windows selftest fixtures only. Replace selftest files; keep all runtime gates and proof records.

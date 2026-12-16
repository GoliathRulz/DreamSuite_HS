# The Section 508 gate

An optional part, off until a project turns it on. It tests every screen a project lists against the Section 508
rules (`RULES.md`: Required, Optional and Helpful tiers, each rule with its WCAG success criterion), writes a report
for the screen and for print with an ACR draft, and fails when a Required rule fails. It says "tested against",
never "certified": no tool can certify Section 508 conformance.

| File | What it is |
| --- | --- |
| `RULES.md` | The rules, the tiers, the honest limits and the manual list |
| `s508-run.mjs` | The gate: `run` (default), `tick`, `badge` and `selftest` |
| `s508-switch.mjs` | On, off, state, view, tick and badge for a project (it never loads the project's config or code), one line of JSON each: what a desktop app or script calls |
| `s508-badge.mjs` | Ten badge designs (wide, round, small), made only from a passing run whose build has the manual list ticked |
| `s508-loop.mjs` | The fix loop: `fix-contract.md` (mechanical fixes for the AI, judgment for a person, two fix runs then a person), proposed pre-check rows (`s508-proposed.json`), the manual list's ticks (`s508-manual.json`) |
| `s508-lint.mjs` | The pre-check: the rules a person approved (`section508.precheck`), read from changed HTML files before any run |
| `s508-report.mjs` | The report: `report.html` (screen and print), `report.md` (a fix list), `acr-draft.md` |
| `section508.config.example.mjs` | Describe your screens, or reuse `adaptive.config.mjs` |
| `addons/` | The Helpful tier's drop-in for any web page: text size, high contrast, pause all motion, reading ruler, narration levels |
| `selftest/` | A page of planted faults and a clean page: the gate proves itself on them |
| `browser-guard.mjs` | The kit's guard that stops any browser a run started, byte for byte as in `adaptive/` |

## Turning it on

```sh
npm i -D playwright axe-core && npx playwright install chromium     # Node 18 or newer
node harness/section508/s508-run.mjs selftest --out s508-report/selftest   # every planted fault found
cp harness/section508/section508.config.example.mjs section508.config.mjs  # then list your screens
node harness/section508/s508-run.mjs --config section508.config.mjs
```

Or `node harness/section508/s508-switch.mjs . on`: it uses `adaptive.config.mjs` when there is one, else writes
`section508.config.mjs` for your pages, and adds the script, the suite and the ignore line (never over yours); `off`
takes it out of the suites and keeps every file; `view` gives the latest run, the fix loop, the manual list and the
badges. By hand: add `"check:508": "node harness/section508/s508-run.mjs --config section508.config.mjs"` to
package.json and `check:508` to `harness.config.json`'s suites. A run exits 1 on any Required finding not accepted,
and 2 when it could not run. Every run writes `results.json` with a run id and a SHA-256 of its findings, so a report
and any badge made from it can be traced to the run.

## The fix loop

After every run, `fix-contract.md` in the report folder lists the mechanical fixes for the AI (a missing language, a
focus ring, a landmark) and what waits for a person (the words of alt text and labels, colours, captions, motion, and
anything still failing after two fix runs). Fix, then run again with `--only-failed`. When a fault is gone, the gate
proposes a pre-check row in `s508-proposed.json`; a person approves it by adding its rule to `section508.precheck`, and
`node harness/section508/s508-lint.mjs --config section508.config.mjs <changed .html files>` then catches it before any
run. A person ticks the manual list for a build with
`node harness/section508/s508-run.mjs tick --item 1 --by "<name>"` (items 1 to 7, kept in `s508-manual.json` with who
and when, and shown on the report).

## Badges

`node harness/section508/s508-run.mjs badge --design 1` (designs 1 to 10) writes `s508-report/s508-badge-1.svg` from
the latest `results.json`. It refuses, with the reason, unless that run passed, the config names a `build`, and all
seven manual items are ticked for that build. The badge says "Section 508 tested, WCAG 2.0 AA", the build and the
date, and its title and metadata carry the run id and SHA-256, so it traces to its report. It never says certified or
compliant. A later run that fails makes it out of date: make badges again after each passing run.

## The add-ons (Helpful tier)

Copy `addons/a11y-addons.js` and `addons/a11y-addons.css` into the site, link them, and add a button with
`data-a11y-open`. It opens a panel (a disclosure, nothing traps focus) with text size (100 to 200%), high contrast,
pause all motion (also pauses playing video and sets `data-a11y-still` on `<html>` for the page's own scripts), a
reading ruler and narration levels (Off, Alerts only, Alerts and where I am, Guide me) through one polite live region.
The page calls `A11yAddons.alert(text)` and `A11yAddons.where(title, tip)` for its own events. Choices stay in
localStorage. No outside service and no network call; checked under `default-src 'none'; script-src 'self';
style-src 'self'`. Reading aloud is off unless the project passes its own `speak(text)` to `A11yAddons.mount()` (add
`data-manual` on the script tag and call mount yourself); the kit never turns on the computer's voice. Text size grows
text sized in rem or em, not text fixed in px. A dyslexia-friendly font is not included: its licence is to be checked
before any font ships.

## What a pass means, and what it does not

A pass means no automated finding on the screens listed, at a desktop and a phone size. Only a person can finish the
manual list (a real screen reader, the meaning of alt text and captions, plain words, time limits, errors, audio,
flashing); the report has it as a table to tick. The ACR draft says Does Not Support where a check failed and Not
Evaluated everywhere else until a person has done the manual list.

If Playwright or axe-core live somewhere else: `PLAYWRIGHT_MODULE=/path/to/playwright`, `AXE_PATH=/path/to/axe.min.js`;
another Chromium: `CHROMIUM_PATH=/path/to/chrome`.

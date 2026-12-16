# The Section 508 gate

An optional part, off until a project turns it on. It tests every screen a project lists against the Section 508
rules (`RULES.md`: Required, Optional and Helpful tiers, each rule with its WCAG success criterion), writes a report
for the screen and for print with an ACR draft, and fails when a Required rule fails. It says "tested against",
never "certified": no tool can certify Section 508 conformance.

| File | What it is |
| --- | --- |
| `RULES.md` | The rules, the tiers, the honest limits and the manual list |
| `s508-run.mjs` | The gate: `run` (default) and `selftest` |
| `s508-report.mjs` | The report: `report.html` (screen and print), `report.md` (a fix list), `acr-draft.md` |
| `section508.config.example.mjs` | Describe your screens, or reuse `adaptive.config.mjs` |
| `selftest/` | A page of planted faults and a clean page: the gate proves itself on them |
| `browser-guard.mjs` | The kit's guard that stops any browser a run started, byte for byte as in `adaptive/` |

## Turning it on

```sh
npm i -D playwright axe-core && npx playwright install chromium     # Node 18 or newer
node harness/section508/s508-run.mjs selftest --out s508-report/selftest   # every planted fault found
cp harness/section508/section508.config.example.mjs section508.config.mjs  # then list your screens
node harness/section508/s508-run.mjs --config section508.config.mjs
```

To make it a suite: add `"check:508": "node harness/section508/s508-run.mjs --config section508.config.mjs"` to
package.json and `check:508` to `harness.config.json`'s suites. A run exits 1 on any Required finding not accepted,
and 2 when it could not run. Every run writes `results.json` with a run id and a SHA-256 of its findings, so a report
and any badge made from it can be traced to the run.

## What a pass means, and what it does not

A pass means no automated finding on the screens listed, at a desktop and a phone size. Only a person can finish the
manual list (a real screen reader, the meaning of alt text and captions, plain words, time limits, errors, audio,
flashing); the report has it as a table to tick. The ACR draft says Does Not Support where a check failed and Not
Evaluated everywhere else until a person has done the manual list.

If Playwright or axe-core live somewhere else: `PLAYWRIGHT_MODULE=/path/to/playwright`, `AXE_PATH=/path/to/axe.min.js`;
another Chromium: `CHROMIUM_PATH=/path/to/chrome`.

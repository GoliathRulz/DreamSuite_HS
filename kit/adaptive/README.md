# The device size walk (the Adaptive Framework)

Any project with a screen gets looked at the way its users hold it: this part opens the pages in Chromium dressed as
each device in `devices.json` (phones upright and sideways, tablets, laptops and desktops: size, touch, user agent,
safe-area insets), measures every screen against the framework's rules (`ADAPTIVE-FRAMEWORK.md`, section 3), takes a
picture of each, and writes a report that ranks what to fix first. It is the kit's device review point: run it at the
precheck and before a merge, and look at the pictures.

| File | What it is |
| --- | --- |
| `adaptive-run.mjs` | The runner: `run` (default), `report` and `selftest` |
| `adaptive-scan.js` | The in-page measure: one function, `adaptiveScan(options)`, that never changes the page |
| `adaptive-report.mjs` | The report: `report.html`, `report.pdf`, `lesson-drafts.md` |
| `devices.json` | The device matrix: sizes, insets, the turn, touch, user agent, tier (`core` on every change, `full` before a release) |
| `adaptive.config.example.mjs` | Describe your pages: screens, states, variants, turns, accepted findings |
| `adaptive-lessons.example.json` | The lessons file's shape: lessons that change the next run by themselves |
| `selftest/` | A page of planted faults and a clean page: the walk proves itself on them |
| `ADAPTIVE-FRAMEWORK.md` | The framework: every rule, the matrix, the procedure |

## Start

```sh
npm i -D playwright && npx playwright install chromium     # Node 18 or newer
node harness/adaptive/adaptive-run.mjs selftest --out adaptive-report/selftest   # every planted fault found
cp harness/adaptive/adaptive.config.example.mjs adaptive.config.mjs   # then describe your pages
node harness/adaptive/adaptive-run.mjs --config adaptive.config.mjs   # the core matrix
```

A run exits 1 when it finds anything that blocks use (P1), so it can be a suite: add
`"check:devices": "node harness/adaptive/adaptive-run.mjs --config adaptive.config.mjs"` to package.json and
`check:devices` to `harness.config.json`'s suites (P-15). Then look at every picture in `adaptive-report/shots/`:
the scan proves what can be measured, only eyes judge the look (section 7). A headset (Quest 3, Vision Pro) is the VR
checks' part (`harness/vr/`), not this one. The setup page's Device review step does all of this for you
(`npm run harness:setup`), and the Admin's Device review tile shows the pictures.

If Playwright lives somewhere else: `PLAYWRIGHT_MODULE=/path/to/playwright`; another Chrome or Chromium:
`CHROMIUM_PATH=/path/to/chrome`. Options are in the runner's header.

This folder is written by the proving ground's generator from its own framework, so it is never edited here.

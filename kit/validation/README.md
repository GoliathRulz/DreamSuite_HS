# Validation report (`harness/validation/`)

The standard for any software made with this kit: **every build is tested before it reaches production, and what the
tests find is fixed, or an exception is written down and approved by the project's leads.** This part turns what the
project's checks already wrote into one report a person can read, with three scores and a green or red light.

| Command | What it does |
|---|---|
| `node harness/validation/validate.mjs` | Writes `validation-report/report.json`: every test, what it tested, how it came out, its risk and what fixes it, with the scores |
| `node harness/validation/validate.mjs --json` | Writes the same file and prints only the scores, as one line of JSON |
| `node harness/validation/selftest/run.mjs` | Proves every scoring rule and reader on samples |

Options: `--root <folder>` (default `.`), `--build <id>` (default the first 12 characters of the HEAD commit), `--out <file>`.

## What it reads

It runs no tests of its own. Each source is optional:

- `.harness/runs.jsonl`: the newest finished precheck. Each suite is one test. A suite last run on an older commit
  than HEAD counts as **old**, a skipped one as **skipped**.
- `s508-report/results.json`: each Section 508 finding (required rules High, optional rules Low).
- `crypto.config.json`, when the project has one: the encryption scan (`harness/crypto/`), which only reads files.
  A blocking finding is High, a warning Low.
- `validation-report/audit.json`: the output of `npm audit --json`, written by the project. The kit makes no
  network call; whether to ask a registry is the project's choice.

A suite's area comes from `harness.config.json`, `"validation": { "areas": { "<suite>": "security" } }`, or else from
its name (words like secur, secret, audit, crypto, csp, auth, sign mean Security; 508, a11y, access mean Section 508;
anything else is Bugs and functionality).

## How it scores (`scoring.mjs`, the same code the Admin uses)

- Three areas: **Security**, **Bugs and functionality**, **Section 508**. Each score is the share of its tests that
  passed. Only a pass counts: skipped, old and failed tests do not.
- An area is **red** while any failed Critical or High finding is open, whatever its score. An area with nothing
  tested is red with no score.
- The **overall** score is the lowest of the three. Overall is red when any area is red.
- Info findings are listed but not scored.
- A failed finding with an approved **exception** that has not run out stops turning its area red, but it still does
  not count as passed. A release made that way shows "Released with exceptions".
- Some findings can never be excepted: a leaked key or secret, a way round sign-in, a failed installer signature.
- A finding closes only when a newer build passes the same test (the Admin's Validation center holds this). Nobody
  marks one fixed by hand.

## The report

`report.json` holds `v`, `runId`, `name`, `build`, `commit`, `started`, `precheck`, `items`, `scores` and `sha256`,
a SHA-256 over every other field, so a reader can prove the report is unchanged since it was made. Each item has its
`key`, `area`, `test`, `what` (what it tested), `outcome`, `risk`, `detail`, `fix` (what fixes it) and
`noException`. The report names tests and findings only: no keys, no logs.

## Turn it on

1. Add a suite: `"validate": "node harness/validation/validate.mjs"`, run after the checks.
2. Optionally map suites to areas in `harness.config.json` as above.
3. Add `validation-report/` to `.gitignore`.

Roll back by removing the suite. Nothing else reads the folder.

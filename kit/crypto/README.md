# Encryption checks (`harness/crypto/`)

Holds a project to the encryption level it picked: **Post-quantum** (the default), **Modern** or **Compatible**, all
above a floor nobody goes below. [LEVELS.md](LEVELS.md) says what each level asks.

| Command | What it does |
|---|---|
| `node harness/crypto/crypto-scan.mjs .` | Reads the project's code and settings (no code runs, nothing connects) and fails on anything below its level |
| `node harness/crypto/crypto-server.mjs example.com` | Opens four TLS handshakes to a live server and says whether it meets the level (Node.js 24 or newer) |
| `node harness/crypto/crypto-switch.mjs . level pq` | Sets the level for an app or a script (keeps the step-downs, adds the check); `state` and `scan` read where it stands, as one line of JSON |
| `node harness/crypto/selftest/run.mjs` | Proves every rule, level and waiver on a sample with planted faults |

## Turn it on

1. Copy `crypto.config.example.json` to `crypto.config.json` at the project's root and pick the level. No file means
   Post-quantum.
2. Add a suite: `"check:crypto": "node harness/crypto/crypto-scan.mjs ."`.
3. A part that cannot reach the level gets a step-down in the file: its path, its level and the reason. A single line
   can be waived with a comment on it or the line above, `crypto-level: allow <reason>`; every waiver is listed.
   The floor is never waived (a checksum that guards nothing is the one exception, and it is listed too).

Roll back by removing the suite.

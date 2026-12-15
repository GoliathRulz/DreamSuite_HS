# Code and release documentation standard

The owner's rule (Goliath, 2026-12-13): the AI fully comments and explains the code, what each function does, the
flow, and how functions relate to each other, so the next agent (or person) can pick the work up fast; and every
release is fully documented, with an overview of what is in it and any change to what earlier releases did. Both are
enforced by checks, not left to good intentions. Loosening either check needs the owner's approval.

## 1. Every source file has a header

The first comment of the file (`//!` in Rust, `//` or `/* */` in JavaScript, `#` in Python) says:

- what the file is for, in a sentence or two;
- `Flow:` the order things happen in it (who calls in, what it does, what it hands back);
- `Works with:` the other files or modules it calls or is called by.

## 2. Every function has a comment

The comment sits directly above the function (attributes such as `#[tauri::command]` may come between) and says what
the function does in at least five words. Where it is not obvious, it also says what goes in, what comes back, and
what calls it or what it calls. Test functions are named for what they prove and need no comment.

## 3. Comments never hold secrets

No keys, tokens, passwords or private addresses in any comment, as everywhere else in the repository.

## 4. Every release has a briefing

Before a release build, `docs/briefings/next.md` describes it. It starts with `base:` and the commit of the release
it follows (the commit the newest release tag points at), so a briefing can never be reused for a second release, and
it has these sections, written for the owner in plain business language:

| Section | What it says |
|---|---|
| `## Summary` | What this release does, in a few sentences |
| `## What's new` | Each new feature, one line each |
| `## Changes to earlier features` | What works differently from earlier releases, and why; "None" if nothing |
| `## How it was validated` | The automated tests and checks that passed, and what was looked at by hand (screens rendered, runs made) |
| `## Quality check` | In business terms: what was checked, what it means for the user, what is still unproven (for example, untested on Windows) |
| `## Known issues` | What ships with a known fault or limit; "None known" if nothing |

The release build refuses to publish without it (`node tools/check-briefing.mjs --release <base commit>`), and the
release's GitHub page and the app's Mission Briefing screen both show it. After the release, the next change renames
`next.md` to `v<version>.md` so the history stays in the repository and in the app.

## 5. How it is held

`node tools/check-code-docs.mjs` runs first in `npm test`. It fails on a file without its header (`Flow:` and
`Works with:`), a function without a comment of five words or more, or a comment that looks like a secret.
Generated and vendored files are not checked: `kit/`, `ui/vendor/`, `ui/avalon/`, `ui/help-pack.js`,
`ui/voice/lines.js` and `samples/`.

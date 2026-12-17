# Clean code standard

A core rule of this repository, on every platform it builds for (the desktop app, the web Admin, the engine scripts,
the tools and the starter Missions): the code reads well to anyone who opens it. Every file, function and named
constant says what it is for and how it fits with the rest; the structure is small files by area; nothing in the code
says who asked for it or when; and the same formatters and linters hold every change. Every release is fully
documented too. Checks hold all of it, not good intentions, and loosening any check needs the owner's approval.

## 1. Every source file has a header

The first comment of the file (`//!` in Rust, `//` or `/* */` in JavaScript and CSS, `#` in Python) says:

- what the file is for, in a sentence or two;
- `Flow:` the order things happen in it (who calls in, what it does, what it hands back);
- `Works with:` the other files or modules it calls or is called by.

A CSS file starts with a comment saying what it styles. A file split into parts says which part it is and names the
others, and each part says what it reads from the parts before it and what it gives them.

## 2. Every function has a comment

The comment sits directly above the function (attributes such as `#[tauri::command]` may come between) and says what
the function does in at least five words. Where it is not obvious, it also says what goes in, what comes back, and
what calls it or what it calls. Test functions, inline or in a `<module>_tests.rs` file, are named for what they prove
and need no comment.

## 3. Every named constant has a comment

A named constant (in JavaScript an `UPPER_CASE` name at the top of a file or of its wrapping function, in Rust every
`const` and `static`) has a comment saying what it holds and why: above it, at the end of its line, or above the first
line of its group (lines with no blank line between them share one comment). Shared state that more than one part of a
script sets lives in one named object with its comment, never in loose names.

## 4. Comments say what and why, never who or when

Comments and code name no person: the author is credited once, in [AUTHORS](../AUTHORS) and the README. A comment
never quotes an ask or says when it was made, who picked it or which review found it; that history belongs in the
pull request and the release briefing. A date in a comment stays only when it is an outside fact the code depends on:
the day a source was checked (written "checked on"), a timestamp or example value, a spec or release date, or an
epoch.

## 5. Comments never hold secrets

No keys, tokens, passwords or private addresses in any comment, as everywhere else in the repository.

## 6. Small files, short lines

A source file has at most 1,500 lines; a bigger one is split by area, in steps, with every test run after each step,
and never in the same change as a feature. A comment line has at most 120 characters; the formatters hold code lines
to the same width (a long string may run past it, as the formatters allow).

## 7. One formatter for each language

Prettier formats JavaScript and CSS (`.prettierrc.json`: width 120, single quotes, trailing commas) and rustfmt formats
Rust (`src-tauri/rustfmt.toml`: width 120). Generated files and `kit/` are left as their tools write them. Run
`npm run format` before a commit; `npm test` refuses unformatted code.

## 8. Linters with no warnings

ESLint (`eslint.config.mjs`, the recommended rules) checks JavaScript, and clippy checks Rust with every warning an
error. A rule is turned off for one line only, with the reason on that line, never for a file or the repository.

## 9. Cleanup never rides with a feature

Formatting, splitting and renaming land in changes of their own, with the full tests after each, so a review can see
that behaviour did not move.

## 10. Every release has a briefing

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

Before the release build, the kit in `kit/` must be the one Shadows of the Corn has merged:
`node tools/check-kit-source.mjs --sotc <Shadows_of_the_Corn checkout>` fetches SOTC's main and fails unless the kit's
commit is on it and every kit file matches main's byte for byte (Amazing3D's part comes from its own pinned repository).
A kit taken from a branch that has not landed is for testing only, never for a release.

## 11. How it is held

`npm test` runs `npm run lint` (Prettier, ESLint, rustfmt and clippy) and then `node tools/check-code-docs.mjs`, which
fails on a file without its header, a function or named constant without its comment, a person's name or a history
note in the code, a file over 1,500 lines, a comment line over 120 characters, or a comment that looks like a secret.
Generated and vendored files are not checked: `kit/`, `ui/vendor/`, `ui/avalon/`, `ui/help-pack.js`,
`ui/voice/lines.js` and `samples/`.

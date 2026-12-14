---
version: next
date: 2026-12-14
codename: next
base: d5fab990c9e105b8c86fd5a54aad69128b7ec069
---
## Summary
A proven Mission can now go public: Publish to public copies a release from its private repository to its public
twin as a new major version, after six checks and a 2FA Auth Code, and Home draws it as Deep Space past the station.
Every push is scanned for keys first, and a Mission rule can hold a push that breaks it. Each Mission keeps a shared
glossary that agents, you and Samantha all use. Agents can read the line for you when you are away, DreamSuite can start
by itself when you sign in to Windows, and it makes a public app's signing key and puts it on GitHub for you.

## What's new
- Publish to public (Home, under Mission Control): for a Mission whose repository ends in _private. Checks the public
  twin exists (with a prefilled github.com/new link), the release is proven (clean, on main, equal to GitHub, green
  receipt), an open source licence is at the top, and no file holds anything shaped like a key. Then, with a 2FA Auth
  Code, it pushes one commit of the tree to the public repository as the next major version (v1.0.0 first), with no
  private history. The record is kept in the Mission's .harness/publish.json.
- Deep Space on Mission Control: a dashed lane past the station to a planet that shows the public version, or not yet.
- Secrets scan before every push: the lines a push adds are scanned for key shapes (agents' Push a branch and the
  first push); a hit holds the push and names the file and line, never the value.
- Mission rules that hold a push: a rule can say "hold a push when a file matching this pattern changes" or "when an
  added line matches this pattern" (optionally only in some files). The app writes it into the Mission's Reactor table
  and refuses a push that breaks it. Adding a check needs no code; changing or dropping one needs a 2FA Auth Code.
- Glossary: every new Mission starts with GLOSSARY.md and an AGENTS.md rule to keep it (Matt Pocock's grill-with-docs
  practice). Rules shows This Mission's words with search, add, change and remove. Samantha answers "what is X" from
  the Mission's words first, then DreamSuite's own glossary in Help. The agents' MCP instructions point at it too.
- Line status for agents: a read-only line_status tool. Ask your agent "how is the line?" and it gets runs now,
  changes in flight with their stage, failures being fixed, what needs you, the week's pass rate and the last change
  live. Titles and counts only. Security, Agent keys can let it work while the screen is locked (2FA Auth Code).
- Start with Windows (Settings): DreamSuite opens at sign-in. A PC runner you left on starts again once an anonymous
  GitHub read shows the repository is not public. The lock and vault stay shut until you open them.
- Amazing3D 1.2.0 from the public Amazing3D repository (signed release, every file checked against its SHA256SUMS):
  the studio's Rig workspace (rig any model, face points, weights brush, Size slider), 3MF export, the part picker and
  shape guides, with rules up to L1110 and the newer studio moves.
- Harness Kit 2.17.0 (was 2.12.2), from Shadows of the Corn's main after carrier AL: the WSL runner script (2.14.0),
  so the PC runner card can now set up a runner; the fixed-wait scan in the precheck; the rest of 2.13.0 to 2.17.0 as
  its change log says. The 2.12.2 fix (Ask the harness in a "type": "module" project) is kept, now as rule P-50.
- Signing key for public releases (Publish card): the app makes a Tauri signing key, seals it to the public
  repository and adds it as two GitHub Actions secrets, keeps a copy in the vault and shows the public key. Each step
  you do on GitHub has its link and directions on the card. Never replaces a secret that is there.
- Help, the manual and training lessons 16 and 17; Samantha's voice re-recorded for the new help.

## Changes to earlier features
- Device review says Portrait and Landscape instead of upright and sideways (cards, groups, filters, picture text).
- A public snapshot keeps every file's bytes exactly as committed on Windows too (core.autocrlf is off for the
  export), found by the Windows build's test.
- Stopping the PC runner now also stops it coming back at the next sign-in.
- The Render deploy hook is checked on its parsed address (https, api.render.com, no port or user part, under /deploy/,
  no dot segments) instead of a text prefix, after the Amazing3D app's security scan. DreamSuite was checked against
  that scan's other five findings: its codes refuse replays, its one local server catches bad addresses, and it has no
  forwarded-for lockout, setup-without-password or blocking scrypt to fix.

## How it was validated
- Publish tests: public names, next major version, licence detection, a tree and push scan that skip big and binary
  files, and a snapshot pushed to a local bare repository with one commit and no private history.
- Rules tests: a check becomes one Reactor row and only Mission rows hold a push; bad checks are refused.
- Glossary tests: words read and written with the rest of the file kept, a fresh file, a clash in any case, a file
  without the heading.
- Signing key tests: a made key signs what the app's own updater check (minisign-verify) accepts and needs its
  password; a sealed secret opens only with the repository's key; names and passwords are checked.
- Line status test: the summary is short, names stages and failed suites, and never carries log lines.
- The MCP tool list test now expects eight tools.
- Browser checks with stand-in data: Deep Space drawn past the station, the rule check form, the publish card.

## Quality check
Nothing reaches a public repository without the owner's code and six passing checks, and only a snapshot of the tree
goes. A push that adds a key is held. Agents read the line but cannot change it, and behind the lock only when the
owner allowed it. Starting at sign-in opens nothing: the lock and the vault stay shut, and the runner restarts only for
a repository GitHub does not serve publicly.

## Known issues
- Publish to public, Start with Windows and line status are untested on Windows; the Run key and the runner restart
  after a real reboot are owed a hand check.
- Start with Windows runs at sign-in only: a computer that restarts and waits at the sign-in screen runs nothing until
  someone signs in.
- Backup recovery sheet, second-drive copy and the weekly test restore are partly built and not in this release.
- The PC runner card's setup has never run on a real Windows PC: owed a hand check.

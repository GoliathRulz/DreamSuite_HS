---
version: next
date: 2026-12-13
codename: Flight Plan
base: 8f16fb76a10411be13f070bfa7f2781182957de2
---
## Summary
Every mission now has a Stack panel, showing what it is built with. The app reads it from the project's own files, with no AI and nothing run, or you pick a starting shape for a new project. A new Catalogue screen lists the tech missions may use, with a page for each. New tech comes in through one checked path that ends with your 2FA Auth Code. A new Data screen shows the mission's run book and makes, test-restores and restores its backups.

## What's new
- Stack panel under each mission's launch checklist. "On the card" shows what the mission is built with. "Found in its files" shows what package.json, Cargo.toml, requirements.txt, pyproject.toml, go.mod, a Dockerfile, render.yaml and GitHub Actions workflows name, with the file each came from.
- Use what was found puts the catalogue items found in the files on the card.
- Starting shapes for new projects: web game, web app with a server, API, static site and desktop app. Each is made only of catalogue items.
- Not sure: suggest one picks a shape from the purpose words and says which word decided it. It is a fixed word list in the app, not an AI.
- Before and after: every stack change shows both, then needs a 2FA Auth Code to save.
- MISSION.md now lists the stack.
- Catalogue screen (Workspace in the side menu): a page for each of Node.js, three.js, PostgreSQL, Render, GitHub, GitHub Actions, Resend, Tauri 2 and LM Studio, covering licence, pinned version, hosts, ports, keys by name, where changes are watched and which missions use it.
- The new-tech path: ask with a reason and an exact version; the app drafts the page, then Check it tests the licence (OSI-approved), OSV advisories for that version and a threat model row in the asking mission; approve with a 2FA Auth Code. Removing is the reverse, and only once no mission uses it.
- Data screen: the run book's counts and a filtered, paged, read-only table of its runs; the app's own data folder by name and size.
- Backups per mission: Back it up now (a SHA-256 for every file, newest five kept), Test restore (every file checked, then removed) and Restore into quarantine (a 2FA Auth Code, never overwrites).
- Mission releases: each mission lists its own release tags (<mission-id>-vX.Y.Z), newest first, read from its .git folder; each opens its GitHub release page.

## Changes to earlier features
- The launch checklist's first step now also needs a stack on the card. A starter mission reads its stack from its files when launched.
- The mission card gains the stack, the starting shape and when the stack was saved. Older cards read as before, with an empty stack.

## How it was validated
- Rust tests passed, including new tests that read every catalogue page and match it to the catalogue list, walk a request through every check, approval and removal (refused while a mission uses it), keep only a mission's own version tags in version order (other tags and links refused), make a backup that test-restores file for file (node_modules left out, a changed list caught, a restore that leaves the mission untouched, only five kept), refuse a run book query that is not fixed words, and new tests that read a stack from sample files (with an item outside the catalogue marked and left off), check that every shape uses only catalogue items, refuse an unknown shape and test the suggestion words.
- The Data screen, with a run book and two backups, was rendered and checked for empty space.
- The Catalogue screen and a request with a failed check were rendered with sample data and checked for empty space.
- The Stack panel was rendered with sample data: found items, an item outside the catalogue, a suggestion and the before and after.

## Quality check
- The app only reads fixed file names inside the mission's own folder, never through a link, at most 256 KB per file. It runs nothing.
- The page names only "found" or a shape id; the items are worked out in the app, never taken from the page.
- Only catalogue items are saved, and a save needs a fresh 2FA Auth Code. New threat model rows cover the stack, the new-tech path, release links, the run book view and backups.
- Not yet tried on your Windows desktop.

## Known issues
- Backups are not encrypted: they are as private as the workspace folder. They are made when you press the button; scheduled backups come later.
- The AI proposal from a connected agent is not built yet. For now the suggestion is the app's own word list.
- The harness inside each mission does not yet fail on tech outside the catalogue; for now the app shows it on the Stack panel and leaves it off the card. That check belongs in the kit and comes next.
- The OSV check has not been run against the live service from this build machine's tests; it uses the same call as the Security scan.

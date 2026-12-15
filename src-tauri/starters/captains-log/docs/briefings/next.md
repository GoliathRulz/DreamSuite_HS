---
version: next
date: 2026-12-13
codename: First Entry
base: 0000000000000000000000000000000000000000
---
## Summary
The first release of {{NAME}}: a personal log on your own computer where you write dated entries with a mood, tag them and search them, started from DreamSuite's Captain's Log starter.

## What's new
- Write entries with a mood; each gets a stardate (the year and the day of the year).
- Tag entries with #words, search the text and filter by a tag.
- Delete an entry you no longer want.

## Changes to earlier features
- None: this is the first release.

## How it was validated
- The seven tests pass (`npm test`): stardates, tags, entries kept after reopening, search and tag filters, refused input, delete, and the web API end to end on 127.0.0.1.

## Quality check
- Your entries stay on this computer in data/log.json, which never goes into the repository.
- The log answers only on this computer, and entries are always shown as plain text, so a pasted script cannot run.

## Known issues
- No sign-in: the log must stay on 127.0.0.1. Editing an entry is not in this first release.

---
version: next
date: 2026-12-15
codename: next
base: fc5723bcb9c68f4b401bc8d2af5cf4f4849ad330
---
## Summary
When GitHub says the saved key cannot see the new repository, the wizard now reopens the key step with a plain warning and a button to GitHub's new key page, instead of a dead end; the same for a key without the Workflows permission, and every key how-to now lists Workflows.

## What's new
- Put it on GitHub: if Send it up finds the saved GitHub key cannot see the repository, a popup lists the seven steps to make a new key that includes the repository (with a button to GitHub's new key page), part 2 opens again with a warning, and Open GitHub's new key page opens github.com/settings/personal-access-tokens/new. Saving a new key closes the warning.
- Put it on GitHub: GitHub's refusal of workflow files (a key without the Workflows permission) gets the same popup and reopened key part, worded for Workflows. The new key page now opens pre-filled (name DreamSuite; Contents, Pull requests and Workflows Read and write) using GitHub's documented token URL parameters; the owner still picks the repository.

## Changes to earlier features
- Fixed: after a successful Send it up, the wizard went back to part 3 (and a second press said the repository already has work). It looked only at repo_found, which is empty once the Mission card names its repository; the Missions list now carries pushed (origin points at the card's repository, set only after GitHub took the push).
- The Make it page now always offers Open GitHub's new key page (fixed address by id, THREAT-MODEL setup row).

## How it was validated
- Mock browser walk: Send it up throwing GitHub does not show reopens part 2 with the warning; npm test (cargo tests, screen test, code docs).

## Quality check
- The page passes only an id to setup_fix_open; no address comes from the page.

## Known issues
- The rest of the wizard on Windows (AI helpers, GitHub, GitHub settings) still to be walked by Goliath.

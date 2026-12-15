---
version: next
date: 2026-12-15
codename: next
base: 395be973a8b834ea2114043491e812fb3e10ea36
---
## Summary
The GitHub settings page does more for the owner: the first push also makes the ready-for-ci label, the label step has its own Make it for me button, the runner key is copied the moment it is made, and the key steps start from GitHub's pre-filled page.

## What's new
- Send it up also makes the ready-for-ci label (same 2FA Auth Code), so GitHub settings starts at the runner key. A label that could not be made leaves the push done.
- GitHub settings, label step: type a 2FA Auth Code and press Make it for me (new command mission_label_make: one fixed POST to GitHub's Create a label, which takes the Pull requests write the key already has, per GitHub's REST docs). By hand stays as the fallback.
- A GitHub key GitHub no longer takes (expired, deleted, mistyped: answered 401 or Bad credentials) at Send it up gets the same popup and reopened key part.

## Changes to earlier features
- Give the app a GitHub key: the pre-filled key page button is the main button; the steps now say only what is left (pick the repository, expiry, Generate) and name the repository.
- Runner key: copied to the clipboard as soon as it is made, with the next steps in the status line.
- Your Admin's address: Skip (my Admin runs on this computer) is the main button; Done, I added it for an Admin with a web address.
- Protect main: also ticks Require a pull request before merging (kit manual install.html), and says what to do when harness-gate is not in GitHub's list yet.

## How it was validated
- Full mock walk of the wizard in Chromium, from Set up your project to You are all set, twice: once with the label made by the push (settings start at the runner key), once with the label step's Make it for me.
- Mock walks of Send it up refused for no access and for no Workflows permission: popup, reopened key part, new key saved, push done.
- npm test (code docs, screen test with axe, cargo tests incl. label answers and the pushed flag).

## Quality check
- mission_label_make: unlocked app plus a fresh 2FA Auth Code, only the Mission's own repository, fixed label, key scrubbed from errors, audited; THREAT-MODEL row added. No new key permission.

## Known issues
- Goliath's Windows walk of GitHub settings and the finish page is still to come.

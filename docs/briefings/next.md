---
version: next
date: 2026-12-15
codename: next
base: 395be973a8b834ea2114043491e812fb3e10ea36
---
## Summary
The final deep dive before 1.0 (functional, bugs, keyboard and mouse, intrusion, lessons, Help) and a GitHub settings page that does more for the owner: the first push also makes the ready-for-ci label, the label step has its own Make it for me button, the runner key is copied the moment it is made, and the key steps start from GitHub's pre-filled page.

## What's new
- Send it up also makes the ready-for-ci label (same 2FA Auth Code), so GitHub settings starts at the runner key. A label that could not be made leaves the push done.
- GitHub settings, label step: type a 2FA Auth Code and press Make it for me (new command mission_label_make: one fixed POST to GitHub's Create a label, which takes the Pull requests write the key already has, per GitHub's REST docs). By hand stays as the fallback.
- A GitHub key GitHub no longer takes (expired, deleted, mistyped: answered 401 or Bad credentials) at Send it up gets the same popup and reopened key part.

- Three new checks in npm test: the keyboard sweep (screen test: every screen opened with Enter from its menu button, Tab reaches every control with a visible focus mark and leaves again, every dialog keeps Tab inside and closes with Esc); the lessons test (tools/lessons-test.mjs: plays all 5 walkthroughs stop by stop and all 15 Samantha lessons step by step with Next, Back and Stop, checks every line has her recording, and checks every screen or button the training course names exists); the wizard test (tools/wizard-test.mjs: 5 walks from Set up your project to You are all set, three of them through a refused key).
- Help: Troubleshooting covers the two GitHub key refusals at Send it up.
- The user and training manual PDF rebuilt with tonight's changes.

## Changes to earlier features
- Fixed: the training course lost its Finished section in 0.1.71, so the PDF manual stopped building (Samantha presents beside that heading). Restored, with the lessons since; the lessons test now checks every heading she presents beside.
- Fixed: a finished wizard page (Next showing) could jump to the next page by itself on the app's next status read, before the person read the results.
- Fixed: Samantha's lesson steps played their questions silent (the step titles were never recorded) and some answers too (the lesson text had spaces before commas the recording did not). help-pack now reads inline tags without a space, the voice tool records every step question, and her voice is re-recorded.
- Fixed: three search boxes (rules, glossary, releases) had no visible keyboard focus ring.
- Help brought up to date: Getting started, Installing (where to download, only Windows today), Which AI agents (five, built), Is it free (Apache 2.0), the roadmap's phase statuses, and The setup screen.
- Give the app a GitHub key: the pre-filled key page button is the main button; the steps now say only what is left (pick the repository, expiry, Generate) and name the repository.
- Runner key: copied to the clipboard as soon as it is made, with the next steps in the status line.
- Your Admin's address: Skip (my Admin runs on this computer) is the main button; Done, I added it for an Admin with a web address.
- Protect main: also ticks Require a pull request before merging (kit manual install.html), and says what to do when harness-gate is not in GitHub's list yet.

## How it was validated
- Deep dive: every invoke on the page checked against the Rust commands, their argument names and the window's permissions (170 used, 0 faults); eslint for names used but never declared (0); clippy (style warnings only); cargo audit and npm audit (0 vulnerabilities; chrono and zbus parts unmaintained, known); CSP and window permissions reviewed (no file, shell or network plugin).
- Full mock walk of the wizard in Chromium, from Set up your project to You are all set, twice: once with the label made by the push (settings start at the runner key), once with the label step's Make it for me.
- Mock walks of Send it up refused for no access and for no Workflows permission: popup, reopened key part, new key saved, push done.
- npm test (code docs, screen test with axe, cargo tests incl. label answers and the pushed flag).

## Quality check
- mission_label_make: unlocked app plus a fresh 2FA Auth Code, only the Mission's own repository, fixed label, key scrubbed from errors, audited; THREAT-MODEL row added. No new key permission.

## Known issues
- Goliath's Windows walk of GitHub settings and the finish page is still to come.

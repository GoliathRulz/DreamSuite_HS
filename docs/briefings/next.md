---
version: next
date: 2026-12-14
codename: next
base: 97db9cd2f79dff42515268f37eadbafe2dfedea1
---
## Summary
The first start now opens with a tour: Samantha and the robot show the real screens filled with a pretend project, then the setup wizard takes over.

## What's new
- First-load tour: the hangar, runs, the line, suites, speed, the Team board, channels, the Reactor and the key vault, each explained by Samantha with a word from the robot. A DEMO ribbon stays on top, and nothing pressed during the tour changes anything.
- Menu, Take the tour with Samantha runs it again any time.
- Help has a new section, The tour and the setup wizard, and Samantha reads it.

## Changes to earlier features
- The setup wizard waits for the tour on the first start; the app reloads with the real screens when the tour ends.
- Help names Antigravity CLI and Claude Code beside the other agents.

## How it was validated
- The tour's pretend data is the screen test's own sample data, packed by tools/demo-pack.mjs, and npm test fails if the two drift apart.
- Every tour stop was drawn in Chromium with the app's own page and looked at (no robot or tip bubbles over the tour card).
- npm test: Rust tests, screen test (every screen, empty and full, both sizes, pop-outs), code-doc check.

## Quality check
- During the tour every command that changes something is refused with a plain line; only read-only commands reach the app.
- The tour never runs in a pop-out window.

## Known issues
- Windows behaviour of the tour is untested until the owner's install.

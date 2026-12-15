---
version: next
date: 2026-12-15
codename: Launch Day
base: 9d1477b4352fd1cf71c15d407e3f4ec2f23312a4
---
## Summary
DreamSuite Harness Studio 1.0.0: the first full release. Goliath's clean Windows install of 0.1.79 went through the whole setup wizard to "You are all set", and he called it: "Go live with v1." This release also takes the fixes from his first Mission run.

## What's new
- Version 1.0.0. Releases with a name (1.0.0) are kept; numbered builds after it are 1.0.<build> and the newest two are kept.
- Missions, Stack: when the files now name a new version (for example Node.js 24) or a new catalogue item, a notice says so with a Pin it on the card button (your 2FA Auth Code still decides).
- The PC runner's setup uses a short-lived GitHub key with Administration and Variables. Set up first shows how to make it; once the runner is set up, a popup asks you to put your everyday key back and delete the setup key, and to tick that you did. Until then it is a to do on the runner card and a reminder each time the app starts.
- Every switch in the app is one button: press it and it saves, green with On when on. Phone approvals and Line status while locked take the 2FA Auth Code from the box first, then the switch saves at once.

## Changes to earlier features
- A Mission's own copy of the stack check and its allowed list now follows the app's catalogue every time the Missions list is read, so a Mission made by an older build is never failed for tech the catalogue has (Rust was failing on one).
- Connect's Test for an AI helper counts the bridge's own tools: it said "expected 2 tools, got 8" although the connection was fine.
- The setup wizard's AI helpers page waits for at least one helper to be connected (a Skip button says what you give up), so a Mission's helper can push and open pull requests.
- Each Mission's start text and AGENTS.md tell the helper what to say when it has no dreamsuite-keys tool ("In DreamSuite open Agents, press Connect for me, then restart me") and never to push another way.
- When every other start-up step is done, Samantha points at Approve start-up.
- The PC runner's GitHub refusals (Administration, Variables) say exactly which permissions the GitHub key needs and how to replace it, with a short-lived key used only for the runner setup; the manual's GITHUB_TOKEN steps say the same.
- The runner card's progress bar stops once setup ends (it kept sliding after "taking jobs").
- Security, Agent keys: each setting in its own ruled section, words full width.
- Harness Kit 2.17.1 re-synced from SOTC main 5caa8709a (carrier AN); every file's SHA-256 unchanged.

## How it was validated
- npm test: briefing, starters and demo packs, code docs, the screen test with the keyboard sweep and axe, the lessons test, the wizard test (5 walks) and 220 Rust tests, including a stale allowed list brought up to date once and a Mission without a stack check left alone.
- The Agent keys page drawn in Chromium with sample data, before and after.

## Quality check
- The refresh writes only a file whose text differs, never through a link, and never touches the card: a pin stays the owner's call.
- Switches that need a code refuse without one and show what the app holds, never an unsaved flip.

## Known issues
- Windows builds are not signed yet (SignPath Foundation is the plan), so SmartScreen may warn.

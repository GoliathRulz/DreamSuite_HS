---
version: next
date: 2026-12-13
codename: Test Flight
base: c51ab955c4d2d52db115730d0e2e922f40670754
---
## Summary
A fourth starter mission, Dream Street (a hidden object game for every screen), automated screen tests for every screen, a green status bar for Windows Hello, and clearer 2FA Auth Code messages.

## What's new
- Dream Street starter mission (owner's ask, 2026-12-13): a hidden object game in a busy Space Base or Night Street, with little crew at their jobs, distractions, aliens and spacemen, synthesised music and sounds that grow louder as you zoom in, and Samantha and the robot hidden in every level. What the student types on the title screen changes the place, the story, the music and the difficulty. Its lesson is one game that works on every device: it arrives with a device review of three screens on 14 devices, passing. Pick it in the open bay of Missions. Its public repository, made the same way: https://github.com/GoliathRulz/Dream_Street
- Screen test (`npm run test:screens`, also part of `npm test` and the Windows build, in Microsoft Edge): every screen in the side menu, empty and full of sample data, at the default and the smallest window size, plus all 11 pop-out windows. It fails on a script error, a screen that does not show, sideways scrolling, a missing value shown as a word on screen, a button with no name, or a chart screen with no chart.
- Keys and vault: the Windows Hello state is a status bar with a light, green when on (owner's ask, 2026-12-13).

## Changes to earlier features
- A refused 2FA Auth Code when opening the vault now says so ("That 2FA Auth Code did not match") or says it was already used and to wait for the next one, instead of the plain "That did not match". A wrong passphrase keeps its own message. Every refusal still counts toward the wait after wrong tries.
- The robot's visits on console screens used the screen's name as a picture (bot/runs.webp, not there); it now flies in waving. Found by the screen test.

## How it was validated
- `npm test`: briefing, starters and code-docs checks, the screen test (all screens pass) and the Rust tests (new: a reused code is named as used; the Dream Street mission goes through the harness: set up with the real kit, a harmless change passes the precheck and a change that stops Samantha and the robot hiding is caught).
- Dream Street on GitHub: the mission was written by the app's own code, pushed, and two changes went through branch, precheck, pull request and gate; its first gate run caught a missing browser for the device review (fixed there; owed in the kit's gate template).
- Owner on Windows, 0.1.52: Windows Hello PIN opened the vault; all agents connected and showed green.

## Quality check
- The screen test serves only ui/ (paths outside are refused) and mocks the bridge; it never reaches Rust, keys or the network. Playwright 1.63.0 (Apache-2.0) is a dev dependency only, not shipped in the app.

## Known issues
- Kit fixes found by the Dream Street run are owed in the Harness Kit: the device review's own server turns "/" into index.html/index.html (the starter lists /index.html instead), and the gate template does not install the browser the device review needs.
- The screen test proves the screens draw; it does not press every button through to Rust. The Windows checklist covers the two together.

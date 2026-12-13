---
version: next
date: 2026-12-13
codename: Initiate
base: 2583b323eda9c535f15e4104fd16a23f244c6c75
---
## Summary
One button sets up the test project: Initiate Setup Project asks about scope, three themes and fun extras, then makes Dream Street, sets it up and runs its first test, with a window after every step. VR is now optional, the Reactor and VR checks set themselves up, and Dream Street's second part turns it into a Windows app signed with the student's own key.

## What's new
- **Initiate Setup Project** (setup screen and Menu; owner's ask, 2026-12-13: "a button ... Initiate Setup Project ... a series of questions about the scope and some fun stuff ... option of three themes"): name, 3, 5 or 8 levels, Cadet, Pilot or Commander, Space Base, Night Street or Deep Sea, music, jokes, how busy and (with VR) a VR view; then the app makes the mission, sets it up, commits on a branch, installs the tools, gets the test browser and runs the full first check. Each step ends in a Done or Not done window with its last lines, what comes next or what to do; Stop here and Carry on later.
- **VR is optional** (owner, 2026-12-13): asked on first start; with no VR the VR test yard, VR mode and the headset parts stay hidden until the **Add VR** wizard (Menu or Settings). The VR parts still update; the 3D views stay for everyone.
- **Nothing to type for the Reactor or VR checks**: Set it up and those screens start the Reactor tables from the kit's seed and wire any page with an Enter VR button into `check:vr` (only files that are missing are written).
- **Pop out on every section** (owner's ask, 2026-12-13): 23 sections open in windows of their own for several monitors; Keys and vault, Setup, Settings and the Admin stay in the main window. A popped window only shows; **Open in main window** brings the main window forward on the same section.
- **Amazing3D Studio on your computer** (owner's ask, 2026-12-13: "a client on the machine ... operate and update locally like everything else ... multi-monitor support"): with Amazing3D on, Menu, Amazing3D Studio opens the studio in up to four windows, each on any screen, served by the app itself from the signed, checked Amazing3D copy (no server, no sign-in, read only).
- **Dream Street**: a third theme, Deep Sea Station (divers, pearls, octopus, crabs, kelp), the player's answers in `src/mission.js`, a Mission complete screen, a VR view (`vr.html`: the level on a table, point and pull or pinch to find, grab to move) and a play tester script (`npm run playtest:game`).
- The Dream Street starter now carries a Windows desktop app (Tauri 2): a saved game sealed so only the student's Windows Hello opens it, and updates that install only when signed with the student's own key and confirmed with Windows Hello. The page may ask the app for five things and nothing else.
- docs/DESKTOP.md in the mission: make your own key, keep the secret half to yourself, put the public half in the app, release, update, and lock the repository, each step with its reason (owner's ask, 2026-12-13: "They need to do it for their own and be taught why").
- Training lesson 10, help and Samantha's lines for it.

## Changes to earlier features
- Dream Street's desktop check (`check:desktop`) now compares page paths with `/`, so it passes on Windows (it failed only there: the first release try of this build, run 49181084160).
- A starter may now carry .ico pictures (byte for byte, like .webp and .png).
- The desktop workflow writes the repository it runs in as the app's one update address, so a copy built from a fork updates only from that fork.

## How it was validated
- Dream Street's VR view: the kit's VR runner on its stand-in Quest 3 and Vision Pro, 48 passed, 0 failed, 9 skipped. Its 16 game tests pass.
- Initiate's Rust tests: the answers are refused outside their lists, `src/mission.js` is written, VR files are left out when VR is off and put back by Add VR.
- `npm test`: briefing, starters and code-docs checks, the screen test and the Rust tests; the Dream Street harness run now also runs the desktop check.
- The mission written by the app's own code: its 15 game tests, check:desktop and its 5 Rust tests (saved game seal, changed save refused, only real levels saved, file on disk, the window's permissions, policy and update address) pass.

## Quality check
- Keys: the student makes the key on their own computer; it goes only into their repository's Actions secrets; the app carries only the public half. Fork pull requests run without secrets.

## Known issues
- The Amazing3D Studio windows and pop-out windows on several real monitors are checked by hand on Windows.
- The guided first test's install and check steps and the VR view in a real headset are checked by hand on Windows and a Quest 3.
- Windows Hello and an update from one build to the next are checked by hand on Windows (they need a real PC).

---
version: next
date: 2026-12-13
codename: Clear Path
base: 1dabf229b617166b3aeaad02491e1f0ddf9d0177
---
## Summary
The app is easier to find your way around. The side menu now follows the work: Home, then Runs, Quality, Workspace and System. A failed run on Home now opens straight to the failed checks and their last lines, and setup shows one clear next step.

## What's new
- Check for updates in the Menu: checks at once instead of waiting for the next check, and the helper robot says what it found.
- Setup fills in its answers for you (the mission's name, branch main, checks on GitHub's machines, the proof on), so a fresh install only asks for your 2FA Auth Code.
- A workspace inside OneDrive gets a warning and a button to choose another folder.
- Failed run: from What needs you on Home, Inspect the failed run opens the newest failed run at its failed checks, with the last lines each printed and the rules those lines name. Back returns you to where you were.
- Setup's next action: one button names what moves setup on, whether that's making or unlocking the key vault, going to Set it up, or showing how to do a step by hand.
- Chart scope: Gate health's charts show the period, how many runs they count and how many days had a timed gate run.

## Changes to earlier features
- The first setup step says in plain words when your project folder is not a git repository yet, and that Set it up makes it one.
- The side menu is regrouped: Home on top; Runs (Logic map, Device review, Play tester); Quality (Gate health, Rules); Workspace (Missions, Setup, Admin); System (This machine, Security, Keys and vault, Kit releases, Mission Briefing); then Settings and Help at the bottom.
- Releases in the menu is now called Kit releases, so it is not mixed up with the app's own Mission Briefing.
- The engine's state now lives in one place, the status bar, instead of also in the toolbar.
- Setup lists the steps still to do first; the done ones fold into one line. After the key vault opens you come back to setup with your answers kept.
- Gate health's tiles wrap so the last row fills the width, with no empty hole.
- The setup form's code box is labelled 2FA Auth Code, like every other code box.
- Set it up with no mission picked makes one named after your project (its own folder inside projects, with its own git repository) and picks it, instead of pointing at the whole projects folder. The first step says so in plain words. A project still loose in the projects folder is refused until you move it into a mission.
- After an app update, Security's Installed update no longer shows a red Fail because the app brought a newer built-in kit: the installed Amazing3D update is checked again in full (signature and every file) and rebuilt on the new kit by itself, at start and at each scan. Any other mismatch still fails as before.
- Move the workspace no longer does nothing when the key vault is shut: it says so, an Open the key vault button opens it on top and brings you back, and the button reads Moving with a status line while it works. Its code box is labelled 2FA Auth Code too.

## How it was validated
- All Rust tests passed, the code comment check passed on every file, and the briefing and starter checks passed.
- The new failed-run summary was run against a test run log with a failed check: it picked the newest failed run, kept the last lines, found the rule ids and hid a key-shaped line.
- Home, Failed run, Setup (with steps to do, a OneDrive workspace and all done) and Gate health were rendered at 1280 pixels wide and checked for empty space.

## Quality check
- A key printed in a failed check's output is hidden by the engine before it reaches the window, using the same shapes the Security scan looks for and more.
- Nothing new writes anything: the failed-run screen only reads your run log.
- Not yet tried on your Windows desktop.

## Known issues
- The failed-run screen shows the newest failed run only; a full, filterable run history is still to come.
- Key shapes outside the known list are not hidden; the Security scan reports run logs separately.

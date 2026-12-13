---
version: next
date: 2026-12-13
codename: Convoy
base: 4a56e6b7a355890de3f50d9b244ebab09e678e54
---
## Summary
Ready pull requests now land together as carriers, Gate health weighs the five measures, every long block of text has a short summary on top, the helper robot shows up in more places, and Samantha has a second lesson on contracts, the board and carriers.

## What's new
- Carriers: a fourth Missions tab. Type the ready pull requests in the line's order and press Plan carriers: the mission's own kit trial merges them with git, changing no branch, and shows each carrier (A, B ... Z, then AA) as one pack, with conflicts in red and the files more than one of them change. A pull request that changes how the gate runs goes alone. Verify checks a carrier branch: TIGHT means ready for its label.
- The five measures in Gate health: efficiency, speed, accuracy, quality and security over 7 days, each with its change on the week before and its target; Watch and Act also show on Home under What needs you.
- In short: a three-line summary on top of every long Help section and manual section, and a one-line summary above every long paragraph in the app.
- The helper robot sums up the Communication board, gives a thumbs up when a contract is saved, cheers a planned or tight carrier and a sealed backup, and holds his wrench when a carrier has conflicts.
- Samantha's second lesson: Train with Samantha on the Contracts or Carriers tab (or ask her to train you on contracts) walks through contracts, the board, carriers and the five measures in eight steps with examples. The training course has a matching Lesson 6.
- A contract waiting on you for more than 12 hours turns red.
- Samantha's art folder now says how to hand in a 3D model of her (GLB rules, size, three versions, face first, rig) and keeps another agent's prototype model notes and outfit previews for reference (art/samantha/codex-prototype, verdict: prototype, not used).

## Changes to earlier features
- The Missions screen has four tabs: Hangar, Contracts, Communication board and Carriers.
- The built-in Harness Kit is 2.11.0 (carriers and the five measures, rules P-43 and P-44).

## How it was validated
- cargo test: a carrier ask takes only pull request numbers and a branch name, never a flag; the full run test names the next carrier with the real kit and reads all five measures from a real run book.
- Screens checked with mock data at 1280 px (carriers, five measures, communication board with the robot, Help summaries).
- The manual PDF rebuilt and its summary boxes looked at.
- npm test (code standard, help pack, Samantha voice re-recorded for the changed help).

## Quality check
- Security: the carrier command takes no path, program or flag from the page; it runs only the mission's own kit file, as a plain file, with a 300 second limit. No new window permission.
- Comments: every new function carries its comment (tools/check-code-docs.mjs).

## Known issues
- Kit 2.11.0 comes from Shadows of the Corn pull request 1129, which has not landed on its main branch yet; the next release syncs the kit from main.
- Notifications on Windows show only for the installed app (Tauri's notification plugin); not yet checked on Windows by hand.
- Anyone who can write the mission folder can edit contracts.json; the history records the app's own changes only.

---
version: next
date: 2026-12-13
codename: Open Channel
base: 4b649be9be3d1c4cbe6f6bc1ce9fd3bb3a1bb1b8
---
## Summary
Each mission now has contracts for work that cannot be built without you, flags that light wherever something waits on you, Windows notifications when the app is minimized or behind another window, and a communication board that shows how your agents work together.

## What's new
- Contracts: a Missions tab that lists work needing your choice, key, approval or account, with what you must give, the scope, what done means, the checks and what it waits on. Agree, Mark done, Drop or Reopen, each with a 2FA Auth Code and a history line that is never rewritten. Kept in the mission's .dreamsuite/contracts.json.
- Needs-you flags: a count on the Contracts and Communication board tabs, on Missions in the side menu and in the window title; Home's What needs you lists each mission with something waiting.
- Windows notifications: when the count goes up and the app is minimized, hidden or not focused, Windows shows DreamSuite needs you with the mission's name and a count only. Settings, Notifications turns them off.
- Communication board: the kit Admin's Team board for the mission on board, read only, with summary bullets (open, waiting on you, between agents, tier 1, moved in 24 hours, oldest open, busiest pair, quiet agents), a who-talks-to-whom table, search and filters, 20 a page, and each item's evidence and whole conversation. Answer in the Admin opens the Admin for replies.

## Changes to earlier features
- The Missions screen now has three tabs: Hangar (as before), Contracts and Communication board.
- Settings has a Notifications card.

## How it was validated
- cargo test: a contract waits for the operator, done only after agreed, history kept, needs counted; the board read with bullets, pairs, waiting-on-you and agents; a board that is not a plain file is refused; dates parsed and written without a date library.
- every_registered_command_is_allowed covers the six new commands.
- Screens checked with mock data at 1280 px (contracts and board).
- npm test (code standard, help pack, Samantha voice re-recorded for the changed help).

## Quality check
- Security: contracts change only through 2FA-gated commands; the board is read only and names come from Admin keys, never the text; notifications carry no contract words, keys or paths, and the window has no notification permission.
- Comments: every new function carries its comment (tools/check-code-docs.mjs).

## Known issues
- Notifications on Windows show only for the installed app (Tauri's notification plugin); not yet checked on Windows by hand.
- Anyone who can write the mission folder can edit contracts.json; the history records the app's own changes only.

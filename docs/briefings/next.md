---
version: next
date: 2026-12-14
codename: next
base: 2c388f3a6629f6d7a0643b417be05596503278fd
---
## Summary
Backups get their safety net: a sealed copy on another drive after every backup, a weekly test restore of the newest
backup, and a recovery sheet that opens your backups even if the vault is ever lost. The Crew tab also shows what each
Mission's agents cost in time, tokens and dollars, live sites are watched after a deploy, every 2FA approval can be
exported, and the whole setup moves to a new PC in one sealed file.

## What's new
- Backup safety (Data): pick a copy folder on a second disk or USB drive (2FA Auth Code); after every backup the app
  keeps a sealed copy of each Mission's kept backups there. The newest backup is test-restored in the background once
  a week while the vault is open. Show the backup key once (2FA Auth Code) to print or write down the recovery sheet;
  Lost the vault? Restore with the recovery sheet takes the typed key and restores into quarantine.
- Crew spend (Crew tab): every crew job now records the tokens and estimated cost its agent reports, and This
  Mission's crew spend adds up jobs, agent time, tokens and cost, in all and per agent. Claude Code reports both;
  agents that print neither count time only.
- Live site watch (Data): after a Render deploy the app makes, or on Watch it now, the Mission's live site is
  checked every 30 seconds for 15 minutes; three failed checks in a row mark it failing, with a notification and a
  Roll it back button.
- 2FA action record (Security, Agent keys): every 2FA Auth Code the app asks for is noted (what for, when, taken or
  refused; never the code), and Export saves it with the audit log as one CSV with its SHA-256.
- Move to a new PC (Settings, and the setup wizard's vault page): one sealed move file carries the vault, settings,
  audit log, 2FA record and a fresh backup of every Mission; on the new PC it opens with the move passphrase and the
  Missions come back in, checked file by file.
- Your own desktop app (Data): one press with a 2FA Auth Code turns a Mission's pages into their own Windows app
  that updates itself only with updates the owner signed: a src-tauri folder, a packing tool, a release workflow and
  docs/DESKTOP.md, which walks through the signing key step by step. A key the app made for a public repository goes
  in by itself. Nothing the Mission already has is replaced.
- Open the live site (Data, Live site watch): opens the saved address in the browser.

## Changes to earlier features
- Accessibility: four filter rows (Rules areas, release filters and two more) now say they are a group, so screen
  readers read their names; axe-core found nothing else across every screen, pop-out and dialog.
- Data and backups: losing the vault no longer means losing its sealed backups, once a recovery sheet is made.
- Final bug check fixes: a Mission an agent asked for and you approved now shows in the hangar and the picker at once
  (the app's notice never reached the page before); the robot's rotating fact on Home is back (its line had been left
  out of the page); 3D charts in narrow cards no longer cut off their first column (the camera now stands back far
  enough for any card shape); the robot says "1 flaky check" for one; the Settings, Data and Keys screens describe
  what they hold today; a rule note's state is checked against its list; a Dockerfile line with unusual letters can
  no longer stop the stack scan.

## How it was validated
- New test: the copy holds exactly the kept backups and their record byte for byte, removes files no longer kept,
  refuses a planted link, and a new backup is due its first weekly test. Existing test: the sheet's key reads back and
  catches typos.
- New test: tokens and cost are read from Claude Code's JSON result (usage and total_cost_usd, per its docs), plain
  output gives none, nonsense counts are ignored, and the totals add up per Mission and per agent.
- New tests: only a public https address is watched (http, user names, IP addresses, localhost and .local refused);
  three fails in a row fail a watch and a full span with an answer passes it; watches are appended one line each and a
  planted link is refused.
- New test: the 2FA record and audit log merge oldest first, broken lines are counted and left out, quotes are
  doubled and a formula-looking cell is saved as plain text. All 40 code checks in lib.rs now name their action.
- New test: a Mission moves whole (pack, unpack, bring in, file names unreadable in the move file), a wrong passphrase
  or one changed byte opens nothing and keeps nothing, an existing Mission is never overwritten, and moved settings
  come back with the loosenings off.
- Accessibility check added to the screen test (npm test and every Windows build): axe-core 4.14.1 (pinned dev
  dependency, MPL-2.0) runs the WCAG 2.0, 2.1 and 2.2 A and AA rules on every screen with sample data, every pop-out and
  all 13 dialogs; the first run found 4 violations of one rule (aria-prohibited-attr), now fixed, and it passes clean.
- New tests: every file of the desktop app part is listed and every placeholder filled; a Mission name with quotes,
  braces or comment marks cannot break out of the files; package.json keeps the owner's scripts and refuses a broken
  file. The part was made for a sample Mission: its pack check passed, refused a page that loads a script from the
  internet, and the generated app compiled and passed its own test (its window may call three commands, nothing more).
- Final bug check (Goliath's ask, before v1.0): every one of the page's 231 calls to the app matched against the
  app's 177 commands (name, registered, allowed, argument names): no mismatch. Every event the page waits for matched
  against what the app sends (one gap found and fixed). Every element the code looks up exists in the page (one
  missing, restored). Every page script linted for names that are never defined: none. Rust lints (clippy) read: no correctness
  finding; two leftover warnings fixed. Every byte-position cut and unwrap outside tests read for a panic: one made
  safe. Every screen pictured at both sizes, empty and full, and looked over by eye.
- Screen test: every screen passed at both sizes with the new cards.

## Quality check
- The key is shown only with a fresh 2FA Auth Code, hides itself after two minutes and is logged; the copy folder comes
  from the OS window only and must be on another drive. Threat model row added.

## Known issues
- Windows hand checks still owed: the copy folder on a real second drive, printing the sheet, and a desktop app
  part built and updated on Windows (its workflow is the Dream Street one, which already ran on Windows).

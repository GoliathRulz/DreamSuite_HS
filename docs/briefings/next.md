---
version: next
date: 2026-12-14
codename: next
base: 78a87c6e19c5e1704d64a8ae4f1f2d2e61779b72
---
## Summary
Nothing leaves your computer untested: an agent's push or pull request now needs a green receipt from the full local
check on that exact commit, and a backup is made before every push and crew job. Releases can be rolled back on a
branch of their own, the app cleans up after itself every 6 hours, and each Mission has its own rules beside the core
rules from RHE. In a headset, the keyboard and mouse on your desk work, and Passthrough keeps your room in sight.

## What's new
- This Mission's own rules (Rules screen): Add a Mission rule (id, title, words, and optionally the core rule it
  changes), Edit or remove on each Mission rule, and Before and After lines before saving. They are saved in the
  Mission's PROJECT-LESSONS.md under "## Rules", where its agents read them; the rest of the file is kept word for word.
- Tags in the rules list: Core (RHE), This Mission, and Changes core rule with the id. The Mission is one more area
  button, so search and filters cover both.
- Flow control: Push a branch and Open a pull request are held without the kit's green receipt (the full local check
  green on that exact commit, from a clean tree); the agent gets the kit's reason. A backup is made before every push,
  every crew job that writes and every roll back.
- Roll back a release (Data): pick one of main's 15 newest changes and a 2FA Auth Code; the app backs up, undoes it with
  `git revert` on a rollback/ branch and runs the full local check. Main is never rewritten.
- Clean up (Data, and every 6 hours): kit temp folders left a day, local branches merged into main, Rust build
  folders over 10 GB. Unmerged branches stay; ones untouched for 30 days are listed. Under 5% free on the workspace
  drive, crew jobs and roll backs wait.
- Logic map in VR: the desk keyboard and mouse steer it (arrows, W and S, Tab, Enter, Escape; drag, scroll, click), and
  a Passthrough button opens it with the room showing around it where the headset offers that.
- PC runner (Settings): a card that will set up a GitHub runner in a WSL distro of its own on this PC for a private
  Mission (public ones are refused), with a 2FA Auth Code: hash checked Ubuntu image and runner app, the registration
  token kept off disk and out of logs, and the gate switched to it. Start and Stop buttons. It waits for kit 2.14.0
  (SOTC PR #1149), so for now the card says it comes with the next kit update.
- Samantha's walkthroughs: The line covers the green receipt and roll back; Self-correction covers Mission rules.
- Help, the manual and training lessons 13 to 15: Mission rules, flow control, roll back, clean up, VR desk controls.

## Changes to earlier features
- Backups keep the newest five plus the newest of each of the last 7 days and of each of the last 4 weeks (was the
  newest five), so automatic backups never push out last week's.
- The rules count reads core rules and Mission rules separately.
- The Rules screen no longer adds its search handlers again on every visit.

## How it was validated
- New Rust tests: Mission rules are read and written with the rest of PROJECT-LESSONS.md kept; a rule is refused for a
  bad id, an empty or too long title, words over 1,600 characters, line breaks, a typed "Changes core rule" mark, or a
  core rule id that does not exist.
- Popped windows may read Mission rules but not change them (popout permission test).
- Browser check with stand-in data: add a rule that changes W-3 without a code (refused with the reason), with a code
  (saved), then search finds it with both tags.

- Flow control tests: the kit's receipt answer is read as green only with a zero exit and green true; a red, a
  missing answer or a missing harness holds the step.
- Clean up tests: only the kit's temp folders a day old go; main, master and the checked-out branch are never deleted;
  a merged branch goes and unmerged work stays (real git); the disk floor holds under 5%.
- Roll back tests: log lines parse; a commit not in the list is refused; the undo is a new commit on rollback/ with
  main untouched (real git).
- Runner tests: the canonical image's line is read from SHA256SUMS, a public repository is refused, WSL's UTF-16 list
  is read, and the setup line carries fixed settings and never the token (that goes on standard input). The build
  checks the pinned runner app hash against GitHub's own release notes.
- Backup retention test: ten backups in an hour and nine daily ones keep the newest five and one a day for the week.

## Quality check
Untested work cannot be pushed through the app, every push is preceded by a backup, and a bad release is undone the same
checked way as any change. Clean up removes only what git or Cargo can make again. Mission rules are written only
through the app's checks, and one that weakens a core rule needs the owner's 2FA Auth Code.

## Known issues
- A Mission rule binds agents through their reading PROJECT-LESSONS.md; no check enforces a Mission rule yet.
- Passthrough and the desk keyboard and mouse are untested on a real Quest 3; whether the app's window offers
  immersive-ar over Windows Mixed Reality Link is unknown, so the button shows only when it does.
- The PC runner card cannot set up yet: its script ships with kit 2.14.0 (SOTC PR #1149), not in this app's kit. Its
  first real run on Windows is untested.
- Branches on GitHub are not removed by the app; GitHub's own Automatically delete head branches setting does that.
- Windows checks still owed from 0.1.67 and 0.1.68: crew agents, the update before setup restart, Rust install and
  PATH, the GNU host.

---
version: next
date: 2026-12-14
codename: next
base: 78a87c6e19c5e1704d64a8ae4f1f2d2e61779b72
---
## Summary
Each Mission now has its own rules beside the core rules from RHE. Both show in one list on the Rules screen, tagged
Core (RHE) or This Mission, with one search and one set of filters. Mission rules are added, changed and removed in the
app with a before and after view; one that changes a core rule needs a 2FA Auth Code.

## What's new
- This Mission's own rules (Rules screen): Add a Mission rule (id, title, words, and optionally the core rule it
  changes), Edit or remove on each Mission rule, and Before and After lines before saving. They are saved in the
  Mission's PROJECT-LESSONS.md under "## Rules", where its agents read them; the rest of the file is kept word for word.
- Tags in the rules list: Core (RHE), This Mission, and Changes core rule with the id. The Mission is one more area
  button, so search and filters cover both.
- Help and the manual: Mission rules.

## Changes to earlier features
- The rules count reads core rules and Mission rules separately.
- The Rules screen no longer adds its search handlers again on every visit.

## How it was validated
- New Rust tests: Mission rules are read and written with the rest of PROJECT-LESSONS.md kept; a rule is refused for a
  bad id, an empty or too long title, words over 1,600 characters, line breaks, a typed "Changes core rule" mark, or a
  core rule id that does not exist.
- Popped windows may read Mission rules but not change them (popout permission test).
- Browser check with stand-in data: add a rule that changes W-3 without a code (refused with the reason), with a code
  (saved), then search finds it with both tags.

## Quality check
Mission rules can only be written through the app's checks, inside the Mission's own folder, and a rule that weakens a
core rule cannot be saved, changed or removed without the owner's 2FA Auth Code.

## Known issues
- A Mission rule binds agents through their reading PROJECT-LESSONS.md; no check enforces a Mission rule yet.
- Windows checks still owed from 0.1.67 and 0.1.68: crew agents, the update before setup restart, Rust install and
  PATH, the GNU host.

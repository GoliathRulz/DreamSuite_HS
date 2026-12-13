---
version: next
date: 2026-12-13
codename: Full Console
base: 15e9aa5ed0e79f1c4ec72e8b9fbceadfc5e348df
---
## Summary
Every screen that said "Being built" is now real, and the Rules studio is in. Runs, The line, Suites, Speed, Team board, Channels, Reactor, Amazing3D and the VR test yard read the mission's own books with the kit's own code, so the app and the Admin always agree, each with an In short line, number tiles, filters, pages of 20 and a details drawer.

## What's new
- Runs: every precheck and gate run, filtered by kind, result and place and searched by branch, title, pull request, commit or check; the drawer lists every check, failed ones first, with their last lines.
- The line: each change and the stations it reached (our checks, the pull request gate, the default branch, live), with what needs you on top.
- Suites: every check of the last 30 days with its usual and slowest time, failures, flaky and let-through marks.
- Speed: a bar per run against its allowance, the week's double green against its target, and each miss explained.
- Team board, Channels and Reactor: read-only screens for the Admin's board, the requirements channels and the decision tables; acting stays in the signed-in Admin.
- VR test yard: every VR check the kit plays on its stand-in Meta Quest 3 and Apple Vision Pro, filtered by area, level and headset, with the mission's VR pages, its VR runs and the set-up steps until check:vr is wired.
- Amazing3D: all 974 rules the kit carries, searchable by kind of model, area and words, with the build checklist.
- Rules studio: open a rule and send Feedback for my AI or Propose a change (tighten, reword or loosen, with the new wording). Notes are kept in the mission's .dreamsuite folder, in plain words for the AI, and every rule change goes through a reviewed pull request. A loosen waits as Needs you until you approve it with a 2FA Auth Code.
- Samantha's third lesson (Train with Samantha on any of these screens, or ask her to train you on runs), Lessons 7 and 8 in the training course, Samantha's Rules studio lesson, and the helper robot pointing at a failed run, flaky checks, a red change, an agent waiting or a reactor problem.

## Changes to earlier features
- The side menu now holds every section; nothing is hidden as "soon". Runs, The line, Suites and Speed can be popped out into their own windows.
- What is coming next now lists only the headset work: noticing a connected headset, and room-scale through Meta Horizon Link.

- The engine runner now reads a program's answer while it runs, so an answer over 64 KB (such as Amazing3D's 974 rules) no longer stalls until the 30 second limit.

## How it was validated
- The full run test (a real precheck passing, then catching a broken change) now also reads both runs back through the new Runs and Suites screens, opens every other section and refuses an unknown one.
- Rules studio tests: feedback and tighten open, a loosen waits, a loosen cannot be applied before approval, reopening drops an old approval, a bad rule id, kind, way, empty wording or a new-rule loosen is refused with nothing written, and a damaged notes file is left alone.
- Every screen was drawn in a headless browser with sample books and checked by eye for layout, wording and empty space.
- The speed chart's colours passed the palette check on the dark surface, with a dashed edge as a second cue for runs over their allowance.

## Quality check
- The Console is read only by design: one new command takes one fixed word from the page, checked in Rust, and writes nothing; a new threat model row covers it. The Rules studio writes only two fixed files in the mission, behind a 2FA Auth Code, with its own threat model row.
- Every new file carries its Flow and Works with header and every function its comment, held by the code standard check.

## Known issues
- Notifications on Windows show only for the installed app (Tauri's notification plugin); not yet checked on Windows by hand.
- Anyone who can write the mission folder can edit contracts.json and what these screens show; the history records the app's own changes only.
- Kit 2.11.0 comes from SOTC pull request 1129, not yet merged; resync from main once it lands.
- The Reactor screen shows no draft rows: proposing rows is not built in the kit yet (its REACTOR.md phase 3c).
- Rule notes are read by your AI only when it reads .dreamsuite/RULE-NOTES.md; the kit does not point agents at it yet, so tell your AI. Anyone who can write the mission folder can edit the notes by hand.

---
version: next
date: 2026-12-14
codename: next
base: 0e064511b9c974250ca887acef7417266912cc42
---
## Summary
Four new walkthroughs with Samantha and the robot: Getting started, Agent management, The line, and Self-correction
and you. Each runs on the real screens with pretend data, and Samantha reads every stop aloud in her own voice.

## What's new
- Walkthroughs with Samantha (top Menu): a picker with the grand tour and four new tours, each with a one-line summary
  and a watched mark. Help links start each one too.
- Getting started: from a fresh install to your first Mission with Claude working on it (8 stops).
- Agent management: connecting agents, the five jobs they may ask for, the Team board and Ask an agent (8 stops).
- The line: from your computer to live, station by station, with runs, suites, speed and carriers (8 stops).
- Self-correction and you: what the harness fixes by itself and what always waits for you and your code (8 stops).
- Samantha reads every tour stop aloud in her recorded voice; Voice: on on the tour card turns it off.
- A stop that points at something on screen rings it (Ask an agent, for one).

## Changes to earlier features
- Menu, Take the tour with Samantha is now Menu, Walkthroughs with Samantha.
- The first-load tour now speaks too, and ends with a fresh page rather than a reload.

## How it was validated
- npm test now also fails when a tour stop opens a screen with no demo data, or when one of Samantha's tour lines has
  no recorded clip.
- All five tours were played to their last stop in a browser with the screen test's mock bridge: 43 stops, no script
  errors, no demo refusal on any screen. The ring and the voice switch were looked at on screenshots.
- Samantha's voice re-recorded: 1,479 lines (48 of them tour lines), 142.6 minutes.
- npm test: briefings, demo data and walkthroughs, code docs, every screen at both sizes, and 160 Rust tests passed.

## Quality check
- Tours only read: every command that could change anything is refused while a tour runs, as before.
- No new commands, no new permissions.

## Known issues
- A screen with no demo data (Gate health, Security, Rules) is described in words rather than opened during a tour.
- Windows has not been checked by hand for the tours yet.

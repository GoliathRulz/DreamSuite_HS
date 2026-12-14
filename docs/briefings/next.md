---
version: next
date: 2026-12-14
codename: next
base: 96147c33d058987d3d2e45b4a0760ddd0b87f284
---
## Summary
First-time setup now works on Windows and never leaves you stuck. The kit's own self-check (the setup proof) failed 6
of 538 checks on every Windows computer; that is fixed at its source (Harness Kit 2.17.1). Setup also checks the
computer before it starts, shows live progress, repairs what it can by itself, names exactly what failed, and when
only the proof is left it lets you start using DreamSuite anyway.

## What's new
- Setup preflight: before Set it all up for me, the page checks Git, the workspace, free space, OneDrive and long
  paths, each gap with its fix. Install Git for me installs Git with Windows' own winget (one 2FA Auth Code).
- Live setup progress: a bar fills step by step, a line says what runs now (the proof counts its seconds), and each
  result lands in the list as it comes.
- Self-repair: a failed proof gets the known fixes (line endings), then the kit's self-check runs again in full and
  every failed check is named. Copy the details copies the steps and results (never a key).
- A way through: when only the proof is left, Use DreamSuite now, run the proof later lets you in; the proof waits on
  Home's What needs you until it passes.

## Changes to earlier features
- Harness Kit 2.17.1 (Shadows of the Corn #1162, carried by carrier AN): the kit's selftest passes on Windows. Five
  clean-up cases built their fake folders with / while the clean-up joins paths with a backslash on Windows, and one case
  cloned with Git for Windows' line ending conversion on. Taken from #1162's branch so this build has it now; the
  same bytes land on main with carrier AN.
- Amazing3D 1.3.0 (was 1.2.0) from the public Amazing3D repository, a signed release with every file checked against
  its SHA256SUMS: 1022 rules, adding the hard face gate (L1120 head size against the art, L1130 face shape with the
  hair hidden) and L1150 to L1163, among them L1163 (every skin closed before the rig).
- A new project's repository keeps its files' line endings as committed (core.autocrlf=false), as the kit's checks
  expect.

- Help always has a way out (Goliath: "There is no way to exit Help when you are in it"): Back to the app now sits at
  the top of the side column, which stays in view at any scroll, and Esc leaves Help too (not while typing, or while a
  box or Samantha's chat is open). Both return to the section you were on, not always Home.
- Grab Samantha and move her (Goliath: "Just need to be able to grab and move her"): drag her picture anywhere in
  the window. She stays there (kept on this computer and inside the window when it resizes), a double click puts her
  back in her corner, and a plain click still opens her chat.

## How it was validated
- Reproduced on a clean Windows machine (GitHub windows-latest, the app's own setup engine with the bundled kit): 532
  passed, 6 failed, the same as Goliath's install. With kit 2.17.1: 538 passed, 0 failed, from the kit folder and
  from a project set up by the app. Linux: 540 passed.
- Help in a browser, scrolled halfway down: Back to the app in view at the top left; Esc lands on index.html#back.
- Samantha dragged in a browser with the app's answers stood in: she moved and stayed after a reload, the drag did
  not open her chat, and a click did. No script errors.
- New test: the setup engine's progress lines reach the app as each step starts and ends. New test: the preflight
  stops only on real blockers (no Git, a workspace that takes no files, a full drive) and offers the right fix.
- The setup page driven in a browser with the app's answers stood in: a missing Git holds the button, Install Git for
  me clears it, the bar and the line move with each step and the proof's seconds, a failed proof shows its checks, the
  repair note, Copy the details and Use DreamSuite now, which moves on to Your Admin. No script errors.

## Quality check
- Nothing is loosened: the proof passes only when the kit's selftest passes; Use DreamSuite now keeps it on What needs
  you. Install Git runs fixed arguments after a 2FA Auth Code. Threat model row added.

## Known issues
- Windows hand checks owed (Goliath's clean install): the whole setup on his machine, and Install Git for me on a
  computer without Git.

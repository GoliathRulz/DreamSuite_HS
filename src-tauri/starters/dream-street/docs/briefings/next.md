---
version: next
date: 2026-12-13
codename: Opening Night
base: 0000000000000000000000000000000000000000
---
## Summary
The first release of {{NAME}}: a hidden object game in a busy Space Base or Night Street, where Samantha and the DreamSuite robot hide among everything else, started from DreamSuite's Dream Street starter.

## What's new
- Two scenes to choose from, each room or shop with a purpose in the story and clutter of its own.
- Little crew members doing their jobs, distractions that wander about, and aliens and spacemen to find.
- Live synthesised music and sounds; the sounds of an area grow louder as you zoom in on it.
- Your name, story, mood, level of play, colour and room count change the game you get.
- The page fits phones, tablets and desktops.
- A Windows desktop app: a saved game only your Windows Hello opens, and updates signed with your own key that install after Windows Hello (docs/DESKTOP.md).

## Changes to earlier features
- None: this is the first release.

## How it was validated
- The fifteen rule tests pass (`npm test`).
- The device review passes on 14 devices for the title, Space Base and Night Street screens (`npm run check:devices`).
- The desktop app's five Rust tests pass: the saved game's seal, a changed save refused, only real levels and scores saved, the file on disk, and the window's permissions and policy. Windows Hello and the update install are checked by hand on Windows.

## Quality check
- The rules and the scene builder are tested apart from the screen, so a change is caught before anyone plays it.
- The game runs only on this computer and stores nothing but your choices; it needs no keys and sends nothing anywhere.

## Known issues
- In a browser the game keeps only your choices; saving levels is in the desktop app.

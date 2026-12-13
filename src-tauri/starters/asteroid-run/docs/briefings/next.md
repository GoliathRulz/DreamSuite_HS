---
version: next
date: 2026-12-13
codename: First Flight
base: 0000000000000000000000000000000000000000
---
## Summary
The first release of {{NAME}}: a playable arcade game where you dodge asteroids for a best score, started from DreamSuite's Asteroid Run starter.

## What's new
- Fly the ship with the arrow keys, WASD or touch, and dodge falling asteroids.
- Each asteroid that passes scores 10 points; a new level every 500 points makes the field faster and busier.
- Your best score is remembered in your browser.

## Changes to earlier features
- None: this is the first release.

## How it was validated
- The six rule tests pass (`npm test`): the ship stays on screen, hits and near misses, levels, repeatable fields, a crash stops the game, and scoring.

## Quality check
- The game rules are tested apart from the screen, so a change to the rules is caught by the tests before anyone plays it.
- The game runs only on this computer and stores nothing but a score; it needs no keys and sends nothing anywhere.

## Known issues
- Sound and a pause button are not in this first release.

---
version: next
date: 2026-12-22
codename: Steady Signal
base: 45b42ed562a33e8481e5cadc14ae618d4cf44786
---
## Summary
The screen lock now keeps the full retry delay, even across a restart.

## What's new
- The countdown shows the time left until you can try your passcode again.

## Changes to earlier features
- Existing screen locks keep their saved retry deadlines. No setup change is needed.

## How it was validated
- Tests check the last millisecond of a wait, restarting, older lock files and resetting the delay after a successful unlock.

## Quality check
- Setup tests use Close for now. The pairing test builds its desktop client before requesting a code.

## Known issues
- Windows may show an unknown publisher warning while Microsoft publisher signing is pending.

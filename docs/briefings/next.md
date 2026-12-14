---
version: next
date: 2026-12-14
codename: Next
base: dce4b1fd37deb14eabd0bedda4cb8032994a0595
---
## Summary
The first test no longer needs a downloaded browser on Windows, shows live progress, and names the check that failed.

## What's new
- Live progress in every first-test step: a bar, the check running now ("3 of 5"), the last lines printed and a clock.
- On Windows the checks use the Chrome or Edge already installed (signed by Google or Microsoft), so Smart App Control has nothing to block and Get the test browser downloads nothing.

## Changes to earlier features
- A failed first test names the check that failed and shows that check's own lines first, instead of the last lines of whichever check ran last.

## How it was validated
- npm test: 149 Rust tests pass, including the failed-check summary and the mission suiteEnv edit.
- Not yet run on Windows by hand: Edge or Chrome driving the device review and play tester (Playwright with executablePath) is the owner's check on the next install.

## Quality check
- Not yet.

## Known issues
- The kit's own suite list does not yet name CHROMIUM_PATH; DreamSuite adds it to each mission's suiteEnv until the kit carries it (owed as a kit change).

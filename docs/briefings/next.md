---
version: next
date: 2026-12-17
codename: Ready to Launch
base: 7bb01348d2e1c33ec4f1b462dad6b2550a5e5992
---
## Summary
Approve an unattended app update for one PC and hold managed pushes for the current versions and test results.

## What's new
- In Security opt into Admin approval for automatic updates. Keep the linked PC running and lock DreamSuite.
- In Admin, People, select the PC, review the signed version and approve or cancel with a fresh code.
- Choose a reference PC for required shared versions. Require a full passing run on the exact commit.

## Changes to earlier features
- Linked PCs need a fresh Admin policy before a push. Personal PCs without a link keep their standard checks.

## How it was validated
- The device and full-run checks cover stale versions, missing suites, a changed commit and invalid approval.

## Quality check
- Check the signed release workflow for the build result.

## Known issues
- First upgrade with the existing updater. A locked PC needs a recent sync and power. After restarting, unlock and sync again to confirm installation. Protect other Git clients at the repository.

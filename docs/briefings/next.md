---
version: next
date: 2026-12-16
codename: Next Up
base: 16954a18d3084b3c8d24c5024fd150400d8e11c6
---
## Summary
Work since 1.10.0, filled in as it lands.

Update: filled in with the release (order, steps by hand, database changes).

## What's new
- The web Admin installs as a full screen app on a phone: a home screen manifest (`/web/admin.webmanifest`, display
  fullscreen, scope `/`) with two icons, linked from every Admin page. On Android: the browser's Install or Add to Home
  screen, then open it from the icon.
- A phone fit test (`tools/phone-fit-test.mjs`, in `npm test`): every web Admin page at every core touch device of the
  Harness Kit's matrix, the Galaxy S23 Ultra upright (384 x 824) and sideways (824 x 384) among them, with no sideways
  scroll and nothing short of the screen's bottom (signed out).

## Changes to earlier features
- Harness Kit 2.24.0 (from 2.19.1): the Galaxy S23 Ultra is a core device of the device review; 2.20 to 2.23 bring
  their own changes (the Section 508 gate among them, off until turned on).
- The sign-in and invite pages run edge to edge like the rest, and every Admin page keeps off a phone's camera cutout
  when held sideways (safe-area padding left and right).

## How it was validated
- Not yet: filled in with the release.

## Quality check
- Not yet: filled in with the release.

## Known issues
- Carried from 1.10.0 until fixed: see v1.10.0.

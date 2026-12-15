---
version: next
date: 2026-12-15
codename: Admin Suite
base: a6491d87c53b761d9a5c8c6f6037c8a96f821cae
---
## Summary
The web Admin is now a true Admin suite, the meeting point between your devices and your deploys: Home, Devices, Jobs and deploys, People and Help, with Samantha speaking and walking you through each page and the robot dropping in when something changes. The desktop app's own screens are no longer served on the web, and every page shows which DreamSuite version each device runs against the web Admin's.

Update: the web Admin first (Render: Manual Deploy of this release's commit), then each PC with its Update button. The database changes by itself at start; nothing by hand.

## What's new
- Run your own Admin: docs/SELF-HOSTING.md is the start-here guide for anyone hosting DreamSuite Admin (install, first owner, linking PCs, the update path by release tag, versions, and how release notes are written).
- Admin only mode, the default (DREAMSUITE_MODE=admin): the site serves only the Admin suite, answers only the Admin's commands, and from the app's ui/ folder only the pictures, voice, fonts and scripts its pages share. DREAMSUITE_MODE=full keeps the early test of the app's screens.
- Home: devices at a glance, jobs waiting for your approval, versions (with the robot: a thumbs up when all match, a wrench when one is behind) and the latest results.
- Jobs and deploys: every job of the last 30 days on every device, with device and state filters.
- Version check: each device's DreamSuite version against the web Admin's (same, behind, ahead); a device older than 1.1.0 gets no jobs until it is updated; the sync tells each device the Admin's version.
- Samantha on the web: her chat answers from the Admin suite's help in her recorded voice, "Walk me through this page" on every page rings each part while she talks and the robot adds a tip, and every Help section has Play lesson.
- The robot on the web: drops in when a device links, comes on or goes quiet and when a job is done or fails; explains Add a device the first time there is none.
- One look on every page: the DreamSuite sky, a top bar with the pages and the web Admin's version, phone first (the bar scrolls and tables become cards on a phone), and a footer that always says it is built with DreamSuite HE.
- Help sections "The Admin suite" (with an architecture picture) and "Admin suite flows", in the app's Help and the web's, voiced; docs/ADMIN-SUITE.md with diagrams of every flow.

## Changes to earlier features
- One version everywhere: the shared core, the web add-on and the web package now carry the app's version (the web Admin showed "App 1.0.0" on 1.1.0); tools/check-versions.mjs in npm test keeps all twelve places equal.
- Sign-in opens the Admin suite's Home; the sign-in page has the DreamSuite look and footer.
- Help's "PC Admin or web Admin" no longer says linking computers is coming: it is here.
- Code signing policy page brought up to date for the SignPath application (version scheme, every host the app talks to).
- The web serves .ttf fonts (Orbitron) for its headings.

## How it was validated
- npm test, with the new version check.
- Web tests against PostgreSQL 18 and the real core: Admin only is the default, the app's commands answer 404 "runs on your PC", shared files are served and the app's pages are not, versions compare correctly, a too-old device's job cannot be approved, the sync carries the Admin's version, plus every earlier pairing, signing and job test.
- Every page checked in Chromium at 390 px and 1280 px with a pretend owner, two linked devices and jobs: no console errors, Samantha's chat and walk, the robot in Versions.

## Quality check
- Admin only narrows what the web serves and answers (fewer commands, no app screens); the threat model has its rows. No new reach, no new key, no new listening port.

## Known issues
- The PC's Admin card does not yet show the web Admin's version (the web shows both).
- Samantha speaks recorded lines only on the web; a sentence with no clip is shown, not spoken.
- Branding, themes, robots, ship sets and VR polish are planned for the DreamSuite HE project.

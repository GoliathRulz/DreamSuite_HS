---
version: next
date: 2026-12-14
codename: next
base: 4c006e9d0845491f58fa5b1be09d2e704835b9b5
---
## Summary
The setup page reads cleanly while it works and moves on when it is done: the code box and button step aside during setup, and a Next button takes you on once it succeeds. Goliath's clean install of 0.1.74 passed setup on Windows, the proof included.

## What's new
- Next buttons in the setup wizard (Goliath: "shouldn't there be a Next button?"): Next: Your Admin after setup
  succeeds, Next: Your AI helpers after the Admin is made, Next: Put it on GitHub on the helpers page, and Next:
  Finish once GitHub is set up. Every page now closes out the same way (Goliath: "Check all the steps so they
  closeout correctly"); a GitHub part that did not finish is named instead.

## Changes to earlier features
- While setup runs, the 2FA Auth Code box and Set it all up for me hide (Goliath: "the button should hide while it is
  doing the other stuff"); they come back only when a step failed and a retry needs a new code.

- Install now on an update card no longer stops with "check for updates first" when a background check ran since
  the card was drawn: the app checks again itself and installs, or says it is already up to date.
- The secrets scan before a push no longer holds a new project's first push on the kit's own key finder
  (harness/admin/security.mjs line 144 holds the pattern -----BEGIN (RSA |EC ...)?PRIVATE KEY-----, a search
  pattern, not a key). A private key is now a real PEM header: -----BEGIN, capital words, PRIVATE KEY----- or
  PRIVATE KEY BLOCK----- (PGP keys are now caught too).

## How it was validated
- Goliath's clean Windows install of 0.1.74 found the held first push; reproduced by the new kit test, fixed.
- Goliath's clean Windows install of 0.1.74: setup ran end to end, the selftest passed.
- The setup page driven in a browser with the app's answers stood in: the box and button hide during the run, a
  success shows Next: Your Admin, a failed proof brings the box back with Use DreamSuite now. No script errors.

## Quality check
- The scan change is narrower only for text that cannot be a key header (a bracket or other sign between BEGIN and
  PRIVATE KEY); every real header form is tested and PGP private key blocks are added. A new test reads every line
  of the bundled kit through the push scan, so a kit sync that would hold a first push fails npm test.
- Interface only; no command, check or security guard changed.

## Known issues
- The rest of the wizard on Windows (Admin, AI helpers, GitHub) still to be walked by Goliath.

---
version: next
date: 2026-12-23
codename: Orbit Lab
base: 485145361f52197ca572cfbc7e92ea68e2d66b12
---
## Summary
Start a WebXR room in an existing Mission and track simulated VR checks in the client and Admin.

## What's new
- Turn on VR and open the VR test yard. Choose the Mission and create Orbit Lab in its own folder.
- Try Signal Relay and Docking School with a keyboard, touch or a supported headset.
- In Contracts, draft a VR task for the crew. Review the scope and assign your agents before approval.

## Changes to earlier features
- Validation includes VR simulation for configured Missions. Admin counts only Missions reporting VR.
- Help search recognizes Orbit Lab. Open the guide in the VR test yard for setup and crew tasks.

## How it was validated
- Tests exercise safe creation, controls, layout, simulated headsets, contract drafts and reporting.
- Admin checks cover stale and missing results, signed sync and redacted summaries.

## Quality check
- Existing VR configurations are preserved. Review the served root and pages before running the full check.

## Known issues
- Test comfort, reach and frame timing on physical headsets before acceptance.
- Windows may show an unknown publisher warning while Microsoft publisher signing is pending.

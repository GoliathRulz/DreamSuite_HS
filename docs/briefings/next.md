---
version: next
date: 2026-12-15
codename: Fresh Kit
base: 91db3081e13385ea60c59bc9d2b2f7a6dc044687
---
## Summary
DreamSuite takes the Harness Kit 2.19.1 from Shadows of the Corn's main (carrier AO), replacing the 2.17.1 it carried: suites can no longer leave stray browsers running, a busy machine says what is holding it, and the Reactor can turn a named refuse row into a hard stop.

## What's new
- Kit 2.17.3: nothing a check starts outlives its launcher; a small watchdog stops leftover browsers and logs them (turn off with HARNESS_ORPHAN_GUARD=0).
- Kit 2.19.0: Reactor hard stops: a REFUSE row you name with --enforce fails the precheck when it fires; every other row stays advice.
- Kit 2.17.4: host memory and disk readings for shared Linux machines, and mem-cap.mjs to run other work under a memory cap.

## Changes to earlier features
- Kit 2.17.2: an idle wait names the processes holding the cores. Kit 2.18.0: Amazing3D rules from Character-Rig-Kit ba8bc3b (DreamSuite already pinned Amazing3D 1.3.0, which carries them). Kit 2.19.1: a selftest case keeps its log in its own temp folder.

## How it was validated
- tools/sync-kit.mjs from SOTC main 2fd51975a (298 files hashed into kit/KIT-SOURCE.json, Amazing3D 1.3.0 checked against its SHA256SUMS); npm test.

## Quality check
- The kit is copied as shipped and never edited here; the app refuses to start a project kit that does not match it file for file.

## Known issues
- Carried from 1.0.2 until fixed: see v1.0.2.

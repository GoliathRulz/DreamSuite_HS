---
version: next
date: 2026-12-14
codename: Clean Handover
base: f2276cbe34f9d96c9c4713dcbb147d90f0d182fc
---
## Summary
App updates apply again: on Windows the update closed the app but left its Admin and speech engine running, so the installer could not replace them and the old version came back.

## What's new
- Nothing yet.

## Changes to earlier features
- App self-update (owner's report, 2026-12-13, 0.1.56: "It downloads; shuts down and never updates and comes back"): the app stops its Admin server and speech engine before the installer starts, and the installer stops anything still running from its own install folder (leftover node.exe from an older version, copies of the app agents started with --mcp).

## How it was validated
- The updater's Windows code (tauri-plugin-updater 2.14.1, install_inner) ends the app with std::process::exit(0) right after starting the installer, so the app's exit event, which stopped the Admin and speech engine, never ran: read in the source.
- `npm test`; the Windows build compiles the installer with the new hook.

## Quality check
- The installer stops only processes whose program file is in its own install folder.

## Known issues
- The cause is read from the updater's source, not reproduced on Windows: the owner's next update (0.1.56 to 0.1.57) is the test. The first update to 0.1.57 runs the old app's updater, so the new installer's hook does the stopping.

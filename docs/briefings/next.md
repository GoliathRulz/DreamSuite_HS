---
version: next
date: 2026-12-15
codename: next
base: 9d1477b4352fd1cf71c15d407e3f4ec2f23312a4
---
## Summary
The kit now comes from Shadows of the Corn's main (carrier AN) instead of the fix branch; its files are byte for byte the same.

## What's new
- Nothing yet.

## Changes to earlier features
- Harness Kit 2.17.1 re-synced from SOTC main 5caa8709a (carrier AN, which carried #1162); every file's SHA-256 unchanged, only the source commit in KIT-SOURCE.json.

## How it was validated
- tools/sync-kit.mjs from a sparse checkout of main: 295 files, diff limited to KIT-SOURCE.json's commit and date; manifest tests pass.

## Quality check
- Nothing yet.

## Known issues
- Goliath's Windows walk of the 0.1.79 setup wizard, GitHub settings and finish page is still to come.

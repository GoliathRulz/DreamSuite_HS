---
version: next
date: 2026-12-15
codename: Next Up
base: 8c0344670b412bdf94d778edbb09f4bfb8fb9fef
---
## Summary
Work since 1.0.3, filled in as it lands. First fix: the web edition image now builds on Render.

## What's new
- Nothing yet.

## Changes to earlier features
- Web edition image: installs libatomic1, which Node.js 26 needs on Debian slim; without it the Render build stopped at npm ci ("libatomic.so.1: cannot open shared object file").

## How it was validated
- Not yet: filled in with the release.

## Quality check
- Not yet: filled in with the release.

## Known issues
- Carried from 1.0.3 until fixed: see v1.0.3.

---
version: next
date: 2026-12-18
codename: Next Mission
base: ab93956821717bfc512509539728a3d8343eef08
---
## Summary
Work on the next release follows Mission Control.

## What's new
- Choose Windows or Mac signing guidance when launching a Mission. Open either walkthrough again in Missions.
- Copy the verified Mac certificate import steps for a protected signing job. The guide never asks for secrets.

- Data keeps three encrypted release exports for the selected Mission and mirrors their verification lists.

## Changes to earlier features
- Windows publication requires verified publisher signatures and trusted timestamps. Mac signing is a separate rehearsal.

## How it was validated
- Validation is pending.

## Quality check
- Release checks are pending.

## Known issues
- Live signing requires provider setup. Existing downloads keep their original signatures.

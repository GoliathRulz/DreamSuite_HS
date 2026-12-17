---
version: next
date: 2026-12-17
codename: Next Mission
base: f3445d6be39ed10246fea5e29cdd80e36f797345
---
## Summary
Review agent access by device and revoke reusable permissions from Security.

## What's new
- Scan Codex and Claude Code settings on connection, at startup, weekly and on demand.
- See grants and decisions by PC in Admin. Revoke a single action, an agent or all grants on this PC with a fresh authenticator code.

## Changes to earlier features
- Session grants cover one action. Broken local bridges retry without resending work.

## How it was validated
- Validation is pending.

## Quality check
- Release checks are pending.

## Known issues
- External permissions are configured evidence only. Review session overrides and other clients separately. A stopped client must reopen its bridge.

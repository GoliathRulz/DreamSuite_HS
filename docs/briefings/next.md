---
version: next
date: 2026-12-17
codename: Permission Watch
base: f3445d6be39ed10246fea5e29cdd80e36f797345
---
## Summary
Review agent access by device and revoke reusable permissions from Security.

## What's new
- Resume a Mission, see why a worker was chosen and get help fixing idle connections.
- Review setup results at your own pace. Switch automatic assignments in Crew.
- See active and idle connections on the PC and in the linked Admin.
- Connect Ollama from Keys and vault. Crew lists the supported local advisors it finds.
- Scan Codex and Claude Code settings on connection, at startup, weekly and on demand.
- See grants and decisions by PC in Admin. Revoke a single action, an agent or all grants on this PC with a fresh authenticator code.

## Changes to earlier features
- Session grants cover one action. Broken local bridges retry without resending work.

## How it was validated
- Checked grant scope, same-second reporting, connection recovery, crew selection and public help.

## Quality check
- Check the release workflow for the final build result.

## Known issues
- External permissions are configured evidence only. Review session overrides and other clients separately. A stopped client must reopen its bridge.

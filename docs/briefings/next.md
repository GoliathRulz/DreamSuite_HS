---
version: next
date: 2026-12-14
codename: Next
base: 917f1c98bcbd38de17cf2674689f8c83b8e32a4d
---
## Summary
Claude Code joins the Connect buttons.

## What's new
- Connect, Disconnect, Reconnect and Test connection for Claude Code: the app adds its dreamsuite-keys entry to ~/.claude.json (user-scope MCP servers, as `claude mcp add --scope user` writes), with a backup.

## Changes to earlier features
- Agent connections now lists five agents. The other four were checked against their makers' docs: same files as before.

## How it was validated
- npm test: a new test merges, reads and removes the Claude Code entry and keeps every other key of the file.
- Not yet tried on Windows by hand.

## Quality check
- Not yet.

## Known issues
- Close Claude Code before pressing Connect: it rewrites ~/.claude.json while it runs.

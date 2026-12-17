---
version: next
date: 2026-12-17
codename: Meet the Crew
base: df79ba59e53277b9883ffa44664960d8ba49ea04
---
## Summary
Set up a Mission, choose one default AI and hand work to specialists on the Team board.

## What's new
- Guided and Code views, board conversation, local interface preview and production links.
- Tap a robot to learn its shortcut. The crew reports starts, blockers and handoffs with optional sounds.
- Nine crew roles with Mission defaults, pinned workers and optional local Qwen advisors through Ollama.

## Changes to earlier features
- Crew assignments stay on this PC. Existing Build, Test and Review picks carry over.

## How it was validated
- Checked role permissions, automatic assignments, manual overrides and the connection flow.

## Quality check
- A role cannot switch to a different provider after you review the assignment.

## Known issues
- Creative directors deliver briefs. Local models require a running local server. See 1.12.2 for earlier limitations.

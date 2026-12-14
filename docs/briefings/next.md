---
version: next
date: 2026-12-14
codename: Next
base: dfd8fc8fa3b0ae60f4d60177dd5ff7a5fed311c2
---
## Summary
Phone approvals: an agent you drive from your phone can ask DreamSuite to push, open a pull request or report a run, and it only happens when you give your 2FA Auth Code for that one request.

## What's new
- Security > Agent keys has a Phone approvals switch, off by default. Turning it on or off needs your 2FA Auth Code.
- With it on, a push, pull request or run report asked for by any connected agent (Claude, Claude Code, Codex, Gemini, LM Studio) gets a request number. Clients that can show cards (Claude, Claude Code, Codex) show an Approve or Decline card; every agent then asks you for your 2FA Auth Code and passes it with the new approve_request tool.
- Deploys and test emails are never relayed: they stay approve-on-this-computer only.

## Changes to earlier features
- Amazing3D Studio windows open with the studio in them on Windows. They came up blank because the window was made in a synchronous command, which Tauri documents deadlocks WebView2; the command is now async, like the pop-outs and the Admin window.
- The key ask card says when a request waits for a phone approval and hides its Allow button, so a relayed request cannot be approved twice.

## How it was validated
- A new test fails if any command that makes a window is not async. The studio page itself loads in Chromium under the app's own routes and content policy (front page, lands and library counts shown).
- npm test: 152 Rust tests pass, including a relayed request showing a card where a decline refuses it, and a relayed request taking one try, from its own agent only, within 5 minutes.
- A code is checked against the vault's step-up code, and the request's mission and branch are checked again before it runs.

## Quality check
- A card alone never approves: a Codex start flag can answer cards automatically, so the 2FA Auth Code is required for every relayed request.
- Three wrong codes from one agent pause that agent's key asks.

## Known issues
- Windows behaviour of the cards in each agent's client is untested until the owner's install.

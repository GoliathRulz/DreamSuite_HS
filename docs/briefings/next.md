---
version: next
date: 2026-12-17
codename: Lights On
base: 915c5c02ea959762957fdfcfef01d330c8b1c10a
---
## Summary
You can see at a glance which AI is connected, and to which Mission: three lights with a word each (green Connected, yellow Not connected, grey Not set up) in the toolbar, on every Mission's card and in Keys and vault. Each Mission says which AIs work on it, and the web Admin's new AI connections page rolls it all up for leaders.

Update: each PC with its Update button, then the web Admin with a Manual Deploy on Render (it adds database migration 12).

## What's new
- The Team board reports locked access, a closed vault and kit problems separately from dropped connections.
- Pick crew from Keys and vault, choose a worker and open the Team board. On Windows, Crew also checks for the Codex desktop worker.
- The toolbar light for the Mission on board: AI connected, No AI or AI lost. Press it for the steps to connect again, with Open Claude Code here, Say hello to your AI and Keys and vault buttons.
- Works with on every Mission's card: each AI's light for that Mission, green only when it works in that Mission's folder now, and Pick the AIs for this Mission. The list stays in DreamSuite on this PC, not in the Mission's files.
- An AI that works in another Mission's folder than the one on board, or is not on the boarded Mission's list, is refused before anything runs, with what to do.
- The web Admin's AI connections page (Owner, Admins and Leads): AIs connected now, requests that succeeded, connection stability and things to fix, each against the period before; What to improve; Connected now; stability per PC and AI; what is used; success and failure; activity with a CSV download.

- Share AI activity in Keys and vault pauses reports on this PC. Resuming sends waiting activity.

## Changes to earlier features
- Restored 1,452 misplaced voice clips. The recording tool now checks each sentence against its saved audio fingerprint.
- Closing a run removes its AI attachment. Runs search and Admin chat keep keyboard focus during refresh.
- Admin shows a retry when sign out fails. Reports with conflicting contents cannot share manual accessibility checks.
- Agent connections uses the same three lights: green now means connected right now; whether the AI proved itself with its hello is said in words beside it. Amber and red are gone.
- The dreamsuite-keys tool checks in with DreamSuite when it starts, every minute and when its AI closes it. Closing your AI, shutting down or locking DreamSuite is never counted as a drop.
- Each request in the agent audit log now records the Mission on board.

## How it was validated
- Browser tests reproduced and then passed the search, chat, sign out and AI context cases.

## Quality check
- Connection timing includes sleep. Hardware and assistive technology checks still need separate confirmation.

## Known issues
- Carried from 1.11.0 until fixed: see v1.11.0.
- Connection history starts the day 1.12.2 is installed; earlier days show no data.

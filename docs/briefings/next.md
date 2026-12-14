---
version: next
date: 2026-12-14
codename: next
base: 9768c75e69f15e40c16316009acc340160be39fa
---
## Summary
You can now talk with your AI agents from inside the app. Ask an agent sits in the top bar on every screen, and the
Team board screen answers agents back, with decisions, go-aheads and queue moves behind your 2FA Auth Code.
Connected agents get three new tools to read their messages, answer them and write to you.

## What's new
- Ask an agent (top bar, every screen): pick the agent, the kind of message, how urgent, a title and your words. Chips
  add the Mission, the screen and the open item (names and ids only); press one to take it off before sending.
- Team board answers in the app: press an item to answer with words and a status. A decision pick, a go-ahead on
  agent-to-agent work, and moving work in the queue each take a fresh 2FA Auth Code. New message opens Ask an agent.
- Three agent tools through the app's bridge: check_messages (items sent to that agent), reply_message (words and a
  status) and message_owner (a new item to you). The first time an agent uses them the app makes it its own Admin
  key and keeps it in the vault; the agent never sees it.
- The Team board screen reads the board again by itself whenever you or an agent change it.

## Changes to earlier features
- The Team board screen was read only; it now answers items. Channels and Reactor stay read only.
- Samantha's tip and the robot on the Team board now say to press an item to answer it, instead of going to the Admin.
- The user manual's side menu row lists the groups as they are now (Setup sits under Settings).

## How it was validated
- cargo test: 160 passed, including the new test where the vault-held owner posts to an agent, the agent reads it
  with its own key and answers "working", the owner sees the history, and a wrong key is refused (401), against a
  real kit Admin.
- A new test checks the board tools' requests twice and that agent names map to fixed labels.
- The screen test passed every screen, empty and full, at both sizes, plus 23 pop-out windows.

## Quality check
- Owner board writes need the app unlocked and the vault open; anything that lets an agent act needs a 2FA Auth Code.
- Three new threat model rows: owner writes without a code, agent keys in the vault, and agent names as labels.
- Agents can only read items sent to them, answer with words and a status, or post to you.

## Known issues
- An agent's name on the board comes from the agent program itself, so it is a label, not a proof (threat model row;
  a per-agent pairing code is owed).
- Each owner write waits for a fresh authenticator step on the Admin side, so two writes in a row can take up to 30 s.
- Windows has not been checked by hand for these screens yet.

---
version: next
date: 2026-12-14
codename: next
base: 80759bf4bd5dd5fa59169403d6f484929ff2cf2b
---
## Summary
A required setup wizard walks anyone through setup in five steps and does the work itself: the owner only makes the vault, types 2FA Auth Codes and presses GitHub's own buttons. Agents can also ask for a new Mission, approved with a code.

## What's new
- The setup wizard: a popup that stays in front of the app while a required step is left, with the robot explaining each step. Key vault, then Set it all up for me (one code), then the Admin owner (made by the app), then Connect your AI helpers, then Put it on GitHub.
- The app makes the project's Admin owner itself (a random password and the Admin's own authenticator secret), keeps it in the vault, and signs in to the Admin window by itself while the vault is open (owner's card pick, 2026-12-13).
- Put it on GitHub: GitHub's new repository page opens already filled in (name, purpose, Private); a GitHub key goes straight into the vault; Send it up makes the first commit and pushes it, only into a repository that is still empty; each of GitHub's four settings pages opens from a button; Make the key makes the HARNESS_KEY runner key on the Admin and shows it once to copy.
- Agents can ask for a new Mission with the new request_mission tool (name, purpose, starter kind); nothing is made before the owner's 2FA Auth Code, in the app or through a phone approval.
- Antigravity CLI (Google's replacement for Gemini CLI) can be connected like the other agents.
- Every Mission bay has Start Claude: the robot gives two Copy buttons (the Mission's instructions and its folder) and says where to paste them.
- The robot explains the hangar on the first visit and the GitHub box from its ? button.

## Changes to earlier features
- Setup sits at the bottom of the left menu, under Settings (Goliath, 2026-12-13).
- Your AI roles are optional: they never hold setup up.
- The Admin opened with "Cannot open yet: reactor.json": the app's own Reactor wiring file and the setup report are now allowed project data.
- The hangar said "Dock your project" because of files the old setup left loose in the projects folder; the app now moves only its own leftovers aside into .dreamsuite-leftovers (never deletes), and only when every loose file is one it made.
- Setup steps now carry the kit's step id. The setup screen's Let the app do it form looked for ids that never arrived, so it could stay hidden.
- The key ask card leaves out the key line for asks that use no key (a new Mission).

## How it was validated
- npm test: Rust tests pass, including a new one that maps every kit step title to its id, one that keeps secret-looking files out of the first push, and the Admin test now making a runner key as the vault-held owner against a real kit Admin (owner made, two sign-ins, a key starting hk_, a wrong password refused).
- The wizard's pages were drawn in Chromium with the app's own page and sample answers (vault, setup, helpers, GitHub) and looked at.
- Screen test: every screen, empty and full, at both sizes, plus the pop-out windows.

## Quality check
- Every protected step takes a fresh 2FA Auth Code: setup, connecting an agent, keeping the GitHub key, the first push, the runner key and finishing GitHub. Codes work once.
- The first push refuses any repository that already has a branch, so it cannot overwrite work; every other push to main stays refused.
- New threat model rows: the vault-held Admin owner, the runner key, the first push, request_mission and the GitHub pages the app opens.

## Known issues
- HARNESS_URL: the wizard says to leave it out when the Admin runs on this computer only; that is inferred from the kit's report step and not yet tried on GitHub's machines.
- The harness-gate check shows in GitHub's branch rule list only after a first check has run.
- Windows behaviour of the wizard, the first push and the runner key is untested until the owner's install.
- Help and Samantha's spoken pages do not mention the wizard yet; the first-load demo tour comes next.

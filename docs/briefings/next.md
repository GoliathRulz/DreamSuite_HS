---
version: next
date: 2026-12-14
codename: next
base: 269dafdbbb66fe1910448c793d3efcc484aa6b22
---
## Summary
Crew, step 1: each Mission can name an AI agent for Build, Test and Review, and a Team board item can be run with
that agent at the press of a button, behind your 2FA Auth Code. The agent works on its own branch with its tightest
settings, DreamSuite runs the harness check after it, and the answer comes back on the item. A Code mode switch
shows the exact commands and raw output. Setup now updates the app first, can be closed for now with the other
screens hidden until it is done, and offers the demo any time; the setup proof no longer fails on projects like
Dream Street.

## What's new
- Missions, Crew tab: a card per job (Build, Test, Review) with an agent button each (Claude Code, Codex, Antigravity
  CLI; LM Studio reviews only). Not installed agents are marked. The running job shows with Stop the job; the last
  jobs list each result, commits, the harness check and the branch.
- Run with the crew, in a Team board item's drawer: tap a job, type the 2FA Auth Code, Run. One job at a time.
- Build and Test run on the branch crew/<item id> from a clean folder; Review reads that branch. Time limits 45, 30
  and 20 minutes; at the limit the agent and everything it started are stopped.
- After Build or Test the app runs the Mission's harness check itself, answers on the board item, and puts the folder
  back on its branch.
- Code mode (switch on the Crew tab): the exact command each pick runs, and each job's raw output (last lines).
- LM Studio reviews with the model loaded on this computer, given the task and the branch diff, with no tools.
- Updating before setup: at every start while setup is left, the newest signed Amazing3D and rules versions install,
  then the app's own signed update (it restarts on the newest build), before the setup popup opens.
- Setup popup: Close for now and Play the demo. Finish setup in the top bar brings it back. The Setup screen has
  Play the demo too.
- README: a Download link that always opens the newest release (installer and Source code zip).

## Changes to earlier features
- A Team board item's drawer has a Run with the crew box under the answer box.
- Mission cards keep the crew (which agent does each job).
- While setup is left, only Home (its Updates card), Setup, Settings and Help show; before, the popup could not be
  closed at all.
- Kit 2.12.2 (from 2.11.0): Ask the harness loads in a project whose package.json says "type": "module", which made
  the setup proof fail with "Avalon.build is not a function" (Dream Street). The proof step now shows the failing
  line, not the last lines of the stack.
- Builds are published as GitHub's Latest release (were prereleases), so the README link never changes.

## How it was validated
- New Rust tests: every command is fixed text with no unsafe mode (no danger-full-access, no skip-permissions,
  Review cannot edit or commit); the folder guard refuses .mcp.json and hooks or allow rules in .claude settings;
  a job starts clean on its own branch with the task file kept out of git, and finish puts the folder back on main;
  a job is stopped with its whole process tree at its limit and by Stop; no variable named like a key reaches the
  agent; answers are read from each agent's output shape and key-shaped lines are taken out; LM Studio's loaded model
  is found.
- Every flag was checked against the makers' own docs on 2026-12-14 (Claude Code headless, Codex non-interactive,
  Antigravity CLI reference, LM Studio REST and MCP).
- The Crew tab was looked at in a browser with sample data, Code mode on.
- The kit selftest passes inside this repository, whose package.json says "type": "module" (536 passed, 0 failed);
  before the kit fix it threw at the same place as the owner's setup.

## Quality check
- Four new threat model rows: unattended agent runs, folder settings that widen an agent, words on an item that try
  to steer the agent, and keys in a job's words or output.
- A 2FA Auth Code for every job; nothing from the page or the board reaches a command line.
- DreamSuite never sees or keeps an AI login: each agent uses its own sign-in.
- Update before setup takes nothing from the page and installs only signed versions, through the same checks as
  self-patching (new threat model row).

## Known issues
- Not yet run against the real agents on Windows: each agent's sign-in, Antigravity's sandbox on Windows, and npm
  .cmd agents need the owner's hand check.
- A build agent can change the project's scripts and run its tests, which runs the project's own code.
- Handoffs between jobs and a queue come in later steps, after the owner's OK.
- Update before setup needs the owner's check on Windows (the restart into the new build).

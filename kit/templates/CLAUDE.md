# {{PROJECT}}: read this first

Every AI agent session in this repository reads this file. It stays short on purpose: the rules live in the files it
names.

## The harness

This repository runs the Harness Kit: a delivery line for code written with AI agents.

1. **Before you build anything,** read your area of [`harness/LESSONS.md`](./harness/LESSONS.md): every rule this
   line has paid for, each with an id. Before you call work done, run its "Before you call it done" list.
2. **How the line runs** is [`harness/HARNESS.md`](./harness/HARNESS.md): the spending procedure (local checks first,
   the `ready-for-ci` label last), the merge line, checkpoints and what never to do.
3. **Before every push,** run `npm run harness:check` (it picks the checks your change can reach and runs them the way
   the gate does). Push once it passes. Put the `ready-for-ci` label on the pull request last.
4. **When something fails, and whenever something gets fixed,** write it into
   [`PROJECT-LESSONS.md`](./PROJECT-LESSONS.md) in the same pull request as the fix (LESSONS.md W-12). Every change
   leaves what it touches more reliable, faster, safer or cheaper, never one at the cost of another (W-13).

Four rules that hold everywhere:

- Don't make stuff up: every claim is checked or marked as inferred (W-1).
- Ask before going off the requirements, and leave alone what you were not asked to touch (W-3).
- Never skip, disable or weaken a check to get green (W-10, W-13).
- Secrets never go in the code, a log or a chat (S-3).

## This project

Add the project's own rules here: what it is, who decides, where its docs live, and anything an agent must ask about.

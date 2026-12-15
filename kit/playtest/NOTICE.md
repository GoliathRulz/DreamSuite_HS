# Notice: the play tester and Autopilot

The play tester (this folder) is the Harness Kit's own code. It was written after reading Aura Autopilot by Ramen VR
(github.com/ramenvr/autopilot, read at commit 48966d17 of 2026-10-30), which is licensed under the Apache License,
Version 2.0. A copy of that license is `LICENSE-AUTOPILOT.txt` beside this file. Autopilot's repository has no NOTICE
file of its own.

**No source code from Autopilot is copied here.** Autopilot is a Python program with plugins for Unreal, Unity and
Godot, and it asks paid models to write its harnesses and pick its moves. The play tester is JavaScript for web pages,
plays in Chromium, and picks every move on its own machine.

These ideas came from reading Autopilot, each rewritten in our own words and code:

| Idea | Autopilot's file | Ours |
| --- | --- | --- |
| A harness of moves (name, description, run, facts, effect), a plan of steps read from the game's state, a status of running, done or failed with evidence | `autopilot/kit/harness.py` | `contract.mjs` |
| The tick loop: observe, decide at decision points, step the running move, stall detection | `autopilot/runtime.py` | `runtime.mjs` |
| Not repeating a move that keeps failing | `autopilot/runtime.py` | `picker.mjs` (the failing penalty) |
| A memory folder per game that runs learn into, reset by moving it aside | `autopilot/memory.py` | `memory.mjs` |
| Four kinds of run (exploration, testing, verification, goal) and the exit codes 0, 2, 3 and 1 | the README and the command line | `contract.mjs` `KINDS`, `report.mjs` |

What is ours alone: the move picker (in place of Autopilot's paid decision model), the browser engine and its refusal
of every other site, the explorer, the size walk's rules on each screen, the numbers over time, and the Admin's Play
tests page.

"Aura", "Autopilot" and "Ramen VR" are named here only to say where the ideas came from. The play tester is not made,
endorsed or supported by Ramen VR, and uses no name or logo of theirs.

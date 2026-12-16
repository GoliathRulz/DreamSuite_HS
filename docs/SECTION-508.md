# Section 508 in DreamSuite

What this page is: how DreamSuite checks a Mission against Section 508, what it keeps, and what a pass does and does
not mean. Section 508 of the Rehabilitation Act asks US federal agencies to make their technology usable by people
with disabilities; the Revised 508 Standards (36 CFR 1194) point at WCAG 2.0 Level A and AA for web pages and
software. No tool can certify conformance, and there is no official Section 508 logo. DreamSuite says "tested
against", never "certified" or "compliant".

## Where the parts live

| Part | Where |
|---|---|
| The gate, its rules, reports, fix loop, badges and add-ons | The Harness Kit, `kit/section508/` (its README.md and RULES.md) |
| The switch for a Mission | PC, Section 508 screen (`ui/s508.js`, `commands/s508.rs`), through `kit/section508/s508-switch.mjs` |
| Reports for the team | Web Admin, Section 508 page (`web/public/s508.html`, `web/server/lib/s508.mjs`, migration 11) |
| For people | Help, "Section 508: checking your Mission", on the PC and the web Admin, with a Show me walk |

## How it runs

1. On the PC, the switch adds the gate to the Mission's checks: a config (the device review's, when there is one),
   the `check:508` script and suite, and an ignore line for `s508-report/`. Off takes it out of the suites and keeps
   every file. The switch never loads the project's config or runs its code.
2. The Mission's own checks run the gate: every listed screen at 1280x800 and 390x844, axe-core's WCAG 2.0 A and AA
   rules, a Tab walk (reach, no trap, visible focus), motion past 5 seconds under reduced motion, captions. A
   Required finding fails it.
3. `s508-report/fix-contract.md` gives the AI the mechanical fixes and keeps judgment for a person; a fault still
   there after two fix runs goes to a person.
4. A person checks the seven manual items and ticks each on the PC screen, with their name; the tick is kept per
   build.
5. The PC sends the latest run to the web Admin with its sync. The Admin checks the run's SHA-256, refuses one that
   does not match or holds anything shaped like a key, keeps it as sent and never changes it.
6. A badge (ten designs) is made only from a run that passed, with a build and all seven items ticked. On the web
   Admin none is made once a later run of that Mission failed.

## What a pass means

No automated finding on the screens listed, at the two sizes. Screens not listed were not tested. The manual list is
what a person recorded; nothing checks that a screen reader pass was really done. The hash proves a report is
unchanged since the PC wrote it, not that the gate ran honestly. The ACR draft says Does Not Support where a check
failed and Not Evaluated until a person has done the manual list.

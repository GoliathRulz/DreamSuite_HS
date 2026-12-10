# The agents in the process

Who does the work on the line: every role an AI agent, a model, a rule or a person plays, what each one may do, and
where each one must stop. The line itself is in [`HARNESS.md`](./HARNESS.md); the rules cited here are in
[`LESSONS.md`](./LESSONS.md).

## The short answer

The harness gives every job to the cheapest worker that can do it right (R-4 to R-7):

| Kind | Count | Used for | Never |
|---|---|---|---|
| Rules in code | 10 automated workers | Every job with a right answer: exact, free, auditable | Guess |
| A small model | 1 advisory role | Advice where a rule falls short, as a note | Act on its own |
| An AI agent | 3 roles: code, QC, art | Judgement: fixes, design, conflicts, checking the automation | Decide what changes the goal or cannot be undone |
| People | Owner, admin, viewer | Decisions that change the goal or cannot be undone, asked once with a recommended answer | Babysit a run: a check-in does that (P-12) |

On top of the roles, the line hands three **duties** to an agent during a change: the pull request driver, the line
keeper and the second reviewer.

## The AI agent roles

Tools, agents and the runner ask for a role, never a provider. One committed file, `ai.roles.json`, names the provider
and model for each role (one for all of them, or one each), and each key lives only in an environment variable
([`ai/README.md`](./ai/README.md)).

| Role | Does | Reads first | Never |
|---|---|---|---|
| `code` | Writes and changes the code and walks each change down the line: plans, builds, runs the precheck, fills the task contract, labels when done, fixes a red run from its annotations, writes the checkpoint | The project's agent file, `harness/LESSONS.md`, `PROJECT-LESSONS.md` | Weakens a check to get green (W-10, W-13), force pushes a shared branch (P-3), decides what changes the goal (R-7) |
| `qc` | Checks the work: reviews the diff, names missing tests and what could break, checks each claim's rung on the evidence ladder (W-18) | The change, its task contract and evidence, the lessons it touches | Passes a claim nobody checked (W-1); returns an empty pass (a refusal is reported as a refusal) |
| `art` | Pictures, icons, reference sheets and the look of things, for the code agent to place | The ask and the project's art rules | Ships a visual change the owner has not seen as screenshots (W-6) |

Each ask logs its role, provider, model and token counts (never the prompt or the answer), shown on the Admin's AI
roles tile.

## The advisory model

A small model is used only where a written rule falls short, and its output is a note, never an action (R-5). The kit
measures its spend and how often its note was right. Any new automated action, of any kind, runs watch-only until it
agrees with what people and the agents did with zero unsafe decisions over a set count (R-9), and keeps one switch back
to manual (R-10). The system tunes numbers only inside written limits; rule changes go through review like code (R-12).

## The duties an agent takes on

These are not separate programs. The line assigns them, usually to an AI agent, so no change and no merge is ever
without an owner.

| Duty | What it holds |
|---|---|
| **Pull request driver** | Every open pull request has one. It keeps the change moving (precheck, label, a check-in of its own after the label to read the run's state, fixes, merge) (P-12). When a driver leaves, a new one is named the same day, and after the fix goes live it asks the live site once and says what it answered (P-14). |
| **Line keeper** | Owns the merge line: one merge at a time in an order everyone can see, the next one ready while the current one runs, the runner watched before an urgent merge (P-13), the default branch brought in only when it matters, holding at the third catch-up (P-31). Keeps the decision trail, one row per label, run, red, rerun and merge (W-18). |
| **Second reviewer** | Needed when a change loosens a gate (a raised limit, a skipped or narrowed test, an ignored failure, a new exemption, a suite taken out). The tripwire names it before the label, and it lands only with the owner's go-ahead and a second reviewer, recorded on the branch (P-29). |

## The automated workers

Ten pieces of the line do every job that has a right answer. None of them is an AI model ([`HARNESS.md`](./HARNESS.md)
section 2).

| Worker | File | What it does |
|---|---|---|
| Precheck | `bin/precheck.mjs` | Runs the suites a change can reach, as the gate would, on your own machine |
| Tracer | `bin/trace-reads.cjs` | Records every file each suite reads |
| Chooser | `bin/proven-suites.mjs` | Keeps an earlier pass only when nothing it read changed |
| Gate's steps | `bin/proven-gate.mjs` | Fetches and checks the pass records, estimates and forecasts the run, writes the record |
| Meter | `bin/suite-cost.mjs` | Each suite's cost and budget with the spread of its last ten; a quiet suite named before its wall limit |
| Tripwire | `bin/gate-loosen.mjs` | Names every change on a branch that loosens a gate, before its label |
| Trail | `bin/decision-log.mjs` | One row per decision for long or unattended work |
| Sender | `bin/send-run.mjs` | Tells the console about runs, deploys and the read map |
| The gate | `templates/harness.yml` | The one hosted check before a deploy, once per change when it is ready |
| Console | `console/` | Four lights per change, the meters, and what needs you |

Tools that set up or prove the line rather than run it: the setup page, the selftest, the VR checks, the frame cap,
the encoder, the AI roles tool and the Admin.

## How one change moves through them

```
Plan -> Build -> Our checks -> Ready -> The gate -> Merge -> Live
code    code,    precheck,     driver   chooser,    line     sender,
agent   art      tripwire      labels   gate        keeper   console
              \__________ the QC agent reviews; a small model may add a note __________/
                 the owner decides anything that changes the goal or cannot be undone
```

## The people the agents work for

| Role | Decides or opens |
|---|---|
| Owner | Everything. Alone: the console, the Team board's go-aheads and the order of the work queues, agent keys, accounts. Decides what changes the goal or cannot be undone (R-7). |
| Admin | Security, server health, page errors, the kit, AI roles, the inboxes, invite codes; reads accounts. |
| Viewer | The Admin home only, until the owner gives the role more. |

Agents meet on the Admin's **Team board** ([`admin/README.md`](./admin/README.md)). Each agent has a key of its own
that reads the board and writes as that agent, nothing else. An item between two agents waits for the owner's
go-ahead before its recipient may act on it or reply, and a red gate run lands there as a tier 1 item for the owner.

## What no agent ever does

The list in [`HARNESS.md`](./HARNESS.md) section 9 holds for every role above: never weaken a check to get green, run
the checks on the production host, rerun a red run to see if it passes, force push a shared branch, paste a key, let a
test reach a live service, write a claim nobody checked, or write an owner's go-ahead the owner has not given.

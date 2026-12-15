# The Reactor: Reactive Harness Engineering

Reactive Harness Engineering (RHE) is a way to run a harness's rules: the rules that have a right answer are written as
small decision tables, a rules engine called the Reactor applies them the same way every time, and people decide
everything else. The concept and its name are the kit author's own (credited on the manual's last page). Rule P-35 in
`LESSONS.md` is the short form; this page is the guide.

## 1. Why

A harness collects rules faster than anyone can remember them. Some are held by a check; the rest are held only by a
document or a habit, and an AI agent applies those by reading the documents again for every change. That is where
rules get missed, and where tokens go. The Reactor answers "which rules apply to this change, and what do they ask of
me" from facts a script can read, in milliseconds, with the reason each rule applies.

What it is not: it does not make the gate's suites run faster (deciding takes microseconds; the minutes are in the
suites), it never decides which suites run (proof of what each suite read does that better than a rule about paths),
and it never replaces judgement.

## 2. The words

| Word | Meaning |
|---|---|
| Reactor | The engine: the facts collector, the evaluator and its tables. Advisory unless a step is switched on by a person. |
| Seed | The smallest working reactor a new project starts from (`templates/reactor-seed.json`). |
| Event | What wakes it: a push, a label, a gate result, a red, a lesson added, a weekly tick. |
| Facts | What it reads, read only: changed files, their added lines, the branch, whether the tree is clean, and facts the project adds. |
| Table | One small decision table for one question, such as "before a push". |
| Row | One when/then rule, naming the lesson or rule id it carries out. Rows only add requirements. |
| Hit policy | How many rows of a table may match: `collect` (every match adds a step), `first` (the top match only) or `unique` (two matches are an error, never a guess). |
| Case | A row whose then hands over to another table, one level deep only. |
| Otherwise | What a table says when no row matches. Required on every table; the careful default is to stop and read the rules. |
| Outputs | STEP (something to do), READ (a document to read now), ASK (a decision only a person makes), REFUSE (not allowed; stop). |
| Trace | Why each row fired or did not, in plain words (`--why`). |
| Driving statement | What the people steering the line want the Reactor to push toward, in their words, with who set it and what measures it. |
| Shadow | Running beside the real process and logging every disagreement, before anything depends on it. |
| Proposal | A draft row the Reactor writes from evidence (a miss, a new lesson). It waits for a person. |
| Promotion | An approved row becoming the holder of its rule. |
| Retirement | A row taken out by a reviewed change, after it was flagged as never firing or mostly overridden. |
| Reactor score | The weekly numbers: misses, overrides, tokens spent finding rules, rules held only by documents. |

## 3. Start small: the seed

A project does not write its whole reactor at once. It starts from the seed and grows it one row at a time.

```
node harness/bin/reactor.mjs init --tables harness/reactor.json     # writes the seed; never overwrites a reactor
node harness/bin/reactor.mjs lint --tables harness/reactor.json     # the tables' shape, ids, hit policies, depth
node harness/bin/reactor.mjs next --tables harness/reactor.json --why
```

The seed holds what any line needs from day one:

1. **One driving statement**, to be rewritten in the owner's words.
2. **One table, `before-push`, hit policy `collect`**, with three rows: a conflict marker in an added line is refused, a
   dirty working tree proves no commit, and a change to the gate's own workflow is a decision for the owner.
3. **An otherwise** that sends the agent to the project's rules.

Then it grows with the project, in this order:

1. **Each lesson the project pays for** gets a row when its rule is mechanical: the Reactor can read when it applies
   (a path, an added line, a label, a count). Name the lesson id in `rule`.
2. **A second table** when one question has several exclusive answers (the state of a pull request: labelled, done,
   still building). Give it hit policy `first` and reach it with a `case` row.
3. **Project facts**: a small wrapper adds facts the kit cannot know (the gate's key files, the project's script
   names) and calls `main(argv, extraFacts)`.
4. **Driving statements** as the owner's aims change. Keep them few; each one names what measures it.

Sort a project's rules before writing rows. Every rule is one of: **mechanical** (when it applies and whether it was
met are both readable), **trigger** (when it applies is readable; meeting it needs a person, a reviewer or a run: the
row says so as a STEP or ASK), **judgement** (always on, no fact says when; stays a habit and a reviewer's job), or
**not the Reactor's** (product behaviour a product check holds best). Only the first two become rows.

## 4. Driving statements

Driving statements steer the Reactor without changing what any row requires. They sit at the top of the tables:

```
"drive": [
  { "id": "tokens", "says": "Spend fewer tokens: a thread reads only the rows and docs the Reactor names.",
    "by": "the project owner, with the date", "measure": "rule docs read per change" }
]
```

Every report prints them first, so the outputs are read in their light. In the later phases they rank the proposals
(which new row to draft first) and choose the weekly score's headline numbers. A driving statement never acts on its
own, never loosens a row and never answers an ASK. Only a person writes one.

## 5. A row, written out

```
{ "id": "key-files", "rule": "PROJ-12",
  "when": { "changedIn": "keyFilesChanged" },
  "then": { "kind": "ASK", "text": "This change reruns every suite: get the merge line's OK first." } }
```

Conditions: `{ always: true }`, `{ fact: name }`, `{ eq: [name, value] }`, `{ gte: [name, n] }`, `{ changed: glob }`,
`{ changedIn: listFact }`, `{ missing: glob }`, `{ added: regex, in: glob }`, and `{ all: [...] }`, `{ any: [...] }`,
`{ not: c }`. Unknown or missing facts never make a condition true. Write `\u` escapes in a pattern rather than the
character itself when the character is one the house style bans.

## 6. Where people come in (human in the loop)

The Reactor reads, decides what the rules say and tells; people decide. These are the places a person is required, and
every diagram of the Reactor marks them:

```
  EVENT (push, label, gate result, red, lesson added)
    |
    v
  FACTS (read only: git, files, the project's facts)
    |
    v
  TABLES (rows, hit policies, one-level case, otherwise)
    |
    +--> STEP / READ ------------------> the agent does it
    |
    +--> REFUSE ----------------------> agent stops  ==> [HUMAN] clears it, or a fix does
    |
    +--> ASK -------------------------> [HUMAN] decides: goal, cost, a step that cannot be undone
    |
    v
  MEASURE (each row: fired, overridden, time)  -> REACTOR SCORE weekly ==> [HUMAN] reads it
    |
    v
  PROPOSE (draft rows from misses and new lessons, ranked by the driving statements)
    |
    v
  [HUMAN] REVIEW: approve, change or drop each proposal; a second reviewer for anything near the gate
    |
    v
  PROMOTE (a normal small pull request, its own rollback unit) -> back to TABLES
```

The rules that keep people in the loop:

1. **An ASK is never answered by the Reactor or by another agent.** It is a person's decision.
2. **Rows only add requirements.** A row that would skip a check, raise a limit or allow a failure is gate loosening:
   it needs the owner's go-ahead and a second reviewer, like any other change to the gate (rule P-29).
3. **Learning proposes; people approve.** Nothing the Reactor learns changes a table until a person approves it.
4. **Driving statements come only from people.**
5. **Switching a step from advisory to acting** (the Reactor running a step itself) is the owner's decision, one step
   at a time, after a shadow period with every disagreement looked at.

## 7. Growing it safely: the phases

| Phase | What | Ends when | Human in the loop |
|---|---|---|---|
| 0. Catalog | Sort the rules held only by documents: mechanical, trigger, judgement, not the Reactor's. | The owner approves the first rows. | The owner approves the catalog. |
| 1. Advisory | Seed plus the first rows; `next` prints; nothing reads it. | Its selftest is green and it adds no gate minutes. | The owner approves the build. |
| 2. Shadow | `reactor.mjs shadow` runs as the precheck's last step and appends what it would have held, one line a run, to `reactor-shadow-YYYY-MM-DD.jsonl` in a git-ignored folder (kept 30 days, under 2 s, local git only, always exit 0); `shadow-report` tallies each row. | 7 days or 20 pull requests, every disagreement looked at. | A person reads every disagreement. |
| 3. Hard stops | The shadow step takes `--enforce <row ids>`: a REFUSE row the owner named fails the precheck, with its words; every other output stays advice, and a skipped run (slow, a git fault) stops nothing. | The precheck stays fast; a rollback checkpoint is recorded; each named row has a shadow record with no wrong firing. | The owner names each row; removing its id takes it back. |
| 3b. Reactive | It listens for events and keeps a score per row. | A week of scores. | A person reads the score weekly. |
| 3c. Proposals | It drafts rows from misses and new lessons, ranked by the driving statements. | A first batch judged. | A person approves or drops each draft. |
| 4. Promotion | Approved rows become holders of their rules, one at a time. | The count of rules held only by documents falls. | The owner approves each promotion. |

## 8. References

Forgy, C. L. (1982). Rete: A fast algorithm for the many pattern/many object pattern match problem. *Artificial
Intelligence, 19*(1), 17-37. https://doi.org/10.1016/0004-3702(82)90020-0

Object Management Group. (2024). *Decision Model and Notation (DMN)* (Version 1.5, formal/24-01-01).
https://www.omg.org/spec/DMN/1.5

Rizzi, M. (2026, April 7). Harness engineering: Structured workflows for AI-assisted development. *Red Hat Developer*.
https://developers.redhat.com/articles/2026/04/07/harness-engineering-structured-workflows-ai-assisted-development

The hit policies (`unique`, `first`, `collect`) are borrowed from the DMN standard's decision tables. Rete is cited as
the classic rules-engine matching method the Reactor deliberately does not use: at hundreds of rows, a plain pass over
the tables takes microseconds, so Rete's speed-up is not worth its weight. The words "harness engineering" and the
"fix the harness, not just the output" practice come from Rizzi (2026). Reactive Harness Engineering, the Reactor,
seeds and driving statements are this kit's own.

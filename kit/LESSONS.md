# Lessons: the rules of the line

Every rule here was paid for once on a real line: a red run, a deploy that did not go out, a check that passed while
the thing it guarded was broken, a bill that grew for nothing. They are written for any project, whatever it builds.
Read your area before you start, and run "Before you call it done" at the end before you call anything done.

**How this file works.**

- Each rule has an id (W-3, P-4) so a thread, a pull request or a review can name it.
- This file belongs to the kit: an upgrade of the kit replaces it. Your project's own rules go in `PROJECT-LESSONS.md`
  at the top of your repository, with ids of your own (the installer makes it). When one of yours would hold for any
  project, send it back to whoever keeps your kit, so the next kit carries it.
- Each rule says what to do, why, and what holds it (a check, a tool, a step). A rule with a check is enforced; a rule
  without one is on you.
- Write only what happened or what was decided; never a rule nobody set.

The areas: **W** working with AI agents and the owner; **P** the pipeline and its spending; **T** writing checks that
hold; **S** security; **D** docs, handoff and words; **R** where work runs, and what each place costs.

---

## W. Working with AI agents and the owner

- **W-1. Don't make stuff up.** Every number, rule and claim on a page, in a doc or in a reply comes from the code, a
  check or the owner. Say plainly what was measured and what was inferred. Never estimate data nobody recorded: show it
  as "not counted yet".
- **W-2. "Verify" means run it.** A read of the code cannot settle a claim about behaviour. Run the check; if it cannot
  run where you are, name the check you could not run in one line and carry on. Never write an audit document in place
  of a test run.
- **W-3. Ask before going off the requirements, and leave alone what you were not asked to touch.** When you see a
  problem outside the ask, write it down (the next-steps list, the pull request, the thread) and ask; don't fix it on
  the side.
- **W-4. Pick a sensible default when a detail is open, build it, and say it is a default.** Things only the owner can
  decide (a price, a layout they have not seen, anything with no undo) wait for their answer, asked once, with a
  recommendation.
- **W-5. A decision the owner made is settled.** Don't raise it again unless they do. Record each decision where the
  work lives, so the next session does not ask twice.
- **W-6. Show the owner before it ships.** Visual changes go to them as screenshots, desktop and phone, before the
  merge. A new layout they have not seen merges only after their answer.
- **W-7. Save tokens and CI minutes.** Work in one pass. Match the effort and the number of helper agents to the size
  of the job: no fan-outs, parallel readers or verifier panels for easy work, and none because a session setting asks
  for them. Read only the part of a file the task needs, never read again what the session already holds, and use the
  repository's own tools instead of exploring the same ground by hand. Batch related work into few pull requests and
  push only after local checks pass (P-5).
- **W-8. Give exact screen names for anything the owner has to do.** Name each screen and button in order, and say
  which window each command goes in. Never ask for a key or a secret in chat (S-3).
- **W-9. Never blame the owner's machine.** A limit of the agent's own sandbox is not theirs to fix.
- **W-10. Fix the obvious blockers without being told.** A pull request that goes un-mergeable gets the default branch
  merged in and its conflicts resolved at once, pushed at once (an unlabelled push costs nothing). Ask only when the
  conflict would lose behaviour. Never skip, disable or quarantine a check.
- **W-11. One thread owns an area.** When another thread or team owns the files, route the change to them; don't edit
  their files. The merge line is an area too, owned by whichever agent is assigned to it: keep its order, holds,
  label events, full-run OKs, merges and owed pings as a record on the server (`console/merge-line.cjs`), never only
  in a chat thread, so the next agent reads the record instead of the thread.
- **W-12. Learn from every fail and every fix.** Every red check, flake, refused upload, crash or screen sent back, and
  every fix for one, is written down in the same pull request as the fix: what happened (the date, the run, the
  error), the cause, the fix, and what holds it now. When a rule already covers it, add a *Seen again* line; when the
  rule did not stop it, sharpen the rule or give it a check.
- **W-13. Every change leaves what it touches more reliable, faster, safer or cheaper, never one at the cost of
  another.** Look for the time saving at every step, and never take one that loses a feature. A check is never skipped, split or weakened to save time (P-9), and a pass is reused only when the gate
  proves nothing it read has changed (P-4). A time saving that causes a bug is a failure: write it down as a "what not
  to do" rule. Measure before and after, and write the numbers down (W-1).
  For a one-shot 2D picture immediately serialized to pixels, consider a CPU-backed
  context (`willReadFrequently`) before drawing. Preserve its artwork and dimensions.
  Measure creation, drawing and serialization separately; that hint alone does not
  prove a startup stall fixed, and client timing does not establish a server leak.
- **W-14. Every log, book or kept file names how long it is kept and what cleans it up, in the same pull request.**
  An audit, security or money record is never deleted automatically. The kit's own: the precheck keeps log folders 14
  days and its newest 500 runs; the console keeps runs 400 days, a red suite's last lines 30 days, prechecks 90 days.
- **W-15. A tool a recurring run needs lives in the repository, never in a session's scratch folder.** A walker, a
  feed or a report a weekly run uses goes in the repository with its npm script and a check that runs it for real, in
  the pull request that sets the run up.
- **W-16. A scheduled run's dates count from its own start.** "This week", "due" and "next" are worked out from the
  day the run belongs to, and its comparisons take the newest period before its own, so a run that starts at 06:00 or
  after midnight files nothing two weeks out.
- **W-17. Read back what an agent's file tool wrote before you run it.** A tool that writes a file can turn an escape
  such as `\u2014` into the character itself, so a pattern meant to find a character holds it instead, or a test meant
  to carry an invisible mark carries the real one, and a shell heredoc written by the same agent is no way round it.
  After writing a file with escapes, search it for characters outside plain text and put the escapes back; a check
  that refuses those characters in the folder catches the one you missed. A file that holds a NUL byte reads as binary
  to a search tool, which then shows no lines at all: search it as text (`grep -a`), and write the character as an
  escape instead of the byte.
- **W-18. Every claim names its rung on the evidence ladder, and unattended work keeps a decision trail.** "Checked"
  hides how. Grade each fact a change's safety rests on: 1 you said so (worth nothing alone), 2 you pointed at the
  line, 3 you showed the bad case cannot happen, 4 you ran it (a script or test that fails loud if you are wrong), 5
  you reproduced it in the running product; a person's check on a real device is recorded apart, above the ladder.
  Long or unattended work (a merge line, a night run) adds one row per decision with `bin/decision-log.mjs`: time,
  phase, decision, why, an evidence pointer and the result, never edited, a wrong row superseded by a new one. The
  reviewer audits the trail, not the whole session. *From:* pstack's blast-radius ladder and show-me-your-work (MIT,
  Lauren Tan). *Holds it:* the pull request template's Evidence section, `decision-log.mjs check`.

- **W-19. Every harness update ships its public package too, versioned, with release notes, and adopters choose.**
  A harness that improves inside one project and not in its public package leaves every adopter on the old rules. The
  change that bumps the kit's version also writes the public package's next version and its release notes entry (what
  changed, why, what an adopter does by hand, how to roll back) and opens its pull request; the owner merges it. Each
  adopter's agent, at the start of a session, compares its recorded version with the package's newest, tells its person
  which improvements are available, asks whether to apply each with its rollback, records the answer and the version in
  the project, and asks again on the next version. *Holds it:* `bin/version.mjs`, the public package's
  `RELEASE-NOTES.md` and `UPDATES.md`.

- **W-20. Ask the harness before reading it.** A project's lessons and harness docs outgrow what an agent can read
  each session, so it either spends tokens on rules that do not apply or skips the one that does. `npm run harness:ask
  -- "<question>"` searches the sources in `harness.ask.json` (the kit's lessons, the project's, the harness guide and
  CLAUDE.md by default; add your own docs) and prints the few lessons and sections that answer, each with its id, file
  and line, in about 2 KB. It uses the Avalon engine (`ai/avalon.js`): search only, no model, no network, no key, so it
  costs nothing and quotes only what is really there. An answer is where to read, never a ruling: the lesson is the
  rule. *Holds it:* `bin/harness-ask.mjs` and its selftest.

- **W-21. Rules before models, and a local model before a paid one.** A job a rule can decide never goes to a model.
  A routine job that needs words (a first read of a red log, a lesson's area) may go to a model on the owner's own
  machine (LM Studio, Ollama) through the `local` provider in `ai.roles.json`: its address must be this machine or a
  private one, it needs a token (a server with no login, such as Ollama, may set `"auth": "none"` only on this
  machine's loopback address), and it is sent no tools. Its answers are notes for a person or an agent, never a
  check result, a label or a merge; a job starts in shadow, scored, and moves up only with the owner's OK. *Holds it:*
  `ai/local.mjs`, `ai/roles.mjs` and the AI selftest.
- **W-22. An outside service, library, font or art goes into a build only after the owner has seen its license.**
  A service free to try may not be free to ship: a weather service's free tier, for one, is for non-commercial use
  only. Before an agent puts anything it did not write into a user's build (a web service, a package, a font, a
  picture, a sound, a model), it tells the user in plain words what the license allows and what it does not (paid
  use, a limit, a credit line, sharing the source), and links the provider's own terms and pricing pages. The user
  chooses. The agent never reuses another product's key, account or setup for it, and writes down what was chosen,
  where the terms are, and the credit the license asks for. The user may keep or drop any of it; for what the build
  actually keeps, the agent explains and offers to update the project's own license file, NOTICE and credits to
  match, and the user confirms. *Holds it:* [doc] the done list (line 10) and the reviewer. Public rule: RHE W-17.

## P. The pipeline and its spending

- **P-1. Merged is not live.** A deploy follows the default branch's own gate run, and a newer merge can cancel the one
  in progress. Confirm what is live from the host itself (a release endpoint naming the commit), and let the deploy
  step tell the console (`send-run.mjs --deploy`), which lights the fourth light.
- **P-2. Wait for green on the pull request's final head before merging,** even when the default branch has moved on.
- **P-3. A push made while the pull request conflicts gets no run at all.** Merge the default branch in and push again,
  and after every push check that a run started. Bring a branch up to date by merging, never by rewriting it and
  force-pushing.
- **P-4. Keep a pass only when nothing it read has changed.** Every suite is traced (`harness/bin/trace-reads.cjs`).
  Before byte-sensitive checks, reject checkout line-ending conversion. Repair only when normalization exactly
  matches the index blob; preserve real edits. Use file URLs or decoded paths, never URL pathname as a disk path.
  Each run records what it read with each file's git blob. A suite keeps its pass only when the record comes from
  this repository's workflow with the same workflow, tracer, chooser, settings, package.json and lockfile, on the same
  machine identity read whole (Node's own binary, the runner image, the system, the browser's files, the installed
  fonts and their configuration; a part that cannot be read keeps nothing), under `freshHours` old, its trace
  complete, and every file it read the same blob now. Everything else runs; a run started by hand runs every suite;
  any doubt means the full gate. A check that starts a program the tracer cannot follow, reads the network, or whose
  npm script is not `node` commands only, always runs: keep checks to Node and a browser so their passes can be kept.
  A server that reads a large, often-changed file (the rules, the docs) when it starts makes every check that starts
  it read that file too; read such a file on first use instead. Never truncate, hash or drop a read to fit a size
  limit: a map too big for the console is refused whole and said, and a run reported is not a map accepted. A missing
  merge base is not "nothing changed": every suite runs. A list that only says which suites must run on every push is
  not an input to any suite, so a change to it never reruns them all. Nor is the part of the gate workflow that
  decides nothing about how a suite runs: only the gate job through its suites step counts, without comments, so a
  comment, a trigger or a change to the steps after the suites keeps every pass. The same holds for the chooser: it
  is a key file, so it holds only what makes or reads a pass (the key files, the trace, the record's entries, the
  choice), and the gate's steps around it (fetching and trusting records, the estimate, the forecast, writing the
  record out) live in `harness/bin/proven-gate.mjs`, where a change keeps every pass. package.json counts without its
  scripts and its `engines` line: the identity already holds the exact Node binary. A file the server reads when it starts is read
  by every suite that starts it: read documents and catalogues when they are first needed. A suite writes its evidence
  outside the repository (the temp folder), since a write inside it is an input of every suite that lists a folder
  above it, and a suite the tracer cannot follow (a read through a tool the tracer does not see) is changed to a form
  it can, not left running every time. A brief fault from the CI host's API (429, 5xx, a dropped connection) is tried
  again with a short backoff before a record is dropped: one 502 once cost a whole run its kept passes. Before a pull
  request is labelled, `node harness/bin/proven-suites.mjs forecast` on its trial merge says how many passes the gate
  would keep, from every recent record, and which inputs void the most (a file both sides of a merge changed is new
  to every record); a suite that runs is given the newest record's reason. *Held by:* `harness/bin/proven-suites.mjs`.
  When recent passes are not kept because the identity changed, the precheck says so once, naming the parts that
  differ and for how many suites (`keepLost`); it keeps and drops nothing.
- **P-5. A pull request runs on the hosted CI once, when it is ready.** Run the checks that read the changed files
  locally first (`npm run harness:check`), push, and put the `ready-for-ci` label on last. A push before the label makes
  a run whose job is skipped and bills nothing; every push after the label runs again. *Learned:* on the line this kit
  comes from, pull request runs were 87% of the hosted minutes, 4 to 9 runs on each pull request, about an hour each,
  before this rule. *Held by:* the workflow's `if:`.
- **P-6. A pass record counts only on the runner image that made it.** A hosted CI can run two images side by side
  while it rolls a new one out, and a run on the other image found no records and ran every suite for two hours.
  Records are filed by image (`harness-proof-<image>-<version>`), and a run reads its own image's. The machine's
  identity takes the kernel by its line (6.18), never its build tag: a cloud container's restart changes the tag and
  used to throw every kept pass away. Include desktop graphics bindings in identity: the same browser can stall
  with inherited WSL desktop context. Reject those WSL bindings before headless checks; unset them only in the
  validation child, never on the desktop. Old proofs without rendering context authorize no reuse.
- **P-7. One run per change.** The default branch's run checks a merged pull request's code once, on the pull request:
  when the new commit holds exactly that code (the same git tree) and its run passed, the default branch's run says so
  and stops in about a minute. Never push onto a pull request whose run is nearly done unless the push is needed now.
  A question that takes seconds (is this exact code already checked?) runs on its own small job and never waits in the
  queue behind the long runs.
- **P-8. Our own machines run the checks, the console keeps the log, and nothing runs on the production host.** The
  checks empty the `resetPaths` folders before every suite; on a production host those hold real data. The precheck
  refuses where a `refuseOnEnv` variable is set, and the console never runs a check.
- **P-9. Raise the gate's time limit before full runs reach it.** A run stopped at its limit loses the whole hour and
  proves nothing. When the slowest full run comes within 10 minutes of the limit, raise it (the owner's call) before
  the next push. Never split or skip a suite to fit. Every suite also runs under a wall limit of its own, a few times
  its usual time, so a hung suite fails with "timed out" and the run goes on to the next one.
- **P-10. A job that dies in 2 to 3 seconds with no runner and no steps is the CI host's billing, not code.** Don't
  push empty commits or close and reopen the pull request; ask the owner to check the billing page.
- **P-11. Find the failing suite from the run's annotations, and the cause before any rerun.** The workflow prints
  `::error::check:<suite> failed`. Don't rerun a red job to see if it passes. A rerun of a red gate is a whole run,
  never the cheap way past one unrelated red.
- **P-12. A labelled pull request gets a check-in of its own.** After the label, set a reminder for when the run should
  be done and read the run's state yourself; a "passed" notice can fail to arrive, and a green pull request can sit
  unmerged for hours, holding the line behind it. The CI host can also start no run at all for a push to a labelled
  pull request (a dropped event: not even a skipped run): a watch that finds a labelled head with no run ten minutes
  after its last change says so at once, to whoever keeps the line; taking the label off and putting it back starts it.
  A push's event can also come late, twenty minutes and more: with one run a head (P-24) the late run of the same
  commit waits and keeps every pass, so a label put back on never costs a run.
- **P-13. Before an urgent merge, look for a run holding the runner.** A single self-hosted runner takes one job at a
  time, so the default branch's run waits behind any pull request run already on it. Say so to whoever orders the
  merges; never cancel another thread's run to jump the queue.
- **P-14. An approved pull request whose driver leaves gets a new driver the same day, and what it fixes is checked
  live.** After a fix goes live, ask the live site once and say what it answered.
- **P-15. A new suite joins the gate in the pull request that adds it, never as a local-only check.** The default
  branch's run is the only check before a deploy. A sign-in, account, admin or money suite goes in `alwaysRun` and
  stays quick. Every place that counts the suites is updated in the same change. A guard that reads the code counts
  every honest way the code names a thing (a literal, an exported constant, an import) and runs in the gate, or it
  goes red unseen within days. A tool that reads rule or lesson ids reads every form an id is written in. An older
  check found outside the gate goes in once it is brought up to the code's current rule, with the files it reads
  added to the gate's checkout and the run proven on a copy made like the gate's (T-29).
- **P-16. Spend CI on relevant evidence.** Inspect changed files, shared dependencies and prior results before a
  dispatch, a retry or a push. Reuse a pass only with verified evidence (P-4). Unknown dependencies or incomplete
  evidence mean broader coverage, never less: the precheck runs any suite it has no read map for.
- **P-17. The CI checkout holds only what is listed.** When the workflow leaves folders out of its checkout (big art,
  media), a check must not need a file the checkout leaves out: test the file it needs, not its folder, and add its
  pattern in the same change. A CI-only red that repeats on the same line is usually the checkout: reproduce it in a
  sparse worktree built from the current patterns. A check that needs only a file's name reads the repository's index
  (`git ls-files`), never the disk, so the trimmed checkout still has it. Before a label, prove it in seconds: every
  file the checkout leaves out that a suite reads, where the file or the suite is one the change touched, is a fault
  with the pattern to add; a label on a quick precheck alone has no traced run to find it later.
- **P-18. A pull request open across the default branch's merges meets the branch's new rules for its own new
  things.** After each merge of the default branch, run the checks that read what the branch adds.
- **P-19. Shared newest-first logs merge by keeping both sides.** Release notes, next steps and handoff files take each
  release at the same top slot: keep both entries, newest on top. After every merge, list each file's headings and look
  for two in a row (a merge with no conflict can still split an entry from its heading).
- **P-20. A merge is committed only after a search finds no conflict marker in any file it touched.**
  `git diff --cached --name-only | xargs grep -ln '^<<<<<<< '` before `git commit` on a merge; stop on any hit.
- **P-21. When the pull request a branch is stacked on merges as a squash, take the base's last tip first.** Merge the
  base branch's last tip, check that the squash commit's tree is that tip's tree, then `git merge -s ours <squash>`, and
  merge the default branch as usual. `git diff origin/main HEAD` must then be the branch's own change and nothing else.
- **P-22. A check red on the clean default branch is fixed and joins the gate, or is deleted.** Run a red one on the
  default branch before blaming your change. A red check nobody fixes stops being run, so a false alarm in a guard
  costs the guard. When the default branch goes red, one owner and one lesson are named within the hour, and every
  open pull request is told at once to leave that red alone: the fix goes through the default branch, not through four
  pull requests at a time.
- **P-23. Keep the line moving, and measure its pace.** While one pull request's gate runs, the next gets ready: the
  default branch merged in, its local checks run, its label waiting for its turn. Stacked pull requests land as one, a
  green one merges at once, and each week counts the time from one merge to the next, the share of the week the runner
  sat idle, and the gate minutes that ended without a pass (R-14). Each turn lands the largest safe batch it can (the
  project sets the cap): ready pull requests that change nothing about how the gate runs, merge cleanly together and
  pass one full local run on the combined tree go through one gate run, with no check cut, and one that goes alone
  says why (the front tier, a gate-file clash, a code conflict, not ready, or the owner asked). Every pull request in the line has a tier: a break in the product, its
  money or its sign-in goes to the front, break fixes next, then everything else. The runner is never idle while a
  pull request is ready: at each free turn the highest placed ready one goes, and one not yet ready keeps its place. A
  list of what needs a person is worked out from the newest state, so an item clears itself once its cause is gone.
- **P-24. One run a head.** The CI host can deliver an event late, so a pull request's run is grouped by its head
  commit and never cancels a run of the same commit: a second one waits and keeps every pass. An older head's run asks
  for the pull request's head between suites (at most once a minute, with the read-only token, kept from the suites)
  and stops once it has moved, so the new head waits at most one suite and the finished suites keep their passes. With
  one group per branch, a push's event that came 23 minutes late cancelled the run its label had started, 15 minutes
  into the only runner. The default branch's run is never cancelled either: a newer push waits, and the host keeps only
  the newest waiting. With cancelling on, three merges about two hours apart each cancelled the last one's run while it
  waited behind a pull request's run on the one runner, and nothing deployed for nine hours.
- **P-25. Nothing that grows with every change is written by hand in a shared place.** A list or a count that each
  branch adds to (the gate's suites, how many there are) is worked out from its one source, so a second branch never
  meets the first on it: `"suites": "package.json"` takes every check script there, less `"offGate"` (name and why).
  When the host's merge button cannot merge two branches that both added a line at one spot, the one that lands second
  pays a merge of main and a rerun; a tally file did that to five pull requests in one day.
- **P-26. Every run says what it should cost before it starts, and says at once when it goes past.** Meter each
  suite's process tree while it runs (CPU seconds and threads busy, finished children included) and keep it with the
  pass. From three runs a suite has a budget, 1.5 times its usual CPU and never under 30 s; over it is a speed fault,
  fixed at once; above 4 threads on average is a note, since width mostly says how many threads were free. A run prints its estimate first and warns the moment it is a quarter
  past it, naming the suite running. A suite that usually keeps 2 threads busy takes one of the machine's shared heavy
  slots (one per 8 threads), and a browser check that draws 3D caps its page at 15 frames a second: the browser has no
  switch for it, and one page drawing in software at full rate kept 6.5 of 28 threads busy while a slow run went three
  hours with nobody looking. Use the cap only where a before and after shows less CPU and no longer run: on a check
  whose replays wait on frames it cost 2.5 times the CPU. On Windows one PowerShell reads the process table for the
  whole run (spawning one a sample would be a hog of its own); Windows keeps no finished child's time, so a cost there
  is a floor. `bin/suite-cost.mjs`, `bin/frame-cap.mjs`.
  CPU baselines use completed passing suites only, excluding stress runs and reused results. Keep failed and cancelled costs
  for diagnosis, but never compare a completed workload with their partial work. Require three complete measurements;
  preserve the budget multiplier and test that a genuinely slow completed run still fails. Held by the mixed-history selftest.
  Budget concurrent software-rendered browsers for their renderer, GPU and raster workers, not one browser per CPU.
  The VR selftest uses four available CPUs per browser and at most four browsers; every queued scenario, fault,
  assertion and timeout stays unchanged. Its lane-boundary and complete healthy/broken sample checks hold this.

- **P-27. The suites most likely to go red run first, and a red is said the moment it happens.** A loop that runs in
  a fixed order and fails only at its end made a suite that went red yesterday wait up to an hour to go red again, and
  nobody heard until the run was over. After the security suites (still first, every run), run the suites red in the
  last seven days, then those that read the most of what changed, then the rest; a writer still runs before its
  readers, and every suite still runs (the order is checked to be the same set, else the config's). Each record keeps
  the week's reds, so the next run reads one record. Print `::error::` per red at once, and send it wherever the owner
  reads. A pull request's run whose security suite fails, or whose suite fails again after failing on that pull
  request's last run, cannot go green: it stops after the early block (the security suites and the week's reds), so one
  run still names every likely red, and what passed keeps its record (one ran three hours after its answer was known).
  A run started by hand, a push and a refresh run everything. `bin/red-first.mjs`, `proven-suites.mjs order`,
  `proven-gate.mjs stopPlan`.

- **P-28. A second runner joins by the label the gate already asks for, with its own name and its own stamp.** One
  runner takes one job at a time, so the default branch's run waits behind a pull request's. Give the new machine the
  label the gate's `runs-on` already names, so the host hands each job to whichever runner is idle and the workflow is
  unchanged, plus a label and an `ImageOS` of its own, so its records of passes count only on itself and the log can
  tell the machines apart. A runner on a machine of its own keeps its clock synced; a runner inside a virtual machine
  takes the host's clock and runs no second syncer. `runner/linux-runner-setup.sh`, `runner/RUNNER.md`.
- **P-29. A change that loosens a gate is named before its label, and lands only with the owner's go-ahead and a
  second reviewer.** The one who wrote a change is the one who wants green, so a raised time limit or budget, a
  skipped or narrowed test, a step allowed to fail, an ignored failure, a new exemption, a removed test file or a suite
  taken out of the gate never rides in unseen. `bin/gate-loosen.mjs` reads the branch's diff in the gate's own files
  (workflows, the harness, its settings, tests, package.json, and the folders a project adds) and names each; the
  branch then carries one line, "Gate loosening OK: owner (who, when, where); reviewed by (who)", or drops it. The
  line is a tripwire, not a lock: never write it for an owner who has not said it, and the owner's label stays the
  control. Measured on 60 merges of a busy line: 3 named, all real. *From:* pstack's autopilot-full step 6 (MIT,
  Lauren Tan). *Holds it:* `gate-loosen.mjs` before the label.
- **P-30. A cost figure carries its spread, and a quiet suite is named long before its wall limit.** A number with no
  noise floor gets chased when it is noise and missed when it is not. Every over-budget fault prints the lowest and
  highest of the suite's last ten and says whether it sits inside them (check it is not noise first) or above all of
  them (it is real). A suite whose whole process tree uses no CPU for 300 s (`SUITE_STALL_SEC`) is named once as quiet,
  maybe stuck on a lock, a port or a prompt: judged by what it does, not by a status. Both only report; nothing is
  stopped and no check is cut. *From:* pstack's Explain the Number and its stuck-after probe (MIT, Lauren Tan).
  *Holds it:* `bin/suite-cost.mjs` and its selftest.
- **P-31. Bring the default branch in only when untested code would land, and hold at the third catch-up.** Before a
  merge, ask whether the default branch's new commits can change what this change does: a conflict, a file both
  changed, a change to which checks run, or a change to something this change calls. Only then merge it in and run
  again (a kept pass still covers every suite whose files did not change, P-4). If the default branch would force a
  third catch-up on the same pull request, stop and let the line's owner order the colliding work, so two pull
  requests never chase each other through repeated runs. *From:* pstack's autopilot-full step 5 (MIT, Lauren Tan).
  *Holds it:* the merge line's procedure.

- **P-32. The checkout list is not the whole workflow.** A sparse checkout's list sits inside the gate job, so counting
  the whole job as one input made one added art path throw out every kept pass (5 of 17 workflow changes in two weeks
  were only that, each a full run of about three hours). Leave the list out of the workflow's value and keep, with each
  record, the list it ran under. When the lists differ only by plain lines added or removed, rerun the suites whose
  reads touch such a path: the path, anything under it, a folder above it, or any git listing. Any other change to the
  list (a pattern, a negation, a new order), or a record with no list, keeps nothing. `proven-suites.mjs sparseFlips`
  and `choose`, `proven-gate.mjs` (each record's list from its own commit).
- **P-33. One runner, many lanes: run suites side by side, each in its own copy.** A gate that runs every suite one
  after another on a 28-thread runner leaves most of it idle while a pull request waits hours. With `HARNESS_LANES`
  above 1, that many suites run at once, each in its own git worktree of the same commit (the sparse list copied, made
  in the background), so no suite sees another's data folder or files; ports are asked of the system (port 0), never
  fixed. A needs-idle suite waits for every lane to drain and runs alone; a heavy one still takes a heavy slot. Every
  verdict comes back to the loop's own shell, so a red fails the job exactly as before. 1 is the default and the
  rollback. Raise it one step at a time against a side-by-side run. *Holds it:* `templates/harness.yml` and the
  selftest that runs its lane lines.
- **P-34. Test what will land: the test merge on the default branch's head.** A pull request's run checks out the
  host's test merge as it stood when the event fired. Labelled seconds after another merge, that test merge is still
  built on the default branch before it, so the run proves a tree that never lands and the default branch's own run
  then reruns every suite that reads both changes (measured: 124 suites, 105 minutes, with the next pull request held
  behind it). After the checkout, the gate compares the test merge's first parent with the branch's head; when they
  differ it waits up to 3 minutes for the rebuilt test merge and checks that one out, never a newer head of the pull
  request (P-24). One that no longer merges stops at once. Label only once the host has worked out whether the pull
  request merges. *Holds it:* `bin/fresh-merge.mjs` and its selftest.

  Before promotion, run `bin/checkout-order.mjs --base <base> --workflow <workflow>` to reject incidental reordering
  of retained entries. Adding assets must preserve existing order. This preflight never grants reuse: the normal
  gate still rejects changed patterns, execution identity or missing proof. Inspect the actual selection before
  allowing an unexpected full run to consume the line.
  Validate every newly added literal file against the final ordered checkout rules before promotion, even if the
  latest browser trace did not request it. `addedLiterals` supplies the inventory to the project's authoritative
  membership matcher. An inclusion before a later exclusion is not an included asset.
- **P-35. The rules with a right answer run as tables; people keep the rest (Reactive Harness Engineering).** A rule held
  only by a document is applied by an agent rereading the documents for every change, which misses rules and spends
  tokens. Write each mechanical rule as a row of a small decision table (`unique`, `first` or `collect`, one level of
  `case`, an `otherwise` on every table), naming the lesson it carries out, and let `bin/reactor.mjs next` say what
  applies to a change and why. Start from the seed (`reactor.mjs init`) and grow a row per lesson paid for. Rows only
  add requirements; an ASK is a person's decision; driving statements come only from people; learning proposes and a
  person approves. Advisory until a shadow period and the owner's go-ahead. Work joins a requirements channel
  (`CHANNELS.md`) before it builds. `REACTOR.md`, `bin/reactor.mjs`,
  `templates/reactor-seed.json`.
- **P-36. No label, and no push onto a labelled pull request, without a green receipt for that exact head.** A rule
  that says "prove it green here first" in words is followed by eye, and eyes read a red line as a pass, label while the
  pass still runs, wave a known environment red through, and fold more work in after the pass. `bin/green-receipt.mjs`
  answers only from the precheck log: the newest finished run on this exact tree, from a clean checkout, that ran every
  suite or the changed-files set against today's merge base, with nothing failed, skipped or stopped. An environment
  red counts only from a listed entry with the owner's go-ahead, proof that the gate passes it and an expiry; a suite
  flaky on the gate needs a pass under load on that tree; a load run that kept the suite (a pass under the same load,
  every file it read unchanged, as a plain pass is kept) counts, a kept row in a plain run does not. Its red line names the
  project's stress command for the flaky suites (`--stress-how`), the one that keeps: a run of named suites keeps
  nothing, so the line that said only "--stress" cost a carrier a 42 minute load run twice for three changed files. Any new commit, fold or merge changes the tree, so the
  receipt goes stale by itself. The verdict is one block that starts and ends with GREEN or RED. Call it from the step
  that applies the label and from the batch check. *Measures:* gate runs per merged pull request, and labels refused.
- **P-37. A feature's slow suites run only when the change touches what launches that feature.** Suites that test one
  feature through a heavy or fragile path (a headset in a browser, a device lab, a GPU) read a lot of shared code on
  the way, so a change anywhere in it picks them although the feature did not move. The owner may name such a
  feature's suites and what launches it in a scope: words of a path, exact files, and the code that starts it (a
  token found before or after the change). `bin/scope-skip.mjs` leaves those suites out of a changed-files precheck
  and a gate run when nothing in the scope changed. It never leaves out a suite outside the scope, never on an unknown
  change list, and on the gate never a suite whose newest record is not a pass (that pass is carried with its own
  time). A run started by hand, the idle refresh and a full or named precheck still run them, so they are still
  tested. It loosens what a run checks, so it needs the owner's written go-ahead (P-29's tripwire). *Measures:*
  gate minutes per run, and reds found later in a scoped suite (each one is a reason to widen the scope).

- **P-38. A note named for a feature is not the feature.** A handoff or a changes file named for a fix ("vr-fix.md")
  matches the scope's path words and runs the feature's slow suites for a note alone. A scope's `notes` list (folders
  ending in /, or files) names where notes, handoffs and lessons live: a file there never counts by a word of its name,
  though a listed launch file still does. *Holds it:* `bin/scope-skip.mjs` and its selftest.

- **P-39. The gate reads its earlier records in parallel.** Choosing which passes to keep reads, for each recent
  record, its run, the key files at its commit and the record: all independent reads. One after another they cost
  minutes before the first suite; `bin/proven-gate.mjs` reads each commit's key files at once and every candidate at
  once, with the same verdicts and the proofs in the same order. *Measures:* the select step's minutes.

- **P-40. Every run against its usual speed, every change double green, every red that got past us named.** A run
  that takes over `speed.allowancePercent` of what its suites usually take in that place (each suite's median of the
  last 30 days there, three timed runs at least) plus `speed.slackMinutes` shows under What needs you with the suites
  that were slower: its owner finds the root cause, as a flake is fixed. Double green is a pull request whose precheck
  was green and whose first gate run was green too (or, with no precheck, whose gate run on the project's own runner
  went green); a red on the default branch, a flake, an escape, a red precheck and a missing one count against it.
  Under `speed.doubleGreenPercent` for the week with a miss still open, each miss is reviewed and the checks get a
  fix. A suite that failed the gate after our precheck passed it, or never ran it, is listed as let through. Neither
  is ever met by cutting a check. *Holds it:* `console/speed.mjs` and its selftest.

- **P-41. The precheck runs suites side by side, as the gate does.** One suite at a time left most of a 28-thread
  machine idle for hours while the gate ran four lanes (P-33). Up to N suites now run at once, each lane in its own
  worktree of the same commit (lane 0 is the checkout), so no suite sees another's `resetPaths` or files; a heavy suite
  still takes a machine slot, a needs-idle suite (T-37) runs alone, and the rows come back in the picked order. N is
  `--lanes=N`, else `HARNESS_LANES`, else 4 on 16 threads or more and 1 below that or on Windows; a checkout with
  uncommitted work runs one lane, since a lane is a copy of the last commit. Lane worktrees sit beside the checkout,
  never inside it or in the temp folder, and go when the run ends. `HARNESS_LANES=1` is the rollback. *Holds it:*
  `bin/precheck.mjs` and its selftest. *Measures:* a full precheck's minutes.

- **P-42. The harness measures its own checks and corrects what it safely can, on a Flow log.** From the console's
  runs alone (`console/flow.mjs`), each fault in the flow becomes a record: a flaky suite (passed and failed on the same
  code with the same tools), an escape (the precheck was green on a commit and the gate failed a suite on it), a red
  default branch, a run that went quiet, a machine fault. Each record carries what the harness did, when and why, and
  the suite's failure share before and after, so it says whether the correction helped. The harness acts on its own
  only to make checks STRICTER or keep them as they are: an escaped suite runs in every precheck for 14 days
  (`force`, never kept from an older pass); a flaky suite keeps running and blocking and is cleared only after 10
  passes on 3 trees with no flip, reopened when it flips again; a red default branch holds deploys. It NEVER skips,
  switches off, quarantines or loosens a check (a longer timeout, a lower bar, a suite left out): that is the owner's
  call, asked with what it costs. Security suites are never touched. Flake is still not a root cause (T-3): a record
  open more than a day, or one that came back, is under What needs you. *Holds it:* `console/flow.mjs` and its
  selftest (every action it can take is listed and none loosens). *Measures:* open, fixed and came-back records.
- **P-43. Ready pull requests land together as a carrier, named in order, with their conflicts settled when it is
  made.** Pull requests that sit next to each other in the line land as one carrier (Carrier A, B ... Z, then AA, AB),
  up to `carrier.batchMax` (5), with one gate run and one deploy. A pull request goes alone only for a stated reason:
  it changes how the gate runs (the key files, P-4; package.json outside its scripts), it conflicts with the default
  branch, or the owner asked. Two may change the same file when their trial merge, one after another onto the default
  branch, is clean; the files settled once per carrier (`carrier.settledOnce`) are settled by hand. The carrier is made
  at once, its conflicts first: it merges the newest default branch and each carried head in order, fixes every
  conflict with no newer work lost on either side, then runs the full precheck on the combined head. Before its label
  it is TIGHT: the newest default branch and every carried pull request's current head are inside it, no conflict
  markers were added and no new file is added twice. A pull request that is not ready waits for the next carrier, and
  once a carrier is in its final pass nothing more is folded in. *Holds it:* `bin/carrier.mjs` (`plan`, `verify`,
  `name`) and its selftest. *Measures:* pull requests per gate run, carriers that went red and why.
- **P-44. Five measures are balanced, watched every week, and a slide is named before it becomes a miss.**
  Efficiency (kept passes), speed to release (runs inside the speed allowance, P-40), accuracy (pull requests with no
  flake and no escape), quality (the default branch's gate runs green) and security (security suites green) are
  counted from the console's runs alone (`console/value.mjs`), this week against last. Under its target a measure
  says act; at or over it but down 5 points or more, or within 3 of the target and falling, it says watch, so the AI
  and the owner act before it slips under. A gain bought with another measure is not a gain: a measure that rose while
  another fell is named. Targets are the project's own (`value.targets`); security and quality misses are red. It only
  measures and names: no check is loosened or skipped to lift a number (P-42). *Holds it:* `console/value.mjs` and its
  selftest. *Measures:* weeks with every measure ok.
- **P-45. The device review works from a fresh project on the first run, on the owner's machine and on the gate.**
  Dream Street, a new project set up by the kit, failed its first device review twice for reasons of the kit's own:
  the review's server turned the site root "/" into index.html/index.html (404 on every screen that starts at "/", the
  setup's own default), and the gate installed Playwright with `npm ci` but never its browser ("Executable doesn't
  exist"). A folder now serves its index.html once, and the gate installs Chromium with its system libraries whenever
  the project has `check:devices`. A part the setup turns on must pass on a project the setup just made, or the setup
  is not done. *Holds it:* the adaptive selftest (root and folder pages), the gate template's browser step.
- **P-46. A stopped run keeps every suite it finished, and stops at once.** A stop (a signal, a gate job, P-47) halts
  the suites running now: each ends as a stop from outside, neither a pass nor a fail (T-12), and every suite that
  finished keeps its row exactly as a finished run would, with the load it ran under beside it. The run writes its
  state after each suite ends (`partial-<ref>.json` in its log folder) and the next run logs a leftover once and sends
  it once, so a run killed hard before its end still keeps what it finished. Waiting for the running suite to end let
  a stop outlive its grace: one project's named stress run, stopped from outside, recorded no pass for the
  suites it had already finished. A suite waiting for idle cores stops waiting when the run
  stops. *Holds it:* `bin/precheck.mjs` (`haltSuites`, `partialOf`, `adoptPartials`), `waitIdle({ stopped })` and the
  selftest. Public rule: RHE P-19.
- **P-47. A local run on the gate's machine gives way to the gate and to heavy jobs.** A stress or precheck run that
  shares the gate's machine looks for a gate job (the runner's `Runner.Worker`) every 30 s for the whole run, never
  only at the scheduled times, because a scheduled job can start two hours late; when one starts the run stops itself
  (P-46). A stress run never starts beside a gate job, a heavy job (a 3D scene export, a model build, a rig run, named in the
  project's list) or with memory under a floor (4 GB by default): it says each reason and runs nothing. On a shared
  virtual machine another guest's processes are out of sight, so the memory floor is the guard that always holds: on a
  16 GB shared machine a stress run and a heavy 3D job each take what the other needs. A run, stress or plain, also
  waits while another top-level run is going on the machine (`otherRuns`), and never starts beside it: two full runs
  starve each other's pages and both go red. *Holds it:* `bin/suite-cost.mjs` (`watchGate`,
  `stressBlocked`, `gateJobs`, `heavyJobs`, `memAvailableMB`, `otherRuns`) and the selftest. Public rule: RHE P-19.
- **P-48. A carrier stacked on another merges its base each time the base's lessons change.** A carrier built on a
  carrier that has not landed yet takes the base's newest head whenever the base adds or renumbers a lesson or a rule,
  not only at the end: two carriers that each take the next free id give the same id to two lessons, and the clash
  shows only when the second lands, as a red lessons check and a rebuild. A pull request on a stacked carrier takes its
  ids from the base's newest head. *Holds it:* [doc]; the lessons check finds a clash. Public rule: RHE P-17.
- **P-49. A run says its own end where the owner sees it, never through the session watching it.** A finished run,
  green or red, sends its outcome from its own process (`bin/send-run.mjs`), so a watching session that restarts, or a
  machine's idle sweep that stops it, never hides the end: one run ended at night and sat unseen for four hours, one
  ended at 08:51 and was reported at 09:30 because its watcher went with the session. An agent's first step after a
  restart is to read every run it had started. A run killed before it could send leaves its partial log (P-46), sent
  by the next run. *Holds it:* `bin/send-run.mjs` from the precheck's end and start. Public rule: RHE P-14.
- **P-50. The kit's own parts load in any project, whatever its package.json says.** Dream Street's setup proof
  failed on its first run because the project's package.json says `"type": "module"` (as a fresh Vite or Node project
  does): Node then loaded the Avalon engine, a plain script, as a module with no exports, and the selftest threw before
  it checked anything. The engine is now run on its own when it comes back empty. A part the kit ships is tested in a
  project shaped like the ones people make, not only in the kit's home. *Holds it:* the ask selftest's
  `"type": "module"` project.
- **P-51. Every build is tested before production, and what the tests find is fixed or excepted in writing.** A
  release that went out with a red the owner never saw cannot be defended to a user or an auditor. Each build gets a
  validation report from what its checks already wrote: every test, what it tested, how it came out, its risk and
  what fixes it, with three scores (Security, Bugs and functionality, Section 508) and an overall score that is the
  lowest of them. Only a pass counts as passed; a skipped test or one from an older build does not. Any open
  Critical or High finding turns its area red, whatever the score. A finding stays open until a newer build passes
  it; the alternative is an exception with a risk, an owner and an end date, approved by the project's leads, never
  by its author or an AI, and never for a leaked key, a way round sign-in or a failed installer signature. *Holds it:*
  `validation/validate.mjs` and `validation/scoring.mjs` (the scores, the reds, the findings that cannot be excepted),
  proven by `validation/selftest/run.mjs`; approvals are held where exceptions are kept (DreamSuite's Validation
  center).

## T. Writing checks that hold

- **T-1. Never wait a fixed time.** Poll for the state, with a deadline sized for the slowest CI machine, and print
  where it stood when it gave up. A loop count is not a deadline. A wait for a number that counts up waits for the
  count to end, not for the number. A page's own arrival and the thing on it get a deadline each, and a miss says
  which one ran out. A check that watches a live page counts what it saw happen (frames drawn, moves made), never the
  seconds it waited, so a loaded machine makes it slower, not red. Every request a check sends has its own time
  limit too, and a missing answer is a failure that names the address: one route that never answers must not hold the
  whole run until the runner's wall. So does every call to a browser over its debugging pipe: a browser's own script
  timeout bounds the script's running time, not the wait for its promise, so a page promise that never settles held
  a suite for 45 minutes with no CPU (`vr/chrome.mjs` gives each call a deadline). When the code under test stops waiting by design (a cap on its own wait), the
  check asks it whether it did, never assumes the cap was not reached. After a resize or a navigation, wait for the very
  thing the check reads next (the layout as drawn, not a flag set before it is drawn), and check the wait's result: a
  wait that runs out and carries on reads the stale state and fails only under load (three checks of one project, one
  release, three fixes and four reruns in a night). `bin/fixed-wait-scan.mjs` names a sleep a branch adds within three
  lines after a resize or a navigation, and one added next to an animation. A check that waits for a live game waits
  in the game's own time: the game steps by the time between drawn frames, capped a step by its engine, so a loaded
  machine runs it slower than the wall. The budget is game time, the wall clock only caps it, and a game clock that
  stands still is a failure that says so (`bin/game-time-wait.mjs`). Public rule: RHE T-2.
- **T-2. Capture passing feedback when the action happens.** Read a toast or a flash right after the real press; poll
  the lasting state (balances, rows) separately. Never remove a state check to make a timing failure green.
- **T-3. "Flake" is not a root cause.** Compare with the default branch, rerun once at most; a second failure is real.
  Tests driven by the date or by chance get a fixed input; a test of "today's" item works for every item on the list;
  a test reads each client's own stream to its end before judging it. A check that orders two real times (a gap, a
  cooldown, "the newer one wins") hands the code a clock that never steps back: a runner's clock can step backwards by
  part of a second when its time is synced.
- **T-4. A check holds the rule, not the pixel or last month's wording.** Read several points, not one; read the
  thing's own clock or state, not the colours it draws.
- **T-5. A change to a page's words runs every check that reads the page, and before changing a line of code, search
  for checks that quote it.** `grep -l '<the file>'` across the checks.
- **T-6. A check that starts a server waits for it to exit before deleting the server's folder.**
- **T-7. Look up a new npm script's name in package.json before adding it.** JSON keeps the last of two equal keys, so
  a second `check:x` silently replaces the first.
- **T-8. A check that sets a page's state by hand sets every part it means,** before the page's own code starts (a
  seen-it flag set after boot races the page), and a fake that stands in for a service stands in for every boundary
  of it, its readiness included, never the real one behind it. A check that expects a refusal sends from an
  account that breaks only the rule it names: read the route's order of refusals and the run's earlier steps for that
  account first.
- **T-9. A suite reads a fixture, not a file every pull request edits,** or it runs on every change.
- **T-10. A feature that turns on by the date is checked on its days and off them.** The checks that draw its screens
  run once with the clock moved to its first day, and the checks that read a page it changes pin the day for their
  normal cases.
- **T-11. Browser checks find the browser with one shared helper,** never a list of places of their own, and a run
  names the browser it used.
- **T-12. A flaky count compares like with like, and a stop is not a fail.** A suite is flaky only when it failed and
  passed on the same code with the same tools; a red that says `[missing tool]` (a pinned program this machine lacks)
  is the machine's and is left out, though it still fails. A suite a stop cut short is logged as stopped, whoever sent the stop:
  the runner's own, or a polite signal from outside that reached the suite first (its shell says "Terminated"). A red
  keeps the lines that say what failed and how the suite ended, so the flaky list names its cause. *Held by:* the
  console's `stats()` and the precheck.
- **T-13. Wait for the state the next step needs, never a sign of an earlier page.** A reload that cuts a poll off is
  "not there yet", never a pass. A screen check measures once the screen has held still, and a piece that moves itself
  is measured after its own next look.
- **T-14. A check that compares stored files before and after lets every delayed write land first, both times.** A
  file the clock writes is left out by name, with why, and still scanned. A check that counts what a step pays counts
  from what was there just before the step, never from zero. A file that goes between the listing and the read (a
  temp file renamed) means the folder is listed again, never a red.
- **T-15. A check that says "this did not move" names what may move it, and lets that move.**
- **T-16. When a flow gains a step, count the writes a check makes per account against the server's rate limit.**
- **T-17. A check reads a big file whole, never through a comment stripper,** and a data file (JSON) by parsing it,
  never by matching its text; a text match stays only for "this word is nowhere in the file".
- **T-18. Every deploy asks for every page a user can open and every file those pages load.** A check that draws a
  screen without watching what each file answered passes on a 403. The live server can run its own smoke test after
  each start.
- **T-19. A backup counts only once a restore of it has opened,** checked file by file, and the drill says what it
  left out.
- **T-20. An uptime figure counts only what was measured.** An outage runs from the last moment alive; a day before
  measuring began shows as not counted, never as up.
- **T-21. The local precheck picks by what each suite read, like the gate.** File names matched to suite names miss
  suites and run others nothing touched. The local book keeps a pass for each tree it was made on, so a precheck of a
  trial merge never wipes the branch's own passes. *Held by:* `harness/bin/precheck.mjs`.
- **T-22. Keep a session's checks clean.** Never `pkill -f` a pattern in your own command line; don't edit files or
  stash while a check runs; delete old worktrees; behind a proxy, Node's fetch needs `NODE_USE_ENV_PROXY=1`; never nest
  a heredoc in one with the same end word; scan a file written with escapes before running it.
- **T-23. A check that answers a page's request changes its answer only after the page's own request is answered.** A
  page's service worker fetches past an answer given to the page alone: a check that fakes or blocks a request turns
  the worker off for the page (`Network.setBypassServiceWorker`), or tests the worker itself.
- **T-24. A pass that skipped a part is not a pass.** A suite that prints `skip  ` or `(skipped:` for a part it could
  not run is counted as not run in full, and the run fails. A run filtered to some screens or cases is partial however
  green it is, never a full pass and never kept. *Held by:* the precheck.
- **T-25. Wait for the browser's debugging port, not for its port file.**
- **T-26. In a headless browser, measure touch sizes before any screenshot.** A full-page or element screenshot can end
  a phone's touch emulation for the rest of the page.
- **T-27. A signed-in browser walk carries each visit's cookies to the next,** and a held request (a long poll) is
  left out of "the network is still".
- **T-28. A check's launcher and its tracer survive every platform, and the trace is never bypassed to get green.**
  NODE_OPTIONS eats a Windows path's backslashes and splits it at a space: give the preload forward slashes, in
  quotes, child environments included; keep npm as the process boundary so a nested run keeps its own trace file. A
  check run directly (as the hosted CI runs it) prepares what its launcher would have given it. A launcher's error is
  not the product's failure, and never a pass. Normalize line endings before a text fixture is compared, and compare
  copied binary files byte for byte. A child process that answers its parent through a pipe exits only once its answer
  is written out (a pipe takes 64 KB at a time). A check that serves a fake server from its own process starts its
  children without blocking, or the fake never answers. *Held by:* `harness/bin/trace-reads.cjs`, the precheck.
- **T-29. A machine or a copy made for a check run matches the gate's.** The whole source: every tracked file (those
  an ignore pattern also matches included), the git index with it, the history and sparse settings the comparison
  needs, and no stale file left from an older copy; assert the inventory before a long run. The same prerequisites:
  the browser build itself (a headless shell and full Chrome can report one version and behave differently), the
  fonts (a missing font moves every layout), the libraries. A copy that differs gives failures that are not the code's,
  and passes that are not proof. Never loosen a check (a permission, a picture, a timeout) to fit the copy.
- **T-30. Browser checks run unattended and hand back plain results.** A headless launcher with a throwaway profile,
  never a person's profile, keyring or passwords; an expression that changes the page ends with a small record (or
  `void 0`), never the engine's object graph, which the debugging protocol refuses to send. A check that presses Copy
  gives its browser the focus first, and checks what the page handed the clipboard: a headless browser's clipboard
  does not read back. A check that clears the cards a page raises at start (a level-up, then a gift) clears
  them until the page has been quiet for a while, never a fixed number of looks: one card can open only once another
  closes.
- **T-31. A setup block that must stop at a failed line is one `&&` chain, or a script of its own.** A shell ignores
  `set -e` inside anything whose failure is already handled (`( set -e; ... ) || echo`), so such a block runs on past
  a failed check; a separate shell process keeps its own `set -e`. A lookup whose failure has its own message ends in
  `|| true`, so the message is reached instead of a silent exit. A setup a person runs once says, before the step that
  ends it (a save that restarts the service and closes the shell), what to copy, and the part with no secret can be
  printed again by a read-only command; a refused paste says where the right value is.
- **T-32. A suite cleans up after itself, and the runner makes sure.** A suite removes every temp folder and browser
  profile it makes, after its browser has stopped writing. The runner gives each suite a temp folder of its own, and
  when the suite ends it names what was left there, reports it on the run's row and removes it; the run's own temp
  folder goes when the run ends, whatever happened. A suite that leaves anything fails, on the gate and locally;
  Chrome's own scratch at the top of the folder ((.)org.chromium.Chromium.*, or (.)com.google.Chrome.* from
  Google Chrome) is not counted, and goes with the folder.
  The usual leak is a suite that kills its browser and removes the profile at once: the kill only sends a signal,
  the browser writes for a moment more, and the removal fails quietly. So a suite waits for each process it started
  to be gone before it removes anything (`stopProcess`, `removeTree` and `tempFolder` in `bin/suite-env.mjs`), and
  the precheck fails a run while any tracked file starts Chrome and kills it bare (`chromeKillsWithoutStop`).
  Left alone, profiles of a few hundred megabytes a run fill a machine's disk in a day and the next run dies halfway.
  A suite that runs a program as another account checks, as that account, that it can pass through its temp folder,
  and uses the machine's own when it cannot, so an older runner's closed folder never turns it red.
  A launcher killed hard (a closed terminal, a SIGKILL) never reaches its own clean-up, and its browser goes on under
  init, drawing: one such browser held 11 of 28 threads for hours and starved every needs-idle suite. So on Linux the
  first import of `bin/browser-guard.mjs` (every file that starts a browser imports it, or `bin/suite-env.mjs`, which does) starts a small watchdog beside the launcher (never its child, outside its group):
  when the launcher is gone it stops what the launcher had started (the same pids, the same start times), and writes
  it to `harness-orphans.log` in the temp folder. `HARNESS_ORPHAN_GUARD=0` turns it off.
- **T-33. A check of sound that waits for a press starts its browser holding sound until a press.** A headless
  browser plays Web Audio with no press at all unless it is told otherwise (in Chrome,
  `--autoplay-policy=document-user-activation-required`; the older `user-gesture-required` still let it play), so a
  page whose sound would sit silent on a real device passes. Check that the sound plays after the real press, and that
  nothing was asked for before it.
- **T-34. A check that cannot fail proves nothing: prove each one on a sample broken on purpose.** Keep a small page
  that meets every rule, put in one fault for each check, and require each check to fail exactly when its own fault is
  in and pass when it is not, with no check the target of two faults in one run. A fault that slows the page runs
  apart from a check that counts things a second (a slowed page shows fewer flashes than it draws), and a check's
  limit is set so the good page clears it on the slowest machine that runs it. A check that cannot pass is as blind:
  code a check sends into a page inside a string loses a backslash for each string around it, so a pattern written
  there doubles them (`\\d`), or its test runs where it was written.
- **T-35. A check proved only on its own sample is not proved: play it on the real pages too, before anyone trusts
  it.** A sample is kind: one thing on screen at a time, a scene that holds still, sound that starts at once, a button
  nothing covers. Real pages are not, and there a check can cry wolf (a count that drifts as things come and go, sound
  that only plays on a catch) or miss what it is for (one input tried where the person uses two, a rule so loose that
  any change passes). Count twice and keep the two that agree, set each count against a baseline taken on both sides of
  it, try every input a person can use, and press only what a person could see and reach. Each miss a real page shows
  becomes a fault in the sample, and each false alarm a kept case where the sample can show one, so the selftest keeps
  them found.
  A transaction retry check proves the payment contract rather than inventing a request-count ceiling.
  Force real revision conflicts across retry batches, record every refusal and the success, require one
  idempotency key and exact balance/inventory changes. Preserve production deadlines and throttling;
  count actual conflicts because rate limiting may precede revision checks. Keep a replay of the failed case.
- **T-36. A check pays only for the frames it reads, and a page drawing what nobody sees is a fault.** On a
  software GPU each read-back of a frame stalls the page for that whole frame, and a stand-in device whose frames are
  never shown must still wait for each frame to be drawn before starting the next, as the real device does, or the
  page queues frames faster than they are drawn and the next read-back waits for the whole queue; and a page that
  keeps drawing its flat screen behind a headset doubles every frame's cost. Read a picture back only inside the window that measures and
  for each picture a check keeps; time a slow suite call by call before raising its limit, and fix the page that does
  work nobody sees instead. A loaded document does not prove it painted: when a visible-state failure shows a stalled
  timeline, capture a real frame before input and during the bounded readiness wait. Never finish animations or
  loosen hit tests. Match the navigation's committed loader across redirects before capturing; cover the real game
  route as well as its redirecting entry. Do not encode pictures between samples of a fleeting simulation state;
  observe the transition and stop its test driver atomically, preserving the deadline.
  Check inherited display settings before changing a page: a stale desktop display can stall native context startup
  in a headless process. Compare identical source with and without those settings, preserving rendered coverage and
  CPU budgets. Scope a repair to the isolated browser launcher, hash its configuration in reuse identity, and rehearse
  restoring the previous launcher. Never change the user's desktop settings or reuse proof from another environment.
  Every browser probe must launch the configured executable that its evidence fingerprints; an invalid explicit
  path fails rather than silently selecting a system browser. A watchdog exit is not completed observation.
  Require every named measurement window and its minimum duration before accepting timing or combat evidence.
  A game-driving fixture uses legal affordable actions with useful reach; replay its failed seed and an ordinary
  run after repair, without granting currency, health or troops or making the ordinary seed an easy fixed case.
- **T-37. A suite that times its own work starts only once the machine has cores to spare.** Under load a VR suite's
  frame time measured the cores other suites held, not the page. A suite named as timing its own work takes a heavy
  slot and then waits until half the machine's cores sit idle (at least two), at most 15 minutes, before it runs;
  past that it runs anyway and says so. A fixed count is not enough: two idle cores is always true on a big machine. Nothing is skipped or cut, and a pass means what it did: the suite only starts later. A stress run gives such a suite
  only the load the gate lets beside it (`stressFor` in `bin/suite-cost.mjs`: the cores less those it waits to find
  idle), never every core but one, and says what it gave. In a precheck such a suite never runs on a busy machine
  (`waitIdle(..., { strict: true, need: strictNeed(load) })`: past the wait it is not run), and `watchIdle` beside it
  turns a fail while other work arrived mid-run into one more run on an idle machine. Other work is what is busy
  outside the run's own process tree (`ownMeter`): the suite and its stress are never other work, so a fail under its
  own load stays a fail; a process once in the tree stays the run's own while it lives (a browser's GPU process left
  to init as the browser closes), so a closing page never reads as other work. Under a stress run's load a VR frame time over budget is measured, not judged (`vr/run.mjs`
  status `load`, from `HARNESS_STRESS_LOAD`, never in a CI job): beside busy processes it reads the machine, not the
  page, and the quiet run of the same commit is where it must pass. Draw calls and triangles are judged as always.
- **T-38. A test that presses something names what the press landed on, and one miss fails only its own case.** A
  browser test that presses reads `document.elementFromPoint` at the press spot just before pressing, and a miss says
  that element and where the target is now. A test that keeps a running count across cases counts what the page
  kept, never what it sent, so one missed press fails one case and not every case after it.

- **T-39. With lanes, the needs-idle suites run back to back.** A suite that needs an idle machine drains every lane
  first, waiting for the slowest suite then running, so needs-idle suites spread through the order cost one drain each.
  The gate gathers them where the first one was (after the security block when there is one) with `suite-cost.mjs
  together`; each still runs alone and every suite still runs. *Holds it:* `bin/suite-cost.mjs` `idleTogether` and its
  selftest.

- **T-40. A check that needs a page's frames to move on is a needs-idle suite too.** A check that drives a 3D or
  animated page (a model viewer, a battle scene) waits for drawn frames, so under load it starves as a timing check
  does even though it times nothing, and goes red only beside other work. Such a suite is on the needs-idle list (T-37),
  waits for idle cores and gets only the load the gate lets beside it; the list says why each is on it. *Holds it:*
  the needs-idle list, `stressFor` and `waitIdle` in `bin/suite-cost.mjs`. Public rule: RHE P-13.

- **T-41. A game's rules replay from a seed and a tape, and a change meant to keep play keeps its fingerprint.** Rules
  that read the wall clock or an unseeded random play another game each run: a bug seen once cannot be seen again and a
  refactor meant to change nothing cannot be proven to. A game's rules live in a module with no page, clock or random of
  its own; every player move goes on a tape with its step, and a page error report carries the seed and the tape, so
  the rules alone replay it and say where they broke or that the drawing did. A game still welded to its engine gets a
  fingerprint first: the page runs with a seeded random and a clock that moves only by the check's fixed step (Date.now
  and performance.now included: an engine may time tweens by either), and a digest of the state that decides the game,
  each second of play. Each seed runs twice to the same digest, which must be the saved one; a new golden is saved only
  for a change meant to change play, with its reason. *Holds it:* `bin/sim-fingerprint.mjs` and its selftest.
  Public rule: RHE T-8.

## S. Security

- **S-1. The server decides; the page only draws.** A gate names a capability, never a role; privilege is described
  to the browser, never delegated to it; a privilege write with an unknown value is refused, never normalised.
- **S-2. Admin needs two-factor, and risky admin writes need a fresh code.** A sign-in is complete only after its
  second factor: no session is issued, and none replaced or revoked, before it. *Held by:* the console (sign-in,
  runner keys).
- **S-3. Secrets stay out of the code, the chat, the logs and the wrong host.** A key lives in the CI's secrets or the
  host's environment, never in a tracked file, never pasted in a chat. A test that needs a key's shape builds it at run
  time. A key is shown once and kept as a hash. Revocation denies access immediately. Show active keys separately
  from revoked records; expire revoked records after the stated retention period without erasing historical runs
  or reactivating credentials. Test the expiry boundary, restart and active-key preservation.
- **S-4. Never post outward from a test.** No real post, payment or message, and no test against a live network; a
  test's outside lookup goes to a stand-in on the same machine.
- **S-5. Pin outside code; no CDN.** One copy of each third-party library, served from your own origin, pinned by
  version and hash; a new version changes the pins together. A second outside script needs the owner's yes. A program
  a build fetches (an encoder, a font) is pinned the same way, by an immutable file and its hash, and kept outside the
  repository; one byte different and it is refused.
- **S-6. A comment that tells the next engineer not to look gets checked.** That is how a small bug gets a long life.
- **S-7. A keeping time you promise has no exception in the code,** and the check reads the number from the code.
- **S-8. A report anyone may send is bounded every way and keeps nothing about who.** Size, rate, count, the pages and
  files it may name; masks for anything like an address or a token.
- **S-9. Every markup write is fixed text, escaped, or on a short list pinned to its exact value.** Write values with
  `textContent`.
- **S-10. Every address a stranger can reach is rate limited, or listed with its reason.**
- **S-11. The security probe reads its own server's log for every secret it made.**
- **S-12. The workflows stay locked.** Every action pinned to a full commit, a read-only token, no
  `pull_request_target` or `workflow_run`, and the ready label on every job a pull request starts.
- **S-13. A book that several doors write changes one change at a time,** and a failed write undoes only that change.
  A key checked before the body was read is looked up again when the body is in.
  A write that changes one field of a record merges it into the record, never writes the record whole.
- **S-14. A book a key writes from outside has limits that refuse, never trim,** and a "no details" rule lists every
  field it covers.
- **S-15. A request meets its gate before its body is read for meaning.** Unknown actions from a stranger count
  against the sign-in throttle like any other try.
- **S-16. Every record that names people can forget them.** It keeps each as an id, a removal test uses real ids, and
  anything new kept about people goes on the privacy page in the same change.
- **S-17. A test that a privilege is refused reads what the system said, then the privilege itself.** Some refusals
  arrive as a warning and success (a database's `GRANT` from a role that owns nothing), so the test also reads the
  grants back afterwards and fails on any it did not plan.
- **S-18. A test database runs its setup with the production owner's rights, never a superuser's.** A hosted database
  gives its owner fewer rights than a local superuser has, so a setup that passes as a superuser can fail on the first
  real run. The test copy makes an owner with the same rights as production and runs every migration as it.
- **S-19. A third-party client is tested with its connection cut mid-transaction before it is trusted.** A client that
  passes every normal call can still crash the whole process when the network drops at the wrong moment. The test cuts
  the connection in the middle of a transaction and proves that call fails, the process lives and the next call works;
  a fix to the vendored code is the smallest one, written down and pinned by its hash. A new store is tested the same
  way at its edges before it replaces an old one: every key the old store can hold (empty, very long, a NUL, broken
  Unicode) comes back exactly, and a partial document is refused rather than read as rows removed.
- **S-20. A backup that leaves the host is sealed to a key the host cannot open, and a restore never writes over live
  data.** The host seals each copy to a public key whose private half only the owner holds, so a stolen copy or a
  stolen download key opens nothing; the download key is stored only as its hash and can be revoked; copies keep the
  retention the privacy page promises. A restore runs only with the service held (no store open), authenticates the
  whole copy before it sends anything, moves the old data aside instead of deleting it, and puts a database back only
  into an empty one, then proves the rows open with the service's own key. A copy kept for years is sealed with a
  post-quantum hybrid (X25519 and ML-KEM-768, FIPS 203, both feeding the key), since a copy taken today can be
  attacked by tomorrow's computers; older copies still open with their older key.
- **S-21. Pass records and releases are signed with a post-quantum hybrid, and a receipt counts only signed passes.**
  An unsigned runs.jsonl line or release can be written by anyone who can write the file. The runner signs each run
  record with Ed25519 and ML-DSA-65 (FIPS 204) together (`bin/hybrid-sig.mjs`; `setup-runner` makes the key in the
  runner account's home and lists it in one step), and a signature counts only when both verify. Once a project lists
  its runner's public key in its trusted keys file, the green receipt leaves out any run that is unsigned, edited or
  signed by another key, and says so; a release manifest is signed and checked the same way (`sign-manifest`,
  `verify-manifest`). The envelope is shared with other tools that sign this way: empty ML-DSA context, the purpose
  inside the signed bytes. Keys and passwords that are only random bytes, hashes or HMACs stay as they are: known
  quantum attacks weaken them only a little. Nothing here is called "quantum-proof".

## D. Docs, handoff and words

- **D-1. Every release updates all its documentation:** release notes, next steps, the handoff, the architecture map
  and the area's own docs, in the same change.
- **D-2. When a figure changes, change every copy** (docs, partner pages, shared documents). A new page in a set
  joins every check that lists the set, and a printed copy kept beside its source (a PDF of a page) records its
  source's hash, so a check fails the day either moves without the other.
- **D-3. Write known limits down where the work is,** labelled as choices, and open items in the next-steps list.
- **D-4. Each major step gets a checkpoint, and it rides the next code push.** Update the handoff file, the docs, what
  was validated and what remains; commit it on the working branch; never a push of its own. Record a person's device
  check apart from the automated checks.
- **D-5. Steps for the owner's own hands say where each line goes,** and take only values from someone else's page,
  never their commands. Each command block names its window; the trouble table carries each error seen.
- **D-6. House style: never an em dash or an en dash** in any file. Use a hyphen, a comma, a colon or two sentences.
  (A house rule: keep it or drop it, but hold it with a check if you keep it.)
- **D-7. Label everything honestly:** built, switched off, drafted, proposed; standards are "followed", never
  "certified". An overclaim costs trust. A measurement keeps its date and what it measured: an old timing is never
  relabelled as a measurement of a bigger gate.
- **D-8. A release users will notice carries one plain line for them** in its release notes: no file or test names,
  no security detail. Never rename a shipped heading.
- **D-9. A number never reads as nothing when there is something.** A size under 1 MB shows in KB; a share that rounds
  to 0% says "under 1%".
- **D-10. A log tag names the part that wrote it, never a fault word.** A healthy line must not read as an alarm.
- **D-11. A promise to a visitor holds on the path that visitor is on.** A way-in line names everything a door needs.
- **D-12. The lessons file is kept short, current and checked, by a check.** A lesson is at most 1,600 characters
  (its history goes to a linked file) and ends with *Held by:*; a check or file it names must exist; a number is used
  once; a session reads a generated one-line-a-lesson index first. A lesson no check holds has a due date, and a
  weekly cleanup (a repeating scheduled task, never a reminder that reschedules itself) re-checks the ones due.
  Lessons from before the check wait on a backlog that only shrinks. *Held by:* `bin/lessons-check.mjs`.
- **D-13. Code explains itself to the next reader, and a check holds it.** Every source file opens with what it is
  for, a `Flow:` line and a `Works with:` line; every function and named constant has a comment of five words or more;
  no person's name, date of an ask or other history in code (history lives in the lessons, the docs and the pull
  requests); no file over 1,500 lines and no comment line over 120 characters. An old repository starts from a
  baseline of the faults it has, per file, that only shrinks. *Held by:* `bin/clean-code.mjs` (settings in the
  repository's `code-standard.json`).


## R. Where work runs, and what each place costs

Five places can do the work: machines you own (workstations and a self-hosted runner), the always-on host that serves
your users, the hosted CI, the AI, and people. Each rule names the number that shows whether it is followed; the
console's "Where the work ran" meter counts the machine minutes, and the weekly measure (`HARNESS.md`, section 3, step
7) adds the rest.

- **R-1. Own machines first.** Anything that runs code, tests, builds, git work or heavy compute runs on a machine you
  own: a workstation or a self-hosted runner. When agents work from rented cloud sessions, "local" means the owner's
  machine, not the session: a precheck runs there, and in the cloud session only when the owner's machine is
  overloaded or cannot be reached, with that reason written into the run's record (the precheck refuses a cloud run
  without one). *Measures:* check minutes on your machines against hosted ones, the hosted cost avoided at the hosted
  rate, and cloud prechecks with their reasons.
- **R-2. The always-on host keeps only what must stay awake:** records, the board, timers, small endpoints. It never
  runs checks or code under test, and never holds a write key to the code host when a machine you own can hold it.
  *Measures:* the host's monthly bill, its traffic and memory headroom; zero checks run there, held by a refusal in
  code (`refuseOnEnv`, P-8).
- **R-3. No new paid service until the current one is measured full.** Add to the service you already pay for.
  *Measures:* the number of services and the monthly bill.
- **R-4. Rules before models.** A job with a right answer is done by a written rule: exact, free and auditable.
  *Measures:* the share of routine steps done by rules.
- **R-5. A small model only where rules fall short, and only as advice.** Its output is a note, never an action.
  *Measures:* model spend, and how often its note was right.
- **R-6. The large AI model last, for judgement:** fixes, design, conflicts, and checking the automation. Match the
  effort and the number of helpers to the task (W-7). *Measures:* AI sessions per unit of work (per merge, say), and
  the share of cases that truly needed it.
- **R-7. People decide what changes the goal or cannot be undone,** asked once with a recommended answer, in one place
  the owner looks, where a question left waiting past a set time is flagged. *Measures:*
  questions asked, and the time to an answer.
- **R-8. Re-check at the source before acting,** and name the exact version acted on (a commit, a run, a file's
  blob). *Measures:* actions refused at the last check.
- **R-9. Watch before acting.** A new automated action runs watch-only until it agrees with what people and the AI
  did, with zero unsafe decisions, over a set count. *Measures:* the agreement rate and unsafe decisions.
- **R-10. One switch back to manual** for every automated action. *Measures:* switch-offs, and the time to recover.
- **R-11. Keys live on the least exposed machine,** and code under test never runs as the user that holds them
  (S-3). A suite gets a named list of the machine's variables, never the machine's whole environment minus a few:
  names compare without case, a name that says it holds a secret never passes, and a new key is left out until
  someone names it. *Measures:* keys by place; the separation held by a check that runs a real suite with dummy keys.
- **R-12. Bounded learning.** The system tunes numbers inside written limits; rule changes go through review like
  code. *Measures:* each tuned number with its old and new value; rules added from repeated cases.
- **R-13. A saving that causes a bug is a fail.** Stop that action, and write a "what not to do" rule and a lesson
  with the fix (W-12, W-13). *Measures:* fails, target zero.
  For game models, follow `char-rig/GAME-MODEL-ACCEPTANCE.md`: small characters stay small
  on the board, faces retain their identity, and resource savings come first from
  hidden or low-salience regions. Preserve original masters and validate game-specific
  PC/mobile variants, equipped budgets, motion and populated-device performance.
  Projection recipes snapshot geometry before bulk attribute writes, as described
  in `char-rig/README.md`, without weakening visual acceptance.

- **R-14. Measure the split every week:** cost and time by place (your machines, the always-on host, the hosted CI,
  the AI, people). *Measures:* the console's "Where the work ran" meter for the machine minutes and the hosted cost,
  and the weekly measure for the host's bill, the AI's spend and people's time.
- **R-15. A major harness change carries its way back.** Before changing what runs, what earns a pass, how a suite
  stops, what it can touch, its keys, reporting or the runner, record the known-good revision and its evidence, keep
  each risky change its own revertible unit, and rehearse the reverse on a throwaway checkout before promotion. On a
  regression, revert only the offending unit on a fresh branch from the default branch; never reset a shared branch or
  edit proof to make a check green. *Measures:* changes with a recorded way back, and the time to recover.
- **R-16. Every machine that runs checks cleans up on its own, and alarms before a disk fills.** Suites clean what
  they make (T-3), but a runner machine still fills: temp folders a killed run left, caches, crash dumps, old checkouts
  of finished batches, logs, and a virtual disk that never gives back what it freed. A full disk stops every run at
  once. So cleaning is a job, not a chore: after every run and on a schedule, `bin/housekeep.mjs` sweeps what is
  plainly temporary and older than its age, never a protected path (backups, another agent's checkout) and never a
  folder a run still holds; logs keep the owner's number of days; a virtual disk is compacted while its runner is
  idle once its file is much bigger than what it holds. Each drive has a free-space floor: below it the console shows
  a red alarm and no new run starts. Anything old that is not plainly temporary is listed with its size for the
  owner, never deleted by a guess. Where the checks run in a guest of a virtual machine, the host is part of the
  machine: several guests of one VM share its memory, and the VM shares the host's commit limit, so a job in any guest
  can take every guest down at once. A run reads the host before it starts (`commitVerdict`: at or over the ceiling of
  the commit limit it refuses, naming the biggest committers; `hostFloors`: the host drives that hold the guests'
  disk files, seen from inside), work that is not a check runs under a memory cap (`bin/mem-cap.mjs`), the drives
  that hold a guest disk or its swap each have a floor (`guestDiskDrives`, `uncoveredDrives`), and a compaction
  that stops the guest waits while any run, not only a gate job, is going. A refusal at the start is not enough: the
  host's watcher also acts while jobs run, in steps, each written down (`bin/mem-act.mjs`): at the alert line it drops
  the guests' clean page cache, at the pause line it pauses the lowest-priority job that registered itself
  (`mem-cap --pause-ok`), at the stop line it ends one (a stress run last, gracefully), and under the resume line a
  paused job goes on; a run starts no new suite at or over the pause line. Only a registered job is ever touched,
  never a gate job and never a program the owner runs on the host. Leftover helper processes are watched like
  space: every call with a time limit goes through `bin/bounded-run.mjs`, which on a Windows timeout ends the child's
  whole tree (its console host included, found by parent id and start time), and the host's watcher counts console
  hosts with no parent older than a few minutes (`orphanConsoles`): over its threshold it writes the count down,
  alarms once and ends them, unless its switch is off. *Measures:* space freed a week, the lowest free space seen,
  runs refused for space or host memory, guests lost mid-run, and orphaned console hosts found.

---

## Before you call it done

1. It does what was asked, and nothing that was not (W-3).
2. Anything visible was looked at on a desktop and a phone, and screenshots went to the owner (W-6).
3. `npm run harness:check` passed on this head, nothing waits on a fixed sleep, and nothing skipped a part (T-1,
   T-24), and `node harness/bin/green-receipt.mjs` says GREEN for this exact head (P-36). The pull request gets the
   `ready-for-ci` label only then, once (P-5).
4. A new suite is in `harness.config.json` in this change, and a security suite is in `alwaysRun` (P-15).
5. Nothing weakens a check, a limit or a lock, no secret is in a tracked file, and every new door a stranger can reach
   is rate limited (S-3, S-10, W-13).
6. Every log or file it keeps names its keeping time (W-14).
7. Every doc is current, and a release users notice has its plain line (D-1, D-8).
8. Every fail met on the way and every fix made is written down in this pull request, and what you saw that would make
   the line more reliable, faster, safer or cheaper is either done (small and in the ask) or in the next-steps list
   (W-12, W-13).
9. After it deploys, the console shows all four lights green for the change (P-1).
10. Anything it did not write that went into the build (a service, a package, a font, art) had its license told to
    the user in plain words with links to the provider's terms and pricing pages, the user chose, and the credit is
    recorded; the project's license file, NOTICE and credits match what the build keeps, confirmed by the user (W-22).

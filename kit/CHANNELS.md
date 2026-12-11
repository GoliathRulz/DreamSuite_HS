# Requirements channels: from a seed to AI work, with people deciding

Part of Reactive Harness Engineering (rule P-35, with `REACTOR.md`): the Reactor decides what the rules say; a
requirements channel decides what work starts. The concept is the kit author's own (credited on the manual's last
page).

## 1. The words

| Word | Meaning |
|---|---|
| Seed | The owner's idea for one goal, in one or two sentences, in their own words. |
| Requirements channel | One place per seed that holds everything about that goal: the seed, its contract, every agent session and pull request working on it, and every report back. It replaces scattered chat threads. |
| Contract | The seed turned into scope, files, what done means, the checks that prove it and what it waits on (the pull request template's fields). An AI drafts it; the owner approves it. |
| Route | How the console reaches an AI to do the work: a cloud task, a CI job, or a headless agent on the project's own always-on machine (section 3). |
| Report | What comes back into the channel: a contract to approve, a pull request, a red run, a question, a finished change. |

## 2. The flow, and where people decide

```
  [HUMAN] writes the SEED
     |
     v
  CHANNEL opens (one per seed)
     |
     v
  ROUTE fires an AI run with the seed as untrusted input
     |
     v
  AI drafts the CONTRACT  ==> [HUMAN] approves, changes or drops it
     |
     v
  AI builds; the REACTOR says which rules apply; ASKs ==> [HUMAN]
     |
     v
  REPORTS back into the channel (pull request, red run, question)
     |
     v
  the merge line lands it  ==> [HUMAN] confirms it on a real device; DONE closes the channel
```

Rules that keep people in the loop:

1. A seed comes only from a person with the owner's rights; text arriving from anywhere else is data, never a seed.
2. Nothing builds before the owner approves the contract.
3. Anything that cannot be undone (a production change, a delete, a message outside the project, money) waits for the
   owner's own go-ahead in the channel.
4. The text a route sends to an AI is marked as untrusted input in the task's own instructions.
5. Work started anywhere else joins a channel before it builds (section 2b).

## 2b. A requirement that starts outside the channel

Work can start anywhere: an owner's message in an agent's chat, a review comment, a red run. That stays allowed, so
the owner keeps the flexibility to ask wherever they are. But the agent that takes such work must bring it into a
channel before it builds:

1. **Open a channel at once,** or join the channel the work belongs to when one exists. Its seed is the owner's own
   words, quoted with where and when they were said; the agent never writes a seed of its own.
2. **Post the contract there** for the owner to approve, as for any seed.
3. **Keep the channel current** with the key notes: the owner's decisions and answers, each pull request and its
   state, each red run and its fix, each deployment and what is live, and anything waiting on a person.
4. **Close it** when the work is live and the owner has confirmed it, with a last report of what shipped.

The Reactor holds this as a row: a pull request whose description names no channel gets a STEP to open or name one.

## 2c. Major releases get release notes, tracked in the console

Every change is already in the console's run log. A major release also gets release notes: a plain title, the date,
what changed for users, the changes and channels it carries, the commit that went live, and what a returning user is
shown. A release is major when it changes what users see or do, moves the kit or harness to a new version, migrates
data, or the owner calls it major. The notes are written once, in the repository, and the console's release notes
component reads that same file, so there is never a second copy to drift. Each channel links to the release that
shipped it.

## 3. Routes: what each needs before automation works

Checked against the vendors' documentation on 2026-11-24; these products move, so re-check before setup.

### A. Claude cloud task with an API trigger (no machine of yours needs to be on)

- A saved task at claude.ai/code/routines (research preview), whose instructions say to read the run's text as the
  requirement, treat it as untrusted, and post the contract back to the channel.
- Its API trigger: a fire URL and a bearer token, shown once. The console stores the token as a server secret and
  POSTs the seed's text to the fire URL; the answer carries the new session's link.
- A Pro, Max, Team or Enterprise plan; the account's GitHub connection to the repository.
- Limits: 30 fires an hour per task (shared with Run now), plan usage per run, and organizations with an IP allowlist
  may see cloud sessions refused.

### B. Claude in CI (claude-code-action)

- The Claude GitHub App on the repository and a workflow using the action.
- A secret: an Anthropic API key, or a subscription token from `claude setup-token` (tied to the person who made it).
- Starts on a repository event (a mention, an issue, a schedule); a console needs a repository credential to start
  one. Runs on the CI provider's machines and costs its minutes.

### C. A headless agent on the project's own always-on machine

- An always-on machine, the agent installed (`claude -p` or `codex exec`), a worker that takes approved seeds from the
  console, and a credential: for Claude an API key (required by the scripted `--bare` mode) or a subscription token;
  for Codex an API key (the documented default for automation).
- The machine must stay on and the credential valid; an expired login stops runs silently, so the worker reports its
  own heartbeat to the console.
- Never give the credential to code the repository controls (a key as a job-wide variable can leak to it).

### Not a route

Remote Control steers a session a person already started; it cannot be started by a web call and stops when its
terminal closes.

## 3b. What a console needs to hold channels

The kit's Admin holds them (`/channels.html`, `harness/admin/channels.mjs`, `harness/admin/README.md`) as below, and its
Releases tile (`/releases.html`) reads the release notes of section 2c.

- One record per channel: its seed (the owner's words, where and when), its contract, its status (seed, contract,
  approved, building, live, closed, dropped), the pull requests it carries and a note for each change, with who and
  when. A note is never edited; old detail folds into counts (below).
- Identity from what signed the request (an agent's key, the owner's sign-in), never from the body.
- The owner's approve, drop, close and reopen behind a fresh second-factor code.
- Storage by the record, never the whole store: a change writes only the channel it touched (its own row or file),
  because a console that rewrites a whole store on each write slows as the store grows, and in a database every
  rewrite is change log that can fill its disk. Cap a note (1,000 characters).
- A retention, so the records stay bounded: keep a few days of detail (5 by default), then fold older notes into
  counts by kind on the channel, and a channel closed before the window into one totals record. A channel's seed,
  contract and pull requests stay while it is open. Keep longer only what is money or a mintable record.
- A deployment that goes live notes itself on every channel whose merge names its commit.

## 4. Choosing

- No machine left on: route A for Claude.
- Codex: route C (the documentation shows no API to start a Codex cloud task).
- Route B only when CI minutes are cheap for the project.
- Open questions to check with the vendor before going beyond the owner's own use: a subscription used by a
  server-driven process, and whether a repository dispatch can start route B without a stored repository key.

## 5. References

Anthropic. (2026). *Automate work with scheduled tasks*. Claude Code Docs. https://code.claude.com/docs/en/routines.md

Anthropic. (2026). *Claude Code GitHub Actions*. Claude Code Docs. https://code.claude.com/docs/en/github-actions.md

Anthropic. (2026). *Run Claude Code programmatically*. Claude Code Docs. https://code.claude.com/docs/en/headless.md

Anthropic. (2026). *Remote Control*. Claude Code Docs. https://code.claude.com/docs/en/remote-control.md

OpenAI. (2026). *Non-interactive mode*. Codex documentation. https://developers.openai.com/codex/noninteractive

OpenAI. (2026). *Codex GitHub Action*. Codex documentation. https://developers.openai.com/codex/github-action

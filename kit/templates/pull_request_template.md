## The ask

<!-- In the requester's words: what was asked, by whom, when. Link the issue or message. -->

## What changed

<!-- What the change does, in plain words. What it does not do that someone might expect. -->

## Impact map

<!-- Every part this change can reach: files, routes, screens, data, other teams' areas. Name the owner of any area that
is not yours (LESSONS.md W-11). -->

| Part | How it is reached | Checked by |
|---|---|---|
|  |  |  |

## Evidence

<!-- What was run, where, and what it answered. Give each fact the change's safety rests on its rung (W-18):
1 said so (worth nothing alone), 2 pointed at the line, 3 showed the bad case cannot happen, 4 ran it (a script or
test that fails loud if wrong), 5 reproduced it in the running product. A person's check on a real device is its own
line. A claim with no run behind it is marked inferred (W-1, W-2). -->

| Claim | Rung (1 to 5) | Evidence (run, commit, file:line) |
|---|---|---|
|  |  |  |

- [ ] `npm run harness:check` passed on this head (paste its last line)
- [ ] Screens looked at, where anything visible changed (W-6)
- [ ] Security: nothing here weakens a check, a limit or a lock (S-1 to S-20), and `node harness/bin/gate-loosen.mjs`
      names nothing, or each one it names has the owner's OK and a second reviewer on the branch (P-29)

## Lessons

<!-- Every fail met on the way and every fix made, written into PROJECT-LESSONS.md in this pull request (W-12). -->

## Docs

<!-- Every doc this change makes out of date, updated here (D-1). -->

## Done list

- [ ] It does what was asked, and nothing that was not (W-3)
- [ ] The checks pass locally; the `ready-for-ci` label goes on last, once (P-5)
- [ ] Every fail and fix is a lesson; every doc is current (W-12, D-1)

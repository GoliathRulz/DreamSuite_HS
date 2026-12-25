# Amazing3D self-run: it fits a model to its art by itself, five measured tries, then help

The self-run loop is how Amazing3D works on a model without an AI or a person: it compares the model against the art
from every view it has, changes the model, measures again, and keeps going until the model passes or five measured
attempts have failed. Only then does the model go to Blender or AI, with the best attempt and what still fails. Every
pass teaches it which settings work for which kind of model, so the next one starts there. It spends no tokens.

## How it works

1. **Measure the start.** The model is drawn by amazing3d.js in a headless Chrome from each view the art has (front,
   side, back), as an outline, and laid over the painting's outline: same height, feet on the same row. The score is
   the outline overlap (intersection over union). A model that already meets the bar passes with no attempt.
2. **Try, measure, keep the best.** Each attempt starts from the best model so far, changes it by a native strategy,
   and is measured again from every view. The overlay pictures (art only blue, model only red, both white) and the
   numbers go into the ledger. It stops the moment an attempt passes.
3. **Five measured attempts, then help.** After five measured failures it writes `escalation.json`: the best attempt,
   what still fails, and the help order: the character rig's Blender scripts first (`harness/char-rig/`, no tokens),
   then AI only with the owner's spending OK. An attempt that gives the same output as an earlier one, or a run that
   breaks (Chrome, the page), is recorded and not counted. A stage that cannot apply to a model at all (packed points,
   a rig posed away from its bind pose) goes to help at once with the reason: no retry could change it.
4. **Learn.** A passing setting goes into the learned book for its stage and family (`--family biped`, `quadruped`,
   `bird`...). The next model of that family tries it first. It is quarantined until a second, different model of the
   family passes with it; then it is promoted and goes before everything else. A changed model or art is a new source,
   so the count starts again; a source already decided is never run again.

## The stages

| Stage | What it changes | Pass bar |
| --- | --- | --- |
| `fit` | The outline fit: each of 48 height bands is widened, narrowed and moved toward the art (the front view sets width, the side view sets depth). Bones, weights, morphs, paint and clips are untouched. | 0.94 outline overlap in every view given |

More stages arrive with new kit versions (the CHANGELOG names each). A stage passing is evidence for that stage
only: it never approves a look or publishes a model. Your own review and release checks stay as they are.

## Run it

```
npm run harness:selfrun -- --piece my-model --stage fit --model my-model.glb \
  --front front.png --side side.png --back back.png --family biped [--work <folder>] [--wip <folder>] [--max 5]
```

- The model is one self-contained GLB (no outside files, no compressed meshes), 128 MB at most.
- The art is a cut-out painting (see-through ground) or a painting on a plain ground. Give at least one view.
- `--piece` is a plain id (letters, digits, `.`, `_`, `-`): it names the model's folder.
- It needs Chrome: `CHROME_PATH`, Chrome in its usual place, or Playwright's Chromium (`harness/vr/chrome.mjs`).

Exit 0 means passed, 2 means it went to help (read `escalation.json`), 1 means the run itself failed and nothing was
counted. From code: `import { selfRun } from './harness/amazing3d/selfrun.mjs'` and
`await selfRun({ piece, stage: 'fit', model, art: { front, side }, family })`.

## The recipe book (2.8.0)

With the rig kit's `build` stage, the loop learns each passing model's whole recipe (its chain of steps, with the winning
settings laid in), and the next model of its family starts from it:

```
npm run harness:selfrun -- --learn my-model/recipe.json [--run <work>/recipe-run.json]   # teach it one built by hand
npm run harness:selfrun -- --draft next-model --family my-family --front f.png --side s.png --back b.png \
    [--view q045=q.png] [--start mesh=body.glb] --out next-model/recipe.json
```

A draft names the files the new model must make of its own (a joints file, a parts script): they are never copied
from the other model. A chain two models of a family passed with is tried before the rest.

A book line may carry `approved` (`{ "by", "at" }`): its model shipped on its owner's word although no run passed it. It
stays `passed: false` and keeps its real scores, and it goes after a chain two models passed with and before a recipe
nobody approved. A family the book does not know borrows from its body plan (the family name's last word: `biped`,
`quadruped`), and the draft says which family it came from. The draft's `measured` list names the flags that still hold
the old model's own places, colours or height: measure them again or take them out. When a line knows how its start was
made (`shape`, a recipe; `fit`, the scripts run after it), the draft also writes `<recipe>-shape.json`.

## What it keeps

Everything lands under `--work`, else `AMAZING3D_WORK`, else `.harness/amazing3d-selfrun/` (the installer keeps
`.harness/` out of git):

| Path | What |
| --- | --- |
| `<piece>/<stage>/ledger.jsonl` | One line per event (source, start, attempt, refused, pass, escalate); appended, never rewritten |
| `<piece>/<stage>/attempt-N.glb` and `attempt-N-<view>.png` | Each counted attempt and its overlay per view |
| `<piece>/<stage>/escalation.json` | What goes to Blender, then AI, after five measured failures |
| `learned.jsonl` | The learned book: one line per pass (stage, family, piece, settings, attempts, source); appended |

The kit ships no learned book: yours starts empty and grows with your own models. Keep it (back it up with the work
folder) so the loop does not relearn; delete a line only to make it forget a setting.

## How well it does: the dashboard

```
node harness/amazing3d/selfrun-report.mjs [--work <folder>] [--out <folder>] [--json]
```

It reads every `ledger.jsonl` and `learned.jsonl` under the work folder and writes `report.json` and `report.html`
(into `<work>/report/` unless `--out` says): the pass rate, the average and median tries to pass, how many passed
first time or needed no change, how many went to Blender or AI, the passes the learned book carried and the seconds a
try takes, for all runs, by stage, by kind of model and week by week, with the latest runs listed. The page is one file
with no script and no outside address: open it in any browser.

With `--wip` (or `AMAZING3D_WIP`) a passing model is also copied into `<wip>/<piece>/wip/` and added to the
`viewer.json` there, so a person can look at it before anything goes further.

## Edges

It calls no AI and no Blender and spends nothing. It starts one headless Chrome and a server on 127.0.0.1 that
serves only the measure page, the engine and the files of the run, and stops both before it returns. Each fit step is
capped (a band at most 25% wider or 20% narrower and moved at most 5% of the height per attempt), so one bad
measurement cannot wreck a model. It reads only the files it is given and writes only under its work folder (and the
WIP folder when given one).

`selfrun.mjs`, `selfrun-fit.mjs`, `selfrun/` and `project.mjs` (the native GLB reader and writer it edits with) are
generated from the kit author's own loop at each release: never edit them by hand. `npm run harness:selftest` checks
their pure parts; the whole loop, with Chrome, is proved on a real model where the kit is made before each release.

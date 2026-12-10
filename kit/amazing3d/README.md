# Amazing3D

Amazing3D is the kit's 3D part: every rule the character rig has paid for, searchable by kind, area and part, the art
audit that checks a model against its art view by view, the self-run loop that fits a model to its art by itself, sound
and effects on a model, and amazing3d.js, the engine the models run in. With the
character rig (`harness/char-rig/`) it is the whole way from a painting to a game model: build it in Blender by script,
check it against the rules and the art, and load it in the browser.

## What is here

| File | What it is |
|---|---|
| `rules.json` | Every rule, one row each: id, area, what it says, the kinds of model it is for, its tags and topics, and what holds it (a check or a step). Generated: never edit it by hand. |
| `artaudit.mjs` | The art audit's own check: give it an audit (each view of the art, each part, a verdict and its evidence) and it says what fails and what is still open. Generated: never edit it by hand. |
| `desk.mjs` | The rules desk: search, one rule, the build checklist, an audit's verdict. The Admin's Amazing3D tile and `npm run harness:3d` both use it. |
| `engine/amazing3d.min.js` | The amazing3d.js engine: three.js 0.186.1 built with its glTF loader into one module, pinned by its sha256 in `source.json`. `engine/LICENSE-three.txt` is its licence (MIT). |
| `selfrun.mjs` | The self-run loop: up to five measured attempts to bring a model to its art, learning which settings work for each kind of model, then a hand-off to Blender or AI. `SELF-RUN.md` is its guide. Generated. |
| `selfrun-fit.mjs`, `selfrun/` | The loop's outline fit and the page it measures on in a headless Chrome. Generated. |
| `selfrun-report.mjs` | The loop's performance dashboard: pass rate, tries to pass, hand-offs, by stage and kind, week by week, from the loop's own ledgers (`SELF-RUN.md`). Generated. |
| `cues.js`, `cues-data.js` | Sound and effects on a model: the cue player and the cue book (presets, each kind's defaults, a cue file's faults). `SOUND-AND-FX.md` is the guide. Generated. |
| `glb-bitmaps.js` | Decodes a GLB's embedded pictures from its own bytes, so a page with `connect-src 'self'` draws them. Generated. |
| `engine/amazing3d-fx.min.js` | The sound and effects engine: Howler.js, ZzFX and three.quarks in one pinned build (MIT, licences beside it). Generated. |
| `project.mjs` | The native GLB reader and writer the loop edits with (no Blender, no AI). Generated. |
| `studio/`, `help/`, `ground/` | The studio: the whole Amazing3D app the Admin's Amazing3D tile opens at `/amazing3d/` (menus, toolbars, workspaces, the Author workspace, From a picture), its help chat (`help/`, a pinned copy of Avalon 1.0.3's page files, Apache 2.0, with no network and no key) and its ground textures. Generated, except `studio/picture.js`. |
| `STUDIO-GUIDE.md` | The studio's whole help, topic by topic; `help-pack.mjs` turns it into `studio/help-pack.js`, what Help and the Ask box read. Generated. |
| `REQUIREMENTS.md` | What a new install needs: the serving machine, the browser, the build machine and your own picture tool. |
| `HOW-TO-ADD.md` | How to add Amazing3D to your harness: a new install, an upgrade, and a server with an older Amazing3D. |
| `source.json` | Where everything came from: the rig kit commit of the rules, how many rules were kept, the engine's version and sha256, and each file's sha256. |

## Use it

```
npm run harness:3d -- find arm shoulder --kind character    # rules that match, best first
npm run harness:3d -- rule S233                             # one rule
npm run harness:3d -- checklist                             # the build checklist, step by step
npm run harness:3d -- audit art-audit.json                  # the art audit's verdict (exit 1 on any fail)
npm run harness:3d -- version                               # where the rules and the engine came from
npm run harness:selfrun -- --piece goose --model goose.glb --front front.png --side side.png --family bird
                                                            # fit a model to its art by itself (SELF-RUN.md)
```

In the Admin, the Amazing3D tile opens the studio at `/amazing3d/` (the owner and the `admin` role, who hold
`amazing3d:read`): your models from `assets/models/library.json`, the workspaces, the Author workspace and From a picture
(`STUDIO-GUIDE.md`). The rules desk page, `/amazing3d.html`, does what the command does: search with a kind and an area,
paste an audit to check it (nothing pasted is kept, 128 KB at most), and read the checklist. Switch the tile off
in `admin.tiles.json` (`"off": ["amazing3d"]`) when a project makes no 3D.

## Load the engine in a page

Copy `engine/amazing3d.min.js` into your site's own files (never load it from another site; the Admin's pages and a
strict policy allow scripts from your own address only), then:

```html
<script type="module">
  import * as THREE from '/vendor/amazing3d.min.js';
  const loader = new THREE.GLTFLoader();
</script>
```

`harness/char-rig/char-model.js` takes that one `THREE` and loads a rigged character with its moves. On a page whose
security policy has `connect-src 'self'`, register `glb-bitmaps.js` on the loader or a GLB's embedded pictures draw
white, and for sound and effects add `cues.js` (both in `SOUND-AND-FX.md`).

## Build a character

`harness/char-rig/README.md` is the whole way: research the real thing, write a spec (start from
`specs/example-goose.json`), build it in Blender by script (`rig.py`, Blender 5.2 or `bpy` 5.2.3 in Python), check the
turntable by eye, export, and load it with `char-model.js`. Before each step, search the desk for the rules of your kind
of model; before you call a model done, run its audit through the desk and walk the checklist.

The art comes in as an image set you bring: every side of the character as its own labelled view, made from a
picture you already have. Amazing3D works from those pictures alone. The kit makes no pictures from words and calls
no picture AI: a set made up front is what lets the build, the art audit and the self-run loop work without one.

## Three versions of every model

Each finished model keeps its detailed build as the Original and ships a PC version and a Phone version under the
triangle budgets the rules give for its kind (search the desk for "budget"). The face keeps its triangles; the cuts come
from where players do not look. Your game loads the version that suits the player's device.

## Where the rules come from, and staying current

The rules are the Character Rig Kit's, copied in at the commit `source.json` names. A rule that names one of the kit
author's own characters or places is left out whole (never rewritten), so every rule here is for any project. A new
kit version brings the newest rules, audit, self-run loop, sound and effects and engines together: the kit's CHANGELOG.md says what
changed, and UPGRADE.md upgrades it. The kit author's server builds each download from its live code, so the copy you
download is the newest.

To upgrade a server that already runs an older Amazing3D rules desk of its own, use the Amazing3D upgrade download: it
holds the newest two rules modules and an UPGRADE.md its AI agent follows.

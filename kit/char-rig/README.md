# The character rig

One way to make every 3D character a project needs: described as a spec, built in Blender by script, put through a
realism stage, checked by eye on a turntable, and exported for three.js. Everything it makes is the project's own: no
paid service and no model generator with a research-only licence.

## What is here

| File | What it does |
| --- | --- |
| `rig.py` | Builds a character from a spec in Blender, renders the turntable, and with `--export` writes the runtime files. |
| `char-model.js` | Loads the runtime files into three.js. Imports nothing: the page hands it its one `THREE`. |
| `cc0.py` | Brings a scanned surface from a CC0 library (Poly Haven) into the library, with its record. |
| `textures.py` | Makes a painted surface: a square painted close-up made seamless, with a normal map. For what no CC0 library has. |
| `textures/` | The surface library (`<name>.webp` and `<name>-n.webp`) and `SOURCES.json`: where each came from, its licence and its real size. |
| `specs/example-goose.json` | The worked example. Copy it to start a character. |

## Research comes first

Before a character is built, and before any surface is made, look at the real thing: photographs of the animal or
material from several sides, close up and at a distance. Write down what makes it read as real (a goose's visible joint
is its ankle and bends backwards; its shank is flattened and scaly with ring creases at the top; its web is paler and
pinker than its toes; its neck feathers run in grooves). Photographs found on the web are references only: never a
texture, never in a game file.

Then take each surface from the first place that has it:

1. **A CC0 scan.** Poly Haven (polyhaven.com/license) and ambientCG (docs.ambientcg.com/license) give every asset under
   CC0: free in a game that is sold, with no credit needed. `python3 cc0.py polyhaven <asset> <name>` brings one in at
   its real size. Fabrics, leathers, velvets, satins, woods and metals are there.
2. **Painted by the project** with `textures.py`, when no CC0 library has it (feathers and bird-leg scales are in
   neither, searched 2026-11-10), recorded as the project's own work.
3. **Procedural** in the rig (the `scutes` preset for a bird's leg skin), when the pattern is simple and regular.

`SOURCES.json` records every surface; the kit's check fails a surface with no record or another licence.

## Running it

Needs a Python with `bpy` 5.2.3 (`pip install bpy==5.2.3` in a virtual environment) or Blender 5.2 itself, and Pillow
and numpy for the export and the textures. No GPU is needed; a GPU only makes it faster.

```
python rig.py -- spec.json out/ --views 330,0,90 --samples 40     # the turntable: out/view-330.png ...
python rig.py -- spec.json out/ --head                             # close-ups of the head
python rig.py -- spec.json out/ --views none --export              # out/<id>.json .bin .webp -n.webp
python rig.py -- spec.json out/ --toy                              # without the realism stage, to compare
blender -b -P rig.py -- spec.json out/ ...                         # the same, with Blender itself
```

Export flags: `--size 1024` (the texture; 2048 for a character seen at arm's length), `--tris 30000` (the triangle
budget). The export joins every part, applies the modifiers, thins the mesh to the budget, unwraps it, and bakes colour
(times ambient occlusion) and a tangent normal map. Metals bake as their own colour.

**The fine grain survives.** A bake cannot hold a weave or a leather grain at arm's length, so every material with a
grain (a `tex` surface, or any material with `detail: {src, tile, bump}`) becomes its own draw group with a second UV
set laid in the surface's real size, and the export copies that surface's normal map beside the model. The loader tiles
it over those triangles, as Blender does, so the cotton, the leather and the feathers keep their grain up close.

## The spec

Units are metres, z up, the character stands on z 0 and faces -y. Keys:

- `id`, `name`, `height_m`, `head_z` (where `--head` aims).
- `materials`: name to `{preset, color, ...}`. Presets: `plain`, `glossy`, `metal`, `eye`, `feather`, `scales`, `fur`,
  `cloth`, `velvet`, `leather`, `stripes` (`colors`, `count`), `scutes` (a bird's leg skin: `plate` size in metres,
  `rows`, `crease` colour), `vane` (a feather read from its own blade: `edge` colour `rim` wide, `shaftColor`, `barbs`)
  and `tex` (`src` a surface in `textures/`, `tile` in metres, optional `tint` and `bump`). Any material may add
  `detail: {src, tile, bump}`, a library surface's grain over its own colour; `spec` (below 0.5 keeps a matte black
  black) and `sheenTint` (a velvet's sheen in its own hue). `sss_mm` keeps skin and feathers soft, in millimetres.
- `body`: `mat` and `profile`, a list of rings `[z, centre y, half width, half depth]` from the feet up. `level: true` lays
  each ring flat at its height (use it whenever the neck bends, or the back of the head folds). `sculpt`: soft pushes
  along the surface's normal (`at`, `r`, `amount`, `scale`, `sym`), for a cheekbone, a brow or a lid's fullness.
  `voxel` and `soften` set how finely the arms are fused in (below).
- `parts`: each `{kind, name, mat, ...}`. Kinds: `loft`, `ball`, `tube`, `torus`, `cylinder`, `box`, `beak`, `eyes` (`aim` turns them out to the side, `squash` makes
  them almond, `liner` and `lashes` along the lid), `bill` (a real bird's bill: `len`, `w`, `h`, `tipw`, `flat`, `hook`,
  `lower`, a `nail` and `nostril` material each; use it over `beak` for any bird),
  `glasses`, `shell` (clothing that follows the body), `sheet` and `patch` (an apron, a pocket), `limb` (an arm in
  segments, each its own material), `webfoot` (one webbed piece: a fan with scalloped web, raised toes and claws, `claw`
  its material), `featherrow` (real flight feathers laid in order: `from`, `to`, `dir`, `n`, `len`, `width`, `curl`,
  `stack`, `spread` to fan them, `round` for a rounded tip; or `on` an arm with `span` along it and `off`/`back`
  behind its surface, so a wing grows from the arm wherever it is posed), `arm` (grown out of the body, never stuck on:
  joints `pts` `[x, y, z, r]` from inside the shoulder to the wrist; after the parts are built every arm is joined to
  the body and the whole remade as one surface, so the shoulder rounds into the chest and back; `glove {from, mat, hem}`
  covers it from a joint down, with a rolled hem), `hand` (one skinned surface: wrist, palm bones, three-bone fingers
  and a thumb; `at`, `dir` of the fingers, `palm`, `curl` one number or five, `size`; `arm` names its arm so the
  gloved forearm and the hand are built as one piece and the wrist flows; `hold {dir, len, r, mat, nib}` pinches a
  slim prop between thumb and first finger), `cowl` (a draped neckline: `z`, `x` half width, `drop`, `slack`; drape it
  in `real`), `beads` (strands at heights `z`, `mats` in turn, `r`, `out`, a `drop`), `band` (a strap round the body at a height, over the clothes, with a `knot`), `bow`, `group` (parts moved
  together). `sym: true` mirrors a part
  across x.
- `pose`: the head turned whole (`tilt`, `turn` about `pivot`); the body above `from_z` bends into it smoothly.
- `real`: the realism stage. `drape` (Blender's cloth simulation on named parts: each hangs over a collision copy of
  the body under gravity for `frames`, pinned along its top band or its own `pin` group; `soft`, `weight`, `stiff`,
  `shrink`, `fine`), `folds` (painted cloth wrinkles on named parts, `zmax` and `fade` to keep them below a height) and `cards` (layered feathers or fur tufts on
  named parts: `size`, `density`, `lift`, `cup`, `twist`, `flow`).

## The rules

1. **Research first** (above): every character and every surface starts from real references, and every surface used
   is CC0 or the project's own.
2. **Every character passes the realism stage.** Grime and colour breakup on every surface, worn edges on leather,
   folds in cloth, layered feathers or fur where there are any, soft light through skin. Characters must be
   believable, never toys.
3. **The eye check.** A character ships only after a person has looked at its turntable beside its painted source and
   said yes. A toy look fails it.
4. **The painted portrait stays the source of truth** for each character's look; the spec follows the painting.
5. **The budget.** 30,000 triangles and one 1024 px texture by default (2048 for a character seen up close), so a
   room of characters stays smooth in a headset.
6. **Tune the rig, not the character.** A fix that would help the next character goes into `rig.py`, with
   `RIG_VERSION` raised and a line in the kit's `CHANGELOG.md`.

## In a page

```js
import { loadCharModel } from './char-model.js';
const m = loadCharModel(THREE, 'models/goose', { height: 1.8 });   // a Group, filled when the files arrive
scene.add(m);
m.userData.ready.then((mesh) => { /* hide a stand-in */ }, () => { /* keep the stand-in */ });
m.userData.dispose();                                               // when the scene goes
```

The model faces +z with y up and its feet at y 0. Keep a copy of `char-model.js` beside the page's code and have the
project's check hold it byte for byte to the kit's.


## Mandatory game-model acceptance

Before a model is accepted for game use, follow [game-model acceptance](GAME-MODEL-ACCEPTANCE.md):
keep masters and game variants distinct, preserve relative board size and facial
identity, and validate equipped PC/mobile budgets and the populated scene.

## Bulk projection attributes

When a Blender recipe derives attributes from geometry, snapshot vertex positions
and normals before writing any attribute. Use the inverse transpose for world
normals. Compute all arrays from that snapshot, then write each attribute with
`attribute.data.foreach_set` using the correct scalar or vector field and length.
Interleaving normal reads and attribute writes can trigger a full mesh recompute
per vertex. Benchmark the pass on the real source mesh. Faster projection does
not establish correct texture registration or facial identity; inspect every view
and animation before promoting the output. Keep original source assets untouched.

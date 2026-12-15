# Samantha: the Codex prototype (kept for reference)

**In short:** another agent (Codex) built a Samantha model and five outfits on 2026-12-13. We kept its notes, checks,
previews and scripts here, and the full package (with the .glb files) in the project files folder. It is a
**prototype**: the models fail our checks, so they are not used in the app. The outfits are kept as design and fit
templates to rebuild onto her rigged body.

## Where everything is

- Here: the handoff note, its manifests and validation files, previews and Python scripts (as handed in, so the
  code-doc check skips this folder).
- Full package with every .glb (169 MB): `/mnt/project-files/3d-characters/samantha/codex-prototype-2026-12-13/`.
- `A3D-PACKAGE.json`: the rig kit's `tools/a3dpack.mjs` report (sha256, counts, which checks ran and which did not).

## What the checks found (a3dpack, rig kit glbcheck)

| Part | Result | Why |
| --- | --- | --- |
| 5 character .glb files + source | fail | S127 triangle soup (3.00 vertices a triangle), S112 no skeleton, S111 4096 px pictures (Phone tier passes S111) |
| 15 outfit .glb files | pass | worn pieces, within size and picture limits |
| Dressed PC (body + heaviest outfit) | fail | 79,992 triangles, budget 60,000 |
| Dressed Phone | fail | 25,992 triangles, budget 20,000 |
| Face preview | fail (by eye) | front reads as the art; the side views are ghosted and the hair covers the face |

## What we took from it

- Packaging with hashes and an honest list of checks run and not run: now the rig kit's `a3dpack` (L1111).
- Vertex sharing check: glbcheck S127 (rig kit PR 63).
- Face checked from every side, not only the front: L1110, and RHE rule T-6.
- Separate outfit files on a lighter wardrobe body: kept as the plan for her outfits.

## How to use the outfits

Casual, Athletic, Explorer, Evening and Futuristic are plain colour shells fitted to Codex's own body, with no rig.
Use them as shape and fit guides: rebuild each on her rigged body, paint it, and pass glbcheck and the dressed
budget before it ships.

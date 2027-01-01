# Samantha's art

Samantha is the app's guide. Her look ("Dream Archivist") was picked by the owner on 2026-12-11. Every picture here was
made with Google's Gemini image model at the owner's request; the app itself makes no pictures.

| Folder or file | What it is |
|---|---|
| `concept.webp` | The approved concept painting |
| `views/` | Seven views in her outfit (front, side, back and four three-quarters, `q045` `q315` `q135` `q225`), cut out |
| `base/` | The same seven views of her base body: a modest one-piece swimsuit, barefoot, hair as styled |
| `outfits/<mood>/` | Four mood outfits (owner's ask 2026-12-11), each a concept and the same seven views: `cozy` (cream knit, lavender trousers), `power` (midnight suit, visor as glasses), `adventure` (teal-lined bomber, cargo joggers, braids), `evening` (starlit gown) |
| `poses/` | Six presenter poses (wave, present, tip, careful, book, confident), cut out, full size |
| `portrait.webp` | Head and shoulders portrait (the chat avatar is cut from it) |
| `triposg/` | Raw 3D shapes from her base views, made on the owner's machine (TripoSG, front and q045 runs) |
| `3d/` | Her dressed 3D model in two versions: PC, the one the app packs (`node tools/sam3d-pack.mjs --write`), and Phone (19,999 triangles), for small pictures of her on a phone; no screen loads the Phone version yet |
| `voice/` | Her manual lines in the standard voice (Kokoro, af_heart, speed 0.94, offline, -16 LUFS) |

The 3D model is built from `base/` as the body, and every outfit piece (coat, top, trousers, boots, visor band, earring)
is modelled on its own from `views/` and `outfits/`, so outfits can be swapped.

## Taking in a 3D model of her

Any 3D Samantha, ours or one made elsewhere, comes in on these terms (owner's ask 2026-12-13; checks from the rig kit,
lessons L1109 and L1110, and RHE rule T-6):

- **File:** GLB (glTF 2.0 binary), one file a model, textures inside it, nothing fetched from elsewhere. FBX, OBJ or VRM
  are converted to GLB first.
- **Frame:** metres, +Y up, front facing +Z, feet on Y = 0, about 1.68 m tall (read from the art, not from a spec).
- **Versions:** an Original (any size), a PC version of at most 60,000 triangles and a Phone version of at most 20,000,
  counted for the whole dressed figure (body, hair and the one outfit she wears). Outfits are their own GLBs on the
  same frame, never painted onto the body.
- **Shared vertices:** the rig kit's `tools/glbcheck.mjs` fails a model with 2 or more vertices a triangle (S127); a
  build that gives every triangle its own UV island is a triangle soup.
- **Face first:** the rig kit's `tools/facelike.py` must pass on the front, both three-quarters and the side, and the
  head is looked at in clay (no paint) beside the art. A face that looks right only head-on, because the front picture
  was painted onto it, fails. Nothing with her face is shown or shipped until this holds and the owner has looked.
- **Rig:** a humanoid skeleton if she is to move; an unrigged model is taken in and rigged here.

**The model in the app** (`3d/samantha-dressed.pc.glb`, 51,732 triangles) meets these terms with two exceptions, both
known when the owner accepted her:

- **Face first** holds by the numbers only from the front. `facelike.py` wants 0.8 in each view: front 0.869 passes; the
  side (0.62) and the two three-quarters (0.765 and 0.733) do not. The owner looked at her from every side and accepted
  her face on 2026-12-16. The term itself is unchanged for any later model.
- **Frame:** the file is 1.91 m tall; `ui/sam3d.js` draws her at 1.68 m, through `ui/character.js`.

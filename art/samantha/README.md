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
| `voice/` | Her manual lines in the standard voice (Kokoro, af_heart, speed 0.94, offline, -16 LUFS) |

The 3D model is built from `base/` as the body, and every outfit piece (coat, top, trousers, boots, visor band, earring)
is modelled on its own from `views/` and `outfits/`, so outfits can be swapped.

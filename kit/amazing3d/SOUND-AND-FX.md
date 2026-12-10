# Sound and effects on a model

Every model can have a **cue file** beside its GLB, `<id>.cues.json`. It says what the model sounds like and what it
throws off (sparks, dust, a shockwave, a fire aura) at each beat of each of its clips. Your games play it through one
player, `cues.js`, on one engine, `engine/amazing3d-fx.min.js`: a pinned build of three open source releases (Howler.js
2.2.4, ZzFX 1.4.0 and three.quarks 0.18.0, all MIT; their licences are in `engine/`), built against amazing3d.js.

## A cue file

A file needs only the model's kinds to sound and look right:

```json
{ "format": "amazing3d-cues/1", "id": "hound", "attack": "pounce", "power": "roar", "tone": "fire" }
```

`attack` and `power` are its signature and power attack kinds, `tone` its element (fire, frost, poison, slime, song,
toll, void, coin, rust, magic, plain). Any clip with no cues of its own takes its kind's **defaults**. A clip with its
own list plays that list instead:

```json
"clips": { "attack": [ { "at": 0.57, "sound": "bite", "fx": "impact", "where": "foe", "scale": 1.2 } ] }
```

- `at`: when, as a share of the clip (0 is its start, 1 its end), so a cue keeps its beat if the clip is rebaked.
- `sound`: a preset, or one of the file's own `sounds` (a recipe, or a short recorded WAV inside the file).
- `fx`: an effect preset.
- `where`: `self` (its body), `feet`, `mouth`, `front` (the ground between it and its foe), or `foe`.
- `scale`: how big (1 as made; a power attack plays at 1.6).

`cues-data.js` holds the presets (`SOUNDS`, `FX`), every kind's defaults (`DEFAULTS`), `cuesForClip(file, clip)` (the
list a clip plays) and `faults(file)` (a beat outside 0 to 1, a sound that does not exist, and the rest, each named).
Run `faults` before you keep a file.

The presets: sounds made by ZzFX from numbers, no files (whoosh, slash, thud, stomp, crack, bite, sting, splash, wing
beats, roar, war horn, fire breath, frost crackle, song blast, bell toll, coins, void hum, magic, power swell), and
three.quarks particle effects (impact burst, ground crack, dust kick, swipe arc, splash, downdraft, shockwave blast,
sparkle, power aura), coloured by the model's tone.

## Play it in a game

Copy `cues.js`, `cues-data.js` and `engine/` (both engine files) into your site's own static files, keeping `engine/`
beside `cues.js`: the player loads the engine from there the first time a cue plays, and the engine loads amazing3d.js
beside it. Then, for each figure:

```js
import * as THREE from '/vendor/amazing3d/engine/amazing3d.min.js';
import { loadCues, createCuePlayer, unlock } from '/vendor/amazing3d/cues.js';

const file = await loadCues('/models/hound.glb');            // its hound.cues.json, or null
const cues = createCuePlayer(THREE, { scene, object3d: figure, height: 1.2, file,
  foe: () => foePosition, forward: () => facing, volume: () => soundLevel, effects: !lowEndDevice });
addEventListener('pointerdown', unlock, { once: true });    // a phone keeps audio silent until a touch
await cues.prime('attack', (obj) => renderer.compile(obj, camera));   // before the show: no stall on the blow
cues.play('attack', clipSeconds);                            // when the figure plays the clip
// every frame: cues.update(dt);   when the figure goes: cues.dispose();
```

Quiet by design: no audio before a touch, nothing while `volume()` is 0 or the page is hidden, at most six sounds and
ten effects at once, and a sound or effect that fails is silence, never an error. Under reduced motion the effects stay
small and still; sound plays.

## Embedded pictures on a strict page

three.js's GLTFLoader reads a GLB's embedded pictures by fetching a `blob:` address, and a page whose security policy
says `connect-src 'self'` refuses that fetch, so the model draws white. `glb-bitmaps.js` decodes each picture from the
file's own bytes instead (WebP first, then the plain picture), with nothing fetched:

```js
import '/vendor/amazing3d/glb-bitmaps.js';                    // sets globalThis.AMAZING3D_GLB_BITMAPS
const loader = new THREE.GLTFLoader();
loader.register(AMAZING3D_GLB_BITMAPS.plugin(THREE));
```

## Limits

- The preset sounds were checked as numbers and played in a headless browser; tune them by ear for your game.
- The kit author's studio has a Sound and FX panel (a timeline, recording, a cue file download); it arrives in the kit
  with the studio. Until then write cue files by hand and check them with `faults`.
- `cues.js`, `cues-data.js`, `glb-bitmaps.js` and `engine/amazing3d-fx.min.js` are generated from the kit author's own
  at each release: never edit them by hand. `source.json` names each one's source hash; the engine's one change from
  its pinned build is the file name it imports amazing3d.js by.

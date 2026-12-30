# The Harness Kit: changes by version

Newest first. Each version says what changed and what an upgrade needs by hand. To upgrade, follow `UPGRADE.md`
(written so an AI agent can follow it step by step). The installer prints the entries between the installed version
and the new one.

The version is the newest heading below; `VERSION.json` repeats it. The line `Files:` holds a hash of every other kit
file, so a kit whose files changed without a new version here is caught before it ships.

## 2.66.1, 2026-12-29

Files: sha256 3dbad02f17b04fdd5281ddb1eff50c2da31a4c0fffddaba0072766fa5b45072e

What changed:
- Windows checks runner ancestry and available memory. A stopped meter cannot overwrite a new one.
- Repeated starts use one timer. The last stop releases the sampler even if the final read fails.
- The installer carries bundled Amazing3D distribution notices into each project when present.
- The read-only Studio hides binned entries and model files in a shared companion project.

By hand:
- Nothing.

## 2.66.0, 2026-12-29

Files: sha256 1439e862fad0cf8771f0dd9b8387e1b8c42ecfc62b9552b15d0e2a0f879dde94

What changed:
- `amazing3d/glb-bitmaps.js`: a picture that several models on a page carry (the same plank or fur inside each file) is
  decoded once and shown by all of them from one source, so the graphics card holds it once. A page that lets its own
  copy of a picture go can have it again with `again(source)`; `known(source)` says whether it can (PH-23).

By hand:
- A page that changes a loaded texture's picture in place now changes it for every model that shows it: give that
  model a texture of its own first. Nothing else.

## 2.65.0, 2026-12-28

Files: sha256 ddfbf4223dd006973fdfbad77b230d616e884c6fa53b322837ceeeb72d290cf6

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit d45014d (2.52.0 took them at 728e50d): 1169 rules kept, 66
  left out because they name this project's own characters or places. New among them: three fit levels, each a floor
  (lite 0.80, normal 0.90, realistic 0.95), and a face judged part by part from the eye corners, its gaze, skin
  colour, lashes and its own front light, tuned on the toned face, its gate holding only the scores and never the lash readings (L1324 to L1328); no second brow tail from the profile (L1329), the chin's foot marked under the chin, a warm skin toned rather than refused, the profile's nose and chin scored as parts, an ear's fold not taken for stray hair, and a profile that runs to its picture's edge refused (L1340 to L1342, L1344, L1345); legs at rest judged by winding and loose tail hair not counted as rump, a tail that a leg drags caught, winged models carrying fly moves, and a hoofed front leg bending at the knee (L1339, L1343, L1350 to L1352); a person's head grown to the art, the body fitted to it,
  and the Original, PC and Phone versions with the head kept whole (L1320 to L1323); a drawing in another pose is
  scored in that pose, and a four-legged stance, mane and tail are fitted to the drawings, and horns with their own bones are not head width (L1330 to L1332); the whole body held to its fit level front, side and
  back, art sheets cut by the figures, and a body modelled no longer than drawn, a fit that leaves no crease in the skin, and a running rump that goes with its thigh, and one shared eye of a drawn pair judged once (L1333 to L1338); the body is not a limb, and a
  cut keeps the size it was cut at (L1271); a part on a thin stem stays on the body (L1272); a leg the outlines place
  far from the body is still a leg, and finished models say how deep a body is, and several
  rebuilds are read together (L1273 to L1275); one command takes a
  person from pictures to a gated face (L1315, L1316); an animal's legs stand still while it breathes (S156, L1263,
  L1300); leg joints and worn pieces are checked in motion (L1301, L1302); ears, bone markers, side-facing eyes,
  cloaks and straps are read right (L1260 to L1262, L1290, L1303). `amazing3d/rules.json`, `amazing3d/source.json`,
  `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js` are rebuilt.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`).

## 2.64.0, 2026-12-28

Files: sha256 1b8ec5699f4985fcff68ac23af3abbe68e63c120f5fa80a486ef8b2baf5c489c

What changed:
- Amazing3D's studio gains `amazing3d/studio/effects.js` and a Realism toolbar: twelve effects (ACES tone, soft
  shadows, normal and roughness detail, procedural noise, ambient occlusion, Fresnel rim, subsurface glow, reflections,
  water caustics, volumetric fog, bloom), each its own switch. Realism turns on the ones that fit what is open, and the
  For box keeps them inside a budget for a PC, a phone or a slow device. `STUDIO-GUIDE.md` has the topic and
  `studio/help-pack.js` is rebuilt; `studio/amazing3d.js`, `studio/index.html`, `studio/amazing3d.css` and
  `studio/appbar.js` carry the toolbar.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.64.0).

## 2.63.0, 2026-12-28

Files: sha256 4702053039390c454142a1ee93086ab0054446c2079bcd0652198b3a714c977f

What changed:
- `amazing3d/studio/moves.js` is the Character Rig Kit's moves 1.62.2 (was 1.53.0), with its rules: Ledge climb and
  Rope and wall work out their push and hands tables a slice at a time (`movePrep`), the stretch and limb checks
  say they do not apply to a model with no skeleton, and live fire and moves no longer stop with an error on a model
  with built eyes (kit lesson L1305).
- `amazing3d/studio/amazing3d.js`: the Moves panel spends 12 ms a frame getting a climb ready, hides the model and
  says "Getting the move ready..." meanwhile, so the page keeps answering on a detailed model.
- `amazing3d/STUDIO-GUIDE.md` and the help pack say how.

By hand:
- Nothing. A page of your own that plays kit moves may call `movePrep` each frame and pose only once it answers true.

## 2.62.0, 2026-12-28

Files: sha256 c3ae1c0b21a10b83f820ba0305debc4f3310e427c94e1fd634251867cdb57a25

What changed:
- `bin/proven-suites.mjs`: a pass's graphics mark also holds the software renderer's settings (SWIFTSHADER_THREADS,
  SWIFTSHADER_ANY_CHROMIUM, CHROMIUM_WEBGL_RENDERER, CHROMIUM_WEBGL_RENDERER_FIRST, ANGLE_FEATURE_OVERRIDES_ENABLED and
  _DISABLED) when any is set, since they change how fast and how a headless browser draws. A machine with none of them
  set keeps the mark it had, so its kept passes stay kept.

By hand:
- If your runner gives suites a named list of environment settings, add these six, so a suite draws as the same
  browser does outside the runner (`UPGRADE.md`, version 2.62.0).

## 2.61.0, 2026-12-28

Files: sha256 0ea1eca5661124311e97d7d5eeadefbb4e7ee2791a7dae0149ccb89dfcb6db8d

What changed:
- `amazing3d/studio/amazing3d.js`: the fit levels, `FIT_LEVELS` (lite 0.80, normal 0.90, realistic 0.95) and
  `fitCheck(row, sha)`: a library row carries `fit: {level, sha256, scores}`, every score at or over its level's floor
  on the build being entered (a character always, another piece when it has an art audit; a prop with no drawing has
  no likeness to score), a realistic human held to realistic, and a piece under its floor enters only with
  `fitException`, the owner's signed exception in the art exception's shape. The level is a floor, never a reason to
  loosen a bar already above it.

By hand:
- A library's entry step calls `fitCheck` for each new row and refuses one that fails it; rows already in are not
  judged again.

## 2.60.0, 2026-12-27

Files: sha256 d4e8239976785c66fe3735c41be8f7bb11813ab445bc4d0b534445655e489f03

What changed:
- `amazing3d/studio/realism.js` (1.1.0): `flow()` sets a still pool of ooze or goo creeping, thickening and bubbling in
  its own painted colour. It moves meshes named `fluid-<kind>_coat` or `goo`, and holds them still for a person who asked
  for less motion.
- The studio's Real materials button also sets a model's `fire_*` parts burning and its ooze creeping.

By hand:
- Name each flame's mesh on its own (`fire_candle_0`, `fire_candle_1`): the live fire sizes its sway by the whole mesh, so
  a row of candles in one mesh sways as one wide fire.

## 2.59.0, 2026-12-27

Files: sha256 7ef1f32cf72827716f6b5b85eb30b8b5faed3db5c1810d746fec5aaa8bef0c4d

What changed:
- The damage rules know a track (`amazing3d/studio/damage.js`, `amazing3d/damage-world.mjs`): one loop round the wheels it
  runs on. The two never meet in the falls; without it the machine cannot move and settles on its wheels.
- A small wheel that comes off tips over and stops: its tread is no longer rounded into a ball, and the grass slows it
  sooner.

By hand:
- Nothing. Damage files made before give the same falls.

## 2.58.0, 2026-12-27

Files: sha256 53f96203a837fe380b95ecdbb5c9a2b245477a7679d72cb7e4e1eb943165cabb

What changed:
- Buildings, and any still model with no skeleton, break apart from the same damage file as a machine
  (`amazing3d/studio/damage.js`, `damage-look.js`): `stands`: true, its `size`, and `open` on a part for what lies bare
  under it. Two more stuffs, stone (cracks and chips) and plant (singes).
- `amazing3d/damage-building.mjs`, new: makes a building's damage file from a short plan of its parts. It measures them,
  gives what would hang in the air to the nearest part, builds the walls left standing and works out the falls.
- The studio's Damage box opens on such a model, with Drive it off.
- A door that has come off is no longer also called jammed.

By hand:
- Nothing. Damage files for machines work as before, and their falls are the same.

## 2.54.0, 2026-12-26

Files: sha256 f331b7dd88075c340963d2880699035c1381502ef25f01e172192120335f6788

What changed:
- `amazing3d/studio/physics.js`: standing on a model. `STAND_ON`, `heightMap()` and `standSpot()` find the nearest
  spot on a model's own floor or bench where a figure stands with flat feet and nothing (a wall, a bench edge, a rail)
  rising through its legs, from the model's triangles. A passenger in a boat in VR uses it (PZ-213, PZ-246).

By hand:
- Nothing. A page that places figures on models can call `standSpot(triangles, want, { tries })`.

## 2.53.0, 2026-12-26

Files: sha256 6b8ece5aa4fedfe15e698e713e4919885de5a01db9abbaac855292076a239eec

What changed:
- The damage files take four more things (`amazing3d/studio/damage.js`, `damage-look.js`): a part that stands on
  another goes with it (`on`), a machine rests on its low parts and not through them (`feet`), a part names the seats of
  its crew (`crew`) and the ways it is knocked off (`blows`). `stuff` and `splinters` say what a machine is made of, so
  iron dents and scrapes instead of splitting like wood.
- A part keeps lying where it fell when the part it stood on falls after it.

By hand:
- Nothing. A damage file without them works as before; bake its falls again (`node harness/amazing3d/damage-bake.mjs bake
  <file>`), since a rolling barrel now comes to rest.

## 2.52.0, 2026-12-26

Files: sha256 3f93d68e4337782b9d6e20b86fd94119b785fb6011b9d3d21a2b5f24debaafe0

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit 728e50d (2.50.0 took them at cbe236e): 1117 rules kept, 64
  left out because they name this project's own characters or places. New among them: every model ships a Slow version
  for slow devices that saves bytes, never the face (S46, L1226); every production step cleans up after itself (S47,
  L1225); a face check fails on a blank shot (L1227); posing a model hundreds of times runs a slice a frame (L1223); a
  check that needs a skeleton says it does not apply to a model without one (L1224); a realistic human may get a
  working mouth and face (L1228); what hangs free in the side view is as wide as it is deep (L1270); faces fitted,
  tuned, painted and measured from their art (L1280 to L1283, L1288, L1289, L1310 to L1314); art on a flat background
  is cleared, never refused (L1284); a job queue's input check, proven waits and time limits (L1285 to L1287).
  `amazing3d/rules.json`, `amazing3d/source.json`, `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js`
  are rebuilt; the moves stay where they were.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`).

## 2.51.0, 2026-12-26

Files: sha256 1b1a55650458dc2015a8ca87b7593e5559afba2fa0030a71d790d2b31759c267

What changed:
- `bin/bounded-run.mjs` is new: a guard (`runGuarded`) starts the child, looks at its process tree 2.5 s in and then
  at doubling gaps, and at the limit reads the table while the child still runs and ends the whole tree, its console
  host included, then checks again, up to three rounds. The early looks find a helper whose parent already exited; a
  process counts only if it began after the call started and before the limit, so one that took a freed id is left
  alone; a table that cannot be read is retried and then reported, never taken for "nothing to end".
  `runBoundedSync(cmd, args, { timeoutMs })` is the synchronous form: on Windows it runs the guard as a small Node
  process and a timeout shows as spawnSync's (error code ETIMEDOUT), plus `reaped` and `reapError`. Node's own timeout
  ends only the child, by force, and the console host a console program gets when its parent has none stays running.
  From a script: `node bin/bounded-run.mjs --timeout-s 30 -- wsl.exe ...`, exit 124 on a timeout (R-16, CI-528).
- `bin/housekeep.mjs` gains `orphanConsoles(rows, { now, minAgeMs })`: conhost.exe rows whose parent is gone or newer,
  at least `minAgeMs` (10 minutes) old, for a host watcher to count, alarm on and end.
- R-16 grows to say both.

By hand:
- Send every call that has a time limit and starts a console program (wsl.exe above all) through `runBoundedSync`, or
  the command line from a script. In your host watcher, count `orphanConsoles(readProcessTable())` every few minutes
  and, at your threshold, log, alarm once and `endProcesses` them, with a switch that only alarms (`UPGRADE.md`,
  version 2.51.0).

## 2.50.0, 2026-12-25

Files: sha256 62d729d53fa715434fd93d827d084a874ac16b7934b5ba9d5d4cbc641a7770f6

What changed:
- `amazing3d/studio/realism.js` (1.0.2): `overlay()` takes `flat: [x, z]` for a ground that only faces up (its colour
  and its relief along the sun in one picture, so half the reads) and `plain: true` for land seen only in glimpses. A
  lamp that is out costs nothing on any overlay.

By hand:
- Nothing. A ground laid without them draws as before.

## 2.49.0, 2026-12-25

Files: sha256 94161e69ae6d2f35dd3ab51b87f557064a613a7735e50069eaf08e2ee5986c3e

What changed:
- `amazing3d/studio/realism.js` (1.0.1): a scan laid over a painted board is read only where it shows, and the
  painting once instead of twice. A ground that fills the screen costs a third less to draw, and looks the same.

By hand:
- Nothing.

## 2.48.0, 2026-12-25

Files: sha256 2d3fb1c3ee007b36a4e7afc529e4f99f39573b4974a19355e4f3414d5ed3ddb3

What changed:
- `amazing3d/studio/appbar.js` and `appbar.css`: a right click on any toolbar opens the toolbar list at the pointer
  and puts that toolbar along the top, along the bottom or floating (a grip to drag, the arrow keys move it), kept per
  device and kept on screen when the window shrinks; a phone keeps every toolbar on top. A new My tools toolbar holds
  any menu command a right click on it added, run through its menu each time. Window, Let panes open on my other
  screens asks the browser's Window Management API for the screens.
- `amazing3d/studio/studio.js`: each pane's pop-out window opens again where it was left, at its size (kept in the
  browser under `a3d:pop-places:v1`). Inside the Amazing3D app (the page holding the studio posts `{ a3d: 'app' }`
  from the same origin), Fit to Art offers Open Models in the app in place of the command, and the Queue says the
  app's Models window makes models.
- `amazing3d/studio/index.html`, `HOW-TO-ADD.md` and the Queue topic no longer send a kit user to a Team board the kit
  does not have.
- `amazing3d/studio/appbar.js` and `studio.js` keep their comments (their headers now say Flow and Works with).
- `amazing3d/studio/amazing3d.css`: the page is dark (`color-scheme: dark`) and a drop-down's open list keeps light
  words on a dark box, so on WebKitGTK a picked item no longer looks empty.
- `amazing3d/STUDIO-GUIDE.md` and the help pack say how.

By hand:
- Nothing. A layout saved before keeps working; its toolbars start along the top.
## 2.47.0, 2026-12-25

Files: sha256 962c6b77f43bb7934aa38d0a610fa2337c374dce22e8841a6a0df4a0f2a43877

What changed:
- `amazing3d/studio/physics.js`: motion any model or game can use, plain numbers in and out. `plantedFoot()` is one
  foot of a walk, run or gallop that stays on its spot of the ground while it bears weight; `keepApart()` eases
  runners level with each other apart sideways, never along the track; `createPuffs()` is sand, dust or snow kicked
  up, slowed by the air and settled. The studio's own physics is unchanged.

By hand:
- Nothing.

## 2.46.0, 2026-12-25

Files: sha256 fc6dea3ca52e86360f14a3019102eee111533653cf49bfcf9802d38b9d012959

What changed:
- `amazing3d/studio/land-core.js`: a landscape's water has fine ripples close round the eye (gone by 7 m, so nothing far
  shimmers), which break the sun's light into glints where you walk instead of a smooth sheet (the Mirelight lake's,
  PZ-224). Seen from above, as on a battle map, the water is as it was.

By hand:
- Nothing.

## 2.45.0, 2026-12-25

Files: sha256 5da597242f04f2b1dba6f375a4c4443b226d7471fa589be6f6df04e2fc8f16c7

What changed:
- `amazing3d/studio/surfaces-core.js`: the casino and lounge carpets are laid as a deep worn pile, not a bright print:
  a 0.8 m pattern repeat (was 1.2 m), 0.62 to 0.7 of the woven colour (`tint`) and more pile relief (1.6). The
  Surfaces shelf and every floor laid from them show the new carpet.

By hand:
- Nothing. A floor that wants the old bright print sets its own tint and repeat on its material.

## 2.44.0, 2026-12-25

Files: sha256 05f7edb71192f35adba260ec53d2624806e469f1ca2e3f5f2bbbe05519ea86cf

What changed:
- `amazing3d/studio/realism.js` (new): the realism kit. `dress()` lays real scans over a finished model by its
  materials' names in its own painted colours and shades it by its own shape; `apron()` runs worn earth from its yard
  into the land; `overlay()` gives a painted board a scan's grain; `skyLight()` lights a scene by its sky.
- The studio's inspector has a **Real materials** button under Materials for a still model with materials it knows. A
  look only: files and downloads stay as built.
- `amazing3d/studio/surfaces-core.js` 1.3.0: eleven wall, roof, timber, metal and cloth surfaces.
- `amazing3d/studio/land-core.js`: `grassMesh(..., { litBacks: true })` lights a blade seen from behind.

By hand:
- The surfaces' pictures are not in the kit: without them under `amazing3d/surfaces/` the button adds the shade only.

## 2.43.0, 2026-12-25

Files: sha256 dc621a04ea344578d6966faf8fc074dbbf94fa72cd6d3798b211a1436ad0c1f6

What changed:
- `amazing3d/studio/land-core.js`: a land's `look` may give its rock a colour (`look.rock`), as it could its grass and
  its bare ground. The rock picture keeps its light and shade; a land that gives none looks as it did.

By hand:
- Nothing.

## 2.42.0, 2026-12-25

Files: sha256 ef65dadd18178e2b66598936f5832aecda06d3fa325a198feec24bc35eed8b23

What changed:
- Amazing3D's self-run loop (`amazing3d/selfrun.mjs`) keeps one measure page for a whole run, starts Chrome only when
  something has to be measured, and looks once at two versions with the very same bytes (PZ-245). `measureWith`,
  `outlineOf` and `faceWith` are called as before.
- The studio's Author draws once a frame however many things changed, and frees the old model after the new one is
  drawn, so an edit no longer builds every shader again; a run of painted pictures no longer copies the whole model for each one
  (`amazing3d/studio/author.js`, `amazing3d/parts.mjs`).

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.42.0).

## 2.41.0, 2026-12-25

Files: sha256 12dfdd467fc65ce93e5a479a22b3c238567c7ea8cd2afb55b393a34ec903cfde

What changed:
- Amazing3D's cue book has a new effect, `firefly` (`amazing3d/cues-data.js`): one glow that swells, holds and dies
  slowly away, with `GLOW` and `glowAt()` for a game that draws its own.
- The cue player (`amazing3d/cues.js`) takes `lamp`, a dark point light the page already has, and lends it to an effect
  that lights what is near, one at a time. Without it the effect only glows. A new light would make every shader in the
  scene again, so the player never adds one. The studio's Sound and FX panel lends its own (`amazing3d/studio/sound.js`).
- The cue book's copy keeps its comments, so what each preset and check is for is read where it stands.

By hand:
- Nothing. To see the light in a game of your own, pass `lamp` to `createCuePlayer`.

## 2.40.0, 2026-12-25

Files: sha256 79ea8b5828b891bec9a0383be9d2f542953644fa04b5ea55dcc719c5dfff02cd

What changed:
- Machine damage in the studio. A piece whose library entry names a damage file (`files` and `damage`) opens with a
  Damage box: click a part to hit it, slide the whole machine or one part, drive it, replay the hit, mend it. New:
  `amazing3d/studio/damage.js` (the rules), `studio/damage-look.js` (the look, on the model's own textures) and
  `studio/damage-bench.js`. `amazing3d/STUDIO-GUIDE.md` and its help topics say how.
- **Make it breakable** in the same box: a machine with no damage file gets a draft from the bones that name its wheels,
  cogs, turrets and doors, works at once, and **Save damage file** keeps it for a person to correct.
- `amazing3d/damage-bake.mjs` and `damage-world.mjs` (new): draft a damage file from a model, work out how each part falls,
  and check it. They run in Node on your build machine with `amazing3d/engine/rapier3d.min.js.gz` (Rapier 0.21.0, Apache
  2.0, its licence beside it). The studio's page rules still refuse WebAssembly and no page loads it.

By hand:
- Nothing. A machine breaks apart once it has a damage file; every other piece opens as before.

## 2.39.0, 2026-12-25

Files: sha256 244ddc6542f3bebc1ca2caed7d8a412c20d07a82a9789c18af95154d6b1fe343

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit cbe236e (2.38.0 took them at 79d68c8): 1097 rules kept, 61
  left out because they name this project's own characters or places. New among them: a painted back is lit along its
  outline (L1247); more views make more shapes, not better ones, so far (L1233); a generated shape is finished by tool,
  a finish kept only when it earns its place and one that breaks off never costing the shape (L1234 to L1236); a fault
  in the tools is never blamed on the art (L1235); what was learned is used only where it wins on models it never saw,
  and the best of several rebuilds is kept (L1248, L1249). `amazing3d/rules.json`, `amazing3d/source.json`,
  `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js` are rebuilt; the moves stay where they were.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.39.0).

## 2.38.0, 2026-12-24

Files: sha256 7daf1d8b4e4d89a3a32935d29b5e03b981b8c59364e4fa9799f8ed32eea444d3

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit 79d68c8 (2.20.1 took them at 3eee044): 1090 rules kept, 61
  left out because they name this project's own characters or places. New among them: gates on the very file that ships
  for the eyes, the face, arm paint on clothes and a four-legged animal's back legs (S152 to S155, L1202 to L1206); the
  art's painted eyes cleared before paint (L1190); tail paint kept on the built tail (L1191, L1192); nothing a shape run
  leaves loose is built (L1193); a floating piece measured at the surface (L1200); a leg that is a mesh of its own is
  joined into the body (L1210); a failed check meets its known fix before a person sees it (L1220); the skin check finds
  the skin itself (L1221); every leg of a many-legged model is one skin with the body (L1222); a shape is made by one
  guarded tool with pinned, licence-clean parts, and the layover chooses its seed (L1230 to L1232); the face is held
  feature by feature (L1240); a rebuilt shape is measured against the real one in 3D, bent to all three views at once
  and begun from the closest approved model, with its settings proven on models nobody chose them on (L1241 to L1245); a
  picture paints only the skin it can see (L1246). `amazing3d/rules.json`, `amazing3d/source.json`,
  `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js` are rebuilt; the moves stay where they were.
- `ai/avalon.js` and `amazing3d/help/avalon.js` no longer link the owner's private plan page; its comment points to `docs/AVALON.md`.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.38.0).

## 2.37.0, 2026-12-23

Files: sha256 3b9cd14940580928bc79382f428e5a5c55ec62dea48aece3716d0e52ab21ef2b

What changed:
- `amazing3d/selfrun.mjs`: the recipe book takes recipes of models their owner approved (`approved`, never counted as a
  pass), counts a step repeated in a row once when it compares two chains, lends a family it does not know the recipes
  of its body plan, and names in a draft the flags that still hold the old model's own measurements. A draft also
  writes the recipe that makes its start when the book has one. `amazing3d/SELF-RUN.md` says how.
- `amazing3d/studio/amazing3d.css`: a style for the author's own cost column; nothing in the kit's studio uses it.
- `amazing3d/studio/brushes.js`, `studio/paint.js`, `sculpt.mjs` and `parts.mjs` (new): the Author's Brushes panel.
  Sculpt with grab, smooth and inflate, mirrored; paint and pick colours on the model; clear a painted eye; paint a
  model from its front, side and back art; keep a piece in a parts shelf and add it to another model.
- `amazing3d/project.mjs`: the edits `sculpt`, `paint` and `part`, up to 1,000 edits, and a project file that carries
  the pictures and parts it added. Undo no longer replays the whole journal.
- `admin/amazing3d-studio.mjs`: serves the two new modules. `amazing3d/STUDIO-GUIDE.md` and its help topics say how.

By hand:
- Nothing. A book or an Author project written by an earlier version reads as before.

## 2.36.1, 2026-12-23

Files: sha256 eed71653c456f799953536b6e9f49054ee9c4ce8ea633986268aeba2f36066f9

What changed:
- `bin/suite-env.mjs` `removeTree()`: a folder counts as removed only once it is still gone 250 ms later (`SETTLE_MS`);
  if a late writer brought it back (a browser's GPU cache or profile files on a loaded machine), it is removed again,
  within the same time limit. A suite that removed its profile at once could otherwise fail the clean-up rule (T-32)
  with a few small files written after the removal.

By hand:
- Nothing. Each removal now takes 250 ms longer.

## 2.36.0, 2026-12-23

Files: sha256 7eec66da66b2e0fb3a2c82c60ed8a94de5a31e121b6e264e28c1e31801d6497f

What changed:
- `bin/clean-code.mjs` (new rule D-13): the clean code check. Each source file opens with what it is for, a `Flow:`
  line and a `Works with:` line; each function and named constant has a comment of five words or more; no secrets, no
  person's name or ask history in code; no file over 1,500 lines and no comment line over 120 characters. It reads
  the project's `code-standard.json` (files left out, names to keep out, limits, an optional parser) and an optional
  per-file baseline that only shrinks. It checks the folder it is run from, or `--root <dir>`. The selftest runs it
  on a scratch repository.

By hand:
- Nothing for an upgrade. To adopt D-13: add a `code-standard.json` (it can be `{}`), run
  `node harness/bin/clean-code.mjs --write-baseline --first` once on old code (with `"baseline"` set to a file name),
  then add `node harness/bin/clean-code.mjs` to your precheck.

## 2.35.0, 2026-12-22

Files: sha256 6b37bb5c13727824892b663e63b4217e093ec03d2ee56dda5a6412ad2cc391de

What changed:
- `vr/`: a new should check, `eyes-agree`: both eyes see the same things as the head turns right, round and left, leans
  in 35 cm and crouches 50 cm. Each pose keeps one picture and `headset.js`'s `eyesAgree()` matches each eye's 32 by
  32 grid against the other's, slid up to 6 cells sideways; a cell no slide matches by more than a fifth of the
  screen's light is in one eye alone, and more than 4% of the view warns, naming the pose (a near plane cutting what
  the head came close to, culling made for one eye). The sample's new `one-eye-thing` fault proves it; the selftest
  now breaks the sample in 52 ways.

By hand:
- Nothing. A page that warns can say why in its `skip` entry while the cause is fixed.

## 2.33.0, 2026-12-22

Files: sha256 cb10eb8a8b61ca171e68301668e7e6321c3b9544f0a7b7789890f8393085b34e

What changed:
- `bin/suite-cost.mjs`: new `otherRuns()` and `ppidOf()`. `otherRuns()` names the other top-level runs on the machine
  (a `bin/precheck.mjs` process, or what a project's own runner matches), never this run, its parents, a run it started inside a
  suite, or the node under another runner's shell. Two full runs on one machine starve each other's pages and both go
  red: a run should wait while one is going. Rule P-47 says so; the selftest holds it.

By hand:
- Nothing for the kit's parts. A project's own runner should call `otherRuns()` before its first suite and wait while
  it names any (pass the runner's own command pattern as the fourth argument); a wait limit of a few hours keeps
  a stuck run from holding the next forever. The kit's `bin/precheck.mjs` does not call it yet.

## 2.32.0, 2026-12-21

Files: sha256 315bffd6746ae094e40fe8c3c723234146efa2741849aa1dca0ff3338dc9195e

What changed:
- `amazing3d/studio/studio.js` and `amazing3d/studio/amazing3d.js`: the page's file links (library, free shelf) sit in
  an inert `<template id="a3d-files">`, and a plain `querySelector` never looks inside one, so the links were never
  read. The core fell back to its default addresses, which hid it; the studio layer has no fallback, so the Versions
  and Fit to Art workspaces never found the open piece in the library and said every piece "is not a single model
  file". Both now read the template's content. Lesson PZ-192.
- Accessibility (found by the same walk, with axe-core): the menu bar's Search everything button is named by its own
  words (WCAG 2.5.3); the Author inspector and every scrolling 7-view prompt can be reached by keyboard (WCAG 2.1.1);
  Versions' "Made" mark has 6.3:1 contrast (it had 4.49:1).

By hand:
- Nothing. A page that hosts the studio keeps its links in the `<template id="a3d-files">` it already has.

## 2.31.0, 2026-12-17

Files: sha256 9117fe248acaa0f30d3886ff12fe9123046caf57208eb13f8372e88f6442abfd

What changed:
- `ai/local.mjs` and `ai/roles.mjs`: the `local` provider may set `"auth": "none"` for a model server with no login
  (Ollama's local server ignores any key). It is kept only at `127.x`, `localhost` or `::1`; on any other address it is
  refused, because anyone on that network could use the server. With it, no key is needed and no Authorization header
  is sent. W-21 and `ai/README.md` say so; the AI selftest holds it.

By hand:
- Nothing. To ask a local Ollama: `"local": { "model": "<its model>", "url": "http://127.0.0.1:11434", "auth": "none" }`.

## 2.30.0, 2026-12-17

Files: sha256 736aa424c9410fe71530816e5c16aad0d86d2aac956064e7cafe3f7e789863bf

What changed:
- New part `validation/`, the validation report: `validate.mjs` turns what a project's checks already wrote (the
  newest precheck in `.harness/runs.jsonl`, `s508-report/results.json`, the encryption scan when `crypto.config.json`
  exists, `validation-report/audit.json`) into `validation-report/report.json`, hashed with SHA-256: every test, what
  it tested, its outcome, risk and fix. `scoring.mjs` scores Security, Bugs and functionality and Section 508 and an
  overall score (the lowest); only passes count, an open Critical or High finding turns its area red, an approved
  exception that has not run out stops the red but never counts as a pass, and a leaked key, a way round sign-in or a
  failed installer signature can never be excepted. A selftest proves the rules and readers. New lesson P-51.

By hand:
- Nothing, until you want the report: add the suite and the `.gitignore` line in `UPGRADE.md`.

## 2.29.0, 2026-12-17

Files: sha256 7d6a2e2f4df1454de2009531a80d478cef2d8171c95afe3b63dff5f6e6afdb4b

What changed:
- `bin/proven-suites.mjs` keyValue reads package.json without its `engines` line as well as its scripts (P-4). The
  identity already holds the exact Node binary, so a bump of `engines.node` no longer throws away every kept pass
  and reruns the whole gate (one project's gate reran 371 of 371 suites, 109 minutes, for that one line).
  Every other package.json field still counts.

By hand:
- Nothing. The first gate after the upgrade keeps nothing once, because the chooser is itself a key file.

Rollback: put back 2.28.1's `bin/proven-suites.mjs` (the first gate after keeps nothing once, again).

## 2.28.1, 2026-12-16

Files: sha256 c2557707ef22d00f3ad4d3ec47a4cda09881ad743c78b2b484bccaa735ae7ad4

What changed:
- `crypto/crypto-scan.mjs`: the broken-cipher rule reads case, so the word `export` in code is no longer an EXPORT
  cipher (a DreamSuite scan fell from 404 findings to 19); an EXPORT, `EXP-`, RC4 or DES cipher string still blocks.
  A flag given where the folder goes prints the usage line instead of failing.
- `crypto/crypto-switch.mjs`: `state` answers `level-unknown` for a level the kit does not know, never Post-quantum.
- `start.mjs`: the Install the kit step is done only when every kit file is in `harness/`, not just the same version;
  a lost file leaves it to do and names the first one missing (installing again puts it back).
- The selftest holds all three.

By hand:
- Nothing.

## 2.28.0, 2026-12-16

Files: sha256 592ee54c0d6aeabd225f3b623b96b44ef8b29e1864b1fc6963c306c080bd6dda

What changed:
- New part `crypto/`, the encryption levels: `LEVELS.md` (Post-quantum, the default: TLS 1.3 with the hybrid key
  exchange X25519MLKEM768; Modern: TLS 1.3; Compatible: TLS 1.2 or 1.3 with AEAD and forward secrecy; all above a
  floor that refuses plaintext, TLS below 1.2, broken ciphers and hashes and turned-off certificate checks, with the
  platform limits said plainly and the sources), `crypto-scan.mjs` (reads code and settings, never runs them; a
  step-down per part with its reason; a waiver per line with its reason, never on the floor), `crypto-server.mjs`
  (four TLS handshakes to a live server, Node.js 24 or newer, prints who issued the certificate so an inspecting
  proxy shows), `crypto-switch.mjs` (state, level and scan as one line of JSON, for DreamSuite's Mission
  settings), `crypto.config.example.json` and a selftest of planted faults.

By hand:
- Nothing unless you add the suite (`UPGRADE.md`, version 2.28.0; `harness/crypto/README.md`).

## 2.27.0, 2026-12-16

Files: sha256 320d1a55fcb739931b81082c7af1d1904e3199eda5961d91635d882d7253ede3

What changed:
- New rule W-22 and done-list line 10: anything an agent did not write goes into a user's build only after the user
  has seen its license. That covers a web service, a package, a font, art, a sound or a model. The agent tells the
  user in plain words what the license allows and what it does not, and links the provider's own terms and pricing
  pages. The user chooses. The agent never reuses another product's key, account or setup, and records the choice, the
  terms and the credit. Example: a weather service whose free tier is for non-commercial use only. For what the
  build actually keeps, the agent offers to update the project's own license file, NOTICE and credits to match, and
  the user confirms.

By hand:
- If your pull request template copies the done list, add line 10. Nothing else to wire.

## 2.26.0, 2026-12-16

Files: sha256 d74c9dfe585f25f47001750e92a83083ffe51c78677e588cee7fb454efeb30ae

What changed:
- New `bin/hybrid-sig.mjs`: post-quantum hybrid signatures, Ed25519 and ML-DSA-65 (FIPS 204) together, both required
  (S-21). Key generation, sign and verify, signed JSON records, a trusted keys file, and `sign-manifest` /
  `verify-manifest` for a release folder. Node's own crypto, no package. Its envelope is shared with other tools that
  sign this way (empty ML-DSA context, the purpose inside the signed bytes).
- The precheck writes each run to `runs.jsonl` signed with the runner's key (`~/.harness/runner-signing.key`, or the
  file `HARNESS_SIGNING_KEY` names; suites never see the variable). `hybrid-sig.mjs setup-runner` makes the key and
  lists it in one step. `green-receipt.mjs --trusted <file>` then counts only runs signed by a listed runner key: an
  unsigned, edited or foreign-signed line is left out and said.
- New `templates/trusted-keys.example.json`. S-20 grows: a backup kept off the host is sealed with a post-quantum
  hybrid (X25519 and ML-KEM-768).
- The harness needs Node 24.8 or later. Rule S-21, 161 rules.

By hand:
- Use Node 24.8 or later. Signing stays off until you list a runner key (`UPGRADE.md`, version 2.26.0).

## 2.25.0, 2026-12-16

Files: sha256 5565bf9d7e63ac8508ceed4dcdf5126a3aad178a2a734db1fd3bf92e081ad569

What changed:
- The device review's core tier gains the Galaxy S23 Ultra in Samsung Internet, upright (384 x 824) and sideways
  (824 x 384), with a new `samsung` agent: Samsung Internet 24 and later sends one agent for every phone, the model
  hidden ("Android 10; K"), so a layout fits it by size, never by name. Core is 16 devices (was 14);
  `ADAPTIVE-FRAMEWORK.md` section 4 lists them. A client's phone that did not go full screen asked for it.
- Amazing3D's studio page runs edge to edge (`viewport-fit=cover`), so its full-view stage reaches past a phone's
  camera cutout as its safe-area rules already expected.

By hand:
- A suite that names its devices with `--devices` adds the two new ids itself (`UPGRADE.md`, version 2.25.0).

## 2.24.0, 2026-12-16

Files: sha256 ceeaef0e611c47624b5c92d834bd0f5d693c1810ce5b891f2be513f51c89dc06

What changed:
- New rule T-41 and `bin/sim-fingerprint.mjs`: a game's rules replay from a seed and a tape, and a change meant to keep
  play keeps its fingerprint.
  - `PAGE_DETERMINISM` is a page script to put before any game file. It seeds Math.random from `?seed=N` and makes
    Date.now and performance.now a clock that moves only by `window.__harnessSim.advance(ms)`. An engine that times
    tweens by Date.now then runs on the step clock too.
  - `tape(seed)` records moves with their step and keeps the newest under a size cap.
  - `replay(tape, rules)` plays a tape on the rules alone and gives the step and stack where they broke, or says they
    ran clean (look at the drawing). A tape that dropped its first moves says it cannot be replayed.
  - `fingerprint()` folds the deciding state into an FNV-1a digest.
  - `judgeGoldens(runs, goldens)` passes only when each seed ran twice to the saved digest.
  - `mulberry32` and `fnv1a` are the parts underneath.

By hand:
- Nothing to wire. For a game whose rules are welded to its engine, write a headless page with `PAGE_DETERMINISM`,
  step the engine yourself on a fixed delta, fold the state each second of play, run each seed twice and judge against
  saved goldens. For a game with pure rules, have its page error report carry `tape(seed).data` and replay it with
  `replay`.

## 2.23.0, 2026-12-16

Files: sha256 3067e9188e1f29bddf52523b1c54c301cb1bf1341728b3d933a07e545a755324

What changed:
- The Section 508 gate's later phases. The fix loop (`s508-loop.mjs`): `fix-contract.md` gives the AI the mechanical
  fixes and keeps judgment (words, colours, media, two failed fix runs) for a person, `--only-failed` runs again just
  what failed, a fixed fault proposes a pre-check row a person approves, `s508-lint.mjs` checks approved rows in
  changed files, and `tick` records the manual list per build with who and when. `s508-badge.mjs` and the `badge`
  command make one of ten SVG badges only from a passing run whose build has all seven manual items ticked, carrying
  the run id and SHA-256. `addons/` is the Helpful tier's offline drop-in (text size, high contrast, pause all motion,
  reading ruler, narration levels), checked by the selftest on the gate itself; the keyboard walk counts a named radio
  group as one Tab stop, as browsers do. `s508-switch.mjs` turns the gate on or off for a project (off keeps every
  file), ticks and makes badges, and gives a screen the latest run, fix loop, manual list and badges as JSON, never
  running the project's code; each run also writes `loop.json`. Still off until a project turns it on.

By hand:
- Nothing (`UPGRADE.md`, version 2.23.0).

## 2.22.0, 2026-12-16

Files: sha256 b4fac42964c459da03aa6e616f459b69359be14e63a9046111e2dc1bf8390eb0

What changed:
- New optional part `section508/`, the Section 508 gate: `RULES.md` (Required, Optional and Helpful tiers, each rule
  with its WCAG success criterion, the honest limits and the manual list), `s508-run.mjs` (every listed screen at a
  desktop and a phone size: axe-core with the WCAG 2.0 A and AA tags, a Tab walk for reach, traps and visible focus,
  motion past 5 seconds under reduced motion, captions on video; 2.1 and 2.2 rules, reflow at 320 px and reduced
  motion when asked for), `s508-report.mjs` (`report.html` for screen and print, `report.md` as a fix list,
  `acr-draft.md` in VPAT 2.5 508 edition terms, every run with a run id and a SHA-256 of its findings), a selftest of
  planted faults and a clean page, and the device walk's `browser-guard.mjs`. Off until a project turns it on. It
  says "tested against", never "certified".

By hand:
- Nothing unless you turn it on (`UPGRADE.md`, version 2.22.0; `harness/section508/README.md`).

## 2.21.2, 2026-12-16

Files: sha256 f4091329d283a426e2eb51352dace86f1fefcdc5c6ef94e0ea2fde9654840f1d

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit 3eee044 (2.18.0 took them at ba8bc3b): 1035 rules kept, 61
  left out because they name this project's own characters or places. New among them: the core rule that base bodies
  wear swimwear, a bikini for females and swim trunks for males (L1172); a base body fitted to the art before its
  clothes (L1180); worn pieces and the skin under them (L1166 to L1168, L1181, L1183, L1184); a fitted limb's direction
  (L1182); a hole a pose shows (L1171); thinned faces and Phone cuts (L1169, L1170); slider values (L1165).
  `amazing3d/rules.json`, `amazing3d/source.json`, `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js`
  are rebuilt; the moves stay where they were.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.21.2).

## 2.21.1, 2026-12-16

Files: sha256 3fecc8bd23942fa24324b22c6d3fefef2b31c44a699bb24638bdeafb1878d98a

What changed:
- `bin/green-receipt.mjs` (P-36): the red line for a flaky suite with no pass under load names the project's stress
  command, given as `--stress-how "<command>"` (or `stressHow` to `judgeReceipt`), and says that it keeps a pass under
  the same load when nothing the suite read changed, while a run of named suites keeps nothing. It said only "run the
  preflight for it with --stress", and a carrier ran a named stress run of nine suites twice, 42 minutes each, when the
  keeping stress pass would have kept six of them in seconds after a three-file commit.

By hand:
- Pass `--stress-how` with your project's command for the flaky stress pass where you call the receipt.

## 2.21.0, 2026-12-16

Files: sha256 c74a29a06e3e01a5219238565d42c020e49e106585a526d6d5bfe8705c46033f

What changed:
- T-1 grows: `bin/game-time-wait.mjs` is new. `waitGameTime(read, { budgetMs, wallCapMs, stallMs, until })` waits in
  a live game's own time and returns `{ ended, gameMs, frames, wallMs, fps, words }`. It ends `done` when `until`
  sees the state, `budget` when the game's time ran out, `wall` when the wall cap ran out (4x the budget unless set)
  and `stall` when the game's clock stood still (30 s unless set). A reading that throws counts as no progress and is
  named. A clock that steps back (a scene restart) carries on. `PAGE_CLOCK` (or `pageClock(stepCapMs)`) is a page
  script that keeps such a clock from drawn frames, each step capped like an engine's, for a game with no clock of its
  own to read. Three checks of one project failed only under load for the want of it, in four fixes: a wave budget in wall seconds,
  a battle report read before the battle ended, and a fixed wait for an animation.
- `bin/fixed-wait-scan.mjs` also names a fixed sleep a branch adds next to an animation: a call that starts one
  (`.animate(`, `tweens.add(`, `clipAction(`, `playAnim`) or the word in the lines or the comment around the sleep.
  Still the branch's diff only; old sleeps are left to their own fixes.

By hand:
- Nothing to wire: `fixed-wait-scan` is already in your pre-label chain (2.13.0). A check that waits for a game moves
  onto `waitGameTime` when it is next fixed; give it the engine's own scene time when the game has one.

## 2.20.1, 2026-12-16

Files: sha256 28bd068a5027bc8c3b955ad61568efb10fa7885d6092e409e61e1645900b9e6a

What changed:
- Core rule for art requests (the owner, 2026-12-15): the Amazing3D clothes-off (base body) prompts now ask for swimwear, a plain, modest sporty
  bikini for a female character and plain swim trunks for a male one, in `amazing3d/studio/viewset.js`,
  `amazing3d/STUDIO-GUIDE.md` and the help pack. A clothed side view the image model refused every time came back
  first try as a swimwear base body (Rig Kit L1172).

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.20.1).

## 2.20.0, 2026-12-16

Files: sha256 9b494128963ab48bdc900398004d6dfe6f3615d0a96e8575c96631fd20a6e89c

What changed:
- R-16 grows: the host's memory is acted on while jobs run, not only checked when a run starts. `bin/mem-act.mjs` is
  new:
  - `memoryLevel` and `planActions` decide each reading's steps. At `alert` (85%) the guests' clean page cache is
    dropped, at most once every 5 minutes. At `pause` (90%) the lowest-priority registered job is paused with its whole
    group. At `stop` (95%) a paused job is ended first, then the lowest running one, then a stress run, last and
    gracefully. Under `resume` (80%) one paused job goes on per reading.
  - `GUEST_JOBS` is the guest's side, run as root: `list`, `drop`, `pause`, `stop`, `resume`. It acts only on a pid
    whose registration still holds: the same start time, a file owned by the process's own user, never root.
  - `registerJob` writes the registration.
- `bin/mem-cap.mjs --pause-ok [--prio 0-8] [--name]` registers the job, runs it in a process group of its own, and
  passes Ctrl+C and SIGTERM on to that group.

By hand:
- Have the host's watcher call `planActions` on each reading and run the verbs it returns in each running guest,
  as root, with the script on stdin. Then start long non-check jobs with `mem-cap --pause-ok`. A gate job never
  registers. `HARNESS_HOST_ACT=0` is the rollback, if your watcher honours it.

## 2.19.3, 2026-12-16

Files: sha256 288cb0431ca6d330adf10a4bdce2075ce80737103ac4442e5ed1786446346ef1

What changed:
- The launcher watchdog (`bin/browser-guard.mjs`, `adaptive/browser-guard.mjs`, T-32) waits 2 s after its launcher is
  gone, then stops only what still lives. Before, it judged its last one-second snapshot at once. A helper that ends
  as its browser closes was then stopped and written down as an orphan, and the suite went red although every check
  in it passed. Seen once: the two `cat` lines of Chrome's own `google-chrome` wrapper script, 20 ms after the
  launcher exited. A browser left running is still stopped and still fails the suite. `guardLauncher({ grace })` sets
  the wait.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.19.3). A project that keeps its own copy of the guard
  copies the new file over it, byte for byte.

## 2.19.2, 2026-12-15

Files: sha256 75b8dc429869aeda557cc16113f7817b2d26d4c3e3efe14f6d1a317e88477ddb

What changed:
- `vr/chrome.mjs` starts Chrome with `--disable-component-update`. Without it, each browser a check starts called
  Google's component updater (redirector.gvt1.com), which a locked-down network refuses and logs, and which no check
  needs.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.19.2).

## 2.19.1, 2026-12-15

Files: sha256 141b5787fa704a7b3243d7ce63b11a016453de596357072f952ae594498c2f8e

What changed:
- The selftest's T-32 case gives its launcher a temp folder of its own (`TMPDIR`, `TMP` and `TEMP` set to the case's
  folder), so the watchdog's `harness-orphans.log` lands there and goes with the case's clean-up. Run as a suite under
  a runner that gives each suite its own temp folder and fails a suite that leaves anything (CI-152, CI-155), the case
  left that log behind and turned the suite red. Only `selftest/run.mjs` changed.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.19.1).

## 2.19.0, 2026-12-15

Files: sha256 910d7709456928fadd5ddded269ff9a93475c4eab518fbd1f2d03751c02fe5f4

What changed:
- The Reactor's **hard stops** (`bin/reactor.mjs`, Reactive Harness Engineering phase 3, conceived by Michael Frenchik):
  `shadow({ enforce: [row ids] })` and `reactor.mjs shadow --enforce id,id` fail the precheck step when a REFUSE row the
  owner named fires, and print each with its words. Every run is still recorded. A run that was skipped (past its cap, a
  git fault) stops nothing: the engine fails open on its own faults. With no `--enforce` it behaves as before.
- `REACTOR.md` phase 3 says how a row becomes a hard stop: after the shadow, by name, one line to take it back.

By hand:
- Nothing to stay as you are. To make a row a hard stop, add `--enforce <row id>` to the precheck's shadow step (or pass
  `enforce` from your own wrapper) once the shadow shows it never fired wrongly.

## 2.18.0, 2026-12-15

Files: sha256 6cfef36e536c18898f7cac3c0ea946ccb668ef972223a88cac9431e728f00ce5

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit ba8bc3b (2.12.0 took them at c58d714): 1022 rules kept, 61
  left out because they name this project's own characters or places. New among them: a model goes out as one checked
  package (L1111); the head is measured against the art before any face work (L1120); the face's own edges are checked
  with the hair hidden (L1130); bones added by menu or words (L1150); rigging a model with no art views (L1151); face
  points and painted weights (L1152); shape guides (L1153); game-ready under budget with the head kept (L1154); a
  drawing to a solid (L1155); a finished head's paint baked back (L1160); mirrored bones that move no skin (L1161); a
  moved part's paint (L1162); a body's skin closed before the rig (L1163). `amazing3d/rules.json`,
  `amazing3d/source.json`, `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js` are rebuilt; the moves stay
  where they were.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.18.0).

## 2.17.4, 2026-12-15

Files: sha256 e9f88c319e49e9445cd336744c2422ac39fe8152fc7e24069c7b5facaa0492ea

What changed:
- A run reads the host before it starts (R-16). Several Linux guests of one VM share its memory, and the VM shares
  the host's commit limit, so a job in any guest can take every guest down at once; inside a guest, its own free
  memory and disk say nothing about the host. New pure parts in `bin/housekeep.mjs`: `commitVerdict` (refuses at or
  over a ceiling of the host's commit limit, naming the biggest committers; no reading, or an old one, is said and
  not refused), `guestMount` and `hostFloors` (the host drives' floors, seen through `/mnt/<drive>`),
  `guestDiskDrives` and `uncoveredDrives` (the drives that hold a guest disk or its swap but have no floor). New
  `bin/mem-cap.mjs --gb <GB> -- <command>`: work that is not a check runs under a memory cap (a systemd scope with
  no swap, else an address-space limit), so a runaway ask fails alone. On the proving ground an 18 GB ask in a
  neighbour guest took the CI guest down mid-run.

By hand:
- Nothing to do for the pure parts. To use them, a host-side task writes the host's reading where the guest can read
  it, and the precheck calls `commitVerdict` and `hostFloors` before its first suite (the proving ground's wiring is
  listed in SOURCES.md; the kit precheck's own call is owed). Run other work in a shared VM under `bin/mem-cap.mjs`.

## 2.17.3, 2026-12-15

Files: sha256 65057b3f590affc18b3dec68c616e0d8c243ee7cef303bf75e3ac7c1b538fd1b

What changed:
- Nothing a suite starts outlives its launcher (T-32). New `bin/browser-guard.mjs` (a copy ships in `adaptive/`;
  `bin/suite-env.mjs`, `playtest/engine.mjs`, `vr/chrome.mjs` and the adaptive runner import it). On Linux its first
  import starts one small watchdog beside the process that imported it, through a step that exits at once, so the watchdog is never
  that process's child (a launcher with a child never reads as stuck in its exit) and sits outside its group and its
  pipes. Once a second it notes the launcher's descendants (pid and start time); when the launcher is gone it stops
  the ones it noted that still live (SIGTERM, then SIGKILL after 3 s), writes them to `harness-orphans.log` in the
  temp folder, and exits. It never stops a process the launcher did not start, and it ends after 24 hours at most.
  On the proving ground an orphaned headless browser from a page-weight run held 11 of 28 threads for hours.

By hand:
- Nothing to do. To turn it off (the rollback), set `HARNESS_ORPHAN_GUARD=0` for the runs.

## 2.17.2, 2026-12-15

Files: sha256 54414054d1e9a6f937365f2ed61ef00f5b98ef5f2db01655df254f3cab83cccb

What changed:
- An idle wait names what holds the cores (T-37). `waitIdle` takes `who`, and `bin/suite-cost.mjs` gains `otherWork()`
  and `otherWorkText()`: the processes outside the run's own tree that used the most CPU over a sample, busiest first,
  with their cores and command line (Linux; none elsewhere). The precheck passes it for a needs-idle suite, so the
  wait's first line and its give-up line say what held the machine. A stress run on the proving ground lost 30 minutes
  to about 11 cores of other work (an orphaned headless browser's GPU process) that no log named. Nothing about when a
  suite runs changed: the need, the wait and its limit are as before.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.17.2).

## 2.17.1, 2026-12-14

Files: sha256 db00097ffea29cb6bcda597f6146d604703c3bae8b67e0adc805183f6730f6be

What changed:
- The selftest passes on Windows (CI-434). DreamSuite's setup proof, the kit's selftest run in a fresh project, failed
  6 of 538 on Windows: five clean-up (housekeep) cases built their fake folders with `/` while the clean-up joins paths
  with `path.join`, which writes `\` there, and the lanes case cloned with the machine's `core.autocrlf` (Git for
  Windows turns it on), so the clone held converted line endings and the precheck's checkout byte check refused it, as
  it should. The fake folders are now keyed the way the clean-up joins them, and the lanes clone keeps the committed
  bytes (`core.autocrlf=false`). Only `selftest/housekeep.mjs` and `selftest/run.mjs` changed; nothing the clean-up or
  the precheck does changed. On a clean Windows machine (GitHub's windows-latest) the selftest now reads 538 passed,
  0 failed, from the kit folder and from a project set up by DreamSuite.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.17.1).

## 2.17.0, 2026-12-14

Files: sha256 f88bf92000c89612282a95c47fda589210aacf1e8003dfd3de299b03c6a31320

What changed:
- Amazing3D's studio (`amazing3d/studio/amazing3d.js`, `index.html`, `amazing3d.css`, `appbar.js`): a **3MF** download
  (the 3MF Consortium's core format, made in the browser: one object a part with its colour, millimetres, standing on
  the plate; File, Export, 3MF too), a **part picker** in the inspector (every part listed, one picked from the list or
  clicked in the view, boxed, shown alone, downloaded on its own as OBJ, STL or 3MF) and **Shape guide and game-ready**
  (a Rig Kit guide file read on this machine, drawn over the piece and the piece measured against it, and the Rig Kit
  commands for the guide, the game-ready PC and phone versions and a drawing to 3D: Character Rig Kit PRs 73 to 75,
  L1153 to L1155). `help-pack.js` and `amazing3d/STUDIO-GUIDE.md` (a new Parts topic) are rebuilt.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.17.0). The commands need Character Rig Kit at ef4830a
  or later.

## 2.16.0, 2026-12-14

Files: sha256 5d2816fa58e93b74a8c0e837529ac7377d49460682e5d6e97d6c26a777e73ac7

What changed:
- Amazing3D's **Rig** workspace (`amazing3d/studio/rig.js`) has eight steps. The new **Face points** step picks a painted
  eye, a brow, the nose, the mouth's corners or an ear of skin on the model (an ear by its root and its tip), or skips a
  part the model has not. **Skin weights** has a brush that paints the picked bone on or takes it away, shown at once
  with every point's weights kept to a total of one. **Moves** has a **Size** slider (the model drawn 50% to 150%, and
  the height the Rig Kit stands it at). **Copy the picks** gives the file the Rig Kit's `tools/rigpicks.py` reads, and
  the commands add `tools/meshblend.py` (a model with no art views wears its own look into the rig), `rigpicks.py`,
  `rig/skel.py --face` and `rig/paintweights.py` (Character Rig Kit PR 72, L1151 and L1152). The stage gives the
  workspace its camera, canvas and view turning (`amazing3d/studio/amazing3d.js`); `help-pack.js` and
  `amazing3d/STUDIO-GUIDE.md` (the Rig topic) are rebuilt.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.16.0). The Rig Kit steps need Character Rig Kit at
  445b581 or later.

## 2.15.0, 2026-12-14

Files: sha256 ceb9082255e3d4aeca832a0c1437170302de2c7ac6a020057c5cea7e1bceb666

What changed:
- Amazing3D's studio has a **Rig** workspace (`amazing3d/studio/rig.js`): the open piece's skeleton drawn over the
  model (it follows every move), the mirror check the Rig Kit's `tools/addbones.py` makes (a left and right pair more
  than 3% of the height off its mirror is marked red), bones added from a menu or from plain words read with the Rig
  Kit's own fixed word list (no AI; every word not understood is said back), a gold preview of them by the body's
  proportions, the fingers on each hand, a skin weights view (each point coloured by its bone, or one bone's own
  weights, and the points no bone moves counted), the walk's stride and a timeline of the move playing. Each step
  gives the Rig Kit command for your build machine (`tools/meshprep.py`, `tools/joints.py`, `tools/addbones.py`,
  `rig/hands.py`, `rig/skel.py`). `amazing3d/studio/studio.js`, `studio.css`, `appbar.js`, `amazing3d.js`,
  `index.html`, `help-pack.js`, `amazing3d/help-pack.mjs` and `amazing3d/STUDIO-GUIDE.md` (the new Rig topic) are
  rebuilt.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.15.0).

## 2.14.0, 2026-12-14

Files: sha256 fb7e0c8b6528a00af3526a4b85917523d0d5288d6fd777b7a2ff9423f79b8f2d

What changed:
- `runner/wsl-runner-setup.sh`: a self-hosted runner inside a WSL distro of its own on a Windows PC, ported from the
  home project's Tower runner (its `tools/tower-runner-setup.sh`): systemd on, the Windows drives root's only, interop
  off, the clock left to WSL, GitHub's runner app checked against its hash before unpacking, its own user with no sudo,
  a systemd service and a weekly tidy. The registration token is read from standard input (typed hidden or piped in by
  a program such as DreamSuite) and reaches GitHub's `config.sh` through `ACTIONS_RUNNER_INPUT_TOKEN`, never its
  command line. For private repositories only.
- `runner/RUNNER.md`: "A runner on your Windows PC (WSL)", from importing Canonical's checked image to
  `HARNESS_RUNNER=own`.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.14.0).

## 2.13.2, 2026-12-14

Files: sha256 ae30431b77d31d71191fda862960e99cfe9ee72a714e3502bff796f15ae587ec

What changed:
- The device review's manual (`adaptive/ADAPTIVE-FRAMEWORK.md`) gives the selftest's count as 25, the number 2.12.1's
  three new root and folder page cases made it; it still said 22. No code changes.

By hand:
- Nothing: reinstall or upgrade the kit as usual.

## 2.13.1, 2026-12-14

Files: sha256 6356b1159506a0fc8ea132a36408b4b4325cba219a0f7ec3c8d896721bef771c

What changed:
- Ask the harness loads its Avalon engine in a project whose package.json says `"type": "module"` (`bin/harness-ask.mjs`,
  P-50). Node loaded `ai/avalon.js` there as a module with no exports, so `harness:ask` gave nothing and the kit
  selftest (the setup's proof step) threw "Avalon.build is not a function" before its first result. The engine is now
  run in a fresh context when it comes back empty. The selftest checks a `"type": "module"` project. Rule P-50, 159 rules.

By hand:
- Nothing: reinstall or upgrade the kit as usual. Roll back by restoring `bin/harness-ask.mjs`.

## 2.13.0, 2026-12-14

Files: sha256 9189212bf151ac2ca2752d57b84aeb738751ee7031373f3a21d5ae2941425cd9

What changed:
- A stopped run keeps every suite it finished, and stops at once (LESSONS.md P-46): a stop halts the running suites
  (each a stop from outside, neither a pass nor a fail), a suite waiting for idle cores stops waiting, and
  `bin/precheck.mjs` writes `partial-<ref>.json` after each suite ends; the next sending run logs and sends a leftover
  once (`haltSuites`, `partialOf`, `adoptPartials`).
- A local run on the gate's machine gives way to the gate and to heavy jobs (P-47): `bin/suite-cost.mjs` gains
  `watchGate` (a gate job looked for every 30 s for the whole run), `stressBlocked` (a gate job, a heavy job from the
  project's list, memory under `HARNESS_STRESS_MEM_FLOOR_MB`, 4096 by default), `gateJobs`, `heavyJobs`,
  `memAvailableMB`, `procCmdlines`, and `waitIdle({ stopped })`.
- `bin/fixed-wait-scan.mjs` (T-1 extended): a branch adds no fixed sleep within three lines after a resize or a
  navigation; it reads the diff only.
- New rules P-48 (a carrier stacked on another merges its base each time the base's lessons change), P-49 (a run says
  its own end, never through the session watching it) and T-40 (a check that needs a page's frames to move on is a
  needs-idle suite). Each new rule names its public RHE rule (T-2, P-13, P-14, P-17, P-19); the kit's own ids differ.
  157 rules.

By hand:
- Add `node harness/bin/fixed-wait-scan.mjs --base origin/main` to the pre-label chain. A project with a stress mode
  calls `stressBlocked` before it and `watchGate` during it (`UPGRADE.md`, version 2.13.0).

## 2.12.1, 2026-12-13

Files: sha256 a2ca9420ba9e47f922033ed60b18394feb3d625ffc5fe4a162cc82f37fe79b76

What changed:
- The device review's own server serves a folder's index.html once (`adaptive/adaptive-run.mjs`, P-45). The site root
  "/" became index.html/index.html and answered 404, so a project whose screens start at "/" (the setup's own default
  `adaptive.config.mjs`) failed every device on its first review. The selftest now asks for "/", a folder with and
  without its slash, and a missing page. Rule P-45, 153 rules.
- The gate template installs the browser the device review needs (`templates/harness.yml`, step "Browser for the
  device review"): `npm ci` installs Playwright but not Chromium, so `check:devices` failed on the gate with
  "Executable doesn't exist". It runs only when package.json has `check:devices` and Playwright is installed.

By hand:
- Projects set up before this version: copy the new step from `templates/harness.yml` into
  `.github/workflows/harness.yml`, after "Install the project's packages" (UPGRADE.md). Roll back by restoring the two
  files.

## 2.12.0, 2026-12-13

Files: sha256 2cb4c83e0a61ad301e9f10ae38eaf2ff3e490ba043642d054b5698e6926fac86

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit c58d714 (2.2.0 took them at 505d56e): 1009 rules kept, 61
  left out because they name this project's own characters or places. New among them: an outline score never proves a
  face, so a face is checked close up against the art (L1109), and a face is checked in every view and in clay, and a
  model whose triangles share no vertices fails (L1110, standard S127). `amazing3d/rules.json`, `amazing3d/source.json`,
  `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js` are rebuilt; the moves stay where they were.
- `INSTALL.md` section 6, step 8: a newer Amazing3D than the kit carries comes from the public Amazing3D repository by
  signed tag.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.12.0).

## 2.11.0, 2026-12-13

Files: sha256 fdc5ecdc407cc78e6fafbac5c429abe19517cbc28bce95bce08b36531e965a61

What changed:
- Carriers (`bin/carrier.mjs`, `npm run harness:carrier`, LESSONS.md P-43): `plan <pull requests in order>` trial
  merges each onto the default branch in memory, finds the stacks and the files more than one changes, and lays out
  the carriers the rules allow (up to `carrier.batchMax`, 5), each with its next name (Carrier A, B ... Z, AA, AB), and
  each pull request that must go alone with its reason; `verify <carrier> <pull requests>` says TIGHT or LOOSE before
  a label; `name` gives the next carrier's name. It reads git only and pushes nothing.
- The five measures (`console/value.mjs`, LESSONS.md P-44): efficiency, speed to release, accuracy, quality and
  security from the console's runs, this week against last, each ok, watch or act, and a measure bought with another
  named. New settings in harness.config.json: `carrier` and `value` (both optional, checked by `bin/config.mjs`).
- 152 rules (P-43, P-44).

By hand:
- Optional: add `"carrier": { "batchMax": 5, "settledOnce": ["CHANGELOG.md"] }` and `"value": { "targets": { ... } }`
  to harness.config.json; left out, the starting values hold. Add the script `"harness:carrier": "node
  harness/bin/carrier.mjs"` to package.json (the installer adds it to a new install). Roll back by restoring the
  previous kit; nothing else reads the new files.

## 2.10.5, 2026-12-13

Files: sha256 cfd170e1d8edb32ec8d54602a0766e9085eea2156a33156b5a07a34540ee82ae

What changed:
- A precheck whose picked suites have recent passes made under another identity (another Node, Chrome or key file)
  says so once, naming the parts that differ and for how many suites (`keepLost` in `bin/precheck.mjs`, LESSONS.md
  P-4). It keeps and drops nothing; before, it ran them all and said nothing about why.

By hand:
- Nothing. Roll back by restoring the previous `bin/precheck.mjs`.

## 2.10.4, 2026-12-13

Files: sha256 d7a67e07ede5a8284df0f24a058f9cffa71d5b37a7cac9777dc8b3b77a96ee8f

What changed:
- The mid-run idle watch's own-work meter keeps a process that left the run's tree (`bin/suite-cost.mjs` `ownMeter`,
  T-37). Reading the tree afresh each sample, a browser closing a page left its GPU and renderer processes to init for a
  moment, the run's own total fell by their whole CPU time, and that window read every busy core as other work: a VR
  suite under a stress pass was recorded as not proven on a machine with nothing else on it. Now a process once in
  the tree stays the run's own while it lives (pid and start time, so a reused pid is never taken for it), each
  sample adds only what each process used since the last, and a reaped child is counted once. `parseStat` also
  returns `start`. `ownTicks` stays for a one-off read.

By hand:
- Nothing to set. Roll back by restoring the previous `bin/suite-cost.mjs`.

## 2.10.3, 2026-12-13

Files: sha256 a23d9bf2b200834db97da38648abc5a4ae65d57d9bba49c6788f049243f58b71

What changed:
- Under a stress run's load a VR page's frame time over budget is measured, not judged (`vr/run.mjs`, LESSONS.md
  T-37): the runner that started busy processes beside the suite sets `HARNESS_STRESS_LOAD` to their count, and the
  frame-time check then records status `load` (printed, counted in the summary as `underLoad`, never a fail). It must
  pass on the quiet run of the same commit. Draw calls and triangles are judged as always, and a CI job
  (`GITHUB_ACTIONS=true`) never takes the load, so the gate always judges frame time.

By hand:
- If your precheck has a stress mode, set `HARNESS_STRESS_LOAD` in each suite's environment to the busy processes
  beside it (empty otherwise), and keep a quiet pass of the same commit in your receipt. Roll back by restoring the
  previous `vr/run.mjs`.

## 2.10.2, 2026-12-13

Files: sha256 b507d7f0b1880c639480ed2d34686df15e70ba1eb3bbe364ecc9d7bcc9c513f0

What changed:
- The mid-run watch beside a needs-idle suite (`watchIdle` in `bin/suite-cost.mjs`, LESSONS.md T-37) counts as other
  work only what is busy outside the run's own process tree (`ownTicks`, from /proc on Linux): the suite itself and the
  stress load beside it never count. Before, a VR suite's own renderer beside its stress read as other work, so a real
  frame-time fail was run again and recorded as not proven. Off Linux it reads idle cores alone, as before.

By hand:
- Nothing. Roll back by restoring the previous `bin/suite-cost.mjs`.

## 2.10.1, 2026-12-13

Files: sha256 a9959191cc2b31a563d627b65835f6b9d34ec70af76eca243473549b1c984f9a

What changed:
- The green receipt counts a flaky suite's kept row in a load run on the tree as a pass under load
  (`bin/green-receipt.mjs`, LESSONS.md P-36): a pass made under the same load with every file it read unchanged, kept as
  a plain pass is. A kept row in a plain run still does not count.

By hand:
- Nothing. Roll back by restoring the previous `bin/green-receipt.mjs`.

## 2.10.0, 2026-12-12

Files: sha256 a2aebbd130e601cfcff89e71bbdd96833bcac3c1e068dc6e4ffff58889ec2b1c

What changed:
- The Flow log (`console/flow.mjs`, LESSONS.md P-42): the harness measures its own checks and corrects what it safely
  can. From the console's runs it keeps a record of each flaky suite, each suite the precheck let through, each red on
  the default branch, each run that went quiet and each machine fault, with what it did, when, and the failure share
  before and after. A suite the precheck let through runs in every precheck for 14 days (`GET /api/harness/flow`,
  read by `bin/precheck.mjs`, never kept from an older pass); a flaky suite is cleared after 10 passes on 3 trees and
  reopened if it flips again. It never skips or loosens a check on its own. The console shows it as a card with its
  meters, and What needs you names a correction that did not hold. Rule P-42, 150 rules.

By hand:
- Nothing to set. Roll back by keeping 2.9.0; nothing is stored, so nothing to migrate.

## 2.9.0, 2026-12-12

Files: sha256 967b4841b9b96052e60fc9959abace13a773f82a61ff48990bf7d9b2390b841b

What changed:
- The precheck runs suites side by side, as the gate does (`bin/precheck.mjs`, LESSONS.md P-41): up to 4 at once on a
  machine of 16 threads or more, each lane in its own worktree of the commit beside the checkout, heavy suites by
  machine slot, a needs-idle suite alone, rows in the picked order, each suite's output in its log. `--lanes=N` or
  `HARNESS_LANES` sets the count; a checkout with uncommitted work runs one lane. The live file's `running` names every
  suite running now Rule P-41, 149 rules.

By hand:
- Nothing to set. Suites must already be safe side by side (P-33). Roll back with `HARNESS_LANES=1`.

## 2.8.0, 2026-12-12

Files: sha256 9778d6958594f52c63222e3c9484f0f352812f2f9678e6c8934204b127a13db7

What changed:
- Amazing3D's self-run loop keeps a recipe book (`amazing3d/selfrun.mjs`): every build that passes is learned as a whole
  recipe with its winning settings, `--learn` takes a recipe built by hand, a chain of steps two models of a family
  passed with is promoted, and `--draft` writes a new model's recipe from its family's best with its own id, views and
  start and a list of the files it must make of its own. Rig kit `kit` steps (recipe.py L1072) are tuned by their own
  name, and a kit step that runs `tools/layover.py` is the build's layover.
- `adaptive/ADAPTIVE-FRAMEWORK.md` takes this project's PH-19 and PH-20 safe-area rows and the Gate Deckbuilder
  section in its place above the sign-off (synced by `tools/kit-adaptive.mjs`, carrier AH).

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.8.0).
## 2.7.0, 2026-12-12

Files: sha256 cf20a742e785444265f869face55e95ca42a2261dd4f25e0534749e83acad442

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit c4a1a66 (2.2.0 took them at 505d56e): 984 rules kept, 61
  left out because they name this project's own characters or places. New among them: several shape runs are scored
  against the art and only the best are shown (L1066, `shapepick.py`); an arm a shape model fused to the hips swings
  free of them (L1067); a partial redo takes out one region and moves nothing else (L1068, `regionredo.py`); a cap is
  built round from the art, not trimmed out of a shape model (L1069); any model is stood in the kit's frame before it
  is rigged, and turned there, never mirrored (L1070, L1073); a finer head run is joined to a body run by wrapping
  (L1074); a shape fitted to the art runs through the carve's own tools (L1075); long hair swings, lags and settles on
  bone chains (L1076); a hairline is fine hair growing, with pale roots and fanned ends (L1077).
  `amazing3d/rules.json`, `amazing3d/source.json`, `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js`
  are rebuilt; the moves stay at 186a8e3.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.7.0).
## 2.6.1, 2026-12-12

Files: sha256 91a55cea95c0531782e49cf5ffe1f4c280689f3bcac4533a5f29563c469ca035

What changed:
- `bin/suite-cost.mjs` (T-37): `waitIdle` takes `strict: true`, which past its wait gives up instead of running anyway;
  `strictNeed(load)` is the idle cores to wait for when the run adds `load` busy processes itself (idleNeed + load);
  `watchIdle({ floor: busyFloor(load) })` samples idle cores while a suite runs and says when other work arrived
  mid-run (two low samples in a row). A precheck uses them so a suite that times its own work never runs on a busy
  machine, and a fail while a gate job took the machine is run once more instead of counted.

By hand:
- A precheck with needs-idle suites: wait with `strict: true` and `need: strictNeed(load)`, record a suite that could not
  start as not run (red), run `watchIdle` beside it, and run a fail once more when the watch saw other work. To roll
  back, drop `strict` and the watch.

## 2.6.0, 2026-12-12

Files: sha256 a3cf4a9f9f6465f962fff7ca653a449159106eb57bf332c78d8a042a935b1d4f

What changed:
- The precheck writes a live file, `.harness/live.json`, as each suite starts and ends and once the run is over: the
  run's reference, kind, branch, commit, estimate, the suite running now, and every picked suite's state (waiting,
  running, pass, fail, kept, skip), reason and seconds. Never a key, a variable or a log line. It is written whole and
  renamed into place, and a run never fails for it.
- The Admin's Logic map tile, `/logicmap.html` (`admin/logicmap.mjs`, `logicmap:read`): a run's suites as a map, each
  node coloured and named by its state, linked by how they tie together, read from this machine's read map
  (`.harness/local-map.json`): "feeds" (one suite reads what another writes, the map's deps) and "shares" (two suites
  read many of the same files, at least a fifth of them in common, three links a suite at most). Pick a node, or its
  row in the table, for its state, reason, seconds, last result and its links. Followed live every 2 seconds while a
  run is going. The reader gives the page suite names, states and counts, never a file name from the read map.

By hand:
- Nothing: replace `harness/` as usual. The Logic map tile is on unless listed in `admin.tiles.json` `off`, and it
  fills in after the next precheck on that machine. `.harness/` is already kept out of git.

## 2.5.0, 2026-12-12

Files: sha256 3d4e876b8c32ab9de7b957cb51482e7ef54e4b49538fdebd3c48cef53b634afb

What changed:
- The play tester, `playtest/`: plays a project's pages in a real Chromium at the size walk's devices
  (`adaptive/devices.json`), on a copy of the site on this machine, and picks every move with plain arithmetic over
  what earlier runs learned (no model, no tokens, nothing sent anywhere; any other host is refused in the browser).
  Four kinds of run: explore (every screen, every control), test (also the size walk's rules on each new screen),
  verify and goal (a project's own harness settles a claim or reaches something). It keeps what went wrong (script
  errors, failed files, requests to other sites, broken pictures, browser dialogs, presses that landed on something
  else, controls that never did anything) and, once a second, the run's own counts and the project's numbers from its
  harness's new `metrics(obs)` (score, coins, health: up to 12, for balancing), into `report.json`, `report.md` and a
  live `live.json`. Ported from the proving ground's own play tester, with the browser moved to Playwright and the
  site read from `adaptive.config.mjs`. `node harness/playtest/play.mjs selftest` proves it on a planted page.
- The Admin's Play tests tile, `/playtest.html` (`admin/playtest.mjs`, `playtest:read`): every run newest first with
  filters and pages, one run's numbers over time as small charts (one per number, one axis each), its findings, moves
  and pictures, followed live every 2 seconds while it plays. It reads only `playtest-report/`, pictures by number.
- The setup page's Device review step also adds the script `playtest` and `playtest-report/` to `.gitignore`.
- `selftest/playtest.mjs`: the picker, the runtime and the report on a made-up game, with no browser.

By hand:
- For a project with pages: take the setup page's Device review step again (`npm run harness:setup`), or add the
  script `"playtest": "node harness/playtest/play.mjs --config adaptive.config.mjs"` and `playtest-report/` to
  `.gitignore`. Playwright's Chromium is needed, as for the size walk. The Play tests tile is on unless listed in
  `admin.tiles.json` `off`.

## 2.4.0, 2026-12-12

Files: sha256 45090ec8127924298b953b02fda558a1b425431e0ea09ee3c67e2ebea6e543ef

What changed:
- The console shows every run against its usual speed, double green for the week, and what our checks let through
  (rule P-40, 148 rules). New `console/speed.mjs`: a speed chart of the last 14 days (each run's minutes against what
  its suites usually take in that place, a red dot when outside `allowancePercent` of that plus `slackMinutes`, the
  slower suites named), double green over 7 days (precheck green and first gate run green; or, with no precheck, the
  gate run on the project's own runner green), its misses worst first (red on the default branch, flake, escape, red on
  the own runner, a gate after a red precheck, no precheck), and the suites that failed a gate after our precheck
  passed them or never ran them. What needs you gains a line when the week is under its target with a miss open, and
  for a run in the last 3 days outside its allowance. `/api/board` carries `speed` and `letThrough`. Ported from the
  proving ground's own console, where the owner asked for both. `selftest/speed.mjs` proves each kind of miss.
- `harness.config.json` takes an optional `speed`: `allowancePercent` (100 to 1000, default 150), `slackMinutes` (0 to
  240, default 10), `doubleGreenPercent` (0 to 100, default 98). A value out of range stops the config check.
- The Admin holds requirements channels (`CHANNELS.md`, rule P-35) as a tile, `/channels.html`
  (`admin/channels.mjs`): the owner's seed, the contract an agent drafts, the owner's approval, drop, close and reopen
  (each with a fresh authenticator code), notes, pull requests (marked when noted before approval), and a merge and
  deploy noted by the console's own runs. An agent opens one only by quoting the owner with where and when. Each channel
  is its own 0600 file under `channels/`, written alone; details older than 5 days fold into counts. New capabilities
  `channels:read` and `channels:write` (the owner; agents with their key).
- The Admin's Releases tile, `/releases.html` (`admin/releases.mjs`, `releases:read`): the major releases read from the
  release notes the project already writes (`RELEASE_NOTES.md` and the release notes part of each `docs/changes/` file;
  `harness.config.json` `releases` to change them), with why each is major, never a second copy.
- A device size walk, `adaptive/` (the Adaptive Framework): every page of a project with a screen opened in Chromium as
  each phone (upright and sideways, with its safe-area insets), tablet, laptop and desktop in `devices.json`, measured
  against the framework's rules, photographed, and ranked in a report; exit 1 on anything that blocks use, so it can
  be a suite (`check:devices`). It is the kit's device review point at the precheck and before a merge; headsets stay
  with `vr/`. Written by the proving ground's generator from its own framework, so never edited in the kit.
- Device review is set up and shown for you: the setup page's new Device review step finds a project's pages (an
  `index.html` in public, static, www, dist, build, site, web, src, app or the top) and writes `adaptive.config.mjs`
  (never over yours), the `check:devices` script and suite, and `adaptive-report/` in `.gitignore`, so every precheck
  and gate walks the devices; a project with no pages has nothing to do. The Admin's new Device review tile
  (`/devices.html`, `admin/devices.mjs`, `devices:read`) shows the last walk's pictures and findings by device and
  screen, and the VR checks' headset pictures when kept in `vr-report/`.

By hand:
- To review devices: copy `adaptive/adaptive.config.example.mjs` to `adaptive.config.mjs`, describe your pages, and add
  the `check:devices` suite (`adaptive/README.md`). Set `speed` or `releases` in `harness.config.json` only to change their defaults. An `admin.tiles.json` that
  lists `off` tiles keeps them off; the two new tiles are on unless listed there.
## 2.3.1, 2026-12-12

Files: sha256 81e78d34312c5d295458fe3b94dc07615c120bf5bd2ab97f090bf239548f024a

What changed:
- `bin/suite-cost.mjs` has `stressFor(suite, n, needsIdle, cores)` (T-37): under a stress run, a suite that waits for
  idle cores gets at most the load the gate lets beside it, the cores less `idleNeed(cores)` (14 of 28), and every
  other suite gets all of it. A frame-time check measured beside every core but one failed for a load no gate run
  gives it (40 ms a frame against 2.6 ms quiet). Nothing is cut: every check still runs and must pass.

By hand:
- A precheck with a stress mode calls `stressFor` for each suite's busy-process count and records it in the suite's
  row. To roll back, give every suite the whole count again.

## 2.3.0, 2026-12-11

Files: sha256 8f0e80fd3cba389db20ee58c222cb27c92b3386f9cf795ff5de4efb73c827dd0

What changed:
- Speech (`harness/speech/`, optional): offline text to speech for a project's apps, spoken walkthroughs and narrated
  reports. `npm run harness:speech -- install` downloads the pinned engine once (about 470 MB): Kokoro 82M v1.0 in full
  precision (Apache 2.0), ONNX Runtime 1.31.1 for Node, CPU only (MIT), and phonemizer 1.2.1 (Apache 2.0, carrying
  eSpeak NG, GPL-3.0-or-later). Every address, size and SHA-256, and every kept file's SHA-256 per platform, is in
  `pins.json`; a download off its hosts, past its size or with the wrong hash is refused before it is opened; no package
  install script runs; DirectML (not open source) is left out. Then `say "text" --out file.wav`, or `openSpeaker()`
  from code, with no network and no key. The steps follow kokoro-onnx 0.6.1, so the voice matches what its Python
  package makes from the same text. `selftest/speech.mjs` proves the pins, the readers and the text steps.

By hand:
- The script `"harness:speech": "node harness/speech/cli.mjs"` if the installer did not add it. Nothing else; nothing
  downloads until someone runs the install.

## 2.2.1, 2026-12-11

Files: sha256 28ef4c8e7c068c874305e42e61799218be71c09aeccb20b0e22b11541a8cdb37

What changed:
- The precheck fetches the default branch before it measures what changed. A checkout that fetched only its own
  branch kept an old `origin/<default>`, so a change that already held the newest default branch was measured against
  the one before and ran far more suites than it needed. A run that reports now fetches
  `origin/<defaultBranch>` first; a failed fetch only warns, since an older base can only pick more suites, never
  fewer. `--base`, `--all`, a named suite, `--dry` and `--no-send` fetch nothing. No rule changes.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.2.1).

## 2.2.0, 2026-12-11

Files: sha256 6ace596685509d9613e8e727dd12be4c863be74f698023816a3f652f9ea966d6

What changed:
- Amazing3D's rules now come from Character-Rig-Kit commit 505d56e (2.1.1 took them at 186a8e3): 974 rules kept, 61
  left out because they name this project's own characters or places. New among them: a hidden throw prop is not
  gripped (L1064), and a shape reference is checked against the art outline before it is used, any single part past
  the outline failing it rather than being averaged away (L1065). `amazing3d/rules.json`, `amazing3d/source.json`,
  `amazing3d/studio/rules.js` and `amazing3d/studio/kit-source.js` are rebuilt; the moves stay at 186a8e3.

By hand:
- Nothing. Replace `harness/` as usual (`UPGRADE.md`, version 2.2.0).

## 2.1.1, 2026-12-11

Files: sha256 5d2b471ad90bd5f07ee78594c362d72a45db3059e465044e1a12dfed3c0c9783

What changed:
- Amazing3D follows Character Rig Kit 186a8e3 (kit moves 1.53.0): creature walk and run keep every sole planted while
  it is down, each sole moving back at one even speed (kit L1063), and `creatureGait(rig, 'walk' | 'run')` gives the
  figure's own ground speed (`speed`, `heights` per second), so a game can pace its steps to how fast the figure
  crosses the ground. The rules and the studio's copies of the moves follow.

By hand:
- Copy `amazing3d/studio/moves.js`, `amazing3d/studio/rules.js`, `amazing3d/studio/kit-source.js`,
  `amazing3d/rules.json` and `amazing3d/source.json`. Restore the previous copies to roll back.

## 2.1.0, 2026-12-10

Files: sha256 7b9539808744a8a2537190646ff4510bff90fd6bfde0943192999a2f1c73f0d6

What changed:
- Ask the harness (W-20): `npm run harness:ask -- "<question>"` answers from your rules with the lessons and guide
  sections that hold the answer, a few hundred bytes instead of whole files. It is a search with the pinned Avalon
  engine (`ai/avalon.js`, the help chat's copy, Apache 2.0): offline, no AI call, no key, no network. What it reads is
  `harness.ask.json`, made at install when absent.
- A local model as an AI provider (W-21): `local` in `ai.roles.json` sends a role to a model server on your own
  machine or private network that speaks Chat Completions (LM Studio, for one). Only `localhost`, `::1` and private
  numeric addresses are taken; a token is required (`LOCAL_AI_TOKEN` by default) and no tools are ever sent. Rules
  still decide first; a model only advises (R-5).
- Notes never wake a scoped suite (P-38): `scope-skip.mjs` reads a `notes` list (release notes, lessons, handoffs) and
  a change there no longer counts as touching a feature, even when its words name it.
- Idle suites together (T-39): `suite-cost.mjs together` moves the needs-idle suites into one block right after the
  always-run ones, so the machine drains once, not once a suite at the end; the gate template pipes its order through it.
- The chooser's records are trusted in parallel (P-39): `proven-gate.mjs` reads each record's key files at once and
  caches each commit's, so choosing what to run is quicker, with the same answer. 147 rules.
- The manuals' last page says where the kit was proven and links to it, with a button to play it.

By hand:
- Nothing you keep is overwritten. Replace `harness/` as usual (`UPGRADE.md`, version 2.1.0). To get Ask the harness,
  add the script `"harness:ask": "node harness/bin/harness-ask.mjs"` if the installer did not, and list your own
  guides in `harness.ask.json`. To use the idle block, compare your `.github/workflows/harness.yml` with
  `harness/templates/harness.yml` (one changed line). To use a local model, see `harness/ai/README.md`.

## 2.0.0, 2026-12-10

Files: sha256 6cef0158f05c02e9427c7488b49ef80cc4fe339a7ffda7c392718ee69f2a44ec

What changed:
- The Admin's Amazing3D tile now opens the whole Amazing3D studio at `/amazing3d/`: the application-style menus and
  toolbars, every workspace, the Author workspace, From a picture, and Help with its Ask box (Powered by Avalon). It
  works on your models in `assets/models/` through `assets/models/library.json` (an empty library until you add one),
  and builds stay on your own machine: there is no jobs server and nothing leaves your server.
- The studio's code (`amazing3d/studio/`, `amazing3d/help/`, `amazing3d/ground/`) is public to the page; your library,
  models and surfaces go only to the owner and the `admin` role (`amazing3d:read`), read only. The studio pages carry
  their own strict policy (scripts and styles from your own address only, nothing framed).
- From a picture (`amazing3d/studio/picture.js`): the image set's sheets and the prompt to paste into your own picture
  tool, the check of each sheet, and the cut into views (front, side, back) in the page, each a download, with the
  self-run command that fits a model to them. The kit makes no pictures from words and calls no picture AI.
- The help chat is a pinned copy of Avalon 1.0.3 (`amazing3d/help/`, Apache 2.0, licence beside it): it answers from
  `STUDIO-GUIDE.md` in the page, with no network and no key.
- New guides: `amazing3d/REQUIREMENTS.md` (what a new install needs) and `amazing3d/HOW-TO-ADD.md` (how to add
  Amazing3D to your harness, a new install, an upgrade, an older server). `amazing3d/STUDIO-GUIDE.md` is the studio's
  whole help.
- The rules desk page stays at `/amazing3d.html`.

By hand:
- A major version because the tile's address changes: a link or bookmark to the tile now opens the studio, and the desk
  is at `/amazing3d.html`. Replace `harness/` as usual (`UPGRADE.md`, version 2.0.0). Put your models' library at
  `assets/models/library.json` to see them. To roll back, restore 1.x's `harness/admin/` and `harness/amazing3d/`.

## 1.17.1, 2026-12-09

Files: sha256 fc9c86a96d630cf72787a942c9d5346b283c2c4e6b7ae103b296bafc5e61cd76

What changed:
- Amazing3D's self-run loop gains the `build` stage: a whole model built from its art by the Character Rig Kit's recipe
  runner (`tools/recipe.py`, kit L1047) in the Python that has bpy, with no AI, and scored by the rig kit's
  `tools/layover.py`: the art's outline within 2% of the height of the model's and the reverse, 0.96 in front, side and
  back, and no ghost face or stray paint from three-quarters. Each try is the recipe with other flags; a try whose step
  broke is recorded and not counted. A seed book (`learned-seed.jsonl` beside the work folder) holds settings learned by
  hand, quarantined until a second model of the family passes with them.

By hand:
- Copy `amazing3d/selfrun.mjs`. To use the stage, set `AMAZING3D_KIT` to a Character Rig Kit checkout with
  `tools/recipe.py` and `AMAZING3D_PYTHON` to a Python with bpy, write a recipe beside the model's art, and run
  `node amazing3d/selfrun.mjs --piece <id> --stage build --recipe <recipe.json> --family <family>`. Restore the previous
  `amazing3d/selfrun.mjs` to roll back.

## 1.17.0, 2026-12-09

Files: sha256 a1d5f1d0d502e6b8747f4f27f88f671737550aa6857b79b3d3d21290000d08fc

What changed:
- The VR stand-in headset waits for each frame to be drawn before starting the next, as a real headset does (T-36).
  Its layer is never shown, so on a software GPU a page queued frames far faster than they were drawn, and the next
  read-back (a kept picture, a snapshot) waited for the whole queue: 37.6 s, past a call's deadline under load. Each
  frame now leaves a fence; a WebGL 1 layer is not paced. The selftest holds it (it fails with the wait removed).
- The stand-in's layer is drawn at half its old size (Quest 3 0.125 of the panel, Vision Pro 0.1), still read as 32
  by 32 an eye: 30 frames a second instead of 12 on a 4-core machine, every check the same; snapshots are smaller.
- A VR call past its deadline names what it ran, and the runner fails that page's unreached checks with the reason
  and goes on to the next page instead of stopping the suite with no word of where.

By hand:
- Copy `vr/headset.js`, `vr/chrome.mjs`, `vr/run.mjs` and `vr/selftest.mjs`. A check that depended on the old layer
  size (a pixel count, a picture compared by size) needs its numbers looked at. Restore the four files to roll back.

## 1.16.1, 2026-12-09

Files: sha256 5828be4d14c51f9e26d3e1791268d4d3759b86abbf93260c3e5f52efcb6488e3

What changed:
- Sound and effects on a model (`amazing3d/SOUND-AND-FX.md`). A cue file beside a model's GLB says what it sounds like
  and what it throws off at each beat of each clip; a file of the model's kinds alone plays its kinds' defaults.
  `amazing3d/cues.js` plays it in any three.js scene (sounds through Web Audio, particle effects), quiet until a touch,
  silent at volume 0, small and still under reduced motion. `amazing3d/cues-data.js` holds the presets, the defaults
  and `faults()`. Its engine, `amazing3d/engine/amazing3d-fx.min.js`, is a pinned build of Howler.js 2.2.4, ZzFX 1.4.0
  and three.quarks 0.18.0 (MIT, licences beside it), loading amazing3d.js beside it.
- The self-run loop's performance dashboard, `amazing3d/selfrun-report.mjs`: pass rate, tries to pass, hand-offs, by
  stage, kind and week, as `report.json` and a one-file `report.html` with no script (`amazing3d/SELF-RUN.md`).
- `amazing3d/glb-bitmaps.js`: decodes a GLB's embedded pictures from its own bytes, so a page whose policy has
  `connect-src 'self'` draws them instead of white.
- The Amazing3D upgrade download now also carries these parts and the self-run loop under `kit/`, with a part 2 in
  its `UPGRADE.md` for a server that runs its own rules desk.
- The selftest checks the dashboard, the cue book, the sound and effects engine loading and the picture decoder.
- Amazing3D's art comes in as an image set the person brings, every side as its own labelled view made from a
  picture they already have; the kit makes no pictures from words and calls no picture AI (the owner's rule). The
  guides no longer send art views to the AI role, and the kit author's checks keep any such feature out of every
  download.

By hand:
- Nothing beyond replacing `harness/`. To use sound and effects in a site, serve `cues.js`, `cues-data.js` and
  `engine/` from your own files (`SOUND-AND-FX.md`). To roll back, restore 1.16.0's `harness/amazing3d/`.

## 1.16.0, 2026-12-09

Files: sha256 8c88454afb53338a556809ea1688cb7fcc4592b36c4fee7bfc113689a15ca22e

What changed:
- "Local" is the owner's machine (R-1). In a cloud session a precheck that reports refuses to start unless
  `--cloud-why` says why the owner's machine cannot take it (overloaded or unreachable); the reason goes in the run's
  record as `cloudWhy`. The selftest holds it (3 cases).
- Runner machines clean up on their own and alarm before a disk fills (R-16, new). `bin/housekeep.mjs` plans sweeps of
  plainly temporary leftovers past their age, never a protected path or a folder a run still holds, removes them, checks
  free-space floors and says when a virtual disk is worth compacting. The selftest holds it (16 cases). 142 rules.
- A suite that times its own work waits for half the machine's cores to sit idle (at least two), not a fixed two
  (T-37): on a 28-thread machine two idle cores held even at load 19, so the wait never waited. `idleNeed` in
  `bin/suite-cost.mjs`; the selftest holds it.

By hand:
- Copy `bin/housekeep.mjs`, `bin/precheck.mjs`, `bin/suite-cost.mjs`, `selftest/housekeep.mjs`, `selftest/run.mjs`, `HARNESS.md` and
  `LESSONS.md`; tell your agents about `--cloud-why`; wire the sweeps and floors in (UPGRADE.md, 1.16.0). Restore the
  previous `bin/precheck.mjs` and remove the calls to roll back.

## 1.15.2, 2026-12-09

Files: sha256 5045bff6b028b95d8984dab6dec3a218e0839e7ad1fb82e061ecec91e4579ee9

What changed:
- A scope's own bookkeeping no longer counts as touching the feature (P-37: no feature work, no feature test).
  The change that brings the scope file in, a new scoped suite's script line, the files a scope names under `ignore`
  (the rule's own code) and a document that only mentions a launch token (tokens are read in `tokenIn`'s file endings)
  launch nothing. A scoped suite with no record yet is left out like a pass, so a new suite waits for the first change
  that touches its feature; a red one still always runs. An edit of an existing scope file, or of a script line a scoped
  suite already had, still counts. The selftest holds it (17 cases).

By hand:
- Copy `bin/scope-skip.mjs` and `selftest/scope-skip.mjs`. Pass `scopeFileNew` (true when the base has no scope file)
  to `scopeTouched`; in your gate, leave out a scoped suite with no record without carrying anything. Optional scope
  keys: `ignore` (paths) and `tokenIn` (file endings). To roll back, restore 1.15.1's two files.

## 1.15.1, 2026-12-08

Files: sha256 fa0eae9e3bb60a387263c80289796c3cbc9eeccdfdb89cc3a82bc7cc220107b6

What changed:
- A feature's slow suites run only when the change touches what launches that feature (P-37). `bin/scope-skip.mjs`
  reads a scope (path words, launch files, launch-code tokens before or after the change) and splits the picked suites:
  the scoped ones are left out when nothing in the scope changed. Never a suite outside the scope, never on an unknown
  change list, and never one whose newest record is not a pass. The selftest holds it (14 cases). 141 rules.

By hand:
- Copy `bin/scope-skip.mjs`, `selftest/scope-skip.mjs`, `selftest/run.mjs`, `HARNESS.md` and `LESSONS.md`; wire it in
  only with the owner's go-ahead (UPGRADE.md, 1.15.1). Remove the calls to roll back.

## 1.15.0, 2026-12-08

Files: sha256 fd09af25940072534744ef7183874cdc54c9f8115a2a4160361d278f8771d19e

What changed:
- Amazing3D's self-run loop (`amazing3d/selfrun.mjs`, guide `amazing3d/SELF-RUN.md`). Amazing3D fits a model to its
  art by itself: it measures the model's outline against each view of the art in a headless Chrome, changes the model
  by a native strategy and measures again, stops at the first attempt that reaches 0.94 overlap in every view, and
  after five measured failures writes `escalation.json` for Blender, then AI. Each pass goes into a learned book for
  its kind of model, quarantined until a second model passes with it, then tried first. It calls no AI and spends
  nothing. Its first stage is `fit` (48 height bands widened, narrowed and moved toward the art, capped per attempt).
  Its second stage is `tiers`: it cuts the PC and Phone versions, checks each against its kind's triangle budget,
  keeps the outline and leaves the face as built, and escalates a face-thinning cut as the owner's call.
- With it come its outline fit (`amazing3d/selfrun-fit.mjs`), its measure page (`amazing3d/selfrun/`) and the native
  GLB reader and writer it edits with (`amazing3d/project.mjs`), all generated from the kit author's loop.
- A ninth script, `harness:selfrun`. The Amazing3D Kit download now holds `vr/chrome.mjs`, which the loop measures in.
- The selftest checks the loop's pure parts: five attempts, the bar, the GLB round trip, the fit, the learned book's
  promotion, a piece id refused and the loop's server serving its three files and nothing else.

By hand:
- Add `"harness:selfrun": "node harness/amazing3d/selfrun.mjs"` to `package.json` if you want the script (an existing
  `package.json` keeps its own). The loop needs Chrome or Playwright's Chromium on the machine that runs it.

## 1.14.1, 2026-12-07

Files: sha256 aa248d250f4578c0c833b93eac3797de0898855aabb5f875d89e07ef53d870e4

What changed:
- Every call to Chrome over its debugging pipe has a deadline (T-1). A page's script timeout bounds the script's
  running time, not the wait for its promise, so a page promise that never settled held a suite for 45 minutes with
  no CPU. Calls now fail by their deadline, naming the call; the selftest proves it on a promise that never settles.

By hand:
- Copy `vr/chrome.mjs` and `vr/selftest.mjs` (UPGRADE.md, 1.14.1). Restore them to roll back.

## 1.14.0, 2026-12-07

Files: sha256 203e75364aebac9e8fd68ba68eddfceb9923d939ce3a2eeb717eccea56f77782

What changed:
- A green receipt before every label (P-36). `bin/green-receipt.mjs` reads the precheck log and says GREEN only
  for a finished run on the exact tree being labelled, from a clean checkout, measured against today's merge base,
  with nothing failed, skipped or stopped. Environment reds count only from an owner-accepted, expiring list; suites
  flaky on the gate need a pass under load. A fold, a merge or a commit makes it stale. Its verdict is one block that
  starts and ends with GREEN or RED, so it cannot be misread.
- The precheck records each run's scope: its mode, base and merge base, and the suites it picked.
- W-19: every harness update versions and release-notes its public package, and adopters' agents ask their person
  before applying an update, record the answer, and ask again on the next version. 140 rules.

By hand:
- Copy the files listed under 1.14.0 in UPGRADE.md, run the precheck once on the head you will label, and call
  the receipt from your label step. Restore the six files to roll back.

## 1.13.6, 2026-12-06

Files: sha256 7774ca99f3e8602b6e693acb26b3b1b9cab88e5762c704656432c4aef3c054db

What changed:
- Precheck diagnoses checkout LF-to-CRLF conversion before suites. An explicit repair restores only files whose
  normalized bytes match their index blob and refuses real edits.
- WSL precheck rejects inherited desktop graphics bindings before suites. Proof identity includes rendering
  context, invalidating old or differently configured records without changing assertions or deadlines.
  (Built as 1.13.3 and 1.13.4 on its own branch; renumbered here because those numbers shipped first.)

By hand:
- Copy the files listed under 1.13.6 in UPGRADE.md. Unset desktop bindings only in the headless WSL child.
  No host settings change. Restore those files to roll back.

## 1.13.5, 2026-12-06

Files: sha256 194346fae021fc445d40c924ecb1ecdd154bae0ed99e32f64a719808567f781f

What changed:
- Lane selftests publish fake worktree readiness when the second suite starts, not after one second.
  A deliberately slow first suite exercises the old race. All scheduling assertions remain, and fixture
  folders are removed after a failed assertion too. Production dispatch is unchanged.

By hand:
- Copy `selftest/run.mjs`. Run the kit selftest on Linux. Restore the previous selftest to roll back.

## 1.13.4, 2026-12-06

Files: sha256 ffa1236cf750ac7c93141e08611d16f6733b3b3e4ccce5838c1ebfd9d225747c

What changed:
- Amazing3D's rules follow Character-Rig-Kit 24767af (kit moves 1.46.4): 946 rules, among them every creature's
  Attack 2 (both arms swung at the foe), sewn-on eyes that never turn while the head looks about, and a bite
  that snaps shut at contact.

By hand:
- Copy `amazing3d/rules.json` and `amazing3d/source.json` to `harness/amazing3d/`. Restore the previous two files to roll back.

## 1.13.3, 2026-12-05

Files: sha256 3b1fb536f80ed48c3a5c65d74a88d59625c38c0d8b9b4e09c1a304e58a915b52

What changed:
- Portable selftests decode file URLs on Windows and check Windows process termination semantics.
- The reuse fixture keeps a real candidate delta, and the security fixture requires the Windows permission
  uncertainty to remain explicit. Runtime gate selection and proof rules are unchanged.

By hand:
- Replace the selftest files with this version; no configuration or saved proof migration.

## 1.13.2, 2026-12-03

Files: sha256 afd28fc8b5312db73d2a43f12a2a51226b967e44b2338a604a9b3e3bbc101da4

What changed:
- VR selftests budget four available CPUs per browser, with at most four browsers, instead of opening one per CPU.
  Every sample and injected fault still runs with the same timeouts and assertions. This prevents the healthy
  sample from competing with 21 other software renderers while checking headset frame resumption.

By hand:
- Copy `vr/selftest.mjs` to `harness/vr/`. No host setting changes. Restore the previous file to roll back concurrency.

## 1.13.1, 2026-12-02

Files: sha256 4d8aeec9aafd000f23200084bd526039e5e4fa28918f03cfe57c27057c9bd2e8

What changed:
- The Reactor's shadow (rule P-35, phase 2): `bin/reactor.mjs shadow --tables <t> --dir <folder>` runs the tables over
  the checkout's local git facts (no fetch, no network) and appends ONE line a run to the day's file,
  `reactor-shadow-YYYY-MM-DD.jsonl`, naming each row that would have held the change (REFUSE, ASK, STEP, ERROR). It
  removes day files past `--keep-days` (30) in the same call, stops past `--cap-ms` (2000) and records "skipped: slow",
  says its measured time in its one line, and always exits 0: it records, it never enforces. `shadow-report` tallies
  each row's runs and branches. The selftest holds both (2 cases). 138 rules.

By hand:
- To run it: add `node harness/bin/reactor.mjs shadow --tables harness/reactor.json --dir <a git-ignored folder>` as
  the last step of your precheck (never with `|| true`: the tool owns its exit 0).

## 1.13.0, 2026-12-02

Files: sha256 500c07a163e90ab3447dc4e883fa5759610052a9d08de9a046b0304e0b79a606

What changed:
- One package: the kit now carries Amazing3D and every optional pack beside Reactive Harness Engineering, at one
  version. The setup page's tile step switches each part on or off.
- New `amazing3d/`: the rules desk (`desk.mjs`; `npm run harness:3d -- find|rule|checklist|audit|version`), every 3D
  rule the character rig has paid for (`rules.json`, generated, a rule naming the author's own characters left out
  whole), the art audit's own check (`artaudit.mjs`, generated), and the amazing3d.js engine (`engine/amazing3d.min.js`,
  three.js 0.186.1 with its glTF loader, MIT, pinned by sha256 in `source.json`). `amazing3d/README.md` is its guide.
- Two Admin tiles: Reactor (`reactor:read`; the driving statements and every row of `harness/reactor.json`, checked
  for shape, each ASK marked as a person's decision; it reads and runs nothing) and Amazing3D (`amazing3d:read`; search
  by words, kind and area, the build checklist, an audit's verdict, nothing pasted kept, 128 KB at most).
- `packs/` rides in the zip (the Dashboard Migration QC Kit first) and installs as `harness/packs/`.
- New `INSTALL.md`: the whole installation on a new server, every part, the Admin online behind https with systemd,
  Amazing3D with Blender, RHE from the seed, AI keys, the proof and the upgrade.
- The installer adds two scripts when missing (`harness:3d`, `harness:reactor`; eight in all). The selftest proves the
  desk, the audit and both tiles (13 new cases).

By hand:
- An existing `package.json` keeps its scripts: add `"harness:3d": "node harness/amazing3d/desk.mjs"` and
  `"harness:reactor": "node harness/bin/reactor.mjs"` if you want them.
- Switch off a tile you do not use in `admin.tiles.json` (`"off": ["amazing3d"]`).

## 1.12.0, 2026-12-02

Files: sha256 6e0da19aac360cf722db019b1b884e9a4db3d4c43428e3e1299556c3bfeddb5f

What changed:
- Rule P-35, Reactive Harness Engineering: `bin/reactor.mjs` (`next`, `lint`, `init`) runs a project's mechanical rules
  as small decision tables (hit policies `unique`, `first`, `collect`; one level of `case`; an `otherwise` on every
  table) over read-only git facts, and prints what applies to a change and why. Rows only add requirements; an ASK is
  marked as a person's decision; driving statements steer it and never loosen a row. Advisory: nothing reads it.
  `REACTOR.md` is the guide (the words, the seed, growing it, driving statements, where people come in, the phases,
  references); `templates/reactor-seed.json` is the seed `init` writes. The selftest holds it (9 cases). 138 rules.
- New `CHANNELS.md`: requirements channels (a seed in the owner's words, a contract the owner approves, the work's
  pull requests and deployments, the rule that work started elsewhere joins a channel before it builds), what a
  console needs to hold them, and the routes that let a console start an AI, with their requirements and limits.
  P-35 points to it; the installer copies it into `harness/`.

By hand:
- Nothing. To start a reactor: `node harness/bin/reactor.mjs init --tables harness/reactor.json`, then rewrite its
  driving statement in the owner's words.

## 1.11.19, 2026-12-01

Files: sha256 e71b75faa3e7134cb91dce276eadc19538bf932fd739daf8d9cc2b507b5e5ffd

What changed:
- The VR runner's Chrome (`vr/chrome.mjs` close) now waits until Chrome has really exited, after a SIGKILL too, before
  it removes the profile, and tries the removal again until the folder is gone. Before, a SIGKILL was followed at once
  by the removal, so a Chrome still writing its profile left part of it behind and the suite failed for a leftover.
  137 rules.

By hand:
- Copy `vr/chrome.mjs` to `harness/vr/`. Nothing else changes.

## 1.11.18, 2026-12-01

Files: sha256 c21dd285e1cf168ca0a629e83c0e6bc70ac0799ae0e8e3a43e06f444c00b7502

What changed:
- Test what will land (P-34): new `bin/fresh-merge.mjs`, run by `templates/harness.yml` right after the checkout of a
  pull request. When the host's test merge is still built on an older default branch, it waits up to 3 minutes for the
  rebuilt one and checks it out (never a newer head of the pull request); one that no longer merges stops at once.
  137 rules.

By hand:
- Copy `bin/fresh-merge.mjs` to `harness/bin/` and the new step from `templates/harness.yml` into your workflow, just
  before "Tell the console this run started". If your default branch is not `main`, change `git/ref/heads/main` in it.
- Label a pull request only once the host shows whether it merges.

## 1.11.17, 2026-12-01

Files: sha256 bb89609046b62c3e8c4eea1c6f5045848d4c79a78b3252493814dd2219b54c2a

What changed:
- T-38: a test that presses something names what the press landed on, and one missed press fails only its own case
  (a running count follows what the page kept, never what the test sent). 136 rules.

By hand:
- Nothing to copy. Carry T-38 into your agents' instructions and your own browser tests that press.

## 1.11.16, 2026-11-30

Files: sha256 58f610816a397bd6cd03db977a8dde770c1a44dcfcc9d06c327e5f3b43e1c4fd

What changed:
- Lanes (P-33): `templates/harness.yml` runs up to `HARNESS_LANES` suites at once (1 to 8, default 1), each in its own
  git worktree of the same commit under RUNNER_TEMP, made in the background while lane 0 starts. A needs-idle suite
  runs alone; a heavy one still takes a heavy slot; every verdict comes back to the loop's shell, so a red fails the
  job as before. The suite body is now the function `one_suite`, its bookkeeping `after_suite`. 135 rules.
- The selftest runs the template's own lane lines with a stand-in suite.

By hand:
- Copy the new `templates/harness.yml` over `.github/workflows/harness.yml`, keeping your own edits (this changes the
  workflow's key once, so the next run reruns every suite).
- Leave `HARNESS_LANES` unset (1) until a side-by-side run on your runner agrees, then raise it one step at a time.
  Suites must take their ports from the system (port 0); a suite with a fixed port goes on the needs-idle list.

## 1.11.15, 2026-11-29

Files: sha256 e56a7854f3610c94c0e50448c3cce74ebed053c447d6f70b4f511e19874ed79e

What changed:
- CPU history uses completed passing suites only. Failed, cancelled, reused and stress records remain stored but cannot lower the normal-work budget.

By hand:
- Replace bin/precheck.mjs and run the selftest. Keep existing journals and the 1.5 budget multiplier; no proof or account migration.

## 1.11.14, 2026-11-29

Files: sha256 fe2f3087756dd15653bfc5329a971ab89efd68ad49d773a011bb822904fbebf7

What changed:
- Expand T-35 with real multi-batch transaction retry evidence and exactly-once invariants.

By hand:
- Review transaction fixtures against T-35 without changing production retry deadlines or throttling. No proof or account migration.

## 1.11.13, 2026-11-28

Files: sha256 644b44d8a95d7bbed47f0f11b98fa97cab8168f08d0b4eaaa707e8bbfb772583

What changed:
- Expose the complete new-literal inventory for effective-membership checks before promotion.
- Add a read-only checkout-order preflight and regression tests for retained-entry swaps and duplicate changes.
- Expand P-32 and T-36 with early selection review, configured browser identity and complete observation windows.

By hand:
- Add bin/checkout-order.mjs with --base and --workflow arguments to the project's pre-release command. Preserve existing entry order when adding assets. The normal gate remains authoritative for proof reuse.

## 1.11.12, 2026-11-28

Files: sha256 4cf61a0accc0b4df81714339c1a9e5b5c3c79dcfadc1c8824a4d8c67bcb9d9ca

What changed:
- Runner keys show active credentials first, with a separate Key Trash Bin for canceled keys.
- Canceled credential records expire after seven days when the console is read, with atomic persistence and unchanged run history.
- Selftests cover the expiry boundary and preservation of historical run attribution.

By hand:
- Nothing. The existing console book is read without a format migration. Cancellation remains immediate; the trash does not restore keys.

## 1.11.11, 2026-11-28

Files: sha256 ba2c2f2a3c934029d787ef4a23f3d3401f3a88b6fc30c86bb0136ed75511779d

What changed:
- Extend W-13 with measured one-shot canvas readback and explicit limits on causal claims.
- Extend T-36 with evidenced first-frame readiness, committed-loader navigation and actual game-route coverage.
- Add bounded real-frame helpers with discard, cleanup and failure propagation selftests.
- Document measured headless display faults, isolated launcher identity and host rollback.
- Preserve all visibility assertions and deadlines; avoid screenshots between fleeting simulation samples.

By hand:
- Apply this guidance only to browser checks with matching failure evidence. No credential or runtime change.

## 1.11.10, 2026-11-25

Files: sha256 0ae7b0012c064a1e0cbd81ec680430080cc4b8cb3080c41070714cc586e70a81

What changed:
- Integrate Nightshade's character authoring additions with main's gate changes; the branch's earlier 1.11.4 through 1.11.7 entries are consolidated here to avoid duplicate versions.
- Require Original, PC and Phone variants, protected faces, relative game sizing and measured equipped model budgets.
- Add precise posed-surface height fitting and original-preserving part assembly for detached actors.
- Snapshot geometry before bulk projection attribute writes.

By hand:
- Apply the game-model acceptance procedure and test device-aware loading, faces and motion. These tools do not certify model approval.
- Pass the project's pinned THREE instance to the model helpers.
## 1.11.9, 2026-11-24

Files: sha256 44a7e45461d391fcdec8ad9e1abd812480891fb33226192f365f326dde7ee024

What changed:
- New `AGENT-ROLES.md`: the agents in the process. The three AI roles (code, QC, art) with what each does, reads first
  and never does; the advisory small model; the three duties an agent takes on (pull request driver, line keeper,
  second reviewer); the ten automated workers; the people; how one change moves through them. It cites the rules it
  rests on and adds none.
- The installer copies it into `harness/`; `HARNESS.md` section 2 and `README-FIRST.md` point to it.

By hand:
- Nothing. The next install or upgrade writes `harness/AGENT-ROLES.md`.

## 1.11.8, 2026-11-23

Files: sha256 94671f1987584c45e914665860319b0c6105257fd7b43bc4d55ebedf3e163a00

What changed:
- Rule P-32: the gate job's sparse-checkout list leaves the workflow's value. Each record keeps the list it ran under
  (`bin/proven-gate.mjs` reads it from the record's own commit). When the lists differ only by plain lines added or
  removed, `choose` reruns only the suites whose reads touch such a path; any other change to the list, or a record
  with no list, keeps nothing. `bin/proven-suites.mjs` `withoutSparse`, `sparseList`, `sparseFlips`, `readTouches`. 134 rules.

By hand:
- Nothing. The first run after the upgrade keeps no pass, since `bin/proven-suites.mjs` is a key file.

## 1.11.7, 2026-11-23

Files: sha256 4b06193339f247d292a684442a4988bbd5c2126dae0c6f5ade3ae3cc8118dad7

What changed:
- Written down as 1.11.4 on #817's branch; it follows main's newest entry, 1.11.6, so no version is used twice.
- Rule P-27 and `bin/proven-gate.mjs stopPlan`: a pull request's run whose security suite fails, or whose suite fails
  again after failing on that pull request's last run, stops after the early block (the security suites and the
  week's reds) instead of running every other suite; what passed keeps its record. `select` writes
  `HARNESS_EARLY_SUITES` and `HARNESS_STOP_SUITES`; `templates/harness.yml`'s loop reads them. A run started by hand, a
  push and a refresh run everything, as before.

By hand:
- A project that copied `templates/harness.yml` into its own workflow carries over the loop's two new parts: the
  `stop_red` line after `fail=0`, the skip at the top of the loop, and the `stop_red=` line after `::endgroup::`.
  Without them nothing changes: every suite still runs.

## 1.11.6, 2026-11-22

Files: sha256 8e4b744e80109feff4d839107166077352b1852c50badda72ebeb5b0aa5b609b

What changed:
- `LESSONS.md` P-17: before a label, prove in seconds that no file a touched suite reads is left out of the CI
  checkout; a label on a quick precheck alone has no traced run to find it later (the project's lesson CI-283).
- `LESSONS.md` T-34: a check that cannot pass is as blind as one that cannot fail; a pattern a check sends into a
  page inside a string doubles its backslashes (the project's lesson CI-285).
- `LESSONS.md` T-30: a check clears a page's start-up cards until the page is quiet, never a fixed count of looks;
  a card can open only after another closes (the project's lesson CI-288).

By hand:
- Nothing. A project with a sparse CI checkout adds the check to its own pre-label step; the kit has no sparse-read
  tool yet (owed with the project's CI-185).

## 1.11.5, 2026-11-20

Files: sha256 4b63e014a20c49ca41b60444583c829768e5674fadc5082d52a6d004cdfac81a

What changed:
- Read CRLF and LF lesson files identically, retaining every rule and rejecting stale
  or missing holders on both platforms. The selftest compares the generated indexes.

By hand:
- Nothing. Refresh the installed kit; no configuration, workflow or data changes.

## 1.11.4, 2026-11-19

Files: sha256 1d2ba7aa92787bd9e9f278c201212398c8f7b4d2bbfa333c9fc841bcd68a18aa

What changed:
- Clarify combined-head readiness, current component manifests, semantic integration
  checks and isolated negative-test fixtures in the reusable lessons.

By hand:
- Nothing. These are working rules; no runtime or persistent format changes.

## 1.11.3, 2026-11-19

Files: sha256 4e4df078bb3d486957bd1ea76cec58c285db8ec8e1553b28799feefc068be9e5

What changed:
- Console statistics process each tree/tool environment separately, avoiding a global
  suite-by-tree counter map. The full 3,000-run history of 400 suites fits a 256 MB heap
  in the new regression check while retaining the same flaky results and run counts.

By hand:
- Nothing. No data format, retention, authentication or host heap setting changes.

## 1.11.2, 2026-11-18

Files: sha256 dee4593165d9410387361bd45c339e5c058eadc3c1d7806a58a077b57eda6435

What changed:
- SHAAG's AI roles take a third provider: OpenAI (`ai/openai.mjs`, Chat Completions over plain https, the key only in
  its `Authorization: Bearer` header, `keyEnv` defaulting to `OPENAI_API_KEY`; a `refusal` or a `content_filter` stop
  is a refusal). The setup page's AI roles step lists it; `selftest/ai.mjs` holds it against stand-in answers.

By hand:
- To use OpenAI for a role, add `"openai": { "model": "<the model name from OpenAI's docs>" }` under `providers` in
  `ai.roles.json` (or rerun the setup page's AI roles step), set `OPENAI_API_KEY` where the role is asked, and run
  `npm run harness:ai -- check --live`.

## 1.11.1, 2026-11-18

Files: sha256 2fd29250203977a9e931f8b16cadc531fc9830fe59619cbfb2a40e3b78204916

What changed:
- Written down as 1.9.7 on #728's branch; it follows main's newest entry, 1.10.6, so no version is used twice.
- `harness.config.json` `"needsIdle"`: suites that time their own work (a VR suite's frame time). Each takes a heavy
  slot (no other heavy suite on the machine starts beside it) and then waits until two cores sit idle over a 3 s
  sample, at most 15 minutes, before it runs; past that it runs anyway and says so. Nothing is skipped or cut, and what
  a pass means is unchanged: the suite only starts later (rule T-37). `bin/suite-cost.mjs` `waitIdle`, `idleCores`,
  `needsIdleOf` and `idle <suite> <ownerPid>`; `bin/proven-gate.mjs` writes `HARNESS_IDLE_SUITES`; `bin/precheck.mjs`
  waits the same way locally. `SUITE_IDLE_CORES` and `SUITE_IDLE_WAIT_MS` change the two numbers on one machine.
- Rule T-37: a suite that times its own work starts only once the machine has cores to spare.

By hand:
- `templates/harness.yml` changed: in the suites loop, before the heavy-slot line, add
  `if [[ " ${HARNESS_IDLE_SUITES:-} " == *" $s "* ]]; then heavy=1; node harness/bin/suite-cost.mjs idle "$s" $$`
  and turn the heavy-slot `if` into `elif` (`UPGRADE.md` step 4).
- Run the installer with `--add-config-keys` for the empty `"needsIdle": []`, then name the suites that time their
  own work.

## 1.11.0, 2026-11-18

Files: sha256 00323a3d8e8b872b424bfbbd65d1124d0f259336084208f1eee711ddcb3c86c9

What changed:
- Six ideas borrowed from pstack, Lauren Tan's MIT agent workflow kit (read at cursor/plugins 35a90942); none of its
  code is copied.
- `bin/gate-loosen.mjs` (P-29), new: names every change on a branch that loosens a gate (a raised time limit or
  budget, a skipped or narrowed test, a step allowed to fail, an ignored failure, a new exemption, a removed test file,
  a suite taken out of `harness.config.json`'s lists), reading only the gate's own files plus the path prefixes a
  project gives with `--gate-paths`. Exit 1 until the branch carries "Gate loosening OK: owner ...; reviewed by ...".
  Run over one busy line's last 60 merges it named 3, all real.
- `bin/decision-log.mjs` (W-18), new: an append-only TSV decision trail (`add`, `check`, `tail`), one line a cell, no
  tab, formula-safe.
- `bin/suite-cost.mjs` (P-30): every over-budget fault prints the lowest and highest CPU of the suite's last ten and
  says whether it sits inside them; the watcher names a suite whose tree used no CPU for `SUITE_STALL_SEC` (300 s)
  once, as maybe stuck. Both report only.
- `templates/pull_request_template.md` (W-18, P-29): the Evidence section grades each claim on a five rung ladder and
  asks for the tripwire's answer.
- `LESSONS.md`: W-18, P-29, P-30 and P-31 (catch up with the default branch only when untested code would land; hold
  at the third catch-up), 132 rules. `HARNESS.md`: the pieces, spending step 2, merge line step 7 and what never to do.
- `console/merge-line.cjs` (new, lesson CI-261): the merge line's record, pure and with no files or network: notes and
  holds on a pull request, label events (recorded only), full-run asks and the line's OK or refusal, the merge log
  (SHA, carries, gate run and minutes), and pings owed once a pull request lands. A thread's key may note a pull
  request and ask for a full run; the line's key writes the rest. The selftest drives it.
- `LESSONS.md` W-11: the merge line is an area, kept as a record on the server, never only in a chat thread.

By hand:
- Add `node harness/bin/gate-loosen.mjs --base origin/main` (with `--gate-paths` for your own check scripts' folders)
  to the step you run before the label.
- The installer never overwrites `.github/pull_request_template.md`: copy the new Evidence table and checkbox from
  `harness/templates/pull_request_template.md`.
- The merge line's record (`console/merge-line.cjs`) is not served by the console yet; a project that keeps a
  merge line can require it beside its own console now.

## 1.10.7, 2026-11-18

Files: sha256 7b0b2ab03419f1bd77479d502e92e4ea0615c0e9317e39145261be6311fe1120

What changed:
- `bin/proven-gate.mjs` (CI-257): a fixed red run reruns only its fails. Besides the newest eight records, the gate
  always reads the newest record from the same pull request branch (`GITHUB_HEAD_REF`), last, so a busy line can no
  longer push it out while the fix is written and make the fix push rerun passes it already earned. (Numbered after
  1.10.6, which reaches main in batch D; on a main without it, it follows 1.9.6.)

By hand:
- Nothing. A push with no pull request branch reads the eight newest records as before.

## 1.10.6, 2026-11-17

Files: sha256 0ca9c189a007d7cdd7195bb8a172ea5cd274a54d7c2806003efba45197c5ec04

What changed:
- Written down as 1.9.7 on #733's branch (the Village VR check's speed fix); in batch D it follows D's newest
  entry, 1.10.5, so no version is used twice.
- `vr/headset.js` and `vr/run.mjs` (T-36): a frame is read back only inside the two-second window that measures
  both eyes, the frame time and flashes, and for each `keep()`, which now waits for the next frame and keeps that
  picture (false when none comes in 3 seconds). Before, every frame after the window was read back too, which on a
  software GPU stalled the page for a whole frame each time.
- `LESSONS.md`: T-36.

By hand:
- Nothing. A runner of your own that called `keep()` and read its answer at once gets a promise now: await it.

## 1.10.5, 2026-11-17

Files: sha256 2bc8280cfc4767548b71e82a8c90e7907dc1bfae6a40ac89433b74cb35e898f8

What changed:
- One kit again after two lines met (batch D+E+I+J took in F+G, 2026-11-17): 1.10.0 and 1.10.1 (the VR placement
  checks, `admin/`, `ai/`, `setup/`, `start.mjs`) and 1.10.2 to 1.10.4 (`char-rig/`) sit side by side on #716's 1.9.6.
  1.10.0 and 1.10.1 now carry the day they ship in this order. Nothing in either line was dropped.
- `install.mjs`: the installer's list and its owned parts name every part both lines added (`admin`, `ai`, `char-rig`,
  `runner`, `setup`, `start.mjs` beside the rest).

By hand:
- Nothing beyond what 1.9.6 to 1.10.4 already say.

## 1.10.4, 2026-11-17

Files: sha256 19d54e3e9af780e4900256450aaa69d461a24336afef0c962d89730f8cc0352d

What changed:
- One kit again after two lines met (a batch merge, 2026-11-15): main's 1.9.3 to 1.9.5 (`runner/`, the red's exit line,
  the kernel line, `[missing tool]`) and the branch's 1.10.2 and 1.10.3 (`char-rig/`, the headset's newest audio
  context) were written down side by side. 1.10.2's "merged onto 1.9.2" now sits on 1.9.5, and nothing in either was
  dropped.
- `install.mjs`: the installer copies both new parts, `char-rig/` and `runner/` (each line had added only its own).

By hand:
- Nothing beyond what 1.9.3 to 1.10.3 already say.

## 1.10.3, 2026-11-17

Files: sha256 06e151d9926766e50785f5c8b5b0a8f8e526fa1d7f9c4862bd86ecb2d6493c55

What changed:
- `vr/headset.js` `listener()`: the stand-in reads the newest open audio context that places sound, not the first one
  ever made. A page that makes its room sound afresh on each visit (the kit's own `leave` check visits twice) was read
  through the first visit's closed context, whose listener never turns, so `spatial` warned on a page that turns its
  listener with the head (the Gilded Hush's tables in VR, 2026-11-14).

By hand:
- Nothing.

## 1.10.2, 2026-11-17

Files: sha256 35af53bea1744a352954dd058d5dc9891deaf4c83ac734ff36cbe8b0b91d1917

What changed:
- Merged onto 1.9.2: this is the character rig that a branch wrote down as 1.5.0 before main reached 1.9.2;
  its own number moved up so no version is used twice.
- The character rig, `char-rig/`: 3D characters described as a spec (JSON) and built in Blender by script
  (`rig.py`, bpy 5.2.3 or Blender 5.2), put through a realism stage every character passes (grime and colour breakup,
  worn leather edges, cloth folds, layered feather or fur cards, soft light through skin), rendered as a turntable for
  the eye check, and exported with `--export` to one mesh (30,000 triangles), one colour map with its ambient occlusion
  and one normal map. `char-model.js` loads those into three.js, importing nothing. `textures.py` and `textures/` are
  the surface library. `README.md` has the spec, the flags and the rules; `specs/example-goose.json` is the worked
  example. No paid service and no generator with a research-only licence.
- Research comes first (README): real references before building, and every surface from a CC0 library (Poly Haven,
  ambientCG; `cc0.py` brings one in at its real size) or the project's own painting (`textures.py`), each recorded in
  `textures/SOURCES.json`, which the kit's check holds. Four CC0 scans ship: brown leather, cotton poplin, velour
  velvet, crepe satin.
- The fine grain reaches the game: each grained material is its own draw group with a second UV set in real size, and
  `char-model.js` tiles that surface's normal map over it, so weave and leather grain hold at arm's length.
- New part kinds `featherrow` (flight feathers laid in order), `band` (a strap round the body with a knot), a one-piece
  `webfoot` with claws, and the `scutes` material for a bird's leg skin.
- Rig 1.2.0 (made for a swan in a gown): `hand` (a palm, four three-bone fingers and a thumb, curled per finger),
  `beads` (strands round the neck, a choker), eye `lashes`, `featherrow` `spread` (a fan) and `round` (a swan's or a
  covert's rounded tip), the `vane` material (barbs off a shaft and an edge colour, read from each feather's own UVs),
  `spec` and `sheenTint` on any material (a matte black that stays black, a velvet whose sheen keeps its hue) and
  `body.level` (rings flat at their height, so a bent neck never folds at the back of the head).
- A `bill` part built from a bird's anatomy (references: goose and swan bills): a flat-topped ridge deep at the base
  and tapering, the cutting edge dipping into a hooked `nail` in its own material, `nostril` slits and a thinner lower
  mandible. Eyes gain `aim` (turned out to the side, as a bird's are), `squash` (almond) and a `liner` along the lid's
  edge with a flick at the outer corner; `lashes` now stand along that edge.
- Arms, hands and cloth (made for the swan, after "toy arms" and "a glob of a hand" at the eye check): an `arm` part
  grown out of the body (joined and voxel-remeshed into one surface, `glove` per joint with a rolled hem), `hand`
  rewritten as one skinned surface with real palm bones, its gloved forearm built with it (`arm`) so the wrist flows,
  and `hold` for a pen or holder pinched between thumb and finger; `featherrow` `on` an arm; `body.sculpt`; eye `lidR`;
  and `real.drape`, Blender's cloth simulation over a collision copy of the body, with a `cowl` part for a draped
  neckline. A drape adds about four minutes a build.

By hand:
- Only for a project that makes 3D characters: a Python with `pip install bpy==5.2.3` (or Blender 5.2), plus Pillow
  and numpy; network access to api.polyhaven.com and dl.polyhaven.org only when bringing in a new CC0 surface. A page that loads characters keeps a copy of `harness/char-rig/char-model.js` beside its code and has its
  own check hold the copy byte for byte to the kit's.
## 1.10.1, 2026-11-17

Files: sha256 3d2eba72bd62150edb798045cf59c05703274028d286fbdc85a1285453bbd80e

What changed:
- The VR checks (`vr/`, new in 1.8.0) gain placement: `move-scene` (the person can move the scene and it stays),
  `move-menus` (a menu or panel can be moved out of the play space) and `on-table` (a game on one spot sits on the
  table the headset finds, and follows it when the stand-in raises its table from 0.74 to 0.95 m), each played on the
  Quest 3 with the controllers and again with the hands. A page names its moves in `harness.vr.json` (`moves`: reach,
  hold, release and frames steps); the stand-in gains `hold()` (a button down for as long as a grab lasts) and
  `table()`. 36 checks; the selftest breaks the sample 51 ways over nineteen runs.
- `recenter` asks what a person holding the Meta button expects (Meta's VRC.Quest.Functional.9): after a step aside,
  a quarter turn and a recentre, the world is back in front of them, either the view from the head or the picture as
  it began. Before, it only asked that a reset broke nothing, so a page that pins its world where it first put it
  passed.
- `controllers` and `hands` pass a page whose draws stay the same as the input comes because it swaps its own
  things (a dock shown only with nothing in hand), once the picture follows the hands as they move.
- `hidden-quiet` lets a page stay paused once the headset is back on: one trigger (one pinch on the Vision Pro), and
  its sound must be back within 6 s.

By hand:
- Each VR page's entry in `harness.vr.json` gets `moves`: the steps that move its scene and a menu, and `table` (`[]`
  when the page finds the table itself). Until then `move-scene`, `move-menus` and `on-table` fail on it; a page with
  no menu in the headset, or a room to walk around in rather than a game on one spot, skips the check with why.
- A page that passed `recenter` before may fail it now: draw with the reference space the headset resets, or put the
  world back in front of the person on that space's `reset` event.

## 1.10.0, 2026-11-17

Files: sha256 91ca87621962b6f13cd2fc61da0c248fa5139b13457b56e07e058dd9ea8f7eda

What changed:
- SHAAG (Standardized Harness AI Agnostic Generator): the kit now brings an Admin to run the project from, and
  a setup page that walks every step. README-FIRST.md says how; `harness/admin/README.md` is the Admin's manual.
- The Admin (`admin/`, `npm run harness:admin`): a home with a tile for each part, the console as its first tile at
  `/console/` (same owner, book and runner keys), one capability table (`admin/roles.mjs`), an audit log of every change
  (`admin/audit.mjs`), and the project's own tiles (`admin/tiles.mjs`: only the files and routes a tile declares, each
  behind its capability).
- The Team board (`admin/team.mjs`): items between the owner and each AI agent, with the owner's go-ahead in the middle
  of any item between two agents; agent keys (`ha_...`) that read the board and write as their agent, nothing else; a
  red gate run lands on it as tier 1 (P-27).
- The setup page (`start.mjs`, `setup/`, `npm run harness:setup`): one command opens it; each step is read from the
  repository, so it picks up where you stopped; `--status` prints every step for an agent. It answers only at
  127.0.0.1 on its own port, opens only with the code its terminal prints, and never handles a password or key.
- The Security tile (`admin/security.mjs`): 20 checks on the 1st of every month and on Run now, of the Admin's own
  doors, its books on disk, secrets committed to the repository, the live site as a stranger sees it, the domain's
  mail and certificate records and the code; unread is never a pass; a red audit goes on the Team board.
- The Server health tile (`admin/health.mjs`): the site's health address asked every minute, uptime and outages over
  30 days, a smoke test after each reported deploy (a failure goes on the board as tier 1), and the machine's memory,
  CPU and disk. Backups are not in this version.
- The Page errors tile (`admin/errors.mjs`, `admin/public/report-errors.js` for your site): errors from your users'
  browsers, from the sites you list only, grouped, nothing about who kept, 30 days (S-8).
- The Kit tile: the installed version and every version's notes. `admin/store.mjs`: the books' one atomic writer.
- Staff accounts (`admin/accounts.mjs`, `/join.html`, `/signin.html`): the owner adds a member with a role and a
  one-time join code; each member has a password and an authenticator; resets, disable, sign-out and lockouts. The
  Console and the Team board stay the owner's (`console:read` and `team:*` are owner only now).
- Invite codes (`admin/codes.mjs`): shown once, kept as hashes, spent by your app's server with a site key
  (`POST /api/codes/redeem`, `hs_...`).
- The four inboxes (`admin/inbox.mjs`, `admin/public/send-form.js` for your site): Access requests (approving makes
  a one-use invite code), Contact, Help desk (the person reads your replies with a private token) and Feedback (with
  screenshots checked by their bytes). Forms only from the sites you list, a robot trap, limits that refuse, keeping
  times in the code (S-7), and "forget them" (S-16). The Admin sends nothing.
- The AI roles (`ai/`, `npm run harness:ai`, `ai/README.md`): `ai.roles.json` names the provider for art, code and QC
  (or one for all), each provider's model and the environment variable holding its key, never a key (a key-shaped
  field or value is refused). Claude and Gemini adapters over plain https; `harness:ai -- check --live` proves each
  key; each ask's token counts go to `.harness-console/ai-usage-YYYY-MM.jsonl` and the Admin's AI roles tile.
- The console takes an `onDeploy` hook and shows the Admin its runner keys' dates (never a hash).
- The installer copies `admin/`, `ai/`, `setup/` and `start.mjs`, and adds the `harness:admin`, `harness:setup` and
  `harness:ai` scripts;
  the setup page's tiles step also takes the live site's address.
- The selftest proves the Admin, the board and the setup page end to end (`selftest/admin.mjs`), and the AI roles
  against stand-in providers, with no key and no real call (`selftest/ai.mjs`).

By hand:
- Nothing is required. To use the Admin, run `npm run harness:admin` instead of `npm run harness:console` (the same
  data folder; run one or the other, not both). `npm run harness:setup` walks the new steps.
- For the inboxes, list your site in `admin.tiles.json` "site.formsFrom" (or "site.url") and copy
  `harness/admin/public/send-form.js` into it; say the keeping times on your privacy page.
- For the AI roles, run the setup page's AI roles step (or write `ai.roles.json` by hand, `harness/ai/README.md`), put
  each key in its environment variable where your runner and agents run, and run `npm run harness:ai -- check --live`.
- For Security, Server health and Page errors, set your live site in `admin.tiles.json` "site" (the setup page's tiles
  step does it), and for Page errors copy `harness/admin/public/report-errors.js` into your site.

## 1.9.6, 2026-11-17

Files: sha256 3a13fc01f153f13534b16e74d82a113b57a31fe6ab73b16abc24833da6477ba5

What changed:
- `bin/suite-cost.mjs` (P-26): a heavy slot's owner file holds the pid, the suite and a stamp (this boot's id and the
  pid's start time from `/proc`). A slot whose live pid has another stamp, or a stampless one written before this boot,
  is free, so a slot left in a `/tmp` that outlived a restart no longer blocks every heavy suite for good.

By hand:
- Nothing. Slots written by an older kit are read as before, and freed once their pid ends or the machine restarts.

## 1.9.5, 2026-11-13

Files: sha256 cf0545928ffee81497ce929981fd246c2d895c9f6237cb2b20dc5bda8795e5cc

What changed:
- `templates/harness.yml` and `bin/send-run.mjs` (T-12): every red ends its log with its exit code and seconds, and a
  red whose log kept nothing still sends a line that says so and names the run whose job log holds the output, so the
  console's flaky list always has something to read.
- `bin/proven-suites.mjs` (P-6): the machine's identity takes the kernel by its line (`kernelLine`, 6.18), never its
  build tag, so a cloud container's restart no longer throws every kept pass away. Records made before this do not
  match once (the identity changed); the next run on each machine runs every suite.

By hand:
- In a workflow copied from an older template, add the template's `failed: exit code` line after `r=FAIL; fail=1`.
- Expect one full run on each machine after the upgrade (the identity changed).

## 1.9.4, 2026-11-13

Files: sha256 a05ec41b3ebb1623b6c738cca2832f0ce473f136c14360fc0eedf1432da5d1ff

What changed:
- Rule T-12 and `console/book.mjs`: a red whose tail says `[missing tool]` (a pinned program this machine lacks) is the
  machine's and is left out of the flaky count (`MACHINE_FAULT`). The suite still fails; the selftest holds it.

By hand:
- A suite that needs a program it may not find prints `[missing tool]` at the start of the line that says so.

## 1.9.3, 2026-11-13

Files: sha256 086e0abb2170d9a87dc0b15ee0fc8c196619505b39c51c3bbc6cbadeb121fc14

What changed:
- New part `runner/`: `linux-runner-setup.sh` makes a spare x64 machine running Ubuntu Server 24.04 a self-hosted
  runner for one repository (updates, security updates on their own, a restart only while no job runs, a firewall
  that lets nothing in, SSH keys only when installed, never asleep, the clock synced, its own user with no sudo, the
  runner app checked against its SHA-256, a service that starts at power on, its own image stamp, a weekly tidy), and
  `RUNNER.md` says how. Rule P-28: a second runner joins by the label the gate already asks for, with its own name and
  stamp. The installer copies `runner/`.

By hand:
- Nothing for an upgrade. To add a runner, follow `runner/RUNNER.md` on the new machine.

## 1.9.2, 2026-11-12

Files: sha256 ce1396e83a84e43590f01327ff14b3b100509276b22dd9e12cdca3088c57bb9d

What changed:
- Rule P-24 and `templates/harness.yml`: nothing cancels. A newer push to the default branch waits for the run in
  progress instead of cancelling it (the host keeps only the newest waiting), so the default branch deploys at every
  finish. With cancelling on, merges a little closer together than one run's length each cancelled the last one's run
  and nothing deployed.

By hand:
- In a workflow copied from an older template, set the gate job's `cancel-in-progress` to `false`.

## 1.9.1, 2026-11-12

Files: sha256 f1e5109f8e2874f79d8be3482ed997e90351a58fc783255c681cc3196c2fb37f

What changed:
- Rule P-26 and `bin/suite-cost.mjs`: Windows is metered too. One PowerShell, started with the first meter and stopped
  after the last, prints the process table every 2 seconds, and the meters read the newest one (`parseWinTable`,
  `winFeed`, `meterHere`). Windows keeps no finished child's time, so a cost there is a floor. `bin/precheck.mjs`
  meters wherever `meterHere()` says.

By hand:
- Nothing. A Windows precheck now writes costs, so its budgets and estimate start after three runs there.

## 1.9.0, 2026-11-12

Files: sha256 9a62d5c024ee944774af0fda0c259d724557689972af5072f01820b83651dd05

What changed:
- Rule P-27 and the new `bin/red-first.mjs`: the suites most likely to go red run first. After the security suites
  (still first), the loop runs the suites red in the last seven days, then the ones that read the most of what
  changed, then the rest; a writer still runs before its readers, and every suite still runs. `select` writes the
  order, the new `node harness/bin/proven-suites.mjs order` prints it (the config's order when it is missing or is not
  exactly the config's suites with the security suites first), and each record keeps the week's reds (`reds`).
- `record` works out who read what another wrote in the order the suites ran.
- `bin/proven-suites.mjs` is unchanged, so no kept pass is voided; its header still names `list` as the loop's.

By hand:
- A workflow you changed from `templates/harness.yml`: its suite loop reads `proven-suites.mjs order`, not `list`.

## 1.8.3, 2026-11-11

Files: sha256 2430e21fb1d618b7e9e10173f932040a14402fb0717a5bfeb9f088d558188a2e

What changed:
- Rule P-26 and `bin/suite-cost.mjs`: a suite above 4 threads on average gets a note (`notesOf`), no longer a speed
  fault; only a suite over its CPU budget is a fault. How wide a suite runs mostly says how many threads were free.

By hand:
- Nothing.

## 1.8.2, 2026-11-11

Files: sha256 bebea3c2ce460ac2c7bbc0d1d62887696c12bbdb67c79dedc38f793295b0f269

What changed:
- `bin/proven-suites.mjs` is a key file, so any change to it voided every kept pass, and its whole text was its key:
  1.7.0's cost estimate there voided them all. It now holds only what makes or reads a pass (the key files and their
  values, the trace, the record's entries, the choice). Fetching and trusting records, the estimate, the forecast and
  writing the record out moved to the new `bin/proven-gate.mjs`, which is not a key file. The commands are unchanged
  (`node harness/bin/proven-suites.mjs list|reset-paths|select|record|forecast`). Rule P-4 says so.

By hand:
- Nothing. The first gate run after the upgrade keeps no pass (the chooser's key changed once).

## 1.8.1, 2026-11-11

Files: sha256 3ab1bb811a71a0ad65da171550a5e4f59245abac81f0933af83ddd5d1519e919

What changed:
- `bin/suite-cost.mjs watch` reads which suite is running five times a second (it was once a second), so a suite that
  ends in under a second is metered too; on a real run 106 of 261 suites had gone unmetered.
- Rule P-26 says the frame cap goes only where a before and after shows it helps: on one suite whose replays wait on
  frames it cost 2.5 times the CPU and 2.3 times the time.

By hand:
- Nothing.

## 1.8.0, 2026-11-11

Files: sha256 feff2cd4ecef9d16b138dc7f8c38b66a522ff5d9608799dd62e5138181e28152

What changed:
- VR checks with no headset, in `vr/`: `runVr({ base, pages })` plays a WebXR page on a stand-in Meta Quest 3 and a
  stand-in Apple Vision Pro in a real browser (getting in from a press only, both eyes, head tracking, the hands, the
  controllers, look and pinch with no gamepad, passthrough, sound, comfort, frame time, GL objects left behind, the
  way out), and its selftest breaks a sample page on purpose so every check is proved to fail on its own fault.
  `vr/chrome.mjs` finds the browser the way the line does. The design manual and the install manual gain a VR page
  each.
- LESSONS.md: T-33 (a check of sound that waits for a press holds the browser's sound until a press), T-34 (a check
  is proved on a sample broken on purpose), T-35 (and then on the real pages): 125 rules.

By hand:
- Nothing: the installer now copies `vr/` with the rest of the kit's own folders. A project that wants the VR checks
  calls `runVr` from a suite of its own (see `manual/install.html`, the VR page).

## 1.7.0, 2026-11-10

Files: sha256 d980101a5aa3451fcf225343396c052194478c3dba84815b0bd69a3d24911b34

What changed:
- Rule P-26 and `bin/suite-cost.mjs`: every suite is metered while it runs (CPU seconds, threads busy on average and at
  the peak, over its whole process tree, finished children included; Linux), and the cost is kept with its pass in the
  precheck's `runs.jsonl` and the gate's record. From three runs a suite has a budget, 1.5 times its usual CPU and never
  under 30 s; over it, or above 4 threads on average, the run says SPEED FAULT. Each run prints its estimate first and
  says OVER ESTIMATE at once when it is a quarter past it, naming the suite running; with no usual time for more than
  one suite in five it says it has no estimate yet and never alerts. A suite that usually averages 2
  threads or more waits for one of the machine's shared heavy slots (`floor(threads / 8)`, at least one;
  `SUITE_HEAVY_SLOTS` overrides). 122 rules.
- `bin/frame-cap.mjs`: `capFrames(send)` caps a browser check's page at 15 frames a second (`SUITE_FPS`, 0 turns it
  off) by holding its `requestAnimationFrame` callbacks; the browser has no switch that does this.
- `templates/harness.yml`: the suites step starts the meter, takes and releases a heavy slot around a heavy suite, and
  writes the cost table into the run's summary. `bin/proven-suites.mjs select` prints the estimate and sets
  `SUITE_ESTIMATE_SEC` and `HARNESS_HEAVY_SUITES`; `record` keeps each suite's cost.

By hand:
- If your gate workflow is your own copy rather than the template, add the meter's lines to its suites step (the
  template's lines between `costnow=` and the `report` call).
- In a browser check that draws 3D, call `capFrames` before its first navigation. A page that lowers its own quality
  when frames come slowly will lower it under the cap; check that its check allows that.

## 1.6.0, 2026-11-10

Files: sha256 a1df94d0edfb9f6253d78c7f8ce1538534f60f5964353ae0fbe3cdae1fbc2a93

What changed:
- Rule P-25 and `"suites": "package.json"` in `harness.config.json`: the gate's suites can be every `check:` script in
  `package.json`, in its order, less `"offGate"` (each name with why it is not on the gate). Two branches that each add
  a suite then never meet on a list. 121 rules.
- Rule P-4 and `bin/proven-suites.mjs`: a call to the CI host's API tries again on a 429, a 5xx or a dropped
  connection (after 1, 3 and 9 s) before a record is dropped; one 502 used to cost a whole run its kept passes.
- Rule P-4 and `bin/proven-suites.mjs forecast --fetch|<record>...`: on a trial merge, how many passes the gate would
  keep from the recent records (the same choice the gate makes) and the inputs that void the most; a suite that runs
  is now given the newest record's reason, not the last record's.
- Rule P-23: each turn lands the largest safe batch it can, up to a cap the project sets, and a pull request that
  goes alone says why. It used to say up to three that touch different files.

By hand:
- Nothing, unless you want it: set `"suites": "package.json"` and move the scripts you keep off the gate into
  `"offGate"` with why.

## 1.5.0, 2026-11-10

Files: sha256 d29cfc131ca1db8549ba7a0d937abb853e2cb578999ec50e7bdd9cf8d0ebf8d6

What changed:
- `bin/suite-env.mjs` gains `chromeKillsWithoutStop(text)`: the places where a file starts Chrome (a spawn whose
  arguments name `--user-data-dir`) and kills it bare, or never stops it with `stopProcess`. The precheck reads every
  tracked file with it and fails the run on any it names (T-32), so a suite that kills its browser and removes the
  profile at once cannot come back. On the line this kit comes from, two such suites cost one run 129 minutes.

By hand:
- Run `npm run harness:check`. If it names files, change each bare `kill()` of Chrome to
  `await stopProcess(child)` and remove its profile with `removeTree(dir)` (both in `harness/bin/suite-env.mjs`).

## 1.4.2, 2026-11-10

Files: sha256 8c4283a487cd49a47cf9667617d5d1ae506af6fe3d61471bf501db206a6cd357

What changed:
- Rule T-31 says more about a setup a person runs once (lesson SC-69 of the project the kit comes from): before the
  step that ends it (a save that restarts the service and closes the shell) it says what to copy, the part with no
  secret can be printed again by a read-only command, and a refused paste says where the right value is. 120 rules.

By hand:
- Nothing.

## 1.4.1, 2026-11-10

Files: sha256 77713fd050a031354d8eadc2118e0f905a241aafb1831e4ecd6ca5e485e79164

What changed:
- LESSONS.md only. T-1: when the code under test stops waiting by design (a cap on its own wait), the check asks it
  whether it did, never assumes the cap was not reached. T-12: a suite stopped by a polite signal from outside that
  reached it first (its shell says "Terminated") is logged as stopped, not failed, and a red keeps the lines that say
  what failed and how the suite ended.

By hand:
- Nothing.

## 1.4.0, 2026-11-09

Files: sha256 c4f0df11c42f1f828a403262032fc274ca0c421976455b763cd120d81efe97a3

What changed:
- A standard video and audio encoder, `bin/encoder.mjs`: FFmpeg (7.1 on Windows and Mac, 7.0.2 on Linux, full builds
  with H.264, H.265, AV1, VP9, Opus and more), fetched once from the imageio-ffmpeg 0.6.0 wheel on PyPI (a file that
  can never be replaced) into `~/.cache/harness-encoder/`, checked by the wheel's SHA-256 and the program's every time it
  is asked for. Nothing is installed system-wide. `HARNESS_FFMPEG` names an encoder a machine already has instead.
- S-5 gains a line: a program a build fetches is pinned like a library, by an immutable file and its hash.

By hand:
- Nothing. Run `node harness/bin/encoder.mjs --check` once on each build machine: it fetches the encoder and encodes
  a two second test clip.

## 1.3.0, 2026-11-09

Files: sha256 cb98ddcbc2cbe1b6ddd3de0efddbd06c7d56f6c451a703af8f2ba687b596e8d7

What changed:
- `bin/lessons-check.mjs` and rule D-12: the lessons file kept short (1,600 characters a lesson), current (a check or
  file a lesson names must exist; a generated index) and checked (a due date for every lesson no check holds, for a
  weekly cleanup that repeats by itself).
  It reads a `*Held by:*` that a line wrap splits after `Held`.
- Rule P-12 adds the watch for a labelled pull request whose head has no gate run ten minutes after its last change
  (the CI host can drop the event and start nothing).
- One run a head (rule P-24): `templates/harness.yml` groups a pull request's run by its head commit and never
  cancels a run of the same commit; an older head's run stops itself between suites once the head has moved, with the
  token still read only. A late event used to cancel the run its label had started. 120 rules.
- `templates/harness.yml` parses again: its install step's one-line `run:` held a bare ": ", which YAML reads as a
  second key, so GitHub refused the file.
- Rule P-15 says what to do with an older check found outside the gate: bring it up to the code's current rule first,
  then put it in the gate with the files it reads added to the gate's checkout, and prove the run on a copy made like
  the gate's (T-29).
- A new security rule, S-20: a backup that leaves the host is sealed to a public key whose private half only the owner
  holds, its download key is stored only as a hash and can be revoked, copies keep the retention the privacy page
  promises; and a restore runs only with the service held, checks the whole copy first, moves old data aside instead
  of deleting it, and puts a database back only into an empty one.
- T-1 gains a line: every request a check sends has its own time limit, and a missing answer is a failure that names
  the address, so one route that never answers cannot hold a whole run until the runner's wall.

- T-32 gains a line: a suite that runs a program as another account checks that it can pass through its temp
  folder, and uses the machine's own when it cannot.

By hand:
- Bring the gate job's new `concurrency` lines, the suites step's `CI_PR`, `CI_PR_HEAD` and `CI_HEAD_TOKEN` and the
  head check at the top of its loop from `harness/templates/harness.yml` into `.github/workflows/harness.yml`, and the
  install step as a block (`run: |`) if yours came from 1.2.0 or before.
- Run `node harness/bin/lessons-check.mjs --write` once to make the index and the review dates, and list in its
  backlog file the lessons that were over the cap or named nothing that holds them before this version.
- Read S-20 and the new T-1 line.

## 1.2.0, 2026-11-08

Files: sha256 be438250bdcd95da87d43e34be96723427553e94c25392b69d488ed9eb301007

What changed:
- A suite that leaves files in its temp folder now FAILS, on the gate and locally (LESSONS.md T-32); 1.1.0 only
  warned. The failure names up to five of the files, and the folder is still removed. Chrome's own scratch at the
  top of the folder (`org.chromium.Chromium.*` and `.org.chromium.Chromium.*`, or `com.google.Chrome.*` and
  `.com.google.Chrome.*` from Google Chrome: its shared memory and its single-instance lock) is not counted, and only regular files count, as the gate's `find -type f` does.
- `bin/suite-env.mjs` gives suites what they need to clean up: `stopProcess` (SIGTERM, wait, SIGKILL, wait),
  `removeTree` (keeps trying for a few seconds while late writers finish; safe in an exit handler) and `tempFolder`
  (a folder removed when the process exits). The usual leak was a suite that killed its browser and removed the
  profile in the same breath, so the removal failed quietly while the browser was still writing.
- A suite's own temp folder is open like the machine's `/tmp` (sticky, anyone may write) and the run's folder may be
  passed through: in 1.1.0 both were private to the runner's user, so a suite that runs a program as another user (a
  database that refuses root, for one) could not reach its own files there.
- Editing the gate workflow keeps the passes unless the edit changes how a suite runs (LESSONS.md P-4): only the gate
  job through its suites step counts, without its comments. A comment, a trigger, or a change to the steps after the
  suites no longer makes every suite run again.

By hand:
- Bring the new leftover lines of `harness/templates/harness.yml` into `.github/workflows/harness.yml`: the `find`
  that skips Chrome's scratch, the listing of what was left, the `::error::` and `r=FAIL; fail=1`.
- Before upgrading, run the precheck once on 1.1.0 and fix every suite it names as leaving files: on 1.2.0 those
  suites fail. In each, stop the processes it started and wait for them (`stopProcess`) before removing its folders
  (`removeTree`), or make the folders with `tempFolder`.

## 1.1.0, 2026-11-08

Files: sha256 0535a77606e567cc09eb66c27dd86adb175949642fcb7532ab28114cb03514a4

What changed:
- The kit has version numbers, this changelog and `UPGRADE.md`; `VERSION.json` names the version and its date, and
  the installer says which version is installed and which it brings, lists what changed between them and the steps
  they need by hand, and refuses to put an older kit over a newer one unless given `--allow-downgrade`.
- A suite sees a named list of the machine's variables, never the whole environment (LESSONS.md R-11): the
  harness's own key (`HARNESS_KEY`) and any other key on the machine no longer reach a suite. Names compare without
  case; a name that says it holds a secret never passes. A project names more in `suiteEnv`.
- Each suite runs in a temp folder of its own, locally and on the gate (LESSONS.md T-32): what it leaves there is
  named, reported to the console on the suite's row and removed, and the local run's own temp folder goes when the
  run ends. Leftovers are a warning in this version.
- Every suite on the gate runs under a wall limit of its own (`SUITE_LIMIT_MINUTES`, 45), as LESSONS.md P-9 always
  said: a hung suite fails with "timed out" and the run goes on.
- A re-run of a red gate job keeps the first attempt's passes (LESSONS.md P-4).
- New rule R-15: a major harness change carries its way back (a recorded known-good revision, its own revertible
  unit, the reverse rehearsed before promotion). 117 rules.

By hand:
- Bring the new suite loop of `harness/templates/harness.yml` into `.github/workflows/harness.yml` (the installer
  never overwrites your workflow): the `SUITE_LIMIT_MINUTES` setting, the per-suite `st=` temp folder with `TMPDIR`
  and `NODE_COMPILE_CACHE`, the `timeout` around `npm run`, and the leftover lines after it.
- If a suite needs a variable that is not on the list in `harness/bin/suite-env.mjs`, name it in
  `harness.config.json` under `"suiteEnv"` (run the installer with `--add-config-keys` to add the empty setting). A
  key or token is never given to a suite: a suite that needs a test credential makes its own.
- Fix any suite the first run names as leaving files in its temp folder: it must remove what it makes.

## 1.0.0, 2026-11-05

Files: not recorded

What changed:
- The first release: the rules (LESSONS.md), the local precheck, the gate workflow that keeps a suite's pass only
  when nothing it read changed, the console with four lights, the installer, the manuals and the selftest. Kits
  downloaded before 2026-11-08 carry no version in `VERSION.json`; count them as 1.0.0.

By hand:
- Nothing: a first install follows `README-FIRST.md` and the six steps the installer prints.

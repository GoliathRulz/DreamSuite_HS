# How to Use Amazing3D


Amazing3D is the 3D studio in your Admin, at `/amazing3d/` (the Amazing3D tile; the owner and the `admin` role
see your models). This guide is the studio's whole help: **Help, How to Use** in the studio shows every topic below, and
the **Ask** box at its top (the help chat, Powered by Avalon) answers from these same topics, in the page, with nothing
sent anywhere. Each topic ends with **Try this**: small things to do right now to learn it by hand.

How this file is read by the help chat: each `###` topic with a `<!-- help ... -->` line under it becomes one entry
(`node harness/amazing3d/help-pack.mjs` writes `harness/amazing3d/studio/help-pack.js` from it; the kit's selftest
fails when the two differ). The lines starting `- ` after **Try this:** become the entry's Try this list.

## Start here

### What Amazing3D is
<!-- help id="what" ws="all" keys="about, studio, what is, start, begin, new here" -->
Amazing3D is the studio where every 3D piece of your project is found, looked at, shaped, animated, checked and kept:
characters and creatures, objects and buildings, complex machines, and landscapes. It runs in the browser. The 3D
view stays on screen the whole time; the workspaces around it change with the work you are doing.

Nothing you do here changes a game until it is published through the library's gate: the Original of every model is
kept, and edits happen on working copies.

Try this:
- Open Help, Walkthrough for the seven-step tour of the screen.
- Press Ctrl K (Cmd K on a Mac) and type the name of a character you know.
- Open Help, About Amazing3D to see the release and the versions it runs on.

### The screen at a glance
<!-- help id="screen" ws="all" keys="layout, screen, parts, where is, find, bar, toolbar, status bar" -->
From the top: the **menu bar** (File, Edit, View, Model, Animate, Queue, Window, Help, then Working on, Search
everything and, on a phone, Menu), the **toolbars** (rows of icon buttons), the **workspace tabs**, then the work
itself: the library or the workspace's panels on one side, the **3D view** in the middle, the **inspector** on the
other side. At the very bottom, the **status bar** says the open piece, the workspace, how many pieces are on the
shelf, the last thing that happened, the Rig Kit moves version and the Amazing3D release.

Try this:
- Hover any toolbar button: its name and shortcut show.
- Watch the status bar while you open a piece; it names the piece.
- Open View and switch a toolbar off, then on again.

### Picking the kind of work
<!-- help id="kind" ws="all" keys="working on, kind, characters, objects, machines, complex machines, landscapes, lands, shelf" -->
**Working on** at the top right (and in Model, Kind of work) picks Characters, Objects, Complex Machines or
Landscapes. It opens the library on that shelf, and sets what Build, Fit to Art and Versions say for that kind:

- Characters: body, face and skin; fit to art, then the PC and Phone versions.
- Objects: physics (mass, collider, bounce); the versions under the Rig Kit budget for the kind.
- Complex Machines: physics and moving parts; PC 80,000 triangles, Phone 30,000.
- Landscapes: sculpt, paint, water and walk; a land is made from its seed on the device, so it has no file versions.

Try this:
- Switch Working on to Landscapes, then open Build.
- Switch back to Characters and see Build change to body, face and skin.

### By device: PC, tablet and phone
<!-- help id="devices" ws="all" keys="phone, tablet, pc, mobile, ipad, iphone, small screen, touch, layout by device" -->
The layout is picked from the window and the pointer, again every time the window changes size:

| Layout | When | What changes |
| --- | --- | --- |
| PC | wider than 1180 with a mouse | the whole window, a compact top, the view as tall as the screen allows |
| Tablet | 721 to 1180 wide, or any touch screen too big for a phone | one column, 44 px touch targets |
| Phone | 720 wide or less, or a touch screen 500 or less on its short side | the view first, every menu under the **Menu** button, the workspaces in a bar at the bottom |

Each layout keeps its own toolbars and panels, so hiding a toolbar on the phone does not hide it on the PC.

Try this:
- Make the browser window narrow and watch the menu bar turn into the Menu button.
- On a phone, press Menu and open the View group.

## Menus, toolbars and keys

### The menu bar
<!-- help id="menus" ws="all" keys="menu, menu bar, file menu, edit menu, view menu, model menu, animate menu, queue menu, window menu, help menu" -->
Every command in the studio is in a menu, so nothing has to stay on screen to be found:

- **File:** New working copy, Open from the library, Import a GLB into Author, Author a working copy of the open
  piece, Reopen an Author project, Save, Export (GLB, OBJ, STL, 3MF, Original GLB from Author), Leave for the entry screen.
- **Edit:** Undo, Redo (in Author), Reset the body, Fix the pose, Reset the physics, Start the cues again from their
  kinds.
- **View:** Fit, Grid, Wireframe, Turntable, Shadows, Full screen view, Light (Day, Dusk, Night), Toolbars, Panels,
  Fold or Open every inspector section, Reset the layout.
- **Model:** Kind of work, Build, Author a working copy, Materials, Library gate, Rig Kit rules for this build, Fit to
  Art, Versions.
- **Animate:** Play or stop the move (Play the action in Author), Stop, Signature attack, Power attack, Moves and
  Sound and FX, Sound and FX cues, Author a new action.
- **Queue:** Request queue (where models to make are kept), From a picture.
- **Window:** every workspace, Pop out to another screen (each pane), Put every pane back.
- **Help:** How to Use, Walkthrough, Keyboard shortcuts, Search everything, Reference sheet prompts, What's new,
  About Amazing3D.

A greyed item cannot be used yet, for example Export with no piece open. Click a menu to open it; once one is open,
moving the mouse along the bar opens the next; the arrow keys walk the bar and the items, Enter picks, Esc closes.

Try this:
- Open File with no piece open: Save and Export are greyed. Open a piece and look again.
- Open a menu, then press the right arrow key to walk to the next one.

### Toolbars
<!-- help id="toolbars" ws="all" keys="toolbar, toolbars, icons, buttons, hide toolbar, show toolbar, icon bar, right click, move toolbar, float, dock, bottom, my tools, custom" -->
Seven toolbars, each switched on or off in **View, Toolbars** or by a right click on any toolbar, and remembered for
this device:

- **Standard:** new working copy, open from the library, import a GLB, save, export GLB, undo, redo (in Author),
  and pop out this workspace's pane.
- **View:** fit, grid, wireframe, turntable, shadows, full screen. Hidden in Author, which has its own view controls.
- **Weather and light:** the weather, its amount, wind and direction. Off at first.
- **Moves (Library and Animate):** a Move list, play and stop.
- **Brushes (a land):** look, raise, lower, smooth, flatten and paint, and Walk the land.
- **Author (in Author):** fit the working copy, play and rewind the action.
- **My tools:** your own buttons. Right-click any command in a menu to add it; right-click its button to take it off.
  It shows once it has a button.

**Right-click any toolbar** for the list of toolbars to tick, and to put that toolbar **along the top**, **along the
bottom** or **floating**. A floating toolbar has a grip on its left: drag it anywhere, or focus the grip and use the
arrow keys (Shift moves it further). Where each one goes is kept for this device, and it stays on screen when the window
gets smaller. On a phone every toolbar stays along the top. View, Reset the layout puts them all back.

A toolbar button presses the same control as its menu item, so they always agree: when Grid is on, its button looks
pressed and its menu item is ticked.

Try this:
- Turn on View, Toolbars, Weather and light, then turn it off again.
- Turn on Grid from the toolbar, then open View: Grid is ticked.
- Right-click the View toolbar, pick Floating, and drag it beside the view.
- Open View, right-click Fit: a Fit button appears on My tools.

### Panels and folding sections
<!-- help id="panels" ws="library" keys="panel, panels, hide panel, inspector, fold, collapse, sections, less on screen, declutter" -->
**View, Panels** shows or hides the Library, the Inspector, Moves, and Sound and FX, per device.
Inside the inspector every section folds: press the small arrow next to a section's name. Tags, Materials and Files
start folded. **View, Fold every inspector section** and **Open every inspector section** do them all at once, and
**View, Reset the layout** puts this device back as it started.

Try this:
- Open a piece and fold its Library gate section, then reload the page: it stays folded.
- Hide the Library panel from View, Panels, then show it again.

### Real materials
<!-- help id="real-materials" ws="library" keys="real materials, realism, scan, stone, wood, thatch, metal, texture, shade, dress" -->
A still model whose materials have names the library knows (stone, plaster, thatch, slate, wood, bark, brick, iron,
cloth, hide and more) shows a **Real materials** button under **Materials** in the inspector. It lays the real scanned
picture of each one over the model in its own painted colours, and adds the shade its own shape makes in its corners.

It is a look: the model's files and its downloads stay as they were built. Press the button again to see the model as
built. A model with bones does not show the button.

Try this:
- Open a Battlefield building, unfold Materials and press Real materials, then press it again to compare.

### Keyboard shortcuts
<!-- help id="keys" ws="all" keys="keyboard, shortcut, shortcuts, hotkey, keys, ctrl s, ctrl z, save key, control" -->
Help, Keyboard shortcuts shows them all. On a Mac, Cmd stands for Ctrl and Option for Alt.

| Keys | Does |
| --- | --- |
| Ctrl S | Save (what is saved depends on the workspace: Author project, cues, body, physics or land) |
| Ctrl O | Open from the library |
| Ctrl Alt N | New working copy (Ctrl N belongs to the browser) |
| Ctrl Shift O | Import a GLB into Author |
| Ctrl E | Export a GLB |
| Ctrl Z, Ctrl Y | Undo, Redo (Author) |
| Ctrl K | Search everything |
| Space | Play or stop the move |
| F | Fit the view |
| G, W, T | Grid, Wireframe, Turntable |
| Shift F | Full screen view |
| ? | How to Use |
| Left, Right | Move along the workspace tabs |
| Esc | Close a menu, the search, a help box or the walkthrough |

Single letters do nothing while you type in a box, or while you walk a land (W, A, S and D move you there).

Try this:
- Open a character and press Space to play its first move, then Space again to stop.
- Press G twice and watch the grid go and come back.

### Save, export and undo
<!-- help id="save" ws="all" keys="save, ctrl s, export, glb, obj, stl, 3mf, 3d print, printing, download, undo, redo, ctrl z, keep my work, lose work, delete, bin" -->
**Save** (Ctrl S, File, Save) saves what the workspace is working on: the Author project in Author, the cue file in
Sound and FX, the body settings in Build for a character, the physics for an object or machine, the land file for a
land. When there is nothing to save, Save is greyed.

**Export** (File, Export) downloads the open piece as **GLB** (Ctrl E), **OBJ**, **STL** or **3MF** (for 3D printers: each
part an object with its colour, in millimetres, standing on the plate); in Author, Export
working GLB downloads the edited copy and Original GLB from Author the exact starting model. A piece's own files are
also under Files in the inspector.

**Undo** and **Redo** (Ctrl Z, Ctrl Y) step through Author's changes. Outside Author, each panel has its own Reset
(Edit, Reset the body; Reset the physics; Start the cues again from their kinds). The kit has no bin: a piece leaves
the library when you take it out of `assets/models/library.json`.

Try this:
- Open a piece and use File, Export, OBJ.
- In Author, make two changes, then press Ctrl Z twice and Ctrl Y once.

### Search everything
<!-- help id="search" ws="all" keys="search, find, palette, command, ctrl k, look for, where" -->
**Ctrl K** (Cmd K), the Search everything button, or Help, Search everything opens one box that finds a piece by
name, a workspace, a kind of work, a view switch or the help. Type a few letters, use the arrow keys to pick, Enter
to go.

Try this:
- Press Ctrl K and type "wire" to find Wireframe.
- Press Ctrl K and type "queue" to jump to the Queue workspace.

### The phone Menu
<!-- help id="phone-menu" ws="all" keys="phone menu, menu button, mobile menu, sheet, where are the menus on phone" -->
On a phone the menu bar folds into the **Menu** button. It opens a sheet with the same groups as the menu bar (File,
Edit, View, Model, Animate, Queue, Window, Help); tap a group to open it. The workspaces sit in a bar at the bottom.

Try this:
- On a phone, open Menu, then Help, then Walkthrough.

## The workspaces

### Library
<!-- help id="library" ws="library" keys="library, shelf, ours, kit rules, lands, surfaces, open a model, find a model, add a model, library.json" -->
**Ours** is your project's pieces, listed in `assets/models/library.json` with their files under `assets/models/`;
**Kit rules** is every lesson the Rig Kit has paid for; **Lands** and **Surfaces** are the ground. Search names, tags
and notes, then pick a category. A piece opens in the view with its facts, its library gate, its tags, materials and
files. A new project starts with an empty library; the studio's checks say what a piece's entry needs (its files, at
least three tags, its three versions for a GLB) when one is not right.

The kit carries no **Free shelf** of outside models, and no bin: to take a piece out, take it out of the library file.

Try this:
- Search Ours for a creature, open it and read its library gate.
- Open a piece's Files section and download its GLB.

### Parts, shape guides and game-ready versions
<!-- help id="parts" ws="library" keys="parts, part picker, pick a part, one part, show alone, isolate, download a part, 3mf, 3d print, shape guide, guide, box, voxel, block-out, bounding box, stretch, game-ready, game ready, budget, triangles, pc version, phone version, uv, bake, normal map, roughness, metal, svg, drawing, logo, sign, extrude, shapeguide, gameready, svg3d" -->
Under the open piece in the inspector:

- **Parts** lists every part of the piece with its triangles. Pick one from the list, or press **Pick in the view** and
  click it on the model: it is boxed in gold. **Show this part alone** hides the rest (press again to bring them back),
  and **OBJ**, **STL** or **3MF of this part** downloads that part on its own, where it stands in the piece.
- **Shape guide and game-ready**: **Open a guide file** reads a guide the Rig Kit made (`tools/shapeguide.py make`, the
  figure's box and a block-out of cells from the carve of its art). It is read on this machine, never sent. The guide
  is drawn over the piece (the box in gold, the cells in teal), and the piece is measured against it as the kit does:
  how far each axis would stretch to fill the box, and the share of points outside the cells. Over 25% stretch means
  the wrong shape for that figure; points outside are pulled back in by the kit's `fit`. The commands under it make the
  guide, lock a shape to it, make the PC and phone versions (`tools/gameready.py`: under the triangle budget with every
  point of the head kept, one UV atlas, colour, normal, roughness and metal maps baked) and turn a drawing into a solid
  (`tools/svg3d.py`: an SVG's filled shapes given depth and a rounded edge, holes and colours kept).

Try this:
- Open a character, press Pick in the view and click its head, then Show this part alone.
- With a part picked, download its 3MF and open it in a slicer.
- Copy the game-ready commands for the open piece and read the budget each one asks for.

### Build
<!-- help id="build" ws="build" keys="build, body, sliders, face, skin, land, brushes, water, grass, physics, mass, collider, bounce, friction, drop, walk, walk around, seed, sculpt" -->
Build changes with the kind of work:

- **A character:** body sliders, a face swap and skin tones, then **Save settings**. **Reset** puts the body back.
  When a pose breaks a Rig Kit rule, the panel says so and **Fix pose** fixes it.
- **A land:** **New seed**, the brushes (look, raise, lower, smooth, flatten, paint), water and its level, grass and pieces
  (**Repaint ground**, **Replant**); **Walk** to stand in it (W, A, S, D); **Save land file** or **Download GLB**.
- **An object or a complex machine:** mass, collider, bounce and friction; **Drop** to test it; **Show collider** to
  see it; **Save physics**.

Try this:
- Open a land, press New seed, then Walk and look round.
- Open an object, raise its bounce and press Drop.
- Open a character, move a body slider, then Edit, Reset the body.

### Rig: bones, mirror, weights and moves
<!-- help id="rig" ws="rig" keys="rig, rigging, skeleton, bones, joints, mirror, symmetry, add bones, tail, ears, jaw, mouth, wings, four arms, fingers, thumb, skin weights, weights, paint weights, weight brush, brush, face points, eyes, eyelids, brows, ear, nose, mouth corners, picks, size, stride, timeline, meshprep, meshblend, rigpicks, paintweights, joints.py, addbones" -->
**Rig** works on the open piece in eight steps, down the panel beside the view. The view draws its **skeleton** over
the model, a line from each bone to its parent and a dot on each joint, and it follows every move.

1. **Stand it up:** the model's height, width and depth and its skeleton, if it has one. On your build machine the Rig Kit stands
   any model in its own frame first (`tools/meshprep.py`).
2. **The skeleton:** every bone by name. Pick one and it turns white in the view; **Bones shown** hides or shows them.
   A model with no skeleton gets one guessed from its shape on your build machine (`tools/joints.py`).
3. **Mirror and check:** each left bone against its right twin, mirrored across the body's middle. A pair more than 3%
   of the height off its mirror is **red** in the view and listed; **Copy right onto left** (or left onto right) puts
   the side that is right onto the other in your build machine command.
4. **Add bones:** pick **Tail**, **Ears**, **Jaw**, **Wings** or **Second arms**, or type them, as in "add a tail with 6
   bones and ears". The words are read here, from the Rig Kit's own fixed word list, with no AI: **Understood** says
   what it will add and **Not understood** says every word it did not know. **Tail bones** sets how many. The new bones
   are drawn in **gold** as a preview by the body's proportions; the kit places each one from the model's own points.
5. **Fingers:** how many fingers and a thumb each hand has now; **4 fingers** or **3 fingers** for the kit's hands. The
   model wears its own look for them (`tools/meshblend.py`), so a model with no painted art views is rigged too.
6. **Face points:** every face gets its own bones (lids, brows, mouth, nose, ears). The kit finds most of them by itself;
   a painted eye, or an ear that is part of the skin, it finds from points you pick. Press **Pick** beside a point, then
   click it on the model (an ear takes two clicks: its root, then its tip); **Eye size** sets how big the eyes are.
   **Not on this model** skips a part the model does not have. Left is the figure's own left. The points show in gold.
7. **Skin weights:** **Show the weights** colours each point by the bone that moves it most. Pick a bone in The skeleton
   to see its own weights: gold where it moves the skin fully, dark where it does not. A point no bone moves is red,
   and the checks line counts them: such a point stays behind when the body moves. With a bone picked, **Paint** it on
   with the brush: **Add** gives the patch more of that bone, **Take away** less, **Brush** sets its size and
   **Strength** how much each stroke gives. The view shows the paint at once, and no point is ever left on no bone.
8. **Moves:** play a move in the Moves panel under the view; **Stride** makes the walks and runs step longer or
   shorter, **Size** draws the model bigger or smaller (and stands it at that height in the Rig Kit), and the
   **timeline** runs with the move, its keys marked when the move has them.

The **checks line** under the steps always says the bones, the mirror and the points on no bone. **On your build machine** is
the Rig Kit command for the step; **Copy the whole rig** copies every step from standing it up to the skin weights.
**Copy the picks** copies the face points and painted strokes: save them beside the model as `<piece>-picks.json`, and
the kit turns them into its own frame (`tools/rigpicks.py`), gives the face points to the skin step and lays the paint
onto the build after it (`rig/paintweights.py`).
Nothing here changes the library: the rig is made on your build machine and comes back as a new version.

Try this:
- Open a character, go to Rig, then Mirror and check, and see whether every pair matches.
- In Add bones, type "a long tail with 6 bones and a mouth", press Add, and read what it understood.
- In Skin weights, show the weights, then pick the head in The skeleton and look at the neck.
- In Face points, pick the left eye on the model, then copy the picks.
- In Skin weights, pick a thigh in The skeleton, press Paint and brush over the hip.
- In Moves, play the walk and drag Stride to 130% and Size to 80%.

### Author: shape a working copy
<!-- help id="author" ws="author" keys="author, working copy, edit model, edit mesh, transform, move part, rotate, scale, material, tint, metal, roughness, vertex, new scene, import glb, add part, box, sphere, cylinder" -->
Author edits a **working copy**. Your Original is never changed and the library does not change until something is
published. Get a copy in one of three ways:

1. **File, Author a working copy of the open piece** (or Model, Author a working copy): the open piece, copied.
2. **Import GLB** (Ctrl Shift O), or drop a GLB on the Author view: a model from another editor or asset library.
   It must be one self-contained GLB under 128 MB; Draco and Meshopt compression, outside texture files, FBX, OBJ
   and loose glTF are refused, and the refusal says why.
3. **New scene:** start empty and add Box, Sphere or Cylinder parts.

Then pick a **part or joint** and change its **Transform** (position, rotation in degrees, scale) and press **Apply
transform**; change its **Part material** (colour tint, metalness, roughness) and press **Apply to this surface**;
or pick a **mesh primitive** and **vertex index** and **Move vertex**. **Undo** and **Redo** (Ctrl Z, Ctrl Y) replay
the changes from the Original.

Drag to turn the view, right-drag to pan, scroll to zoom; **Fit view** frames it again.

Try this:
- Press New scene, Add part (Box), then set its scale to 2, 1, 1 and Apply transform.
- Open a character, File, Author a working copy, pick its head joint and turn it 20 degrees on Y.
- Make a part look like metal: metalness 1, roughness 0.3, Apply to this surface.

### Author: sculpt and paint with brushes
<!-- help id="author-brushes" ws="author" keys="brush, sculpt, grab, smooth, inflate, push in, mirror, paint, colour, color, touch up, touch-up, pick colour, clear eye, painted eyes, paint from art, art, projection" -->
Open a working copy, then pick a brush under **Brushes**. A drag on the model works the brush and is one step to undo;
a drag beside the model still turns the view. On a phone one finger brushes, and Turn view gives you the finger back.

- **Grab** pulls a place where you drag it. **Smooth** rubs out lumps. **Inflate** puffs the surface out, and with
  **Push in** presses it down. Seams, hard edges and touching parts stay closed, and the rig and its actions stay.
- **Paint** lays your colour on the surface, across texture seams. **Pick from model** takes a colour already there.
- **Clear eye** removes a painted eye: set the size to just cover it and click its middle. The skin around it fills it.
- **Size** and **Strength** set the brush. **Mirror left and right** does both sides at once. **Work on** picks one
  part and hides the rest, for example the head without its eyeballs; Show the rest too brings the others back.

**Paint from the art:** choose the front, side or back picture the model was made from, on a plain or clear ground and
in the same pose, and press **Paint from the art**. Each picture colours only what it can see. The outline match says
how well each picture stands with the model: under 85% it warns you, because colours will land in the wrong place. An
arm that hangs in front of the body in the side picture can print on the body: touch it up, or leave the side picture
out. The model's own eyes keep their paint. No AI is used.

A part with no texture map cannot be painted, and the status line says so: make its PC version first, which unwraps it.
Paint joins the project when you change brush, save or export.

Try this:
- Author a working copy of a character, pick Inflate, tick Mirror and rub one cheek.
- Pick Paint, press Pick from model, click the shirt, then paint out a mark on it.
- Pick the head under Work on, then Clear eye, and click a painted eye.

### Author: the parts library
<!-- help id="author-parts" ws="author" keys="parts, parts library, my parts, piece, pick piece, hat, reuse, add part from library, keep part, download piece" -->
Take a hat, a buckle or a bag from one model and put it on another.

1. Pick **Pick piece** and click the piece. It lights up. A piece is what is joined together: a hat modelled as one
   with the head comes with the head.
2. Under **Parts library**, name it and press **Keep in my parts**, or **Download piece** for a GLB of its own.
3. Open a working copy of the other model, choose the part under **My parts** and press **Add to model**. It lands
   where it stood on the first model; move, turn and size it with **Transform**.

**Add the open library piece** adds the whole piece open in the Library, and **Add a part from a GLB** adds a file.
A part keeps its texture and material, and its own skeleton if it has one; its actions stay behind. My parts live in
this browser only, so download the ones you want to keep for good.

Try this:
- Open a prop in the Library, go to Author with a character open, and press Add the open library piece.

### Author: actions, the rig and keeping your work
<!-- help id="author-keep" ws="author" keys="action, animation, pose a, pose b, loop, show rig, bones, play action, save project, reopen project, export working glb, download original" -->
**Create an action:** pick a part or joint, set its Transform and **Capture pose A**; change it and **Capture pose
B** (the same part), give it a name and loop seconds, and **Create looping action**. It loops A to B to A. Pick it
under the view and **Play**; **Rewind**, the speed (0.25x to 2x), **Loop** and the **Action time** slider let you
study any moment. **Show rig** draws the skeleton through the skin.

**Keep your work:** **Save editable project** (Ctrl S in Author) downloads the project; **Download Original GLB**
keeps the exact starting model, because a project reopens only against that same Original (its SHA-256 is checked).
**Reopen project** loads a project again. **Export working GLB** (Ctrl E) downloads the edited model with its actions.
An export is a draft: it is not approved until its art, rig, Original, PC and Phone and in-game checks pass.

Try this:
- Make a two-second "nod" on a head joint: pose A at 0 degrees, pose B at 15 degrees on X.
- Turn on Show rig and play an embedded move.
- Save the project, reload the page, then Reopen project with the Original.

### Animate: moves
<!-- help id="animate" ws="animate" keys="animate, moves, walk, run, idle, attack, signature attack, power attack, test moves, play, stop, speed, glitch" -->
The moves under the view play every move the piece has: walks and runs, waiting moves and attacks. Every creature has
its own **signature attack** and, where it has one, a **power attack** (Animate, Signature attack and Power attack).
A humanoid also gets twelve **test moves** (reach, toe touch, lunge, side bend, twist, high knees, jumping jacks,
kneel, look around, arm circles, kick, jump) that check a new skeleton for glitches: clothes through the body, feet
through the floor, joints that fold the wrong way. Speed changes how fast a move plays; **Stop** ends it.

Try this:
- Open a creature and play its signature attack, then its power attack.
- Play the jumping jacks test move at half speed and watch the shoulders.

### Damage: a machine that breaks
<!-- help id="damage" ws="library" keys="damage, break, broken, wheel, hit, smash, crash, destroy, physics, parts, armour, armor, machine, wreck, mend, repair, bench, breakable, draft" -->
A machine whose library entry names a damage file has a **Damage** box in the inspector. The box says how many hit
points it has left and what still works.

- **Click to hit** is on: click a part and it takes a hit of the size on **Hit strength**. It dents, cracks and
  scorches where you clicked; at no hit points it breaks off, falls and lies there, and the machine leans on what is
  left.
- **Damage** hurts the whole machine at once, as a game with one pool of hit points shows it. **Parts** has a slider for
  each part.
- **Drive** turns the wheels: a bent one wobbles and is slower, and a machine that cannot move stands still.
- **Replay hit** plays the last hit again. **Mend** gives the machine back whole.

- **Make it breakable** shows on a machine with no damage file yet, when its bones name wheels, cogs, turrets, doors and
  the like. It drafts a file from them, and you can hit, drive and break the machine at once. **Save damage file** keeps
  the draft: correct its names, weights and hit points, then `bake` works out how each part really falls. Until then
  parts drop by a simple rule.
- Search the library for **breaks apart** to find every piece that has a damage file.

Nothing you do here changes the library: downloads are always of the whole machine after Mend.

Try this:
- Open a machine that has a Damage box, click a front wheel until it breaks and watch that corner drop.
- Pull **Damage** slowly to the end, then press **Mend**.

### Animate: Sound and FX
<!-- help id="sound" ws="animate" keys="sound, fx, effects, cues, timeline, audio, record sound, upload sound, preset, impact, dust, roar, swipe, splash, cue file" -->
**Sound and FX**, under the moves, gives each clip sounds and effects on a timeline. Click the line to add a cue;
drag it, or use the arrow keys, to move it. Pick a preset, or **record** or **upload** a sound of its own. Play the
clip to hear and see them. Keep the cue file in this browser (Ctrl S here) or download it to sit beside the model,
where every game plays it. Its bar has **Full**, **Compact** (the clip, Play and the timeline only) and **Hide**,
remembered in this browser, and **Sound** and **Effects** switches that turn the preview off here only. Edit,
**Start the cues again from their kinds** rebuilds the cues from each clip's kind. More in
`docs/amazing3d/SOUND-AND-FX.md`.

Try this:
- Open a creature's attack, add an impact cue where the blow lands, and play it.
- Switch the bar to Compact, then back to Full.

### Fit to Art: the self-run
<!-- help id="fit" ws="fit" keys="fit to art, self run, selfrun, compare with art, five tries, ledger, escalate, blender, build machine command, learned" -->
The self-run fixes a model on its own: it renders the model, compares it with the front, side and back art, changes
it, and tries again, up to **five times**. Each try is kept in a ledger, and what worked is learned for the next model
of that family. Only after five tries does it ask for help: the Rig Kit's own Blender scripts first, then AI only with
the owner's spending OK. The panel shows the stages for the kind (characters: fit, then tiers; objects and machines:
tiers; landscapes: none yet) and the command to **copy and run on your build machine** (`npm run harness:selfrun`).
More in `harness/amazing3d/SELF-RUN.md`.

Try this:
- Open a character, go to Fit to Art and copy its command.
- Read the stages listed for an object, then for a character, and see how they differ.

### Versions: Original, PC and Phone
<!-- help id="versions" ws="versions" keys="versions, original, pc, phone, triangles, budget, tiers, lod, 60000, 20000, device version" -->
Every model has an **Original** (the full, detailed build), a **PC** version and a **Phone** version; the game loads
the one for the player's device. A character or creature: PC 60,000 triangles, Phone 20,000. A vehicle or machine:
Phone 30,000, PC under the Rig Kit budget for its kind. The face keeps its triangles; the cuts come from where players
do not look. The panel shows each file of the open piece and whether it is made.

Try this:
- Open a character in Versions and check all three files are made.
- Open a landscape: it has no file versions, because it is made from its seed.

### Queue
<!-- help id="queue" ws="queue" keys="queue, request, request queue, add a request, make a model, where requests go" -->
The kit has no request queue of its own: keep your own list of models to make, with each model's sheets and build in
your own folders. The **Queue** workspace says so, so a menu that leads there never leaves you on an empty screen. In
the Amazing3D app, the Queue and **Fit to Art** point to the app's **Models** window instead: **Make it all** turns
front, side and back art into a model with its PC and Phone versions, adds it to the library and runs its checks.

Try this:
- In the Amazing3D app, open Fit to Art and press Open Models in the app.

## From a picture: the image set

### How a picture becomes a model
<!-- help id="picture" ws="picture" keys="from a picture, picture, import picture, image to 3d, new model from picture, views, download views, fit command" -->
**From a picture** turns a picture you already have into the art your model is built and fitted to, on your own
machine:

1. Give it a **name**. The name becomes the file names of its views.
2. Make the **image set** with your own AI image tool (the next topics) and pick each sheet in the page. Amazing3D
   checks each one in the browser; nothing is uploaded and nothing is stored.
3. A sheet that passes is cut into its views right there, one picture a view with the background made see-through:
   **Download** each one (`<name>-front.png`, `<name>-side.png`, and so on; clothes-off views are `<name>-bare-...`).
4. Build the model with the character rig (`harness/char-rig/README.md`), looking at the views.
5. Copy the command under **Fit your model to the views** and run it in your project: the self-run fits the model to
   the front, side and back views by itself (**Fit to Art**).
6. Add the finished model to `assets/models/` and its entry to `assets/models/library.json`; the studio shows it on
   the next load.

Try this:
- Type a name, pick a Sheet 1 picture and download its Front view.
- Read the command under Fit your model to the views and find your name in it.

### The image set: seven views up front
<!-- help id="image-set" ws="picture" keys="image set, seven views, 7 views, sheets, sheet 1, sheet 2, turnaround, front side back, three quarter, views, labelled, labeled" -->
A character, creature or bird is built from **seven views** of it, made by **your own AI** from **our prompts**, so
Amazing3D never paints a picture and spends nothing on one. The seven come on two sheets:

- **Sheet 1 (needed):** Front, Side, Back, left to right.
- **Sheet 2 (needed):** Front 3/4 left, Front 3/4 right, Back 3/4 right, Back 3/4 left, left to right.

Each sheet is one picture with its figures side by side on a flat green (or magenta) background. The **order is the
label**: the page cuts each sheet into its views by place, left to right, so it knows exactly which view is which
without any words on the picture. The prompts forbid words, letters and logos for that reason.

Steps, as the page shows them:

1. Have any picture of the character: a drawing, a painting, a photo of a toy, a screenshot.
2. Open your own AI image tool (one that takes an attached picture). Attach your picture, press **Copy prompt** for
   Sheet 1, paste it in and send. Save the picture it makes.
3. For Sheet 2, attach the Sheet 1 picture it just made, copy the Sheet 2 prompt, paste it in and send. Save it.
4. Pick each picture on its sheet. Amazing3D checks each one.
5. Optional: top and bottom, and the clothes-off base body.

Try this:
- Press Copy prompt for Sheet 1 and paste it into a note to read it whole.
- Open Help, Image set prompts to see the two needed prompts together.

### Checking a sheet, and when it says Not yet
<!-- help id="sheet-check" ws="picture" keys="not yet, look again, check failed, wrong number of figures, background not flat, magenta, green background, chroma key, sheet check" -->
When you pick a sheet, Amazing3D reads it in the page (nothing is uploaded): the **background colour** at its edges
and the **number of figures** standing side by side. **Looks right** means it is. **Not yet** says what is wrong:

- "The background is not flat green or magenta at the edges": ask your AI again with the prompt as it is.
- "It shows 2 figures ... this sheet needs 3": two figures touch, or one is missing. Ask again; "clear space between
  them" is in the prompt for this.

A sheet that is not right gives no views, because cutting it would give the wrong ones. If the character
itself is green, choose **Magenta** for the background before you copy the prompts, so the background never matches
the character.

Try this:
- Switch the background to Magenta and copy Sheet 1 again: the prompt now asks for magenta.
- Pick a photo with a busy background on Sheet 1 and read what Not yet says.

### Optional: top and bottom
<!-- help id="topbottom" ws="picture" keys="top, bottom, top view, bottom view, underside, from above, from below, optional sheet" -->
The **top and bottom** sheet is optional: two figures, left to right, the character seen from directly above and
from directly below, the head toward the top edge in both. Attach Sheet 1 in your AI with its prompt. It helps most
with wide hats, wings, shells and the soles of feet.

Try this:
- Make the top and bottom sheet for a bird and see how much it shows of the wings.

### Optional: clothes off, the base body
<!-- help id="bare" ws="picture" keys="clothes off, clothing off, base body, base model, naked, underwear, bare, without clothes, outfit off" -->
The **clothes-off** sheets are optional: the same Sheet 1 and Sheet 2, with all clothing, glasses, jewellery, bags and
props taken off, so the build has the **base body** to build under the clothes. Before you copy the prompt, fill in
the **[brackets]**: the base-body swimwear, a core rule: a plain, modest sporty bikini for a female character, plain swim trunks
for a male character. For clothes-off Sheet
1 attach Sheet 1; for clothes-off Sheet 2 attach the clothes-off Sheet 1. Suitable for all ages, as every prompt says.

Try this:
- Copy the clothes-off Sheet 1 prompt and replace the brackets with "plain swim trunks".

### Costs
<!-- help id="costs" ws="picture" keys="cost, paid ai, money, spend, price, estimate, no paid ai, picture from words" -->
The kit spends nothing on pictures: your own AI image tool makes the sheets, and the views are cut from them on your
own machine. Amazing3D never makes a picture from words alone, and the kit calls no picture AI.

Try this:
- Read the From a picture panel's first line: it says nothing is uploaded and no picture is made from words.

## More

### Two screens and pop-out panes
<!-- help id="popout" ws="all" keys="two screens, second screen, dual screen, monitor, pop out, put back, window, detach, another screen" -->
Every pane has **Pop out** at its top (and in Window, Pop out to another screen): Library, Inspector, Moves, Sound
and FX, Fit to Art, Versions, the Request queue and From a picture. It opens in a window of its
own to drag onto another screen, as many as you like, each with its name across the top and **Put back**. Where the
pane was, the page says it is in its own window, with **Show it** and **Put back**; closing the window puts it back
too; **Window, Put every pane back** brings them all home. It needs a computer browser that allows pop-ups for this
site; on a phone or tablet the button is not shown.

Each pane's window remembers where you left it and its size, in this browser, and opens there the next time. To let
it open straight on your other screen in Chrome or Edge, pick **Window, Let panes open on my other screens** once and
allow it; without that the browser may keep the window on the studio's screen, and you drag it across.

Try this:
- Pop out From a picture and drag it to your second screen.
- Close the popped window and see it come back.
- Pop it out again: it opens where you left it.

### Full screen view
<!-- help id="fullscreen" ws="all" keys="full screen, fullscreen, bigger view, maximise, maximize, whole screen" -->
**Full screen view** (Shift F, View, Full screen view, or the button at the top left of the view) shows the model
alone on the whole screen, with its zoom and move buttons; the same button or Esc comes back. Where a browser cannot
put part of a page in full screen (an iPhone), the view fills the browser window instead.

Try this:
- Open a character, press Shift F, turn it round, then press Esc.

### Light, weather and the view
<!-- help id="view" ws="library" keys="light, day, dusk, night, weather, rain, snow, wind, grid, wireframe, turntable, shadows, fit, white model" -->
**View** holds how the piece is shown: **Fit** (F), **Grid** (G), **Wireframe** (W), **Turntable** (T),
**Shadows**, and the **Light** (Day, Dusk, Night). The Weather and light toolbar adds the weather, its amount, wind
and direction. These change only the view, never the model.

Try this:
- Turn on Wireframe to see how dense the face is compared with the back.
- Switch the light to Night and turn on the Turntable.

### Help, What's new and About
<!-- help id="help" ws="all" keys="help, about, version, release, whats new, what's new, walkthrough, tour, guide, avalon, chat, ask" -->
**Help** has How to Use (this guide, with the **Ask** box), the **Walkthrough** (seven steps; Skip or Esc ends it),
Keyboard shortcuts, Search everything, the Image set prompts, **What's new** (this release) and **About Amazing3D**
(the release, the Rig Kit moves version and the three.js version). The Ask box is the help chat, Powered by Avalon: it
finds the best topics in this guide for what you type, in the page, with nothing sent anywhere and no AI called.

The same Ask box sits where the work is: at the top of **From a picture** (its first suggestions are the image set
topics) and of the inspector in **Build**.

Try this:
- Type "how do I make the seven views" in the Ask box.
- In From a picture, ask "why does my sheet say not yet".
- Open Help, What's new.

### When something goes wrong
<!-- help id="trouble" ws="all" keys="problem, broken, not working, error, white model, blank, nothing happens, greyed, disabled, refused, cannot, help me" -->
- **A menu item is greyed:** it needs something first, usually an open piece, or the right workspace (Undo and Redo
  are for Author).
- **The model is white or has no colour:** reload; if it stays white, note what is wrong, with a screenshot, beside the model in your own folders.
- **Pop out does nothing:** the browser blocked the pop-up; allow pop-ups for this site.
- **An import is refused:** the message says why (size, compression, outside textures); export a plain, embedded GLB
  from the other tool.
- **A sheet says Look again:** see "Checking a sheet".
- **The layout looks wrong:** View, Reset the layout.

Try this:
- Open View, Reset the layout, then turn on only the toolbars you use.

## For developers

- The studio is `harness/amazing3d/studio/`, generated from its home project by the kit's author; never edit it by
  hand, a new kit release brings a new copy. The Admin serves it at `/amazing3d/` (`harness/admin/amazing3d-studio.mjs`):
  the studio's code to anyone, your library (`assets/models/library.json`) and models (`assets/models/`) only to the
  owner and the `admin` role (they hold amazing3d:read), read only.
- From a picture is the kit's own `studio/picture.js` (it cuts a checked sheet into views with a canvas, in the page);
  the image set itself is `studio/viewset.js` (its sheets, its prompts and the sheet check), pure and with no network.
- The help pack: `node harness/amazing3d/help-pack.mjs` writes `studio/help-pack.js` from this file; `--check` fails
  when it is behind. The help chat is Avalon (`harness/amazing3d/help/`, the Avalon kit's engine): retrieval in the
  page, no network, no storage, no AI key.
- Browser storage, view preferences only: `a3d:studio:ws`, `a3d:studio:kind`, `a3d:tour:v1`, `a3d:app:v1`.
  `window.AMAZING3D_NO_TOUR` keeps the walkthrough from starting (checks).
- Not in the kit: the request queue, the bin (Delete and Restore), picture jobs on a server and the free shelf.

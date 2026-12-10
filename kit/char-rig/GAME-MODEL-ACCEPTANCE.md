# Mandatory game-model scale and identity acceptance

Required for every game character, creature, companion, story NPC and outfit built
or adapted through this harness. A library original is not automatically game-ready.

## Keep masters and game variants distinct

Preserve the original master, approved art and source textures unchanged. A game
variant records its target game, role, source library ID/version/hash, intended
height in game units, ground/pivot convention and PC/mobile export hashes. Name it
for the game and role; never overwrite the original to make one game's board fit.
An approved uniform runtime scale may reuse the same geometry. It still needs a
recorded game-specific size and the same acceptance evidence as a separate export.
If geometry, materials, rig or texture resolution changes, store distinct versioned
exports and their source relationship in the shared model library, including reusable baked maps.

## Size is a mandatory in-game check

Small characters stay small relative to their party, enemies, terrain and props.
Use the game's authoritative size table and an approved reference character, not
equal-height thumbnail framing or whichever dimensions came out of the importer.
Measure the exported mesh bounds after transforms, with feet/pivot grounded, on both
platform tiers. Check resting, moving, attacking and equipped states at the actual
board camera. Record a side-by-side lineup and populated-board evidence. Camera zoom,
selection outlines and touch targets must not enlarge the character's world scale.
Use uniform scaling; do not stretch faces or bodies to fit a hex or thumbnail.
Game-specific dimensions take precedence for that game without silently changing
the original shared library. Unexpected size or animation-scale drift blocks acceptance.

## Face identity is protected during optimization

Preserve the approved eye placement, sockets, muzzle/beak, mouth, jaw, ears, forehead,
head silhouette, expression and identifying markings. Keep eyelids, teeth and other
attachments seated through motion; no duplicate painted anatomy or floating eyes.
A lower triangle count never excuses a damaged or different face. Do not apply
uniform whole-character decimation or atlas downsampling that sacrifices facial
identity. Save first on hidden/internal surfaces, unseen garment interiors and
low-salience body/accessory detail. Preserve skin coverage, joint bends and visible
silhouettes while doing so. Unseen in one pose does not mean unseen in all poses.

Compare original art, master, PC and mobile faces at matched angles, lighting and
framing, at close range and normal game distance. Include front, sides, quarters,
rear, above/below and animated expressions. Record remaining differences; never
invent a likeness percentage. A facial regression blocks promotion even if the
triangle budget passes. Rework other areas or the asset design within the approved
identity instead of waiving either requirement.

## PC and mobile budgets apply to the complete actor

Deliver separately validated PC and mobile variants. Starting ceilings are 60,000
PC and 30,000 mobile exported triangles, aiming for 20,000 mobile where identity
permits; a stricter target game's budget wins. Count body, all equipped clothing,
weapons, accessories and repeated mesh instances together. Record triangles,
vertices, joints, material submissions, file size, texture dimensions/formats and
estimated resident texture bytes including mipmaps. Download compression is not
GPU-memory reduction. Validate the maximum visible cast with effects and shadows
on representative phone/tablet and PC hardware; record frame times, peak memory,
load time and quality settings. Geometry-budget compliance is not a device pass.
Select quality through capability/performance and player settings, not viewport
width alone. Do not preload every PC model on a mobile device.

## Required evidence and enforcement

Keep source/variant provenance, intended and measured dimensions, equipped resource
audits, face comparisons, all-angle/pose checks, populated-board/device evidence
and outstanding failures together with the model. Missing required evidence means
not accepted for game release. A master with no target game stays a library master;
it must not be labelled game-ready merely because its library review passed.

The consuming build and visual-review procedures must require this evidence and
reject missing scale, identity or platform checks. Wire exported triangle/resource
checks into the project's model pipeline. Face identity and target-board appearance
still require review; do not describe a triangle checker as automatic art approval.
The example ceilings above are starting limits, not universal hardware guarantees;
record any stricter project budgets and validate the actual populated scene.

## Required Original, PC Version and Phone Version

Founder requirement, November 20, 2026: every character used by a game has three
explicit library roles: Original, PC Version and Phone Version. This includes
heroes, enemies, companions, story NPCs and their equipped looks. Original is the
preserved authoring source; it is never the automatic runtime fallback. PC Version
and Phone Version are separately audited exports linked to that original. A mini
or phone version reduces rendering cost, not the character's intended world size.
Both runtime versions retain the same approved face, proportions, rig behavior and
game-relative height. Store all three roles and their provenance in Amazing3D.

Before requesting a character model, the game selects its runtime tier from device
class and capabilities. Phones and tablets start with Phone Version; capable PCs
use PC Version. Low-memory PCs and unknown constrained devices use Phone Version.
Use touch/mobile signals and hardware limits together, not window width alone;
resizing a PC window must not download a different model. Allow Auto, PC and Phone
quality preferences, with clear device limits. Sustained performance pressure can
lower quality safely between scenes; do not swap a rig mid-attack or oscillate tiers.
Never preload both tiers or load the Original first. Cache by asset version and tier.
A missing or rejected tier blocks release acceptance; during development or a failed
network request use the approved lightweight stand-in, never silently load a larger
unapproved model on a phone. Validate the actual network requests on both tiers.

This is mandatory design and acceptance policy. It does not assert that unfinished
exports, the runtime selector or physical-device checks have already been completed.

Use precise posed-vertex bounds when normalizing a detached imported model. Rotated
accessor boxes can overestimate its height. The portable `model-scale.mjs` takes
your project's pinned THREE instance, uses uniform scale and grounds the surface
once at load. This fixes normalization only; variants still need matching source
geometry, rig and motion checks. Failed assets retain the approved stand-in.

When a full exporter roundtrip changes untouched geometry or rig behavior, preserve
the original skeleton, bind data and unaffected parts. `preserve-glb-parts.py` can
assemble explicitly reduced single-primitive parts with matching node transforms
and joint order. It refuses original overwrite and morph/sparse cases. Confirm
coordinate compatibility and motion with the actual game loader after assembly;
assembly compacts standard unused buffers but is not automatic approval.

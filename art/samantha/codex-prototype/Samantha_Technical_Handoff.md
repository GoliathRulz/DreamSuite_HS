# Samantha: 3D reconstruction, wardrobe and engine handoff

**Status:** experimental, static, unrigged, not approved for production. Structural validation passed; close-up likeness failed. This is a real mesh-based GLB experiment, not a 2D turnaround pretending to be a 3D deliverable. The 170k model is the highest-density generated version, not an artist-sculpted master or an accurate scan.

## 1. Objective and constraints

Reconstruct Samantha from the supplied seven swimsuit turnaround views; preserve her recognizable face, stylized proportions, lavender-to-pink wavy hair, violet eyes and dark-purple sleeveless swimsuit. Deliver GLB 2.0 binary with internal textures, Y-up, approximately 1.68 m tall, one file per asset, a high-resolution original, PC <=60,000 triangles, phone <=20,000 triangles, and five separate reusable 3D outfits. An unrigged mesh is explicitly permitted; this experiment uses that option. Wardrobe design, fabric colors and high-model triangle allocation were chosen during the experiment, not specified by the user. The high model is unrigged too. No footwear, animation, facial expression targets or accessories beyond the listed garments were generated.

Use the model for evaluation and pipeline prototyping. Do not ship, call it photogrammetry, claim universal game compatibility, or approve its face until the acceptance checks in section 10 pass. The original drawings are the identity authority, not this output. All reference art and character-derived maps should be handled under the user's applicable rights; this package does not grant rights to third-party art.

## 2. Deliverable map and selection rules

Paths below are relative to this package root (`Samantha_Assets/`).

| GLB in `characters/` | Body triangles | Hair triangles | Total | Body atlas | Hair atlas |
|---|---:|---:|---:|---|---|
| Samantha_High.glb | 105,000 | 65,000 | 170,000 | 4096x4096 | 4096x2048 |
| Samantha_PC.glb | 36,000 | 24,000 | 60,000 | 4096x2048 | 4096x2048 |
| Samantha_Phone.glb | 12,500 | 7,500 | 20,000 | 2048x1024 | 2048x512 |
| Samantha_Wardrobe_PC.glb | 24,000 | 16,000 | 40,000 | 4096x2048 | 4096x2048 |
| Samantha_Wardrobe_Phone.glb | 8,500 | 5,500 | 14,000 | 2048x1024 | 2048x512 |

- `outfits/`: five original separate clothing-only GLBs. `outfits/PC/` and `outfits/Phone/`: corresponding optimized meshes. The body is never duplicated inside a clothing GLB.
- `textures/`: exact extracted PNGs from each character tier, plus 14 independently reusable procedural fabric base-color PNGs. Root Samantha maps are for the intermediate 55,500-triangle prototype only; do not swap them with final tier maps.
- `previews/`: actual software rasterizations of the exported meshes, not newly drawn mockups. Includes multiangle high-model views, face comparisons and outfit sheet. The outfit sheet uses the intermediate base and original garment meshes; the PC/phone combinations were counted and reloaded but not rendered/tested for fit separately.
- `validation/`: per-character JSON readback reports. `outfit_validation.json`: original garment statistics; `outfit_lod_validation.json`: optimized wardrobe budget. `asset_manifest.json`: additional direct GLB checks and SHA-256 file hashes.
- `source/`: input artwork, Python scripts used, intermediate geometry NPZ and GLB, LOD-specific scripts, dependency list and a convenience reproduction runner. The intermediate GLB is a historical 55,500-triangle experiment, not a sixth recommended platform tier.

Choose the 60k and 20k character versions for the swimsuit-only use case. They already consume their entire budget; do not add garments to them if the budget applies to the entire avatar. Use the wardrobe-ready 40k/14k bases plus the matching platform-specific outfit. Load only one outfit at a time. For unconstrained review, combine the 170k high model with one original outfit. This high combination is not intended for real-time performance. Garment fit is based on the intermediate geometry and is not guaranteed on any other tier. Static alignment should be close; verify it.

## 3. Inputs and reference preparation

| Input (`source/references/`) | View |
|---|---|
| IMG_2892.png | Seven-view overview sheet |
| IMG_2893.png | Front |
| IMG_2894.png | Front three-quarter |
| IMG_2895.png | Side/profile (faces left in artwork) |
| IMG_2896.png | Rear three-quarter |
| IMG_2897.png | Rear |
| IMG_2898.png | Opposite rear three-quarter |
| IMG_2899.png | Opposite front three-quarter |

The artwork contains alpha and RGB. Inspect alpha rather than assuming a white, black or apparently colorful background is part of the figure. Individual files have different widths and slightly different heights. Front, profile and rear form the principal image-space anchors. The sheet and oblique images are visual references, not calibrated camera projections. In the actual build the image geometry is principally constrained by the frontal alpha and rear hair mask, plus manually selected depths from inspection of the artwork. Color projection uses **only front, profile and rear**; the four additional perspectives were not fused into the texture mathematically. They should be used in the next iteration. Some front-quarter views also appear similar in orientation; do not assume the numbering implies exact 45-degree camera rotations or mirror asymmetrical hair. Arm and foot placements vary; the model uses a relaxed A-pose from the front view. The depth of obscured body regions is inferred, not measured. There is no calibrated focal length or camera transform in the supplied files.

## 4. What was actually done: geometry reconstruction

Implementation: `source/build_samantha.py`; the five `source/lods/<tier>/build_samantha.py` variants change the target budgets. This is a conventional numerical/procedural reconstruction written with AI assistance. No external image-to-3D model, trained neural reconstructor, scan service, Blender sculpting, or image generator was used for the mesh. It is a reproducible experiment with explicit hand-entered anatomical cross-sections.

### 4.1 Coordinate frame and volume

Use an image-derived parameterization `(x, y, s)`, where x is across the front art, y increases down from the top, and s is a profile-like coordinate increasing toward the back. The front center is around x=262. Sample a regular 3-image-pixel lattice: y from -4 to below 1206, x from -6 to below 531 and s from -15 to below 290. Initialize separate body/hair signed fields at -100, with array order `(y, x, s)`. Positive values represent the interior. The image-coordinate system is an approximation and not a calibrated camera reconstruction.

Define each component with rows `(y, x_left, x_right, s_front, s_back)`. Use shape-preserving piecewise cubic interpolation (SciPy PCHIP) between rows. At each horizontal slice, compute the ellipse center `(cx,cs)` and radii `(rx,rs)`; evaluate `(1 - sqrt(((x-cx)/rx)^2 + ((s-cs)/rs)^2))*min(rx,rs)`. Union components by pointwise maximum. This produces a continuous volumetric field rather than a flat image plane. It is not an exact Euclidean signed-distance field, nor a true multi-camera visual hull.

### 4.2 Body, face, fingers and feet

- The torso field spans approximately y=180 to 639, with rows for neck, shoulders, chest, waist, pelvis and lower trunk. Additional paired chest fields shape the torso. The exact row coordinates are retained in the script.
- Head rows span y=30 to 199. Approximate nose, bridge, lip/chin area and eye-socket relief with Gaussian depth offsets. Example nose offset: `-19*exp(-((y-139)/11)^2-(dx/13)^2)` image units, scaled by front-facing position in the cross-section. This gives real depth but does not sculpt eyelids, eyeballs, lips, nostrils or mouth interior as separate anatomical meshes. The facial appearance is substantially dependent on the painted texture.
- Approximate ears with separate small elliptical fields merged into the head. Construct arms from one list of cross-sections and mirror about x=262. The front alpha mask uses threshold 127; hands are refined by finding contiguous visible runs in rows y=575 to 675 in the left and right hand regions and replacing coarse slices with those narrower segments. Fingers are approximate and not rigging-quality.
- Build each leg using measured horizontal silhouette extents from front-image alpha (separate left/right ranges, sampled at 5-pixel steps from y=570), combined with manually tabulated front/back depths through thigh, knee, calf, ankle and foot. The feet are approximate; no toe articulation or exact anatomy is implied.
- Body and swimsuit are a single geometry/material named `Samantha_Body_Swimsuit`. The swimsuit is painted into its atlas rather than modeled as removable clothing. This was a deliberate simplification; for a real character creator, separate the swimsuit or keep it as an optional underlayer and introduce coverage masks.

### 4.3 Hair as separate 3D geometry

From the rear RGBA reference, select pixels below y=483 with alpha >127, red>85, blue>green+5 and blue-red>-43. Close the binary mask (3 iterations), fill holes and reverse horizontally for the chosen coordinate convention. Compute a signed mask distance using distance transforms. For each hair slice, combine a manually tabulated profile depth with the measured rear hair width and clip the elliptical field against that mask. Carve the front opening using an x-dependent exclusion threshold. Add six separate curved lock volumes with interpolated elliptical cross-sections, then union them. The result is a separate mesh `Samantha_Hair` with three-dimensional volume, approximate waves and painted strands. It is not strand-based groom geometry or an accurately sculpted set of individual locks. In particular, the front locks and temple region overlap or hide anatomy inappropriately from some views.

### 4.4 Surface extraction, normals and simplification

1. Smooth fields with Gaussian filters: sigma 0.72 voxels body, 0.85 hair.
2. Use scikit-image marching cubes at iso-value 0 and 3-pixel grid spacing. Disable degenerate faces in extraction. Convert the output coordinate order to `(x,y,s)`.
3. Construct VTK polydata; use `vtkQuadricDecimation` with volume preservation and reduction `1 - target/source_face_count` when reduction is needed. Generate each tier from the same implicit fields; these are independently simplified surfaces, not progressive meshes or vertex-compatible morphs of one another.
4. Compute/fix normals using trimesh in Y-up/front-positive coordinates. Retain arrays of vertices, triangle indices, vertex normals and face normals in `samantha_geom.npz`. The intermediate base targets 33,500 body + 22,000 hair triangles.
5. Convert all geometry to world metres with common scale per character export: `scale=1.68/(max_image_y-min_image_y)`, `X=(x-262)*scale`, `Y=(max_image_y-y)*scale`, `Z=(140-s)*scale`. Apply one scale across body and hair; the lowest mesh point is at Y=0 and height is 1.68 m (floating point tolerance). +Z is character front in this package. The scene is approximately centered horizontally; no additional node transforms are required for the original meshes.

This yields triangular, mostly irregular topology. It is not anatomical quad retopology with joints, clean facial loops or deformation guarantees. Higher triangle density alone cannot fix incorrect shape or projections.

## 5. What was actually done: texture generation and GLB export

Implementation: `source/texture_samantha.py` and its tier-specific variants.

1. Decode three RGBA views: front 2893, side 2895, rear 2897. For color sampling require alpha >245 to avoid blending background pixels. Use thresholded RGB and y ranges to separate skin, swimsuit and hair. For example initial skin mask requires R-B>13, R>100, R-G>17, G-B<28; initial swimsuit mask requires B-R>12, R<128, 195<y<655. Hair uses y<490, R>85, B>G+5, B-R>-40 and excludes swimsuit. Add face-specific exceptions for eyes and features in the front mask; rear skin samples are restricted to y>440. The body sampling mask is skin OR swimsuit.
2. Construct nearest-valid-pixel lookup tables with a Euclidean distance transform. Sample front by `(x,y)`, back by `(520-x, y*1196/1200)`, and side by `(s,y*1192/1200)`. These corrections account approximately for different source dimensions. This is not a visibility/depth-tested projective bake: the closest valid pixel in a source image is sometimes the wrong surface feature.
3. Blend RGB using surface normal orientation: front weight `max(nz,0)^2+0.025`, rear `max(-nz,0)^2+0.025`, side `nx^2`. Increase front influence in the facial region (front depth and head range) and suppress rear/side influence there; reduce side contribution on limbs. For hair increase back contribution toward the top. Select side skin/swimsuit samples according to estimated region. Mirror-like side sampling for both sides is a major limitation for asymmetrical face/hair details. The blends retain painted highlights and shadowing instead of deriving true physical albedo.
4. Allocate one triangular UV island per triangle, in a padded square tile, grouped by maximum edge length. High/PC/wardrobe PC use 64/32/16/8-pixel tiles for edge lengths >44/>20/>8/otherwise and atlas width 4096; phone tiers use 32/16/8/8 and width 2048. Height is rounded to the next power of two. Evaluate barycentric positions inside each tile and clamp/extend samples along triangle edges to fill padding. UV corners are inset, with a span `tile_size-4`; invert V to match the in-memory texture convention. Chunk sampling to avoid huge temporary arrays.
5. Expand indexed mesh to triangle-corner vertices (positions and smooth normals duplicated for distinct per-face UVs). Export UV0 and normals, with one base-color PNG per mesh, no external dependencies. Use white base-color factor, zero metallic and roughness 0.9, then append `KHR_materials_unlit` so the original painted look remains stable rather than being relit twice. Set sampler linear filtering, clamp-to-edge, no mipmap minification. The two atlas PNGs are embedded as GLB bufferViews and extracted byte-for-byte into `textures/`.
6. Export with `trimesh.exchange.gltf.export_glb(..., include_normals=True, tree_postprocessor=...)`; set descriptive extras for character, height, up and front axes and unapproved static status. Verify magic `glTF`, version 2, declared length, embedded images, NORMAL and TEXCOORD_0, exact triangle count, reload as trimesh scene, record bounds. Actual checks do not constitute an official Khronos validator run.

**Critical optimization caveat:** a face-per-island atlas duplicates nearly every vertex. High exports 510k triangle-corner vertices, PC 180k, phone 60k, wardrobe PC 120k and wardrobe phone 42k. The underlying geometry has far fewer vertices (see validation JSON). This is legal but inefficient for real-time skinning, cache locality, texture mipmaps and VR. It also creates visible seams. Rebuild with coherent UV charts, shared vertices wherever position/normal/UV agree, and a conventional bake before production. Do not merely weld all duplicate positions without preserving required UV/normal seams. The atlas layout differs per tier; use only its matching PNG. These character atlases are not tileable materials.

## 6. Five independent, reusable clothing assets

Implementation: `source/build_outfits.py`. These are actual triangle mesh garments, not recolored body textures. Each outfit contains individually named mesh nodes and embedded fabric images; it contains no Samantha body or hair. Designed here as five distinct styles; shape and color choices were discretionary. They can be reused on this base pose, or adapted to another similar body after fitting. No rig, weights, cloth simulation, collision or realistic tailoring is included. Clothing geometry is mostly open, thin, double-sided surface shells without sewn interior thickness; that is normal for this prototype but not necessarily for production.

### 6.1 Mesh creation algorithm

Load the 55,500-triangle intermediate geometry and its normals from `samantha_geom.npz`; work on the body triangles only. Compute a signed clothing coverage function per body vertex. Torso coverage combines a curved neck opening, a lower hem, a y-dependent side boundary and a sleeve cutoff; pants use a waist and leg hem with a side boundary. Clip every source triangle crossing the coverage boundary (Sutherland-Hodgman-style polygon clipping); interpolate positions and normals on crossing edges; reuse edge intersection vertices; triangulate the resulting polygons. Offset along outward normals in image coordinates by 4 to 10 pixels depending on the garment (roughly 6 to 14 mm at this scale). Convert to the same world axes and height convention. For waistbands and skirt, generate independent 96-point circular/elliptical rings at successive heights, connect adjacent rings with two triangles per segment, check winding and optionally modulate the skirt radius with small periodic pleats. This provides genuine free-standing geometry with an open hem rather than painting a skirt onto the legs.

Each garment is a named node, with simple projected UV `(x/524, 1-y/1200)` clamped to [0,1]. PBR materials use embedded PNG base color, scalar roughness, zero metal and double-sided rendering. The front/back share projection space; proper garment pattern UVs, seams and texel density need to be redone for a production wardrobe.

### 6.2 Design and pieces

| Outfit file | Independent mesh pieces | Design / how generated | Original triangles |
|---|---|---|---:|
| 01_Casual.glb | Crew_Tee, Denim_Jeans, Jeans_Waistband | Ivory short-sleeve torso shell (7 px offset), indigo jean shell (5 px), tan ring waistband | 22,582 |
| 02_Athletic.glb | Training_Top, High_Waist_Leggings, Mint_Waistband, Mint_Ankle_Cuffs | Plum fitted training top (5 px), charcoal leggings (4 px), mint rings and ankle shells | 21,525 |
| 03_Explorer.glb | Field_Tunic, Cargo_Trousers, Utility_Belt | Green longer tunic (10 px), sand trousers (8 px), brown leather-like ring belt; cargo pockets not separately modeled | 23,768 |
| 04_Evening.glb | Dress_Bodice, A_Line_Skirt, Silver_Sash | Midnight blue bodice (6 px), nine 96-point skirt rings, modest radial pleat modulation, silver ring sash | 8,427 |
| 05_Futuristic.glb | Flight_Suit_Torso, Flight_Suit_Legs, Violet_Waist_Panel, Cyan_Wrist_Cuffs, Cyan_Ankle_Cuffs | Graphite long-sleeve and leg shells (6 px), violet ring waist panel, cyan cuffs (10 px); no armor or emissive shader | 27,014 |

### 6.3 Outfit LOD budgets and assembly

`source/optimize_outfits.py` reloads original garments and proportionally assigns each mesh a share of a 20,000-triangle PC or 6,000-triangle phone budget, subtracting a small safety margin where reduction is required. Use VTK quadric simplification with volume preservation, reconstruct projection UVs from the simplified world positions, retain material and mesh names, export separate GLBs and reload/count. When already under target, preserve source geometry. Totals are not forced to the exact maximum: lower is acceptable.

| Outfit | PC garment | PC dressed total (40k base) | Phone garment | Phone dressed total (14k base) |
|---|---:|---:|---:|---:|
| Casual | 19,992 | 59,992 | 5,992 | 19,992 |
| Athletic | 19,987 | 59,987 | 5,988 | 19,988 |
| Explorer | 19,991 | 59,991 | 5,992 | 19,992 |
| Evening | 8,427 | 48,427 | 5,990 | 19,990 |
| Futuristic | 19,983 | 59,983 | 5,987 | 19,987 |

These totals assume all triangles of the corresponding base are rendered plus one outfit, with no hidden-body discount. They do not include environment, shoes, extra accessories or shadows. Test body intersections, gaps, hair overlap, neckline, underarms, wrists and hems, especially after retopology or pose changes. The five original garment designs were rendered on the intermediate base, not on animated rigs. Fit checks at every LOD and every required pose remain outstanding.

## 7. Texture library and material use

All provided textures are lossless RGB PNG base-color maps. Character maps are extracted from the actual GLBs, not approximated copies. No true normal, metallic, roughness, occlusion, displacement, opacity or emissive texture maps were generated. Outfit roughness/metallic parameters are material constants, not texture files. Character material uses unlit shading because reference lighting is already painted into it. Fabric roughness is 0.45 to 0.95; metallic factor 0 for all current garments. To create production PBR assets, repaint or de-light base color, then bake appropriate normal/roughness/AO maps from clean geometry and inspect under varying lighting.

Fourteen 1024x1024 fabric swatches were generated with a fixed NumPy random seed 175. A base RGB triplet is modulated by small Gaussian noise (std 1.5) and procedural periodic patterns: woven sine grid, diagonal denim-like waves, smooth low-frequency satin, technical sine/cosine grid, or low-frequency leather-like variation. No external stock fabric textures were used. These are simple synthetic swatches, not scanned textiles; seamless periodic tiling is not certified. Use as sRGB base-color images, and test edge repeat/mip behavior before putting them into a general tiling library.

| PNG basename (all suffix `_basecolor.png`) | RGB base | Style | Roughness |
|---|---|---|---:|
| ivory_cotton | 232,224,210 | woven | .90 |
| indigo_denim | 49,75,110 | denim | .92 |
| denim_stitch | 177,139,87 | woven trim | .90 |
| plum_sport | 85,47,106 | technical fabric | .80 |
| mint_sport | 107,206,181 | technical trim | .76 |
| charcoal_sport | 42,46,61 | technical fabric | .85 |
| forest_canvas | 65,91,67 | woven | .95 |
| sand_canvas | 151,124,88 | woven | .93 |
| brown_leather | 75,46,35 | leather-like | .72 |
| midnight_satin | 39,50,91 | satin-like | .45 |
| silver_satin | 176,186,204 | satin-like | .45 |
| graphite_tech | 38,43,58 | technical fabric | .62 |
| violet_tech | 105,69,158 | technical trim | .64 |
| cyan_tech | 65,197,211 | technical trim | .55 |

For mobile, character textures alone decode to roughly 10 MiB RGBA8 before mipmaps; PC character maps decode to about 64 MiB and high to 96 MiB. Each 1024x1024 fabric map adds about 4 MiB RGBA8 before mipmaps. PNG download size is not GPU residency. Consider chart repacking, KTX2/Basis GPU compression, mipmaps with adequate island dilation, and reduced mobile fabric resolution. Measure actual runtime allocations and avoid loading every LOD and outfit simultaneously.

## 8. Reproduction using the supplied source (no external AI inference needed)

The scripts are the actual numerical method retained from the experiment. The convenience runner is a packaging addition, not part of the initial geometry generation. It stages the original scripts and PNGs in separate working directories because the original scripts look for adjacent reference files and write output next to themselves. Do not simply run `source/lods/High/build_samantha.py` in place without staging the images. Use a separate clean work directory to avoid overwriting your approved assets.

Example commands (Python 3.11+ or a compatible interpreter with binary wheels, ideally matching the recorded environment):

```sh
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -r Samantha_Assets/source/requirements.txt
python Samantha_Assets/source/rebuild_package.py --output ./Samantha_rebuild
```

The runner invokes the geometry and texture scripts for intermediate and five final tiers, extracts embedded texture PNGs, invokes garment generation and optimized wardrobe export. It keeps the intermediate per-tier geometry and logs in a work folder. Outputs are staged separately; the supplied package is not mutated. Preview scripts are also included; they are optional and require Numba. The runner was written and syntax checked at handoff, but a full second end-to-end regeneration was not performed. Results can vary across VTK/library versions; verify all counts rather than assuming byte-identical output. Source requirements are pinned to installed package versions, which may require compatible wheels/OS. Do not trust unreviewed Python scripts in a production environment; inspect and run in an isolated environment first.

Manual equivalent: copy `source/references/IMG_*.png` plus the desired `build_samantha.py` and `texture_samantha.py` variant to a work folder, run both scripts in that order; copy exported GLB and JSON out. For wardrobe generation stage the intermediate files plus `build_outfits.py` and `optimize_outfits.py` in the same folder; those scripts write to a child folder called `Samantha_Assets`. They require the original 55,500-triangle `samantha_geom.npz` and `Samantha_Prototype.glb`, not the High files. `preview_samantha.py` assumes the intermediate GLB and front PNG are adjacent; `preview_outfits.py` expects the intermediate and generated child wardrobe folder; `preview_lods.py` uses an explicit original `/mnt/data` root and can be adapted to your staging path. The included preview scripts use a simple orthographic depth-buffer rasterizer with nearest texture sampling and no lighting, not an engine render.

## 9. Engine integration (three.js / generic glTF)

Character mesh nodes: `Samantha_Body_Swimsuit`, `Samantha_Hair`. GLBs are unrigged static scenes with positions, normals, UV0 and embedded textures. All use metres, Y-up, +Z front, floor at Y=0 for character. Garments share the same approximate coordinate convention. glTF format does not guarantee identical support in every game engine. Import into your target engine, apply any required facing-axis conversion at one common parent, and test that body and clothing use the same transform. For Unity/Unreal, use an appropriate glTF importer and verify material behavior/units; for WebXR, use the same Three.js scene in the XR renderer. Do not make a second independent axis correction on clothing. Body unlit and fabric PBR materials will respond differently to lighting; the reference-style previews do not demonstrate their combined lit appearance.

Example browser-side assembly (module code; assumes three.js and its addons are installed and served, paths relative to the page):

```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const root = new THREE.Group();
const basePath = './Samantha_Assets/';
const tiers = {
  high: { body: 'Samantha_High.glb', outfits: '' },
  pc: { body: 'Samantha_Wardrobe_PC.glb', outfits: 'PC/' },
  phone: { body: 'Samantha_Wardrobe_Phone.glb', outfits: 'Phone/' }
};
const outfitNames = ['01_Casual','02_Athletic','03_Explorer','04_Evening','05_Futuristic'];
const tier = tiers.pc;  // use your own measured platform/device policy
const body = (await loader.loadAsync(basePath + 'characters/' + tier.body)).scene;
root.add(body);
let clothing = null, requestId = 0;
async function setOutfit(name) {
  if (name !== null && !outfitNames.includes(name)) throw new Error('Unknown outfit');
  const id = ++requestId;
  const next = name === null ? null : (await loader.loadAsync(
    basePath + 'outfits/' + tier.outfits + name + '.glb')).scene;
  if (id !== requestId) { if (next) disposeAsset(next); return; }
  if (clothing) { root.remove(clothing); disposeAsset(clothing); }
  clothing = next;
  if (clothing) root.add(clothing);
}
function disposeAsset(group) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  group.traverse(obj => {
    if (!obj.isMesh) return;
    geometries.add(obj.geometry);
    for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      if (!m) continue;
      materials.add(m);
      for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
    }
  });
  // Safe for independently owned assets; do not dispose resources shared with live instances.
  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
}
await setOutfit('01_Casual');
// scene.add(root); add a camera, ambient/directional lights, renderer, etc.
```

This is an illustrative integration snippet, not executed in Three.js. If your asset manager shares textures/materials across avatars, use reference-counted disposal instead. For swimsuit-only budget use `Samantha_PC.glb`/`Samantha_Phone.glb` rather than the lower wardrobe bases. A future rigged wardrobe must use one consistent bind pose, bone names, bone hierarchy, weights and skin matrices; parenting a static garment to an animated avatar does not deform it. Add skeletal or morph-based LOD switching only after matching deformation and correspondence. Camera distance/screen-space size plus actual GPU budget should drive runtime LOD, not device label alone.

## 10. Actual validation and acceptance gates

### 10.1 What passed

- All character exports were read back as GLB 2, exact requested triangle counts and two embedded images; height equals 1.68 m within floating-point rounding. All outfit variants reload, their texture images are embedded, and wardrobe totals fit within platform caps. See JSON reports and manifest.
- The high model can be inspected from eight azimuth angles using real mesh rasterization. The primary silhouette, general hair color and swimsuit appearance are recognizable from the front. Outfit designs are visibly different and independently loadable.
- Separate per-tier texture files and named body/hair/garment meshes are present.

### 10.2 What failed or was not established

**Face gate: FAIL.** See `previews/Samantha_High_face_angles.jpg`, `previews/Samantha_LOD_face_check.jpg`, and the original `Samantha_face_check.jpg`. The frontal eyes/lips/eyebrows look recognizable because they are projected from the art, but the temple and hairline show severe smeared/patchy textures. Oblique/profile views show displaced or ghosted eye details, incorrect hair opening and simplified facial relief. This is not a reliably recognizable face across viewpoints. Body silhouette has approximate rather than verified anatomical accuracy, notably hands/feet, hair volume and inferred depth. No quantitative silhouette IoU, landmark error, topology audit, official glTF validator, Blender import, real browser test, VR headset test, animation, skinning, collision simulation, performance benchmark or engine certification was performed. Higher triangle counts did not solve the face problem because source geometry/projection strategy remains approximate. The low tiers are not independently face-approved.

### 10.3 Required production acceptance rules (proposed measurable starting gates, not claimed results)

1. Establish camera alignment and one consistent bind pose before comparing pixels. Create overlay renders for all seven actual reference directions, plus the missing true opposite profile and an overhead/under-chin view. Check that the body does not rely on billboard planes. Compare silhouettes of hair and body separately; a suggested starting target is IoU >=0.90 for aligned body views and >=0.85 hair, but revise based on known drawing inconsistencies. Do not claim numbers unless measured.
2. **Face is the hard gate.** Render front, both 3/4, both profiles, neutral and slight pitch at >=1024 px face resolution. Compare to art using normalized landmarks: eyes/iris size and spacing, eyelid contour, eyebrow shape and height, nose tip/bridge, lips/corners, jaw/chin, cheek shape, hairline, part and wave placement. Suggested target mean aligned landmark error <=2% of head width and no individual key point >4%, only after valid view alignment. Human approval against the supplied art is mandatory; passing a numeric threshold is insufficient. No ghost eyes, stretched lips, color seams or hair geometry through the face. Do not approve a model from only its frontal texture.
3. Inspect untextured clay renders for anatomical shape; use orthographic and perspective cameras. Recheck reference proportions at each LOD. Preserve high-value face, fingers, shoulders, hips, knees and hair silhouette; simplify broad flat surfaces first.
4. Inspect topology: unintended holes, self-intersections, degenerates, duplicated faces, flipped normals, excessive disconnected fragments, invalid UVs, poor atlas seams and unnecessary vertex duplication. Intentional open clothing hems are allowed. Use coherent UV charts and adequate bake dilation for all mip levels. Audit texture resolution and actual GPU memory.
5. Validate every GLB with official glTF validator and actual target-engine import. No external URI for images or buffers. Check size, +Y up, common facing convention, foot origin, mesh counts, exported triangle and unique vertex counts. Test every outfit and LOD. Count triangles after triangulation for the whole rendered avatar, not just base body.
6. Rig and verify deformation before claiming animation-ready: skeleton hierarchy, correct bind/rest matrices, normalized weights (target 4 influences per vertex for mobile), no unweighted vertices, motion range, fingers and facial shapes if required. Test idle, walk, run, crouch, sit, arms up, elbows/knees flexed, head turn and clothing fit. Check outfit clipping in these poses, including skirt and hair. Add collision/coverage masks where appropriate.
7. Test on target desktop, actual phone and standalone/PC VR headset. Check stereo rendering, material compatibility, frame time, draw calls, GPU memory, LOD transitions, texture loading and culling. Do not certify performance from triangle count alone. Keep original approved reference art and lock the approved face prior to downsampling.

## 11. Conventional manual workflow WITHOUT AI (recommended for production quality)

A trained character artist can do the entire workflow with Blender, optionally Krita/GIMP or Substance 3D Painter for hand painting/baking, and standard engine import/validation. No AI reconstruction, generation or upscaling is necessary. These are instructions for a future human artist; this was not the workflow executed for the delivered prototypes. Menu names may vary slightly by Blender release.

### Stage A: Reference scene and measurements

1. Create a Blender project in Metric units, unit scale 1. Blender internally uses Z-up; set the character facing a consistent direction (commonly -Y), let the glTF exporter convert to Y-up, then confirm final +Z facing and correct any orientation once on the common root. Set ground Z=0 and a height guide at 1.68 m. Save a versioned master `.blend`.
2. Import the individual PNGs as reference images (Add > Image > Reference) into front, side and rear orthographic views. Scale/position them to matching crown, chin, shoulder, elbow, hip, knee and sole landmarks; set opacity and restrict selection. Use front/rear images with corresponding camera orientations, not arbitrary mirroring. Inspect the four oblique drawings in additional camera views, adjusting view yaw/pitch until landmarks align rather than forcing 45-degree angles. Log any contradictions. If the side view uses different arm/foot poses, choose the front A-pose as the canonical bind pose. Maintain a reference overlay collection not exported to GLB.
3. Make a landmark sheet with proportions as fractions of height. Mark the eye centers, eyelid contours, nose tip, lip line, chin, jaw widths, hair part and outer silhouette; identify asymmetry. Choose anatomy where the art is occluded based on the profile, not random enlargement.

### Stage B: Build and sculpt the master body

4. Start from a low-resolution human base mesh with appropriate usage rights or build from primitives and symmetrical extrusion; use a Mirror modifier for initial anatomical blockout, with centerline merge enabled. Shape torso and limbs in front and side orthographic views with proportional editing and subdivision. Build separate hands/fingers and feet with appropriate joint loops; sculpt to match reference width/depth. Keep the feet on ground and arms relaxed outward as in the art.
5. Model/sculpt the head independently until approved: build a skull/jaw volume, cheeks, eye sockets, eyelid rims, nose bridge/tip/nostrils, lips, ears. Model eyes as separate correctly sized eyeballs with iris/pupil materials, create eyelid topology that actually wraps them. Build teeth/tongue/mouth interior only if animation or expressions require them. Use multiresolution/subdivision for detailed sculpt; use smooth reference-matching stylization rather than photoreal pores unless art calls for it. Check clay renders and facial silhouette with textures hidden. Do not bake eyes and lips as flat stickers onto an incorrect head.
6. Sculpt the hair as a separate scalp cap and grouped curved locks. Use Bezier curves with bevel profiles or manually extruded tapered mesh strips; convert to mesh once approved, shape and subdivide each lock. Match the long lavender waves, side part, crown height, face framing and pink tips. Sculpt distinct front/side/rear volume, with appropriate separation from cheeks, neck and shoulders. For optimized hair consider opaque stylized clumps rather than many transparent cards (transparent sorting/overdraw is costly in VR). Maintain original asymmetry; do not mirror the entire hairstyle.
7. Model the swimsuit separately as a close-fitting mesh with armholes, neckline and leg openings. Duplicate/extract selected body faces as a start, use Shrinkwrap with small outward offset, smooth and retopologize edges, add hem loops and optional thin solidify. Match reference dark violet color and cut. For wardrobe systems keep underbody modestly covered and hidden-face masks by clothing coverage; avoid baking the swimsuit irreversibly into skin if swapping it is a requirement.

### Stage C: Retopology and UVs

8. Retopologize the sculpt into clean deformable geometry using a new mesh, face snapping and Shrinkwrap. Use quad rings around eyes/mouth, shoulders, elbows, wrists, pelvis, knees and ankles. Include enough loops to bend without volume collapse; preserve high silhouette features and hair edge shape. Keep high sculpt archived; create a medium topology master intended for animation. Merge by distance only where appropriate, check manifold body and intended open cloth borders, recalculate normals, remove duplicates and degenerates. Check face orientation and weight-friendly topology.
9. Mark UV seams in hidden/low-visibility regions (back of head/body, inner limbs, hair lock boundaries and actual garment seams). Unwrap body, face, hair and clothing into coherent charts with consistent texel density; allocate extra space for face. Pack with adequate island margins (e.g. 16 to 32 pixels at 4K, then validate mip behavior), avoid tiny fragmented triangle islands and unnecessary mirrored UVs for asymmetrical features. Keep named material slots. If optimizing across tiers, preserve common UVs where feasible.
10. Bake normal and AO maps from high to clean lower mesh using selected-to-active bake, cage/extrusion adjusted to avoid rays crossing adjacent surfaces. For the painted character look, hand-paint clean base color or project the source art with calibrated cameras and paint across seams using Blender Texture Paint/Krita/GIMP. Use visibility/depth checks so hair cannot project face features onto its back or sides. Mask by semantic surface and blend only compatible visible pixels. Paint genuinely unseen areas by hand. Remove baked lighting for PBR workflow, or choose deliberately unlit stylization. Repaint eyes, lips, hairline and temples if projections fail. Inspect full 360-degree close-ups at high resolution. Save original paint layers and bake sources.

### Stage D: Create reusable clothing by hand

11. Use the approved body in the exact shared rest pose as a fitting mannequin. For each top/pant, duplicate only required surface regions, separate into own object, offset via Shrinkwrap or Alt+S, retopologize clean garment patterns, define collars, sleeve cuffs, hems and seams, add believable folds, fit at shoulders/hips. Make the skirt from a waist loop expanded to a hem with enough radial/vertical segments; add pleats and thickness if visible. Add belt, pockets or seams as actual geometry only where visual benefit justifies budget; otherwise bake/paint detail. Give each garment a meaningful unique name and independent UV/material. Do not bake clothing into the body mesh.
12. For the five styles use the design/piece table in section 6. Use fabric color swatches as reference or base material. Add hand-painted normal/roughness maps or bake details where needed. Fit each garment with the final hair, avoid skin and swimsuit poke-through, and establish a body coverage mask for the renderer if necessary. Keep open cuffs/neckline intentionally open; consider solidify around close-up edges. Keep garment origin/common parent and applied transforms identical to the base.

### Stage E: Rigging and LODs

13. Create a humanoid armature (hips/pelvis root, spine/chest, neck/head, clavicles, upper/lower arms, hands/fingers as needed, thighs/shins/feet/toes). Use Blender Armature or Rigify control rig; for GLB export include deformation bones only as appropriate. Bind in the approved A-pose. Apply mesh transforms before binding; automatic weights are only a starting point. Paint and normalize weights, limit influences for mobile, inspect elbows, shoulders, hips and knees. Use corrective shapes where needed. If eyes are separate, include eye bones; add facial shape keys only after likeness is approved.
14. Bind garments to the same skeleton and rest matrices; transfer weights from nearest body surface then hand-correct cuffs, belt and skirts. Use dedicated skirt/hair bones or simulation only when supported by the target engine; bake/export appropriate animation if required. Test each outfit in the same pose suite and eliminate clipping. For modular loading, export each clothing GLB separately with compatible rig or use an engine-side skin binding scheme; do not independently rename bones or move bind pose. Document compatibility.
15. Retain high master with sculpt/paint layers. Duplicate animation mesh into PC and phone LODs. Use manual edge-loop removal and/or Decimate in controlled regions, preserve facial loops, joints and UV seams, and rebake normals if necessary. Apply modifiers and triangulate before counting. Target <=60k and <=20k for entire rendered character. If wardrobe budgets are fixed, use 40k/14k bases and <=20k/6k garments or adopt a better measured allocation. Count hair cards/garments/accessories too. Preserve identical rig and relative positioning across LODs; verify face separately at every tier. Reduce materials/draw calls and texture memory as well as triangles.

### Stage F: Export and validate

16. Save native `.blend`, archive high sculpt and editable textures. Select only intended mesh(es) and deformation armature if applicable. File > Export > glTF 2.0, choose GLB, selected objects, export UVs, normals, materials, textures and skins/animations as required; use standard glTF-compatible materials. Verify scale and Y-up in exported file, common +Z front convention (adjust root/export orientation if needed), no reference planes/cameras/lights accidentally exported. Use embedded PNG/JPEG textures or engine-supported compression. Export character and outfit assets separately.
17. Re-import exported GLB into a fresh Blender scene and inspect dimensions and orientations. Run Khronos glTF validator, compare actual counts and check missing textures, normals, joint weights, morphs, material extensions and UVs. Render all seven views, close-up face and neutral clay images; compare with reference overlays. Review and sign off face gate first, then body, hair, outfit and animation gates. Load in actual three.js/game/WebXR build and benchmark desktop/mobile/headset. Archive exact versions, validation JSON and known limitations. Repeat corrections rather than waiving failures. This human workflow is likely the best path to a genuinely accurate production asset from these painted references.

## 12. Lessons learned and prioritized next iteration

- Likeness is primarily geometry plus correct, visibility-aware color placement; more polygons cannot repair a wrong face. Front-only paint can look convincing even when profile geometry is wrong. Correct head sculpture, eye geometry and hairline before spending time on bodies/outfits/LOD.
- A turnaround illustration is not inherently calibrated multiview data. Different poses, projection and apparent asymmetry must be resolved deliberately. Use all views as constraints and retain a discrepancy log. Estimate missing depth manually or obtain additional consistent artwork; never invent accuracy claims for occluded regions.
- Semantic RGB masks alone confuse hair, skin, eyes and shadows. Nearest-valid fill and normal blending smear features over the wrong surfaces, especially at temples. Use artist-authored masks, camera transforms, Z-buffer visibility, occlusion and separate head/hair/eye UV regions. Manually fill unseen patches. Avoid copying one side image onto both asymmetric sides.
- The implicit field approach is useful for rapid volumetric blockouts, but marching-cubes triangles are not a deformable humanoid topology. Retopologize, use real eye and mouth features and maintain consistent bone/UV layouts. Do not derive final animation weights directly from a triangle soup without topology inspection.
- UV per triangle was convenient for a quick projection experiment but bloats vertex data and causes mip/seam problems. A proper charted UV layout is a requirement, not optional polish. Preserve correspondence and bake down to clean low mesh rather than simply reducing triangle count.
- Model body, hair, eyes, swimsuit and interchangeable wardrobe as separately addressable assets, with deliberate fit and shared skeleton. Garment shells are a useful start, not fitted/animated tailoring. Test skin coverage and garment movement; one combined material is not a wardrobe.
- Budget dressed totals. PC/phone standalone bases use the full cap, so alternative bases reserve geometry for clothes. Also budget actual exported vertices, GPU texture memory, draw calls and frame times. Mobile and headset may need stricter budgets and GPU-compressed textures.
- Validate the exported artifact, not a polished concept image or the pre-export mesh. Include failure evidence and preserve reproducibility. Never label a prototype production-ready merely because the file loads.

Priority order for next iteration: (1) align cameras and approve clay head from front/oblique/profile, (2) rebuild hairline and actual eyes/lips, (3) paint clean face UVs using visibility-aware reference projection and manual repair, (4) obtain human face approval, (5) finish body/hands/feet and separate swimsuit, (6) retopologize and rig master, (7) refit wardrobe, (8) create true animation-ready LODs, (9) engine/device test and final approval.

## 13. Reusable full agent prompt

Copy the entire following prompt into an agent capable of generating and inspecting actual 3D files. Attach the character reference files; if reusing this for another character, replace the name, identity features, reference list and height while retaining the acceptance rules.

```text
ROLE: You are a senior game-character artist, technical artist, and 3D asset pipeline engineer. Your task is to reconstruct a reference character as a genuine, fully three-dimensional asset, deliver engine-readable files and produce reproducible evidence. The identity authority is the supplied artwork, not an AI-generated substitute or a previous imperfect prototype.

INPUT: Samantha, stylized adult female character in a dark violet sleeveless swimsuit, long wavy lavender-to-pink hair with a side part, violet eyes, soft stylized face, and a relaxed A-pose. IMG_2892.png is the overview sheet; IMG_2893 through IMG_2899 are front, front three-quarter, profile, rear three-quarter, rear, opposite rear three-quarter, opposite front three-quarter. Treat as painted, potentially inconsistent views, not calibrated photos. Use the supplied references only for identity. Preserve the specified appearance; do not redesign her face/body to generic defaults. Height approximately 1.68 m, Y-up, +Z front, metres, feet on floor. No unnecessary changes to pose, costume, body or style. Ask for essential missing identity/pose details only if impossible to proceed; otherwise document uncertainty and deliver best supported prototype.

REQUIRED OUTPUTS: Actual mesh GLB 2.0 binary (embedded textures, no external URIs), a high-resolution master (retain editable source and all textures), PC <=60,000 triangles and phone <=20,000 triangles, including hair/visible accessories. High original may be heavier. Provide wardrobe-ready PC and phone variants reserving enough triangles for any one of the five outfits. Provide five distinct independent clothing-only GLBs (casual shirt/jeans, athletic top/leggings, explorer tunic/trousers, evening dress, futuristic suit), each with named pieces, source and optimized PC/phone versions. Shared rest pose, origin, scale, axis and skeleton if present. Outfits must be real geometry, never painted onto the body. Separate body, eyes, hair, swimsuit and clothing where technically possible. Provide full texture library of every image actually embedded, with material/UV/color-space manifest and exact matching tier mapping. If using FBX/OBJ/VRM intermediate, convert and verify final GLB. Supply high editable project file or reproducible mesh-generation source where possible.

WORKFLOW: Inspect alpha and reference crops; record landmarks and inconsistent poses/perspective. Estimate or calibrate per-view camera transforms, align views to a consistent canonical pose and height. Build real anatomical volumes and separate hair clumps. Prioritize head geometry and true eyes/lids, nose, lips, jaw, hairline and profile. Generate neutral clay renders and compare face against every relevant angle BEFORE investing heavily in full-body refinement, wardrobe or LOD. Do not use a single projected front image as evidence of likeness. Use semantic masks, depth/visibility-aware texture projection and clean charted UVs, with manually corrected seams and hidden areas. Maintain recognizable asymmetry. Prefer proper artist retopology, rig-friendly loops and efficient vertices. Use a shared humanoid skeleton, with normalized weights and suitable bone hierarchy if capable; if not, explicitly deliver static unrigged mesh. Do not invent a rig or claim animation readiness. For rigged garments use identical bind pose, bone hierarchy, names, weights and scale, and test movement. Keep clothing modular and test for intersections/coverage. Optimize whole dressed avatar, not just body. Preserve master source and all textures. Retain scripts/configuration and exact export settings.

HARD GATES: Validate actual exported GLB header, buffers, embedded textures, UVs/normals, triangle and vertex counts, 1.68 m height, Y-up and facing, correct floor origin. Run official glTF validator and actual target engine import if available; record which checks actually ran. Render actual exported model (not concept art) from seven matching viewpoints and an eight-angle turntable, plus front, both 3/4 and both profiles of the face at >=1024 px face resolution; render texture-free clay head too. Compare aligned landmark error and silhouette overlap when possible; record method and values, not fabricated metrics. Proposed initial thresholds: body silhouette IoU >=.90, hair >=.85; mean facial landmark error <=2% head width and no key landmark >4%, only after valid camera alignment. Human face approval required regardless of numeric results. Fail if ghost facial features, visible seams, hair through face, or recognizable identity changes. Check every LOD independently. Test body/cloth clipping at rest and in movement if rigged; check materials under representative lighting. Benchmark real PC, phone and VR where available; triangle count does not guarantee performance. If any gate fails, attempt targeted corrections; report exact failures and label asset PROTOTYPE rather than claiming finished accuracy. Never fabricate execution, previews, test results, file paths or capabilities.

DOCUMENTATION: Produce a detailed Markdown report with actual inputs, assumptions, algorithms/tools and versions, mathematical/geometry steps, camera and texture method, UV layout, LOD triangle allocations and real counts, material settings, exact source-to-output commands, texture inventory, garment construction process for each piece, rigging and engine integration, actual validation and unresolved defects. Include a conventional step-by-step non-AI Blender/manual workflow from references through sculpt, retopology, UVs, paint/bake, rigging, modular clothing, LOD, export and device testing. Include lessons learned, accuracy rules, prioritized fixes, and this reusable agent prompt. Package files with manifest, checksums, reference images, source, previews and all texture PNGs. State any decisions not explicitly specified by the user. Give verified links to actual output files. A rendered image or instructions alone is not a substitute for the requested mesh; if unavailable, report the limitation and deliver only genuine supported outputs.
```

## 14. Final release status

Static technical prototype: delivered. Three primary character LODs and two wardrobe-compatible bases: structurally checked. Five distinct clothing-only assets with PC/phone variants and extracted PNG library: delivered. Artist-approved face, anatomically accurate retopology, rigging, animation, shader/UV optimization, production-fit clothing and real-device verification: **not complete**. This package should be ingested as an experimental reference and pipeline baseline, with the face gate blocking production use.

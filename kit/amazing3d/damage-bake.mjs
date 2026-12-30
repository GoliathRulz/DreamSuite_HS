// harness/amazing3d/damage-bake.mjs - GENERATED: a machine's damage file, made and checked.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
// damage-bake.mjs - the damage file of a machine: draft it from the model, work out its falls, check it.
//
// Why: a machine breaks apart in the studio and in the games from one file beside its model (`<piece>-damage.json`,
// STUDIO-GUIDE.md "Damage"). The falls in it come from a real physics engine, which must not run on the
// live site, so they are worked out here, once, and kept as plain numbers.
//
// What is in it:
//   find <model.glb>          a first damage file: every wheel, cog, turret and door the model has a bone for, with its
//                             size and place, and guessed weights and hit points for a person to correct (the studio's
//                             Damage box makes the same one)
//   bake <file-damage.json>   works out how each part falls and writes the falls into the file
//   check <file-damage.json>  the faults in the file and whether its falls are the ones this engine gives; exit 1
//                             if not
//   draftParts, bakeAll       the same, for another tool (the maker's own check)
//
// Edges: reads one model or one damage file and writes only the damage file it was given. The engine is the pinned copy
// in engine/ (its hash is held by the maker's own check).
// Flow: find, correct by hand, bake, check; then look at it in the studio's damage bench.
// Works with: studio/damage.js, damage-world.mjs, STUDIO-GUIDE.md
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { checkDamage, draftDamage, growBox } from './studio/damage.js';
import { bakeFall } from './damage-world.mjs';

// The pinned engine, as the kit carries it.
const ENGINE = new URL('./engine/rapier3d.min.js.gz', import.meta.url);
// The ways a part may be knocked off, as [out, along]: one is picked by the machine's seed, so two never fall alike.
const BLOWS = [[1, 0.2], [0.8, -0.6]];
// A part at the machine's nose or tail comes off that way, clear of the body, a little to one side or the other.
const END_BLOWS = [[0.3, 1], [-0.45, 1]];
// How near the middle line, and how far from the middle, such a part stands, in metres.
const END_ASIDE = 0.15, END_ALONG = 0.75;
// A wheel rolls off along its own track, a little outward, fore or aft.
const WHEEL_BLOWS = [[0.35, 1], [0.7, 1]];

/** Unpack the pinned engine and start it. */
export async function engine() {
  const code = gunzipSync(fs.readFileSync(ENGINE)).toString('base64');
  const mod = await import('data:text/javascript;base64,' + code), RAPIER = mod.default || mod;
  await RAPIER.init();
  return RAPIER;
}

/** Every part's falls, worked out by the engine: { partId: [{ hz, k }] }. */
export function bakeAll(RAPIER, spec) {
  const falls = {};
  for (const p of spec.parts) {
    if (p.kind === 'body') continue;
    const side = p.pivot[0] >= 0 ? 1 : -1, end = p.pivot[2] >= 0 ? 1 : -1;
    const atEnd = Math.abs(p.pivot[0]) < END_ASIDE && Math.abs(p.pivot[2]) > END_ALONG;
    if (p.blows) { falls[p.id] = p.blows.map((dir) => bakeFall(RAPIER, spec, p.id, dir)); continue; }
    falls[p.id] = (p.kind === 'wheel' || atEnd ? (atEnd ? END_BLOWS : WHEEL_BLOWS).map(([x, z]) => [x * side, z * end]) : BLOWS.map(([x, z]) => [x * side, z])).map((dir) => bakeFall(RAPIER, spec, p.id, dir));
  }
  return falls;
}

/** A GLB's JSON and its binary part. */
function readGlb(file) {
  const b = fs.readFileSync(file);
  if (b.length < 28 || b.readUInt32LE(0) !== 0x46546c67) throw new Error(file + ' is not a GLB');
  const n = b.readUInt32LE(12);
  return { json: JSON.parse(b.subarray(20, 20 + n).toString('utf8')), bin: b.subarray(28 + n) };
}

/** A reader for one accessor: (item, component) to a number. */
function reader({ json, bin }, id) {
  const a = json.accessors[id], v = json.bufferViews[a.bufferView], wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
  const [size, get] = { 5126: [4, 'readFloatLE'], 5123: [2, 'readUInt16LE'], 5121: [1, 'readUInt8'], 5125: [4, 'readUInt32LE'] }[a.componentType];
  const start = (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || size * wide;
  return { count: a.count, at: (i, c) => bin[get](start + i * stride + c * size) };
}

/** A first damage file for a model, for a person to correct: a part for each bone that names one. */
export function draftParts(file) {
  const glb = readGlb(file), { json } = glb, skin = (json.skins || [])[0], boxes = new Map();
  if (!skin) throw new Error(file + ' has no skeleton, so its parts cannot be told apart');
  for (const mesh of json.meshes) for (const prim of mesh.primitives) {
    const P = reader(glb, prim.attributes.POSITION), J = reader(glb, prim.attributes.JOINTS_0), W = reader(glb, prim.attributes.WEIGHTS_0);
    for (let i = 0; i < P.count; i += 1) {
      let best = 0;
      for (let c = 1; c < 4; c += 1) if (W.at(i, c) > W.at(i, best)) best = c;
      growBox(boxes, json.nodes[skin.joints[J.at(i, best)]].name, [P.at(i, 0), P.at(i, 1), P.at(i, 2)]);
    }
  }
  const name = path.basename(file).replace(/(\.(pc|phone))?\.glb$/, ''), spec = draftDamage(name, name, boxes);
  if (!spec) throw new Error(file + ' has no bone named for a wheel, cog, turret, door or the like');
  return spec;
}

/** The faults in a damage file, its falls included. */
export function faultsIn(RAPIER, spec) {
  const bad = checkDamage(spec);
  if (bad.length) return bad;
  const want = bakeAll(RAPIER, spec);
  for (const id of Object.keys(want)) if (JSON.stringify((spec.falls || {})[id]) !== JSON.stringify(want[id])) bad.push('the falls of ' + id + ' are not the ones the engine gives now: run bake');
  return bad;
}

/** A damage file as text: indented, with each short list of numbers on one line. */
export const asText = (spec) => JSON.stringify(spec, null, 1).replace(/\[[\s\d.,-]*\]/g, (list) => list.replace(/\s+/g, '')) + '\n';

/** Run the command line's find, bake or check. */
async function main([command, file]) {
  if (!['find', 'bake', 'check'].includes(command) || !file) throw new Error('use: node harness/amazing3d/damage-bake.mjs find <model.glb> | bake <file-damage.json> | check <file-damage.json>');
  if (command === 'find') { console.log(asText(draftParts(file))); return; }
  const spec = JSON.parse(fs.readFileSync(file, 'utf8')), RAPIER = await engine();
  if (command === 'bake') {
    const bad = checkDamage({ ...spec, falls: {} });
    if (bad.length) throw new Error(bad.join('\n'));
    spec.falls = bakeAll(RAPIER, spec);
    fs.writeFileSync(file, asText(spec));
    console.log('baked ' + Object.keys(spec.falls).length + ' parts into ' + path.basename(file) + ' (' + Math.round(fs.statSync(file).size / 1024) + ' KB)');
    return;
  }
  const bad = faultsIn(RAPIER, spec);
  for (const b of bad) console.error('FAULT ' + b);
  if (bad.length) process.exitCode = 1; else console.log(path.basename(file) + ' is sound');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((err) => { console.error(err.message); process.exitCode = 1; });

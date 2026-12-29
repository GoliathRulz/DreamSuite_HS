// harness/amazing3d/studio/damage.js - GENERATED: machine damage, the rules.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
// MACHINE DAMAGE, THE RULES: what each part of a machine can take, what stage it is in, what stops
// working, and how the machine stands once parts are off. Plain numbers, no picture and no page.
//
// Why: a war machine was one lump with one pool of hit points. A damage file (`<piece>-damage.json`, beside the model)
// says which parts it has, what each can take and what each does, so a broken wheel looks broken, comes off and drops
// that corner, and every game reads the same file (STUDIO-GUIDE.md "Damage").
//
// What is in it:
//   DAMAGE_FORMAT, STAGES          the file's format name; the four stages in order
//   checkDamage(spec)              the faults in a damage file, [] when it is sound
//   stageOf(health)                'new' | 'worn' | 'bent' | 'broken' for a health of 1 to 0
//   growBox(boxes, bone, point)   the box round each bone's shapes, one point at a time, for draftDamage()
//   draftDamage(piece, name, boxes) a first damage file for a model from those boxes, or null when it has no such bones
//   freshState(spec)               every part whole: { partId: health }
//   hitPart(spec, state, id, hp)   a new state after `hp` hit points on one part; what it cannot hold goes to the body
//   hitPointsOf(spec, state)       the machine's hit points left, the sum of its parts'
//   spreadHealth(spec, frac, seed) a state for a game that keeps one pool: `frac` of the hit points left, spread over
//                                  the parts in an order the seed picks, always adding up to exactly that share
//   offParts(spec, state)          the ids of the parts that have come off, with every part that stood on one of them
//   standsOn(spec, part, id)       true when a part stands on another one (its `on`), straight or through a third
//   effectsOf(spec, state)         { speed, moves, systems, jammed, words }: what still works, in numbers and in words
//   restPose(spec, off)            how the body stands with those parts off: { up: [x, y, z], y }
//   tossAt(seed, from, t, floor)   where a small loose piece (a spoke, a plank) is t seconds after it snapped
//   fallAt(fall, t)                where a baked fall has a part at t: { p: [x, y, z], q: [x, y, z, w] }
//
// Edges: pure. It reads what it is given and changes nothing; no clock, no random numbers (a seed gives the same answer
// every time, so a replay looks the same). Looks and the studio's bench only: no game's hit points, speed or damage
// rules read it, and none may until its owner decides so.
// Flow: a page loads the damage file, checkDamage() reads it, spreadHealth() or hitPart() gives each part's health, and
// studio/damage-look.js draws that state on the model.
// Works with: studio/damage-look.js, damage-world.mjs, a game's own loader, studio/damage-bench.js,
// damage-bake.mjs, the maker's own check
// The format every damage file names, so an older or newer file is refused instead of misread.
export const DAMAGE_FORMAT = 'amazing3d-damage-1';
// The four stages a part goes through, whole to gone.
export const STAGES = ['new', 'worn', 'bent', 'broken'];
// The kinds of part the rules know: what a kind does when it is hurt is in effectsOf().
export const PART_KINDS = ['body', 'wheel', 'gear', 'engine', 'turret', 'door', 'armour', 'load', 'cover', 'lamp', 'trim'];
// What a material may be made of, in the order the look's shader numbers them: a file's `stuff` says it where the
// material's name does not (an iron wheel whose material is only called wheel).
export const STUFFS = ['wood', 'metal', 'cloth', 'glow', 'flame'];
// Health above WORN_AT looks new; above BENT_AT it is worn; above nothing it is bent; at nothing it is broken.
const WORN_AT = 0.85, BENT_AT = 0.5;
// The most parts a file may have: the look's shader holds a fixed list, sized for phones.
export const MOST_PARTS = 24;
// The kind of part a bone's name says it is, for a first draft.
const BONE_KINDS = [[/wheel/i, 'wheel'], [/cog|gear/i, 'gear'], [/turret|barrels/i, 'turret'], [/door|hatch/i, 'door'], [/engine|motor/i, 'engine'], [/armou?r|plate/i, 'armour'], [/bell|drum|ram_/i, 'load'], [/lamp|lantern|glass/i, 'lamp'], [/flag|canopy/i, 'cover']];
// A draft's hit points, the body's share of them, its most parts, and its weight in kilograms for a cubic metre of box.
const DRAFT_HP = 400, BODY_SHARE = 0.3, DRAFT_PARTS = 16, DRAFT_WEIGHT = 120;
// The most small loose pieces (spokes, planks) a file may have, each one bone on the model.
export const MOST_LOOSE = 24;
// How much a hurt running part slows the machine, by its stage (a candidate until a game uses it).
const WHEEL_SPEED = { new: 1, worn: 1, bent: 0.8, broken: 0.55 };
const DRIVE_SPEED = { new: 1, worn: 1, bent: 0.85, broken: 0.7 };
// The share of the lost hit points that scuffs every part alike in spreadHealth(); the rest breaks parts one by one.
const EVEN_SHARE = 0.35;
// Gravity for the small loose pieces, in metres a second squared.
const GRAVITY = 9.81;

// A plain id, as the library's own.
const PLAIN_ID = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
/** True for a list of three finite numbers (a point or a direction). */
const isPoint = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
/** x held between lo and hi. */
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
/** The part with this id, or undefined. */
const partOf = (spec, id) => spec.parts.find((p) => p.id === id);
/** The part that takes what others cannot hold: the machine's body. */
const bodyOf = (spec) => spec.parts.find((p) => p.kind === 'body');

/** Faults in a box that picks shapes out of the model: { mesh, lo, hi }. */
function pickFaults(pick, who) {
  if (!pick || typeof pick.mesh !== 'string' || !isPoint(pick.lo) || !isPoint(pick.hi)) return [who + ' needs mesh, lo and hi'];
  return pick.lo.some((v, i) => v > pick.hi[i]) ? [who + ' has its lo above its hi'] : [];
}

/** The faults in one part of a damage file. */
function partFaults(p, seen) {
  const bad = [], who = 'part ' + (p && p.id), before = new Set(seen);
  if (!p || !PLAIN_ID.test(String(p.id))) return ['a part needs a plain id: ' + JSON.stringify(p && p.id)];
  if (seen.has(p.id)) bad.push(who + ' is listed twice');
  seen.add(p.id);
  if (typeof p.name !== 'string' || !p.name) bad.push(who + ' has no name');
  if (!PART_KINDS.includes(p.kind)) bad.push(who + ' is of no known kind (' + p.kind + ')');
  if (!(p.hp > 0)) bad.push(who + ' needs hit points above 0');
  if (!(p.mass > 0)) bad.push(who + ' needs a weight in kilograms');
  if (!isPoint(p.pivot)) bad.push(who + ' needs its pivot, [x, y, z] in the model\'s metres');
  if (p.kind !== 'body' && !p.bone && !(Array.isArray(p.take) && p.take.length)) bad.push(who + ' needs a bone, or the shapes it takes');
  if (p.on !== undefined && (p.kind === 'body' || !before.has(p.on))) bad.push(who + ' stands on ' + p.on + ', which is not a part listed above it');
  if (p.feet !== undefined && !(Array.isArray(p.feet) && p.feet.every(isPoint))) bad.push(who + ' needs its feet as points, [x, y, z]');
  if (p.blows !== undefined && !(Array.isArray(p.blows) && p.blows.length && p.blows.every((d) => Array.isArray(d) && (d.length === 2 || d.length === 3) && d.every(Number.isFinite)))) bad.push(who + ' needs its blows as ways it may be knocked off, [x, z] or [x, z, up]');
  if (p.crew !== undefined && !(Array.isArray(p.crew) && p.crew.every((n) => Number.isInteger(n) && n >= 0))) bad.push(who + ' needs its crew as seat numbers, from 0');
  for (const t of p.take || []) bad.push(...pickFaults(t, who + ' take'));
  if (p.kind === 'wheel' && !(p.r > 0 && isPoint(p.axis) && isPoint(p.foot))) bad.push(who + ' is a wheel: it needs r, axis and foot (what stands on the ground when it is off)');
  for (const s of p.loose || []) {
    bad.push(...pickFaults(s, who + ' loose'));
    if (!(s.at > 0 && s.at < 1)) bad.push(who + ' loose needs `at`, the health it snaps at, between 0 and 1');
  }
  return bad;
}

/** The faults in a damage file, as short sentences; [] when it is sound. */
export function checkDamage(spec) {
  if (!spec || spec.format !== DAMAGE_FORMAT) return ['not a damage file (its format is not ' + DAMAGE_FORMAT + ')'];
  const bad = [], seen = new Set();
  if (!Array.isArray(spec.parts) || !spec.parts.length || spec.parts.length > MOST_PARTS) return ['it needs 1 to ' + MOST_PARTS + ' parts'];
  for (const p of spec.parts) bad.push(...partFaults(p, seen));
  if (spec.parts.filter((p) => p.kind === 'body').length !== 1) bad.push('it needs exactly one body part');
  else for (const p of spec.parts) if (p.on === bodyOf(spec).id) bad.push('part ' + p.id + ' needs no `on`: every part stands on the body');
  const loose = spec.parts.reduce((n, p) => n + (p.loose || []).length, 0);
  if (loose > MOST_LOOSE) bad.push(loose + ' loose pieces, over the most a machine may have (' + MOST_LOOSE + ')');
  const sum = spec.parts.reduce((n, p) => n + p.hp, 0);
  if (!(spec.hp > 0) || Math.abs(sum - spec.hp) > 1e-6) bad.push('its parts add up to ' + sum + ' hit points, not the machine\'s ' + spec.hp);
  if (!spec.hull || !isPoint(spec.hull.com) || !Array.isArray(spec.hull.boxes) || !spec.hull.boxes.length || !spec.hull.boxes.every((b) => isPoint(b.c) && isPoint(b.h))) bad.push('it needs hull { com, boxes: [{ c, h }] }');
  if (spec.splinters !== undefined && !['wood', 'metal'].includes(spec.splinters)) bad.push('its splinters are wood or metal, not ' + spec.splinters);
  for (const [mesh, stuff] of Object.entries(spec.stuff || {})) if (!STUFFS.includes(stuff)) bad.push('stuff of ' + mesh + ' is none the look knows (' + stuff + ')');
  for (const s of spec.systems || []) {
    if (!PLAIN_ID.test(String(s.id)) || !s.name || !Array.isArray(s.parts) || !(s.need >= 1 && s.need <= s.parts.length)) bad.push('system ' + s.id + ' needs id, name, parts and need');
    else for (const id of s.parts) if (!seen.has(id)) bad.push('system ' + s.id + ' names no such part: ' + id);
  }
  for (const [id, list] of Object.entries(spec.falls || {})) {
    if (!seen.has(id)) bad.push('a fall for no such part: ' + id);
    else if (!Array.isArray(list) || !list.length || !list.every((f) => f.hz > 0 && Array.isArray(f.k) && f.k.length >= 14 && f.k.length % 7 === 0 && f.k.every(Number.isInteger))) bad.push('the falls of ' + id + ' are damaged');
  }
  return bad;
}

/** Grow the box round one bone's shapes, in a Map of bone name to { lo, hi }, to hold this point. */
export function growBox(boxes, bone, point) {
  let box = boxes.get(bone);
  if (!box) boxes.set(bone, box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
  for (let c = 0; c < 3; c += 1) { box.lo[c] = Math.min(box.lo[c], point[c]); box.hi[c] = Math.max(box.hi[c], point[c]); }
}

/** A part's name in words: a wheel by its corner, any other part by its bone's own name and side. */
function draftName(bone, kind, pivot) {
  const side = Math.abs(pivot[0]) < 0.05 ? '' : pivot[0] > 0 ? 'left ' : 'right ';
  if (kind === 'wheel') return (pivot[2] >= 0 ? 'front ' : 'back ') + side + 'wheel';
  const word = bone.replace(/^mech/i, '').replace(/[._ ]?[LR]$/, '').replace(/(_\d+)+$/, '').replace(/[^a-zA-Z0-9]+/g, ' ').trim().toLowerCase();
  return side + (word || kind);
}

/**
 * A first damage file for a model, from the box round each of its bones' shapes: a part for every bone whose name
 * says wheel, cog, turret, door and the like, and the rest as the body. Its weights and hit points are guesses from
 * size, for a person to correct, and it has no falls yet, so its parts drop by the simple rule of tossAt(). Null when
 * no bone is such a part.
 */
export function draftDamage(piece, name, boxes) {
  const round = (v) => Math.round(v * 1e4) / 1e4, volume = (b) => b.hi.reduce((n, v, c) => n * Math.max(0.01, v - b.lo[c]), 1);
  const kindOf = (bone) => (BONE_KINDS.find(([re]) => re.test(bone)) || [])[1];
  const found = [...boxes].filter(([bone]) => kindOf(bone)).sort((a, b) => volume(b[1]) - volume(a[1])).slice(0, DRAFT_PARTS);
  if (!found.length) return null;
  const hull = new Map();
  for (const [bone, b] of boxes) if (!found.some(([f]) => f === bone)) { growBox(hull, 'hull', b.lo); growBox(hull, 'hull', b.hi); }
  const box = hull.get('hull') || found[0][1], middle = box.lo.map((v, c) => round((v + box.hi[c]) / 2));
  const ids = new Set(['body']), names = new Set(), each = Math.max(1, Math.floor((DRAFT_HP * (1 - BODY_SHARE)) / found.length));
  const parts = found.map(([bone, b]) => {
    const kind = kindOf(bone), size = b.hi.map((v, c) => v - b.lo[c]), thin = size.indexOf(Math.min(...size)), axis = [0, 0, 0];
    axis[thin] = 1;
    const pivot = b.lo.map((v, c) => round((v + b.hi[c]) / 2)), r = round(Math.max(...size) / 2), half = round(size[thin] / 2);
    let id = bone.replace(/[^a-zA-Z0-9]/g, '').replace(/^[0-9]+/, '').slice(0, 28) || 'part', label = draftName(bone, kind, pivot);
    for (let n = 2, was = id; ids.has(id); n += 1) id = was + n;
    for (let n = 2, was = label; names.has(label); n += 1) label = was + ' ' + n;
    ids.add(id); names.add(label);
    const part = { id, name: label, kind, bone, hp: each, mass: round(Math.max(0.5, volume(b) * DRAFT_WEIGHT)), pivot, axis, r, half };
    // with a wheel off, its corner stands on the axle's end: just inside the wheel, a little under its middle
    if (kind === 'wheel') part.foot = [round(pivot[0] - Math.sign(pivot[0]) * half), round(pivot[1] - r * 0.1), pivot[2]];
    return part;
  });
  const body = { id: 'body', name: 'body', kind: 'body', hp: DRAFT_HP - each * parts.length, mass: round(Math.max(1, volume(box) * DRAFT_WEIGHT)), pivot: middle };
  // it still rolls with one wheel off, and no more than one
  const wheels = parts.filter((p) => p.kind === 'wheel').map((p) => p.id), systems = wheels.length > 2 ? [{ id: 'wheels', name: 'Wheels', parts: wheels, need: wheels.length - 1 }] : [];
  return { format: DAMAGE_FORMAT, piece, name, hp: DRAFT_HP, hull: { com: middle, boxes: [{ c: middle, h: box.hi.map((v, c) => round(Math.max(0.01, (v - box.lo[c]) / 2))) }] }, systems, parts: [body, ...parts] };
}

/** The stage a health of 1 (whole) to 0 (gone) is in. */
export function stageOf(health) {
  if (!(health > 0)) return 'broken';
  return health > WORN_AT ? 'new' : health > BENT_AT ? 'worn' : 'bent';
}

/** A machine with every part whole. */
export function freshState(spec) {
  return Object.fromEntries(spec.parts.map((p) => [p.id, 1]));
}

/** The machine's hit points left in this state. */
export function hitPointsOf(spec, state) {
  return spec.parts.reduce((n, p) => n + p.hp * clamp(state[p.id], 0, 1), 0);
}

/**
 * The state after `hp` hit points land on part `id`. What the part cannot hold goes to the body, and what the body
 * cannot hold goes to the other parts in the file's order, so no hit points are ever lost or made.
 */
export function hitPart(spec, state, id, hp) {
  const first = partOf(spec, id);
  if (!first) throw new Error('no such part to hit: ' + id);
  const next = { ...state };
  let left = Math.max(0, Number(hp) || 0);
  for (const p of [first, bodyOf(spec), ...spec.parts]) {
    const has = p.hp * clamp(next[p.id], 0, 1), take = Math.min(has, left);
    // a sliver under a millionth of a hit point is rounding, not health
    next[p.id] = has - take < 1e-6 ? 0 : (has - take) / p.hp;
    left -= take;
    if (left <= 0) break;
  }
  return next;
}

/** A small repeatable random number maker (mulberry32): the same seed gives the same run of numbers in 0 to 1. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Part health for a game that keeps one pool of hit points: `frac` (1 to 0) of the machine's hit points left. The seed
 * picks the order the parts break in, the body always last; every part also scuffs a little as the pool drops. The
 * parts always add up to exactly `frac` of the machine, and less left never makes any part better.
 */
export function spreadHealth(spec, frac, seed = 0) {
  const lost = 1 - clamp(Number(frac) || 0, 0, 1), rnd = seeded(seed);
  const order = spec.parts.map((p) => ({ p, k: p.kind === 'body' ? 2 : rnd() })).sort((a, b) => a.k - b.k).map((o) => o.p);
  // each part ends at (1 - broken share) * scuff, so solve for the share that makes the sum come out exact
  const scuff = 1 - EVEN_SHARE * lost;
  let toBreak = lost >= 1 ? spec.hp : spec.hp * (1 - (1 - lost) / scuff);
  const state = {};
  for (const p of order) {
    const gone = clamp(toBreak / p.hp, 0, 1);
    toBreak = Math.max(0, toBreak - p.hp);
    const health = (1 - gone) * scuff;
    state[p.id] = health < 1e-9 ? 0 : health;
  }
  return state;
}

/** True when a part stands on the part `id`, straight or through another: it cannot stay up when that one goes. */
export function standsOn(spec, part, id) {
  for (let p = part; p && p.on; p = partOf(spec, p.on)) if (p.on === id) return true;
  return false;
}

/** The ids of the parts that are off the machine, those that stood on one too (the body never comes off). */
export function offParts(spec, state) {
  const off = new Set();
  // a part is listed below the one it stands on, so one pass finds them all
  for (const p of spec.parts) if (p.kind !== 'body' && (stageOf(state[p.id]) === 'broken' || off.has(p.on))) off.add(p.id);
  return [...off];
}

/** Part names as a sentence reads them: "the horn", "the horn and the lamp". */
function nameList(parts) {
  const names = parts.map((p) => p.name.charAt(0).toLowerCase() + p.name.slice(1));
  return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
}

/**
 * What still works. `speed` is a share of full speed (0 when it cannot move), `moves` says whether it can, `systems`
 * is each named system and whether it works, `jammed` lists turrets and doors too bent to turn, `words` says it
 * plainly.
 */
export function effectsOf(spec, state) {
  const gone = new Set(offParts(spec, state));
  const stage = (id) => (gone.has(id) ? 'broken' : stageOf(state[id]));
  let speed = 1;
  for (const p of spec.parts) {
    if (p.kind === 'wheel') speed *= WHEEL_SPEED[stage(p.id)];
    if (p.kind === 'gear' || p.kind === 'engine') speed *= DRIVE_SPEED[stage(p.id)];
  }
  const systems = (spec.systems || []).map((s) => ({ id: s.id, name: s.name, works: s.parts.filter((id) => stage(id) !== 'broken').length >= s.need }));
  const dead = stage(bodyOf(spec).id) === 'broken';
  const moves = !dead && systems.every((s) => s.works);
  const jammed = spec.parts.filter((p) => (p.kind === 'turret' || p.kind === 'door') && ['bent', 'broken'].includes(stage(p.id)));
  const off = spec.parts.filter((p) => gone.has(p.id));
  const words = [];
  if (dead) words.push('Wrecked.');
  else if (!moves) words.push('It cannot move: ' + systems.filter((s) => !s.works).map((s) => s.name.toLowerCase()).join(' and ') + ' gone.');
  else words.push(speed < 1 ? 'Moves at ' + Math.round(speed * 100) + '% speed.' : 'Moves at full speed.');
  if (off.length) words.push('Off: ' + nameList(off) + '.');
  if (jammed.length) words.push('Jammed: ' + nameList(jammed) + '.');
  return { speed: moves ? speed : 0, moves, systems, jammed: jammed.map((p) => p.id), words: words.join(' ') };
}

/** a minus b. */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** The cross product of a and b. */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The dot product of a and b. */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * How the body stands with the parts in `off` gone. Each wheel stands on its rim; a corner whose wheel is off stands on
 * its `foot` (the axle's end), and the hull's `feet`, with those of each part still on, are the other low points that
 * can touch. It finds the three points
 * the body comes to rest on: the plane through them has every other point above it and the centre of weight over it.
 * Gives the ground's up direction as the body sees it, and `y`, how far the body moves up (below 0: down) after
 * turning.
 */
export function restPose(spec, off = []) {
  const gone = new Set(off), wheels = spec.parts.filter((p) => p.kind === 'wheel');
  const lost = wheels.filter((w) => gone.has(w.id));
  if (!lost.length) return { up: [0, 1, 0], y: 0 };
  const points = wheels.map((w) => (gone.has(w.id) ? w.foot : [w.pivot[0], w.pivot[1] - w.r, w.pivot[2]])).concat(spec.hull.feet || []);
  for (const p of spec.parts) if (p.feet && !gone.has(p.id)) points.push(...p.feet);
  // the load shifts a little toward the lost corners, which decides the even case of one wheel off an even wagon
  const com = [...spec.hull.com];
  for (const w of lost) { com[0] += 0.04 * w.pivot[0]; com[2] += 0.04 * w.pivot[2]; }
  let best = null;
  for (let i = 0; i < points.length; i += 1) for (let j = i + 1; j < points.length; j += 1) for (let k = j + 1; k < points.length; k += 1) {
    const [a, b, c] = [points[i], points[j], points[k]];
    let n = cross(sub(b, a), sub(c, a));
    const len = Math.hypot(...n);
    if (len < 1e-6 || Math.abs(n[1]) / len < 0.5) continue;   // in a line, or steeper than 60 degrees: not a stance
    n = n.map((v) => v / len * Math.sign(n[1]));
    if (points.some((p) => dot(sub(p, a), n) < -1e-6)) continue;   // another point would be under the ground
    // the centre of weight, dropped straight down onto the plane, must land inside the three points
    const h = dot(sub(com, a), n), foot = com.map((v, m) => v - n[m] * h);
    const side = [[a, b], [b, c], [c, a]].map(([p, q]) => dot(cross(sub(q, p), sub(foot, p)), n));
    const inside = side.every((s) => s >= -1e-6) || side.every((s) => s <= 1e-6);
    if (inside && (!best || h < best.h)) best = { h, up: n, y: -dot(a, n) };
  }
  return best ? { up: best.up, y: best.y } : { up: [0, 1, 0], y: 0 };
}

/**
 * Where a small loose piece is, t seconds after it snapped off at `from`: thrown up and out by its seed, turning, then
 * lying still on the floor. { p: [x, y, z], q: [x, y, z, w], down }: q its turn since it snapped, down 0 to 1 as
 * it lands.
 */
export function tossAt(seed, from, t, floor = 0.03) {
  const rnd = seeded(seed * 7919 + 17), out = Math.atan2(from[2], from[0]) + (rnd() - 0.5) * 1.4;
  const v = [Math.cos(out) * (0.7 + rnd()), 1.2 + 1.6 * rnd(), Math.sin(out) * (0.7 + rnd())];
  const drop = Math.max(0, from[1] - floor), lands = (v[1] + Math.sqrt(v[1] * v[1] + 2 * GRAVITY * drop)) / GRAVITY;
  const u = clamp(t, 0, lands), axis = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], len = Math.hypot(...axis) || 1;
  const half = (3 + 5 * rnd()) * u / 2, s = Math.sin(half) / len;
  return { p: [from[0] + v[0] * u, Math.max(floor, from[1] + v[1] * u - GRAVITY * u * u / 2), from[2] + v[2] * u], q: [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)], down: lands > 0 ? u / lands : 1 };
}

/**
 * Where a baked fall has its part, t seconds after it came off. A fall is { hz, k }: seven whole numbers a frame,
 * millimetres for the place of its pivot and ten-thousandths for its turn since it came off. Past the end it lies
 * still.
 */
export function fallAt(fall, t) {
  const last = fall.k.length / 7 - 1, at = clamp(t * fall.hz, 0, last), i = Math.min(Math.floor(at), last - 1), f = at - i;
  const a = fall.k.slice(i * 7, i * 7 + 7), b = fall.k.slice(i * 7 + 7, i * 7 + 14);
  const same = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;   // the short way round
  const p = [0, 1, 2].map((m) => (a[m] + (b[m] - a[m]) * f) / 1000);
  const q = [3, 4, 5, 6].map((m) => a[m] + (same * b[m] - a[m]) * f), len = Math.hypot(...q) || 1;
  return { p, q: q.map((v) => v / len) };
}

/** The seconds a baked fall runs before its part lies still. */
export const fallLength = (fall) => (fall.k.length / 7 - 1) / fall.hz;

// harness/amazing3d/studio/surfaces-core.js - GENERATED: the walking surfaces library: paths, wear and their materials.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
(function (global) {
  'use strict';

  const VERSION = '1.3.0';

  const SURFACES = {
    'leaf-litter': { name: 'Leaf litter', src: 'forest_leaves_02', metres: 3.0, rough: [0.78, 0.96], relief: 1.6, stand: 0.62, soft: 0.45, fade: 20, scatter: [['leaf', 9], ['twig', 0.8], ['acorn', 0.3]], kick: 'leaf', sound: 'leaves', outdoor: true },
    'needle-litter': { name: 'Pine needles', src: 'forest_leaves_04', metres: 1.5, rough: [0.8, 0.96], relief: 1.4, stand: 0.55, soft: 0.4, fade: 20, scatter: [['needle', 14], ['cone', 0.25], ['twig', 0.6]], kick: 'leaf', sound: 'leaves', outdoor: true },
    'forest-floor': { name: 'Forest floor', src: 'forest_floor', metres: 2.14, rough: [0.8, 0.96], relief: 1.5, stand: 0.5, soft: 0.5, fade: 30, scatter: [['leaf', 4], ['twig', 1.2], ['pebble', 0.8]], kick: 'leaf', sound: 'leaves', outdoor: true },
    turf: { name: 'Turf', src: 'leafy_grass', metres: 2.0, rough: [0.82, 0.96], relief: 1.2, stand: 0.7, soft: 0.3, fade: 10, scatter: [['tuft', 10]], kick: 'grass', sound: 'grass', outdoor: true },
    meadow: { name: 'Meadow grass', src: 'sparse_grass', metres: 2.0, rough: [0.82, 0.96], relief: 1.2, stand: 0.66, soft: 0.35, fade: 12, scatter: [['tuft', 4], ['pebble', 0.4]], kick: 'grass', sound: 'grass', outdoor: true },
    'packed-dirt': { name: 'Packed dirt', src: 'dirt_floor', metres: 2.07, tint: [0.74, 0.68, 0.62], rough: [0.82, 0.97], relief: 1.1, stand: 0.3, soft: 0.4, fade: 30, scatter: [['pebble', 2]], kick: 'dust', sound: 'dirt', outdoor: true },
    'rutted-road': { name: 'Rutted road', src: 'muddy_tracks', metres: 2.25, rough: [0.7, 0.95], relief: 1.4, stand: 0.2, soft: 0.6, fade: 45, scatter: [['pebble', 1.5], ['straw', 0.4]], kick: 'dust', sound: 'dirt', outdoor: true },
    mud: { name: 'Mud', src: 'brown_mud_03', metres: 1.3, rough: [0.35, 0.8], relief: 1.3, stand: 0.1, soft: 1.0, fade: 60, scatter: [['leaf', 0.8], ['pebble', 0.4]], kick: 'splash', sound: 'mud', outdoor: true },
    sand: { name: 'Sand', src: 'coast_sand_01', metres: 15, rough: [0.85, 0.98], relief: 0.9, stand: 0.25, soft: 0.85, fade: 45, scatter: [['pebble', 0.4]], kick: 'dust', sound: 'sand', outdoor: true },
    gravel: { name: 'Gravel', src: 'gravel_floor', metres: 2.25, rough: [0.8, 0.95], relief: 1.5, stand: 0.45, soft: 0.15, fade: 8, scatter: [['pebble', 10]], kick: 'grit', sound: 'gravel', outdoor: true },
    cobble: { name: 'Cobbles', src: 'cobblestone_floor_08', metres: 2.0, rough: [0.72, 0.92], relief: 1.4, stand: 0.85, soft: 0, fade: 5, scatter: [['pebble', 0.5]], kick: null, sound: 'stone', outdoor: true },
    flagstone: { name: 'Flagstone path', src: 'grey_stone_path', metres: 1.8, rough: [0.74, 0.93], relief: 1.2, stand: 0.8, soft: 0, fade: 5, scatter: [['pebble', 0.3]], kick: null, sound: 'stone', outdoor: true },
    rock: { name: 'Rough rock', src: 'rock_ground', metres: 1.5, rough: [0.8, 0.95], relief: 1.6, stand: 0.9, soft: 0.05, fade: 5, scatter: [['pebble', 3]], kick: 'grit', sound: 'stone', outdoor: true },
    'mossy-rock': { name: 'Mossy rock', src: 'mossy_rock', metres: 3.0, rough: [0.82, 0.96], relief: 1.5, stand: 0.92, soft: 0.1, fade: 8, scatter: [['pebble', 1]], kick: null, sound: 'stone', outdoor: true },
    snow: { name: 'Snow', src: 'snow_01', metres: 2.0, rough: [0.6, 0.85], relief: 1.0, stand: 0.6, soft: 0.9, fade: 45, scatter: [], kick: 'spray', sound: 'snow', outdoor: true },
    planks: { name: 'Weathered planks', src: 'old_planks_02', laid: true, metres: 2.0, rough: [0.7, 0.9], relief: 1.0, stand: 0.75, soft: 0, fade: 5, scatter: [['straw', 0.3]], kick: null, sound: 'wood', outdoor: true },
    floorboards: { name: 'Floorboards', src: 'old_wooden_floor_01', laid: true, metres: 2.0, rough: [0.55, 0.85], relief: 0.9, stand: 0.75, soft: 0, fade: 5, scatter: [], kick: null, sound: 'wood', outdoor: false },
    'casino-carpet': { name: 'Casino carpet', src: 'dirty_carpet', pattern: 'casino', laid: true, metres: 0.8, tint: [0.7, 0.64, 0.62], rough: [0.88, 0.99], relief: 1.6, stand: 0.4, soft: 0.2, fade: 6, scatter: [], kick: null, sound: 'carpet', outdoor: false },
    'lounge-carpet': { name: 'Lounge carpet', src: 'dirty_carpet', pattern: 'lounge', laid: true, metres: 0.8, tint: [0.7, 0.64, 0.62], rough: [0.88, 0.99], relief: 1.6, stand: 0.4, soft: 0.2, fade: 6, scatter: [], kick: null, sound: 'carpet', outdoor: false },
    marble: { name: 'Honed marble', src: 'marble_01', laid: true, metres: 1.5, rough: [0.4, 0.62], relief: 0.7, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'stone', outdoor: false },
    'checker-tile': { name: 'Checker tile', src: 'checkered_pavement_tiles', laid: true, metres: 2.0, rough: [0.45, 0.75], relief: 0.8, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'stone', outdoor: false },
    parquet: { name: 'Herringbone parquet', src: 'herringbone_parquet', laid: true, metres: 3.4, rough: [0.45, 0.75], relief: 0.8, stand: 0.75, soft: 0, fade: 5, scatter: [], kick: null, sound: 'wood', outdoor: false },
    'tavern-flagstone': { name: 'Worn tavern flagstone', src: 'monastery_stone_floor', metres: 1.8, rough: [0.7, 0.92], relief: 1.2, stand: 0.8, soft: 0, fade: 5, scatter: [['straw', 0.15]], kick: null, sound: 'stone', outdoor: false },
    'brick-street': { name: 'Brick street', src: 'herringbone_pavement_04', laid: true, metres: 1.8, rough: [0.6, 0.9], relief: 1.2, stand: 0.8, soft: 0, fade: 5, scatter: [['pebble', 0.4], ['leaf', 0.3]], kick: null, sound: 'stone', outdoor: true },
    'mossy-cobble': { name: 'Mossy cobbles', src: 'mossy_cobblestone', metres: 2.0, rough: [0.75, 0.95], relief: 1.4, stand: 0.85, soft: 0.05, fade: 5, scatter: [['pebble', 0.5], ['leaf', 0.6]], kick: null, sound: 'stone', outdoor: true },
    'tilled-soil': { name: 'Tilled soil', src: 'farm_soil', metres: 2.0, rough: [0.85, 0.98], relief: 1.4, stand: 0.25, soft: 0.7, fade: 40, scatter: [['pebble', 1.2], ['straw', 0.6]], kick: 'dust', sound: 'dirt', outdoor: true },
    furrows: { name: 'Ploughed furrows', src: 'farm_furrows', laid: true, metres: 2.1, rough: [0.85, 0.98], relief: 1.6, stand: 0.3, soft: 0.7, fade: 40, scatter: [['straw', 0.8], ['pebble', 0.6]], kick: 'dust', sound: 'dirt', outdoor: true },
    'river-pebbles': { name: 'River pebbles', src: 'dry_river_pebbles', metres: 2.0, rough: [0.55, 0.9], relief: 1.5, stand: 0.6, soft: 0.1, fade: 8, scatter: [['pebble', 6], ['twig', 0.3]], kick: 'grit', sound: 'gravel', outdoor: true },
    'arena-sand': { name: 'Arena sand', src: 'gravelly_sand', metres: 2.48, rough: [0.85, 0.98], relief: 1.0, stand: 0.25, soft: 0.8, fade: 40, scatter: [['pebble', 0.8]], kick: 'dust', sound: 'sand', outdoor: true },
    'cracked-mud': { name: 'Cracked dry mud', src: 'mud_cracked_dry_03', metres: 1.5, rough: [0.82, 0.97], relief: 1.4, stand: 0.35, soft: 0.2, fade: 15, scatter: [['pebble', 0.6], ['twig', 0.3]], kick: 'dust', sound: 'dirt', outdoor: true },
    ashlar: { name: 'Cut stone wall', src: 'medieval_blocks_03', wall: true, laid: true, metres: 2.0, rough: [0.78, 0.95], relief: 1.5, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'stone', outdoor: false },
    'wall-plaster': { name: 'Weathered plaster wall', src: 'grey_plaster_03', wall: true, laid: true, metres: 1.0, rough: [0.82, 0.97], relief: 1.0, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'stone', outdoor: false },
    thatch: { name: 'Thatched roof', src: 'thatch_roof_angled', wall: true, laid: true, metres: 0.54, rough: [0.86, 0.98], relief: 1.6, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'dirt', outdoor: false },
    'roof-slate': { name: 'Slate roof', src: 'grey_roof_tiles_02', wall: true, laid: true, metres: 1.5, rough: [0.55, 0.85], relief: 1.5, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'stone', outdoor: false },
    'old-brick': { name: 'Old brick wall', src: 'castle_brick_02_red', wall: true, laid: true, metres: 1.5, rough: [0.8, 0.96], relief: 1.5, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'stone', outdoor: false },
    'board-wall': { name: 'Weathered board wall', src: 'weathered_planks', wall: true, laid: true, metres: 2.0, rough: [0.72, 0.93], relief: 1.3, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'wood', outdoor: false },
    'hewn-timber': { name: 'Hewn timber', src: 'rough_wood', wall: true, laid: true, metres: 0.5, rough: [0.72, 0.93], relief: 1.4, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'wood', outdoor: false },
    'tree-bark': { name: 'Tree bark', src: 'bark_brown_02', wall: true, laid: true, metres: 1.0, rough: [0.84, 0.98], relief: 1.7, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'wood', outdoor: false },
    'forged-metal': { name: 'Forged metal', src: 'metal_plate_02', wall: true, laid: true, metres: 2.0, rough: [0.34, 0.72], relief: 0.9, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'stone', outdoor: false },
    hessian: { name: 'Hessian cloth', src: 'hessian_230', wall: true, laid: true, metres: 0.27, rough: [0.86, 0.99], relief: 1.0, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'carpet', outdoor: false },
    'hide-leather': { name: 'Worn hide', src: 'brown_leather', wall: true, laid: true, metres: 0.4, rough: [0.55, 0.85], relief: 1.2, stand: 0.8, soft: 0, fade: 5, scatter: [], kick: null, sound: 'carpet', outdoor: false },
  };

  const TRANSITIONS = {
    'rutted-road|turf': { top: 'turf', width: 0.7, wander: 0.5, spill: [['tuft', 0.6], ['pebble', 0.4]] },
    'meadow|rutted-road': { top: 'meadow', width: 0.8, wander: 0.6, spill: [['tuft', 0.6], ['pebble', 0.5]] },
    'packed-dirt|turf': { top: 'turf', width: 0.5, wander: 0.4, spill: [['tuft', 0.4]] },
    'leaf-litter|packed-dirt': { top: 'leaf-litter', width: 0.9, wander: 0.7, spill: [['leaf', 1.2], ['twig', 0.5]] },
    'forest-floor|packed-dirt': { top: 'forest-floor', width: 0.8, wander: 0.6, spill: [['leaf', 0.9], ['twig', 0.5]] },
    'leaf-litter|turf': { top: 'leaf-litter', width: 1.2, wander: 0.9, spill: [['leaf', 1.5]] },
    'cobble|packed-dirt': { top: 'cobble', width: 0.35, wander: 0.25, spill: [['pebble', 0.4]] },
    'cobble|turf': { top: 'turf', width: 0.3, wander: 0.2, spill: [['tuft', 0.25]] },
    'flagstone|mossy-rock': { top: 'flagstone', width: 0.4, wander: 0.3, spill: [] },
    'flagstone|turf': { top: 'turf', width: 0.3, wander: 0.25, spill: [['tuft', 0.3]] },
    'mud|packed-dirt': { top: 'packed-dirt', width: 0.6, wander: 0.5, spill: [['pebble', 0.3]] },
    'mud|rutted-road': { top: 'rutted-road', width: 0.6, wander: 0.5, spill: [] },
    'gravel|turf': { top: 'turf', width: 0.4, wander: 0.35, spill: [['pebble', 0.5], ['tuft', 0.3]] },
    'packed-dirt|rock': { top: 'rock', width: 0.5, wander: 0.4, spill: [['pebble', 0.6]] },
    'leaf-litter|rock': { top: 'rock', width: 0.6, wander: 0.5, spill: [['leaf', 0.8]] },
    'sand|turf': { top: 'turf', width: 0.8, wander: 0.6, spill: [['tuft', 0.4]] },
    'floorboards|planks': { top: 'floorboards', width: 0.05, wander: 0, spill: [] },
    'casino-carpet|marble': { top: 'casino-carpet', width: 0.02, wander: 0, spill: [] },
    'checker-tile|lounge-carpet': { top: 'lounge-carpet', width: 0.02, wander: 0, spill: [] },
    'floorboards|lounge-carpet': { top: 'lounge-carpet', width: 0.02, wander: 0, spill: [] },
    'furrows|tilled-soil': { top: 'furrows', width: 0.6, wander: 0.4, spill: [['straw', 0.4]] },
    'packed-dirt|tilled-soil': { top: 'tilled-soil', width: 0.5, wander: 0.4, spill: [['pebble', 0.3]] },
    'river-pebbles|sand': { top: 'river-pebbles', width: 0.7, wander: 0.6, spill: [['pebble', 0.6]] },
    'mud|river-pebbles': { top: 'river-pebbles', width: 0.6, wander: 0.5, spill: [['pebble', 0.4]] },
    'brick-street|mud': { top: 'brick-street', width: 0.3, wander: 0.2, spill: [] },
    'cracked-mud|packed-dirt': { top: 'cracked-mud', width: 0.7, wander: 0.6, spill: [['pebble', 0.3]] },
    'mossy-cobble|turf': { top: 'turf', width: 0.35, wander: 0.25, spill: [['tuft', 0.3]] },
  };

  const PATCHES = {
    scuff: { name: 'Bare scuff', surface: 'packed-dirt', size: [0.6, 1.8], soft: 0.6, where: 'path', scatter: [['pebble', 1]] },
    'moss-clump': { name: 'Moss clump', surface: 'mossy-rock', size: [0.4, 1.4], soft: 0.7, where: 'shade', scatter: [] },
    puddle: { name: 'Puddle and mud', surface: 'mud', size: [0.5, 1.6], soft: 0.5, where: 'low', scatter: [['leaf', 0.5]] },
    'leaf-drift': { name: 'Leaf drift', surface: 'leaf-litter', size: [1.0, 3.0], soft: 0.8, where: 'tree', scatter: [['leaf', 14]] },
    'gravel-spill': { name: 'Gravel spill', surface: 'gravel', size: [0.4, 1.2], soft: 0.5, where: 'path', scatter: [['pebble', 8]] },
    'needle-drift': { name: 'Needle drift', surface: 'needle-litter', size: [1.0, 2.5], soft: 0.8, where: 'tree', scatter: [['needle', 10]] },
    'stony-ground': { name: 'Thin stony soil', surface: 'rock', size: [0.8, 2.2], soft: 0.6, where: 'any', scatter: [['pebble', 4]] },
    'trodden-yard': { name: 'Trodden ground', surface: 'packed-dirt', size: [1.2, 2.6], soft: 0.7, where: 'door', scatter: [] },
  };

  const PIECES = {
    leaf: { size: 0.09, phone: true }, needle: { size: 0.05, phone: false }, twig: { size: 0.22, phone: true },
    acorn: { size: 0.025, phone: false }, cone: { size: 0.07, phone: true }, pebble: { size: 0.035, phone: true },
    tuft: { size: 0.16, phone: true }, straw: { size: 0.14, phone: false },
  };

  const FEET = ['shoe', 'bare', 'hoof', 'claw', 'slither', 'wheel'];
  const PRINT = { shoe: 'sole', bare: 'pad', hoof: 'crescent', claw: 'fork', slither: 'trail', wheel: 'tread' };

  const TIERS = {
    pc: { tex: 2048, lift: true, scatter: 1, radius: Infinity, prints: 160, printTex: 1024 },
    phone: { tex: 1024, lift: false, scatter: 0.33, radius: Infinity, prints: 48, printTex: 512 },
    quest: { tex: 1024, lift: false, scatter: 0.6, radius: 6, prints: 64, printTex: 512 },
    lowest: { tex: 1024, lift: false, scatter: 0, radius: 0, prints: 24, printTex: 256 },
  };


  function seeded(seed) { let t = seed >>> 0; return () => { t = (t + 0x6D2B79F5) >>> 0; let x = t; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function noise2(seed) {
    const h = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    return (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
  }

  function tierFor(o = {}) { return o.xr ? 'quest' : o.phone ? 'phone' : 'pc'; }

  function governor(tier, o = {}) {
    let now = tier, slow = 0;
    const target = o.target || (tier === 'quest' ? 72 : 55), hold = o.hold || 3;
    return {
      get tier() { return now; },
      frame(dt) {
        if (now === 'lowest' || !(dt > 0)) return null;
        slow = 1 / dt < target * 0.92 ? slow + dt : Math.max(0, slow - dt * 0.5);
        if (slow < hold) return null;
        slow = 0; now = now === 'pc' ? 'phone' : 'lowest'; return now;
      },
    };
  }

  function transitionFor(a, b) {
    const key = [a, b].sort().join('|'), t = TRANSITIONS[key];
    if (t) return { key, top: t.top, under: t.top === a ? b : a, width: t.width, wander: t.wander, spill: t.spill, made: true };
    const sa = (SURFACES[a] || {}).stand || 0, sb = (SURFACES[b] || {}).stand || 0;
    return { key, top: sa >= sb ? a : b, under: sa >= sb ? b : a, width: 0.5, wander: 0.4, spill: [], made: false };
  }

  function heightBlend(weights, heights, depth = 0.2) {
    let top = -Infinity; const s = weights.map((w, i) => (w > 0 ? w + heights[i] : -Infinity));
    for (const v of s) if (v > top) top = v;
    const out = s.map((v) => Math.max(v - (top - depth), 0)); const sum = out.reduce((a, b) => a + b, 0) || 1;
    return out.map((v) => v / sum);
  }

  function segDist(x, z, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / L, 0, 1);
    return Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
  }

  function wearPlan(o) {
    const size = o.size, res = clamp(o.res | 0 || 129, 17, 1025), seed = o.seed >>> 0 || 7, rnd = seeded(seed), n = noise2(seed);
    const base = o.base || 'leaf-litter', pathId = o.path || 'packed-dirt', places = o.places || [];
    const amount = { none: 0, light: 0.5, some: 1, lots: 1.8 }[o.patchiness || 'some'];
    let links = o.links;
    if (!links) {
      const seen = new Set(); links = [];
      places.forEach((p, i) => {
        places.map((q, j) => [j, Math.hypot(p.x - q.x, p.z - q.z)]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]).slice(0, 2)
          .forEach(([j]) => { const k = i < j ? i + ',' + j : j + ',' + i; if (!seen.has(k)) { seen.add(k); links.push([i, j]); } });
      });
    }
    const paths = links.map(([i, j], k) => {
      const a = places[i], b = places[j], len = Math.hypot(b.x - a.x, b.z - a.z), steps = Math.max(2, Math.ceil(len / 1.5));
      const px = -(b.z - a.z) / (len || 1), pz = (b.x - a.x) / (len || 1), pts = [];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, bend = (n(k * 7.1 + t * 2.3, 3.7) - 0.5) * Math.min(len * 0.25, 3) * Math.sin(Math.PI * t);
        pts.push({ x: a.x + (b.x - a.x) * t + px * bend, z: a.z + (b.z - a.z) * t + pz * bend });
      }
      return { from: i, to: j, width: 0.6 + 0.35 * rnd(), points: pts };
    });
    const patches = [], tries = Math.round(size * size / 30 * amount), pick = Object.keys(PATCHES);
    for (let t = 0; t < tries; t++) {
      const x = (rnd() - 0.5) * size, z = (rnd() - 0.5) * size, id = pick[Math.floor(rnd() * pick.length)], P = PATCHES[id];
      const fits = P.where === 'any' ? rnd() < 0.35
        : P.where === 'shade' ? (o.shade ? o.shade(x, z) > 0.5 : rnd() < 0.25)
          : P.where === 'low' ? (o.low ? o.low(x, z) > 0.5 : rnd() < 0.15)
            : P.where === 'tree' ? (o.trees ? o.trees.some((q) => Math.hypot(q.x - x, q.z - z) < (q.r || 3)) : rnd() < 0.25)
              : P.where === 'path' ? paths.some((p) => p.points.some((q, qi) => qi && segDist(x, z, p.points[qi - 1], q) < p.width + 0.8))
                : P.where === 'door' ? places.some((q) => (q.kind === 'door' || q.kind === 'den') && Math.hypot(q.x - x, q.z - z) < (q.r || 1.5) + 1.5) : false;
      if (fits) patches.push({ id, x, z, r: (P.size[0] + rnd() * (P.size[1] - P.size[0])) / 2, turn: rnd() * Math.PI * 2 });
    }
    for (const q of places) if (q.kind === 'door' || q.kind === 'den' || q.kind === 'rest' || q.kind === 'clearing') patches.push({ id: 'trodden-yard', x: q.x, z: q.z, r: (q.r || 0.8) + 0.4, turn: rnd() * 6.28, worn: true });
    const count = {}; for (const p of patches) { const s = PATCHES[p.id].surface; if (s !== base && s !== pathId) count[s] = (count[s] || 0) + 1; }
    const ids = [base, pathId].concat(Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 2));
    const slot = (s) => { const i = ids.indexOf(s); return i < 0 ? 1 : i; };
    const w = new Uint8Array(res * res * 4), cell = size / (res - 1), wl = [0, 0, 0, 0];
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const x = -size / 2 + i * cell, z = -size / 2 + j * cell; wl.fill(0); wl[0] = 1;
      let near = Infinity, pw = 0.6;
      for (const p of paths) for (let k = 1; k < p.points.length; k++) { const d = segDist(x, z, p.points[k - 1], p.points[k]); if (d < near) { near = d; pw = p.width; } }
      const edge = (n(x * 0.8, z * 0.8) - 0.5) * pw * 0.5 + (n(x * 3.1 + 9, z * 3.1) - 0.5) * pw * 0.35, onPath = 1 - smooth(pw * 0.22, pw * 0.62, near + edge);
      wl[slot(pathId)] += onPath * 1.6;
      for (const p of patches) {
        const d = Math.hypot(x - p.x, z - p.z), P = PATCHES[p.id]; if (d > p.r * 1.6) continue;
        const wob = (n(x * 1.7 + p.turn, z * 1.7) - 0.5) * p.r * 0.6, v = 1 - smooth(p.r * (1 - P.soft), p.r, d + wob);
        if (v > 0) wl[slot(P.surface)] += v * 1.3;
      }
      const sum = wl[0] + wl[1] + wl[2] + wl[3];
      for (let c = 0; c < 4; c++) w[(j * res + i) * 4 + c] = Math.round(255 * wl[c] / sum);
    }
    return { format: 'amazing3d-wear-1', size, res, seed, ids, w, paths, patches };
  }

  function gridWeights(o) {
    const kinds = o.kinds, rows = kinds.length, cols = rows ? kinds[0].length : 0, res = Math.max(2, o.res || 8), edge0 = o.edge != null ? o.edge : 0.3;
    const count = {};
    for (const row of kinds) for (const k of row) count[k] = (count[k] || 0) + 1;
    const ids = Object.keys(count).sort((a, b) => count[b] - count[a] || (a < b ? -1 : 1)).slice(0, 4);
    const slot = (k) => { const i = ids.indexOf(k); return i >= 0 ? i : 0; };
    const reach = (a, b) => {
      if (a === b || !o.square) return edge0;
      const t = TRANSITIONS[[a, b].sort().join('|')];
      return t ? Math.min(0.5, Math.max(0.02, t.width / o.square)) : edge0;
    };
    const width = cols * res, height = rows * res, w = new Uint8Array(width * height * 4);
    const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    for (let ty = 0; ty < height; ty++) for (let tx = 0; tx < width; tx++) {
      const px = (tx + 0.5) / res, py = (ty + 0.5) / res, c = Math.floor(px), r = Math.floor(py), own = kinds[r][c];
      const sum = [0, 0, 0, 0];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
        const k = kinds[rr][cc];
        const dx = Math.max(cc - px, 0, px - (cc + 1)), dy = Math.max(rr - py, 0, py - (rr + 1)), d = Math.hypot(dx, dy);
        const e = reach(own, k);
        const v = d === 0 ? 1 : 1 - smooth(0, e, d);
        if (v > 0) sum[slot(k)] += v;
      }
      const tot = sum[0] + sum[1] + sum[2] + sum[3] || 1, i = (ty * width + tx) * 4;
      let left = 255;
      for (let s = 0; s < 3; s++) { const b = Math.round(sum[s] / tot * 255); w[i + s] = b; left -= b; }
      w[i + 3] = Math.max(0, left);
    }
    return { ids, w, width, height };
  }

  function weightsTexture(THREE, plan) {
    const n = plan.width || Math.round(Math.sqrt(plan.w.length / 4)), m = plan.height || n;
    const t = new THREE.DataTexture(plan.w, n, m, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }

  function scatterPlan(plan, o = {}) {
    const tier = TIERS[o.tier || 'pc'], rnd = seeded((o.seed || plan.seed || 1) + 101), out = {}, res = plan.res, size = plan.size;
    const area = size * size, cell = size / (res - 1);
    const at = (x, z, c) => { const i = clamp(Math.round((x + size / 2) / cell), 0, res - 1), j = clamp(Math.round((z + size / 2) / cell), 0, res - 1); return plan.w[(j * res + i) * 4 + c] / 255; };
    plan.ids.forEach((sid, c) => {
      const S = SURFACES[sid]; if (!S) return;
      for (const [piece, perM2] of S.scatter) {
        if (o.tier && o.tier !== 'pc' && !PIECES[piece].phone) continue;
        const want = Math.min(Math.round(area * perM2 * tier.scatter), o.cap || 40000), list = out[piece] || (out[piece] = []);
        for (let k = 0; k < want; k++) {
          const x = (rnd() - 0.5) * size, z = (rnd() - 0.5) * size;
          if (Math.hypot(x, z) > tier.radius && o.centred) continue;
          if (rnd() > Math.min(1, at(x, z, c) * 1.15 + 0.12)) continue;
          list.push(x, z, 0.7 + rnd() * 0.6, rnd() * Math.PI * 2);
        }
      }
    });
    for (const k of Object.keys(out)) out[k] = new Float32Array(out[k]);
    return out;
  }

  function footstep(surfaceId, foot, kg = 60) {
    const S = SURFACES[surfaceId] || SURFACES['packed-dirt'], f = FEET.includes(foot) ? foot : 'bare';
    const hard = { shoe: 1, bare: 0.45, hoof: 1.15, claw: 0.6, slither: 0.3, wheel: 1.2 }[f];
    const w = clamp(Math.log10(Math.max(kg, 0.05)) / 3, 0.05, 1);
    return { family: S.sound, foot: f, gain: clamp(0.25 + 0.6 * w, 0.1, 1) * (0.6 + 0.4 * hard), pitch: clamp(1.6 - w, 0.55, 1.6),
      kick: S.kick && f !== 'slither' ? S.kick : S.kick === 'splash' ? 'splash' : null,
      print: S.soft > 0.05 ? { shape: PRINT[f], depth: S.soft * (0.5 + 0.5 * w), life: S.fade } : null };
  }

  function problems() {
    const bad = [];
    for (const [id, S] of Object.entries(SURFACES)) {
      for (const k of ['name', 'src', 'metres', 'rough', 'relief', 'stand', 'soft', 'fade', 'scatter', 'sound']) if (S[k] === undefined) bad.push(`${id}: no ${k}`);
      if (!Array.isArray(S.rough) || S.rough[0] < 0.3 || S.rough[1] > 1 || S.rough[0] >= S.rough[1]) bad.push(`${id}: roughness ${S.rough} (a walking surface is never glassy: low end 0.3 or more)`);
      if (!(S.relief >= 0.6 && S.relief <= 2.2)) bad.push(`${id}: relief ${S.relief} (subtle, never flat and never crazy: 0.6..2.2)`);
      if (!(S.metres > (S.wall ? 0.2 : 0.3) && S.metres <= 20)) bad.push(`${id}: metres ${S.metres}`);
      for (const [p] of S.scatter || []) if (!PIECES[p]) bad.push(`${id}: scatter piece ${p} is not in PIECES`);
      if (S.outdoor && !(S.scatter || []).length && id !== 'snow') bad.push(`${id}: an outdoor surface with nothing lying on it`);
    }
    for (const [k, T] of Object.entries(TRANSITIONS)) {
      const [a, b] = k.split('|');
      if (k !== [a, b].sort().join('|')) bad.push(`${k}: key not sorted`);
      if (!SURFACES[a] || !SURFACES[b]) bad.push(`${k}: names a surface the library lacks`);
      if (T.top !== a && T.top !== b) bad.push(`${k}: top is neither side`);
      for (const [p] of T.spill) if (!PIECES[p]) bad.push(`${k}: spill piece ${p}`);
    }
    for (const [id, P] of Object.entries(PATCHES)) {
      if (!SURFACES[P.surface]) bad.push(`${id}: patch surface ${P.surface} is not in the library`);
      if (!['any', 'shade', 'low', 'tree', 'path', 'door'].includes(P.where)) bad.push(`${id}: where ${P.where}`);
    }
    return bad;
  }


  function loadSet(THREE, ids, o = {}) {
    const base = (o.base || 'assets/amazing3d/surfaces/').replace(/\/?$/, '/'), tier = TIERS[o.tier || 'pc'], L = new THREE.TextureLoader();
    const one = (url, colour) => new Promise((res) => L.load(url, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (colour) t.colorSpace = THREE.SRGBColorSpace; res(t); }, undefined, () => res(null)));
    return Promise.all(ids.map((id) => Promise.all([one(`${base}${id}/${tier.tex >= 2048 ? 'color' : 'color-1k'}.webp`, true), one(`${base}${id}/normal.webp`), one(`${base}${id}/mask.webp`)])
      .then(([map, normal, mask]) => [id, { map, normal, mask }]))).then((rows) => Object.fromEntries(rows));
  }

  function material(THREE, o) {
    const ids = o.ids.slice(0, 4), tex = o.textures || {}, mpu = o.metresPerUnit || 1;
    const grey = new THREE.DataTexture(new Uint8Array([128, 120, 108, 255]), 1, 1); grey.needsUpdate = true;
    const flatN = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); flatN.needsUpdate = true;
    const midM = new THREE.DataTexture(new Uint8Array([220, 128, 255, 255]), 1, 1); midM.needsUpdate = true;
    const one = new THREE.DataTexture(new Uint8Array([255, 0, 0, 0]), 1, 1); one.needsUpdate = true;
    const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); none.needsUpdate = true;
    const unlit = o.unlit || null;
    const mat = unlit ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, color: 0xffffff });
    const u = { uW: { value: o.weights || one }, uPrints: { value: o.prints || none }, uPrintRect: { value: new THREE.Vector4(-1e6, -1e6, 2e6, 2e6) }, uMpu: { value: mpu }, uShift: { value: new THREE.Vector2(0, 0) }, uWarp: { value: new THREE.Vector2((o.wander != null ? o.wander : 0.45) / (o.size || 16), o.size || 16) } };
    const paint = o.paint && o.paint.map ? o.paint : null;
    if (paint) { u.uPaint = { value: paint.map }; const rp = paint.map.repeat || { x: 1, y: 1 }; u.uPaintK = { value: new THREE.Vector4(paint.metres || 0, paint.grain != null ? paint.grain : 0.2, rp.x, rp.y) }; }
    if (unlit) { const L = new THREE.Vector3().fromArray(unlit.dir || [0.3, 0.8, 0.4]).normalize(); u.uLight = { value: new THREE.Vector4(L.x, L.y, L.z, unlit.ambient != null ? unlit.ambient : 0.55) }; }
    if (o.printRect) u.uPrintRect.value.set(o.printRect[0], o.printRect[1], o.printRect[2], o.printRect[3]);
    for (let i = 0; i < 4; i++) {
      const id = ids[i], S = SURFACES[id] || SURFACES['packed-dirt'], t = tex[id] || {};
      u['uMap' + i] = { value: t.map || grey }; u['uNor' + i] = { value: t.normal || flatN }; u['uMask' + i] = { value: t.mask || midM };
      u['uS' + i] = { value: new THREE.Vector4(1 / S.metres, S.rough[0], S.rough[1], S.relief) };
      u['uStand' + i] = { value: id ? S.stand : -9 }; u['uLaid' + i] = { value: S.laid ? 1 : 0 };
      const rc = o.recolour && o.recolour[id]; u['uRecol' + i] = { value: new THREE.Vector4(rc ? rc[0] : 1, rc ? rc[1] : 1, rc ? rc[2] : 1, rc ? 1 : 0) }; u['uTint' + i] = { value: new THREE.Vector3().fromArray(S.tint || [1, 1, 1]) };
    }
    mat.userData.uniforms = u; mat.userData.ids = ids;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'varying vec3 vSfP;\nvarying vec2 vSfUv;\nvarying vec3 vSfN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvSfP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvSfUv = uv;\nvSfN = normalize(mat3(modelMatrix) * ' + (unlit ? 'normal' : 'objectNormal') + ');');
      const d = ['varying vec3 vSfP;', 'varying vec2 vSfUv;', 'varying vec3 vSfN;', 'uniform sampler2D uW;', 'uniform sampler2D uPrints;', 'uniform vec4 uPrintRect;', 'uniform float uMpu;', 'uniform vec2 uShift;', 'uniform vec2 uWarp;'];
      if (unlit) d.push('uniform vec4 uLight;');
      if (paint) d.push('uniform sampler2D uPaint;', 'uniform vec4 uPaintK;');
      for (let i = 0; i < 4; i++) d.push(`uniform sampler2D uMap${i};`, `uniform sampler2D uNor${i};`, `uniform sampler2D uMask${i};`, `uniform vec4 uS${i};`, `uniform float uStand${i};`, `uniform float uLaid${i};`, `uniform vec4 uRecol${i};`, `uniform vec3 uTint${i};`);
      d.push('float sfH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
        'float sfV(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(sfH(i),sfH(i+vec2(1,0)),f.x),mix(sfH(i+vec2(0,1)),sfH(i+vec2(1,1)),f.x),f.y);}');
      let b = 'vec2 sfM = vSfP.xz * uMpu + uShift;\nvec2 sfWp = vec2(sfV(sfM * 0.9) + 0.5 * sfV(sfM * 2.7 + 3.1), sfV(sfM * 0.9 + 7.3) + 0.5 * sfV(sfM * 2.7 + 11.0)) - 0.75;\nvec4 sfw = texture2D(uW, vSfUv + sfWp * uWarp.x * 2.0);\n' +
        'float sfn = sfV(sfM * 1.3) * 0.65 + sfV(sfM * 4.1) * 0.35;\nfloat sfWt[4]; sfWt[0]=sfw.r; sfWt[1]=sfw.g; sfWt[2]=sfw.b; sfWt[3]=sfw.a;\n' +
        'vec3 sfC[4]; vec3 sfNo[4]; float sfR[4]; float sfHt[4];\n';
      for (let i = 0; i < 4; i++) {
        b += `{ vec2 a = sfM * uS${i}.x; vec2 c = mat2(0.8,-0.6,0.6,0.8) * sfM * uS${i}.x * 0.43 + 0.37; float mixv = smoothstep(0.3,0.7,sfV(sfM*0.11+${i}.0)) * (1.0 - uLaid${i});
          vec4 m1 = texture2D(uMask${i}, a), m2 = texture2D(uMask${i}, c);
          sfC[${i}] = mix(texture2D(uMap${i}, a).rgb, texture2D(uMap${i}, c).rgb, mixv);
          sfNo[${i}] = mix(texture2D(uNor${i}, a).xyz, texture2D(uNor${i}, c).xyz, mixv) * 2.0 - 1.0; sfNo[${i}].xy *= uS${i}.w;
          vec4 mm = mix(m1, m2, mixv); sfR[${i}] = mix(uS${i}.y, uS${i}.z, mm.r);
          sfHt[${i}] = sfWt[${i}] > 0.001 ? sfWt[${i}] * 1.1 + (mm.g * 0.75 + (sfn - 0.5) * 0.25) * (1.0 - uLaid${i} * 0.9) + uStand${i} * 0.2 : -9.0; sfC[${i}] *= uTint${i};
          if (uRecol${i}.w > 0.5) { vec3 av = textureLod(uMap${i}, vec2(0.5), 12.0).rgb; float l0 = max(dot(av, vec3(0.299,0.587,0.114)), 0.02);
            sfC[${i}] = uRecol${i}.rgb * (dot(sfC[${i}], vec3(0.299,0.587,0.114)) / l0); } }\n`;
      }
      b += 'float sfTop = max(max(sfHt[0], sfHt[1]), max(sfHt[2], sfHt[3]));\nvec4 sfB = max(vec4(sfHt[0], sfHt[1], sfHt[2], sfHt[3]) - (sfTop - 0.1), 0.0); sfB /= (sfB.x + sfB.y + sfB.z + sfB.w + 1e-4);\n' +
        'vec3 sfCol = sfC[0]*sfB.x + sfC[1]*sfB.y + sfC[2]*sfB.z + sfC[3]*sfB.w;\nvec3 sfNor = sfNo[0]*sfB.x + sfNo[1]*sfB.y + sfNo[2]*sfB.z + sfNo[3]*sfB.w;\nfloat sfRough = sfR[0]*sfB.x + sfR[1]*sfB.y + sfR[2]*sfB.z + sfR[3]*sfB.w;\n' +
        'vec2 sfPu = (vSfP.xz - uPrintRect.xy) / uPrintRect.zw; float sfPr = 0.0; vec2 sfPg = vec2(0.0);\n' +
        'if (sfPu.x > 0.0 && sfPu.y > 0.0 && sfPu.x < 1.0 && sfPu.y < 1.0) { float e = 1.0/512.0; sfPr = texture2D(uPrints, sfPu).r;\n' +
        '  sfPg = vec2(texture2D(uPrints, sfPu + vec2(e,0.0)).r - texture2D(uPrints, sfPu - vec2(e,0.0)).r, texture2D(uPrints, sfPu + vec2(0.0,e)).r - texture2D(uPrints, sfPu - vec2(0.0,e)).r) * 1.8; }\n' +
        (paint ? '{ vec4 pc4 = texture2D(uPaint, uPaintK.x > 0.0 ? sfM / uPaintK.x : vSfUv * uPaintK.zw); vec3 pc = pc4.rgb; diffuseColor.a *= pc4.a; vec3 av = textureLod(uMap0, vec2(0.5), 12.0).rgb;\n' +
          'float gr = dot(sfCol, vec3(0.299,0.587,0.114)) / max(dot(av, vec3(0.299,0.587,0.114)), 0.02); sfCol = pc * mix(1.0, clamp(gr, 0.4, 1.8), uPaintK.y); }\n' : '') +
        'sfCol *= 1.0 - sfPr * 0.3; sfRough -= sfPr * 0.08; sfNor.xy += sfPg;\n' +
        'diffuseColor.rgb *= sfCol * (0.92 + 0.16 * sfn);\n' +
        (unlit ? '{ vec3 sN = normalize(vSfN); vec3 sT = normalize(vec3(1.0,0.0,0.0) - sN * sN.x); vec3 sBt = cross(sN, sT);\n' +
          'vec3 sP = normalize(sT * sfNor.x - sBt * sfNor.y + sN * max(sfNor.z, 0.25)); float lit = max(dot(sP, uLight.xyz), 0.0) / max(dot(sN, uLight.xyz), 0.2);\n' +
          'diffuseColor.rgb *= uLight.w + (1.0 - uLight.w) * clamp(lit, 0.0, 1.6); }\n' : '');
      sh.fragmentShader = d.join('\n') + '\n' + sh.fragmentShader
        .replace('#include <map_fragment>', b)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sfRough, 0.3, 1.0);')
        .replace('#include <normal_fragment_maps>', 'vec3 sN = normalize(vSfN); vec3 sT = normalize(vec3(1.0,0.0,0.0) - sN * sN.x); vec3 sBt = cross(sN, sT);\n' +
          'vec3 sP = normalize(sT * sfNor.x - sBt * sfNor.y + sN * max(sfNor.z, 0.25));\nnormal = normalize((viewMatrix * vec4(sP, 0.0)).xyz);');
    };
    mat.customProgramCacheKey = () => 'amazing3d-surfaces-' + VERSION + (unlit ? '-unlit' : '') + (paint ? '-paint' : '');
    return mat;
  }

  function surfaceMaterial(THREE, id, o = {}) {
    const base = (o.base || 'assets/amazing3d/surfaces/').replace(/\/?$/, '/'), tier = TIERS[o.tier || 'pc'] || TIERS.pc, L = new THREE.TextureLoader();
    let disposed = false;
    const configure = (texture, colour) => {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      if (colour) texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    };
    const load = (file, colour) => configure(L.load(base + id + '/' + file, (texture) => {
      if (!disposed && typeof o.onTexture === 'function') o.onTexture(configure(texture, colour));
    }), colour);
    const t = { map: load(tier.tex >= 2048 ? 'color.webp' : 'color-1k.webp', true), normal: load('normal.webp'), mask: load('mask.webp') };
    const m = material(THREE, Object.assign({}, o, { ids: [id], textures: { [id]: t } }));
    const keep = new Set([o.paint && o.paint.map, o.weights, o.prints].filter(Boolean)), plain = m.dispose.bind(m);
    m.dispose = () => { disposed = true; for (const v of Object.values(m.userData.uniforms)) if (v.value && v.value.isTexture && !keep.has(v.value)) v.value.dispose(); plain(); };
    return m;
  }

  function scatter(THREE, plan, o = {}) {
    const mpu = o.metresPerUnit || 1, perUnit = 1 / mpu, pieces = scatterPlan(plan, o), group = new THREE.Group(), owned = [];
    const colours = { leaf: [0x8C6A32, 0xA27A3C, 0x6E5A2C, 0x7A4A26, 0x5E6A2A], needle: [0x7A5A30], twig: [0x5A4430], acorn: [0x7A5A2E], cone: [0x6A4A2A], pebble: [0x857C6E, 0x6E675C, 0x9A9284], tuft: [0x8AA848, 0x9CB850, 0xA8B858, 0xB4BC64], straw: [0xB8A060] };
    const geo = (k) => {
      if (k === 'pebble' || k === 'acorn' || k === 'cone') { const g = new THREE.IcosahedronGeometry(0.5, k === 'pebble' ? 1 : 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (k === 'pebble' ? 0.55 : 0.8)); g.computeVertexNormals(); return g; }
      if (k === 'twig' || k === 'needle' || k === 'straw') { const g = new THREE.CylinderGeometry(0.04, 0.05, 1, 4); g.rotateZ(Math.PI / 2); return g; }
      if (k === 'tuft') { // seven thin blades leaning out from one root, each bent over at its tip
        const pos = [], col = [], r2 = seeded(77);
        for (let b = 0; b < 7; b++) { const a = b / 7 * Math.PI * 2 + r2() * 0.5, lean = 0.15 + r2() * 0.35, h = 0.6 + r2() * 0.4, wd = 0.035, segs = 3;
          for (let sgm = 0; sgm < segs; sgm++) { const t0 = sgm / segs, t1 = (sgm + 1) / segs;
            const P = (t, side) => { const bend = lean * t * t, w = wd * (1 - t) * side; return [Math.cos(a) * bend - Math.sin(a) * w, h * t * (1 - 0.25 * t * lean), Math.sin(a) * bend + Math.cos(a) * w]; };
            const v = [P(t0, -1), P(t0, 1), P(t1, -1), P(t1, 1)], c0 = 0.45 + 0.55 * t0, c1 = 0.45 + 0.55 * t1;
            pos.push(...v[0], ...v[1], ...v[2], ...v[1], ...v[3], ...v[2]); col.push(c0, c0, c0, c0, c0, c0, c1, c1, c1, c0, c0, c0, c1, c1, c1, c1, c1, c1); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g; }
      const g = new THREE.PlaneGeometry(1, 0.62, 4, 2); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 0.12 * x * x * 2 + 0.18 * z * z * 4); p.setZ(i, z * (1 - x * x * 0.9)); }
      g.computeVertexNormals(); return g;
    };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (const [k, arr] of Object.entries(pieces)) {
      const count = arr.length / 4; if (!count) continue;
      const g = geo(k), mt = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, vertexColors: k === 'tuft', side: k === 'leaf' || k === 'tuft' ? THREE.DoubleSide : THREE.FrontSide });
      const mesh = new THREE.InstancedMesh(g, mt, count); owned.push(g, mt); mesh.receiveShadow = true; mesh.castShadow = false;
      const pal = colours[k], rnd = seeded(count + k.length), size = PIECES[k].size * perUnit;
      for (let i = 0; i < count; i++) {
        const x = arr[i * 4] * perUnit, z = arr[i * 4 + 1] * perUnit, sc = arr[i * 4 + 2], turn = arr[i * 4 + 3], y = o.heightAt ? o.heightAt(x, z) : 0;
        e.set((rnd() - 0.5) * 0.4, turn, (rnd() - 0.5) * 0.4); q.setFromEuler(e); v.set(x, y + size * 0.05, z); s.setScalar(size * sc);
        m.compose(v, q, s); mesh.setMatrixAt(i, m); c.setHex(pal[Math.floor(rnd() * pal.length)]).offsetHSL(0, 0, (rnd() - 0.5) * 0.08); mesh.setColorAt(i, c);
      }
      mesh.name = 'surface-' + k; group.add(mesh);
    }
    return { group, counts: Object.fromEntries(Object.entries(pieces).map(([k, a]) => [k, a.length / 4])), dispose() { for (const d of owned) d.dispose(); } };
  }

  function tracks(THREE, o) {
    const tier = TIERS[o.tier || 'pc'], N = tier.printTex, pool = [], max = tier.prints, rect = o.rect;
    const doc = o.document || (global && global.document), cv = doc.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), texture = new THREE.CanvasTexture(cv); texture.magFilter = texture.minFilter = THREE.LinearFilter;
    let clock = 0, dirty = false, side = 1;
    const shape = (k, d) => {
      g.beginPath();
      if (k === 'sole') { g.ellipse(0, -0.25, 0.32, 0.5, 0, 0, Math.PI * 2); g.ellipse(0, 0.55, 0.26, 0.3, 0, 0, Math.PI * 2); }
      else if (k === 'pad') { g.ellipse(0, 0.2, 0.36, 0.32, 0, 0, Math.PI * 2); for (let t = -1.5; t <= 1.5; t++) g.ellipse(t * 0.2, -0.32, 0.1, 0.13, 0, 0, Math.PI * 2); }
      else if (k === 'crescent') { g.arc(0, 0, 0.42, Math.PI * 0.15, Math.PI * 1.85); g.arc(0, 0.1, 0.25, Math.PI * 1.85, Math.PI * 0.15, true); }
      else if (k === 'fork') { for (const a of [-0.45, 0, 0.45]) { g.moveTo(0, 0.3); g.lineTo(Math.sin(a) * 0.6, -Math.cos(a) * 0.6); } g.lineWidth = 0.09; g.stroke(); return; }
      else if (k === 'trail') { g.ellipse(0, 0, 0.5, 0.9, 0, 0, Math.PI * 2); }
      else { g.rect(-0.45, -0.8, 0.9, 1.6); }
      g.fill();
    };
    function redraw() {
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, N, N); g.globalCompositeOperation = 'lighter'; g.filter = 'blur(' + Math.max(1, N / 512) + 'px)'; // soft edges: pressed in, never a sticker
      for (const p of pool) {
        const life = 1 - (clock - p.t) / p.life; if (life <= 0) continue;
        const px = (p.x - rect[0]) / rect[2] * N, pz = (p.z - rect[1]) / rect[3] * N, sz = p.size / rect[2] * N;
        g.setTransform(sz, 0, 0, sz, px, pz); g.rotate(p.heading); const a = Math.round(255 * p.depth * Math.min(1, life * 1.5));
        g.fillStyle = g.strokeStyle = `rgba(${Math.round(a * 0.6)},0,0,1)`; shape(p.shape, p.depth);
      }
      texture.needsUpdate = true; dirty = false;
    }
    return {
      texture, rect,
      step(x, z, heading, foot, surfaceId, size) {
        const f = footstep(surfaceId, foot); if (!f.print) return null;
        side = -side; const off = (size || 0.12) * 0.6 * side;
        const p = { x: x + Math.cos(heading) * off, z: z - Math.sin(heading) * off, heading, shape: f.print.shape, depth: clamp(f.print.depth, 0, 1), life: f.print.life, t: clock, size: (size || 0.25) };
        pool.push(p); if (pool.length > max) pool.shift(); dirty = true; return p;
      },
      tick(seconds) {
        const was = clock; clock = seconds;
        while (pool.length && clock - pool[0].t > pool[0].life) { pool.shift(); dirty = true; }
        if (dirty || Math.floor(was * 4) !== Math.floor(clock * 4)) redraw(); // four redraws a second keep the fade smooth
      },
      count: () => pool.length,
      dispose() { texture.dispose(); pool.length = 0; },
    };
  }

  function footsteps(ctx) {
    const len = Math.floor(ctx.sampleRate * 0.5), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const FAM = {
      leaves: { f: 3200, q: 0.7, dur: 0.16, crackle: 0.8 }, grass: { f: 2400, q: 0.6, dur: 0.12, crackle: 0.3 },
      dirt: { f: 900, q: 0.8, dur: 0.1, crackle: 0.15 }, mud: { f: 420, q: 2.5, dur: 0.2, crackle: 0 },
      sand: { f: 1800, q: 0.5, dur: 0.14, crackle: 0.2 }, gravel: { f: 2600, q: 0.9, dur: 0.18, crackle: 1 },
      stone: { f: 1500, q: 3, dur: 0.06, crackle: 0 }, wood: { f: 650, q: 4, dur: 0.09, crackle: 0 }, snow: { f: 1100, q: 1.2, dur: 0.22, crackle: 0.5 },
      carpet: { f: 380, q: 0.6, dur: 0.08, crackle: 0 },
    };
    const ATT = { shoe: 0.004, bare: 0.02, hoof: 0.002, claw: 0.006, slither: 0.08, wheel: 0.03 };
    return {
      play(surfaceId, foot, kg, pan) {
        const s = footstep(surfaceId, foot, kg), F = FAM[s.family] || FAM.dirt, t = ctx.currentTime, r = 0.9 + Math.random() * 0.2;
        const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = s.pitch * r;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = F.f * s.pitch * (foot === 'bare' || foot === 'slither' ? 0.6 : 1); bp.Q.value = F.q;
        const env = ctx.createGain(), att = ATT[s.foot], dur = F.dur * (foot === 'slither' ? 2.5 : 1) * r;
        env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(s.gain * 0.5, t + att); env.gain.exponentialRampToValueAtTime(0.001, t + att + dur);
        let last = env;
        if (ctx.createStereoPanner && pan != null) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); env.connect(p); last = p; }
        src.connect(bp); bp.connect(env); last.connect(ctx.destination);
        if (F.crackle > 0 && foot !== 'slither') { // a few tiny clicks: leaves snapping, stones turning
          for (let k = 0; k < Math.round(F.crackle * 4); k++) { const o2 = ctx.createBufferSource(); o2.buffer = buf; const g2 = ctx.createGain(), at = t + att + Math.random() * dur;
            g2.gain.setValueAtTime(0, at); g2.gain.linearRampToValueAtTime(s.gain * 0.25, at + 0.002); g2.gain.exponentialRampToValueAtTime(0.001, at + 0.02);
            const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000; o2.connect(hp); hp.connect(g2); g2.connect(ctx.destination); o2.start(at, Math.random() * 0.4, 0.03); }
        }
        src.start(t, Math.random() * 0.3, att + dur + 0.02);
        return s;
      },
    };
  }

  const api = { VERSION, SURFACES, TRANSITIONS, PATCHES, PIECES, FEET, TIERS, seeded, noise2, tierFor, governor, transitionFor, heightBlend, wearPlan, scatterPlan, footstep, problems, gridWeights, weightsTexture, loadSet, material, surfaceMaterial, scatter, tracks, footsteps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (global) global.SotcSurfaces = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));

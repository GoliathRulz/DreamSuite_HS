// harness/amazing3d/studio/surfaces.js - GENERATED: the Surfaces shelf in the studio.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
const SIZE = 12, RES = 129;

export function previewWeights(kind, n2) {
  const w = new Uint8Array(RES * RES * 4), cell = SIZE / (RES - 1);
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const x = -SIZE / 2 + i * cell, z = -SIZE / 2 + j * cell, k = (j * RES + i) * 4;
    let b = 0;
    if (kind === 'transition') b = Math.min(1, Math.max(0, (x + 0.6) / 1.2));
    else if (kind === 'patch') { const r = 1.6 + (n2(x * 1.3, z * 1.3) - 0.5) * 1.2; b = 1 - Math.min(1, Math.max(0, (Math.hypot(x, z + 1.5) - r * 0.6) / (r * 0.5))); }
    w[k] = Math.round(255 * (1 - b)); w[k + 1] = 255 - w[k];
  }
  return w;
}

export function createSurfaceStudio({ THREE, S, base = '/amazing3d/surfaces/' }) {
  const all = [];
  for (const [id, x] of Object.entries(S.SURFACES)) all.push({ id, kind: 'surface', name: x.name, line: `${x.metres} m a copy, roughness ${x.rough[0]} to ${x.rough[1]}, sounds like ${x.sound}${x.soft ? ', keeps prints ' + x.fade + ' s' : ''}.` });
  for (const [id, x] of Object.entries(S.TRANSITIONS)) { const [a, b] = id.split('|'); all.push({ id, kind: 'transition', name: `${S.SURFACES[a].name} into ${S.SURFACES[b].name}`, line: `${S.SURFACES[x.top].name} rides on top; seam ${x.width} m, wanders ${x.wander} m.` }); }
  for (const [id, x] of Object.entries(S.PATCHES)) all.push({ id, kind: 'patch', name: x.name, line: `${S.SURFACES[x.surface].name}, ${x.size[0]} to ${x.size[1]} m, placed by ${x.where}.` });
  all.push({ id: 'wear-forest', kind: 'wear', name: 'Lived-in forest ground', line: 'Worn paths between a den, water, a clearing and a door, with wear and patches where they belong.' });

  return {
    entries(q) { const t = (q || '').toLowerCase(); return all.filter((e) => !t || (e.name + ' ' + e.line + ' ' + e.kind).toLowerCase().includes(t)); },
    async build(entry, tier = 'pc') {
      let plan;
      if (entry.kind === 'wear') {
        plan = S.wearPlan({ size: SIZE, res: RES, base: 'leaf-litter', seed: 11, places: [{ x: -4, z: -3, kind: 'den' }, { x: 4, z: -4, kind: 'water' }, { x: 0, z: 3, kind: 'clearing', r: 1.2 }, { x: -4.5, z: 4, kind: 'door' }], trees: [{ x: 3, z: 2.5, r: 2.5 }] });
      } else {
        const ids = entry.kind === 'surface' ? [entry.id] : entry.kind === 'transition' ? entry.id.split('|') : [S.SURFACES[S.PATCHES[entry.id].surface] && S.PATCHES[entry.id].where === 'tree' ? 'turf' : 'forest-floor', S.PATCHES[entry.id].surface];
        plan = { size: SIZE, res: RES, seed: 5, ids, w: entry.kind === 'surface' ? (() => { const w = new Uint8Array(RES * RES * 4); for (let k = 0; k < w.length; k += 4) w[k] = 255; return w; })() : previewWeights(entry.kind, S.noise2(9)) };
      }
      const textures = await S.loadSet(THREE, plan.ids, { base, tier });
      const wt = new THREE.DataTexture(plan.w, plan.res, plan.res, THREE.RGBAFormat); wt.magFilter = wt.minFilter = THREE.LinearFilter; wt.needsUpdate = true;
      const wander = entry.kind === 'transition' ? S.transitionFor(...plan.ids).wander : 0.45;
      const mat = S.material(THREE, { ids: plan.ids, textures, weights: wt, tier, size: SIZE, wander });
      const geo = new THREE.PlaneGeometry(SIZE, SIZE, 1, 1); geo.rotateX(-Math.PI / 2);
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
      const group = new THREE.Group(), ground = new THREE.Mesh(geo, mat); ground.receiveShadow = true; group.add(ground);
      const sc = S.scatter(THREE, plan, { tier }); group.add(sc.group);
      group.userData.textures = [wt].concat(...Object.values(textures).map((t) => [t.map, t.normal, t.mask].filter(Boolean)));
      group.userData.surface = { ids: plan.ids, tier, counts: sc.counts };
      return { group, facts: { surfaces: plan.ids.map((i) => S.SURFACES[i].name).join(', '), tier, pieces: Object.entries(sc.counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'none' } };
    },
  };
}

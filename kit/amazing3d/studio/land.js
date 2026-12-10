// harness/amazing3d/studio/land.js - GENERATED: the Landscapes workspace.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
import { LAYERS, GROUND, PRESETS, makePreset, describeLand, landPieces, buildLand, brush, heightAt, packLand, unpackLand, checkLand, newLand, autoPaint, scatterPlan, LAND_VERSION } from './land-core.js';
import { SKY_LIGHT, windOf } from './weather.js';

const GROUND_DIR = '/amazing3d/ground/';

export { PRESETS };

export function createLandStudio(api) {
  const { THREE, scene, camera, controls, canvas, h, $ } = api;
  const st = { land: null, built: null, textures: null, tool: 'look', layer: 'grass', size: 10, strength: 0.5, grass: true, pieces: true, walk: null, stroke: null, makers: null, haze: null };

  function item(name) {
    const P = PRESETS[name];
    return { id: 'land-' + name, name: P.name, category: 'scenery', kind: 'Landscape', usedIn: [], source: 'Made in Amazing3D from a seed', tags: ['landscape', 'land', name], files: [], notes: P.about, land: name };
  }

  function loadTextures() {
    if (st.textures) return st.textures;
    const loader = new THREE.TextureLoader(), maxAniso = api.renderer ? api.renderer.capabilities.getMaxAnisotropy() : 1;
    const one = (url, srgb) => loader.loadAsync(url).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, maxAniso); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }).catch(() => null);
    st.textures = Promise.all(LAYERS.map((l) => Promise.all([one(GROUND_DIR + l + '.webp', true), one(GROUND_DIR + l + '-normal.webp', false)])))
      .then((pairs) => { const out = {}; LAYERS.forEach((l, i) => { out[l] = { map: pairs[i][0], normal: pairs[i][1] }; }); return out; });
    return st.textures;
  }

  async function makers() {
    const leaves = (st.land && st.land.look && st.land.look.leaves) || '';
    if (st.makers && st.makersFor === leaves) return st.makers;
    st.makersFor = leaves;
    if (st.own) st.own.dispose();
    st.own = landPieces(THREE, { leaves: leaves || undefined, phone: api.phone });
    const out = { tree: st.own.tree, pine: st.own.pine, bush: st.own.bush, rock: st.own.rock };
    const fern = await api.loadPiece('ph-fern-02').catch(() => null);
    if (fern) {
      const tf = leaves ? fern.clone(true) : fern;
      if (leaves) { const col = new THREE.Color(leaves); tf.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.color = m.material.color.clone().multiply(col).multiplyScalar(2.2); } }); }
      out.fern = () => tf;
      out.reed = () => { const g = new THREE.Group(); const c = tf.clone(); c.scale.set(0.7, 1.6, 0.7); g.add(c); return g; };
    }
    st.makers = out;
    return out;
  }

  function close() {
    endWalk();
    if (st.built) { scene.remove(st.built.group); st.built.dispose(); }
    st.built = null; st.land = null;
    $('land-box').hidden = true;
    canvas.dataset.land = '';
    if (st.haze && scene.fog === st.haze) scene.fog = null;
    st.haze = null;
    camera.near = 0.1;
  }
  async function open(what, ticket) {
    close();
    const land = typeof what === 'string' ? makePreset(what, (Math.random() * 1e9) >>> 0, { res: api.phone ? 129 : undefined }) : what;
    if (st.makers && st.makersFor !== ((land.look && land.look.leaves) || '')) st.makers = null;
    const textures = await loadTextures();
    if (ticket && ticket.stale()) return null;
    st.land = land;
    st.built = buildLand(THREE, land, { textures, phone: api.phone });
    scene.add(st.built.group);
    if (st.grass) st.built.setGrass(true, 0, L0z(land));
    await placePieces();
    if (ticket && ticket.stale()) { close(); return null; }
    frame();
    drawBox();
    air();
    report();
    return st.built.group;
  }
  const L0z = (land) => land.size * 0.15;
  async function placePieces() {
    if (!st.built) return 0;
    const m = st.pieces ? await makers() : {};
    const n = st.built.scatter(m);
    const missing = st.pieces ? [...new Set(st.land.scatter.map((s) => s.kind))].filter((k) => !m[k]) : [];
    $('land-note').textContent = missing.length ? 'Not drawn yet: ' + missing.join(', ') + '.' : '';
    return n;
  }
  function frame() {
    const L = st.land, r = L.size / 2;
    const y = heightAt(L, 0, r * 0.7);
    camera.near = 0.1; camera.far = L.size * 30; camera.updateProjectionMatrix();
    camera.position.set(0, Math.max(y, L.water.on ? L.water.level : -1e9) + 14 + L.size * 0.03, r * 0.7);
    controls.target.set(0, heightAt(L, 0, r * 0.15), r * 0.15);
    controls.update();
    api.weather.fit(new THREE.Vector3(0, 0, 0), r, Math.min(...[0, r / 2, -r / 2].map((x) => heightAt(L, x, 0))) - 2);
    shade();
  }
  function shade() {
    if (!st.land) return;
    const t = st.walk ? camera.position : controls.target, s = api.sun, R = 70;
    if (st.built && st.grass) st.built.grassFollow(t.x, t.z);
    s.position.set(t.x + 60, t.y + 120, t.z + 40); s.target.position.copy(t); s.target.updateMatrixWorld();
    const sh = s.shadow.camera; sh.left = sh.bottom = -R; sh.right = sh.top = R; sh.near = 1; sh.far = 400; sh.updateProjectionMatrix();
  }
  if (controls) controls.addEventListener('change', () => { if (st.land && !st.walk) shade(); });

  function air() {
    if (!st.land) return;
    const L = SKY_LIGHT[api.light()] || SKY_LIGHT.day;
    const min = 0.0026 * Math.sqrt(256 / st.land.size);
    if (!scene.fog || scene.fog === st.haze) { st.haze = st.haze || new THREE.FogExp2(L.fog, min); st.haze.color.set(L.fog); st.haze.density = min; scene.fog = st.haze; }
    else scene.fog.density = Math.max(scene.fog.density, min);
    const sky = new THREE.Color(L.low);
    st.sky = sky;
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hit(e) {
    const b = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const got = ray.intersectObject(st.built.terrain, false)[0];
    return got ? got.point : null;
  }
  function stroke(p) {
    const L = st.land, b = { tool: st.tool, x: p.x, z: p.z, r: st.size };
    if (st.tool === 'raise' || st.tool === 'lower') b.strength = st.strength * 0.35;
    else b.strength = st.strength * (st.tool === 'paint' ? 0.5 : 0.6);
    if (st.tool === 'flatten') b.level = st.stroke.level;
    if (st.tool === 'paint') b.layer = st.layer;
    const rect = brush(L, b);
    st.built.refresh(rect);
    st.stroke.n++;
    api.draw();
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!st.built || st.tool === 'look' || st.walk || e.button !== 0) return;
    const p = hit(e);
    if (!p) return;
    e.preventDefault();
    controls.enabled = false;
    canvas.setPointerCapture(e.pointerId);
    st.stroke = { id: e.pointerId, level: p.y, n: 0, last: 0 };
    stroke(p);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (st.walk && st.walk.drag) { look(e); return; }
    if (!st.stroke || e.pointerId !== st.stroke.id) return;
    const now = performance.now();
    if (now - st.stroke.last < 33) return;
    st.stroke.last = now;
    const p = hit(e);
    if (p) stroke(p);
  });
  const endStroke = (e) => {
    if (st.walk) { st.walk.drag = null; return; }
    if (!st.stroke || (e && e.pointerId !== st.stroke.id)) return;
    st.stroke = null;
    controls.enabled = true;
    if (st.grass) st.built.setGrass(true);
    st.built.scatter(st.makers || {});
    if (st.land.water.on) st.built.setWater();
    api.draw(); report();
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  const keys = new Set();
  function startWalk() {
    if (!st.land) return;
    const p = controls.target.clone();
    st.walk = { yaw: Math.atan2(camera.position.x - p.x, camera.position.z - p.z), pitch: -0.05, x: p.x, z: p.z, drag: null, last: performance.now() };
    controls.enabled = false;
    $('land-walk').setAttribute('aria-pressed', 'true');
    placeEye(); api.loop(); report();
    canvas.focus();
  }
  function endWalk() {
    if (!st.walk) return;
    st.walk = null; keys.clear();
    controls.enabled = true;
    $('land-walk').setAttribute('aria-pressed', 'false');
    if (st.land) { frame(); }
    api.loop(); report();
  }
  function placeEye() {
    const w = st.walk, half = st.land.size / 2 - 1;
    w.x = Math.max(-half, Math.min(half, w.x)); w.z = Math.max(-half, Math.min(half, w.z));
    const ground = heightAt(st.land, w.x, w.z);
    const eye = Math.max(ground, st.land.water.on ? st.land.water.level - 1.2 : -1e9) + 1.7;
    camera.position.set(w.x, eye, w.z);
    camera.rotation.set(w.pitch, w.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
    shade();
  }
  function look(e) {
    const w = st.walk, d = w.drag;
    w.yaw = d.yaw - (e.clientX - d.x) * 0.005;
    w.pitch = Math.max(-1.3, Math.min(1.2, d.pitch - (e.clientY - d.y) * 0.005));
    placeEye(); api.draw();
  }
  canvas.addEventListener('pointerdown', (e) => { if (st.walk) { st.walk.drag = { x: e.clientX, y: e.clientY, yaw: st.walk.yaw, pitch: st.walk.pitch }; } });
  canvas.addEventListener('keydown', (e) => { if (st.walk && /^(Arrow|Key[WASD]$)/.test(e.code)) { keys.add(e.code); e.preventDefault(); } if (st.walk && e.code === 'Escape') endWalk(); });
  canvas.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('blur', () => keys.clear());
  function navStep(how) {
    if (!st.walk) return false;
    const w = st.walk;
    if (how === 'reset') { endWalk(); return true; }
    if (how === 'in' || how === 'out') { const s = how === 'in' ? -3 : 3; w.x += Math.sin(w.yaw) * s; w.z += Math.cos(w.yaw) * s; }
    else if (how === 'left' || how === 'right') w.yaw += how === 'left' ? 0.26 : -0.26;
    else w.pitch = Math.max(-1.3, Math.min(1.2, w.pitch + (how === 'up' ? 0.15 : -0.15)));
    placeEye(); api.draw(); canvas.dataset.nav = how;
    return true;
  }
  function walkTick() {
    const w = st.walk, now = performance.now(), dt = Math.min(0.1, (now - w.last) / 1000);
    w.last = now;
    if (!keys.size) return;
    const run = 4.2 * dt;
    let f = 0, s = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) f -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) f += 1;
    if (keys.has('KeyA')) s -= 1;
    if (keys.has('KeyD')) s += 1;
    if (keys.has('ArrowLeft')) w.yaw += 1.6 * dt;
    if (keys.has('ArrowRight')) w.yaw -= 1.6 * dt;
    w.x += (Math.sin(w.yaw) * f + Math.cos(w.yaw) * s) * run;
    w.z += (Math.cos(w.yaw) * f - Math.sin(w.yaw) * s) * run;
    placeEye();
  }

  function moving() { return !!st.land && (!api.reduce || !!st.walk); }
  function tick(t) {
    if (!st.built) return;
    if (st.walk) walkTick();
    const ws = api.weather.stats(), [wx, wz] = windOf(Math.max(0.15, ws.wind), ws.dir);
    const sunDir = api.sun.position.clone().sub(api.sun.target.position).normalize();
    st.built.tick(api.reduce ? 0 : t, sunDir, st.sky, [wx * 0.8, wz * 0.8]);
  }

  function vrOpen() {
    const VR = window.ShadowsVR;
    if (!VR || !st.land) return;
    const land = st.land, spot = { x: st.walk ? st.walk.x : controls.target.x, z: st.walk ? st.walk.z : controls.target.z };
    let built = null, sky = null, group = null;
    VR.open({
      name: 'Amazing3D: ' + land.name,
      far: land.size * 20,
      build(ctx) {
        const T = ctx.THREE;
        group = new T.Group();
        built = buildLand(T, land, { phone: true, reflect: false });
        group.add(built.group);
        if (st.grass) built.setGrass(true);
        built.scatter({});
        const L = SKY_LIGHT[api.light()] || SKY_LIGHT.day;
        ctx.scene.background = new T.Color(L.low);
        ctx.scene.fog = new T.FogExp2(L.fog, 0.0022 * Math.sqrt(256 / land.size));
        const sun = new T.DirectionalLight(0xfff1d6, 2.2); sun.position.set(60, 120, 40);
        ctx.scene.add(sun, new T.HemisphereLight(0xdfe8ff, 0x6a5a40, 1.1));
        loadTextures().then((tex) => { const mat = built.terrain.material; for (const [i, l] of LAYERS.entries()) { mat.userData.uniforms['uMap' + i].value = tex[l].map || mat.userData.uniforms['uMap' + i].value; mat.userData.uniforms['uNor' + i].value = tex[l].normal || mat.userData.uniforms['uNor' + i].value; } });
        const go = (x, z) => { spot.x = x; spot.z = z; group.position.set(ctx.eye.x - x, ctx.floorY - Math.max(heightAt(land, x, z), land.water.on ? land.water.level : -1e9), ctx.eye.z - z); group.updateMatrixWorld(true); };
        go(spot.x, spot.z);
        built.pick.userData.at = (uv, hitInfo) => { const p = group.worldToLocal(hitInfo.point.clone()); return 'go:' + p.x.toFixed(2) + ',' + p.z.toFixed(2); };
        ctx.scene.add(group);
        sky = { go };
        return {
          update(dt, t) { built.tick(t, null, new T.Color(L.low), [0.4, 0.15]); },
          pickables: () => [built.pick],
          dispose() { built.dispose(); },
        };
      },
      press(id) { if (id && id.startsWith('go:') && sky) { const [x, z] = id.slice(3).split(',').map(Number); sky.go(x, z); } },
    });
  }
  function vrCheck() {
    const b = $('land-vr');
    b.hidden = true;
    if (window.ShadowsVR && window.ShadowsVR.supported) window.ShadowsVR.supported().then((ok) => { b.hidden = !ok; }).catch(() => { b.hidden = true; });
  }

  function fileName() { return (st.land.name || 'land').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'land'; }
  function saveLand() {
    if (!st.land) return;
    api.save(new TextEncoder().encode(JSON.stringify(packLand(st.land)) + '\n'), fileName() + '.land.json', 'application/json');
  }
  async function openFile(file) {
    let obj;
    try { obj = JSON.parse(await file.text()); } catch (err) { api.status('That file is not a land file (it is not JSON).', 'bad'); return; }
    const bad = checkLand(obj);
    if (bad.length) { api.status('That land file was refused: ' + bad[0] + '.', 'bad'); return; }
    api.openLand(unpackLand(obj));
  }
  async function glb() {
    const L = st.land, N = L.res, tex = await loadTextures(), avg = {};
    for (const l of LAYERS) avg[l] = averageColour(tex[l].map) || [0.5, 0.5, 0.45];
    const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = Math.round(x / (S - 1) * (N - 1)), j = Math.round(y / (S - 1) * (N - 1)), k = (j * N + i) * 8;
      let r = 0, gg = 0, b = 0;
      LAYERS.forEach((l, n) => { const w = L.w[k + n] / 255, t = GROUND[l].tint; r += avg[l][0] * t[0] * w; gg += avg[l][1] * t[1] * w; b += avg[l][2] * t[2] * w; });
      const o = (y * S + x) * 4;
      img.data[o] = Math.min(255, r * 255); img.data[o + 1] = Math.min(255, gg * 255); img.data[o + 2] = Math.min(255, b * 255); img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const png = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/png'))).arrayBuffer());
    const geo = st.built.terrain.geometry, pos = geo.attributes.position.array, nor = geo.attributes.normal.array, uv = geo.attributes.uv.array, idx = geo.index.array;
    const parts = [pos, nor, uv, idx], views = [], accessors = [];
    let off = 0;
    for (const a of parts) { views.push({ buffer: 0, byteOffset: off, byteLength: a.byteLength }); off += a.byteLength; off = (off + 3) & ~3; }
    const bin = new Uint8Array(off);
    parts.forEach((a, n) => bin.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), views[n].byteOffset));
    let lo = Infinity, hi = -Infinity; for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
    accessors.push({ bufferView: 0, componentType: 5126, count: N * N, type: 'VEC3', min: [-L.size / 2, lo, -L.size / 2], max: [L.size / 2, hi, L.size / 2] });
    accessors.push({ bufferView: 1, componentType: 5126, count: N * N, type: 'VEC3' });
    accessors.push({ bufferView: 2, componentType: 5126, count: N * N, type: 'VEC2' });
    accessors.push({ bufferView: 3, componentType: 5125, count: idx.length, type: 'SCALAR' });
    const json = {
      asset: { version: '2.0', generator: 'Amazing3D landscapes (' + LAND_VERSION + ')' },
      scene: 0, scenes: [{ nodes: [0], extras: { sotcLand: { name: L.name, size: L.size, water: L.water } } }],
      nodes: [{ name: 'ground', mesh: 0 }], meshes: [{ name: 'ground', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
      materials: [{ name: 'ground', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.95 } }],
      textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
      images: [{ uri: 'ground.png', mimeType: 'image/png' }], buffers: [{ uri: 'ground.bin', byteLength: bin.byteLength }], bufferViews: views, accessors,
    };
    if (L.water.on) {
      const wp = new Float32Array([-L.size / 2, 0, -L.size / 2, L.size / 2, 0, -L.size / 2, L.size / 2, 0, L.size / 2, -L.size / 2, 0, L.size / 2]), wi = new Uint32Array([0, 3, 2, 0, 2, 1]);
      const wbin = new Uint8Array(wp.byteLength + wi.byteLength); wbin.set(new Uint8Array(wp.buffer)); wbin.set(new Uint8Array(wi.buffer), wp.byteLength);
      json.buffers.push({ uri: 'water.bin', byteLength: wbin.byteLength });
      json.bufferViews.push({ buffer: 1, byteOffset: 0, byteLength: wp.byteLength }, { buffer: 1, byteOffset: wp.byteLength, byteLength: wi.byteLength });
      json.accessors.push({ bufferView: 4, componentType: 5126, count: 4, type: 'VEC3', min: [-L.size / 2, 0, -L.size / 2], max: [L.size / 2, 0, L.size / 2] }, { bufferView: 5, componentType: 5125, count: 6, type: 'SCALAR' });
      const col = new THREE.Color(L.water.colour);
      json.materials.push({ name: 'water', alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorFactor: [col.r, col.g, col.b, 0.8], metallicFactor: 0, roughnessFactor: 0.08 } });
      json.meshes.push({ name: 'water', primitives: [{ attributes: { POSITION: 4 }, indices: 5, material: 1 }] });
      json.nodes.push({ name: 'water', mesh: 1, translation: [0, L.water.level, 0] });
      json.scenes[0].nodes.push(1);
      return api.packGlb(json, [bin, wbin], { 'ground.png': png });
    }
    return api.packGlb(json, [bin], { 'ground.png': png });
  }
  function averageColour(t) {
    const im = t && t.image;
    if (!im) return null;
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4 * 255;
    return [r / n, gg / n, b / n];
  }

  function describe(text) {
    const r = describeLand(text, (Math.random() * 1e9) >>> 0, { res: api.phone ? 129 : undefined });
    r.land.described = text;
    return r;
  }

  function drawBox() {
    const L = st.land;
    $('land-box').hidden = !L;
    if (!L) return;
    $('land-seed').textContent = L.preset ? 'Seed ' + L.seed : L.described ? 'From words, seed ' + L.seed : 'From a file';
    $('land-water').checked = L.water.on;
    const lv = $('land-level');
    let lo = Infinity, hi = -Infinity; for (const v of L.h) { if (v < lo) lo = v; if (v > hi) hi = v; }
    lv.min = String(Math.floor(lo)); lv.max = String(Math.ceil(hi)); lv.step = '0.1'; lv.value = String(L.water.on ? L.water.level : (lo + (hi - lo) * 0.25));
    lv.disabled = !L.water.on;
    $('land-level-out').textContent = Number(lv.value).toFixed(1) + ' m';
    $('land-grass').checked = st.grass; $('land-pieces').checked = st.pieces;
    document.querySelectorAll('[data-land-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.landTool === st.tool)));
    $('land-layer').disabled = st.tool !== 'paint';
    vrCheck();
  }
  function setTool(t) {
    st.tool = t;
    if (t !== 'look' && st.walk) endWalk();
    drawBox();
    canvas.style.cursor = t === 'look' ? '' : 'crosshair';
    canvas.dataset.landTool = t;
  }
  function report() {
    if (!st.built) { canvas.dataset.land = ''; return; }
    const s = st.built.stats();
    canvas.dataset.land = st.land.preset || 'file';
    canvas.dataset.landGrass = String(s.grass); canvas.dataset.landPieces = String(s.instances); canvas.dataset.landWater = s.water ? (s.mirror ? 'mirror' : 'plain') : 'none';
    canvas.dataset.landWalk = st.walk ? 'on' : 'off';
    canvas.dataset.landFog = scene.fog ? scene.fog.density.toFixed(5) : '0';
  }
  {
    const sel = $('land-layer');
    for (const l of LAYERS) { const o = h('option', null, GROUND[l].name); o.value = l; sel.appendChild(o); }
    sel.addEventListener('change', () => { st.layer = sel.value; });
    document.querySelectorAll('[data-land-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.landTool)));
    const range = (id, key, fmt) => { const el = $(id); el.addEventListener('input', () => { st[key] = Number(el.value); $(id + '-out').textContent = fmt(st[key]); }); $(id + '-out').textContent = fmt(Number(el.value)); st[key] = Number(el.value); };
    range('land-size', 'size', (v) => v + ' m');
    range('land-strength', 'strength', (v) => Math.round(v * 100) + '%');
    $('land-water').addEventListener('change', (e) => {
      if (!st.land) return;
      st.land.water.on = e.target.checked;
      if (st.land.water.on) st.land.water.level = Number($('land-level').value);
      st.built.setWater(); autoPaint(st.land); st.built.refresh(); if (st.grass) st.built.setGrass(true); st.built.scatter(st.makers || {});
      drawBox(); api.draw(); report();
    });
    $('land-level').addEventListener('input', (e) => {
      if (!st.land || !st.land.water.on) return;
      st.land.water.level = Number(e.target.value);
      $('land-level-out').textContent = st.land.water.level.toFixed(1) + ' m';
      st.built.setWater(); api.draw();
    });
    $('land-level').addEventListener('change', () => { if (!st.land) return; autoPaint(st.land); st.built.refresh(); if (st.grass) st.built.setGrass(true); st.built.scatter(st.makers || {}); api.draw(); report(); });
    $('land-grass').addEventListener('change', (e) => { st.grass = e.target.checked; if (st.built) { st.built.setGrass(st.grass); api.draw(); report(); } });
    $('land-pieces').addEventListener('change', async (e) => { st.pieces = e.target.checked; if (st.built) { await placePieces(); api.draw(); report(); } });
    $('land-repaint').addEventListener('click', () => { if (!st.land) return; autoPaint(st.land); st.built.refresh(); if (st.grass) st.built.setGrass(true); api.draw(); report(); });
    $('land-replant').addEventListener('click', async () => { const rules = st.land && (st.land.preset ? PRESETS[st.land.preset].scatter : st.land.rules); if (!rules) return; st.land.scatter = scatterPlan(st.land, rules, (Math.random() * 1e9) >>> 0); await placePieces(); api.draw(); report(); });
    $('land-new').addEventListener('click', () => { if (st.land && st.land.preset) api.openLand(st.land.preset); else if (st.land && st.land.described) api.describeLand(st.land.described); });
    $('land-walk').addEventListener('click', () => (st.walk ? endWalk() : startWalk()));
    $('land-vr').addEventListener('click', vrOpen);
    $('land-save').addEventListener('click', saveLand);
    $('land-open').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) openFile(f); });
    $('land-glb').addEventListener('click', async (e) => {
      if (!st.land) return;
      const b = e.currentTarget; b.disabled = true;
      try { api.save(await glb(), fileName() + '.glb', 'model/gltf-binary'); } catch (err) { api.status('Could not make the GLB: ' + (err && err.message ? err.message : 'unknown error') + '.', 'bad'); } finally { b.disabled = false; }
    });
    canvas.tabIndex = 0;
  }

  return {
    PRESETS, item, open, close, describe, air, tick, moving, navStep, report, glb, frame,
    active: () => !!st.land, land: () => st.land, built: () => st.built, walking: () => !!st.walk,
    testStroke(tool, x, z, extra) { st.stroke = { level: heightAt(st.land, x, z), n: 0 }; const was = st.tool; st.tool = tool; Object.assign(st, extra || {}); stroke({ x, z, y: 0 }); st.tool = was; endStroke(); return st.stroke === null; },
    newLand,
  };
}

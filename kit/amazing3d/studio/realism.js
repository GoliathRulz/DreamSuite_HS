// harness/amazing3d/studio/realism.js - GENERATED: the realism kit, for a finished model.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
/**
 * THE REALISM KIT: real scanned materials, baked-in shade and sky light for a 3D model. SHARED.
 *
 * Why: every building and board should read as real. The buildings were right in shape and colour, but their stone,
 * thatch and boards were flat paint: no relief, no shine of their own, no shade where parts meet, and a hard clean
 * line at the ground. This dresses a finished model as it loads, so every approved shape and colour stays and no model
 * file is made again.
 *
 *   skinFor(name)                 the skin a material's name asks for, or null (a glow, a flower, glass: left painted)
 *   dress(THREE, root, o)         Promise: each material gets its real scan (studio/surfaces-core.js: colour, relief
 *                                 and sheen) tinted to the painted colour, then shade(). o { base, tier, grime 0..1,
 *                                 moss 0..1, earth: the colour its yard's rim wears to, lights: true shades its glowing
 *                                 parts too (a file loaded for this one building), sky: a skyLight() for its metal,
 *                                 key: one name a model file, so its shade is worked out once }
 *   shade(THREE, root, o)         corner shade worked out from the model's own shape, worn dirt near the ground, and
 *                                 moss on stone that faces the sky. o { tier, grime, moss, earth, key }
 *   occlusion(tris, box, res)     that shade as a small volume of bytes, 255 open to 0 closed (pure)
 *   copySpan(pos, uv, index)      how far one copy of a picture runs across the model (pure)
 *   yardOf(tris, box)             the level yard a model stands on, so it can be set down by it (pure)
 *   apron(THREE, o)               worn earth from a yard's edge down to the land round it, so nothing stands on a plate
 *   overlay(THREE, material, o)   a real scan's grain and relief over a painted board, in the world's own units
 *   skyLight(THREE, renderer)     { texture, set(sky), wear(material), dispose }: the sky's own colours as an image
 *                                 light, so metal has a sky to reflect. sky { top, low, ground, sun, sunDir, sunLight }
 *
 * The device's version: PC takes 1024 pictures; a phone takes 512 ones and no sheen picture;
 * the meeple tier never calls this. Looks only: nothing here reads or writes a save or a rule, and nothing moves.
 *
 * Flow: a page calls dress() and apron() on a model once its file has loaded, takes skyLight() for its scene and lays
 * overlay() over a painted board; the studio's Real materials button (studio/amazing3d.js) calls dress().
 * Works with: studio/surfaces-core.js (the scans, credited in assets/amazing3d/surfaces/CREDITS.md).
 */
(function (global) {
  'use strict';

  // This kit's own version, read by the check that keeps the Harness Kit's copy in step.
  const VERSION = '1.0.2';

  // ---- which real material each painted one is
  // ------------------------------------------------------------------------
  // [names, surface, { size: one copy against real life (over 1 reads from a high camera), relief, keep: how much of
  // the scan's own light and dark shows (0..1), moss, painted: keeps its own painting (a banner's gold ends) and takes
  // only the scan's relief, laid: laid square to the surface whatever the model's own mapping }]
  const SKINS = [
    [/^(basestone|warmstone|creamstone|stonedark|hblackstone)$/, 'ashlar', { size: 1.5, relief: 0.7, keep: 0.6, moss: 1 }],
    [/^slateflags$/, 'ashlar', { size: 1.5, relief: 1.1, keep: 0.7, laid: true }],
    [/^(hrock|rock)$/, 'mossy-rock', { size: 1.5, relief: 1, keep: 0.7, moss: 1 }],
    [/^plaster$/, 'wall-plaster', { size: 1.5, relief: 1, keep: 0.55, moss: 0.1 }],
    [/^thatch$/, 'thatch', { size: 2.6, relief: 1.3, keep: 0.6, moss: 0.1 }],
    [/^slate$/, 'roof-slate', { size: 2.4, relief: 1.2, keep: 0.8, moss: 0.6 }],
    [/^brick$/, 'old-brick', { size: 2.4, relief: 1, keep: 0.75, moss: 0.3 }],
    [/^(doorwood|wood|hwood|woodlite|hwoodlite|wooddark|hwooddark|blackwood|timber|hpole|pole|stake|stakepale)$/, 'hewn-timber', { size: 3, relief: 1, keep: 0.75, moss: 0.1 }],
    [/^bark$/, 'tree-bark', { size: 1.5, relief: 1, keep: 0.85, moss: 0.6 }],
    [/^(gold|bronze|iron|ironplate|rust|chain|lampiron|thornvine)$/, 'forged-metal', { size: 1.5, relief: 0.8, keep: 0.4 }],
    [/^(rope|rope2|burlap)$/, 'hessian', { size: 2.2, relief: 0.8, keep: 0.8 }],
    [/^(purple|hpurple|purplecloth|bluecloth|tred|twhite)$/, 'hessian', { size: 2.2, relief: 0.8, painted: true }],
    [/^(hide|leather)$/, 'hide-leather', { size: 2.2, relief: 1.2, painted: true }],
    [/^grass$/, 'turf', { size: 1.6, relief: 1.2, keep: 0.8, laid: true }],
    [/^(ground|sand|hearth)$/, 'packed-dirt', { size: 1.6, relief: 1.2, keep: 0.8, laid: true }],
  ];

  /** The skin for a material's name (three.js adds ".001" to a repeated one), or null. */
  function skinFor(name) {
    const n = String(name || '').replace(/\.\d+$/, '');
    for (const [re, surface, how] of SKINS) if (re.test(n)) return Object.assign({ surface, moss: 0 }, how);
    return null;
  }

  // ---- the pure parts
  // ---------------------------------------------------------------------------------------------------

  /** How far one copy of a picture runs across a model, { u, v } in the model's units, or null (pure). */
  function copySpan(pos, uv, index) {
    const n = index ? index.length : pos.length / 3, step = Math.max(3, Math.floor(n / 3 / 400) * 3);
    let area = 0, u = 0, v = 0;
    for (let t = 0; t + 2 < n; t += step) {
      const [a, b, c] = index ? [index[t], index[t + 1], index[t + 2]] : [t, t + 1, t + 2];
      const e = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]), f = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k]);
      const u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1], det = u1 * v2 - u2 * v1;
      if (Math.abs(det) < 1e-9) continue;
      const w = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]);
      area += w;
      u += w * Math.log(Math.hypot(...e.map((x, k) => (x * v2 - f[k] * v1) / det)) + 1e-9);
      v += w * Math.log(Math.hypot(...e.map((x, k) => (f[k] * u1 - x * u2) / det)) + 1e-9);
    }
    return area > 0 ? { u: Math.exp(u / area), v: Math.exp(v / area), area } : null;
  }

  /**
   * The yard a model stands on (pure): its widest level surface low down. { y, x, z, half: [x, z], square } or null.
   * tris as for occlusion(); a building whose yard hangs over its lowest rock is set down by it.
   */
  function yardOf(tris, box) {
    const h = box.max[1] - box.min[1], bin = Math.max(1e-3, h / 240), rows = new Map();
    for (let t = 0; t + 8 < tris.length; t += 9) {
      const e = [3, 4, 5].map((k) => tris[t + k] - tris[t + k - 3]), f = [6, 7, 8].map((k) => tris[t + k] - tris[t + k - 6]);
      const nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0], y = (tris[t + 1] + tris[t + 4] + tris[t + 7]) / 3;
      if (ny <= 0 || ny < 0.93 * Math.hypot(nx, ny, nz) || y > box.min[1] + h * 0.5) continue;
      const k = Math.round(y / bin), r = rows.get(k) || { area: 0, y: 0, tris: [], lo: [1e9, 1e9], hi: [-1e9, -1e9] };
      r.tris.push(t); r.area += ny / 2; r.y += y * ny / 2;
      for (const i of [0, 3, 6]) { r.lo[0] = Math.min(r.lo[0], tris[t + i]); r.hi[0] = Math.max(r.hi[0], tris[t + i]); r.lo[1] = Math.min(r.lo[1], tris[t + i + 2]); r.hi[1] = Math.max(r.hi[1], tris[t + i + 2]); }
      rows.set(k, r);
    }
    let best = null;
    for (const r of rows.values()) if (!best || r.area > best.area) best = r;
    if (!best) return null;
    const half = [(best.hi[0] - best.lo[0]) / 2, (best.hi[1] - best.lo[1]) / 2];
    const x = (best.lo[0] + best.hi[0]) / 2, z = (best.lo[1] + best.hi[1]) / 2;
    const square = best.tris.some((t) => [0, 3, 6].some((i) => Math.abs(tris[t + i] - x) > half[0] * 0.9 && Math.abs(tris[t + i + 2] - z) > half[1] * 0.9));
    return { y: best.y / best.area, x, z, half, square };
  }

  // fourteen looks at the sky: straight up, a high ring and a low ring
  const RAYS = [[0, 1, 0]];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; RAYS.push([Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6]); }
  for (let i = 0; i < 7; i++) { const a = i * Math.PI * 2 / 7 + 0.3; RAYS.push([Math.cos(a) * 0.94, 0.34, Math.sin(a) * 0.94]); }

  /**
   * How much sky each cell of a box sees past the model, 0..255. tris: corner positions, nine numbers a triangle; box
   * { min, max }; res the cells along its longest side.
   */
  function occlusion(tris, box, res) {
    const span = [0, 1, 2].map((k) => Math.max(1e-3, box.max[k] - box.min[k])), cell = Math.max(...span) / res;
    const [nx, ny, nz] = span.map((s) => Math.max(2, Math.ceil(s / cell))), full = new Uint8Array(nx * ny * nz);
    const put = (x, y, z) => {
      const i = Math.floor((x - box.min[0]) / cell), j = Math.floor((y - box.min[1]) / cell), k = Math.floor((z - box.min[2]) / cell);
      if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) full[(k * ny + j) * nx + i] = 1;
    };
    for (let t = 0; t + 8 < tris.length; t += 9) {
      const side = (a, b) => Math.hypot(tris[t + b] - tris[t + a], tris[t + b + 1] - tris[t + a + 1], tris[t + b + 2] - tris[t + a + 2]);
      const n = Math.min(64, Math.ceil(Math.max(side(0, 3), side(0, 6), side(3, 6)) / cell * 1.4));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n, w = 1 - u - v;
        put(tris[t] * w + tris[t + 3] * u + tris[t + 6] * v, tris[t + 1] * w + tris[t + 4] * u + tris[t + 7] * v, tris[t + 2] * w + tris[t + 5] * u + tris[t + 8] * v);
      }
    }
    const out = new Uint8Array(nx * ny * nz), reach = Math.max(4, Math.round(res / 4));
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let open = 0;
      for (const [dx, dy, dz] of RAYS) {
        let seen = 1;
        for (let s = 1; s <= reach; s++) {
          const x = Math.round(i + dx * s), y = Math.round(j + dy * s), z = Math.round(k + dz * s);
          if (x < 0 || y >= ny || z < 0 || x >= nx || z >= nz) break;
          if (full[(z * ny + y) * nx + x]) { seen = (s - 1) / reach; break; }
        }
        open += seen;
      }
      out[(k * ny + j) * nx + i] = Math.round(open / RAYS.length * 255);
    }
    return { data: out, size: [nx, ny, nz], cell };
  }

  // ---- three.js: the scans
  // ----------------------------------------------------------------------------------------------

  const scans = new Map();   // 'surface|tier' -> Promise<{ map, normal, mask, mean }>, one copy a page

  // A picture's mean colour (linear), read from a small copy of it.
  function meanOf(THREE, image) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data, sum = [0, 0, 0], one = new THREE.Color();
    for (let i = 0; i < d.length; i += 4) { one.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace); sum[0] += one.r; sum[1] += one.g; sum[2] += one.b; }
    return sum.map((v) => Math.max(0.004, v / 4096));
  }

  // A texture's picture at px square, for a phone's memory.
  function shrink(tex, px) {
    if (!tex || !tex.image || tex.image.width <= px) return tex;
    const c = document.createElement('canvas'); c.width = c.height = px;
    c.getContext('2d').drawImage(tex.image, 0, 0, px, px);
    tex.image = c; tex.needsUpdate = true;
    return tex;
  }

  // Loads one surface's pictures with its mean colour, once a page and tier.
  function scan(THREE, id, o) {
    const S = global.SotcSurfaces, phone = o.tier === 'phone', key = id + '|' + (phone ? 'phone' : 'pc');
    if (!scans.has(key)) {
      const got = S.loadSet(THREE, [id], { base: (o.base || '') + 'amazing3d/surfaces/', tier: 'phone' }).then((set) => {
        const t = set[id];
        if (!t.map || !t.normal) throw new Error(id + ' did not load');
        if (phone) { shrink(t.map, 512); shrink(t.normal, 512); if (t.mask) t.mask.dispose(); t.mask = null; }
        t.map.anisotropy = phone ? 2 : 8;
        return Object.assign(t, { mean: meanOf(THREE, t.map.image) });
      });
      got.catch(() => scans.delete(key));   // a scan lost to a bad connection is asked for again by the next model
      scans.set(key, got);
    }
    return scans.get(key);
  }

  // Grounds' scans already folded into one picture, by scan and by the light's own way.
  const folds = new WeakMap();
  /**
   * A ground's scan folded into one picture: its colour, and in alpha how far the relief leans to the light (the only
   * part of a relief a flat ground shows), so each read gives both. sun: [x, z], the way the light comes from.
   */
  function folded(THREE, set, sun) {
    const key = sun.join(), made = folds.get(set) || folds.set(set, new Map()).get(set);
    if (made.has(key)) return made.get(key);
    const { width: w, height: h } = set.map.image, len = Math.hypot(...sun) || 1, [x, z] = sun.map((v) => v / len);
    const dots = (img) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      // a picture's first row is its top, a texture's its bottom
      g.translate(0, h); g.scale(1, -1); g.drawImage(img, 0, 0, w, h);
      return g.getImageData(0, 0, w, h).data;
    };
    const px = dots(set.map.image), lean = dots(set.normal.image);
    for (let i = 0; i < px.length; i += 4) px[i + 3] = Math.max(0, Math.min(255, Math.round(127.5 + (lean[i] - 127.5) * x + (lean[i + 1] - 127.5) * z)));
    const t = new THREE.DataTexture(new Uint8Array(px.buffer), w, h);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    made.set(key, t);
    return t;
  }

  // ---- three.js: the shade
  // ----------------------------------------------------------------------------------------------

  // Smooth value noise for the shaders below: the weathering's patches and the edges of worn ground.
  const NOISE = `
    float rlHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float rlNoise(vec3 x) {
      vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(rlHash(i), rlHash(i + vec3(1, 0, 0)), f.x), mix(rlHash(i + vec3(0, 1, 0)), rlHash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(rlHash(i + vec3(0, 0, 1)), rlHash(i + vec3(1, 0, 1)), f.x), mix(rlHash(i + vec3(0, 1, 1)), rlHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }`;

  // Whether a material is a light: painted to glow.
  const glows = (m) => !!(m.emissive && m.emissiveIntensity > 0 && m.emissive.r + m.emissive.g + m.emissive.b > 0.05);

  // The shade's lines in one material: the corner shade on the sky's light, the dirt and the moss on its colour.
  function weather(mat, u, skin) {
    const own = { uRlMoss: { value: u.moss * (skin ? skin.moss : 0) }, uRlMask: { value: skin && skin.mask }, uRlRough: { value: skin ? skin.rough : null }, uRlPaint: { value: skin && skin.paint }, uRlLay: { value: skin && skin.lay } };
    const glow = glows(mat);
    const sheen = !!(skin && skin.mask), scanned = !!(skin && skin.paint), laid = !!(skin && skin.lay), before = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      if (before) before.call(mat, sh, r);
      Object.assign(sh.uniforms, u.shared, own);
      sh.vertexShader = 'uniform mat4 uRlInv;\nvarying vec3 vRlP;\nvarying vec3 vRlN;\n' + sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nmat4 rlM = uRlInv * modelMatrix;\nvRlP = (rlM * vec4(transformed, 1.0)).xyz;\nvRlN = normalize(mat3(rlM) * objectNormal);');
      let f = 'uniform sampler3D uRlVol;\nuniform vec3 uRlMin;\nuniform vec3 uRlSpan;\nuniform vec4 uRlFoot;\nuniform float uRlMoss;\nuniform float uRlDim;\nuniform vec4 uRlYard;\nuniform vec4 uRlEarth;\n'
        + (scanned ? 'uniform vec4 uRlPaint;\n' : '') + (sheen ? 'uniform sampler2D uRlMask;\nuniform vec2 uRlRough;\n' : '') + 'varying vec3 vRlP;\nvarying vec3 vRlN;\n' + NOISE + '\n' + sh.fragmentShader;
      f = f.replace('#include <color_fragment>', `#include <color_fragment>
        ${scanned ? 'diffuseColor.rgb = min(mix(uRlPaint.rgb, diffuseColor.rgb, uRlPaint.a), vec3(0.95));' : ''}
        vec3 rlN = normalize(vRlN);
        float rlOpen = texture(uRlVol, (vRlP + rlN * uRlFoot.w - uRlMin) / uRlSpan).r;
        float rlAo = clamp(0.24 + rlOpen * 1.12, 0.0, 1.0);
        ${glow ? '' : `float rlBroad = rlNoise(vRlP * 1.1), rlFine = rlNoise(vRlP * 4.7);
        float rlUp = vRlP.y - uRlFoot.x;
        float rlDirt = (1.0 - smoothstep(0.0, uRlFoot.y * (0.5 + rlBroad), rlUp)) * 0.62 + (1.0 - rlAo) * 0.35 * rlFine;
        diffuseColor.rgb *= 0.9 + 0.2 * rlBroad;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.44, 0.37, 0.29), clamp(rlDirt * uRlFoot.z, 0.0, 0.8));
        // the yard's rim breaks up into the worn earth round it (apron())
        vec2 rlOut = abs(vRlP.xz - uRlYard.xy) / uRlYard.zw;
        float rlRim = uRlEarth.w > 1.5 ? max(rlOut.x, rlOut.y) : length(rlOut);
        float rlWorn = smoothstep(0.72, 0.9, rlRim + (rlBroad - 0.5) * 0.22 + (rlFine - 0.5) * 0.12) * smoothstep(0.7, 0.95, rlN.y) * (1.0 - smoothstep(0.01, 0.05, abs(vRlP.y - uRlFoot.x) / uRlYard.z)) * step(0.5, uRlEarth.w);
        diffuseColor.rgb = mix(diffuseColor.rgb, uRlEarth.rgb * (0.65 + rlFine * 0.6), rlWorn);
        float rlGreen = smoothstep(0.35, 0.95, rlN.y) * smoothstep(0.48, 0.72, rlBroad * 0.7 + rlFine * 0.3 + (1.0 - rlAo) * 0.25) * uRlMoss;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.12, 0.035) * (0.7 + rlFine * 0.7), rlGreen * 0.75);`}`);
      // no mapping of its own to follow: the picture is laid on from above, or square to whichever way the surface
      // faces
      if (laid) f = f.replace('#include <uv_pars_fragment>', '#include <uv_pars_fragment>\nuniform float uRlLay;\nvec2 rlUv;\n#define vMapUv rlUv\n#define vNormalMapUv rlUv')
        .replace('void main() {', `void main() {
        vec3 rlFace = abs(vRlN);
        rlUv = uRlLay * (rlFace.y > max(rlFace.x, rlFace.z) ? vRlP.xz : rlFace.x > rlFace.z ? vRlP.zy : vRlP.xy);`);
      if (sheen) f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(uRlRough.x, uRlRough.y, texture2D(uRlMask, vMapUv).r);');
      f = f.replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= rlAo; reflectedLight.indirectSpecular *= rlAo;
        reflectedLight.directDiffuse *= mix(1.0, rlAo, uRlDim); reflectedLight.directSpecular *= mix(1.0, rlAo, uRlDim);`);
      sh.fragmentShader = f;
    };
    mat.customProgramCacheKey = () => 'amazing3d-realism:' + (glow ? 'g' : 'p') + (sheen ? 's' : '') + (scanned ? 'c' : '') + (laid ? 'l' : '');
    mat.needsUpdate = true;
  }

  // Every mesh's triangles in the root's own space, nine numbers each.
  function trianglesOf(THREE, meshes, toRoot) {
    const out = [], v = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const mesh of meshes) {
      const p = mesh.geometry.attributes.position, ix = mesh.geometry.index, n = ix ? ix.count : p.count;
      m.multiplyMatrices(toRoot, mesh.matrixWorld);
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m); out.push(v.x, v.y, v.z); }
    }
    return out;
  }

  const volumes = new Map();   // o.key -> the volume, so ten barracks work theirs out once

  // Works out a model's shade volume and its yard, or hands back the one kept for its key.
  function volumeOf(THREE, root, meshes, toRoot, o) {
    if (o.key && volumes.has(o.key)) return volumes.get(o.key);
    const box = new THREE.Box3();
    for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, m.matrixWorld))); }
    const min = box.min.toArray(), max = box.max.toArray(), tris = trianglesOf(THREE, meshes, toRoot), got = occlusion(tris, { min, max }, o.tier === 'phone' ? 24 : 40);
    const t = new THREE.Data3DTexture(got.data, ...got.size);
    t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    const vol = { yard: yardOf(tris, { min, max }), texture: t, min: box.min.clone(), span: new THREE.Vector3(...got.size).multiplyScalar(got.cell), cell: got.cell, height: max[1] - min[1] };
    if (o.key) volumes.set(o.key, vol);
    return vol;
  }

  /** Shades a still model by its own shape. Its materials must be its own (dress() sees to that). */
  function shade(THREE, root, o = {}) {
    root.updateWorldMatrix(true, true);
    const inv = root.matrixWorld.clone().invert(), meshes = [];
    root.traverse((x) => { if (x.isMesh && x.visible && x.geometry && x.geometry.attributes.position && x.geometry.attributes.normal) meshes.push(x); });
    if (!meshes.length) return null;
    const vol = volumeOf(THREE, root, meshes, inv, o), grime = o.grime != null ? o.grime : 0.7;
    const Y = vol.yard, earth = new THREE.Color(o.earth || '#6b5a44');
    const u = { moss: o.moss || 0, shared: { uRlVol: { value: vol.texture }, uRlMin: { value: vol.min }, uRlSpan: { value: vol.span }, uRlInv: { value: inv },
      uRlYard: { value: Y ? new THREE.Vector4(Y.x, Y.z, ...Y.half) : new THREE.Vector4(0, 0, 1, 1) }, uRlEarth: { value: new THREE.Vector4(earth.r, earth.g, earth.b, Y && o.earth ? (Y.square ? 2 : 1) : 0) },
      uRlFoot: { value: new THREE.Vector4(Y ? Y.y : vol.min.y, vol.height * 0.16, grime, vol.cell * 1.25) }, uRlDim: { value: 0.35 } } };
    const done = new Set();
    for (const m of meshes) for (const mat of [].concat(m.material)) {
      if (done.has(mat) || !(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial) || (glows(mat) && !o.lights)) continue;
      done.add(mat); weather(mat, u, o.skins && o.skins.get(mat));
    }
    // a building placed, turned or sized after this still finds its own shade
    root.userData.realism = { cells: vol.texture.image.width * vol.texture.image.height * vol.texture.image.depth, materials: done.size, yard: vol.yard,
      settle() { root.updateWorldMatrix(true, false); inv.copy(root.matrixWorld).invert(); },
      dispose() { for (const m of done) { for (const t of [m.map, m.normalMap]) if (t) t.dispose(); m.dispose(); } } };
    return root.userData.realism;
  }

  /** Dresses a loaded model in real materials, then shades it. Safe to call without the library: it then only
   * shades. */
  async function dress(THREE, root, o = {}) {
    const users = new Map();   // material -> its meshes
    root.updateWorldMatrix(true, true);
    root.traverse((x) => { if (x.isMesh) for (const m of [].concat(x.material)) { if (!users.has(m)) users.set(m, []); users.get(m).push(x); } });
    const inv = root.matrixWorld.clone().invert(), swap = new Map(), skins = new Map(), S = global.SotcSurfaces;
    const box = new THREE.Box3().setFromObject(root).applyMatrix4(inv), unit = o.unitsPerMetre || Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 16;
    await Promise.all([...users].map(async ([old, meshes]) => {
      if (!(old.isMeshStandardMaterial || old.isMeshLambertMaterial) || glows(old)) return;   // a light is left to whoever makes it breathe
      const mat = old.clone(), skin = S && old.isMeshStandardMaterial && skinFor(old.name);
      swap.set(old, mat);
      // a board without a sky to reflect holds a metal down (userData.boardMetal); this one has a sky
      if (mat.userData.boardMetal && o.sky) { mat.metalness = 0.9; mat.roughness = 0.4; }
      if (o.sky && mat.metalness > 0.3) o.sky.wear(mat);
      if (!skin || (old.map && !old.map.image)) return;
      let s; try { s = await scan(THREE, skin.surface, o); } catch { return; }
      let area = 0, u = 0, v = 0;
      for (const m of meshes) {
        const g = m.geometry, uv = g.attributes.uv, p = g.attributes.position; if (!uv) continue;
        const at = new Float32Array(p.count * 3), on = new Float32Array(p.count * 2), c = new THREE.Vector3(), k = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
        for (let i = 0; i < p.count; i++) { c.fromBufferAttribute(p, i).applyMatrix4(k).toArray(at, i * 3); on[i * 2] = uv.getX(i); on[i * 2 + 1] = uv.getY(i); }
        const d = copySpan(at, on, g.index && g.index.array); if (d) { area += d.area; u += d.area * Math.log(d.u); v += d.area * Math.log(d.v); }
      }
      const laid = skin.laid || !old.map;
      if (!area && !laid) return;
      const L = S.SURFACES[skin.surface], copy = L.metres * skin.size * unit;
      const lay = (t) => { const c = t.clone(); if (!laid) c.repeat.set(Math.exp(u / area) / copy, Math.exp(v / area) / copy); c.needsUpdate = true; return c; };
      mat.normalMap = lay(s.normal); mat.normalScale = new THREE.Vector2(1, 1).multiplyScalar(L.relief * skin.relief);
      if (skin.painted && old.map) return;
      const paint = old.map ? meanOf(THREE, old.map.image) : old.color.toArray();
      mat.map = lay(s.map);
      mat.color.setRGB(...paint.map((x, i) => Math.min(14, x / s.mean[i])));
      mat.roughness = (L.rough[0] + L.rough[1]) / 2;
      skins.set(mat, { moss: skin.moss, mask: s.mask, rough: new THREE.Vector2(...L.rough), paint: new THREE.Vector4(...paint, skin.keep || 0.8), lay: laid ? 1 / copy : 0 });
    }));
    root.traverse((x) => { if (x.isMesh) x.material = Array.isArray(x.material) ? x.material.map((m) => swap.get(m) || m) : swap.get(x.material) || x.material; });
    return shade(THREE, root, Object.assign({ skins }, o));
  }

  // A scan's colour and relief added at a weight. Each picture is read only where it shows: a board fills the screen,
  // so every read spared is spared a million times a frame. The level is given: a read inside a branch cannot find it.
  const TWO_PICTURES = 'grain += textureLod(c, uv, lod).rgb * wc; bump += textureLod(n, uv, lod).rgb * wn;';
  // The same read from a ground's one folded picture: its relief is spread back along the light's way.
  const ONE_PICTURE = 'vec4 t = textureLod(c, uv, lod); grain += t.rgb * wc; bump += vec3(0.5 + (t.a - 0.5) * uRlSun, 1.0) * wn;';
  const READS = `
    float rlPatch(vec3 p) { return smoothstep(-0.12, 0.12, sin(p.x * 2.1 + 1.7 * sin(p.z * 1.3 + p.y)) + sin(p.z * 2.7 + 1.3 * sin(p.x * 1.1))); }
    void rlOne(sampler2D c, sampler2D n, vec2 uv, float lod, float m, vec3 wc, float wn, inout vec3 grain, inout vec3 bump) {
      lod += log2(float(textureSize(c, 0).x));
      ${TWO_PICTURES}
    }
    void rlTwo(sampler2D c, sampler2D n, vec2 uv, float lod, float m, vec3 wc, float wn, inout vec3 grain, inout vec3 bump) {
      mat2 turn = mat2(0.8, 0.6, -0.6, 0.8) * 0.83;
      if (m < 1.0) rlOne(c, n, uv, lod, m, wc * (1.0 - m), wn * (1.0 - m), grain, bump);
      if (m > 0.0) rlOne(c, n, turn * uv + 0.37, lod - 0.27, m, wc * m, wn * m, grain, bump);
    }`;

  /** three.js's own light step, with a lamp that is out passed over: a pooled lamp waits unlit most of a battle. */
  function lampsOut(THREE) {
    const step = THREE.ShaderChunk && THREE.ShaderChunk.lights_fragment_begin;
    if (!step) return '#include <lights_fragment_begin>';
    return step.replace(/(pointLight = pointLights\[ i \];)([\s\S]*?)(\}\s*#pragma unroll_loop_end)/, '$1\n\t\tif ( pointLight.color != vec3( 0.0 ) ) {$2}\n\t$3');
  }

  /**
   * A real scan laid over a painted board: the painting keeps its colours, softened, and the scan
   * gives
   * the grain and the relief, square to each face and in the world's own units so nothing stretches. The material keeps
   * working before the scan has loaded, and draws as it always did if it never does.
   * A lamp that is out costs nothing on it.
   * o { surface, copy: units one copy covers, keep 0..1.5 (how much grain), relief, soften: how far the painting blurs,
   *     under: { surface, copy, y: [from, to] } another scan on the ground below that height (a road below its field),
   *     flat: [x, z] for a ground that only faces up, the way its sun comes from (half the reads), plain: true for
   *     land seen only in glimpses (one copy, no relief), base, tier }.
   */
  function overlay(THREE, mat, o) {
    const S = global.SotcSurfaces; if (!S || !S.SURFACES[o.surface]) return mat;
    const phone = o.tier === 'phone', low = o.under, flat = o.flat || (o.plain ? [1, 0] : null), blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); blank.needsUpdate = true;
    const u = { uRlOn: { value: new THREE.Vector3(0, o.relief == null ? 1 : o.relief, o.soften || 0) }, uRlA: { value: blank }, uRlAn: { value: blank }, uRlAm: { value: new THREE.Vector4(1, 1, 1, 1 / o.copy) },
      uRlB: { value: blank }, uRlBn: { value: blank }, uRlBm: { value: new THREE.Vector4(1, 1, 1, low ? 1 / low.copy : 1) }, uRlStep: { value: new THREE.Vector2(...(low ? low.y : [0, 1])) } };
    const before = mat.onBeforeCompile, key0 = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
    // patches of two turned copies, so no repeat shows across a board; one copy on a phone
    const one = phone || o.plain, read = one ? 'rlOne' : 'rlTwo', lean = new THREE.Vector2(...(flat || [1, 0]));
    if (flat) { lean.normalize(); blank.image.data[3] = 128; }
    u.uRlSun = { value: lean };
    mat.onBeforeCompile = (sh, r) => {
      if (before) before.call(mat, sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'varying vec3 vRlW;\nvarying vec3 vRlF;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        mat4 rlM = modelMatrix;
        #ifdef USE_INSTANCING
        rlM = modelMatrix * instanceMatrix;
        #endif
        vRlW = (rlM * vec4(transformed, 1.0)).xyz; vRlF = mat3(rlM) * objectNormal;`);
      sh.fragmentShader = 'varying vec3 vRlW;\nvarying vec3 vRlF;\nuniform vec3 uRlOn;\nuniform sampler2D uRlA, uRlAn, uRlB, uRlBn;\nuniform vec4 uRlAm, uRlBm;\nuniform vec2 uRlStep;\n' + 'uniform vec2 uRlSun;\n' + NOISE + '\n' + (flat ? READS.replace(TWO_PICTURES, ONE_PICTURE) : READS) + '\n'
        + sh.fragmentShader.replace('#include <map_fragment>', `
        #ifdef USE_MAP
        diffuseColor *= texture2D(map, vMapUv, uRlOn.z * min(1.0, uRlOn.x));
        #endif
        ${flat ? 'const bool rlTop = true, rlSide = false;' : `vec3 rlFace = abs(vRlF);
        bool rlTop = rlFace.y > max(rlFace.x, rlFace.z) * 0.8, rlSide = rlFace.x > rlFace.z;`}
        vec2 rlUv = rlTop ? vRlW.xz : rlSide ? vRlW.zy : vRlW.xy;
        vec2 rlDx = dFdx(rlUv), rlDy = dFdy(rlUv);
        // how far one pixel reaches over the ground, between its long and short way, as a picture's own level
        float rlLod = 0.5 * log2(max(1e-9, length(rlDx) * length(rlDy)));
        float rlMix = ${one ? '0.0' : 'rlPatch(vRlW * uRlAm.w)'};
        vec3 rlGrain = vec3(0.0), rlBump = vec3(0.0);
        ${low ? `float rlReach = uRlStep.y - uRlStep.x, rlHigh = step(uRlStep.y, vRlW.y);
        if (abs(vRlW.y - uRlStep.x - rlReach * 0.5) < rlReach) rlHigh = smoothstep(uRlStep.x, uRlStep.y, vRlW.y + (rlNoise(vRlW * 0.09) - 0.5) * rlReach);
        if (rlHigh < 1.0) ${read}(uRlB, uRlBn, rlUv * uRlBm.w, rlLod + log2(uRlBm.w), rlMix, (1.0 - rlHigh) / uRlBm.rgb, 1.0 - rlHigh, rlGrain, rlBump);
        if (rlHigh > 0.0) ` : 'float rlHigh = 1.0; '}${read}(uRlA, uRlAn, rlUv * uRlAm.w, rlLod + log2(uRlAm.w), rlMix, rlHigh / uRlAm.rgb, rlHigh, rlGrain, rlBump);
        diffuseColor.rgb *= max(vec3(0.0), mix(vec3(1.0), rlGrain, uRlOn.x));`)
          .replace('#include <lights_fragment_begin>', lampsOut(THREE)).replace('#include <normal_fragment_maps>', o.plain ? '' : `#include <normal_fragment_maps>
        { vec2 rlT = (rlBump.xy * 2.0 - 1.0) * uRlOn.y * min(1.0, uRlOn.x);
          normal = normalize(normal + mat3(viewMatrix) * (rlTop ? vec3(rlT.x, 0.0, rlT.y) : rlSide ? vec3(0.0, rlT.y, rlT.x) : vec3(rlT, 0.0))); }`);
    };
    mat.customProgramCacheKey = () => key0() + '|amazing3d-realism:over' + (one ? 'p' : '') + (low ? 'u' : '') + (o.plain ? 'g' : flat ? 'f' : '');
    Promise.all([scan(THREE, o.surface, o), low ? scan(THREE, low.surface, o) : null]).then(([a, b]) => {
      const own = (t) => (flat ? folded(THREE, t, flat) : t.map);
      u.uRlA.value = own(a); u.uRlAn.value = a.normal; u.uRlAm.value.set(...a.mean, 1 / o.copy);
      if (b) { u.uRlB.value = own(b); u.uRlBn.value = b.normal; u.uRlBm.value.set(...b.mean, 1 / low.copy); }
      u.uRlOn.value.x = o.keep == null ? 1 : o.keep;
    }, () => {});
    return mat;
  }

  // How far a point is past a box's edge, from how far it is past each side; below nothing inside it.
  const boxEdge = (x, z) => Math.hypot(Math.max(0, x), Math.max(0, z)) + Math.min(0, Math.max(x, z));

  /**
   * Worn earth round a yard: from its edge, a hand below its level, down to the land, fading out. o { yard (yardOf,
   * in the
   * scene's units), heightAt(x, z) the land under it in the same frame, reach how far it runs, color, base, tier }.
   */
  function apron(THREE, o) {
    const Y = o.yard, reach = o.reach || 1.4, N = o.tier === 'phone' ? 20 : 32, hx = Y.half[0] + reach, hz = Y.half[1] + reach;
    const geo = new THREE.PlaneGeometry(hx * 2, hz * 2, N, N).rotateX(-Math.PI / 2), p = geo.attributes.position, fade = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const out = Y.square ? boxEdge(Math.abs(x) - Y.half[0], Math.abs(z) - Y.half[1]) : Math.hypot(x, z) - (Y.half[0] + Y.half[1]) / 2;
      const t = Math.min(1, Math.max(0, out / reach)), s = t * t * (3 - 2 * t), land = o.heightAt(x + Y.x, z + Y.z);
      p.setXYZ(i, x + Y.x, (Y.y - 0.03) * (1 - s) + (land + 0.02) * s, z + Y.z);
      fade[i * 2] = 1 - t; fade[i * 2 + 1] = out;
    }
    geo.setAttribute('rlFade', new THREE.BufferAttribute(fade, 2)); geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: o.color || '#6b5a44', roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const u = { uRlScan: { value: null }, uRlMean: { value: new THREE.Vector3(1, 1, 1) } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'attribute vec2 rlFade;\nvarying vec2 vRlFade;\nvarying vec3 vRlP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRlFade = rlFade; vRlP = position;');
      sh.fragmentShader = 'uniform sampler2D uRlScan;\nuniform vec3 uRlMean;\nvarying vec2 vRlFade;\nvarying vec3 vRlP;\n' + NOISE + '\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 rlT = texture2D(uRlScan, vRlP.xz * 0.55).rgb / uRlMean;
        float rlEdge = rlNoise(vRlP * 2.3) * 0.6 + rlNoise(vRlP * 7.1) * 0.4;
        diffuseColor.rgb *= clamp(rlT, 0.35, 1.7) * (1.0 - 0.35 * smoothstep(0.6, 1.0, vRlFade.x));
        // open over the yard itself, so its own ground, its glowing cracks and an army's ring are never covered
        diffuseColor.a = smoothstep(0.0, 0.35, vRlFade.x - rlEdge * 0.55) * smoothstep(-0.35, -0.1, vRlFade.y);`);
    };
    mat.customProgramCacheKey = () => 'amazing3d-realism:apron';
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'apron'; mesh.receiveShadow = true; mesh.visible = false;
    if (global.SotcSurfaces) scan(THREE, 'packed-dirt', o).then((s) => { u.uRlScan.value = s.map; u.uRlMean.value.set(...s.mean); mesh.visible = true; }, () => {});
    return mesh;
  }

  // ---- three.js: the sky's own light
  // --------------------------------------------------------------------------------------

  /** An image light painted from the sky's colours. set(sky) draws it again only when the sky has changed. */
  function skyLight(THREE, renderer) {
    const pm = new THREE.PMREMGenerator(renderer), scene = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 24, 16);
    const u = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, dir: { value: new THREE.Vector3(0, 1, 0) } };
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: u, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top, low, ground, sun, dir; varying vec3 d;
        void main() { vec3 n = normalize(d); float h = n.y;
          vec3 c = h > 0.0 ? mix(low, top, pow(h, 0.55)) : mix(low * 0.6, ground, smoothstep(0.0, -0.25, h));
          float s = max(0.0, dot(n, dir)); gl_FragColor = vec4(c + sun * (pow(s, 24.0) * 1.4 + pow(s, 4.0) * 0.25), 1.0); }` });
    scene.add(new THREE.Mesh(geo, mat));
    let target = null, last = '';
    const worn = new Set();
    const light = {
      texture: null,
      wear(m) { worn.add(m); m.envMap = light.texture; m.needsUpdate = true; m.addEventListener('dispose', () => worn.delete(m)); },
      set(sky) {
        const key = [sky.top, sky.low, sky.ground, sky.sun, (sky.sunLight || 0).toFixed(1)].map((c) => (c && c.isColor ? c.getHexString() : c)).join();
        if (key === last) return false;
        last = key;
        u.top.value.set(sky.top); u.low.value.set(sky.low); u.ground.value.set(sky.ground); u.sun.value.set(sky.sun).multiplyScalar(sky.sunLight == null ? 1 : sky.sunLight);
        if (sky.sunDir) u.dir.value.copy(sky.sunDir).normalize();
        const next = pm.fromScene(scene, 0.03, 0.1, 100);
        if (target) target.dispose();
        target = next; light.texture = next.texture;
        for (const m of worn) m.envMap = light.texture;
        return true;
      },
      dispose() { if (target) target.dispose(); pm.dispose(); geo.dispose(); mat.dispose(); light.texture = null; },
    };
    return light;
  }

  const api = { VERSION, SKINS, skinFor, copySpan, yardOf, occlusion, shade, dress, apron, overlay, skyLight };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SotcRealism = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

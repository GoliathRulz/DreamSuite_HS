// Flow: Load a character asset into the scene and connect its rig.
// Works with: the character specification and surface library.
/**
 * CHARACTER MODEL LOADER (Harness Kit, char-rig). Loads what `rig.py --export` writes for one character:
 *   <id>.json   what the rig wrote: verts, tris, height, the .bin's layout, the colour and normal map names
 *   <id>.bin    positions float32 x3, normals int8 x4 (the fourth is padding), uvs uint16 x2, indices uint32
 *   <id>.webp   the colour map (colour times ambient occlusion, baked by the rig)
 *   <id>-n.webp the tangent-space normal map
 *   <name>-n.webp each fine grain the record's `groups` name (a weave, a leather grain), tiled over its own triangles
 *               by the second UV set (uv1, laid in the surface's real size), so the grain holds at arm's length
 * Axes are three.js's own: y up, the character faces +z, feet at y 0.
 *
 * It imports nothing: the page hands it its one THREE (one three.js per page). A game keeps a byte-identical copy
 * beside
 * its own code, held identical by the project's own check, so the kit stays the source.
 *
 *   const m = loadCharModel(THREE, 'models/goose');   // a Group, empty until the files arrive
 *   m.ready.then((mesh) => ...)                              // the mesh once built; rejects if a file is missing
 *   m.userData.dispose()                                     // frees its geometry, material and textures
 */
export const CHAR_MODEL_VERSION = '1.1.0';

// Load a character model into the scene.
export function loadCharModel(THREE, base, opts = {}) {
  const g = new THREE.Group();
  const owned = [];
  let gone = false;
  const dispose = () => { gone = true; for (const o of owned) o.dispose(); owned.length = 0; };
  g.userData.dispose = dispose;

  const tex = (src, colour) => new Promise((ok, no) => {
    new THREE.TextureLoader().load(src, (t) => {
      if (colour) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4; ok(t);
    }, undefined, () => no(new Error(`char-model: ${src} did not load`)));
  });

  const dir = base.slice(0, base.lastIndexOf('/') + 1);
  g.userData.ready = fetch(`${base}.json`)
    .then((r) => { if (!r.ok) throw new Error(`char-model: ${base}.json ${r.status}`); return r.json(); })
    .then((meta) => Promise.all([
      fetch(`${base}.bin`).then((r) => { if (!r.ok) throw new Error(`char-model: ${base}.bin ${r.status}`); return r.arrayBuffer(); }),
      tex(dir + meta.map, true),
      meta.normalMap ? tex(dir + meta.normalMap, false) : null,
      Promise.all((meta.groups || []).map((gr) => (gr.detail ? tex(`${dir}${gr.detail}-n.webp`, false) : null))),
    ]).then(([buf, map, nmap, details]) => ({ meta, buf, map, nmap, details })))
    .then(({ meta, buf, map, nmap, details }) => {
      const L = meta.layout, V = meta.verts;
      if (buf.byteLength !== L.index[0] + L.index[1]) throw new Error(`char-model: ${base}.bin is ${buf.byteLength} bytes, the json says ${L.index[0] + L.index[1]}`);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, L.position[0], V * 3), 3));
      geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(buf, L.normal[0], V * 4), 4), 3, 0, true));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, L.uv[0], V * 2), 2, true));
      if (L.uv1) geo.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(buf, L.uv1[0], V * 2), 2));
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, L.index[0], meta.tris * 3), 1));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const Mat = opts.material || THREE.MeshLambertMaterial;
      owned.push(geo, map); if (nmap) owned.push(nmap);
      // one material per group: the baked colour everywhere; the baked normal map where there is no grain, the grain's
      // own normal map, repeating on uv1, where there is (the folds and shapes are in the mesh itself)
      const groups = meta.groups && meta.groups.length ? meta.groups : [{ start: 0, count: meta.tris * 3, detail: null }];
      const mats = groups.map((gr, i) => {
        const d = details && details[i];
        if (d) { d.wrapS = d.wrapT = THREE.RepeatWrapping; d.channel = 1; owned.push(d); }
        const m = new Mat({ map, normalMap: d || nmap || null });
        if (d) m.normalScale.setScalar(Math.min(2, gr.bump || 1));
        if (opts.tint) m.color.set(opts.tint);
        owned.push(m); geo.addGroup(gr.start, gr.count, i); return m;
      });
      if (gone) { dispose(); throw new Error('char-model: disposed before it loaded'); }
      const mesh = new THREE.Mesh(geo, mats);
      mesh.name = `char:${meta.id}`;
      mesh.userData.meta = meta;
      if (opts.height) mesh.scale.setScalar(opts.height / meta.height);
      g.add(mesh);
      return mesh;
    });
  return g;
}

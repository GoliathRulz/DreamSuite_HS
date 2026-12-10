// harness/amazing3d/glb-bitmaps.js - GENERATED: a GLB's embedded pictures decoded from its own bytes, for pages that refuse blob: fetches.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/README.md).
(function (global) {
  'use strict';

  const NAME = 'EXT_texture_webp';

  function sources(tdef) {
    if (!tdef) return [];
    const out = [];
    const ext = tdef.extensions && tdef.extensions[NAME];
    if (ext && ext.source != null) out.push(ext.source);
    if (tdef.source != null && !out.includes(tdef.source)) out.push(tdef.source);
    return out;
  }

  function plugin(THREE) {
    return (parser) => {
      const decoded = new Map();
      function bitmap(src) {
        if (!decoded.has(src)) {
          decoded.set(src, parser.getDependency('bufferView', src.bufferView)
            .then((bytes) => createImageBitmap(new Blob([bytes], { type: src.mimeType }), { imageOrientation: 'none' })));
        }
        return decoded.get(src);
      }
      return {
        name: NAME,
        loadTexture(index) {
          const json = parser.json, tdef = json.textures && json.textures[index];
          if (!tdef || typeof createImageBitmap !== 'function' || !json.images) return null;
          const pics = sources(tdef).map((i) => json.images[i]).filter(Boolean);
          if (!pics.length || pics.some((p) => p.bufferView == null)) return null;
          let got = bitmap(pics[0]);
          for (let i = 1; i < pics.length; i++) got = got.catch(() => bitmap(pics[i]));
          return got.then((bmp) => {
            const tex = new THREE.Texture(bmp);
            tex.flipY = false; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.needsUpdate = true;
            const smp = tdef.sampler != null && json.samplers ? json.samplers[tdef.sampler] : null;
            if (smp && smp.wrapS === 33071) tex.wrapS = THREE.ClampToEdgeWrapping;
            if (smp && smp.wrapT === 33071) tex.wrapT = THREE.ClampToEdgeWrapping;
            return tex;
          });
        },
      };
    };
  }

  global.AMAZING3D_GLB_BITMAPS = { plugin, sources, NAME };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.AMAZING3D_GLB_BITMAPS;
})(typeof window !== 'undefined' ? window : globalThis);

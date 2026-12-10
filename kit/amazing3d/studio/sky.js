// harness/amazing3d/studio/sky.js - GENERATED: the shared sky the weather draws in.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
const MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14);
const MOON_DAYS = 29.530588853;
export function moonOn(ms) {
  const age = ((((Number(ms) - MOON_EPOCH) / 86400000) % MOON_DAYS) + MOON_DAYS) % MOON_DAYS;
  return Math.floor((age / MOON_DAYS) * 8 + 0.5) % 8;
}
const NAMES = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'];
export function moonOf(ms) {
  const age = ((((Number(ms) - MOON_EPOCH) / 86400000) % MOON_DAYS) + MOON_DAYS) % MOON_DAYS;
  const phase = Math.floor((age / MOON_DAYS) * 8 + 0.5) % 8;
  return { age, lit: (1 - Math.cos(age / MOON_DAYS * Math.PI * 2)) / 2, waxing: age < MOON_DAYS / 2, phase, name: NAMES[phase] };
}
export function moonPhase(k) {
  const m = ((k | 0) % 8 + 8) % 8;
  return { lit: (1 - Math.cos(m / 8 * Math.PI * 2)) / 2, waxing: m < 4 };
}
export function moonAt(k, night, hours, lat) {
  const H = (2 - (((k | 0) % 8 + 8) % 8)) / 8 * Math.PI * 2 + (night || 0) * (hours || 9) * Math.PI / 12;
  const L = lat == null ? 0.7 : lat;
  const E = -Math.sin(H), N = -Math.sin(L) * Math.cos(H), U = Math.cos(L) * Math.cos(H);
  return { x: -E, y: U, z: N };   // east to the left, north behind
}

const VS = `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FS = `
uniform vec3 uTop; uniform vec3 uLow; uniform float uFlash; uniform vec3 uGlow; uniform vec3 uGlowDir; uniform float uAur;
uniform float uMilky; uniform float uT; varying vec3 vD;
float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), f.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec3 d = normalize(vD);
  float k = pow(smoothstep(-0.05, 1.0, d.y), 0.6);
  vec3 c = mix(uLow, uTop, k);
  float g = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), uGlowDir), 0.0);
  c += uGlow * pow(g, 3.0) * (1.0 - smoothstep(0.0, 0.45, d.y));
  if (uMilky > 0.0) {
    float band = exp(-pow(dot(d, normalize(vec3(0.5, 0.35, -0.8))) * 5.0, 2.0));
    c += vec3(0.42, 0.38, 0.55) * band * uMilky * (0.35 + 0.65 * vn(d.xz * 9.0 + 2.0) * vn(d.xz * 23.0)) * smoothstep(0.02, 0.3, d.y);
  }
  if (uAur > 0.0) {
    float a = atan(d.x, d.z);
    float curtain = 0.5 + 0.5 * sin(a * 7.0 + uT * 0.25 + sin(a * 3.0 - uT * 0.4) * 1.6);
    float hgt = smoothstep(0.08, 0.22, d.y) * (1.0 - smoothstep(0.3, 0.75, d.y));
    float north = smoothstep(-0.2, 0.6, d.z);
    c += mix(vec3(0.1, 0.9, 0.55), vec3(0.55, 0.25, 0.85), smoothstep(0.2, 0.6, d.y)) * curtain * hgt * north * uAur * 0.55;
  }
  c += vec3(0.75, 0.8, 1.0) * uFlash * (0.5 - 0.3 * k);
  gl_FragColor = vec4(c, 1.0);
}`;
const CLOUD_FS = `
uniform float uT; uniform float uCover; uniform vec2 uWind; uniform vec3 uMoonDir; uniform float uMoon; uniform float uFlash;
uniform vec3 uTint; varying vec3 vD;
float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vn(p); p *= 2.03; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(vD);
  if (d.y < 0.0) discard;
  vec2 p = d.xz / (d.y + 0.25) * 0.7 + uWind * uT;
  float n = fbm(p) * 0.85 + fbm(p * 0.35 + 3.7) * 0.15;
  float a = smoothstep(1.0 - uCover, 1.0 - uCover + 0.35, n) * smoothstep(0.0, 0.18, d.y);
  float lit = pow(max(dot(d, uMoonDir), 0.0), 6.0) * uMoon;
  vec3 c = uTint * (0.55 + 0.6 * (1.0 - n)) + vec3(0.9, 0.92, 1.0) * lit * 0.35 * (1.0 - a * 0.5) + vec3(0.8, 0.85, 1.0) * uFlash * 0.6;
  gl_FragColor = vec4(c, a * 0.92);
}`;

function canvasOf(w, h) {
  if (typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
function mulberry(a) {
  let t = a >>> 0;
  return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
function moonCanvas(img, k) {
  const c = canvasOf(256, 256), g = c.getContext('2d');
  if (img) g.drawImage(img, 0, 0, 256, 256);
  else {
    const gr = g.createRadialGradient(110, 110, 10, 128, 128, 118);
    gr.addColorStop(0, '#FBF4DE'); gr.addColorStop(1, '#D9CFB4');
    g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 116, 0, Math.PI * 2); g.fill();
  }
  const { lit, waxing } = moonPhase(k);
  if (lit < 0.995) {
    const sh = canvasOf(256, 256), q = sh.getContext('2d');
    q.fillStyle = '#000';
    const R = 118, w = Math.abs(1 - 2 * lit) * R;
    q.beginPath(); q.arc(128, 128, R + 4, Math.PI / 2, Math.PI * 1.5, !waxing); q.closePath(); q.fill();
    q.beginPath(); q.ellipse(128, 128, w + 0.5, R + 4, 0, 0, Math.PI * 2);
    if (lit < 0.5) q.fill(); else { q.globalCompositeOperation = 'destination-out'; q.fill(); q.globalCompositeOperation = 'source-over'; }
    g.globalCompositeOperation = 'destination-out';
    g.globalAlpha = 0.93;
    g.drawImage(sh, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  return c;
}
function glowCanvas() {
  const c = canvasOf(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return c;
}

export function createSky(THREE, opts) {
  const o = opts || {};
  const rad = o.radius || 300;
  const hours = o.hours || 9;
  const lat = o.lat == null ? 0.7 : o.lat;
  const k = o.moon == null ? moonOn(Date.now()) : ((o.moon | 0) % 8 + 8) % 8;
  const { lit } = moonPhase(k);
  const group = new THREE.Group();
  const owned = [];
  const keep = (x) => { owned.push(x); return x; };
  const moonDir = new THREE.Vector3(0, 0.5, -1).normalize();

  const skyMat = keep(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color(o.top || '#070b1c') }, uLow: { value: new THREE.Color(o.low || '#1d2440') }, uFlash: { value: 0 },
      uGlow: { value: new THREE.Color(o.glow === null ? '#000000' : o.glow || '#4a2a3a') }, uGlowDir: { value: new THREE.Vector3(1, 0, 0) },
      uAur: { value: o.aurora || 0 }, uMilky: { value: o.milky || 0 }, uT: { value: 0 } } }));
  const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(rad, 32, 16)), skyMat);
  dome.renderOrder = -10;
  group.add(dome);
  const glowBase = skyMat.uniforms.uGlow.value.clone();

  const pole = new THREE.Vector3(0, Math.sin(lat), Math.cos(lat));
  const turn = new THREE.Group();
  const rnd = mulberry(o.seed || 7);
  const near = [], far = [], starMats = [];
  for (let n = 0; n < (o.stars == null ? 1400 : o.stars); n += 1) {
    const u = rnd() * Math.PI * 2, v = Math.acos(1 - rnd() * 2), r = rad * 0.95;
    (rnd() < 0.12 ? near : far).push(Math.sin(v) * Math.cos(u) * r, Math.cos(v) * r, Math.sin(v) * Math.sin(u) * r);
  }
  const op = o.starOpacity == null ? 0.85 : o.starOpacity;
  for (const [pts, size, a] of [[far, rad * 0.0037, op * 0.8], [near, rad * 0.007, op]]) {
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const pm = keep(new THREE.PointsMaterial({ color: 0xffffff, size, sizeAttenuation: true, fog: false, transparent: true, opacity: a, depthWrite: false }));
    pm.userData.base = a; starMats.push(pm);
    const p = new THREE.Points(g, pm);
    p.renderOrder = -9;
    turn.add(p);
  }
  group.add(turn);

  let moon = null, halo = null, ready = !o.moonImg;
  const mo = o.moonOpacity == null ? 1 : o.moonOpacity;
  if (k !== 0) {
    const mTex = keep(new THREE.CanvasTexture(moonCanvas(null, k))); mTex.colorSpace = THREE.SRGBColorSpace;
    moon = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: mTex, fog: false, transparent: true, opacity: mo, depthWrite: false })));
    moon.scale.set(rad * 0.055, rad * 0.055, 1);
    moon.renderOrder = -8;
    const gTex = keep(new THREE.CanvasTexture(glowCanvas()));
    halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: gTex, color: 0xfff3d6, fog: false, transparent: true, opacity: 0.25 * lit * mo, blending: THREE.AdditiveBlending, depthWrite: false })));
    halo.scale.set(rad * 0.23, rad * 0.23, 1);
    halo.renderOrder = -8;
    group.add(moon, halo);
    if (o.moonImg && typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => { const c = moonCanvas(img, k); mTex.image = c; mTex.needsUpdate = true; ready = true; };
      img.onerror = () => { ready = true; };
      img.src = o.moonImg;
    }
  }

  const cloudMat = keep(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: CLOUD_FS, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    uniforms: { uT: { value: 0 }, uCover: { value: o.cover == null ? 0.2 : o.cover }, uWind: { value: new THREE.Vector2(...(o.wind || [0.02, 0.006])) },
      uMoonDir: { value: moonDir }, uMoon: { value: lit * (o.moonOpacity == null ? 1 : o.moonOpacity) }, uFlash: { value: 0 },
      uTint: { value: new THREE.Color(o.cloudTint || '#2a3148') } } }));
  const ground = o.ground || 0;
  let rainMesh = null;
  if (o.rain > 0) {
    const drops = [];
    for (let n = 0; n < Math.round(2600 * Math.min(1, o.rain)); n += 1) {
      const x = (rnd() - 0.5) * 30, y = rnd() * 12, z = (rnd() - 0.5) * 30;
      for (const up of [0, 12]) drops.push(x, ground + y + up, z, x + 0.02, ground + y + up - 0.35, z);
    }
    const rg = keep(new THREE.BufferGeometry()); rg.setAttribute('position', new THREE.Float32BufferAttribute(drops, 3));
    rainMesh = new THREE.LineSegments(rg, keep(new THREE.LineBasicMaterial({ color: new THREE.Color(o.rainColor || '#9aa9c4'), transparent: true, opacity: 0.35, depthWrite: false })));
    rainMesh.frustumCulled = false;
    group.add(rainMesh);
  }
  const mist = [];
  if (o.mist > 0) {
    const mTex = keep(new THREE.CanvasTexture(glowCanvas()));
    for (let n = 0; n < Math.round(4 + 10 * Math.min(1, o.mist)); n += 1) {
      const m = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: mTex, color: new THREE.Color(o.mistColor || '#9fb0c8'), transparent: true, opacity: 0.06 + 0.1 * Math.min(1, o.mist), depthWrite: false })));
      const a = rnd() * Math.PI * 2, d = 3 + rnd() * 18;
      m.scale.set(14, 3, 1); m.userData = { a, d, w: 0.01 + rnd() * 0.02 };
      m.position.set(Math.sin(a) * d, ground + 0.35, Math.cos(a) * d);
      mist.push(m); group.add(m);
    }
  }

  const clouds = new THREE.Mesh(keep(new THREE.SphereGeometry(rad * 0.8, 32, 16)), cloudMat);
  clouds.renderOrder = -7;
  group.add(clouds);

  function update(st) {
    const s = st || {};
    const night = Math.max(0, Math.min(1, s.night || 0));
    const t = o.reduce ? 0 : (s.t || 0);
    turn.quaternion.setFromAxisAngle(pole, -night * hours * Math.PI / 12);
    const dusk = Math.max(0, 1 - night * hours / 1.5);
    const dawn = s.dawn == null ? Math.max(0, 1 - (1 - night) * hours / 1.5) : Math.max(0, Math.min(1, s.dawn));
    skyMat.uniforms.uGlowDir.value.set(dusk >= dawn ? 1 : -1, 0, 0);
    skyMat.uniforms.uGlow.value.copy(glowBase).multiplyScalar(Math.max(dusk, dawn));
    skyMat.uniforms.uT.value = t;
    const fl = o.reduce ? 0 : Math.max(0, Math.min(1, s.flash || 0));
    skyMat.uniforms.uFlash.value = fl;
    cloudMat.uniforms.uT.value = t;
    cloudMat.uniforms.uFlash.value = fl;
    for (const pm of starMats) pm.opacity = pm.userData.base * (1 - dawn * 0.85);
    if (!o.reduce) {
      if (rainMesh) rainMesh.position.y = -((t * 9) % 12);
      const dt = Math.max(0, Math.min(0.1, t - (update.t || t))); update.t = t;
      for (const m of mist) { m.userData.a += m.userData.w * dt; m.position.set(Math.sin(m.userData.a) * m.userData.d, ground + 0.35, Math.cos(m.userData.a) * m.userData.d); }
    }
    const m = o.moonFix ? { x: Math.sin(o.moonFix.az) * Math.cos(o.moonFix.el), y: Math.sin(o.moonFix.el), z: -Math.cos(o.moonFix.az) * Math.cos(o.moonFix.el) } : moonAt(k, night, hours, lat);
    moonDir.set(m.x, Math.max(m.y, 0.02), m.z).normalize();
    if (moon) {
      const up = m.y > -0.02;
      moon.visible = halo.visible = up;
      moon.position.set(m.x, m.y, m.z).multiplyScalar(rad * 0.9);
      halo.position.copy(moon.position);
      moon.material.opacity = mo * (1 - dawn * 0.6);
      halo.material.opacity = 0.25 * lit * mo * (1 - dawn);
    }
  }
  update({ night: 0 });

  return {
    group, moonDir, update, phase: k,
    moonLight() { return moon && moon.visible ? lit * Math.min(1, moonDir.y * 4 + 0.2) : 0; },
    setColors(c) {
      if (c.top) skyMat.uniforms.uTop.value.set(c.top);
      if (c.low) skyMat.uniforms.uLow.value.set(c.low);
      if (c.cloudTint) cloudMat.uniforms.uTint.value.set(c.cloudTint);
    },
    stats() { return { stars: starMats.reduce((n, pm, i) => n + turn.children[i].geometry.attributes.position.count, 0), phase: k, name: NAMES[k], lit, clouds: cloudMat.uniforms.uCover.value, rain: rainMesh ? rainMesh.geometry.attributes.position.count / 4 : 0, mist: mist.length, ready }; },
    dispose() { group.removeFromParent(); for (const x of owned) if (x.dispose) x.dispose(); owned.length = 0; },
  };
}

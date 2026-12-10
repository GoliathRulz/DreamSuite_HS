// harness/amazing3d/studio/weather.js - GENERATED: weather in the view: sky, rain, storm, fog, snow and wind.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
import { createSky } from './sky.js';

export const WEATHERS = ['studio', 'clear', 'cloudy', 'rain', 'storm', 'fog', 'snow'];
export const WEATHER_NAMES = { studio: 'Studio (no sky)', clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', storm: 'Storm', fog: 'Fog', snow: 'Snow' };

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

export function weatherPlan(kind, amount) {
  const a = amount == null ? 0.5 : clamp01(amount);
  const p = { kind: WEATHERS.includes(kind) ? kind : 'studio', sky: true, cover: 0.12, rain: 0, mist: 0, fog: 0, snow: 0, flashes: false, sun: 1 };
  switch (p.kind) {
    case 'studio': return Object.assign(p, { sky: false, cover: 0 });
    case 'clear': p.cover = 0.05 + 0.15 * a; break;
    case 'cloudy': p.cover = 0.45 + 0.45 * a; p.sun = 1 - 0.45 * a; break;
    case 'rain': p.cover = 0.7 + 0.2 * a; p.rain = 0.2 + 0.8 * a; p.mist = 0.25 * a; p.fog = 0.15 * a; p.sun = 0.6 - 0.25 * a; break;
    case 'storm': p.cover = 0.85 + 0.15 * a; p.rain = 0.5 + 0.5 * a; p.mist = 0.35 * a; p.fog = 0.2 * a; p.flashes = true; p.sun = 0.4 - 0.2 * a; break;
    case 'fog': p.cover = 0.5 + 0.2 * a; p.mist = 0.4 + 0.6 * a; p.fog = 0.25 + 0.75 * a; p.sun = 0.75 - 0.35 * a; break;
    case 'snow': p.cover = 0.6 + 0.3 * a; p.snow = 0.15 + 0.85 * a; p.fog = 0.1 * a; p.sun = 0.8 - 0.25 * a; break;
    default: break;
  }
  return p;
}

const GROWS = ['tree', 'trees', 'plant', 'plants', 'grass', 'bush', 'shrub', 'fern', 'flower', 'flowers', 'foliage', 'leaves', 'leaf', 'ground cover', 'hedge', 'reeds', 'corn'];
export function sways(it) {
  return !!it && it.category === 'landscaping' && (it.tags || []).some((t) => GROWS.includes(String(t).toLowerCase()));
}

export function windOf(strength, deg) {
  const s = clamp01(strength), r = (Number(deg) || 0) * Math.PI / 180;
  return [Math.sin(r) * s, -Math.cos(r) * s];
}

export const SKY_LIGHT = {
  day: { top: '#4f86d0', low: '#bcd6f0', glow: null, cloudTint: '#e9eef6', starOpacity: 0, moonOpacity: 0, night: 0, dawn: 1, fog: '#c9d8ea' },
  dusk: { top: '#2a2c63', low: '#f0a070', glow: '#ff8a4a', cloudTint: '#9a7488', starOpacity: 0.3, moonOpacity: 0.6, night: 0, dawn: 0, fog: '#b98a86' },
  night: { top: '#070b1c', low: '#1d2440', glow: '#4a2a3a', cloudTint: '#2a3148', starOpacity: 0.85, moonOpacity: 1, night: 0.45, dawn: null, fog: '#1d2440' },
};
const GREY = { day: '#8e98a6', dusk: '#5a4a58', night: '#141a2c' };

const SWAY_VS = `
vec4 a3dW = modelMatrix * vec4(transformed, 1.0);
float a3dH = max(a3dW.y - uA3dFoot, 0.0) / uA3dSize;
float a3dPh = uA3dT * 1.7 + dot(a3dW.xz, vec2(0.83, 0.51)) / uA3dSize * 7.0;
float a3dGust = 0.55 + 0.45 * sin(uA3dT * 0.29 + a3dW.x / uA3dSize * 2.3) * sin(uA3dT * 0.17 + a3dW.z / uA3dSize * 1.9 + 1.3);
a3dW.xz += uA3dWind * a3dH * a3dH * uA3dSize * 0.05 * a3dGust * (0.7 + 0.3 * sin(a3dPh));
vec4 mvPosition = viewMatrix * a3dW;
gl_Position = projectionMatrix * mvPosition;`;

function mulberry(seed) {
  let t = seed >>> 0;
  return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

function flakeTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function createWeather(THREE, scene, opts) {
  const o = opts || {};
  const reduce = !!o.reduce;
  const w = { kind: 'studio', amount: 0.5, light: 'day', wind: 0, dir: 90 };
  const holder = new THREE.Group();
  holder.name = 'amazing3d-weather';
  scene.add(holder);
  let sky = null, plan = weatherPlan('studio'), snow = null;
  const fit0 = { c: new THREE.Vector3(), r: 1, floor: 0 };
  const sway = { t: { value: 0 }, wind: { value: new THREE.Vector2() }, size: { value: 1 }, foot: { value: 0 }, mats: new Set() };
  const flash = { v: 0, next: 3, strikes: 0, rnd: mulberry(11) };
  let last = 0;

  const retired = [];
  function clear() {
    if (sky) { retired.push(sky); sky.group.visible = false; sky = null; }
    if (snow) { holder.remove(snow); snow.geometry.dispose(); if (snow.material.map) snow.material.map.dispose(); snow.material.dispose(); snow = null; }
    scene.fog = null;
  }
  function build() {
    clear();
    plan = weatherPlan(w.kind, w.amount);
    const L = SKY_LIGHT[w.light] || SKY_LIGHT.day;
    const [wx, wz] = windOf(w.wind, w.dir);
    if (plan.sky) {
      const g = new THREE.Color(L.top).lerp(new THREE.Color(GREY[w.light] || GREY.day), Math.min(1, plan.cover * plan.cover));
      const low = new THREE.Color(L.low).lerp(new THREE.Color(GREY[w.light] || GREY.day), Math.min(0.8, plan.cover * plan.cover * 0.8 + plan.fog * 0.5));
      sky = createSky(THREE, {
        top: '#' + g.getHexString(), low: '#' + low.getHexString(), glow: L.glow, cloudTint: L.cloudTint,
        cover: plan.cover, wind: [0.004 + wx * 0.06, 0.0012 + wz * 0.06], rain: plan.rain, mist: plan.mist,
        starOpacity: L.starOpacity * (1 - plan.cover), moonOpacity: L.moonOpacity * (1 - plan.cover * 0.7), reduce,
      });
      holder.add(sky.group);
      if (plan.fog > 0) scene.fog = new THREE.FogExp2(new THREE.Color(L.fog).getHex(), 0);
    }
    if (plan.snow > 0) {
      const rnd = mulberry(5), n = Math.round(2200 * plan.snow), pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i += 1) { pos[i * 3] = (rnd() - 0.5) * 30; pos[i * 3 + 1] = rnd() * 14; pos[i * 3 + 2] = (rnd() - 0.5) * 30; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, map: flakeTexture(THREE), transparent: true, opacity: 0.9, depthWrite: false }));
      snow.frustumCulled = false;
      snow.userData.drift = Array.from({ length: n }, () => rnd() * Math.PI * 2);
      holder.add(snow);
    }
    place();
  }
  function place() {
    const s = Math.max(fit0.r, 0.001) / 8;
    holder.scale.setScalar(s);
    holder.position.set(fit0.c.x, fit0.floor, fit0.c.z);
    if (scene.fog) scene.fog.density = plan.fog * 0.5 / Math.max(fit0.r, 0.001);
    sway.size.value = Math.max(fit0.r, 0.001);
    sway.foot.value = fit0.floor;
  }

  function bend() {
    if (!sway.group || reduce) return;
    sway.group.traverse((m) => {
        if (!m.isMesh || !m.material || m.isSkinnedMesh) return;
        const mat = m.material;
        if (!mat.userData.a3dSway) {
          mat.userData.a3dSway = true;
          mat.onBeforeCompile = (sh) => {
            Object.assign(sh.uniforms, { uA3dT: sway.t, uA3dWind: sway.wind, uA3dSize: sway.size, uA3dFoot: sway.foot });
            sh.vertexShader = 'uniform float uA3dT; uniform vec2 uA3dWind; uniform float uA3dSize; uniform float uA3dFoot;\n' +
              sh.vertexShader.replace('#include <project_vertex>', SWAY_VS);
          };
          mat.customProgramCacheKey = () => 'a3d-sway';
          mat.needsUpdate = true;
          sway.mats.add(mat);
        }
    });
  }

  function tick(t) {
    const dt = Math.max(0, Math.min(0.1, t - last)); last = t;
    if (reduce) return { flash: 0 };
    const [wx, wz] = windOf(w.wind, w.dir);
    sway.t.value = t;
    sway.wind.value.set(wx, wz);
    if (plan.flashes) {
      if (t >= flash.next) { flash.v = 1; flash.strikes = flash.rnd() < 0.4 ? 1 : 0; flash.next = t + (flash.strikes ? 0.4 : 2 + flash.rnd() * 5); }
      else flash.v = Math.max(0, flash.v - dt * 6);
    } else flash.v = 0;
    if (sky) sky.update({ night: (SKY_LIGHT[w.light] || SKY_LIGHT.day).night, dawn: (SKY_LIGHT[w.light] || SKY_LIGHT.day).dawn, t, flash: flash.v });
    if (snow) {
      const p = snow.geometry.attributes.position.array, d = snow.userData.drift;
      for (let i = 0; i < d.length; i += 1) {
        p[i * 3 + 1] -= dt * 1.1;
        p[i * 3] += dt * (wx * 3 + Math.sin(t * 0.9 + d[i]) * 0.15);
        p[i * 3 + 2] += dt * (wz * 3 + Math.cos(t * 0.7 + d[i]) * 0.15);
        if (p[i * 3 + 1] < 0) p[i * 3 + 1] += 14;
        if (p[i * 3] > 15) p[i * 3] -= 30; else if (p[i * 3] < -15) p[i * 3] += 30;
        if (p[i * 3 + 2] > 15) p[i * 3 + 2] -= 30; else if (p[i * 3 + 2] < -15) p[i * 3 + 2] += 30;
      }
      snow.geometry.attributes.position.needsUpdate = true;
    }
    return { flash: flash.v };
  }

  return {
    set(next) {
      const n = next || {};
      const rebuild = ['kind', 'amount', 'light'].some((k) => n[k] != null && n[k] !== w[k]) || (!!sky && ((n.wind != null && clamp01(n.wind) !== w.wind) || (n.dir != null && Number(n.dir) !== w.dir)));
      for (const k of ['kind', 'light']) if (n[k] != null) w[k] = String(n[k]);
      for (const k of ['amount', 'wind']) if (n[k] != null) w[k] = clamp01(n[k]);
      if (n.dir != null) w.dir = ((Number(n.dir) || 0) % 360 + 360) % 360;
      if (!WEATHERS.includes(w.kind)) w.kind = 'studio';
      if (rebuild || (!sky && plan.sky)) build();
      if (w.wind > 0) bend();
      tick(last);
      return plan;
    },
    fit(c, r, floorY) { fit0.c.copy(c); fit0.r = r || 1; fit0.floor = floorY || 0; place(); },
    sway(group, on) {
      sway.group = on ? group : null;
      if (sway.group && w.wind > 0) bend();
      let n = 0;
      if (group) group.traverse((m) => { if (m.isMesh && m.material && !m.isSkinnedMesh) n += 1; });
      return n;
    },
    tick,
    flush() { while (retired.length) retired.pop().dispose(); },
    moving() { return !reduce && (!!sky || !!snow || (w.wind > 0 && sway.mats.size > 0)); },
    stats() {
      return { kind: w.kind, amount: w.amount, light: w.light, wind: w.wind, dir: w.dir, plan, sky: sky ? sky.stats() : null, snow: snow ? snow.geometry.attributes.position.count : 0,
        fog: scene.fog ? scene.fog.density : 0, swayed: sway.mats.size, flash: flash.v, reduce };
    },
    forget() { sway.mats.clear(); sway.group = null; },
    dispose() { clear(); while (retired.length) retired.pop().dispose(); sway.mats.clear(); sway.group = null; scene.remove(holder); },
  };
}

// The screen of Dream Street: the title screen (name your place, pick the scene (Space Base, Night Street or Deep Sea), the music's mood, the difficulty and
// the crew's colour), then the scene itself on a canvas that pans and zooms with a mouse, a trackpad or fingers and
// fits any screen from a phone to a desktop, the find list, the score, the clock, hints, the crew at their jobs, the
// distractions, the hidden guests (Samantha and the robot), and the sound, louder where you zoom in.
// Flow: the title screen calls begin(settings) -> newGame() from src/logic.js, paint() draws the place's fixed parts
// to a hidden canvas once per level and the things in it to a second one (redrawn after each find); every animation
// frame draws those, the crew and the distractions as the camera sees them, and a few times a second tells audio.js
// what is near the camera. A cleared level shows its stars and the Next button. Settings, the best score and the
// level reached are kept in this browser only.
// Works with: src/logic.js (rules), src/shapes.js and src/people.js (drawings), src/audio.js (sound), index.html,
// style.css, art/ (the two guests' pictures), src/desktop.js (the desktop app's saved game and updates).
import {
  WORLD,
  SKY,
  STORY,
  ROOMS,
  newGame,
  click,
  hint,
  tick,
  stars,
  crewAt,
  crewHit,
  crewLine,
  distractionAt,
  distractionHit,
  findList,
  settingsFor,
  song,
  rng,
  GUESTS,
} from './logic.js';
import { draw, rr } from './shapes.js';
import { drawCrew, drawDistraction } from './people.js';
import * as audio from './audio.js';
import { MISSION } from './mission.js';

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
// While the title or end card is open the scene behind it is out of play, so a press can never land on it by mistake.
function cardsChanged() {
  $('scene').inert = !$('title').hidden || !$('done').hidden;
}
new MutationObserver(cardsChanged).observe(document.querySelector('main'), {
  subtree: true,
  attributes: true,
  attributeFilter: ['hidden'],
});
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = {
  get: (k) => {
    try {
      return localStorage.getItem('dreamstreet.' + k);
    } catch (e) {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem('dreamstreet.' + k, String(v));
    } catch (e) {
      /* private mode */
    }
  },
};
const art = {};
for (const g of GUESTS) {
  const i = new Image();
  i.src = 'art/' + g + '.webp';
  art[g] = i;
}
const NAMES = {
  samantha: 'Samantha',
  robot: 'The robot',
  alien: 'Hidden alien',
  spaceman: 'Spaceman on a space walk',
  diver: 'Diver out for a swim',
};

let game = null;
let cam = { x: WORLD.w / 2, y: WORLD.h / 2, zoom: 0.3 };
let backdrop = null;
let layer = null;
let flashes = [];
let bubbles = [];
let pokes = {};
let lastTime = performance.now();
let soundIn = 0;
let playing = false;

// Fits the canvas to its box at the screen's pixel density.
function resize() {
  const r = canvas.getBoundingClientRect();
  const d = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(r.width * d));
  canvas.height = Math.max(1, Math.round(r.height * d));
  cam.zoom = Math.max(cam.zoom, minZoom());
  clampCam();
}

// The smallest zoom: the whole place fits the canvas.
function minZoom() {
  return Math.min(canvas.width / WORLD.w, canvas.height / WORLD.h);
}

// Keeps the camera over the scene so the player never drifts into empty space.
function clampCam() {
  const hw = canvas.width / cam.zoom / 2;
  const hh = canvas.height / cam.zoom / 2;
  cam.x = hw * 2 >= WORLD.w ? WORLD.w / 2 : Math.min(Math.max(cam.x, hw), WORLD.w - hw);
  cam.y = hh * 2 >= WORLD.h ? WORLD.h / 2 : Math.min(Math.max(cam.y, hh), WORLD.h - hh);
}

// Turns a point on the canvas (CSS pixels) into scene coordinates.
function toWorld(px, py) {
  const d = canvas.width / Math.max(1, canvas.clientWidth);
  return { x: cam.x + (px * d - canvas.width / 2) / cam.zoom, y: cam.y + (py * d - canvas.height / 2) / cam.zoom };
}

// Draws a sign plate with a word on it, centred at (x, y).
function sign(g, x, y, text, hue) {
  g.font = 'bold 26px system-ui, sans-serif';
  const w = g.measureText(text).width + 28;
  g.fillStyle = `hsl(${hue} 50% 22%)`;
  g.strokeStyle = `hsl(${hue} 90% 70%)`;
  g.lineWidth = 3;
  g.beginPath();
  rr(g, x - w / 2, y - 20, w, 38, 8);
  g.fill();
  g.stroke();
  g.fillStyle = `hsl(${hue} 100% 85%)`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y + 1);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
}

// Draws the sky: stars, a soft nebula and, by scene, a ringed planet or the moon; in the deep sea, the open water.
function sky(g, rand, scene) {
  if (scene === 'sea') {
    sea(g, rand);
    return;
  }
  const grad = g.createLinearGradient(0, 0, 0, WORLD.h);
  grad.addColorStop(0, '#0b0726');
  grad.addColorStop(0.5, scene === 'space' ? '#1a1048' : '#2b1a66');
  grad.addColorStop(1, scene === 'space' ? '#120a33' : '#4b2768');
  g.fillStyle = grad;
  g.fillRect(0, 0, WORLD.w, WORLD.h);
  for (let i = 0; i < 3; i++) {
    const x = rand() * WORLD.w;
    const y = rand() * 700;
    const r = 300 + rand() * 400;
    const n = g.createRadialGradient(x, y, 10, x, y, r);
    n.addColorStop(0, `hsla(${200 + rand() * 120} 80% 60% / .18)`);
    n.addColorStop(1, 'transparent');
    g.fillStyle = n;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(255,255,240,${0.25 + rand() * 0.7})`;
    const s = rand() < 0.95 ? 2 : 4;
    g.fillRect(rand() * WORLD.w, rand() * WORLD.h * (scene === 'space' ? 1 : 0.5), s, s);
  }
  if (scene === 'space') {
    const px = 2900;
    const py = 200;
    const pg = g.createRadialGradient(px - 40, py - 40, 20, px, py, 150);
    pg.addColorStop(0, '#ffcf8a');
    pg.addColorStop(1, '#a8452f');
    g.fillStyle = pg;
    g.beginPath();
    g.arc(px, py, 150, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(255,220,180,.7)';
    g.lineWidth = 10;
    g.beginPath();
    g.ellipse(px, py, 260, 50, -0.25, 0, 7);
    g.stroke();
  } else {
    g.fillStyle = '#fff6d6';
    g.beginPath();
    g.arc(2900, 200, 110, 0, 7);
    g.fill();
    g.fillStyle = '#2b1a66';
    g.beginPath();
    g.arc(2955, 175, 100, 0, 7);
    g.fill();
  }
}

// Draws the open water over the deep sea station: deep blue to black, light rays from the surface, bubbles and kelp.
function sea(g, rand) {
  const grad = g.createLinearGradient(0, 0, 0, WORLD.h);
  grad.addColorStop(0, '#0e4a6e');
  grad.addColorStop(0.45, '#0a2a4f');
  grad.addColorStop(1, '#050d24');
  g.fillStyle = grad;
  g.fillRect(0, 0, WORLD.w, WORLD.h);
  for (let i = 0; i < 7; i++) {
    const x = rand() * WORLD.w;
    const w = 80 + rand() * 160;
    const ray = g.createLinearGradient(0, 0, 0, 900);
    ray.addColorStop(0, 'rgba(180,240,255,.16)');
    ray.addColorStop(1, 'rgba(180,240,255,0)');
    g.fillStyle = ray;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + w, 0);
    g.lineTo(x + w * 2.2 - 200, 900);
    g.lineTo(x - 200, 900);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = 'rgba(200,245,255,.45)';
  g.lineWidth = 2;
  for (let i = 0; i < 260; i++) {
    const r = 2 + rand() * 7;
    g.beginPath();
    g.arc(rand() * WORLD.w, rand() * WORLD.h, r, 0, 7);
    g.stroke();
  }
  g.strokeStyle = 'rgba(70,170,110,.55)';
  g.lineWidth = 9;
  for (let x = 30; x < WORLD.w; x += 140 + rand() * 120) {
    const h = 160 + rand() * 260;
    g.beginPath();
    g.moveTo(x, WORLD.h);
    g.bezierCurveTo(x + 40, WORLD.h - h / 3, x - 40, WORLD.h - h * 0.66, x + 10, WORLD.h - h);
    g.stroke();
  }
}

// Draws one fitting of the place (a room, a rack, a console, a shop window...) as the layout placed it.
function prop(g, p, rand) {
  const st = 'rgba(10,6,30,.9)';
  g.lineWidth = 3;
  g.strokeStyle = st;
  switch (p.type) {
    case 'hull': {
      g.fillStyle = '#2a2f55';
      g.beginPath();
      rr(g, p.x, p.y, p.w, p.h, 60);
      g.fill();
      g.stroke();
      for (let x = p.x + 300; x < p.x + p.w - 200; x += 700) {
        g.fillStyle = '#3b4378';
        g.fillRect(x, p.y - 120, 12, 120);
        g.fillStyle = '#4f8bd6';
        for (let k = -1; k <= 1; k += 2) {
          g.fillRect(x + 6 + k * 30 - (k < 0 ? 120 : 0), p.y - 150, 120, 50);
          g.strokeRect(x + 6 + k * 30 - (k < 0 ? 120 : 0), p.y - 150, 120, 50);
        }
      }
      g.fillStyle = '#c9c2ea';
      g.beginPath();
      g.arc(p.x + p.w / 2, p.y, 160, Math.PI, 0);
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(143,240,228,.35)';
      g.beginPath();
      g.arc(p.x + p.w / 2, p.y, 130, Math.PI, 0);
      g.fill();
      break;
    }
    case 'room': {
      const back = g.createLinearGradient(0, p.y, 0, p.y + p.h);
      back.addColorStop(0, `hsl(${p.hue} 30% 26%)`);
      back.addColorStop(1, `hsl(${p.hue} 25% 16%)`);
      g.fillStyle = back;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeStyle = `hsla(${p.hue} 40% 50% / .25)`;
      g.lineWidth = 2;
      for (let x = p.x + 60; x < p.x + p.w; x += 90) {
        g.beginPath();
        g.moveTo(x, p.y);
        g.lineTo(x, p.y + p.h);
        g.stroke();
      }
      g.fillStyle = 'rgba(255,240,200,.16)';
      for (let x = p.x + 40; x < p.x + p.w - 30; x += 120) {
        g.beginPath();
        g.ellipse(x, p.y + 8, 30, 6, 0, 0, 7);
        g.fill();
      }
      if (p.porthole) {
        const cx = p.x + p.w / 2 + (rand() - 0.5) * 80;
        const cy = p.y + 120;
        g.fillStyle = '#0b0726';
        g.beginPath();
        g.arc(cx, cy, 52, 0, 7);
        g.fill();
        for (let i = 0; i < 14; i++) {
          g.fillStyle = '#fff';
          g.fillRect(cx - 40 + rand() * 80, cy - 40 + rand() * 80, 2, 2);
        }
        g.lineWidth = 10;
        g.strokeStyle = '#8a92c7';
        g.beginPath();
        g.arc(cx, cy, 52, 0, 7);
        g.stroke();
      }
      if (p.sign) sign(g, p.x + p.w / 2, p.y + 34, p.sign, p.hue);
      break;
    }
    case 'deck': {
      g.fillStyle = '#4a5288';
      g.fillRect(p.x, p.y, p.w, p.h);
      g.fillStyle = '#ffd68a';
      for (let x = p.x; x < p.x + p.w; x += 60) {
        g.beginPath();
        g.moveTo(x, p.y + p.h);
        g.lineTo(x + 20, p.y);
        g.lineTo(x + 34, p.y);
        g.lineTo(x + 14, p.y + p.h);
        g.fill();
      }
      break;
    }
    case 'bulkhead': {
      g.fillStyle = '#3b4378';
      g.fillRect(p.x, p.y, p.w, p.h);
      break;
    }
    case 'rack': {
      g.fillStyle = '#5d6699';
      g.fillRect(p.x, p.y, 8, p.h);
      g.fillRect(p.x + p.w - 8, p.y, 8, p.h);
      const rows = Math.round(p.h / 66) || Math.round(p.h / 70);
      for (let r = 0; r <= rows; r++) {
        const y = p.y + p.h - r * (p.h / rows);
        g.fillRect(p.x, y - 2, p.w, 8);
        g.strokeRect(p.x, y - 2, p.w, 8);
      }
      break;
    }
    case 'console': {
      g.fillStyle = '#3a4070';
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.fillStyle = '#123a4a';
      g.fillRect(p.x + 10, p.y - 70, p.w - 20, 60);
      g.strokeRect(p.x + 10, p.y - 70, p.w - 20, 60);
      g.fillStyle = '#8ff0e4';
      for (let k = 0; k < 4; k++) g.fillRect(p.x + 20, p.y - 60 + k * 12, (p.w - 40) * (0.3 + rand() * 0.7), 5);
      break;
    }
    case 'counter': {
      g.fillStyle = '#c9c2ea';
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.fillStyle = '#e86a7e';
      for (let k = 0; k < 2; k++) {
        g.beginPath();
        g.arc(p.x + 40 + k * 60, p.y + 6, 14, 0, 7);
        g.fill();
      }
      g.fillStyle = '#8a92c7';
      g.fillRect(p.x + 10, p.y + 25, p.w - 20, p.h - 35);
      break;
    }
    case 'bench':
    case 'table':
    case 'stall': {
      g.fillStyle = p.type === 'stall' ? '#a0683a' : '#7d86bf';
      g.fillRect(p.x, p.y, p.w, 12);
      g.strokeRect(p.x, p.y, p.w, 12);
      g.fillRect(p.x + 10, p.y + 12, 10, p.h - 12);
      g.fillRect(p.x + p.w - 20, p.y + 12, 10, p.h - 12);
      if (p.type === 'stall') {
        for (let k = 0; k < 6; k++) {
          g.fillStyle = k % 2 ? '#f3efff' : '#e86a7e';
          g.fillRect(p.x - 10 + (k * (p.w + 20)) / 6, p.y - 150, (p.w + 20) / 6, 30);
        }
        g.fillStyle = '#7a4a2a';
        g.fillRect(p.x, p.y - 120, 6, 120);
        g.fillRect(p.x + p.w - 6, p.y - 120, 6, 120);
      }
      break;
    }
    case 'planter': {
      g.fillStyle = '#6b4a2a';
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.fillStyle = 'rgba(232,104,159,.35)';
      g.fillRect(p.x, p.y - 150, p.w, 6);
      break;
    }
    case 'bunk': {
      g.fillStyle = '#7d86bf';
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.fillStyle = '#e86a7e';
      g.fillRect(p.x + 30, p.y - 10, p.w - 40, 14);
      g.fillStyle = '#f3efff';
      g.fillRect(p.x + 4, p.y - 14, 34, 14);
      break;
    }
    case 'bunktop': {
      g.fillStyle = '#7d86bf';
      g.fillRect(p.x, p.y, p.w, 12);
      g.strokeRect(p.x, p.y, p.w, 12);
      break;
    }
    case 'crate': {
      g.fillStyle = '#c98f35';
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x + p.w, p.y + p.h);
      g.moveTo(p.x + p.w, p.y);
      g.lineTo(p.x, p.y + p.h);
      g.stroke();
      break;
    }
    case 'building': {
      g.fillStyle = `hsl(${p.hue} 28% 24%)`;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.beginPath();
      g.moveTo(p.x - 10, p.y);
      g.lineTo(p.x + p.w / 2, p.y - 70);
      g.lineTo(p.x + p.w + 10, p.y);
      g.fill();
      break;
    }
    case 'shop': {
      g.fillStyle = 'rgba(255,214,138,.28)';
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeRect(p.x, p.y, p.w, p.h);
      for (let k = 0; k < 8; k++) {
        g.fillStyle = k % 2 ? '#7be8b4' : '#2fa8c8';
        g.fillRect(p.x - 10 + (k * (p.w + 20)) / 8, p.y - 40, (p.w + 20) / 8, 26);
      }
      if (p.sign) sign(g, p.x + p.w / 2, p.y - 70, p.sign, 40);
      break;
    }
    case 'window': {
      g.fillStyle = p.lit ? 'rgba(255,214,138,.75)' : '#1a1240';
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeStyle = '#120c2c';
      g.lineWidth = 6;
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.beginPath();
      g.moveTo(p.x + p.w / 2, p.y);
      g.lineTo(p.x + p.w / 2, p.y + p.h);
      g.stroke();
      g.fillStyle = '#8a7aa8';
      g.fillRect(p.x - 8, p.y + p.h + 2, p.w + 16, 10);
      break;
    }
    case 'balcony': {
      g.strokeStyle = '#c9c2ea';
      g.lineWidth = 3;
      g.strokeRect(p.x, p.y - 50, p.w, 50);
      for (let x = p.x; x < p.x + p.w; x += 18) {
        g.beginPath();
        g.moveTo(x, p.y - 50);
        g.lineTo(x, p.y);
        g.stroke();
      }
      g.fillStyle = '#5a4a7a';
      g.fillRect(p.x, p.y, p.w, 10);
      break;
    }
    default:
      break;
  }
}

// Paints the fixed parts of the place for this level to a hidden canvas: sky, fittings, signs, the street or decks.
function paint() {
  const b = document.createElement('canvas');
  b.width = WORLD.w;
  b.height = WORLD.h;
  const g = b.getContext('2d');
  const place = game.scene.place;
  const rand = rng(game.settings.seed + 3);
  sky(g, rand, place.scene);
  if (place.scene === 'street') {
    g.fillStyle = '#20163f';
    g.fillRect(0, place.ground, WORLD.w, WORLD.h - place.ground);
    g.fillStyle = '#3a2d63';
    g.fillRect(0, place.ground, WORLD.w, 30);
    g.fillStyle = '#e8d38a';
    for (let x = 40; x < WORLD.w; x += 220) g.fillRect(x, WORLD.h - 60, 110, 10);
  }
  const order = [
    'hull',
    'building',
    'room',
    'bulkhead',
    'shop',
    'window',
    'balcony',
    'rack',
    'console',
    'counter',
    'bench',
    'table',
    'planter',
    'bunk',
    'bunktop',
    'crate',
    'stall',
    'deck',
  ];
  for (const t of order) for (const p of place.props) if (p.type === t) prop(g, p, rand);
  if (place.scene === 'street')
    for (let x = 160; x < WORLD.w; x += 460) {
      g.fillStyle = '#120c2c';
      g.fillRect(x, place.ground - 160, 12, 380);
      const gl = g.createRadialGradient(x + 6, place.ground - 175, 8, x + 6, place.ground - 175, 160);
      gl.addColorStop(0, 'rgba(255,230,150,.55)');
      gl.addColorStop(1, 'rgba(255,230,150,0)');
      g.fillStyle = gl;
      g.fillRect(x - 160, place.ground - 335, 330, 330);
      g.fillStyle = '#ffe9a0';
      g.beginPath();
      g.arc(x + 6, place.ground - 175, 18, 0, 7);
      g.fill();
    }
  backdrop = b;
  paintThings();
}

// Draws one thing (or a hidden guest from art/, or a tethered spaceman) at its place, turn and size.
function thing(g, o, time) {
  const got = game.found.includes(o.id);
  const bob = o.floats && !reduced ? Math.sin(time * 1.3 + o.id) * 6 : 0;
  if (o.floats) {
    const anchorY = game.scene.place.scene === 'street' ? 900 : 450;
    g.strokeStyle = 'rgba(243,239,255,.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(o.x, o.y + bob);
    g.quadraticCurveTo(o.x + 60, (o.y + anchorY) / 2, o.x + 20, anchorY);
    g.stroke();
  }
  g.save();
  g.translate(o.x, o.y + bob);
  g.rotate(o.rot);
  if (got) g.globalAlpha = 0.35;
  if (GUESTS.includes(o.kind)) {
    const im = art[o.kind];
    if (im.complete && im.naturalWidth) g.drawImage(im, -o.r * 1.15, -o.r * 1.15, o.r * 2.3, o.r * 2.3);
  } else {
    g.scale(o.r, o.r);
    g.lineWidth = 0.09;
    draw(g, o.kind, o.hue);
  }
  g.restore();
}

// Redraws every thing in the scene (the still ones) onto the second hidden canvas; called after each find.
function paintThings() {
  const b = document.createElement('canvas');
  b.width = WORLD.w;
  b.height = WORLD.h;
  const g = b.getContext('2d');
  g.drawImage(backdrop, 0, 0);
  for (const o of game.scene.items) if (!o.floats) thing(g, o, 0);
  layer = b;
}

// Draws the frame: the scene as the camera sees it, then the crew, distractions, floating spacemen, finds and hint.
function render(time) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0b0726';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(cam.zoom, 0, 0, cam.zoom, canvas.width / 2 - cam.x * cam.zoom, canvas.height / 2 - cam.y * cam.zoom);
  const v = {
    x0: cam.x - canvas.width / cam.zoom / 2 - 100,
    x1: cam.x + canvas.width / cam.zoom / 2 + 100,
    y0: cam.y - canvas.height / cam.zoom / 2 - 100,
    y1: cam.y + canvas.height / cam.zoom / 2 + 100,
  };
  const inView = (x, y) => x > v.x0 && x < v.x1 && y > v.y0 && y < v.y1;
  // Zoomed out the ready-made layer is sharp enough; zoomed in, the things are drawn fresh so they stay crisp.
  if (cam.zoom <= 1) ctx.drawImage(layer, 0, 0);
  else {
    ctx.drawImage(backdrop, 0, 0);
    for (const o of game.scene.items) if (!o.floats && inView(o.x, o.y)) thing(ctx, o, time);
  }
  for (const o of game.scene.items) if (o.floats && inView(o.x, o.y)) thing(ctx, o, time);
  const t = reduced ? 0 : time;
  for (const c of game.crew) {
    const at = crewAt(c, t);
    if (inView(at.x, at.y)) drawCrew(ctx, c, at, time);
  }
  for (const d of game.distractions) {
    const at = distractionAt(d, t);
    if (inView(at.x, at.y)) drawDistraction(ctx, d, at, time);
  }
  ctx.lineWidth = 6 / Math.max(cam.zoom, 0.2);
  for (const id of game.found) {
    const o = game.scene.items.find((i) => i.id === id);
    ctx.strokeStyle = '#7be8b4';
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r + 10, 0, 7);
    ctx.stroke();
  }
  if (game.hinted != null) {
    const o = game.scene.items.find((i) => i.id === game.hinted);
    const p = reduced ? 1 : 1 + 0.15 * Math.sin(time * 6);
    ctx.strokeStyle = '#ffd68a';
    ctx.beginPath();
    ctx.arc(o.x, o.y, (o.r + 40) * p, 0, 7);
    ctx.stroke();
  }
  const now = performance.now();
  flashes = flashes.filter((f) => now - f.at < 600);
  for (const f of flashes) {
    ctx.strokeStyle = f.good ? 'rgba(123,232,180,.9)' : 'rgba(255,143,163,.9)';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 20 + (now - f.at) / 12, 0, 7);
    ctx.stroke();
  }
  bubbles = bubbles.filter((b) => now - b.at < 3200);
  for (const b of bubbles) {
    const s = 1 / Math.max(cam.zoom, 0.35);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(s, s);
    ctx.font = '600 15px system-ui, sans-serif';
    const w = Math.min(260, ctx.measureText(b.text).width + 20);
    ctx.fillStyle = 'rgba(243,239,255,.96)';
    ctx.strokeStyle = '#1d1650';
    ctx.lineWidth = 2;
    ctx.beginPath();
    rr(ctx, -w / 2, -56, w, 34, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1d1650';
    ctx.textAlign = 'center';
    ctx.fillText(b.text.length > 34 ? b.text.slice(0, 33) + '...' : b.text, 0, -34);
    ctx.restore();
  }
}

// Draws one small picture of a kind for the find list.
function icon(kind, done) {
  if (GUESTS.includes(kind)) {
    const i = document.createElement('img');
    i.src = 'art/' + kind + '.webp';
    i.alt = '';
    i.className = 'find__pic' + (done ? ' find__pic--done' : '');
    return i;
  }
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  c.className = 'find__pic';
  const g = c.getContext('2d');
  g.translate(32, 32);
  g.scale(24, 24);
  g.lineWidth = 0.09;
  draw(g, kind, kind === 'alien' ? 110 : 50, { sat: kind === 'alien' ? 60 : 0, light: done ? 40 : 88 });
  return c;
}

// Rebuilds the find list and the numbers at the top.
function panel() {
  // A read-only copy of the numbers for the play tester's charts (playtest/dream-street.mjs reads it, never writes).
  const rows = findList(game);
  const found = rows.reduce((n, r) => n + r.found, 0);
  window.dreamStreet = Object.freeze({
    level: game.scene.level,
    score: game.score,
    found,
    left: rows.reduce((n, r) => n + r.total, 0) - found,
    misses: game.misses,
  });
  const list = $('finds');
  list.replaceChildren();
  for (const r of findList(game)) {
    const li = document.createElement('li');
    li.className = 'find' + (r.found === r.total ? ' find--done' : '') + (r.guest ? ' find--guest' : '');
    const name = document.createElement('span');
    name.textContent = (NAMES[r.kind] || r.kind) + (r.total > 1 ? ' ' + r.found + '/' + r.total : '');
    li.append(icon(r.kind, r.found === r.total), name);
    list.append(li);
  }
  $('level').textContent = 'Level ' + game.scene.level;
  $('left').textContent = game.scene.wanted.length - game.found.length + ' to find';
  $('score').textContent = 'Score ' + game.score;
  $('hint').textContent = 'Hint (' + game.hintsLeft + ')';
  $('hint').disabled = game.hintsLeft <= 0 || game.done;
}

// Shows the clock, kept apart from panel() because it changes every second.
function clock() {
  const s = Math.floor(game.seconds);
  $('time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// Starts a level with these settings, keeping the score from the last one.
function begin(settings, level, score) {
  game = newGame(level, score, settings);
  paint();
  pokes = {};
  bubbles = [];
  $('title').hidden = true;
  $('done').hidden = true;
  $('place').textContent = settings.name;
  resize();
  cam.zoom = Math.max(minZoom(), Math.min(1, canvas.height / WORLD.h));
  cam.x = WORLD.w / 2;
  cam.y = WORLD.h * 0.6;
  clampCam();
  $('say').textContent = STORY[settings.scene];
  setTimeout(() => {
    if ($('say').textContent === STORY[settings.scene]) $('say').textContent = '';
  }, 9000);
  panel();
  clock();
  playing = true;
  canvas.focus();
  audio.start(song(settings.seed + level, settings.mood));
}

// Handles a click or tap at a canvas point: a poke at the crew or a distraction, a find, a miss, or nothing after.
function tap(px, py) {
  if (!playing) return;
  const p = toWorld(px, py);
  const time = reduced ? 0 : performance.now() / 1000;
  const pan = Math.max(-1, Math.min(1, (p.x - cam.x) / (canvas.width / cam.zoom / 2)));
  const slack = 10 / Math.max(cam.zoom, 0.25);
  const target =
    !game.done &&
    game.scene.items.some(
      (o) => o.target && !game.found.includes(o.id) && Math.hypot(o.x - p.x, o.y - p.y) <= o.r + slack,
    );
  if (!target) {
    const c = crewHit(game.crew, p.x, p.y, time);
    if (c) {
      pokes[c.id] = (pokes[c.id] || 0) + 1;
      const at = crewAt(c, time);
      bubbles.push({
        x: at.x,
        y: at.y - c.size * 2.4,
        text: crewLine(c, pokes[c.id] - 1, game.scene.scene, game.settings.jokes),
        at: performance.now(),
      });
      audio.sfx('poke', { kind: c.kind, voice: c.voice, pan });
      return;
    }
    const d = distractionHit(game.distractions, p.x, p.y, time);
    if (d) {
      const at = distractionAt(d, time);
      bubbles.push({
        x: at.x,
        y: at.y + 10,
        text: ['Bzzt!', 'Boing!', 'Tweet!', 'Hee hee!', 'Wheee!'][d.id % 5],
        at: performance.now(),
      });
      audio.sfx('squeak', { voice: 0.8 + (d.id % 5) * 0.15, pan });
      return;
    }
  }
  const r = click(game, p.x, p.y, slack);
  if (r.kind === 'over') return;
  flashes.push({
    x: r.item ? r.item.x : p.x,
    y: r.item ? r.item.y : p.y,
    at: performance.now(),
    good: r.kind !== 'miss',
  });
  if (r.kind === 'miss') {
    $('say').textContent = [
      'Nope! -10',
      'That is a perfectly ordinary thing. -10',
      'Not on the list. -10',
      'Close... ish. -10',
    ][game.misses % 4];
    audio.sfx('miss');
  } else {
    const who = NAMES[r.item.kind] || 'the ' + r.item.kind;
    const guest = GUESTS.includes(r.item.kind);
    $('say').textContent = guest ? 'You found ' + who + '! She says hi. +100' : 'Found ' + who + '! +100';
    if (r.item.kind === 'robot') $('say').textContent = 'You found the robot! Beep boop, thumbs up. +100';
    audio.sfx(guest ? 'guest' : 'find');
    paintThings();
  }
  if (r.kind === 'cleared') {
    const best = Math.max(Number(store.get('best')) || 0, game.score);
    store.set('best', best);
    $('done-stars').textContent = '★'.repeat(stars(game)) + '☆'.repeat(3 - stars(game));
    $('done-text').textContent =
      'Level ' +
      game.scene.level +
      ' of ' +
      game.settings.name +
      ' cleared in ' +
      $('time').textContent +
      ' with ' +
      game.misses +
      ' misses. Time bonus ' +
      r.bonus +
      '. Score ' +
      game.score +
      ', best ' +
      best +
      '.';
    // The mission's last level ends the game with its own card; Next then starts the mission again from level 1.
    const last = game.scene.level >= game.settings.levels;
    $('done-title').textContent = last ? 'Mission complete!' : 'Level cleared!';
    if (last)
      $('done-text').textContent +=
        ' That was the last of ' + game.settings.levels + ' levels: every room is ready, and the crew say thank you.';
    $('next').textContent = last ? 'Play it again' : 'Next level';
    $('done').hidden = false;
    $('next').focus();
    audio.sfx('cleared');
    // The desktop app saves the next level and the score (src/desktop.js); in a browser nobody listens.
    document.dispatchEvent(
      new CustomEvent('dreamstreet:cleared', { detail: { level: game.scene.level + 1, score: game.score } }),
    );
  }
  panel();
}

// Zooms by a factor around a canvas point, so the spot under the pointer stays put.
function zoomAt(px, py, f) {
  const before = toWorld(px, py);
  cam.zoom = Math.min(Math.max(cam.zoom * f, minZoom()), 2);
  const after = toWorld(px, py);
  cam.x += before.x - after.x;
  cam.y += before.y - after.y;
  clampCam();
}

// Wires the mouse, touch and keyboard: drag to pan, wheel or pinch to zoom, a short press to pick.
function wire() {
  const pts = new Map();
  let moved = 0;
  let pinch = 0;
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, pos(e));
    moved = 0;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const q = pos(e);
    const d = canvas.width / Math.max(1, canvas.clientWidth);
    if (pts.size === 2) {
      pts.set(e.pointerId, q);
      const [a, b] = [...pts.values()];
      const now = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, now / pinch);
      pinch = now;
      moved += 99;
      return;
    }
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    moved += Math.abs(dx) + Math.abs(dy);
    cam.x -= (dx * d) / cam.zoom;
    cam.y -= (dy * d) / cam.zoom;
    clampCam();
    pts.set(e.pointerId, q);
  });
  const up = (e) => {
    const was = pts.size;
    const q = pos(e);
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = 0;
    if (was === 1 && moved < 8 && e.type === 'pointerup') tap(q.x, q.y);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const q = pos(e);
      zoomAt(q.x, q.y, Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );
  canvas.addEventListener('keydown', (e) => {
    const k = e.key;
    const step = 120 / cam.zoom;
    const mid = [canvas.clientWidth / 2, canvas.clientHeight / 2];
    if (k === '+' || k === '=') zoomAt(...mid, 1.25);
    else if (k === '-') zoomAt(...mid, 0.8);
    else if (k === 'ArrowLeft') cam.x -= step;
    else if (k === 'ArrowRight') cam.x += step;
    else if (k === 'ArrowUp') cam.y -= step;
    else if (k === 'ArrowDown') cam.y += step;
    else return;
    e.preventDefault();
    clampCam();
  });
  $('zin').addEventListener('click', () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1.4));
  $('zout').addEventListener('click', () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1 / 1.4));
  $('hint').addEventListener('click', () => {
    const o = hint(game);
    if (!o) return;
    cam.zoom = Math.max(cam.zoom, 1);
    cam.x = o.x;
    cam.y = o.y;
    clampCam();
    $('say').textContent = 'Look inside the gold ring. -50';
    audio.sfx('hint');
    panel();
  });
  $('next').addEventListener('click', () => {
    const last = game.scene.level >= game.settings.levels;
    begin(game.settings, last ? 1 : game.scene.level + 1, last ? 0 : game.score);
  });
  $('menu').addEventListener('click', () => {
    playing = false;
    $('title').hidden = false;
    $('t-name').focus();
  });
  for (const w of ['music', 'sounds']) {
    const b = $('mute-' + w);
    const show = () => {
      const off = store.get(w) === 'off';
      b.setAttribute('aria-pressed', String(!off));
      b.textContent = w === 'music' ? 'Music' : 'Sounds';
      b.setAttribute('aria-label', (w === 'music' ? 'Music ' : 'Sounds ') + (off ? 'off' : 'on'));
      audio.set(w, !off);
    };
    b.addEventListener('click', () => {
      store.set(w, store.get(w) === 'off' ? 'on' : 'off');
      show();
    });
    show();
  }
  $('t-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const s = settingsFor(
      Object.assign(mission(), {
        name: $('t-name').value,
        scene: $('t-form').elements.scene.value,
        mood: $('t-mood').value,
        difficulty: $('t-level').value,
        hue: $('t-hue').value,
      }),
    );
    for (const k of ['name', 'scene', 'mood', 'difficulty', 'hue']) store.set('set.' + k, s[k]);
    begin(s, 1, 0);
  });
  // The desktop app's Continue button (src/desktop.js) starts the saved level with the title screen's choices.
  document.addEventListener('dreamstreet:continue', (e) => {
    const s = settingsFor(
      Object.assign(mission(), {
        name: $('t-name').value,
        scene: $('t-form').elements.scene.value,
        mood: $('t-mood').value,
        difficulty: $('t-level').value,
        hue: $('t-hue').value,
      }),
    );
    begin(s, e.detail.level, e.detail.score);
  });
  const sceneStory = () => {
    $('t-story').textContent = STORY[$('t-form').elements.scene.value] || '';
  };
  for (const r of $('t-form').elements.scene) r.addEventListener('change', sceneStory);
  new ResizeObserver(() => {
    resize();
  }).observe(canvas);
}

// The mission's own choices from src/mission.js, as settingsFor reads them (the theme is the scene).
function mission() {
  return {
    scene: MISSION.theme,
    mood: MISSION.mood,
    difficulty: MISSION.difficulty,
    levels: MISSION.levels,
    jokes: MISSION.jokes,
    clutter: MISSION.clutter,
  };
}

// Fills the title screen with the last choices (or the mission's own) and the scene's story.
function title() {
  const m = mission();
  const s = settingsFor(
    Object.assign(m, {
      name: store.get('set.name') || document.title,
      scene: store.get('set.scene') || m.scene,
      mood: store.get('set.mood') || m.mood,
      difficulty: store.get('set.difficulty') || m.difficulty,
      hue: store.get('set.hue'),
    }),
  );
  $('t-name').value = s.name;
  $('t-mood').value = s.mood;
  $('t-level').value = s.difficulty;
  $('t-hue').value = s.hue;
  for (const r of $('t-form').elements.scene) r.checked = r.value === s.scene;
  $('t-story').textContent = STORY[s.scene];
  $('t-rooms').textContent =
    ROOMS.space.length +
    ' rooms on the base, ' +
    ROOMS.street.length +
    ' shops on the street, ' +
    ROOMS.sea.length +
    ' rooms in the sea station. ' +
    s.levels +
    ' levels to finish the mission.';
}

// The loop: runs the clock, draws the frame and, a few times a second, plays the sounds near the camera.
function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.25);
  lastTime = now;
  const time = now / 1000;
  if (game && playing) {
    if (!game.done && !document.hidden) {
      const before = Math.floor(game.seconds);
      tick(game, dt);
      if (Math.floor(game.seconds) !== before) clock();
    }
    render(time);
    soundIn -= dt;
    if (soundIn <= 0 && audio.ready()) {
      soundIn = 0.15;
      const t = reduced ? 0 : time;
      const src = game.crew
        .map((c) => {
          const a = crewAt(c, t);
          return { x: a.x, y: a.y, sound: c.job, voice: c.voice };
        })
        .concat(
          game.distractions.map((d) => {
            const a = distractionAt(d, t);
            return { x: a.x, y: a.y, sound: d.type };
          }),
        );
      audio.scene(
        src,
        { x: cam.x, y: cam.y, zoom: cam.zoom, minZoom: minZoom(), halfW: canvas.width / cam.zoom / 2 },
        0.15,
      );
    }
  }
  requestAnimationFrame(frame);
}

// The VR view is offered only when the mission has it on and this browser can reach a headset.
if (MISSION.vr === 'on' && navigator.xr)
  navigator.xr
    .isSessionSupported('immersive-vr')
    .then((ok) => {
      $('vr-link').hidden = !ok;
    })
    .catch(() => {});
wire();
title();
cardsChanged();
resize();
requestAnimationFrame(frame);

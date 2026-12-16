// Draws Asteroid Run on the page's canvas and reads the keyboard and touch. The rules live in src/logic.js.
// Flow: start() makes a game, then every animation frame reads the keys, calls step() and draws the stars, the
// asteroids, the ship and the score; Space or a tap starts again after a crash. The best score stays in this browser.
// Works with: src/logic.js (newGame, step), index.html (the canvas and the score line).
import { newGame, step, WIDTH, HEIGHT } from './logic.js';

// The canvas, the keys held down, and which key moves the ship which way.
const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const keys = { left: false, right: false, up: false, down: false };
const MAP = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  a: 'left',
  d: 'right',
  w: 'up',
  s: 'down',
};
const stars = Array.from({ length: 90 }, (_, i) => ({
  x: (i * 97) % WIDTH,
  y: (i * 53) % HEIGHT,
  z: 0.3 + ((i * 37) % 10) / 10,
}));
let game = newGame();
let last = 0;
let best = Number(localStorage.getItem('asteroid-run.best') || 0);

// Draws the slowly falling star field behind everything, nearer stars faster and brighter.
function drawStars(dt) {
  for (const st of stars) {
    st.y = (st.y + st.z * 40 * dt) % HEIGHT;
    ctx.fillStyle = `rgba(220, 230, 255, ${0.3 + st.z * 0.6})`;
    ctx.fillRect(st.x, st.y, st.z * 2, st.z * 2);
  }
}

// Draws the ship as a small glowing arrow pointing up.
function drawShip(sh) {
  ctx.save();
  ctx.translate(sh.x, sh.y);
  ctx.shadowColor = '#8ff0e4';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#e8fbff';
  ctx.beginPath();
  ctx.moveTo(0, -sh.r);
  ctx.lineTo(sh.r * 0.8, sh.r);
  ctx.lineTo(0, sh.r * 0.5);
  ctx.lineTo(-sh.r * 0.8, sh.r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Draws one asteroid as a lumpy spinning rock.
function drawRock(r) {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(r.angle);
  ctx.fillStyle = '#7a6a9c';
  ctx.strokeStyle = '#b9a3ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const k = 0.8 + ((i * 7) % 5) / 12;
    ctx.lineTo(Math.cos(a) * r.r * k, Math.sin(a) * r.r * k);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// One animation frame: advance the game, draw it, update the score line, and ask for the next frame.
function frame(t) {
  const dt = Math.min(0.05, (t - (last || t)) / 1000);
  last = t;
  step(game, keys, dt);
  ctx.fillStyle = '#0c0828';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawStars(dt);
  game.rocks.forEach(drawRock);
  drawShip(game.ship);
  if (game.over && game.score > best) {
    best = game.score;
    localStorage.setItem('asteroid-run.best', String(best));
  }
  document.getElementById('score').textContent =
    `Score ${game.score}  ·  Level ${game.level}  ·  Best ${best}` +
    (game.over ? '  ·  Crashed! Press Space or tap to fly again' : '');
  requestAnimationFrame(frame);
}

// Starts a new run after a crash.
function restart() {
  if (game.over) game = newGame();
}

window.addEventListener('keydown', (e) => {
  if (MAP[e.key]) {
    keys[MAP[e.key]] = true;
    e.preventDefault();
  }
  if (e.key === ' ') restart();
});
window.addEventListener('keyup', (e) => {
  if (MAP[e.key]) keys[MAP[e.key]] = false;
});
canvas.addEventListener('pointerdown', (e) => {
  restart();
  const r = canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * WIDTH;
  keys.left = x < game.ship.x;
  keys.right = x > game.ship.x;
});
canvas.addEventListener('pointerup', () => {
  keys.left = false;
  keys.right = false;
});
requestAnimationFrame(frame);

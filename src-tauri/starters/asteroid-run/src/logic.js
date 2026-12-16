// The game's rules, with no drawing and no browser: the ship, the asteroids, collisions, scoring and levels. Kept apart
// from the screen so every rule can be tested.
// Flow: newGame() makes a state; step(state, input, dt) moves everything on by dt seconds and returns the same state;
// the page draws it (src/game.js). A seeded random source makes a run repeatable in tests.
// Works with: src/game.js (calls newGame and step every frame), test/logic.test.js.

// The size of the play area in pixels.
export const WIDTH = 480;
export const HEIGHT = 640;

// A small seeded random number source (mulberry32), so the same seed gives the same asteroid field.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Makes a fresh game: the ship at the bottom centre, no asteroids, score 0, level 1.
export function newGame(seed = Date.now()) {
  return {
    ship: { x: WIDTH / 2, y: HEIGHT - 70, r: 16, speed: 280 },
    rocks: [],
    score: 0,
    level: 1,
    time: 0,
    spawnIn: 0.6,
    over: false,
    random: rng(seed),
  };
}

// True when two circles overlap (the ship and an asteroid are both treated as circles).
export function hits(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy < (a.r + b.r) * (a.r + b.r);
}

// The level for a score: one level every 500 points.
export function levelFor(score) {
  return 1 + Math.floor(score / 500);
}

// Adds one asteroid above the top edge, faster and more often as the level rises.
function spawn(s) {
  const r = 12 + s.random() * 22;
  s.rocks.push({
    x: r + s.random() * (WIDTH - 2 * r),
    y: -r,
    r,
    vy: 120 + s.level * 25 + s.random() * 60,
    spin: s.random() * 2 - 1,
    angle: 0,
  });
  s.spawnIn = Math.max(0.18, 0.9 - s.level * 0.07) * (0.6 + s.random() * 0.8);
}

// Moves the game on by dt seconds: steers the ship from input {left, right, up, down}, moves and spawns asteroids,
// scores the ones that pass and ends the game on a hit. Returns the state.
export function step(s, input, dt) {
  if (s.over) return s;
  const sh = s.ship;
  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  sh.x = Math.min(WIDTH - sh.r, Math.max(sh.r, sh.x + dx * sh.speed * dt));
  sh.y = Math.min(HEIGHT - sh.r, Math.max(HEIGHT / 2, sh.y + dy * sh.speed * dt));
  s.time += dt;
  s.spawnIn -= dt;
  if (s.spawnIn <= 0) spawn(s);
  for (const r of s.rocks) {
    r.y += r.vy * dt;
    r.angle += r.spin * dt;
  }
  const passed = s.rocks.filter((r) => r.y - r.r > HEIGHT);
  s.score += passed.length * 10;
  s.rocks = s.rocks.filter((r) => r.y - r.r <= HEIGHT);
  s.level = levelFor(s.score);
  if (s.rocks.some((r) => hits(sh, r))) s.over = true;
  return s;
}

// Tests for the game's rules in src/logic.js.
// Flow: each test builds a game with a fixed seed, moves it on and checks one rule.
// Works with: src/logic.js; npm test runs it with node --test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, step, hits, levelFor, WIDTH } from '../src/logic.js';

test('the ship stays inside the screen', () => {
  const g = newGame(1);
  for (let i = 0; i < 200; i++) step(g, { left: true }, 0.05);
  assert.equal(g.ship.x, g.ship.r);
  for (let i = 0; i < 400; i++) step(g, { right: true }, 0.05);
  assert.ok(g.ship.x <= WIDTH - g.ship.r);
});
test('circles that overlap hit, circles apart do not', () => {
  assert.ok(hits({ x: 0, y: 0, r: 10 }, { x: 15, y: 0, r: 10 }));
  assert.ok(!hits({ x: 0, y: 0, r: 10 }, { x: 25, y: 0, r: 10 }));
});
test('a level every 500 points', () => {
  assert.equal(levelFor(0), 1);
  assert.equal(levelFor(499), 1);
  assert.equal(levelFor(500), 2);
});
test('the same seed gives the same field', () => {
  const a = newGame(7);
  const b = newGame(7);
  for (let i = 0; i < 100; i++) {
    step(a, {}, 0.05);
    step(b, {}, 0.05);
  }
  assert.deepEqual(
    a.rocks.map((r) => r.x),
    b.rocks.map((r) => r.x),
  );
});
test('a hit ends the game and nothing moves after', () => {
  const g = newGame(3);
  g.rocks.push({ x: g.ship.x, y: g.ship.y, r: 20, vy: 0, spin: 0, angle: 0 });
  step(g, {}, 0.01);
  assert.ok(g.over);
  const y = g.rocks[0].y;
  step(g, {}, 1);
  assert.equal(g.rocks[0].y, y);
});
test('asteroids that pass score 10 each', () => {
  const g = newGame(5);
  g.spawnIn = 99;
  g.rocks.push({ x: 20, y: 700, r: 12, vy: 100, spin: 0, angle: 0 });
  step(g, {}, 0.1);
  assert.equal(g.score, 10);
});

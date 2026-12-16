// Tests for the rules of Dream Street in src/logic.js, and that every kind has a drawing in src/shapes.js.
// Flow: each test builds a place with a fixed name, level and scene and checks one rule.
// Works with: src/logic.js, src/shapes.js; npm test runs it with node --test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD,
  KINDS,
  FOLK,
  GUESTS,
  SCENES,
  ROOMS,
  JOBS,
  newLevel,
  newGame,
  click,
  hint,
  tick,
  stars,
  sizeFor,
  settingsFor,
  seedFrom,
  crewAt,
  crewHit,
  crewLine,
  findList,
  song,
  noteIn,
  distractionsFor,
  HINTS_PER_LEVEL,
} from '../src/logic.js';
import { DRAWN } from '../src/shapes.js';

const targets = (g) => g.scene.items.filter((o) => o.target);
const S = (o) => settingsFor(Object.assign({ name: 'Test Base' }, o));

test('every kind of thing in every scene, and the hidden folk, has a drawing', () => {
  for (const k of [...SCENES.flatMap((sc) => KINDS[sc]), ...FOLK]) assert.ok(DRAWN.includes(k), k);
});
test('the name builds the place: same name same place, new name new place', () => {
  const a = newGame(1, 0, S({}));
  const b = newGame(1, 0, S({ name: ' test base ' }));
  const c = newGame(1, 0, S({ name: 'Moon Base' }));
  assert.deepEqual(
    a.scene.items.map((o) => [o.kind, o.x]),
    b.scene.items.map((o) => [o.kind, o.x]),
  );
  assert.notDeepEqual(
    a.scene.items.map((o) => o.x),
    c.scene.items.map((o) => o.x),
  );
  assert.equal(seedFrom('Moon Base'), seedFrom('  moon base '));
});
test("the title screen's choices are cleaned: unknown values fall back, long names are cut", () => {
  const s = settingsFor({ name: 'x'.repeat(80) + '\u0007', scene: 'mars', mood: 'loud', difficulty: 'god', hue: -30 });
  assert.equal(s.name.length, 32);
  assert.equal(s.scene, 'space');
  assert.equal(s.mood, 'upbeat');
  assert.equal(s.difficulty, 'pilot');
  assert.equal(s.hue, 330);
  assert.equal(settingsFor({ name: '   ' }).name, 'Dream Street');
});
test('it is a crowded place in both scenes: hundreds of things, everything inside the scene', () => {
  for (const scene of SCENES) {
    const s = newLevel(1, 99, 'pilot', scene);
    assert.ok(s.items.length > 500, scene + ' has ' + s.items.length);
    for (const o of s.items) assert.ok(o.x > 0 && o.x < WORLD.w && o.y > 0 && o.y < WORLD.h, scene + ' ' + o.kind);
  }
});
test("things rest on the place's surfaces (shelves, sills, tables, floors), not scattered in the air", () => {
  for (const scene of SCENES) {
    const s = newLevel(1, 5, 'pilot', scene);
    const surf = s.place.surfaces;
    for (const o of s.items.filter((i) => !i.floats))
      assert.ok(
        surf.some((q) => o.x >= q.x0 - 2 && o.x <= q.x1 + 2 && o.y <= q.y && o.y >= q.y - 120),
        scene + ' ' + o.kind + ' at ' + Math.round(o.x) + ',' + Math.round(o.y),
      );
  }
});
test('each room or shop has its part in the story and is cluttered with its own kinds', () => {
  const s = newLevel(1, 5, 'pilot', 'space');
  const signs = s.place.props.filter((p) => p.sign).map((p) => p.purpose);
  for (const r of ROOMS.space) assert.ok(signs.includes(r.id), r.id);
  const galley = s.items.filter((o) => o.room === 'galley' && !o.target);
  const own = galley.filter((o) => ROOMS.space[0].kinds.includes(o.kind)).length;
  assert.ok(galley.length && own / galley.length > 0.3, 'galley mostly its own kinds');
});
test('the list: plain things are one of a kind; Samantha, the robot, aliens and spacemen are hidden every level', () => {
  const g = newGame(2, 0, S({}));
  for (const o of targets(g).filter((t) => !FOLK.includes(t.kind) && !GUESTS.includes(t.kind)))
    assert.equal(g.scene.items.filter((i) => i.kind === o.kind).length, 1, o.kind);
  const rows = findList(g);
  for (const k of [...GUESTS, 'alien', 'spaceman'])
    assert.ok(
      rows.some((r) => r.kind === k),
      k,
    );
  assert.ok(rows[0].guest && rows[1].guest, 'the guests head the list');
  const sea = findList(newGame(2, 0, S({ scene: 'sea' })));
  assert.ok(
    sea.some((r) => r.kind === 'diver') && !sea.some((r) => r.kind === 'spaceman'),
    'divers swim in the deep sea',
  );
});
test("the mission's choices: clutter packs the shelves and the distractions, jokes off keeps the crew polite", () => {
  const calm = newGame(1, 0, S({ clutter: 'calm' }));
  const packed = newGame(1, 0, S({ clutter: 'packed' }));
  assert.ok(
    packed.scene.items.length > calm.scene.items.length && packed.distractions.length > calm.distractions.length,
  );
  assert.equal(settingsFor({ levels: 99 }).levels, 5);
  assert.equal(settingsFor({ levels: '8' }).levels, 8);
  assert.equal(settingsFor({ jokes: 'false' }).jokes, false);
  assert.ok(
    ['Hello!', 'Busy, busy!', 'Good luck finding everything.', 'Hi there.'].includes(
      crewLine(calm.crew[0], 0, 'space', false),
    ),
  );
});
test('no other thing covers the middle of a thing to find', () => {
  const s = newLevel(3, 7, 'commander', 'space');
  for (const t of s.items.filter((o) => o.target && !o.floats))
    for (const d of s.items.filter((o) => !o.target))
      assert.ok(Math.hypot(t.x - d.x, t.y - d.y) >= t.r * 0.75 + d.r * (t.kind === 'alien' ? 0.55 : 1) - 1e-9, t.kind);
});
test('a click on a thing to find scores 100 and crosses it off; clicking it again is a miss', () => {
  const g = newGame(1, 0, S({}));
  const t = targets(g)[0];
  assert.equal(click(g, t.x, t.y).kind, 'found');
  assert.equal(g.score, 100);
  assert.equal(click(g, t.x, t.y).kind, 'miss');
  assert.equal(g.score, 90);
  assert.equal(click(newGame(1, 0, S({})), -500, -500).kind, 'miss');
});
test('finding everything clears the level with a time bonus, then nothing more counts', () => {
  const g = newGame(1, 0, S({}));
  tick(g, 100);
  let r;
  for (const t of targets(g)) r = click(g, t.x, t.y);
  assert.equal(r.kind, 'cleared');
  assert.equal(r.bonus, 1000);
  assert.equal(click(g, 0, 0).kind, 'over');
  tick(g, 50);
  assert.equal(g.seconds, 100);
});
test('hints point at something left, cost 50 and run out; stars drop with hints and misses', () => {
  const g = newGame(1, 500, S({}));
  assert.equal(stars(g), 3);
  for (let i = 0; i < HINTS_PER_LEVEL; i++) {
    const o = hint(g);
    assert.ok(o && o.target && !g.found.includes(o.id));
  }
  assert.equal(hint(g), null);
  assert.equal(g.score, 500 - 50 * HINTS_PER_LEVEL);
  assert.equal(stars(g), 2);
  g.misses = 9;
  assert.equal(stars(g), 1);
});
test('difficulty and level change how much there is to find', () => {
  assert.ok(sizeFor(1, 'commander').targets > sizeFor(1, 'cadet').targets);
  assert.ok(sizeFor(5, 'pilot').targets > sizeFor(1, 'pilot').targets);
  assert.equal(sizeFor(50, 'commander').targets, 22);
  assert.ok(newLevel(1, 3, 'commander', 'space').items.length > newLevel(1, 3, 'cadet', 'space').items.length);
});
test('every crew member has a job at a spot in the scene, and walkers stay on their stretch', () => {
  for (const scene of SCENES) {
    const g = newGame(1, 0, S({ scene }));
    assert.ok(g.crew.length >= 12, scene);
    for (const c of g.crew) {
      assert.ok(JOBS.includes(c.job), c.job);
      for (const t of [0, 3.3, 47]) {
        const at = crewAt(c, t);
        assert.ok(at.x >= Math.min(c.from, c.x) - 1 && at.x <= Math.max(c.to, c.x) + 1);
      }
    }
  }
  const g = newGame(1, 0, S({}));
  const c = g.crew[0];
  const at = crewAt(c, 2);
  assert.equal(crewHit(g.crew, at.x, at.y - 10, 2), c);
});
test('distractions are busy but never on the list', () => {
  const g = newGame(1, 0, S({}));
  assert.ok(g.distractions.length > 10);
  assert.deepEqual(distractionsFor(g.settings.seed + 1, g.scene.place), g.distractions);
});
test("the music: same name and mood same tune; every lead note is in the mood's scale", () => {
  assert.deepEqual(song(42, 'chill'), song(42, 'chill'));
  assert.notDeepEqual(song(42, 'chill'), song(43, 'chill'));
  for (const mood of ['chill', 'upbeat', 'spooky']) {
    const s = song(7, mood);
    assert.ok(s.bpm >= 72 && s.bpm <= 132);
    for (const n of s.lead.filter((x) => x != null))
      assert.ok(s.scale.includes((((n - s.root) % 12) + 12) % 12), mood + ' ' + n);
  }
  assert.equal(noteIn(60, [0, 2, 4, 5, 7, 9, 11], 7), 72);
});

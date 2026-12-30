// Flow: Control simulation inputs and compare recorded behavior across runs.
// Works with: the harness runner and its project configuration.
// harness/bin/sim-fingerprint.mjs - A GAME'S RULES REPLAY FROM A SEED AND A TAPE, AND A CHANGE MEANT TO KEEP PLAY KEEPS
// ITS FINGERPRINT (rule T-41).
//
// A game whose rules read the wall clock and an unseeded random cannot be checked: the same moves give another game
// each run, a bug seen once cannot be seen again, and a refactor meant to change nothing cannot be proven to. Three
// small pieces make it checkable, page or Node alike:
//
//   1. THE SEEDED WORLD. `PAGE_DETERMINISM`, put on the page before any game file runs, replaces Math.random with a
//      seeded generator and makes Date.now and performance.now a clock that moves only when the check steps it
//      (`window.__harnessSim.advance(ms)`). An engine that times its tweens by Date.now (Phaser 3.70 does) then runs on
//      the step clock too; on the wall clock its waits never end between steps. Step the engine yourself (Phaser:
//      game.headlessStep(t, delta)) with a fixed delta: a game's outcome can depend on the frame step.
//   2. THE TAPE. `tape(seed)` records each player move with the step it came on; `replay(tape, rules)` plays it again
//      on the rules alone ({ start(seed), move(state, move), step(state) }), and says where the rules broke with their
//      own stack, or that they ran clean (so the fault is in the drawing). A page error report carries the tape.
//   3. THE FINGERPRINT. `fingerprint()` folds the lines that decide the game (every unit's place, health, timers,
//      rounded) into one FNV-1a digest. `judgeGoldens(runs, goldens)` passes only when each seed ran twice to the same
//      digest (else the run is not deterministic, which is the first fault) and that digest is the saved one. Saving a
//      new golden is for a change meant to change play, with its reason written down, never to turn a red green.
//
//   import { PAGE_DETERMINISM, tape, replay, fingerprint, judgeGoldens, mulberry32 } from './sim-fingerprint.mjs';

/** mulberry32: a small seeded generator, the same numbers on every machine. Returns () => [0, 1). */
export function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a over a string, continuing from h (32 bits). */
export function fnv1a(text, h = 0x811c9dc5) {
  let x = h >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
  return x >>> 0;
}

/** A page script, put before any game file: a seeded Math.random and a clock that moves only by advance(ms).
 * window.__harnessSim = { reseed(n), advance(ms), now(), line(text), digest(), lines }. ?seed=N seeds it (default
 * 1). */
export const PAGE_DETERMINISM = `(function () {
  if (window.__harnessSim) return;
  var a = 1, t = 0, h = 0x811c9dc5, n = 0, origin = 1700000000000;
  // Reset the simulation generator to the supplied seed.
  function reseed(s) { a = (Number(s) >>> 0) || 1; }
  Math.random = function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  Date.now = function () { return origin + Math.floor(t); };
  if (window.performance) window.performance.now = function () { return t; };
  window.__harnessSim = {
    reseed: reseed,
    advance: function (ms) { t += Math.max(0, Number(ms) || 0); return t; },
    now: function () { return t; },
    line: function (s) { s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } h ^= 10; h = Math.imul(h, 0x01000193) >>> 0; n++; },
    digest: function () { return ('00000000' + (h >>> 0).toString(16)).slice(-8) + ':' + n; }
  };
  var q = (location.search.match(/[?&]seed=(\\d+)/) || [])[1];
  reseed(q || 1);
})();`;

/** A running fingerprint: line(text) folds one line in; digest() is "<8 hex>:<lines>". Round numbers before folding. */
export function fingerprint() {
  let h = 0x811c9dc5, n = 0;
  return {
    line(text) { h = fnv1a(String(text) + '\n', h); n++; },
    digest() { return ('00000000' + (h >>> 0).toString(16)).slice(-8) + ':' + n; },
  };
}

/** A tape: { seed, moves: [{ at, m }] }. add(at, move) records one; a tape over maxChars keeps its newest moves and
 * says
 *  how many it dropped from the front (a replay then starts mid-game and can only say so). */
export function tape(seed, { maxChars = 16000 } = {}) {
  const t = { seed, moves: [], dropped: 0 };
  return {
    data: t,
    add(at, m) {
      t.moves.push({ at, m });
      while (t.moves.length > 1 && JSON.stringify(t).length > maxChars) { t.moves.shift(); t.dropped++; }
    },
  };
}

/** Play a tape on the rules alone. rules = { start(seed) -> state, move(state, m), step(state) -> true when the game
 *  ended, at(state) -> the step number }. until: the step the page had reached. Returns { ran, ended, at, played,
 *  error, line }. A tape that dropped moves from its front cannot be replayed from the seed and says so. */
export function replay(t, rules, { until = Infinity, maxSteps = 1e6 } = {}) {
  const d = t && t.data ? t.data : t;
  if (!d || !Array.isArray(d.moves)) return { ran: false, line: 'not a tape' };
  if (d.dropped) return { ran: false, line: 'the tape dropped its first ' + d.dropped + ' move(s): it cannot be replayed from the seed' };
  let state, next = 0, steps = 0;
  try { state = rules.start(d.seed); } catch (err) { return { ran: true, ended: false, at: 0, played: 0, error: String(err && err.stack || err), line: 'the rules broke on start' }; }
  try {
    for (;;) {
      const at = rules.at(state);
      while (next < d.moves.length && d.moves[next].at <= at) rules.move(state, d.moves[next++].m);
      if (at >= until) break;
      if (rules.step(state)) { return { ran: true, ended: true, at: rules.at(state), played: next, line: 'clean: the game ended at step ' + rules.at(state) + ', ' + next + ' of ' + d.moves.length + ' moves (the rules did not break; look at the drawing)' }; }
      if (++steps > maxSteps) return { ran: true, ended: false, at: rules.at(state), played: next, line: 'stopped at ' + maxSteps + ' steps with no end' };
    }
  } catch (err) {
    return { ran: true, ended: false, at: rules.at(state), played: next, error: String(err && err.stack || err), line: 'the rules broke at step ' + rules.at(state) };
  }
  return { ran: true, ended: false, at: rules.at(state), played: next, line: 'clean: replayed to step ' + rules.at(state) + ', ' + next + ' of ' + d.moves.length + ' moves (the rules did not break; look at the drawing)' };
}

/** Judge runs against saved goldens. runs: [{ seed, digests: [d1, d2] }] (each seed run twice); goldens: { seed:
 * digest }.
 *  Returns { pass, lines }. A seed whose two runs differ is not deterministic (the first fault); one with no golden
 *  is red until a golden is saved with a reason. */
export function judgeGoldens(runs, goldens) {
  const lines = [];
  let pass = true;
  for (const r of runs || []) {
    const [a, b] = r.digests || [];
    if (!a || a !== b) { pass = false; lines.push('seed ' + r.seed + ': two runs gave ' + a + ' and ' + b + ': play is not deterministic (seed the random, step the clock)'); continue; }
    const want = goldens && goldens[r.seed];
    if (!want) { pass = false; lines.push('seed ' + r.seed + ': no saved fingerprint; save one only with the reason play changed'); continue; }
    if (want !== a) { pass = false; lines.push('seed ' + r.seed + ': fingerprint ' + a + ', saved ' + want + ': this change changed play'); continue; }
    lines.push('seed ' + r.seed + ': ' + a + ' as saved, twice');
  }
  if (!(runs || []).length) { pass = false; lines.push('no runs to judge'); }
  return { pass, lines };
}

// Flow: Accumulate game time between frames and stop at a completion or safety limit.
// Works with: the harness runner and its project configuration.
// harness/bin/game-time-wait.mjs - A CHECK OF A LIVE GAME WAITS IN THE GAME'S OWN TIME, NOT THE WALL'S (rule T-1).
//
// A game steps its world by the time between drawn frames, and an engine caps each step (Phaser at 200 ms a frame by
// default), so a loaded machine that draws 1 frame a second runs the game at a fifth of its speed or less. A check that
// waits a set number of wall seconds for "three waves" or "the dive is over" passes on a quiet machine and fails under
// load: one project paid for it in three suites and four fixes (a wave budget that saw 1 of 4 waves, a battle report
// read before the
// battle ended, a fixed 900 ms wait for a 0.7 s animation). So the budget is the game's own time, the wall clock only
// caps it (a run that cannot finish at all still ends), and a game whose time stands still is a failure that says so.
//
//   import { waitGameTime, PAGE_CLOCK } from './game-time-wait.mjs';
//   await page.evaluate(PAGE_CLOCK);                          // or read the engine's own scene time instead
//   const r = await waitGameTime(() => page.evaluate('window.__harnessGameClock'),
//     { budgetMs: 60000, wallCapMs: 240000, stallMs: 30000, until: (s) => s.wavesDone >= 3 });
//   if (r.ended !== 'done') throw new Error(r.words);
//
// read() returns a number (game milliseconds) or an object with gameMs (and frame, and anything until() looks at).
// Game time counts from the first reading; a clock that steps back (a scene restart) is carried on from where it was.
// A reading that throws counts as no progress: the stall line catches a page that stopped answering, and the words
// name the last error. Ends: 'done' (until() said so), 'budget' (the game's time ran out), 'wall' (the cap ran out),
// 'stall' (the game's time stood still for stallMs). Only 'done' is a pass when the check waits for a state.

// Recognized endings of a game clock wait.
export const ENDS = ['done', 'budget', 'wall', 'stall'];

/** A page script that keeps a game clock from drawn frames, each step capped like an engine's (stepCapMs, default
 *  200). Use it when the game has no clock of its own to read; the engine's own scene time is better when there is. */
export function pageClock(stepCapMs = 200) {
  const cap = Math.max(1, Number(stepCapMs) || 200);
  return `(function () {
  if (window.__harnessGameClock) return 'already running';
  var c = window.__harnessGameClock = { gameMs: 0, frame: 0 }, last = null;
  // Advance the wait by one game clock interval.
  function tick(t) { if (last !== null) c.gameMs += Math.min(${cap}, Math.max(0, t - last)); last = t; c.frame++; requestAnimationFrame(tick); }
  requestAnimationFrame(tick);
  return 'running';
})()`;
}
export const PAGE_CLOCK = pageClock();

const asReading = (v) => (typeof v === 'number' ? { gameMs: v } : v && typeof v === 'object' ? v : null);

/** Wait in the game's own time. Returns { ended, gameMs, frames, wallMs, fps, last, error, words }. */
export async function waitGameTime(read, opts = {}) {
  const budgetMs = Number(opts.budgetMs);
  if (!(budgetMs > 0)) throw new Error('waitGameTime: budgetMs (the game time to allow) is required');
  const wallCapMs = Number(opts.wallCapMs) > 0 ? Number(opts.wallCapMs) : budgetMs * 4;
  const stallMs = Number(opts.stallMs) > 0 ? Number(opts.stallMs) : 30000;
  const everyMs = Number(opts.everyMs) > 0 ? Number(opts.everyMs) : 250;
  const until = typeof opts.until === 'function' ? opts.until : null;
  const now = opts.now || Date.now;
  const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const t0 = now();
  let base = null, raw = null, gameMs = 0, frame0 = null, frameNow = null, movedAt = t0, last = null, error = null, ended = null;
  for (;;) {
    let s = null;
    try { s = asReading(await read()); error = null; } catch (err) { error = String((err && err.message) || err).split('\n')[0]; }
    const t = now();
    if (s && Number.isFinite(Number(s.gameMs))) {
      const g = Number(s.gameMs);
      if (base === null) base = g;
      else if (g < raw) base = g - gameMs;          // the clock stepped back: carry on from where it was
      raw = g;
      const next = g - base;
      if (next > gameMs) { gameMs = next; movedAt = t; }
      if (Number.isFinite(Number(s.frame))) { if (frame0 === null) frame0 = Number(s.frame); frameNow = Number(s.frame); }
      last = s;
      if (until && until(s)) { ended = 'done'; break; }
    }
    if (gameMs >= budgetMs) { ended = 'budget'; break; }
    if (t - t0 >= wallCapMs) { ended = 'wall'; break; }
    if (t - movedAt >= stallMs) { ended = 'stall'; break; }
    await sleep(everyMs);
  }
  const wallMs = now() - t0;
  const frames = frame0 === null ? null : frameNow - frame0;
  const fps = frames === null || wallMs <= 0 ? null : frames / (wallMs / 1000);
  const clock = `${Math.round(gameMs / 1000)} s of game time of ${Math.round(budgetMs / 1000)} in ${Math.round(wallMs / 1000)} s on the wall` +
    (frames === null ? '' : `, ${frames} frames (${fps.toFixed(1)} fps)`);
  const why = {
    done: `reached: ${clock}`,
    budget: until ? `the game's time ran out before the state came: ${clock}` : `the game's time ran its budget: ${clock}`,
    wall: `the wall cap of ${Math.round(wallCapMs / 1000)} s ran out: ${clock}`,
    stall: `the game's time stood still for ${Math.round(stallMs / 1000)} s: ${clock}${error ? ` (last reading failed: ${error})` : ''}`,
  }[ended];
  return { ended, gameMs, frames, wallMs, fps, last, error, words: why };
}

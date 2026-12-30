// Flow: Exercise playtest behavior with controlled cases and report each assertion.
// Works with: ../playtest/contract.mjs, ../playtest/picker.mjs, ../playtest/runtime.mjs.
// harness/selftest/playtest.mjs - the play tester's parts with no browser (harness/playtest/): the picker repeats a run
// exactly from its seed and stops repeating a move that keeps failing, the runtime walks a plan on a made-up game,
// samples the game's numbers once a second (only names and finite numbers) and ends when the plan is done, and the
// report carries the numbers. The browser itself is proved by `node harness/playtest/play.mjs selftest` (Playwright).
import { Harness, Option, Step, Status, Result } from '../playtest/contract.mjs';
import { createPicker } from '../playtest/picker.mjs';
import { play, metricsOf } from '../playtest/runtime.mjs';
import { buildReport } from '../playtest/report.mjs';

class Shop extends Harness {
  constructor() {
    super();
    this.kind = 'goal';
    this.tickHz = 10;
    this.stallSeconds = 0;
    this.plan = [new Step({ name: 'earn_three', done: (o) => o.coins >= 3 }), new Step({ name: 'buy_hat', done: (o) => o.hat })];
  }
  async observe(game) { return { screen: 'shop', coins: game.coins, hat: game.hat }; }
  options(obs) {
    const press = (name, act) => new Option({ name, run: async function* (game) { yield; return act(game) ? Result.ok('done') : Result.fail('nothing happened'); } });
    return [press('earn', (g) => { g.coins++; return true; }), press('broken', () => false), press('buy', (g) => { if (g.coins < 3) return false; g.coins -= 3; g.hat = true; return true; })];
  }
  metrics(obs) { return { coins: obs.coins, hat: obs.hat, '<b>': 1, words: 'x', nan: NaN }; }
}

// Exercise playtest behavior against controlled fixture data.
export async function playtestSelftest(check) {
  console.log('\nThe play tester (no browser)');
  const offered = ['a', 'b', 'c'].map((n) => new Option({ name: n, run: async function* () {} }));
  const p1 = createPicker({ seed: 's', explore: 0.3 }), p2 = createPicker({ seed: 's', explore: 0.3 });
  const picks = (p) => Array.from({ length: 20 }, () => { const c = p.choose({ situation: 'x', offered }); p.learn('x', c.pick.name, c.pick.name === 'b'); return c.pick.name; }).join('');
  check('the picker repeats a run exactly from its seed', picks(p1) === picks(p2));
  const p3 = createPicker({ seed: 't', explore: 0 });
  const recent = [1, 2, 3].map(() => ({ name: 'a', situation: 'x', ok: false }));
  check('  and stops repeating a move that keeps failing', p3.score('x', offered[0], recent) < p3.score('x', offered[1], recent));

  let now = 0;
  const game = { coins: 0, hat: false };
  const events = [];
  const lives = [];
  const out = await play({ game, harness: new Shop(), picker: createPicker({ seed: 'shop', explore: 0 }), seconds: 120, trace: (e) => events.push(e), clock: () => now, sleep: async (ms) => { now += ms; }, live: (s) => lives.push(s) });
  check('the runtime walks the plan to its end', out.end === 'done' && out.plan.done.join() === 'earn_three,buy_hat' && game.hat === true);
  check('  learns which moves did nothing', out.moves.broken === undefined || out.moves.broken.worked === 0);
  check('  samples the game\'s numbers once a second, names and finite numbers only (a true is 1)', out.series.length >= 1 && out.series.every((p) => Object.keys(p.m).every((k) => k === 'coins' || k === 'hat')) && lives.length === out.series.length);
  check('  metrics from a harness that throws are none, not a failed run', JSON.stringify(metricsOf({ metrics() { throw new Error('x'); } }, {})) === '{}');
  const report = buildReport({ runId: 'r', game: 'shop', path: '/', kind: 'goal', size: { id: 'phone', label: 'A phone' }, side: 'guest', started: '2026-01-01T00:00:00Z', out, harness: null, problems: [], shots: [], known: [] });
  check('the report: achieved, exit 0, with the numbers and each move\'s time', report.verdict === 'achieved' && report.exit === 0 && report.stats.metrics.includes('coins') && report.moves.every((m) => typeof m.ms === 'number'));
  check('  a run that never started says it could not run (exit 1)', buildReport({ runId: 'r', game: 'shop', path: '/', kind: 'explore', size: { id: 'p', label: 'p' }, side: 'guest', started: '', out: { end: 'error', note: 'x', moves: {}, plan: { done: [], at: null }, series: [] }, harness: null, problems: [], shots: [], known: [] }).exit === 1);
}

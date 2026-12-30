// Flow: Choose actions, observe the game response and record outcomes until the run ends.
// Works with: ./contract.mjs.
// harness/playtest/runtime.mjs - PLAYS A HARNESS: the tick loop, the picker's choices, the moves' steps and the trace.
// One runtime plays every game; what differs per game is the harness (contract.mjs). The loop's shape follows
// Autopilot's runtime (autopilot/runtime.py, Apache License 2.0, NOTICE.md here); this code is ours and asks no model.
//
//   const out = await play({ game, harness, picker, seconds: 120, trace })
//
// Every tick: observe, move the plan along (a step whose done(obs) is true stays done), read the status (the run ends
// when it is not running), and at a decision point ask the picker. Decision points: nothing is running, the
// running move finished, the moves on offer changed, and every 1/tempo seconds while one runs (tempo 0: never
// mid-move).
// The running move's executor then takes one step. When a move ends, what it did is told to the picker, which learns.
//
// HOW A MOVE'S OUTCOME IS READ: its effect(before, after) when it has one (true, false, or null: cannot tell); else
// what
// its executor returned (a Result's ok, or false); else null. A move stopped for a better one counts as "cannot tell".
// A move that throws or runs past its maxSeconds did not work.
//
// HOW A RUN ENDS (`end`): done or failed (the harness's status, or the whole plan done), stalled (no step done and no
// move worked for stallSeconds, or one step took stepSeconds), timeout (the run's seconds are up), stopped (stop()
// said so), or error (observe failed ERROR_RUN times in a row).
//
// THE NUMBERS (the play tester's stats screen): once a second the runtime samples the harness's metrics(obs) (the
// project's balancing numbers, up to MAX_METRICS finite numbers) and its own counts (screens, moves, worked) into
// `series`, at most MAX_POINTS points (past that every other point is dropped, so a long run keeps its whole shape).
// live(snapshot), when given, is called with each sample: the command line writes it to the run's live.json.
import { Result, Status } from './contract.mjs';

// Error streak that stops a run.
const ERROR_RUN = 10;
// Observation period following a game action.
const OBSERVE_MS = 10000;
// History window for recently attempted actions.
const RECENT = 12;
// Limit on distinct measurements per run.
const MAX_METRICS = 12;
// Sample limit for each recorded metric.
const MAX_POINTS = 1200;

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Bound the time spent waiting for a game action.
function within(promise, ms, what) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(what + ' took longer than ' + ms + ' ms')), ms); }),
  ]);
}

const said = (err) => String((err && err.message) || err).split('\n')[0].slice(0, 240);

/** The outcome of a finished move: true, false or null (see HOW A MOVE'S OUTCOME IS READ). */
export function outcomeOf(option, result, before, after) {
  if (typeof option.effect === 'function') {
    try {
      const v = option.effect(before, after);
      if (v === true || v === false) return v;
      if (v === null || v === undefined) return result instanceof Result && !result.ok ? false : null;
    } catch (err) { return null; }
  }
  if (result === false) return false;
  if (result instanceof Result) return result.ok;
  return null;
}

/** A harness's metrics(obs) made safe for the report: up to MAX_METRICS finite numbers under short names. */
export function metricsOf(harness, obs) {
  if (typeof harness.metrics !== 'function') return {};
  let m = null;
  try { m = harness.metrics(obs); } catch (err) { return {}; }
  const out = {};
  if (!m || typeof m !== 'object') return out;
  for (const [k, v] of Object.entries(m)) {
    if (Object.keys(out).length >= MAX_METRICS) break;
    const n = typeof v === 'boolean' ? Number(v) : Number(v);
    if (/^[A-Za-z][A-Za-z0-9 _-]{0,31}$/.test(k) && Number.isFinite(n)) out[k] = Math.round(n * 1000) / 1000;
  }
  return out;
}

/**
 * Plays one episode. game: the engine's game object (browser.mjs), handed to the harness untouched. picker: picker.mjs.
 * seconds: the run's limit. trace(event): each event, for trace.jsonl. clock and sleep: for the checks' simulated game.
 * stop(): true to stop at the next tick. Returns the episode's record (see the end of this function).
 */
export async function play({ game, harness, picker, seconds = 120, trace = () => {}, clock = () => Date.now(), sleep = realSleep, stop = () => false, live = null }) {
  const t0 = clock();
  const now = () => clock() - t0;
  const plan = Array.isArray(harness.plan) ? harness.plan : [];
  const done = new Set();
  const moves = {};
  const recent = [];
  let running = null, lastDecision = -Infinity, lastOffered = '', lastProgress = 0, stepStart = 0, errors = 0;
  let decisions = 0, ticks = 0, obs = {}, lastSample = -Infinity;
  let series = [];
  let end = null, note = '', evidence = {};

  const tally = (name) => moves[name] || (moves[name] = { tried: 0, worked: 0, failed: 0, unknown: 0, ms: 0, why: [] });

  // Finalize the current observation and release pending work.
  async function finish(r, after, result, why) {
    // stopped for a better move: cannot tell; threw or ran too long (result false with a why): did not work
    const ok = why === 'replaced' ? null : result === false && why ? false : outcomeOf(r.option, result, r.before, after);
    const ms = now() - r.t;
    picker.learn(r.situation, r.option.name, ok);
    const m = tally(r.option.name);
    m.tried++; m.ms += ms;
    if (ok === true) m.worked++; else if (ok === false) m.failed++; else m.unknown++;
    const words = why || (result instanceof Result ? result.why : '');
    if (ok === false && words && m.why.length < 3 && !m.why.includes(words)) m.why.push(words);
    recent.push({ name: r.option.name, situation: r.situation, ok });
    if (recent.length > RECENT) recent.shift();
    if (ok === true) lastProgress = now();
    trace({ t: now(), kind: 'move', name: r.option.name, situation: r.situation, ok, why: words || null, ms });
    running = null;
  }

  try {
    await harness.setup(game);
    trace({ t: 0, kind: 'start', goal: harness.goal || '', kindOfRun: harness.kind, plan: plan.map((s) => s.name) });
    for (;;) {
      if (stop()) { end = 'stopped'; note = 'stopped by request'; break; }
      if (now() >= seconds * 1000) { end = 'timeout'; note = 'the run\'s ' + seconds + ' seconds were up'; break; }
      ticks++;
      try { obs = await within(harness.observe(game), OBSERVE_MS, 'observe'); errors = 0; } catch (err) {
        errors++;
        trace({ t: now(), kind: 'error', where: 'observe', error: said(err) });
        if (errors >= ERROR_RUN) { end = 'error'; note = 'the game could not be read ' + ERROR_RUN + ' times in a row: ' + said(err); break; }
        await sleep(1000 / harness.tickHz);
        continue;
      }
      // the plan first, so a status that ends the run on this tick still finds its steps recorded
      for (const step of plan) {
        if (done.has(step.name)) continue;
        let ok = false;
        try { ok = !!step.done(obs); } catch (err) { ok = false; }
        if (!ok) break;
        done.add(step.name); lastProgress = now(); stepStart = now();
        trace({ t: now(), kind: 'step', name: step.name });
      }
      if (now() - lastSample >= 1000) {
        lastSample = now();
        const all = Object.values(moves);
        const own = { screens: harness.screens && typeof harness.screens.size === 'number' ? harness.screens.size : 0, moves: all.reduce((t, m) => t + m.tried, 0), worked: all.reduce((t, m) => t + m.worked, 0) };
        const point = { t: Math.round(now() / 100) / 10, own, m: metricsOf(harness, obs) };
        series.push(point);
        if (series.length > MAX_POINTS) series = series.filter((p, i) => i % 2 === 0 || i === series.length - 1);
        if (live) { try { live({ point, ticks, decisions, plan: { done: [...done], at: (plan.find((st) => !done.has(st.name)) || {}).name || null }, seconds }); } catch (err) { /* the run goes on */ } }
      }
      const status = harness.status(obs) || new Status();
      if (status.over) { end = status.state; note = status.note; evidence = status.evidence || {}; break; }
      const current = plan.find((s) => !done.has(s.name)) || null;
      if (plan.length && !current) { end = 'done'; note = 'every step of the plan is done'; break; }
      if (harness.stallSeconds > 0 && now() - lastProgress > harness.stallSeconds * 1000) {
        end = 'stalled'; note = 'nothing worked for ' + harness.stallSeconds + ' seconds' + (current ? ' at step ' + current.name : ''); break;
      }
      if (current && harness.stepSeconds > 0 && now() - stepStart > harness.stepSeconds * 1000) {
        end = 'stalled'; note = 'step ' + current.name + ' took more than ' + harness.stepSeconds + ' seconds'; break;
      }

      let legal = [];
      try { legal = harness.options(obs) || []; } catch (err) { trace({ t: now(), kind: 'error', where: 'options', error: said(err) }); }
      let offered = legal;
      if (current && current.options) {
        offered = legal.filter((o) => o.urgent || current.options.includes(o.name));
        if (!offered.length && legal.length) { offered = legal; trace({ t: now(), kind: 'note', what: 'none of step ' + current.name + '\'s moves is legal: every legal move offered' }); }
      }
      const situation = harness.situation(obs);
      const key = offered.map((o) => o.name).join(',');
      // a running move that is no longer on offer (its own press changed the screen) runs on until its executor
      // returns: it is never stopped for that, or a move that worked would be filed as "cannot tell"
      const stillOffered = !running || offered.some((o) => o.name === running.option.name);
      const due = !running || (stillOffered && (key !== lastOffered || (harness.tempo > 0 && now() - lastDecision >= 1000 / harness.tempo)));
      if (due && offered.length) {
        const choice = picker.choose({ situation, offered, running: running && running.option, recent, margin: harness.switchMargin });
        decisions++; lastDecision = now(); lastOffered = key;
        if (choice.pick && (!running || choice.pick.name !== running.option.name)) {
          if (running) await finish(running, obs, null, 'replaced');
          let gen = null;
          try { gen = choice.pick.run(game, obs); } catch (err) { gen = null; trace({ t: now(), kind: 'error', where: choice.pick.name, error: said(err) }); }
          if (gen && typeof gen.next === 'function') {
            running = { option: choice.pick, gen, before: obs, situation, t: now() };
            trace({ t: now(), kind: 'pick', name: choice.pick.name, situation, why: choice.why });
          }
        }
      }

      if (running) {
        const r = running;
        if (now() - r.t > r.option.maxSeconds * 1000) {
          try { await r.gen.return(undefined); } catch (err) { /* already over */ }
          await finish(r, obs, false, 'ran past its ' + r.option.maxSeconds + ' seconds');
        } else {
          let step;
          try { step = await within(r.gen.next(), r.option.maxSeconds * 1000, r.option.name); } catch (err) {
            await finish(r, obs, false, 'it failed: ' + said(err));
            step = null;
          }
          if (step && step.done) {
            let after = obs;
            try { after = await within(harness.observe(game), OBSERVE_MS, 'observe'); obs = after; } catch (err) { /* the next tick reads again */ }
            await finish(r, after, step.value, null);
          }
        }
      }
      await sleep(1000 / harness.tickHz);
    }
  } catch (err) {
    end = 'error'; note = 'the harness failed: ' + said(err);
    trace({ t: now(), kind: 'error', where: 'harness', error: said(err) });
  } finally {
    if (running) { try { await running.gen.return(undefined); } catch (err) { /* over */ } }
    try { await harness.teardown(game); } catch (err) { trace({ t: now(), kind: 'error', where: 'teardown', error: said(err) }); }
  }
  trace({ t: now(), kind: 'end', end, note });
  return {
    end, note, evidence,
    seconds: Math.round(now() / 100) / 10,
    ticks, decisions,
    plan: { done: plan.filter((s) => done.has(s.name)).map((s) => s.name), at: (plan.find((s) => !done.has(s.name)) || {}).name || null },
    moves,
    facts: harness.facts(obs),
    series,
  };
}

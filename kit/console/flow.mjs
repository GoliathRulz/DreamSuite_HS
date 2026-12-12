// harness/console/flow.mjs - THE FLOW LOG: the harness measures its own checks and corrects what it safely can, and
// writes down each correction and whether it helped (LESSONS.md P-42; the owner, 2026-12-12: "The platform MUST be
// able to self measure and self correct for bad checks; flaky checks and other issues in the flow ... track this on a
// production log and dashboard").
//
// WHAT IT FINDS, from the book's runs and nothing else (a pure function of the runs and the clock, like book.mjs):
//   flaky       a suite that passed and failed on the same code (git tree) with the same tools (T-12); a red whose tail
//               names a missing tool is the machine's and never counts here (it is a `machine` record instead)
//   escape      a bad check: a change whose precheck was green on a commit, then its gate failed a suite on that same
//               commit (the precheck passed it, or never picked it)
//   main-red    the default branch's gate failed
//   quiet       a run still "running" 3 hours after it started (its machine stopped or its last step never sent)
//   machine     a suite red on one machine because a tool is missing there ("[missing tool]")
//
// WHAT IT DOES ON ITS OWN, and only this: every correction makes the checks STRICTER or keeps them as they are.
//   flaky       the suite stays in every run and its red still blocks; the green receipt asks for a pass under load
//               (P-36). The record is watched: FIXED once the suite passed CLEAN_RUNS times on CLEAN_TREES different
//               trees with no flip since, REOPENED when it flips again.
//   escape      TIGHTEN: every precheck runs that suite for FORCE_DAYS (bin/precheck.mjs reads `force` from the
//               console), so the precheck cannot pass it by leaving it out again. FIXED when the time runs out with no
//               new escape of that suite; a new escape starts it again.
//   main-red    nothing deploys until the default branch passes again; FIXED at its next green gate.
//   quiet       counted as stopped, never as a pass; FIXED once a later run on the same commit finished.
//   machine     kept off the flaky list; FIXED once that machine passes the suite.
// NEVER ON ITS OWN: skipping, switching off, quarantining or loosening a check (a longer timeout, a lower bar, a suite
// left out). That is the owner's call, asked for with what it would cost (the owner, 2026-12-12: "Loosen I agree
// requires approval. Security is always important and a priority as well."). `ACTIONS` lists every action this file
// can take; the selftest fails if one of them loosens.
//
// MEASURED: each record carries the suite's failure share in its last MEASURE_RUNS finished runs before it opened,
// and in the runs since (since its last flip, for a flaky suite), so the log says whether the correction helped.
const DAY_MS = 86400000;
export const LOOK_DAYS = 30;          // a record opens for what happened in the last 30 days (the flaky list's window)
export const KEEP_DAYS = 90;          // a closed record stays on the log 90 days after it closed
export const CLEAN_RUNS = 10;         // passes, since the last flip, that clear a flaky suite
export const CLEAN_TREES = 3;         // on at least this many different trees
export const FORCE_DAYS = 14;         // an escaped suite runs in every precheck this long after its last escape
export const QUIET_MS = 3 * 60 * 60 * 1000;
export const MEASURE_RUNS = 20;
export const MAX_RECORDS = 300;
export const KINDS = ['flaky', 'escape', 'main-red', 'quiet', 'machine'];
export const STATES = ['open', 'tightened', 'fixed', 'reopened'];
// Every action the log can record. `loosens` is false for each; the selftest holds it.
export const ACTIONS = {
  found: { loosens: false, words: 'found' },
  'kept-strict': { loosens: false, words: 'kept every check as strict as it was' },
  tighten: { loosens: false, words: 'made the precheck run it every time' },
  hold: { loosens: false, words: 'held deploys until the default branch passes' },
  'count-stopped': { loosens: false, words: 'counted the run as stopped, never as a pass' },
  'machine-fault': { loosens: false, words: 'kept a machine fault off the flaky list' },
  watch: { loosens: false, words: 'watching the next runs' },
  fixed: { loosens: false, words: 'fixed: the next runs stayed clean' },
  reopened: { loosens: false, words: 'reopened: it happened again' },
};
const MISSING_TOOL = /\[missing tool\]/;

const ms = (iso) => Date.parse(iso);
const iso = (t) => new Date(t).toISOString();
const done = (r) => r.result === 'pass' || r.result === 'fail';
const machineFault = (x) => x.r === 'fail' && Array.isArray(x.tail) && x.tail.some((l) => MISSING_TOOL.test(String(l)));
const tools = (r) => { const w = r.where || {}; return (w.node || '') + ' ' + (w.chrome || ''); };
const isMainGate = (r, branch) => r.kind === 'gate' && r.git && r.git.branch === branch && !(r.github && r.github.event === 'pull_request');
const pct = (fails, n) => (n ? Math.round((fails / n) * 1000) / 10 : null);

/** A suite's failure share in `outcomes` (each { at, r }), as { runs, fails, percent }. */
function share(outcomes) {
  const fails = outcomes.filter((o) => o.r === 'fail').length;
  return { runs: outcomes.length, fails, percent: pct(fails, outcomes.length) };
}

/** Every finished outcome of each suite, oldest first: { at, r, tree, tools, place, machine, run }. */
function outcomesBySuite(runs) {
  const by = new Map();
  for (const r of runs) {
    if (!done(r) || !r.git) continue;
    for (const x of r.suites || []) {
      if (x.r !== 'pass' && x.r !== 'fail') continue;
      if (!by.has(x.s)) by.set(x.s, []);
      by.get(x.s).push({ at: ms(r.started), r: x.r, tree: r.git.tree || null, tools: tools(r), place: r.place, machine: (r.where && r.where.machine) || '', run: r.id, fault: machineFault(x) });
    }
  }
  for (const list of by.values()) list.sort((a, b) => a.at - b.at);
  return by;
}

function measure(rec, list) {
  const before = list.filter((o) => o.at < rec.opened && !o.fault).slice(-MEASURE_RUNS);
  // after: the runs since the last flip for a flaky suite (the runs that cleared it), else since it opened
  const from = rec.lastFlip != null ? rec.lastFlip : rec.opened;
  const after = list.filter((o) => o.at > from && !o.fault).slice(0, MEASURE_RUNS);
  const b = share(before), a = share(after);
  rec.before = b; rec.after = a;
  rec.helped = rec.state === 'fixed' && a.runs ? (b.percent == null ? a.fails === 0 : a.percent < b.percent) : null;
}

/** THE FLAKY RECORDS: an episode opens at a flip, closes after CLEAN_RUNS passes on CLEAN_TREES trees, reopens on a flip. */
function flakyRecords(bySuite, t) {
  const out = [];
  for (const [s, list] of bySuite) {
    // a flip: the moment a tree + tools pair first holds both a pass and a fail of this suite
    const seen = new Map(); const flips = [];
    for (const o of list) {
      if (o.fault || !o.tree) continue;
      const k = o.tree + ' ' + o.tools;
      const v = seen.get(k) || { pass: false, fail: false, flipped: false };
      v[o.r] = true;
      if (v.pass && v.fail && !v.flipped) { v.flipped = true; flips.push(o); }
      seen.set(k, v);
    }
    if (!flips.length) continue;
    let rec = null;
    const close = (r, upTo) => {
      // clean passes after the last flip, up to `upTo` (the next flip, or now)
      const after = list.filter((o) => o.at > r.lastFlip && o.at < upTo && !o.fault);
      let passes = 0; const trees = new Set(); let at = null;
      for (const o of after) {
        if (o.r !== 'pass') continue;
        passes++; trees.add(o.tree);
        if (passes >= CLEAN_RUNS && trees.size >= CLEAN_TREES) { at = o.at; break; }
      }
      r.clean = { passes: Math.min(passes, CLEAN_RUNS), trees: trees.size };
      if (at != null) {
        r.state = 'fixed'; r.closed = at;
        r.actions.push({ at: iso(at), did: 'fixed', note: CLEAN_RUNS + ' passes on ' + trees.size + ' trees since the last flip, none flipped' });
      } else if (r.actions[r.actions.length - 1].did !== 'watch') {
        r.actions.push({ at: iso(r.lastFlip), did: 'watch', note: 'it clears after ' + CLEAN_RUNS + ' passes on ' + CLEAN_TREES + ' different trees with no flip' });
      }
    };
    for (let i = 0; i < flips.length; i++) {
      const f = flips[i];
      const next = i + 1 < flips.length ? flips[i + 1].at : Infinity;
      if (!rec) {
        rec = { id: 'flaky ' + s, kind: 'flaky', suite: s, opened: f.at, lastFlip: f.at, flips: 1, reopens: 0, state: 'open', closed: null,
          actions: [
            { at: iso(f.at), did: 'found', note: 'passed and failed on the same code (tree ' + String(f.tree).slice(0, 10) + ') with the same tools' },
            { at: iso(f.at), did: 'kept-strict', note: 'it still runs and its red still blocks; a label needs a pass under load (P-36)' },
          ] };
      } else if (rec.state === 'fixed') {
        rec.state = 'reopened'; rec.reopens++; rec.flips++; rec.lastFlip = f.at; rec.closed = null;
        rec.actions.push({ at: iso(f.at), did: 'reopened', note: 'flipped again on tree ' + String(f.tree).slice(0, 10) });
      } else { rec.flips++; rec.lastFlip = f.at; }
      close(rec, Math.min(next, t + 1));
    }
    measure(rec, list);
    out.push(rec);
  }
  return out;
}

/** THE ESCAPES (bad checks): a precheck green on a commit, then a gate on that commit failed a suite. */
function escapeRecords(runs, bySuite, t) {
  const pre = new Map();
  for (const r of runs) if (r.kind === 'precheck' && done(r) && r.git) {
    if (!pre.has(r.git.commit)) pre.set(r.git.commit, []);
    pre.get(r.git.commit).push(r);
  }
  const events = new Map();
  for (const g of runs) {
    if (g.kind !== 'gate' || g.result !== 'fail' || !g.git) continue;
    const ps = (pre.get(g.git.commit) || []).filter((p) => p.started < g.started);
    if (!ps.length || !ps.some((p) => p.result === 'pass')) continue;
    const green = ps.filter((p) => p.result === 'pass');
    for (const x of g.suites || []) {
      if (x.r !== 'fail' || machineFault(x)) continue;
      const failedHere = ps.some((p) => (p.suites || []).some((y) => y.s === x.s && y.r === 'fail'));
      if (failedHere) continue;
      const how = green.some((p) => (p.suites || []).some((y) => y.s === x.s && (y.r === 'pass' || y.r === 'kept'))) ? 'passed it' : 'never picked it';
      if (!events.has(x.s)) events.set(x.s, []);
      events.get(x.s).push({ at: ms(g.started), pr: g.git.pr || null, how, run: g.id });
    }
  }
  const out = [];
  for (const [s, evs] of events) {
    evs.sort((a, b) => a.at - b.at);
    const last = evs[evs.length - 1];
    if (last.at < t - LOOK_DAYS * DAY_MS) continue;
    const rec = { id: 'escape ' + s, kind: 'escape', suite: s, opened: evs[0].at, escapes: evs.length, state: 'tightened', closed: null, reopens: 0, actions: [] };
    let until = 0;
    for (const e of evs) {
      if (until && e.at > until) {
        rec.reopens++;
        rec.actions.push({ at: iso(e.at), did: 'reopened', note: 'escaped again after the precheck stopped forcing it' });
      }
      rec.actions.push({ at: iso(e.at), did: 'found', note: (e.pr ? '#' + e.pr + ': ' : '') + 'the precheck ' + e.how + ' and the gate failed it on the same commit' });
      rec.actions.push({ at: iso(e.at), did: 'tighten', note: 'every precheck runs it until ' + iso(e.at + FORCE_DAYS * DAY_MS).slice(0, 10) });
      until = e.at + FORCE_DAYS * DAY_MS;
    }
    rec.until = iso(until);
    if (until <= t) { rec.state = 'fixed'; rec.closed = until; rec.actions.push({ at: iso(until), did: 'fixed', note: FORCE_DAYS + ' days with no new escape' }); }
    measure(rec, bySuite.get(s) || []);
    out.push(rec);
  }
  return out;
}

/** THE DEFAULT BRANCH'S REDS, THE QUIET RUNS AND THE MACHINE FAULTS. */
function otherRecords(runs, bySuite, t, branch) {
  const out = [];
  const asc = runs.filter((r) => r.git && r.started).slice().sort((a, b) => ms(a.started) - ms(b.started));
  const mains = asc.filter((r) => isMainGate(r, branch) && done(r));
  let open = null;
  for (const r of mains) {
    if (r.result === 'fail' && !open) {
      open = { id: 'main-red ' + r.id, kind: 'main-red', suite: null, opened: ms(r.started), state: 'open', closed: null, reopens: 0,
        failed: (r.suites || []).filter((x) => x.r === 'fail').map((x) => x.s).slice(0, 5),
        actions: [{ at: r.started, did: 'found', note: 'the default branch\'s gate failed' }, { at: r.started, did: 'hold', note: 'nothing deploys until it passes' }] };
    } else if (r.result === 'pass' && open) {
      open.state = 'fixed'; open.closed = ms(r.started);
      open.actions.push({ at: r.started, did: 'fixed', note: 'the next gate on the default branch passed' });
      out.push(open); open = null;
    }
  }
  if (open) out.push(open);
  for (const r of asc) {
    if (r.result !== 'running' || t - ms(r.started) <= QUIET_MS) continue;
    const later = asc.find((x) => x !== r && done(x) && x.kind === r.kind && x.git.commit === r.git.commit && ms(x.started) > ms(r.started));
    const rec = { id: 'quiet ' + r.id, kind: 'quiet', suite: null, opened: ms(r.started), state: later ? 'fixed' : 'open', closed: later ? ms(later.started) : null, reopens: 0,
      actions: [{ at: r.started, did: 'found', note: 'a ' + r.kind + ' on ' + r.place + ' never said how it ended' }, { at: r.started, did: 'count-stopped', note: 'its suites are owed: a rerun runs them' }] };
    if (later) rec.actions.push({ at: later.started, did: 'fixed', note: 'a later ' + r.kind + ' on the same commit finished' });
    out.push(rec);
  }
  for (const [s, list] of bySuite) {
    const byMachine = new Map();
    for (const o of list) {
      const k = o.place + ' ' + o.machine;
      if (o.fault) { if (!byMachine.has(k)) byMachine.set(k, { first: o, fixed: null }); else byMachine.get(k).fixed = null; }
      else if (o.r === 'pass' && byMachine.has(k) && !byMachine.get(k).fixed) byMachine.get(k).fixed = o;
    }
    for (const [k, v] of byMachine) {
      const rec = { id: 'machine ' + s + ' ' + k, kind: 'machine', suite: s, machine: k, opened: v.first.at, state: v.fixed ? 'fixed' : 'open', closed: v.fixed ? v.fixed.at : null, reopens: 0,
        actions: [{ at: iso(v.first.at), did: 'found', note: 'red on ' + k.trim() + ': a tool it needs is missing there' }, { at: iso(v.first.at), did: 'machine-fault', note: 'still a red for that run; left off the flaky list' }] };
      if (v.fixed) rec.actions.push({ at: iso(v.fixed.at), did: 'fixed', note: 'that machine passed it' });
      out.push(rec);
    }
  }
  return out;
}

/**
 * THE FLOW LOG at `t`: { records, force, counts, never }. records: newest first, open ones first, each with its kind,
 * suite, state, when it opened and closed, every action with when and why, and the failure share before and after.
 * force: the suites every precheck must run now ({ s, until, why }), for bin/precheck.mjs. counts: open, fixed and
 * reopened, and this week's found and fixed, for the dashboard.
 */
export function flowLog(runs, t, branch) {
  const main = branch || 'main';
  const bySuite = outcomesBySuite(runs || []);
  let records = [].concat(flakyRecords(bySuite, t), escapeRecords(runs || [], bySuite, t), otherRecords(runs || [], bySuite, t, main));
  records = records.filter((r) => r.state !== 'fixed' || r.closed >= t - KEEP_DAYS * DAY_MS);
  const live = (r) => r.state !== 'fixed';
  records.sort((a, b) => (live(b) - live(a)) || (b.opened - a.opened));
  records = records.slice(0, MAX_RECORDS);
  const force = records.filter((r) => r.kind === 'escape' && r.state === 'tightened')
    .map((r) => ({ s: r.suite, until: r.until, why: 'the precheck let it through ' + r.escapes + ' time' + (r.escapes === 1 ? '' : 's') + ' (the Flow log, P-42)' }));
  const week = t - 7 * DAY_MS;
  const counts = {
    open: records.filter(live).length,
    fixed: records.filter((r) => r.state === 'fixed').length,
    reopened: records.filter((r) => r.reopens > 0).length,
    helped: records.filter((r) => r.helped === true).length,
    byKind: Object.fromEntries(KINDS.map((k) => [k, records.filter((r) => r.kind === k && live(r)).length])),
    week: { found: records.filter((r) => r.opened >= week).length, fixed: records.filter((r) => r.closed != null && r.closed >= week).length },
  };
  const out = records.map((r) => Object.assign({}, r, { opened: iso(r.opened), closed: r.closed == null ? null : iso(r.closed), lastFlip: r.lastFlip == null ? undefined : iso(r.lastFlip) }));
  return { records: out, force, counts, never: 'Never skips, switches off or loosens a check on its own: that is the owner\'s call.' };
}

/** What needs you from the log: open records older than a day, worst first. */
export function flowNeeds(log, t) {
  const out = [];
  const old = (r) => t - Date.parse(r.opened) > DAY_MS;
  const flaky = log.records.filter((r) => r.kind === 'flaky' && r.state !== 'fixed' && old(r));
  const reopened = log.records.filter((r) => r.state === 'reopened');
  if (reopened.length) out.push({ level: 'red', title: reopened.length + ' correction(s) did not hold: ' + reopened.slice(0, 3).map((r) => r.suite || r.kind).join(', '), act: 'The same fault came back after it was cleared. Find the root cause (T-3) and fix it on a branch; the Flow log shows each step.' });
  if (flaky.length) out.push({ level: 'amber', title: flaky.length + ' flaky suite(s) open more than a day', act: 'They still run and still block. Fix the cause; the log clears each one after ' + CLEAN_RUNS + ' clean passes.' });
  if (log.force.length) out.push({ level: 'amber', title: log.force.length + ' suite(s) got past the precheck and now run in every precheck', act: 'Find why the precheck did not catch ' + log.force.slice(0, 3).map((f) => f.s).join(', ') + ' (its read map, or a difference between the machines).' });
  return out;
}

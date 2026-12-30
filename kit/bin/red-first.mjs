// Flow: Use recent failures to prioritize the order of suite execution.
// Works with: the harness runner and its project configuration.
// harness/bin/red-first.mjs - THE LIKELY REDS RUN FIRST (rule P-27).
//
// The suite loop runs every suite and fails the job only at the end, in the config's order, so a suite that went red
// yesterday could wait an hour to go red again. Now the order is: the security suites (`alwaysRun`) first, as before;
// then the suites that went red in the last seven days (most reds first, the newest first among equals); then the
// suites that read the most of what changed since their last pass; then the rest in the config's order. A suite that
// reads what another wrote still runs after that one. Every suite still runs: `proven-suites.mjs order` checks the
// order is the same set with the security suites first, and falls back to the config's order otherwise.
// Each record carries `reds` (every red of the last seven days), so the next run reads one record, not a week of them.
//
// Pure functions here; bin/proven-gate.mjs calls them in `select`, `record` and `order`.

// Age limit for prioritizing earlier failures.
export const RED_DAYS = 7;

/** Every red of the last RED_DAYS days: { suite: [iso, ...] }, newest first, from records (newest first) and their
 * suites. */
export function redHistory(proofs, now = Date.now(), days = RED_DAYS) {
  const since = now - days * 864e5;
  const out = new Map();
  const add = (s, at) => {
    const t = Date.parse(at);
    if (!/^check:[a-z0-9-]+$/.test(String(s)) || !(t >= since) || t > now + 36e5) return;
    const list = out.get(s) || [];
    if (!list.includes(at)) list.push(at);
    out.set(s, list);
  };
  for (const p of proofs || []) {
    for (const [s, ats] of Object.entries((p && p.reds) || {})) for (const at of Array.isArray(ats) ? ats : []) add(s, String(at));
    for (const [s, e] of Object.entries((p && p.suites) || {})) if (e && e.result === 'fail' && e.at) add(s, String(e.at));
  }
  const obj = {};
  for (const [s, list] of out) obj[s] = list.sort().reverse().slice(0, 50);
  return obj;
}

/** How many of a suite's recorded reads changed since its newest record (the newest record that has it). */
export function changedReads(order, proofs, state) {
  const out = new Map();
  if (!state) return out;
  for (const s of order) {
    for (const p of proofs || []) {
      const e = p && p.suites && p.suites[s];
      if (!e || !e.inputs) continue;
      let n = 0;
      for (const k of Object.keys(e.inputs)) if (state.value(k) !== e.inputs[k]) n++;
      out.set(s, n);
      break;
    }
  }
  return out;
}

/** The writers each suite reads from, from the newest record that has the suite. */
export function depsOf(proofs) {
  const out = new Map();
  for (const p of proofs || []) for (const [s, e] of Object.entries((p && p.suites) || {})) if (!out.has(s) && e) out.set(s, e.deps || []);
  return out;
}

/**
 * The order the loop runs: `always` first in `order`'s order; then the rest by reds (count, then newest), then by
 * changed reads, then by `order`. A suite's writers (deps) that come before it in `order` still come before it.
 * The result holds exactly `order`'s suites.
 */
export function redFirstOrder(order, { always = new Set(), reds = {}, changed = new Map(), deps = new Map() } = {}) {
  const at = new Map(order.map((s, i) => [s, i]));
  const n = (s) => (reds[s] || []).length;
  const last = (s) => (reds[s] || [])[0] || '';
  const rest = order.filter((s) => !always.has(s)).sort((a, b) => (n(b) - n(a)) || (last(b) < last(a) ? -1 : last(b) > last(a) ? 1 : 0)
    || ((changed.get(b) || 0) - (changed.get(a) || 0)) || (at.get(a) - at.get(b)));
  const out = [], done = new Set();
  const emit = (s, seen = new Set()) => {
    if (done.has(s) || seen.has(s)) return;
    seen.add(s);
    // a writer that ran before this suite in package.json's order runs before it here too
    for (const d of deps.get(s) || []) if (at.has(d) && at.get(d) < at.get(s) && !always.has(d)) emit(d, seen);
    done.add(s); out.push(s);
  };
  for (const s of order) if (always.has(s)) { done.add(s); out.push(s); }
  for (const s of rest) emit(s);
  return out;
}

/** The order to use: `wanted` when it is exactly `order`'s suites with `always` first, else `order`. */
export function checkedOrder(order, wanted, always = new Set()) {
  if (!Array.isArray(wanted) || wanted.length !== order.length) return { order, why: 'not the same number of suites' };
  const a = [...order].sort().join(' '), b = [...wanted].sort().join(' ');
  if (a !== b || new Set(wanted).size !== wanted.length) return { order, why: 'not the same suites' };
  const head = order.filter((s) => always.has(s));
  if (wanted.slice(0, head.length).join(' ') !== head.join(' ')) return { order, why: 'the security block is not first' };
  return { order: wanted, why: '' };
}

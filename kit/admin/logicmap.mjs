// Flow: Connect suite results with shared inputs to show dependencies in a run.
// Works with: the administrative dashboard and project state.
// harness/admin/logicmap.mjs - THE LOGIC MAP: a run's suites as a map, live. Each suite is a node with its state (from
// the precheck's live file, .harness/live.json, written as each suite starts and ends; else the last result this
// machine recorded), and the links are how the suites tie together, read from this machine's read map
// (.harness/local-map.json, the precheck's trace of every file each suite read):
//   feeds    one suite reads what another writes (the read map's deps): they run together, never one alone
//   shares   two suites read many of the same files (the share of their files in common, at least SHARE_MIN): a change
//            to those files reaches both
// Read by the Admin (/logicmap.html) and the desktop studio. It reads only those two files of the project's .harness/
// folder, each only when its real path is inside the project, and gives back suite names, states, numbers and counts:
// never a file name from the read map (a map of the repository's files is not for the page), never a log line.
import fs from 'node:fs';
import path from 'node:path';

// Size ceiling for graph input documents.
const MAX_JSON = 16 * 1024 * 1024;
// Maximum number of displayed graph nodes.
const MAX_NODES = 200;
// Link budget to keep the graph readable.
const MAX_LINKS = 600;
// Minimum input overlap for a shared dependency.
const SHARE_MIN = 0.2;
// Neighbor limit for displaying shared dependencies.
const SHARE_EACH = 3;
// Recognized execution states for graph nodes.
const STATES = new Set(['waiting', 'running', 'pass', 'fail', 'kept', 'skip']);
// Allowed format for a suite name.
const SUITE = /^[A-Za-z0-9:._@/-]{1,80}$/;
const clip = (t, n = 200) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n);

// Read a project file within the allowed directory.
function readInside(root, rel) {
  try {
    const f = path.join(root, rel);
    if (!fs.realpathSync(f).startsWith(fs.realpathSync(root) + path.sep)) return null;
    const st = fs.lstatSync(f);
    if (!st.isFile() || st.size > MAX_JSON) return null;
    return { data: JSON.parse(fs.readFileSync(f, 'utf8')), mtime: st.mtimeMs };
  } catch (err) { return null; }
}

/** The files a suite read (the read map's "r " keys), as a set; the suites it feeds on. */
function readsOf(e) {
  const out = new Set();
  for (const k of Object.keys((e && e.inputs) || {})) if (k.startsWith('r ')) out.add(k.slice(2));
  return out;
}

// Build the node and link view for the project.
export function logicView(root, { home = '.harness' } = {}) {
  const liveF = readInside(root, path.join(home, 'live.json'));
  const bookF = readInside(root, path.join(home, 'local-map.json'));
  const live = liveF && liveF.data && liveF.data.v === 1 ? liveF.data : null;
  const book = bookF && bookF.data && bookF.data.v === 1 && bookF.data.suites && typeof bookF.data.suites === 'object' ? bookF.data.suites : {};
  const nodes = new Map();
  const add = (s, o) => { if (!SUITE.test(s) || (!nodes.has(s) && nodes.size >= MAX_NODES)) return; nodes.set(s, Object.assign(nodes.get(s) || { id: s, state: 'idle', sec: null, why: '', last: null, reads: 0 }, o)); };
  if (live && Array.isArray(live.suites)) for (const x of live.suites) add(String(x.s), { state: STATES.has(x.state) ? x.state : 'waiting', sec: Number.isFinite(Number(x.sec)) && x.sec != null ? Number(x.sec) : null, why: clip(x.why), inRun: true });
  const reads = new Map();
  for (const [s, e] of Object.entries(book)) {
    add(s, { last: e && (e.result === 'pass' || e.result === 'fail') ? { result: e.result, at: clip(e.at, 40) } : null });
    if (nodes.has(s)) { const r = readsOf(e); reads.set(s, r); nodes.get(s).reads = r.size; }
  }
  const links = [];
  const seen = new Set();
  for (const [s, e] of Object.entries(book)) {
    if (!nodes.has(s)) continue;
    for (const d of Array.isArray(e && e.deps) ? e.deps : []) {
      if (!nodes.has(d) || d === s || links.length >= MAX_LINKS) continue;
      const k = 'f|' + d + '|' + s;
      if (!seen.has(k)) { seen.add(k); links.push({ from: d, to: s, kind: 'feeds', weight: 1 }); }
    }
  }
  const ids = [...reads.keys()];
  for (const a of ids) {
    const ra = reads.get(a);
    if (!ra.size) continue;
    const best = [];
    for (const b of ids) {
      if (a === b) continue;
      const rb = reads.get(b);
      if (!rb.size) continue;
      let both = 0;
      const [small, big] = ra.size < rb.size ? [ra, rb] : [rb, ra];
      for (const f of small) if (big.has(f)) both++;
      const share = both / (ra.size + rb.size - both);
      if (share >= SHARE_MIN) best.push({ b, share, both });
    }
    best.sort((x, y) => y.share - x.share);
    for (const { b, share, both } of best.slice(0, SHARE_EACH)) {
      const [p, q] = a < b ? [a, b] : [b, a];
      const k = 's|' + p + '|' + q;
      if (seen.has(k) || links.length >= MAX_LINKS) continue;
      seen.add(k);
      links.push({ from: p, to: q, kind: 'shares', weight: Math.round(share * 100) / 100, files: both });
    }
  }
  const list = [...nodes.values()];
  const count = (st) => list.filter((n) => n.state === st).length;
  return {
    found: list.length > 0,
    run: live ? { ref: clip(live.ref, 40), kind: clip(live.kind, 20), started: clip(live.started, 40), state: live.state === 'running' ? 'running' : 'done', result: clip(live.result, 20) || null,
      branch: clip(live.branch, 120), commit: clip(live.commit, 12), running: live.running && SUITE.test(String(live.running)) ? String(live.running) : null,
      estimate: live.estimate && Number.isFinite(Number(live.estimate.minutes)) ? { minutes: Number(live.estimate.minutes) } : null, at: liveF.mtime } : null,
    counts: { suites: list.length, running: count('running'), waiting: count('waiting'), pass: count('pass'), fail: count('fail'), kept: count('kept'), skip: count('skip') },
    nodes: list, links,
  };
}

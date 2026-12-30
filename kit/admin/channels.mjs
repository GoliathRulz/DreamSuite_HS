// Flow: Validate channel actions, update agreements and retain the latest activity.
// Works with: the administrative dashboard and project state.
// harness/admin/channels.mjs - REQUIREMENTS CHANNELS (CHANNELS.md, rule P-35): one place per goal, from the
// owner's seed to the change that went live, kept by the Admin (/channels.html).
//
// A CHANNEL: the seed (the owner's own words, with where and when), a contract an AI drafts (scope, files, what done
// means, the checks that prove it, what it waits on), the owner's approval, then notes: decisions, pull requests, runs,
// merges, deployments and questions, until the owner closes it. Statuses: seed -> contract -> approved -> building ->
// live -> closed, or dropped.
//
// WHO MAY DO WHAT (the identity comes from what signed the request, never from the body): the owner, signed in, with a
// fresh authenticator code: opens a seed, approves or drops a contract, closes or reopens a channel, adds notes. An
// agent with its key: opens a channel for work that started elsewhere (its seed QUOTES the owner, with where and when,
// never the agent's own idea), drafts the contract, adds notes. Only the owner approves, drops or closes. A pull
// request
// noted before the contract is approved is kept and marked "before approval".
//
// WHERE THEY LIVE (CHANNELS.md 3b: storage by the record): one small file a channel (<dir>/channels/<id>.json), written
// alone when that channel changes, atomically (a temp file renamed over it, 0600), and one totals file. BOUNDED by a
// retention (DETAIL_DAYS): a note older than that, or past an open channel's newest LIVE_NOTES, folds into the
// channel's counts by kind; a channel closed or dropped before the window folds into the totals and its file goes.
// Channel state persists across deployments so open agreements remain available.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Identity reserved for the project owner.
export const OWNER = 'owner';
// States accepted when validating a channel.
export const STATUSES = ['seed', 'contract', 'approved', 'building', 'live', 'closed', 'dropped'];
// States that count against the open channel limit.
export const OPEN = ['seed', 'contract', 'approved', 'building', 'live'];
// Note categories accepted by the board.
export const NOTE_KINDS = ['note', 'decision', 'question', 'pr', 'run', 'merge', 'deploy', 'release'];
// Actions permitted on an existing channel.
export const ACTS = ['approve', 'drop', 'close', 'reopen'];
// Supported levels for classifying channel work.
export const TIERS = [1, 2, 3];
// Retention period for completed channel details.
export const DETAIL_DAYS = 5;
// Recent notes kept available for display.
export const LIVE_NOTES = 60;
// Maximum pull request references per channel.
export const MAX_PRS = 100;
// Character budget for a single note.
export const NOTE_CHARS = 1000;
// Outstanding channel limit to bound storage.
export const MAX_OPEN = 200;
// File reference budget for each channel.
export const MAX_FILES = 40;
// Completed channels included in a listing.
export const LIST_DONE = 40;
// Format required for channel identifiers.
export const ID_SHAPE = /^ch-[0-9a-f]{8}$/;
// Milliseconds per day for comparing timestamps.
const DAY_MS = 86400000;
// Path pattern for files mentioned in an agreement.
const PATH_SHAPE = /^[A-Za-z0-9._~/ @+*-]{1,200}$/;
// Allowed syntax for a revision reference.
const REF_SHAPE = /^[A-Za-z0-9._#:/-]{1,120}$/;

/** A string cut to `max`, control and direction characters taken out, or ''. Pages write it with textContent. */
export function text(v, max) {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000b-\u001f\u007f‎‏‪-‮⁦-⁩]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
}
const iso = (t) => new Date(t).toISOString();
const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** A new channel from `who` (OWNER or an agent's party): { title, tier?, seed: { words, where?, when? } }. */
export function cleanOpen(v, who) {
  if (!obj(v)) return { ok: false, field: 'channel' };
  const title = text(v.title, 120);
  if (!title) return { ok: false, field: 'title' };
  let tier = 3;
  if (v.tier != null && v.tier !== '') { tier = Number(v.tier); if (!TIERS.includes(tier)) return { ok: false, field: 'tier' }; }
  const s = obj(v.seed) ? v.seed : null;
  const words = s ? text(s.words, 2000) : '';
  if (!words) return { ok: false, field: 'seed' };
  const where = s ? text(s.where, 200) : '';
  let when = s ? text(s.when, 40) : '';
  if (who !== OWNER) {
    // an agent quotes the owner: where the owner said it and when (an ISO time), never its own idea
    if (!where) return { ok: false, field: 'seed.where' };
    if (!when || !Number.isFinite(Date.parse(when))) return { ok: false, field: 'seed.when' };
    when = iso(Date.parse(when));
  }
  return { ok: true, channel: { title, tier, seed: { words, where: where || null, when: when || null } } };
}

/** A contract: { scope, files: [paths], done, checks, waits }. */
export function cleanContract(v) {
  if (!obj(v)) return { ok: false, field: 'contract' };
  const scope = text(v.scope, 2000), done = text(v.done, 2000), checks = text(v.checks, 1000), waits = text(v.waits, 500) || 'nothing';
  if (!scope) return { ok: false, field: 'scope' };
  if (!done) return { ok: false, field: 'done' };
  if (!checks) return { ok: false, field: 'checks' };
  const files = Array.isArray(v.files) ? v.files : [];
  if (files.length > MAX_FILES) return { ok: false, field: 'files' };
  const list = [];
  for (const f of files) { const p = text(f, 200); if (!PATH_SHAPE.test(p) || p.split('/').includes('..')) return { ok: false, field: 'files' }; list.push(p); }
  return { ok: true, contract: { scope, files: list, done, checks, waits } };
}

/** A note: { kind, words, ref? }. A pr note's ref is its number; a merge or deploy note's ref is the commit. */
export function cleanNote(v) {
  if (!obj(v)) return { ok: false, field: 'note' };
  const kind = text(v.kind, 20) || 'note';
  if (!NOTE_KINDS.includes(kind)) return { ok: false, field: 'kind' };
  const words = text(v.words, NOTE_CHARS);
  let ref = v.ref == null || v.ref === '' ? null : text(String(v.ref), 120);
  if (kind === 'pr') { if (!/^#?\d{1,7}$/.test(ref || '')) return { ok: false, field: 'ref' }; ref = String(Number(ref.replace('#', ''))); }
  else if ((kind === 'merge' || kind === 'deploy') && ref !== null && !/^[0-9a-f]{7,40}$/.test(ref)) return { ok: false, field: 'ref' };
  else if (ref !== null && !REF_SHAPE.test(ref)) return { ok: false, field: 'ref' };
  if (!words && kind !== 'pr') return { ok: false, field: 'words' };
  return { ok: true, note: { kind, words: words || null, ref } };
}

/** The owner's act on a channel: { act: approve | drop | close | reopen, words? }. */
export function cleanAct(v) {
  if (!obj(v)) return { ok: false, field: 'act' };
  const act = text(v.act, 10);
  if (!ACTS.includes(act)) return { ok: false, field: 'act' };
  return { ok: true, act: { act, words: text(v.words, 1000) || null } };
}

// Initialize the counters for closed channel activity.
export function emptyTotals() { return { closed: 0, dropped: 0, prs: 0, notes: {}, since: null }; }

/** One channel as pages and keys read it (a copy; nothing secret is on a channel). */
export function channelView(c) {
  return {
    id: c.id, title: c.title, tier: c.tier, status: c.status, seed: c.seed, openedBy: c.openedBy, openedAt: c.openedAt,
    updatedAt: c.updatedAt, closedAt: c.closedAt || null, contract: c.contract, prs: c.prs.slice(),
    beforeApproval: c.notes.some((n) => n.beforeApproval) || c.prsBefore === true, notes: c.notes.slice(-LIVE_NOTES),
    folded: Object.assign({}, c.folded || {}), foldedTo: c.foldedTo || null,
  };
}

/**
 * The channels over `rows` (an array changed in place) and `totals`, with `now` the clock. Pure: every change marks the
 * records it touched, and take() hands them over to be written.
 */
export function createChannels(rows, now, totals) {
  const clock = typeof now === 'function' ? now : Date.now;
  const list = Array.isArray(rows) ? rows : [];
  const tot = obj(totals) ? totals : emptyTotals();
  const dirty = new Set(), gone = new Set();
  let totalsDirty = false;
  const find = (id) => list.find((c) => c && c.id === id) || null;
  const add = (c, who, name, kind, words, ref, extra) => {
    c.seq = (c.seq || c.notes.length) + 1;
    const n = Object.assign({ seq: c.seq, at: iso(clock()), who, name: text(name, 60) || null, kind, words: words || null, ref: ref || null }, extra || {});
    c.notes.push(n); c.updatedAt = n.at; dirty.add(c.id);
    return n;
  };
  const fold = (into, kind, by) => { into[kind] = (into[kind] || 0) + (by || 1); };

  // Create a channel with its initial participants.
  function open(clean, who, name) {
    if (list.filter((c) => OPEN.includes(c.status)).length >= MAX_OPEN) return { ok: false, reason: 'full' };
    let id;
    do { id = 'ch-' + crypto.randomBytes(4).toString('hex'); } while (find(id));
    const at = iso(clock());
    const seed = Object.assign({}, clean.seed, who === OWNER ? { where: clean.seed.where || 'the Admin', when: clean.seed.when || at } : {});
    const c = { id, title: clean.title, tier: clean.tier, status: 'seed', seed, openedBy: who, openedAt: at, updatedAt: at, contract: null, prs: [], notes: [], seq: 0, folded: {} };
    add(c, who, name, 'open', who === OWNER ? 'from the seed' : 'for work that started in ' + seed.where + '; the seed quotes the owner', null);
    list.push(c);
    return { ok: true, row: c };
  }
  // Record the working agreement for a channel.
  function contract(id, clean, who, name) {
    const c = find(id);
    if (!c) return { ok: false, reason: 'not-found' };
    if (!['seed', 'contract'].includes(c.status)) return { ok: false, reason: 'not-now', words: 'a contract is drafted before approval; after it, add notes' };
    c.contract = Object.assign({}, clean, { by: who, at: iso(clock()) });
    c.status = 'contract';
    add(c, who, name, 'contract', 'drafted the contract; it waits for the owner\'s approval', null);
    return { ok: true, row: c };
  }
  // Append a validated note to the channel.
  function note(id, clean, who, name) {
    const c = find(id);
    if (!c) return { ok: false, reason: 'not-found' };
    if (!OPEN.includes(c.status)) return { ok: false, reason: 'closed' };
    const extra = {};
    if (clean.kind === 'pr') {
      const pr = Number(clean.ref);
      if (!c.prs.includes(pr)) { if (c.prs.length >= MAX_PRS) return { ok: false, reason: 'full' }; c.prs.push(pr); }
      if (!['approved', 'building', 'live'].includes(c.status)) { extra.beforeApproval = true; c.prsBefore = true; }
      if (c.status === 'approved') c.status = 'building';
    }
    if (clean.kind === 'deploy' && ['approved', 'building'].includes(c.status)) c.status = 'live';
    add(c, who, name, clean.kind, clean.words, clean.ref, extra);
    return { ok: true, row: c };
  }
  // Apply a permitted channel action and update its state.
  function act(id, clean, name) {
    const c = find(id);
    if (!c) return { ok: false, reason: 'not-found' };
    const a = clean.act;
    if (a === 'approve') { if (c.status !== 'contract' || !c.contract) return { ok: false, reason: 'not-now', words: 'only a drafted contract is approved' }; c.status = c.prs.length ? 'building' : 'approved'; c.contract.approvedAt = iso(clock()); }
    else if (a === 'drop') { if (!OPEN.includes(c.status)) return { ok: false, reason: 'not-now' }; c.status = 'dropped'; c.closedAt = iso(clock()); }
    else if (a === 'close') { if (!['approved', 'building', 'live'].includes(c.status)) return { ok: false, reason: 'not-now', words: 'a channel closes once its contract was approved' }; c.status = 'closed'; c.closedAt = iso(clock()); }
    else if (a === 'reopen') { if (!['closed', 'dropped'].includes(c.status)) return { ok: false, reason: 'not-now' }; c.status = c.contract && c.contract.approvedAt ? (c.prs.length ? 'building' : 'approved') : c.contract ? 'contract' : 'seed'; c.closedAt = null; }
    add(c, OWNER, name, a, clean.words || null, null);
    return { ok: true, row: c };
  }
  /** A merged pull request's open channels get a merge note with its commit (once a commit). */
  function merged(pr, commit, words) {
    const out = [];
    for (const c of list.filter((x) => OPEN.includes(x.status) && x.prs.includes(pr))) {
      if (c.notes.some((n) => n.kind === 'merge' && n.ref === commit)) continue;
      add(c, 'console', 'the console', 'merge', words, commit); out.push(c.id);
    }
    return out;
  }
  /** A deployment of `commit` went live: each open channel whose merge note names it gets a deploy note and turns
   * live. */
  function deployed(commit, words) {
    const out = [];
    for (const c of list) {
      if (!OPEN.includes(c.status)) continue;
      if (!c.notes.some((n) => n.kind === 'merge' && n.ref && (commit.startsWith(n.ref) || n.ref.startsWith(commit)))) continue;
      if (c.notes.some((n) => n.kind === 'deploy' && n.ref === commit)) continue;
      add(c, 'console', 'the console', 'deploy', words, commit);
      if (['approved', 'building'].includes(c.status)) c.status = 'live';
      out.push(c.id);
    }
    return out;
  }
  /** Open channels (newest change first), the newest closed, and what waits on the owner. */
  function view() {
    const opened = list.filter((c) => OPEN.includes(c.status)).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    const done = list.filter((c) => !OPEN.includes(c.status)).sort((a, b) => ((a.closedAt || '') < (b.closedAt || '') ? 1 : -1)).slice(0, LIST_DONE);
    return {
      open: opened.map(channelView), done: done.map(channelView), total: list.length,
      totals: { closed: tot.closed, dropped: tot.dropped, prs: tot.prs, notes: Object.assign({}, tot.notes), since: tot.since, keptDays: DETAIL_DAYS },
      waits: opened.filter((c) => c.status === 'contract' || c.status === 'live').map((c) => ({ id: c.id, title: c.title, why: c.status === 'contract' ? 'a contract to approve' : 'live: confirm it and close' })),
    };
  }
  /** THE RETENTION: old notes fold into counts; a channel closed before the window folds into the totals and goes. */
  function prune() {
    const cutoff = iso(clock() - DETAIL_DAYS * DAY_MS);
    let folded = 0, left = 0;
    for (const c of list.slice()) {
      if (!OPEN.includes(c.status) && c.closedAt && c.closedAt < cutoff) {
        tot[c.status === 'dropped' ? 'dropped' : 'closed']++;
        tot.prs += c.prs.length;
        for (const n of c.notes) fold(tot.notes, n.kind);
        for (const [k, v] of Object.entries(c.folded || {})) fold(tot.notes, k, v);
        if (!tot.since || c.openedAt < tot.since) tot.since = c.openedAt;
        list.splice(list.indexOf(c), 1);
        dirty.delete(c.id); gone.add(c.id); totalsDirty = true; left++;
        continue;
      }
      const keepFrom = Math.max(0, c.notes.length - LIVE_NOTES);
      const old = c.notes.filter((n, i) => i < keepFrom || n.at < cutoff);
      if (!old.length) continue;
      c.folded = c.folded || {};
      for (const n of old) fold(c.folded, n.kind);
      c.foldedTo = old[old.length - 1].at;
      c.notes = c.notes.filter((n) => !old.includes(n));
      dirty.add(c.id); folded += old.length;
    }
    return { folded, gone: left };
  }
  // Drain changed records and deletions for the next save.
  function take() {
    const out = { put: [...dirty].map(find).filter(Boolean), gone: [...gone], totals: totalsDirty ? tot : null };
    dirty.clear(); gone.clear(); totalsDirty = false;
    return out;
  }
  return { open, contract, note, act, merged, deployed, view, find, prune, take, totals: () => tot, rows: () => list };
}

/**
 * The channels on disk: <dir>/channels/<id>.json one a channel, <dir>/channels/totals.json. Read once at start; each
 * change writes only the records it touched, one change at a time. A file that cannot be read is left where it is and
 * named in `damaged`; it is never overwritten (its id is held).
 */
export function createChannelStore(dir, now, log) {
  const folder = path.join(dir, 'channels');
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  const rows = [], damaged = [];
  let totals = emptyTotals();
  for (const name of fs.readdirSync(folder).sort()) {
    if (!/\.json$/.test(name)) continue;
    const f = path.join(folder, name);
    try {
      const v = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (name === 'totals.json') { if (obj(v)) totals = Object.assign(emptyTotals(), v); continue; }
      if (!obj(v) || !ID_SHAPE.test(v.id) || v.id + '.json' !== name || !STATUSES.includes(v.status) || !Array.isArray(v.notes) || !Array.isArray(v.prs)) throw new Error('not a channel');
      rows.push(v);
    } catch (err) { damaged.push(name); (log || console.log)('[admin] channel file ' + name + ' could not be read (' + err.message + '); it is left alone'); }
  }
  const ch = createChannels(rows, now, totals);
  const held = new Set(damaged.map((n) => n.replace(/\.json$/, '')));
  // Persist a channel record to the chosen file.
  async function put(file, value) {
    const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    try { await fsp.writeFile(tmp, JSON.stringify(value), { mode: 0o600 }); await fsp.rename(tmp, file); }
    catch (err) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw Object.assign(err, { reason: 'not-saved' }); }
  }
  let queue = Promise.resolve();
  /** Runs fn(ch) and writes what it touched; a failed write undoes the change in memory. */
  function change(fn) {
    const job = queue.then(async () => {
      const before = JSON.stringify({ rows, totals: ch.totals() });
      const out = fn(ch);
      const t = ch.take();
      try {
        for (const c of t.put) { if (held.has(c.id)) throw Object.assign(new Error('held'), { reason: 'not-saved' }); await put(path.join(folder, c.id + '.json'), c); }
        if (t.totals) await put(path.join(folder, 'totals.json'), t.totals);
        for (const id of t.gone) await fsp.rm(path.join(folder, id + '.json'), { force: true });
      } catch (err) {
        const b = JSON.parse(before);
        rows.splice(0, rows.length, ...b.rows);
        Object.keys(ch.totals()).forEach((k) => { delete ch.totals()[k]; });
        Object.assign(ch.totals(), b.totals);
        throw Object.assign(err, { reason: err.reason || 'not-saved' });
      }
      return out;
    });
    queue = job.catch(() => {});
    return job;
  }
  return { change, view: () => ch.view(), find: (id) => ch.find(id), damaged: () => damaged.slice(), flush: () => queue, folder };
}

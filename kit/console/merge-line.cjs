// Flow: Record queue decisions and keep bounded histories of runs and merges.
// Works with: the console dashboard and run ledger.
'use strict';
// console/merge-line.cjs - THE MERGE LINE'S RECORD: a project's merge order kept as a record instead of in a chat
// thread, run by whichever AI is assigned to the line. Ported from the line's own console, where it ran first
// (tools/harness-kit/SOURCES.md, "The ported code").
//
// What it keeps (the console appends each answer's lines to its own never-trimmed record):
//   notes       a note on a pull request (or on the line as a whole): note, hold, or a dated hold
//   labels      the last label event of each pull request: on or off, the head, why. RECORDED ONLY: nothing here
//               labels, merges or reads the code host; the assigned AI does that and writes down what it did
// full runs   an ask for a full run (the pull request, why, the minutes), then the line's OK or refusal with its reason
// merges      the merge log: the pull request, its merge SHA, what it carried, the gate run and its minutes, live time
//   pings       "tell <thread> when #N lands": owed once #N (or the pull request carrying it) merges, until marked done
//
// Pure: no files, no keys, no network. The caller passes its record and its line ({ order, ready, slots, carries,
// tiers, batches }) in, writes the answer's lines to its record and the record to its book, one change at a time.
// Scopes: 'line' (the line's key: everything) and 'asks' (a thread's key: a note on a pull request, a full-run ask).

// Limit on retained merge notes.
const MAX_NOTES = 20000;
// Bound on recorded gate runs.
const MAX_RUNS = 5000;
// Maximum merge events kept for review.
const MAX_MERGES = 20000;
// Limit on stored queue notifications.
const MAX_PINGS = 5000;
// Maximum data accepted during import.
const MAX_IMPORT = 600;
// Text budget for recorded decisions.
const MAX_WORDS = 1200;
const MAX_IMPORT_WORDS = 4000;   // line.txt's longest note on 11-18 was past 1,200
// Number of notes retained per entry.
const NOTES_EACH = 5;
// Recent records shown in the queue.
const LIST_RECENT = 20;
// Accepted short or full revision identifiers.
const HEAD = /^[0-9a-f]{7,40}$/;
// Pattern for a complete commit identifier.
const SHA = /^[0-9a-f]{40}$/;
// Date format for grouping queue activity.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// What a thread's own key may write: a note on a pull request and an ask for a full run. Holds, labels, OKs, merges
// and pings stay with the line's key.
const THREAD_KINDS = Object.freeze(['note', 'full-run-ask']);
const LINE_KINDS = Object.freeze(['note', 'import', 'label', 'full-run-ask', 'full-run-ok', 'full-run-refuse', 'merged', 'ping', 'ping-done']);

// Bound the text stored with a merge decision.
function words(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max || MAX_WORDS);
}
const pr = (v) => Number.isInteger(v) && v > 0 && v < 10000000 ? v : null;
const plain = (o) => o && typeof o === 'object' && !Array.isArray(o) ? o : null;
const when = (v) => { if (typeof v !== 'string' || v.length > 40) return null; const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toISOString() : null; };

// Initialize an empty record for the merge queue.
function freshRecord() {
  return { seq: 0, notes: [], labels: {}, runs: [], merges: [], pings: [] };
}
/** A book's record as read from disk, made whole: a book from before this file has none. */
function wholeRecord(v) {
  const r = plain(v);
  if (!r) return freshRecord();
  const out = freshRecord();
  out.seq = Number.isInteger(r.seq) && r.seq >= 0 ? r.seq : 0;
  for (const k of ['notes', 'runs', 'merges', 'pings']) if (Array.isArray(r[k])) out[k] = r[k];
  if (plain(r.labels)) out.labels = r.labels;
  return out;
}

/**
 * One entry onto the record. rec: the record (changed in place); line: the desk's line (a merge takes the pull request
 * out of it); kind and v: what was sent; by: the key's name; at: the time; scope: 'line' or 'asks'.
 * Answers { ok, lines, id? } or { ok:false, reason, field? } (a refusal has changed nothing).
 */
function apply(rec, line, kind, v, by, at, scope) {
  const b = plain(v) || {};
  const allowed = scope === 'line' ? LINE_KINDS : THREAD_KINDS;
  if (!allowed.includes(kind)) return { ok: false, reason: LINE_KINDS.includes(kind) ? 'line-key-only' : 'bad-kind' };
  const id = () => ++rec.seq;
  const inLine = (n) => line.order.includes(n) || Object.values(line.carries || {}).some((c) => c.includes(n));

  if (kind === 'note') {
    const n = b.pr == null ? null : pr(b.pr);
    if (b.pr != null && !n) return { ok: false, reason: 'bad-pr' };
    if (scope !== 'line' && !n) return { ok: false, reason: 'bad-pr', field: 'a thread notes a pull request' };
    const w = words(b.words);
    if (!w) return { ok: false, reason: 'bad-words' };
    const hold = b.hold === true;
    if ((hold || b.until != null) && scope !== 'line') return { ok: false, reason: 'line-key-only' };
    const until = b.until == null ? null : DAY.test(String(b.until)) && when(b.until + 'T00:00:00Z') ? b.until : undefined;
    if (until === undefined) return { ok: false, reason: 'bad-until' };
    if (rec.notes.length >= MAX_NOTES) return { ok: false, reason: 'desk-full' };
    const row = { id: id(), pr: n, at, by, kind: hold || until ? 'hold' : 'note', until, words: w };
    rec.notes.push(row);
    return { ok: true, id: row.id, lines: [Object.assign({ kind: 'line-note' }, row, { kind: 'line-note', note: row.kind })] };
  }
  if (kind === 'import') {
    // line.txt's free "#" lines, once, when the line moved onto the desk: kept word for word, marked as imported (their
    // own times are in their words; many lack a date, so none is guessed).
    const list = Array.isArray(b.notes) ? b.notes : null;
    if (!list || !list.length || list.length > MAX_IMPORT) return { ok: false, reason: 'bad-notes' };
    const clean = list.map((x) => words(x, MAX_IMPORT_WORDS)).filter(Boolean);
    if (clean.length !== list.length) return { ok: false, reason: 'bad-notes' };
    if (rec.notes.length + clean.length > MAX_NOTES) return { ok: false, reason: 'desk-full' };
    const rows = clean.map((w) => ({ id: id(), pr: null, at, by, kind: 'imported', until: null, words: w }));
    rec.notes.push(...rows);
    return { ok: true, count: rows.length, lines: [{ at, kind: 'line-import', by, count: rows.length, first: rows[0].id, last: rows[rows.length - 1].id }].concat(rows.map((r) => Object.assign({}, r, { kind: 'line-note', note: 'imported' }))) };
  }
  if (kind === 'label') {
    const n = pr(b.pr);
    if (!n) return { ok: false, reason: 'bad-pr' };
    const head = String(b.head || '').toLowerCase();
    if (!HEAD.test(head)) return { ok: false, reason: 'bad-head' };
    if (typeof b.on !== 'boolean') return { ok: false, reason: 'bad-on' };
    const why = words(b.why, 300);
    if (!why) return { ok: false, reason: 'bad-why' };
    const row = { on: b.on, head, at, by, why };
    rec.labels[n] = row;
    return { ok: true, lines: [Object.assign({ kind: 'line-label', pr: n }, row)] };
  }
  if (kind === 'full-run-ask') {
    const n = pr(b.pr);
    if (!n) return { ok: false, reason: 'bad-pr' };
    const why = words(b.why, 600);
    if (!why) return { ok: false, reason: 'bad-why' };
    const minutes = Number.isInteger(b.minutes) && b.minutes > 0 && b.minutes <= 600 ? b.minutes : null;
    if (!minutes) return { ok: false, reason: 'bad-minutes' };
    if (rec.runs.some((x) => x.pr === n && x.state === 'asked')) return { ok: false, reason: 'already-asked' };
    if (rec.runs.length >= MAX_RUNS) return { ok: false, reason: 'desk-full' };
    const row = { id: id(), pr: n, why, minutes, at, by, state: 'asked', decidedAt: null, decidedBy: null, decidedWhy: null };
    rec.runs.push(row);
    return { ok: true, id: row.id, lines: [Object.assign({}, row, { kind: 'line-full-run-ask' })] };
  }
  if (kind === 'full-run-ok' || kind === 'full-run-refuse') {
    const row = rec.runs.find((x) => x.id === b.id);
    if (!row) return { ok: false, reason: 'no-such-ask' };
    if (row.state !== 'asked') return { ok: false, reason: 'already-decided' };
    const why = words(b.why, 600);
    if (kind === 'full-run-refuse' && !why) return { ok: false, reason: 'bad-why' };
    row.state = kind === 'full-run-ok' ? 'ok' : 'refused';
    row.decidedAt = at; row.decidedBy = by; row.decidedWhy = why || null;
    return { ok: true, id: row.id, lines: [{ at, kind: 'line-' + kind, by, id: row.id, pr: row.pr, why: row.decidedWhy }] };
  }
  if (kind === 'merged') {
    const n = pr(b.pr);
    if (!n) return { ok: false, reason: 'bad-pr' };
    const sha = String(b.sha || '').toLowerCase();
    if (!SHA.test(sha)) return { ok: false, reason: 'bad-sha' };
    if (rec.merges.some((m) => m.pr === n)) return { ok: false, reason: 'already-merged' };
    const carries = b.carries == null ? (line.carries && line.carries[n] ? line.carries[n].slice() : []) : Array.isArray(b.carries) && b.carries.length <= 400 && b.carries.every((c) => pr(c) && c !== n) ? b.carries.slice() : null;
    if (!carries) return { ok: false, reason: 'bad-carries' };
    const run = b.run == null ? null : /^\d{1,20}$/.test(String(b.run)) ? String(b.run) : undefined;
    if (run === undefined) return { ok: false, reason: 'bad-run' };
    const gateMinutes = b.gateMinutes == null ? null : Number.isInteger(b.gateMinutes) && b.gateMinutes >= 0 && b.gateMinutes <= 1440 ? b.gateMinutes : undefined;
    if (gateMinutes === undefined) return { ok: false, reason: 'bad-gate-minutes' };
    const live = b.live == null ? null : when(b.live);
    if (b.live != null && !live) return { ok: false, reason: 'bad-live' };
    if (rec.merges.length >= MAX_MERGES) return { ok: false, reason: 'desk-full' };
    const row = { pr: n, sha, carries, run, gateMinutes, live, at, by, slot: line.slots && line.slots[n] ? line.slots[n] : null };
    rec.merges.push(row);
    // The merged pull request leaves the line; what it carried landed with it.
    const was = line.order.includes(n);
    if (was) {
      line.order = line.order.filter((x) => x !== n);
      line.ready = line.ready.filter((x) => x !== n);
      for (const k of ['slots', 'carries', 'tiers', 'batches']) if (line[k]) delete line[k][n];
    }
    if (rec.labels[n]) rec.labels[n] = Object.assign({}, rec.labels[n], { on: false, at, by, why: 'merged' });
    return { ok: true, lines: [Object.assign({ kind: 'line-merged', leftLine: was }, row)] };
  }
  if (kind === 'ping') {
    const n = pr(b.pr);
    if (!n) return { ok: false, reason: 'bad-pr' };
    const thread = words(b.thread, 120);
    const w = words(b.words, 600);
    if (!thread) return { ok: false, reason: 'bad-thread' };
    if (!w) return { ok: false, reason: 'bad-words' };
    if (rec.pings.length >= MAX_PINGS) return { ok: false, reason: 'desk-full' };
    const row = { id: id(), pr: n, thread, words: w, at, by, doneAt: null, doneBy: null };
    rec.pings.push(row);
    return { ok: true, id: row.id, inLine: inLine(n), lines: [Object.assign({}, row, { kind: 'line-ping' })] };
  }
  // ping-done
  const row = rec.pings.find((x) => x.id === b.id);
  if (!row) return { ok: false, reason: 'no-such-ping' };
  if (row.doneAt) return { ok: false, reason: 'already-done' };
  row.doneAt = at; row.doneBy = by;
  return { ok: true, id: row.id, lines: [{ at, kind: 'line-ping-done', by, id: row.id, pr: row.pr }] };
}

/** The pull request whose merge lands #n: n itself, or the merge that carried it. */
function landedBy(rec, n) {
  return rec.merges.find((m) => m.pr === n || m.carries.includes(n)) || null;
}

/** What the line's readers see: per pull request in the line, the line's own notes, the asks, the log and the pings. */
function view(rec, line, nowMs) {
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const each = {};
  for (const n of line.order) {
    const notes = rec.notes.filter((x) => x.pr === n);
    each[n] = {
      notes: notes.slice(-NOTES_EACH).reverse(), noteCount: notes.length,
      holds: notes.filter((x) => x.kind === 'hold' && (!x.until || x.until >= today)).length,
      label: rec.labels[n] || null,
      asking: rec.runs.filter((x) => x.pr === n && x.state === 'asked').map((x) => x.id),
    };
  }
  const pings = rec.pings.filter((x) => !x.doneAt).map((x) => { const m = landedBy(rec, x.pr); return Object.assign({}, x, { due: !!m, landedIn: m ? m.pr : null, landedAt: m ? m.at : null }); });
  const merges = rec.merges.slice(-LIST_RECENT).reverse();
  return {
    each,
    lineNotes: rec.notes.filter((x) => x.pr == null).slice(-LIST_RECENT).reverse(),
    imported: rec.notes.filter((x) => x.kind === 'imported').length,
    asks: rec.runs.filter((x) => x.state === 'asked'),
    decided: rec.runs.filter((x) => x.state !== 'asked').slice(-LIST_RECENT).reverse(),
    merges, mergesToday: rec.merges.filter((m) => String(m.at).slice(0, 10) === today).length, mergeCount: rec.merges.length,
    pingsOwed: pings.filter((x) => x.due), pingsWaiting: pings.filter((x) => !x.due),
  };
}

module.exports = { freshRecord, wholeRecord, apply, view, landedBy, THREAD_KINDS, LINE_KINDS, MAX_NOTES, MAX_RUNS, MAX_MERGES, MAX_PINGS, MAX_IMPORT };

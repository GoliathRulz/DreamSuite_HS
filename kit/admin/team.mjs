// Flow: Validate requests and replies and present their decision history.
// Works with: ../console/book.mjs.
// harness/admin/team.mjs - THE TEAM BOARD: one message board between the project's owner and its AI agents (the
// Console tile's Team tab). It holds the items' one shape and the rules for who may move them; harness/admin/server.mjs
// keeps them in its book and answers the routes, behind the owner's sign-in and the agents' keys.
//
// AN ITEM has an owner (`from`) and a recipient (`to`), a type (handoff, question, dependency, decision, review or
// work), a tier (1 emergency, 2 break and fix, 3 enhancement), a status (new, acknowledged, working, ready for review,
// resolved), evidence (branch, commit, pull request, document, asset, validation, link or page) and a history: every
// change is one line of who, when and what. Nothing on the board is deleted or rewritten (LESSONS.md W-14).
//
// WHO IS WHO. The identity is never read from the request body: it comes from what signed the request. `owner` is the
// Admin's owner (signed in, with a fresh authenticator code on every write); each agent is the name its key was made
// with (an agent key, made by the owner); `line` is the delivery line itself, which posts a red run to the owner and
// nothing else.
//
// THE OWNER IS THE MIDDLE MAN. An item between two agents waits for the owner's go-ahead: the recipient can neither
// move
// it nor reply on it until the owner says go ahead (then it is theirs) or not now (then it is resolved, with the
// owner's word). An item from the owner, or to the owner, needs no go-ahead. Nothing here wakes or pings anyone.
//
// THE WORK QUEUE. Open `work` to each party is a queue (`rank`, 1 first); new work goes in after the open work of its
// tier or a more urgent one. Only the owner moves an item in a queue; the owner or the item's poster changes its tier.
//
// WHO MOVES WHAT. The recipient acknowledges, works and says it is ready for review; the poster sends it back to work
// or resolves it; the recipient of a question or a decision resolves it by answering; the owner may do any of these.
// Only an item's two parties and the owner write on it. Everyone signed in or holding an agent key reads the board.
import crypto from 'node:crypto';
import { text as clean } from '../console/book.mjs';

// Participant reserved for the project owner.
export const OWNER = 'owner';
// Participant representing the merge queue.
export const LINE = 'line';
// Supported categories of board requests.
export const TYPES = ['handoff', 'question', 'dependency', 'decision', 'review', 'work'];
// Review tiers available when opening a request.
export const TIERS = [1, 2, 3];
// Allowed locations for team work.
export const PLACES = ['top', 'up', 'down', 'bottom'];
// Valid lifecycle states for board items.
export const STATUSES = ['new', 'acknowledged', 'working', 'ready', 'resolved'];
// Evidence formats accepted with a reply.
export const EVIDENCE_KINDS = ['branch', 'commit', 'pr', 'doc', 'asset', 'validation', 'link', 'page'];
// Maximum references stored with an item.
export const MAX_EVIDENCE = 20;
// History retained for an individual discussion.
export const MAX_HISTORY = 300;
// Outstanding request limit for the team board.
export const MAX_OPEN_ITEMS = 200;
// Number of resolved items included in a listing.
export const LIST_RESOLVED = 60;
// Syntax used when identifying an agent.
export const AGENT_SHAPE = /^[a-z][a-z0-9-]{1,20}$/;
// A link is https to a named host, with no user name or password in it. The page shows it with rel="noopener
// noreferrer" and never as markup.
const LINK_SHAPE = /^https:\/\/[A-Za-z0-9.-]{1,100}(:\d{1,5})?\/[A-Za-z0-9._~\/?#=&%+:-]{0,280}$/;
const REF_SHAPE = /^[A-Za-z0-9._-]{1,60}$/;
const COMMIT_SHAPE = /^[0-9a-f]{7,40}$/;
const PATH_SHAPE = /^[A-Za-z0-9._~\/ @+-]{1,200}$/;
const PAGE_SHAPE = /^\/[A-Za-z0-9._~\/-]{0,200}$/;

/** A string from outside, one line, cut to `max`, or ''. The page writes it with textContent. */
export function text(v, max) { return typeof v === 'string' ? clean(v.replace(/\s+/g, ' '), max) : ''; }
const nameOf = (who) => (who === OWNER ? 'Owner' : who === LINE ? 'The line' : who);

// Normalize one reference to supporting evidence.
export function cleanEvidence(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return { ok: false };
  const kind = String(e.kind || '');
  if (!EVIDENCE_KINDS.includes(kind)) return { ok: false };
  const note = text(e.note, 300);
  let ref = e.ref == null ? '' : String(e.ref).trim();
  if (kind === 'pr') { if (!/^\d{1,7}$/.test(ref)) return { ok: false }; ref = String(Number(ref)); }
  else if (kind === 'commit') { ref = ref.toLowerCase(); if (!COMMIT_SHAPE.test(ref)) return { ok: false }; }
  else if (kind === 'link') { if (!LINK_SHAPE.test(ref)) return { ok: false }; }
  else if (kind === 'validation') { if (ref && !LINK_SHAPE.test(ref)) return { ok: false }; if (!ref && !note) return { ok: false }; }
  else if (kind === 'page') { if (!PAGE_SHAPE.test(ref) || ref.startsWith('//')) return { ok: false }; }
  else if (!PATH_SHAPE.test(ref) && !LINK_SHAPE.test(ref)) return { ok: false };
  return { ok: true, evidence: { kind, ref: ref || null, note: note || null } };
}
// Filter and bound evidence attached to an item.
function cleanEvidenceList(v) {
  if (v == null) return { ok: true, list: [] };
  if (!Array.isArray(v) || v.length > MAX_EVIDENCE) return { ok: false };
  const list = [];
  for (const e of v) { const c = cleanEvidence(e); if (!c.ok) return { ok: false }; list.push(c.evidence); }
  return { ok: true, list };
}

/**
 * An item as a party posts it: { to, type, tier, title, body, evidence, options, recommended, thread, ref }. `from` is
 * given by the caller from what signed the request. `parties` is everyone who may be written to. { ok, item } or
 * { ok: false, field }.
 */
export function cleanItem(v, from, parties) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, field: 'item' };
  if (!parties.includes(from) && from !== LINE) return { ok: false, field: 'from' };
  const to = String(v.to || '').toLowerCase();
  if (!parties.includes(to) || to === from) return { ok: false, field: 'to' };
  if (from === LINE && to !== OWNER) return { ok: false, field: 'to' };
  const type = String(v.type || '');
  if (!TYPES.includes(type)) return { ok: false, field: 'type' };
  let tier = 3;
  if (v.tier != null && v.tier !== '') { tier = Number(v.tier); if (!TIERS.includes(tier)) return { ok: false, field: 'tier' }; }
  const title = text(v.title, 140);
  if (!title) return { ok: false, field: 'title' };
  const body = text(v.body, 3000);
  const ev = cleanEvidenceList(v.evidence);
  if (!ev.ok) return { ok: false, field: 'evidence' };
  let options = [];
  if (v.options != null && !(Array.isArray(v.options) && v.options.length === 0)) {
    if (type !== 'decision' || !Array.isArray(v.options) || v.options.length < 2 || v.options.length > 4) return { ok: false, field: 'options' };
    options = v.options.map((x) => (x && typeof x === 'object' ? { label: text(x.label, 60), consequence: text(x.consequence, 240) } : {}));
    if (options.some((x) => !x.label)) return { ok: false, field: 'options' };
  }
  let recommended = null;
  if (v.recommended != null) {
    if (!Number.isInteger(v.recommended) || v.recommended < 0 || v.recommended >= options.length) return { ok: false, field: 'recommended' };
    recommended = v.recommended;
  }
  const thread = text(v.thread, 120) || null;
  const ref = v.ref == null || v.ref === '' ? null : String(v.ref);
  if (ref !== null && !REF_SHAPE.test(ref)) return { ok: false, field: 'ref' };
  return { ok: true, item: { to, type, tier, title, body: body || null, evidence: ev.list, options, recommended, thread, ref } };
}

/** A reply: { words, status, evidence, choice, goAhead, tier, place }, at least one of them. */
export function cleanReply(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, field: 'reply' };
  const words = text(v.words, 3000);
  const status = v.status == null || v.status === '' ? null : String(v.status);
  if (status !== null && !STATUSES.includes(status)) return { ok: false, field: 'status' };
  const ev = cleanEvidenceList(v.evidence);
  if (!ev.ok) return { ok: false, field: 'evidence' };
  let choice = null;
  if (v.choice != null && v.choice !== '') {
    if (!Number.isInteger(v.choice) || v.choice < 0 || v.choice > 3) return { ok: false, field: 'choice' };
    choice = v.choice;
  }
  let goAhead = null;
  if (v.goAhead != null) { if (typeof v.goAhead !== 'boolean') return { ok: false, field: 'goAhead' }; goAhead = v.goAhead; }
  let tier = null;
  if (v.tier != null && v.tier !== '') { tier = Number(v.tier); if (!TIERS.includes(tier)) return { ok: false, field: 'tier' }; }
  const place = v.place == null || v.place === '' ? null : String(v.place);
  if (place !== null && !PLACES.includes(place)) return { ok: false, field: 'place' };
  if (!words && status === null && !ev.list.length && choice === null && goAhead === null && tier === null && place === null) return { ok: false, field: 'words' };
  return { ok: true, reply: { words: words || null, status, evidence: ev.list, choice, goAhead, tier, place } };
}

export const waiting = (item) => !!(item.approval && item.approval.state === 'waiting');
export const cleared = (item) => !item.approval || item.approval.state === 'approved';

/** May `who` move `item` to `status`? null when allowed, or the refusal's reason. */
export function moveRefused(item, who, status) {
  if (status === item.status || who === OWNER) return null;
  const poster = item.from === who, recipient = item.to === who;
  if (waiting(item) && !(poster && status === 'resolved')) return 'waits-for-owner';
  if (status === 'new') return 'not-yours';
  if (status === 'acknowledged' || status === 'ready') return recipient && item.status !== 'resolved' ? null : 'not-yours';
  if (status === 'working') return (recipient && item.status !== 'resolved') || poster ? null : 'not-yours';
  if (status === 'resolved') return poster || (recipient && (item.type === 'question' || item.type === 'decision')) ? null : 'not-yours';
  return 'bad-status';
}

const byRank = (a, b) => (a.rank || 1e9) - (b.rank || 1e9) || (a.at < b.at ? -1 : 1);
const sorted = (list) => list.slice().sort((a, b) => (a.tier || 3) - (b.tier || 3) || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

/** An item as the page and the keys see it. */
export function itemView(x) {
  return {
    id: x.id, at: x.at, updatedAt: x.updatedAt, from: x.from, to: x.to, type: x.type, tier: x.tier || 3, rank: x.type === 'work' ? x.rank || null : null,
    status: x.status, title: x.title, body: x.body, evidence: x.evidence, options: x.options, recommended: x.recommended, thread: x.thread, ref: x.ref,
    decision: x.decision, approval: x.approval || null,
    history: x.history.map((h) => ({ at: h.at, by: h.by, name: h.name, kind: h.kind, words: h.words || null, from: h.from || null, status: h.status || null, evidence: h.evidence || null, choice: h.choice == null ? null : h.choice, label: h.label || null, goAhead: h.goAhead == null ? null : h.goAhead, tier: h.tier || null, tierFrom: h.tierFrom || null, rank: h.rank || null, rankFrom: h.rankFrom || null })),
  };
}

/**
 * The board over `items` (an array the caller keeps and saves; changed in place, so the caller restores a copy on a
 * failed save). `parties()` names everyone on the board now: the owner and each agent with a live key.
 */
export function createBoard(items, now, parties) {
  const iso = () => new Date(now()).toISOString();
  const line = (who, fields) => Object.assign({ at: iso(), by: who, name: nameOf(who) }, fields);
  const queueOf = (to) => items.filter((x) => x.type === 'work' && x.to === to && x.status !== 'resolved').sort(byRank);
  const renumber = (q) => q.forEach((x, i) => { x.rank = i + 1; });

  // Open a new item on the board.
  function post(clean, who) {
    if (clean.ref) {
      const same = items.find((x) => x.status !== 'resolved' && x.from === who && x.ref === clean.ref);
      if (same) return { ok: true, row: same, existing: true };
    }
    if (items.filter((x) => x.status !== 'resolved').length >= MAX_OPEN_ITEMS) return { ok: false, reason: 'too-many-open' };
    const t = iso();
    const between = who !== OWNER && who !== LINE && clean.to !== OWNER;
    const approval = between ? { state: 'waiting', at: null, words: null } : null;
    const row = Object.assign({ id: 't' + crypto.randomBytes(6).toString('hex'), at: t, updatedAt: t, from: who, status: 'new', decision: null, approval }, clean);
    row.history = [line(who, { kind: 'posted', status: 'new' })];
    items.push(row);
    if (row.type === 'work') {
      const q = queueOf(row.to).filter((x) => x !== row);
      let at = q.length;
      while (at > 0 && (q[at - 1].tier || 3) > row.tier) at--;
      q.splice(at, 0, row); renumber(q);
    }
    return { ok: true, row, existing: false };
  }

  // Record a response to an existing item.
  function reply(id, clean, who) {
    const it = items.find((x) => x.id === id);
    if (!it) return { ok: false, reason: 'not-found' };
    if (who !== OWNER && it.from !== who && it.to !== who) return { ok: false, reason: 'not-yours' };
    if (it.history.length >= MAX_HISTORY) return { ok: false, reason: 'history-full' };
    if (clean.goAhead !== null && (who !== OWNER || !waiting(it))) return { ok: false, reason: who !== OWNER ? 'not-yours' : 'not-waiting' };
    if (clean.place !== null && (who !== OWNER || it.type !== 'work' || it.status === 'resolved')) return { ok: false, reason: who !== OWNER ? 'not-yours' : 'not-queued' };
    if (clean.tier !== null && who !== OWNER && it.from !== who) return { ok: false, reason: 'not-yours' };
    if (it.to === who && who !== OWNER && !cleared(it)) return { ok: false, reason: 'waits-for-owner' };
    let status = clean.status;
    if (clean.goAhead === false && status === null) status = 'resolved';
    let pick = null;
    if (clean.choice !== null) {
      if (it.type !== 'decision' || !it.options.length || clean.choice >= it.options.length) return { ok: false, reason: 'bad-choice' };
      if (it.to !== who && who !== OWNER) return { ok: false, reason: 'not-yours' };
      if (it.decision) return { ok: false, reason: 'decided-already' };
      pick = clean.choice;
      if (status === null) status = 'resolved';
    }
    if (status !== null) { const no = moveRefused(it, who, status); if (no) return { ok: false, reason: no }; }
    const row = line(who, { kind: 'reply', words: clean.words, evidence: clean.evidence.length ? clean.evidence : null });
    if (clean.goAhead !== null) { it.approval = { state: clean.goAhead ? 'approved' : 'declined', at: row.at, words: clean.words }; row.goAhead = clean.goAhead; }
    if (status !== null && status !== it.status) { row.from = it.status; row.status = status; it.status = status; }
    if (clean.tier !== null && clean.tier !== it.tier) { row.tierFrom = it.tier; row.tier = clean.tier; it.tier = clean.tier; }
    if (it.type === 'work') {
      const q = queueOf(it.to).filter((x) => x !== it);
      const at = q.length ? Math.max(0, Math.min(q.length, (it.rank || q.length + 1) - 1)) : 0;
      if (it.status === 'resolved') { if (it.rank) row.rankFrom = it.rank; it.rank = null; renumber(q); }
      else {
        const was = it.rank || null;
        const to = clean.place === 'top' ? 0 : clean.place === 'bottom' ? q.length : clean.place === 'up' ? Math.max(0, at - 1) : clean.place === 'down' ? Math.min(q.length, at + 1) : at;
        q.splice(to, 0, it); renumber(q);
        if (clean.place !== null) { row.rankFrom = was; row.rank = it.rank; }
      }
    }
    if (pick !== null) {
      row.choice = pick; row.label = it.options[pick].label;
      it.decision = { choice: pick, label: it.options[pick].label, words: clean.words, by: who, at: row.at };
    } else if (it.type === 'decision' && status === 'resolved' && !it.decision && clean.words) {
      it.decision = { choice: null, label: null, words: clean.words, by: who, at: row.at };
    }
    if (clean.evidence.length) {
      const have = new Set(it.evidence.map((e) => e.kind + ' ' + e.ref + ' ' + e.note));
      for (const e of clean.evidence) if (!have.has(e.kind + ' ' + e.ref + ' ' + e.note) && it.evidence.length < MAX_EVIDENCE * 3) it.evidence.push(e);
    }
    it.history.push(row);
    it.updatedAt = row.at;
    return { ok: true, row: it };
  }

  /** What `who` has to act on now; for the owner also every item that waits for a go-ahead. */
  function needs(who) {
    return sorted(items.filter((x) => (x.to === who && x.status !== 'resolved' && x.status !== 'ready' && cleared(x)) || (x.from === who && x.status === 'ready')
      || (who === OWNER && x.status !== 'resolved' && waiting(x))));
  }

  // Prepare board records for the requesting participant.
  function view() {
    const open = sorted(items.filter((x) => x.status !== 'resolved')).map(itemView);
    const resolved = items.filter((x) => x.status === 'resolved').sort((a, b) => (b.updatedAt < a.updatedAt ? -1 : 1)).slice(0, LIST_RESOLVED).map(itemView);
    const waits = {}, queue = {};
    for (const p of parties()) { waits[p] = needs(p).length; queue[p] = queueOf(p).map((x) => x.id); }
    return { parties: parties(), open, resolved, waits, queue, total: items.length };
  }

  return { post, reply, needs, view, find: (id) => items.find((x) => x.id === id) || null };
}

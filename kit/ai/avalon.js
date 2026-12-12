/**
 * js/avalon/avalon.js - AVALON'S ENGINE: answers a player's question from a project's own written knowledge, in the
 * place the player is, scaled to what the player's device can really do. No model, no network, no storage.
 *
 * Why: the owner, 2026-12-09: "a mini AI engine on the platform ... a How to Play chatbot that can be available in all
 * interfaces to help the end users with support where they are at", then "Let's call it Avalon as the component that
 * serves as a project-centric SLM. Kit it is the goal after we have it built", and "I want it to scale up or down
 * depending on the device the player is on and the processing capabilities". The plan he approved:
 * https://claude.ai/artifact/LWnZKaGiYdkiLwcTiPLANh (docs/AVALON.md is the repository's copy of the rules).
 *
 * THIS FILE IS THE GENERIC ENGINE. It never names a project, a game, a room or a character: a project hands it a
 * PACK (its entries, its words and its rooms) and it answers from that. `check:avalon` fails any project word here,
 * so the file can go into the Avalon kit as it stands.
 *
 *   Avalon.build(entries, { synonyms }) -> pack
 *       entries [{ id, title, text, context?, keywords?, tryThis?, ref? }]: one per thing a player can read; `tryThis`
       is a list of short examples to try, shown under the answer. `context` is the
 *       place (or places) it belongs to; `ref` is the project's own pointer back to it, handed back untouched.
 *       synonyms { word: [words] }: a player's word and the words the pack uses for it ("hp": ["health"]).
 *   Avalon.ask(pack, question, { context, limit }) -> [{ entry, score, matched, snippet }]
 *       The entries that answer the question, best first. Question words ("how do i") are dropped, a word matches the
 *       start of a pack word ("heal" finds "healing"), synonyms count as the word, and an entry for the place the
 *       player is in ranks above the same answer elsewhere. An entry must match at least half the question's words.
 *   Avalon.facts(list) -> entries: FACTS (2026-12-09, the owner: "load as much as far as like dimensions or facts or
 *       whatever we need" so it works "without assistance"). list [{ id, name, value, unit?, about?, context?,
 *       keywords?, tryThis?, ref? }]: one number or measure each (a price, a size, a time). Each becomes an entry whose
 *       title is its name and whose text says "name: value unit." then `about`; the entry keeps `fact: { value, unit, note }`
 *       so the box can show the value plainly, then the note. A fact with no value is left out, never shown blank or guessed.
 *   Avalon.suggest(pack, context, n) -> entries: the first `n` entries for a place, for "Ask about" buttons.
 *   Avalon.snippet(text, question, max) -> string: the sentence or two of `text` that best fits the question.
 *   Avalon.tier({ nav, hints }) -> { tier, reasons }: 'lite' or 'standard' for this device (below).
 *   Avalon.Asker(pack, { tier, now, learner }) -> { ask(q, opts), tier() }: ask() with the device rule: a slow answer
 *       steps the session down to 'lite' by itself. With a learner, its APPROVED learning counts in every answer.
 *   Avalon.Learner(pack, { memory, now }) -> { miss, picked, helpful, proposals, approve, reject, learned }: the
 *       self-improving part (see Learner below): it proposes, a person approves, and only then does it count.
 *   Avalon.TIERS: what each tier does (the widget and the project read it).
 *
 * DEVICE TIERS (the owner, 2026-12-09 06:39Z). Judged from what the device reports, never from the browser's name:
 *   lite      a project hint says the device is slow (its own graphics pick), Save-Data or a 2G/3G connection, 2 cores
 *             or fewer, or 1 GB or less where the browser reports memory (Safari and Firefox do not: a missing value
 *             never counts either way). Answers come on Ask only, 3 at most, so an old tablet does no work per key.
 *   standard  everything else: answers as the player types, 5 at most.
 *   plus      reserved for an on-device small model. NOT returned by this version: it ships only after it is
 *             measured on real devices and the owner approves it (the plan's "Plus is not promised yet").
 *   A 'standard' Asker whose answer takes longer than SLOW_MS steps down to 'lite' for the rest of the session.
 *
 * Edges: pure functions over the pack it is given. Reads `navigator` only when tier() is not handed one. Builds no
 * markup (js/avalon/avalon-ask.js makes elements and text nodes, never innerHTML). Works in node for its check.
 * Held by `check:avalon` (tools/verify-avalon.mjs).
 */
(function (global) {
  'use strict';

  // Learning bounds (Learner): proposals kept, how long a miss waits for the answer the reader picks, the most an
  // approved nudge moves an entry (below one title match, WEIGHT.title).
  const MAX_PROPOSALS = 300;
  const MISS_WINDOW_MS = 10 * 60 * 1000;
  const NUDGE_MAX = 2;
  const WORD = /[a-z0-9]+(?:'[a-z]+)?/g;
  // Words that carry no meaning in a question: dropped so "how do I heal my pet" is asked as "heal pet".
  const STOP = new Set(['a', 'an', 'and', 'the', 'of', 'to', 'in', 'on', 'is', 'it', 'its', 'for', 'or', 'at', 'by', 'be',
    'as', 'how', 'do', 'does', 'did', 'what', 'whats', 'when', 'where', 'why', 'who', 'which', 'my', 'me', 'i', 'im', 'can',
    'could', 'get', 'got', 'you', 'your', 'we', 'our', 'are', 'was', 'with', 'this', 'that', 'there', 'here', 'there\'s',
    'about', 'any', 'some', 'should', 'would', 'will', 'please', 'tell', 'explain', 'mean', 'means', 'work', 'works', 'use', 'much', 'many']);
  // Two letters or more: one letter matches the start of half the words in any pack.
  const MIN_WORD = 2;
  // Each place a word is found adds this much: a title says what the entry is about, a body may only mention it.
  const WEIGHT = { title: 3, keyword: 2, text: 1 };
  // An entry for the place the player is in: a found answer there ranks above the same answer elsewhere.
  const HERE_BONUS = 1.5;
  const TIERS = Object.freeze({
    lite: Object.freeze({ live: false, limit: 3 }),
    standard: Object.freeze({ live: true, limit: 5 }),
  });
  // 50 ms: an answer slower than this on a key press is felt as lag; the session drops to answering on Ask only.
  const SLOW_MS = 50;

  const fold = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  function words(s) { return (fold(s).match(WORD) || []).map((w) => w.replace(/'s$/, '')); }
  // A plural's last letter goes so "eggs" asks for "egg" (which, as a start, still finds "eggs").
  function root(w) { return w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w; }

  /** The question's words that mean something, each with the words it may be found as (itself and its synonyms). */
  function questionTerms(pack, question) {
    const all = words(question).filter((w) => w.length >= MIN_WORD);
    // a question of only question words ("how do I") asks nothing: no answer beats a random one
    const chosen = all.filter((w) => !STOP.has(w));
    const seen = new Set();
    const terms = [];
    for (const w of chosen.map(root)) {
      if (seen.has(w)) continue;
      seen.add(w);
      // own keys only: a question word like "constructor" must never read an object's built-in parts
      const alts = pack && own(pack.synonyms, w) && Array.isArray(pack.synonyms[w]) ? pack.synonyms[w] : [];
      terms.push({ word: w, forms: [w].concat(alts.map((a) => root(fold(a)))) });
    }
    return terms;
  }

  /**
   * Makes a pack from a project's entries. Entries without a title are skipped. Returns a new object; the entries
   * passed in are not changed.
   */
  function build(entries, opts) {
    const synonyms = {};
    const given = (opts && opts.synonyms) || {};
    for (const key of Object.keys(given)) synonyms[root(fold(key))] = (Array.isArray(given[key]) ? given[key] : [given[key]]).map(String);
    const list = [];
    for (const e of Array.isArray(entries) ? entries : []) {
      if (!e || !e.title) continue;
      const context = e.context == null ? [] : (Array.isArray(e.context) ? e.context : [e.context]).map(String);
      const keywords = Array.isArray(e.keywords) ? e.keywords.map(String) : [];
      list.push({
        id: String(e.id == null ? list.length : e.id),
        title: String(e.title),
        text: String(e.text || ''),
        context,
        keywords,
        ref: e.ref === undefined ? null : e.ref,
        // short things to try, shown under an answer as "Try this" (the ask box); searched like the body
        tryThis: Array.isArray(e.tryThis) ? e.tryThis.map(String) : [],
        // a fact's value and unit (Avalon.facts), shown plainly by the box; null for a page of words
        fact: e.fact && e.fact.value != null && String(e.fact.value) !== '' ? { value: String(e.fact.value), unit: String(e.fact.unit || ''), note: String(e.fact.note || '') } : null,
        // the folded words of each part, made once here so a question costs only the matching
        words: { title: words(e.title), keyword: words(keywords.join(' ')), text: words(`${e.text || ''} ${Array.isArray(e.tryThis) ? e.tryThis.join(' ') : ''}`) },
      });
    }
    return { entries: list, synonyms };
  }

  /** Entries for a project's facts (see the header): one a fact, in the order given; a fact with no value is left out. */
  function facts(list) {
    const out = [];
    for (const f of Array.isArray(list) ? list : []) {
      if (!f || !f.name || f.value == null || String(f.value) === '') continue;
      const value = String(f.value), unit = f.unit ? String(f.unit) : '';
      const said = `${f.name}: ${value}${unit ? ` ${unit}` : ''}.`;
      out.push({
        id: String(f.id == null ? `fact:${out.length}` : f.id), title: String(f.name),
        text: f.about ? `${said} ${f.about}` : said,
        context: f.context, keywords: f.keywords, tryThis: f.tryThis, ref: f.ref, fact: { value, unit, note: f.about ? String(f.about) : '' },
      });
    }
    return out;
  }

  // True when any word in `list` starts with any of the forms.
  function found(list, forms) {
    for (const w of list) for (const f of forms) if (w.startsWith(f)) return true;
    return false;
  }

  /** The sentence or two of `text` with the most question words, cut to `max` characters at a word. */
  function snippet(text, question, max) {
    const limit = Math.max(40, Number(max) || 220);
    const body = String(text || '').trim();
    if (body.length <= limit) return body;
    const terms = questionTerms(null, question).map((t) => t.word);
    const sentences = body.match(/[^.!?]+[.!?]*\s*/g) || [body];
    let best = 0;
    let bestHits = -1;
    sentences.forEach((s, i) => {
      const ws = words(s);
      const hits = terms.filter((t) => ws.some((w) => w.startsWith(t))).length;
      if (hits > bestHits) { best = i; bestHits = hits; }
    });
    let out = '';
    for (let i = best; i < sentences.length && (out + sentences[i]).length <= limit; i++) out += sentences[i];
    if (!out) out = sentences[best].slice(0, limit).replace(/\s+\S*$/, '') + '...';
    return (best > 0 ? '...' : '') + out.trim();
  }

  /**
   * The entries that answer `question`, best first (see the header). `context` is the place the player is in;
   * `limit` caps the list (default 5). An empty or all-stop-word question returns [].
   */
  function ask(pack, question, opts) {
    const o = opts || {};
    const terms = questionTerms(pack, question);
    if (!pack || !terms.length) return [];
    const here = o.context == null ? null : String(o.context);
    const need = Math.max(1, Math.ceil(terms.length / 2));
    const out = [];
    const learned = o.learned || null;
    const links = learned && learned.links, nudges = learned && learned.nudges;
    for (const e of pack.entries) {
      let score = 0;
      let matched = 0;
      let nudge = 0;
      for (const t of terms) {
        let s = 0;
        if (found(e.words.title, t.forms)) s += WEIGHT.title;
        if (found(e.words.keyword, t.forms)) s += WEIGHT.keyword;
        if (found(e.words.text, t.forms)) s += WEIGHT.text;
        // an approved learned word (Learner) counts like a keyword of the entry it was linked to
        if (links && own(links, t.word) && Array.isArray(links[t.word]) && links[t.word].includes(e.id)) s += WEIGHT.keyword;
        if (s) { matched += 1; score += s; }
        // own keys only, numbers only: a word like "constructor" never reads an object's built-in parts
        const row = nudges && own(nudges, e.id) ? nudges[e.id] : null;
        const n = row && own(row, t.word) ? row[t.word] : 0;
        if (typeof n === 'number' && Number.isFinite(n)) nudge += n;
      }
      if (matched < need) continue;
      // approved "Did this help?" nudges move an entry a little, never as far as one title match
      score += Math.max(-NUDGE_MAX, Math.min(NUDGE_MAX, nudge));
      if (here && e.context.includes(here)) score *= HERE_BONUS;
      out.push({ entry: e, score, matched, snippet: snippet(e.text, question) });
    }
    // more of the question's words first, then the score, then the pack's own order (stable)
    out.sort((a, b) => (b.matched - a.matched) || (b.score - a.score));
    return out.slice(0, Math.max(1, Math.floor(Number(o.limit) || TIERS.standard.limit)));
  }

  /** The first `n` entries for the place `context`, in the pack's order. */
  function suggest(pack, context, n) {
    if (!pack || context == null) return [];
    const here = String(context);
    return pack.entries.filter((e) => e.context.includes(here)).slice(0, Math.max(0, Math.floor(Number(n) || 3)));
  }

  /**
   * This device's tier and why. `nav` is a navigator (the page's own when not given); `hints.slow` is the project's
   * own verdict (its graphics pick says the device is slow, or the player chose the lightest look).
   */
  function tier(opts) {
    const o = opts || {};
    const nav = o.nav || (global && global.navigator) || {};
    const reasons = [];
    if (o.hints && o.hints.slow) reasons.push('project');
    const conn = nav.connection || null;
    if (conn && (conn.saveData === true || /(^|-)(2g|3g)$/.test(String(conn.effectiveType || '')))) reasons.push('connection');
    // only a reported number counts: Safari reports no deviceMemory, and an unknown is never read as small
    if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2) reasons.push('cores');
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 1) reasons.push('memory');
    return { tier: reasons.length ? 'lite' : 'standard', reasons };
  }

  /**
   * An asker for one session: ask() as above with the tier's limit, timed; a 'standard' answer slower than SLOW_MS
   * steps the session down to 'lite' for good. `now` is a clock in ms (performance.now in the page).
   */
  /**
   * THE LEARNER (the owner, 2026-12-09 13:32Z: self-improving "as a requirement"; 13:33Z he approved that a person OKs
   * before anything new counts). It watches the box, never the person: a question that found nothing followed by an
   * answer opened (or marked helpful) proposes the question's new words as words for that entry; "Did this help?"
   * proposes a small nudge up or down. Proposals change nothing until approve(); only approved learning reaches
   * ask() (Asker's `learned`). Facts and answer text are never learned. Bounded: at most MAX_PROPOSALS kept (the
   * least seen go first) and words of MIN_WORD to 24 letters.
   * `memory` is the project's own store, { read() -> object|null, write(object) }: the engine stores nothing itself.
   */
  function Learner(pack, opts) {
    const o = opts || {};
    const memory = o.memory || null;
    const now = typeof o.now === 'function' ? o.now : () => Date.now();
    const fresh = () => ({ v: 1, proposals: {}, approved: { links: {}, nudges: {} }, rejected: {} });
    let state = fresh();
    try { const d = memory && memory.read(); if (d && d.v === 1 && d.proposals && d.approved) state = Object.assign(fresh(), d); } catch (err) { /* a fresh start */ }
    const save = () => { try { if (memory) memory.write(state); } catch (err) { /* the store refused: learning waits */ } };
    let vocab = null;
    const known = (forms) => {
      if (!vocab) { vocab = new Set(); for (const e of pack.entries) for (const part of ['title', 'keyword', 'text']) for (const w of e.words[part]) vocab.add(w); }
      for (const w of vocab) for (const f of forms) if (w.startsWith(f)) return true;
      return false;
    };
    const has = (id) => pack.entries.some((e) => e.id === id && !e.fact);
    let lastMiss = null;
    function propose(kind, word, id) {
      if (!word || word.length > 24 || !has(id)) return;
      const key = `${kind}:${word}>${id}`;
      if (own(state.rejected, key)) return;
      const linked = own(state.approved.links, word) && Array.isArray(state.approved.links[word]) ? state.approved.links[word] : [];
      if (kind === 'link' && linked.includes(id)) return;
      if (kind !== 'link' && own(state.approved.nudges, id) && own(state.approved.nudges[id], word)) return;
      const p = own(state.proposals, key) ? state.proposals[key] : { key, kind, word, id, seen: 0 };
      p.seen = Math.min(p.seen + 1, 9999);
      p.last = now();
      state.proposals[key] = p;
      const all = Object.values(state.proposals);
      if (all.length > MAX_PROPOSALS) {
        all.sort((a, b) => (a.seen - b.seen) || (a.last - b.last));
        for (const q of all.slice(0, all.length - MAX_PROPOSALS)) delete state.proposals[q.key];
      }
      save();
    }
    return {
      /** A question that found nothing: its new words wait (this visit only) for the answer the reader picks next. */
      miss(question) {
        const fresh2 = questionTerms(pack, question).filter((t) => !known(t.forms)).map((t) => t.word);
        lastMiss = fresh2.length ? { words: fresh2, at: now() } : null;
      },
      /** The reader opened (or marked helpful) entry `id`: a recent miss's new words are proposed for it. */
      picked(id) {
        if (lastMiss && now() - lastMiss.at <= MISS_WINDOW_MS) for (const w of lastMiss.words) propose('link', w, String(id));
        lastMiss = null;
      },
      /** "Did this help?": yes proposes a nudge up for the question's words on that entry, no a nudge down. */
      helpful(id, question, yes) {
        if (yes) this.picked(id);
        for (const t of questionTerms(pack, question)) propose(yes ? 'up' : 'down', t.word, String(id));
      },
      /** What waits for a person's OK, most seen first; `title` is the entry's, for the review list. */
      proposals: () => Object.values(state.proposals).sort((a, b) => (b.seen - a.seen) || (b.last - a.last))
        .map((p) => Object.assign({}, p, { title: (pack.entries.find((e) => e.id === p.id) || {}).title || p.id })),
      /** A person's OK: the proposal starts to count. */
      approve(key) {
        const p = own(state.proposals, key) ? state.proposals[key] : null;
        if (!p) return false;
        const L = state.approved.links, N = state.approved.nudges;
        if (p.kind === 'link') L[p.word] = (own(L, p.word) && Array.isArray(L[p.word]) ? L[p.word] : []).concat(p.id);
        else (N[p.id] = own(N, p.id) ? N[p.id] : {})[p.word] = p.kind === 'up' ? 1 : -1;
        delete state.proposals[key];
        save();
        return true;
      },
      /** A person's no: dropped, and not proposed again. */
      reject(key) {
        if (!own(state.proposals, key)) return false;
        delete state.proposals[key];
        state.rejected[key] = 1;
        const r = Object.keys(state.rejected);
        if (r.length > MAX_PROPOSALS) for (const k of r.slice(0, r.length - MAX_PROPOSALS)) delete state.rejected[k];
        save();
        return true;
      },
      /** The approved learning, for ask() (a copy). */
      learned: () => JSON.parse(JSON.stringify(state.approved)),
    };
  }

  function Asker(pack, opts) {
    const o = opts || {};
    let current = TIERS[o.tier] ? o.tier : 'standard';
    const now = typeof o.now === 'function' ? o.now : () => Date.now();
    return {
      tier: () => current,
      ask(question, askOpts) {
        const started = now();
        const learned = o.learner && typeof o.learner.learned === 'function' ? o.learner.learned() : null;
        const found = ask(pack, question, Object.assign({ limit: TIERS[current].limit, learned }, askOpts || {}));
        if (current === 'standard' && now() - started > SLOW_MS) current = 'lite';
        return found;
      },
    };
  }

  const api = Object.freeze({ build, facts, ask, suggest, snippet, tier, Asker, Learner, TIERS, SLOW_MS, NUDGE_MAX, words: (s) => words(s) });
  if (global) global.Avalon = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));

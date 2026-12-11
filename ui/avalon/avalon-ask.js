/**
 * js/avalon/avalon-ask.js - AVALON'S ASK BOX: the question box a project puts where a player reads its help. Generic,
 * like js/avalon/avalon.js beside it: it names no project, and `check:avalon` holds that.
 *
 * Why: the owner, 2026-12-09: a How to Play helper "available in all interfaces to help the end users with support where
 * they are at" (docs/AVALON.md).
 *
 *   Avalon.askBox({ asker, context, suggestions, onOpen, label, placeholder, empty, learner, doc }) -> element
 *     asker        an Avalon.Asker (its tier decides: 'standard' answers as the player types, 'lite' on Ask only)
 *     context      the place the player is in, handed to every ask
 *     suggestions  entries for "Ask about" buttons (Avalon.suggest), at most three shown
 *     onOpen       (entry, question) => void: the player picked an answer; the project opens that page
 *     label        the box's heading ("Ask about this place"); placeholder the input's hint
 *     empty        what the box says when nothing answers (default "No answer yet. Try other words.")
 *     learner      an Avalon.Learner: the box tells it what readers ask, open and find helpful ("Did this help?" under
 *                  each answer). It proposes only; Avalon.review is where a person approves.
 *     explain      (entry, question) => Promise<string|null>: an optional deeper answer, from the project's own
 *                  server or model (the engine makes no request itself). When given, each answer that is not a fact
 *                  gets an "Explain this" button; the text comes back as plain text under the answer, marked
 *                  `explainNote` (default "Reworded by AI from this page. The page itself is the rule."). A null, an
 *                  error or no answer in 15 s shows `explainNone` (default "No explanation right now.").
 *   Avalon.review(root, learner, { doc, onChange }) -> element: the approve/reject list for a learner's proposals.
 *   The element holds a search form, a polite live status and the answers: each answer's title, its snippet, its
 *   "Try this" examples when the entry has any (`tryThis`, a list of short things to try) and, when onOpen is given,
 *   an Open button. Enter asks, Escape clears. Its foot is always the "Powered by Avalon" badge.
 *   Avalon.badge(doc) -> element: "Powered by Avalon" with Avalon's small logo (the Eclipse Gate: a gold A,
 *     a crescent and a gold hex), drawn as SVG elements in the page itself: no picture file, no font, nothing fetched.
 *   Avalon.mount(root, { entries, synonyms, context, tier, hints, memory, ...askBox options })
 *     -> { box, pack, asker, learner } | null: with `memory` ({ read(), write(object) }, the project's own store) the
 *     box learns (Avalon.Learner); without it, it learns nothing and stores nothing.
 *     STANDALONE (the owner, 2026-12-09 12:50Z: "I need this as standalone. Not reaching back to this server"): one call
 *     builds the pack from the entries, judges the device's tier, makes the box and puts it in `root`. Everything
 *     Avalon needs is in the page: any site or tool can carry js/avalon/ and its own entries and run with no server.
 *
 * Edges: builds elements and text nodes only, never innerHTML, so nothing in a pack runs as markup. No network, no
 * storage, no timers but one 150 ms pause while the player types (standard tier) and the 15 s limit on `explain`.
 * Styles: js/avalon/avalon.css (16 px text at the least, 44 px targets). Held by `check:avalon`.
 */
(function (global) {
  'use strict';
  const A = global && global.Avalon;
  if (!A) return;
  // 150 ms: long enough that a fast typist does not ask once a letter, short enough to feel live.
  const TYPE_PAUSE_MS = 150;
  let made = 0;

  const SVG = 'http://www.w3.org/2000/svg';
  // Avalon's logo, ECLIPSE GATE (the owner's pick, 2026-12-09 13:19Z): a gold A cutting a crescent moon inside a gold hex,
  // the badge-size cut of the full mark (admin/partners/avalon.html has the large one). Shapes as [tag, attributes] on
  // a 120 x 120 grid; flat colours, no gradient ids, so any number of boxes on one page never share an id.
  const LOGO = [
    ['path', { d: 'M60 6 L106.8 33 V87 L60 114 L13.2 87 V33 Z', fill: '#0D0B17', stroke: '#D6B46A', 'stroke-width': 7 }],
    ['circle', { cx: 60, cy: 58, r: 30, fill: '#4B5BD6' }],
    ['circle', { cx: 69, cy: 50, r: 26, fill: '#0D0B17' }],
    ['path', { d: 'M60 28 L80 86 M60 28 L40 86 M49 68 H71', stroke: '#E9D29A', 'stroke-width': 9, fill: 'none', 'stroke-linecap': 'square' }],
  ];

  /** "Powered by Avalon" with the logo, as page elements (see the header). */
  function badge(docIn) {
    const doc = docIn || (global && global.document);
    if (!doc) return null;
    const foot = el(doc, 'p', 'avl__badge', null, { 'aria-label': 'Powered by Avalon' });
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('class', 'avl__logo');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const [tag, attrs] of LOGO) {
      const shape = doc.createElementNS(SVG, tag);
      for (const k of Object.keys(attrs)) shape.setAttribute(k, String(attrs[k]));
      svg.appendChild(shape);
    }
    foot.appendChild(svg);
    foot.appendChild(el(doc, 'span', 'avl__powered', 'Powered by'));
    foot.appendChild(el(doc, 'strong', 'avl__name', 'Avalon'));
    return foot;
  }

  function el(doc, tag, cls, text, attrs) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    for (const k of Object.keys(attrs || {})) node.setAttribute(k, attrs[k]);
    return node;
  }

  /** "Did this help?" with Yes and No; a tap tells the learner once and says thanks. */
  function helpRow(doc, learner, id, q) {
    const row = el(doc, 'p', 'avl__help');
    row.appendChild(el(doc, 'span', 'avl__help-label', 'Did this help?'));
    for (const [word, yes] of [['Yes', true], ['No', false]]) {
      const b = el(doc, 'button', 'avl__help-btn', word, { type: 'button' });
      b.addEventListener('click', () => {
        learner.helpful(id, q, yes);
        row.replaceChildren(el(doc, 'span', 'avl__help-label', 'Thanks. That helps Avalon learn.'));
      });
      row.appendChild(b);
    }
    return row;
  }

  /** "Explain this": asks the project's `explain` once, shows its plain text answer (or that there is none). */
  const EXPLAIN_WAIT_MS = 15000;
  function explainRow(doc, o, entry, q) {
    const wrap = el(doc, 'div', 'avl__explain');
    const b = el(doc, 'button', 'avl__explain-btn', 'Explain this', { type: 'button', 'aria-label': `Explain ${entry.title}` });
    b.addEventListener('click', () => {
      b.disabled = true;
      b.textContent = 'Asking...';
      let settled = false;
      let wait = null;
      const done = (text) => {
        if (settled) return;
        settled = true;
        if (wait) clearTimeout(wait);
        const t = typeof text === 'string' ? text.trim().slice(0, 1200) : '';
        if (t) wrap.replaceChildren(el(doc, 'p', 'avl__explain-text', t), el(doc, 'p', 'avl__explain-note', o.explainNote || 'Reworded by AI from this page. The page itself is the rule.'));
        else wrap.replaceChildren(el(doc, 'p', 'avl__explain-note', o.explainNone || 'No explanation right now.'));
      };
      wait = setTimeout(() => done(null), EXPLAIN_WAIT_MS);
      let asked;
      try { asked = o.explain(entry, q); } catch (err) { asked = null; }
      Promise.resolve(asked).then(done, () => done(null));
    });
    wrap.appendChild(b);
    return wrap;
  }

  /**
   * Avalon.review(root, learner, { doc, onChange }) -> element: the list a person approves learning from (newest
   * proposals the most seen first), each with Approve and Reject. Nothing learned counts until it is approved here.
   */
  function review(root, learner, opts) {
    const o = opts || {};
    const doc = o.doc || (root && root.ownerDocument) || (global && global.document);
    if (!root || !doc || !learner || typeof learner.proposals !== 'function') return null;
    const wrap = el(doc, 'section', 'avl avl--review', null, { 'aria-label': 'Avalon: learning to review' });
    const draw = () => {
      wrap.replaceChildren(el(doc, 'h4', 'avl__label', 'Learning to review'));
      const items = learner.proposals();
      if (!items.length) wrap.appendChild(el(doc, 'p', 'avl__status', 'Nothing waiting. New proposals appear as readers use the box.'));
      const list = el(doc, 'ol', 'avl__answers');
      const SAY = { link: 'should find', up: 'was answered well by', down: 'was not answered by' };
      for (const p of items) {
        const li = el(doc, 'li', 'avl__answer');
        li.appendChild(el(doc, 'p', 'avl__title', `"${p.word}" ${SAY[p.kind] || p.kind} "${p.title || p.id}"`));
        li.appendChild(el(doc, 'p', 'avl__snippet', `Seen ${p.seen} time${p.seen === 1 ? '' : 's'}`));
        for (const [word, act] of [['Approve', 'approve'], ['Reject', 'reject']]) {
          const b = el(doc, 'button', 'avl__help-btn', word, { type: 'button', 'aria-label': `${word} "${p.word}" for ${p.title || p.id}` });
          b.addEventListener('click', () => { learner[act](p.key); draw(); if (typeof o.onChange === 'function') o.onChange(); });
          li.appendChild(b);
        }
        list.appendChild(li);
      }
      wrap.appendChild(list);
    };
    draw();
    root.appendChild(wrap);
    return wrap;
  }

  /** The ask box (see the header). Returns null when there is no asker or no document. */
  function askBox(opts) {
    const o = opts || {};
    const doc = o.doc || (global && global.document);
    if (!doc || !o.asker) return null;
    made += 1;
    const id = `avl-q-${made}`;
    const box = el(doc, 'section', 'avl', null, { 'aria-label': o.label || 'Ask a question', 'data-avalon-tier': o.asker.tier() });
    box.appendChild(el(doc, 'h4', 'avl__label', o.label || 'Ask a question'));
    const form = el(doc, 'form', 'avl__form', null, { role: 'search' });
    const input = el(doc, 'input', 'avl__q', null, { id, type: 'search', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': o.label || 'Ask a question', placeholder: o.placeholder || 'Type a question' });
    const go = el(doc, 'button', 'avl__go', 'Ask', { type: 'submit' });
    form.append(input, go);
    box.appendChild(form);
    const status = el(doc, 'p', 'avl__status', null, { role: 'status', 'aria-live': 'polite' });
    const list = el(doc, 'ol', 'avl__answers');
    const chips = el(doc, 'div', 'avl__chips');
    const picks = (Array.isArray(o.suggestions) ? o.suggestions : []).slice(0, 3);
    if (picks.length) {
      chips.appendChild(el(doc, 'span', 'avl__chips-label', 'Ask about:'));
      for (const entry of picks) {
        const chip = el(doc, 'button', 'avl__chip', entry.title, { type: 'button' });
        chip.addEventListener('click', () => { input.value = entry.title; run(); });
        chips.appendChild(chip);
      }
      box.appendChild(chips);
    }
    box.append(status, list, badge(doc));

    const learner = o.learner && typeof o.learner.miss === 'function' ? o.learner : null;
    function run(asked) {
      const q = input.value.trim();
      list.replaceChildren();
      box.setAttribute('data-avalon-tier', o.asker.tier());
      if (!q) { status.textContent = ''; return; }
      const found = o.asker.ask(q, { context: o.context });
      // the learner hears a miss only when the reader asked on purpose (Ask or Enter), never a half-typed word
      if (learner && asked && !found.length) learner.miss(q);
      status.textContent = found.length ? `${found.length} answer${found.length === 1 ? '' : 's'}` : (o.empty || 'No answer yet. Try other words.');
      for (const hit of found) {
        const item = el(doc, 'li', 'avl__answer');
        item.appendChild(el(doc, 'p', 'avl__title', hit.entry.title));
        // a fact shows its value plainly first (Avalon.facts), then the words around it
        if (hit.entry.fact) {
          const fact = el(doc, 'p', 'avl__fact');
          fact.appendChild(el(doc, 'strong', 'avl__fact-value', hit.entry.fact.value));
          if (hit.entry.fact.unit) fact.appendChild(el(doc, 'span', 'avl__fact-unit', ` ${hit.entry.fact.unit}`));
          item.appendChild(fact);
          if (hit.entry.fact.note) item.appendChild(el(doc, 'p', 'avl__snippet', hit.entry.fact.note));
        } else {
          item.appendChild(el(doc, 'p', 'avl__snippet', hit.snippet));
        }
        const tries = Array.isArray(hit.entry.tryThis) ? hit.entry.tryThis.filter(Boolean).slice(0, 4) : [];
        if (tries.length) {
          const tryBox = el(doc, 'div', 'avl__try');
          tryBox.appendChild(el(doc, 'p', 'avl__try-label', 'Try this'));
          const steps = el(doc, 'ul', 'avl__try-list');
          for (const t of tries) steps.appendChild(el(doc, 'li', 'avl__try-item', t));
          tryBox.appendChild(steps);
          item.appendChild(tryBox);
        }
        // Open only where the project has a page to open (a standalone box may hold the whole answer itself, and an
        // entry with no ref, like a fact, has no page)
        if (typeof o.onOpen === 'function' && hit.entry.ref != null) {
          const open = el(doc, 'button', 'avl__open', 'Open this page', { type: 'button', 'aria-label': `Open ${hit.entry.title}` });
          open.addEventListener('click', () => { if (learner) learner.picked(hit.entry.id); o.onOpen(hit.entry, q); });
          item.appendChild(open);
        }
        // "Explain this" (only where the project gives `explain`, never on a fact: a number is shown as it is)
        if (typeof o.explain === 'function' && !hit.entry.fact) item.appendChild(explainRow(doc, o, hit.entry, q));
        // "Did this help?" (a learner only, never on a fact): the answer to it is a proposal until a person OKs it
        if (learner && !hit.entry.fact) item.appendChild(helpRow(doc, learner, hit.entry.id, q));
        list.appendChild(item);
      }
    }

    let pause = null;
    form.addEventListener('submit', (ev) => { ev.preventDefault(); if (pause) { clearTimeout(pause); pause = null; } run(true); });
    input.addEventListener('input', () => {
      if (o.asker.tier() !== 'standard') return; // lite: answers on Ask only
      if (pause) clearTimeout(pause);
      pause = setTimeout(() => { pause = null; run(); }, TYPE_PAUSE_MS);
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && input.value) { ev.stopPropagation(); input.value = ''; run(); }
    });
    return box;
  }

  /** The standalone mount (see the header). Returns null without a root, a document or any entry. */
  function mount(root, opts) {
    const o = opts || {};
    const doc = o.doc || (root && root.ownerDocument) || (global && global.document);
    if (!root || !doc) return null;
    const pack = A.build(o.entries, { synonyms: o.synonyms });
    if (!pack.entries.length) return null;
    const perf = global && global.performance;
    const tier = A.TIERS[o.tier] ? o.tier : A.tier({ hints: o.hints }).tier;
    // self-improving only where the project gives Avalon a memory (the engine stores nothing itself)
    const learner = o.memory && typeof A.Learner === 'function' ? A.Learner(pack, { memory: o.memory }) : null;
    const asker = A.Asker(pack, { tier, learner, now: perf && typeof perf.now === 'function' ? () => perf.now() : undefined });
    const box = askBox(Object.assign({}, o, { doc, asker, learner, suggestions: o.suggestions || A.suggest(pack, o.context, 3) }));
    if (box) root.appendChild(box);
    return { box, pack, asker, learner };
  }

  global.Avalon = Object.freeze(Object.assign({}, A, { askBox, badge, mount, review }));
})(typeof window !== 'undefined' ? window : null);

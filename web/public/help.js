// help.js - runs the Admin suite's Help (help.html): the whole guide from the help pack (window.HELP_PACK, made from
// ui/help.html, so every sentence is one Samantha's voice was recorded from). The Admin suite's own sections come
// first and open; then the app's guides, the full user's manual (with pictures of the real screens) and the training
// course, each section folded until opened. Each section has Play lesson (Samantha
// reads it aloud one step at a time, WebSam.lesson) and, for a page of the Admin, Show me (its walkthrough).
// Flow: DOMContentLoaded -> draw the search box, the groups and their sections -> open the section named in the
// address. Built with DOM calls and textContent only. Works with: web/public/help.html, websam.js, ui/help-pack.js,
// ui/help/img/ (served by routes.mjs as shared files), ui/webtours.js (the walks).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = window.Suite.el;
  // Which Admin page each Admin section shows, for its Show me button (the page's walk in ui/webtours.js).
  const SHOW = {
    'm-adminsuite': 'home',
    'm-devices': 'devices',
    'm-admflows': 'jobs',
    'm-webadmin': 'home',
    'm-webput': 'home',
  };
  // The groups, in order: a test on the section id, a title and whether its sections start open.
  const GROUPS = [
    { title: 'The Admin suite', test: (id, W) => W.IDS.includes(id), open: true },
    { title: "The full user's manual", test: (id) => /^u-/.test(id) },
    { title: 'The training course', test: (id) => /^t-/.test(id) },
    { title: 'Guides for DreamSuite on your PC', test: () => true },
  ];
  // Draws one section's words: its steps (with any commands to copy) or its text, then its pictures.
  function body(e) {
    const out = [];
    if (e.steps && e.steps.length) {
      const lead = e.text.slice(0, Math.max(0, e.text.indexOf(e.steps[0].title))).trim();
      if (lead) out.push(el('p', null, lead));
      for (const st of e.steps) {
        const d = el('div', 'lesson');
        d.append(el('h4', null, st.title), el('p', null, st.text));
        for (const c of st.code || []) {
          const pre = el('pre');
          pre.append(el('code', null, c));
          d.append(pre);
        }
        out.push(d);
      }
    } else out.push(el('p', null, e.text));
    for (const c of e.code || []) {
      const pre = el('pre');
      pre.append(el('code', null, c));
      out.push(pre);
    }
    for (const p of e.pics || []) {
      const f = el('figure', 'shot');
      const img = el('img');
      img.src = '/' + p.src;
      img.alt = p.alt;
      img.loading = 'lazy';
      f.append(img, el('figcaption', null, p.alt));
      out.push(f);
    }
    return out;
  }
  // Draws one section: open (the Admin's own) or folded, with Play lesson and, where it fits, Show me.
  function section(e, open) {
    const W = window.WebSam;
    const s = el('section', 'panel gap');
    s.id = e.id;
    const tools = el('p', 'row');
    const play = el('button', 'ghost', 'Play lesson');
    play.type = 'button';
    play.addEventListener('click', () => W.lesson(e));
    tools.append(play);
    if (SHOW[e.id]) {
      const show = el('button', 'ghost', 'Show me');
      show.type = 'button';
      show.setAttribute('aria-label', 'Show me: ' + e.title);
      show.addEventListener('click', () => {
        const pg = SHOW[e.id];
        if (pg === 'help') W.walk('help');
        else location.href = '/web/' + pg + '.html?walk=1';
      });
      tools.append(show);
    }
    if (open) {
      s.append(el('h2', null, e.title), tools, ...body(e));
      return s;
    }
    const d = el('details');
    const sum = el('summary');
    sum.append(el('h3', 'inline', e.title));
    d.append(sum, tools, ...body(e));
    s.append(d);
    return s;
  }
  // Draws the contents and every group of sections.
  function draw() {
    const W = window.WebSam;
    const H = window.HELP_PACK;
    if (!W || !H) return;
    const left = H.entries.slice();
    const parts = [];
    for (const g of GROUPS) {
      const mine =
        g === GROUPS[0]
          ? W.IDS.map((id) => left.find((e) => e.id === id)).filter(Boolean)
          : left.filter((e) => g.test(e.id, W));
      mine.forEach((e) => left.splice(left.indexOf(e), 1));
      if (mine.length) parts.push({ g, list: mine });
    }
    $('hp-toc').replaceChildren(
      ...parts.map((p, i) => {
        const li = el('li');
        const a = el('a', 'ghost', p.g.title + ' (' + p.list.length + ')');
        a.href = '#hp-g' + i;
        li.append(a);
        return li;
      }),
    );
    $('hp-doc').replaceChildren(
      ...parts.map((p, i) => {
        const box = el('div', 'hp-group');
        box.id = 'hp-g' + i;
        box.append(el('h2', 'hp-group__h', p.g.title), ...p.list.map((e) => section(e, !!p.g.open)));
        return box;
      }),
    );
    // The search box asks Samantha (her answers come from every section above, offline).
    $('hp-ask').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const q = $('hp-q').value.trim();
      if (q) {
        W.ask(q);
        $('hp-q').value = '';
      }
    });
    const want = decodeURIComponent(location.hash.slice(1));
    const t = want && document.getElementById(want);
    if (t) {
      const d = t.querySelector('details');
      if (d) d.open = true;
      t.scrollIntoView();
    }
  }
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('help'));
  document.addEventListener('DOMContentLoaded', draw);
})();

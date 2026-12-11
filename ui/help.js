// The help page's search (2026-12-11): Avalon, the kit's own offline engine (ui/avalon/, copied by tools/sync-kit.mjs).
// Each <section> on the page is one entry: its id, its heading, its words and its data-words. Opening an answer scrolls
// to that section and marks it. No network, no storage (no memory is handed in, so it learns nothing), no HTML strings.
'use strict';
(() => {
  const A = window.Avalon;
  const root = document.getElementById('ask');
  if (!A || !root || typeof A.mount !== 'function') return;
  const sections = Array.from(document.querySelectorAll('.doc section[id]'));
  const entries = sections.map((s) => {
    const h = s.querySelector('h2');
    const body = Array.from(s.querySelectorAll('p, dd, dt, li, blockquote')).map((n) => n.textContent).join(' ');
    return { id: s.id, title: h ? h.textContent : s.id, text: body, keywords: (s.dataset.words || '').split(' ').filter(Boolean), ref: s.id };
  });
  let lit = null;
  function open(entry) {
    const s = document.getElementById(entry.ref || entry.id);
    if (!s) return;
    if (lit) lit.classList.remove('hit');
    s.classList.add('hit');
    lit = s;
    s.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  const synonyms = { key: ['keys', 'vault'], log: ['logs', 'runs'], remove: ['uninstall'], agent: ['agents'], rhe: ['reactive'], error: ['trouble'],
    workspace: ['folder', 'drive'], chart: ['charts', 'graph'], gate: ['kpi', 'pass', 'fail'], optional: ['addon', 'extras', 'install'] };
  A.mount(root, {
    entries,
    synonyms,
    label: 'Search the help',
    placeholder: 'Ask, for example: where do my keys go',
    empty: 'Nothing in the help answers that yet. Try other words.',
    onOpen: (entry) => open(entry),
  });

  // SAMANTHA (Goliath, 2026-12-11): a chat over the same entries and the same engine. Each answer is the best matching
  // section's most fitting sentences, with a button to read all of it and up to two more to look at. Text only, built
  // with DOM calls; nothing leaves the page and nothing is kept after it closes.
  const pack = A.build(entries, { synonyms });
  const sam = document.getElementById('sam');
  const launch = document.getElementById('sam-launch');
  const log = document.getElementById('sam-log');
  const q = document.getElementById('sam-q');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!sam || !launch || !log || !q || typeof A.build !== 'function' || typeof A.ask !== 'function') return;
  function bubble(who, parts) {
    const li = document.createElement('li');
    li.className = 'sam__msg sam__msg--' + who;
    parts.forEach((p) => li.append(p));
    log.append(li);
    log.scrollTop = log.scrollHeight;
    return li;
  }
  const para = (t) => { const p = document.createElement('p'); p.textContent = t; return p; };
  function chip(title, entry) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'sam__chip'; b.textContent = title;
    b.addEventListener('click', () => entry ? open(entry) : ask(title));
    return b;
  }
  function chips(list) { const d = document.createElement('div'); d.className = 'sam__chips'; list.forEach((c) => d.append(c)); return d; }
  function answer(question) {
    const found = A.ask(pack, question, { limit: 3 });
    if (!found.length) {
      return [para('I could not find that in the manual. Try other words, or pick one of these:'),
        chips(['Where do my keys go?', 'Set it up', 'Gate health', 'Move my workspace'].map((t) => chip(t)))];
    }
    const top = found[0];
    const out = [para('Here is what the manual says in "' + top.entry.title + '":'), para(top.snippet)];
    const read = document.createElement('button');
    read.type = 'button'; read.className = 'sam__read'; read.textContent = 'Read the whole section';
    read.addEventListener('click', () => open(top.entry));
    out.push(read);
    if (found.length > 1) { out.push(para('You might also like:')); out.push(chips(found.slice(1).map((f) => chip(f.entry.title, f.entry)))); }
    return out;
  }
  function ask(text) {
    const t = String(text || '').trim().slice(0, 300);
    if (!t) return;
    bubble('me', [para(t)]);
    const typing = bubble('her', [Object.assign(document.createElement('span'), { className: 'sam__typing', textContent: '' })]);
    typing.setAttribute('aria-label', 'Samantha is typing');
    setTimeout(() => { typing.remove(); bubble('her', answer(t)); }, reduced ? 0 : 450);
  }
  function show(on) {
    sam.hidden = !on;
    launch.hidden = on;
    launch.setAttribute('aria-expanded', String(on));
    if (on) {
      if (!log.children.length) bubble('her', [para('Hi, I am Samantha. Ask me anything about DreamSuite Harness Studio: setup, your keys, the workspace, the charts or what Harness Engineering is.'),
        chips(['How do I set it up?', 'Where do my keys go?', 'What is RHE?'].map((t) => chip(t)))]);
      q.focus();
    } else launch.focus();
  }
  launch.addEventListener('click', () => show(true));
  document.getElementById('sam-close').addEventListener('click', () => show(false));
  sam.addEventListener('keydown', (e) => { if (e.key === 'Escape') show(false); });
  if (location.hash === '#samantha') show(true);
  document.getElementById('sam-form').addEventListener('submit', (e) => { e.preventDefault(); ask(q.value); q.value = ''; });
})();

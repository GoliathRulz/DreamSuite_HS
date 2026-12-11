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
  A.mount(root, {
    entries,
    synonyms: { key: ['keys', 'vault'], log: ['logs', 'runs'], remove: ['uninstall'], agent: ['agents'], rhe: ['reactive'], error: ['trouble'] },
    label: 'Search the help',
    placeholder: 'Ask, for example: where do my keys go',
    empty: 'Nothing in the help answers that yet. Try other words.',
    onOpen: (entry) => open(entry),
  });
})();

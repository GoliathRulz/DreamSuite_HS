// harness/amazing3d/studio/help.js - GENERATED: How to Use: every topic, Try this, and the Ask box on Avalon (no network, no key).
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/STUDIO-GUIDE.md).
(function (global) {
  'use strict';
  const doc = global.document;
  const S = global.A3DStudio;
  const P = global.A3DHelpPack;
  const body = doc.getElementById('a3s-help-body');
  if (!S || !P || !body) return;
  const dlg = body.closest('dialog');

  function h(tag, cls, text) { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  const byId = new Map(P.entries.map((e) => [e.id, e]));
  const wsName = (id) => { const w = S.WORKSPACES.find((x) => x.id === id); return w ? w.name : id; };

  body.textContent = '';
  const askWrap = h('section', 'a3h-ask'); askWrap.setAttribute('aria-label', 'Ask about Amazing3D');
  const askHost = h('div', 'a3h-ask-host'); askHost.id = 'a3h-ask';
  const here = h('div', 'a3h-here'); here.id = 'a3h-here';
  askWrap.append(askHost, here);
  const toc = h('nav', 'a3h-toc'); toc.setAttribute('aria-label', 'Topics'); toc.id = 'a3h-toc';
  const topics = h('div', 'a3h-topics'); topics.id = 'a3h-topics';
  body.append(askWrap, toc, topics);

  function block(b) {
    if (b.p != null) return h('p', null, b.p);
    if (b.ul || b.ol) { const l = h(b.ul ? 'ul' : 'ol'); for (const t of (b.ul || b.ol)) l.appendChild(h('li', null, t)); return l; }
    if (b.table) {
      const t = h('table', 'a3h-table'); const [head, ...rows] = b.table;
      const tr = h('tr'); for (const c of head) tr.appendChild(h('th', null, c)); const th = h('thead'); th.appendChild(tr); t.appendChild(th);
      const tb = h('tbody'); for (const r of rows) { const row = h('tr'); for (const c of r) row.appendChild(h('td', null, c)); tb.appendChild(row); } t.appendChild(tb);
      return t;
    }
    return h('p');
  }
  const details = new Map();
  for (const sec of P.sections) {
    const tocGroup = h('div', 'a3h-toc-group'); tocGroup.appendChild(h('span', 'a3h-toc-title', sec.title));
    const wrap = h('section', 'a3h-section'); wrap.appendChild(h('h3', null, sec.title));
    for (const id of sec.ids) {
      const e = byId.get(id); if (!e) continue;
      const d = h('details', 'a3h-topic'); d.id = 'a3h-' + id;
      const sum = h('summary', null, e.title);
      if (e.context.length) sum.appendChild(h('span', 'a3h-ws', e.context.map(wsName).join(', ')));
      d.appendChild(sum);
      for (const b of e.blocks) d.appendChild(block(b));
      if (e.tryThis.length) {
        const t = h('aside', 'a3h-try'); t.setAttribute('aria-label', 'Try this'); t.appendChild(h('h4', null, 'Try this'));
        const ol = h('ol'); for (const x of e.tryThis) ol.appendChild(h('li', null, x)); t.appendChild(ol); d.appendChild(t);
      }
      wrap.appendChild(d); details.set(id, d);
      const link = h('button', 'a3h-chip', e.title); link.type = 'button'; link.addEventListener('click', () => show(id)); tocGroup.appendChild(link);
    }
    topics.appendChild(wrap); toc.appendChild(tocGroup);
  }

  function show(id) {
    const d = details.get(id); if (!d) return false;
    d.open = true;
    d.scrollIntoView({ block: 'start', behavior: global.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    d.classList.add('a3h-hit'); global.setTimeout(() => d.classList.remove('a3h-hit'), 1600);
    const s = d.querySelector('summary'); if (s) s.focus({ preventScroll: true });
    return true;
  }

  const entries = P.entries.map((e) => ({ id: e.id, title: e.title, text: e.text, context: e.context, keywords: e.keywords, tryThis: e.tryThis, ref: e.id }));
  let mountedFor = null; let mounted = null;
  function mountAsk(ws) {
    const A = global.Avalon;
    if (!A || typeof A.mount !== 'function') { askHost.textContent = ''; askHost.appendChild(h('p', 'a3h-note', 'The Ask box needs Avalon (js/avalon/). Every topic is below.')); mountedFor = ws; return; }
    askHost.textContent = '';
    mounted = A.mount(askHost, {
      entries, synonyms: P.synonyms, context: ws,
      label: 'Ask about Amazing3D',
      placeholder: 'For example: how do I make the seven views?',
      onOpen: (entry) => show(entry.id),
    });
    mountedFor = ws;
  }
  function drawHere(ws) {
    here.textContent = '';
    const list = P.entries.filter((e) => e.context.includes(ws)).slice(0, 4);
    if (!list.length) return;
    here.appendChild(h('span', 'a3h-here-title', 'In ' + wsName(ws) + ':'));
    for (const e of list) { const b = h('button', 'a3h-chip', e.title); b.type = 'button'; b.addEventListener('click', () => show(e.id)); here.appendChild(b); }
  }

  function open(topic) {
    const ws = S.state().ws;
    if (ws !== mountedFor) { mountAsk(ws); drawHere(ws); }
    if (!dlg.open) dlg.showModal();
    if (typeof topic === 'string' && show(topic)) return;
    const input = askHost.querySelector('input, textarea'); if (input) input.focus();
  }

  function inline(where, ws, label) {
    const A = global.Avalon; if (!where || !A || typeof A.mount !== 'function') return null;
    const host = h('div', 'a3h-inline'); host.dataset.ws = ws; host.id = 'a3h-inline-' + ws;
    const head = where.querySelector(':scope > h2'); if (head) head.after(host); else where.prepend(host);
    A.mount(host, { entries, synonyms: P.synonyms, context: ws, label, placeholder: 'Ask how, for example: why does my sheet say Not yet?', onOpen: (entry) => open(entry.id) });
    return host;
  }
  inline(doc.getElementById('pic'), 'picture', 'Ask about making a character from pictures');
  inline(doc.querySelector('.a3d-insp'), 'build', 'Ask about building');

  global.A3DHelp = Object.freeze({ open, show, topics: () => P.entries.map((e) => e.id), avalon: () => mounted });
})(typeof window !== 'undefined' ? window : globalThis);

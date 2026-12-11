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

  // DIAGRAM BOXES (Goliath, 2026-12-11: "each box clickable and says what is does and has the option to go to a section
  // in help and explains in deep detail what that step does"). Each box names its section in data-step; clicking it (or
  // Enter or Space on it) opens a small card with the section's title and first paragraph and a button to read all of
  // it. Built with DOM calls and textContent only.
  let pop = null; let popFrom = null;
  function closePop(back) {
    if (!pop) return;
    pop.remove(); pop = null;
    document.querySelectorAll('.fig [data-step].on').forEach((n) => n.classList.remove('on'));
    if (back && popFrom) popFrom.focus();
    popFrom = null;
  }
  function openPop(node) {
    const sec = document.getElementById(node.dataset.step);
    if (!sec) return;
    closePop(false);
    const h = sec.querySelector('h2');
    const first = sec.querySelector('p');
    pop = document.createElement('div');
    pop.className = 'step-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', h ? h.textContent : 'Step');
    const t = document.createElement('h3'); t.textContent = h ? h.textContent : '';
    const p = document.createElement('p'); p.textContent = first ? first.textContent : '';
    const go = document.createElement('button'); go.type = 'button'; go.className = 'step-pop__go'; go.textContent = 'Read the full explanation';
    go.addEventListener('click', () => { closePop(false); open({ id: sec.id }); });
    const x = document.createElement('button'); x.type = 'button'; x.className = 'step-pop__x'; x.setAttribute('aria-label', 'Close'); x.textContent = '\u00d7';
    x.addEventListener('click', () => closePop(true));
    pop.append(x, t, p, go);
    document.body.append(pop);
    node.classList.add('on'); popFrom = node;
    place();
    go.focus({ preventScroll: true });
  }
  // The card follows its box as the page scrolls, and closes once the box is out of sight.
  function place() {
    if (!pop || !popFrom) return;
    const r = popFrom.getBoundingClientRect(); const w = pop.offsetWidth; const ph = pop.offsetHeight;
    if (r.bottom < 0 || r.top > window.innerHeight) { closePop(false); return; }
    const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), window.innerWidth - w - 12);
    let top = r.bottom + 10;
    if (top + ph > window.innerHeight - 12) top = Math.max(12, r.top - ph - 10);
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
  }
  document.querySelectorAll('.fig [data-step]').forEach((node) => {
    const sec = document.getElementById(node.dataset.step);
    if (!sec) return;
    const h = sec.querySelector('h2');
    node.setAttribute('tabindex', '0'); node.setAttribute('role', 'button');
    node.setAttribute('aria-label', (h ? h.textContent : 'Step') + ': what it does');
    node.addEventListener('click', (e) => { e.stopPropagation(); openPop(node); });
    node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPop(node); } });
  });
  document.querySelectorAll('.fig').forEach((f) => {
    if (!f.querySelector('[data-step]')) return;
    const tip = document.createElement('p'); tip.className = 'tap'; tip.textContent = 'Click any box to see what it does.';
    f.append(tip);
  });
  document.addEventListener('click', (e) => { if (pop && !pop.contains(e.target)) closePop(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) closePop(true); });
  window.addEventListener('resize', place);
  document.addEventListener('scroll', place, { passive: true, capture: true });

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
  // HER VOICE (Goliath, 2026-12-11: "use this voice for the Chatbot ... I want it completely offline"). The sentences of
  // this page and a few fixed phrases were spoken once ahead of time in the standard voice (tools/samantha-voice.mjs)
  // and ship as clips in ui/voice/. When the optional speech engine is installed and on (Settings, Goliath 2026-12-11:
  // "let's go full"), anything without a clip is spoken by the engine inside the app (offline, same voice); the next
  // sentence is made while the one before plays. The speaker button mutes her; nothing is kept after the page closes.
  const V = window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines ? window.SAMANTHA_VOICE.lines : {};
  const vKeys = Object.keys(V);
  const vBtn = document.getElementById('sam-voice');
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  let engine = false;
  let speak = true; let queue = []; let player = null; let src = null; let ctx = null; let gen = 0;
  const cut = (t) => (String(t).match(/[^.!?]+[.!?]*\s*/g) || [String(t)]).map((s) => s.trim()).filter(Boolean);
  const bare = (t) => String(t).trim().replace(/^\.\.\./, '').replace(/\.\.\.$/, '').trim();
  function clipFor(t) {
    const s = bare(t);
    if (!s) return null;
    if (V[s]) return V[s];
    const k = vKeys.find((x) => x.startsWith(s));
    return k ? V[k] : null;
  }
  function hush() {
    gen++; queue = [];
    if (player) { player.onended = null; player.pause(); player = null; }
    if (src) { src.onended = null; try { src.stop(); } catch (e) { /* already stopped */ } src = null; }
  }
  function made(item) {
    if (!item.p) {
      ctx = ctx || new AudioContext();
      item.p = invoke('speech_say', { text: item.text }).then((b) => ctx.decodeAudioData(b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer));
      item.p.catch(() => {});
    }
    return item.p;
  }
  function next() {
    const my = gen;
    const item = queue.shift();
    if (!item) { player = null; return; }
    if (item.text) made(item);
    if (queue[0] && queue[0].text) made(queue[0]);
    if (item.clip) {
      player = new Audio('voice/' + item.clip);
      player.onended = next;
      player.play().catch(() => { player = null; queue = []; });
      return;
    }
    made(item).then((buf) => {
      if (my !== gen) return;
      src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      src.onended = () => { src = null; if (my === gen) next(); };
      src.start();
    }).catch(() => { if (my === gen) next(); });
  }
  function say(texts) {
    hush();
    if (!speak) return;
    queue = texts.flatMap((t) => {
      const whole = clipFor(t);
      if (whole) return [{ clip: whole }];
      return cut(t).map((s) => { const c = clipFor(s); return c ? { clip: c } : (engine && bare(s) ? { text: bare(s) } : null); }).filter(Boolean);
    });
    next();
  }
  function showButton() {
    if (!vBtn || !vBtn.hidden) return;
    vBtn.hidden = false;
    vBtn.addEventListener('click', () => {
      speak = !speak;
      vBtn.setAttribute('aria-pressed', String(speak));
      vBtn.title = speak ? 'Voice on: click to mute' : 'Voice off: click to hear her';
      if (!speak) hush();
    });
  }
  if (vKeys.length) showButton();
  if (invoke) invoke('speech_status').then((s) => { engine = !!(s && s.chosen && s.installed); if (engine) showButton(); }).catch(() => {});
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
      say(['I could not find that in the manual. Try other words, or pick one of these:']);
      return [para('I could not find that in the manual. Try other words, or pick one of these:'),
        chips(['Where do my keys go?', 'Set it up', 'Gate health', 'Move my workspace'].map((t) => chip(t)))];
    }
    const top = found[0];
    say(['Here is what the manual says in "' + top.entry.title + '":', top.snippet].concat(found.length > 1 ? ['You might also like:'] : []));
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
      if (!log.children.length) say(['Hi, I am Samantha. Ask me anything about DreamSuite Harness Studio: setup, your keys, the workspace, the charts or what Harness Engineering is.']);
      if (!log.children.length) bubble('her', [para('Hi, I am Samantha. Ask me anything about DreamSuite Harness Studio: setup, your keys, the workspace, the charts or what Harness Engineering is.'),
        chips(['How do I set it up?', 'Where do my keys go?', 'What is RHE?'].map((t) => chip(t)))]);
      q.focus();
    } else { hush(); launch.focus(); }
  }
  launch.addEventListener('click', () => show(true));
  document.getElementById('sam-close').addEventListener('click', () => show(false));
  sam.addEventListener('keydown', (e) => { if (e.key === 'Escape') show(false); });
  if (location.hash === '#samantha') show(true);
  document.getElementById('sam-form').addEventListener('submit', (e) => { e.preventDefault(); ask(q.value); q.value = ''; });
})();

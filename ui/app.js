// The window's only script. It calls the app's two commands and draws what they return; it sends no arguments,
// so nothing here can steer the engine. Text is set with textContent only (never HTML).
'use strict';
(() => {
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stations = Array.from(document.querySelectorAll('#stations li'));

  function lightLine(on) {
    stations.forEach((li, i) => {
      if (!on) { li.classList.remove('lit'); return; }
      // Pacing: each station lights long enough to be seen; reduced motion lights them all at once.
      setTimeout(() => li.classList.add('lit'), reduced ? 0 : i * 140);
    });
  }

  function setState(kind, words) { const p = $('engine-state'); p.dataset.state = kind; p.textContent = words; }

  function drawSteps(steps) {
    const ul = $('steps');
    ul.replaceChildren();
    steps.forEach((s, i) => {
      const li = document.createElement('li');
      li.style.animationDelay = reduced ? '0s' : (i * 70) + 'ms';
      const state = document.createElement('span');
      state.className = 'state ' + (['done', 'todo', 'later'].includes(s.state) ? s.state : 'todo');
      state.textContent = s.state;
      const body = document.createElement('div');
      const t = document.createElement('div'); t.className = 'title'; t.textContent = s.title;
      const d = document.createElement('div'); d.className = 'detail'; d.textContent = s.detail;
      body.append(t, d);
      li.append(state, body);
      ul.append(li);
    });
  }

  async function check() {
    const btn = $('recheck');
    btn.disabled = true;
    $('error').hidden = true;
    setState('busy', 'Checking');
    lightLine(false);
    try {
      const s = await invoke('engine_status');
      $('kit').textContent = s.kit_version + ' (manifest verified)';
      $('node').textContent = s.node_version;
      $('workspace').textContent = s.workspace;
      drawSteps(s.steps);
      setState('ok', 'Running');
      lightLine(true);
    } catch (err) {
      $('error').textContent = String(err);
      $('error').hidden = false;
      setState('bad', 'Stopped');
    } finally {
      btn.disabled = false;
    }
  }

  // KIT RELEASES (2026-12-11): the chart and the newest five, from the kit's own change log (the app checks the kit
  // against its manifest before it reads it). The chart is drawn with DOM calls, never HTML strings.
  const SVG = 'http://www.w3.org/2000/svg';
  function el(name, attrs, text) {
    const n = document.createElementNS(SVG, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function weekStart(d) { const t = new Date(d + 'T00:00:00Z'); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day); return t; }
  function drawReleases(list) {
    $('rel-count').textContent = list.length + ' releases since ' + (list.length ? list[list.length - 1].date : '');
    const WEEKS = 8;
    const last = weekStart(list.length ? list[0].date : new Date().toISOString().slice(0, 10));
    const weeks = [];
    for (let i = WEEKS - 1; i >= 0; i--) { const w = new Date(last); w.setUTCDate(w.getUTCDate() - 7 * i); weeks.push({ start: w, n: 0 }); }
    for (const r of list) {
      const w = weekStart(r.date).getTime();
      const hit = weeks.find((x) => x.start.getTime() === w);
      if (hit) hit.n += 1;
    }
    const svg = $('rel-chart');
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const defs = el('defs', {});
    const g = el('linearGradient', { id: 'rel-grad', x1: '0', y1: '0', x2: '0', y2: '1' });
    g.append(el('stop', { offset: '0', 'stop-color': '#ff9ed8' }), el('stop', { offset: '1', 'stop-color': '#b9a3ff' }));
    defs.append(g);
    svg.append(defs);
    const max = Math.max(1, ...weeks.map((w) => w.n));
    const slot = 400 / WEEKS, bw = slot * 0.56, top = 18, h = 70;
    svg.append(el('line', { class: 'base', x1: 0, x2: 400, y1: top + h, y2: top + h }));
    weeks.forEach((w, i) => {
      const bh = Math.round((w.n / max) * h);
      const x = i * slot + (slot - bw) / 2;
      const bar = el('rect', { class: 'bar', x: x.toFixed(1), y: top + h - bh, width: bw.toFixed(1), height: Math.max(bh, w.n ? 2 : 0), rx: 4 });
      bar.append(el('title', {}, w.n + ' in the week of ' + w.start.toISOString().slice(5, 10)));
      svg.append(bar);
      if (w.n) svg.append(el('text', { class: 'val', x: (x + bw / 2).toFixed(1), y: top + h - bh - 5, 'text-anchor': 'middle' }, String(w.n)));
      const label = w.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
      svg.append(el('text', { class: 'axis', x: (x + bw / 2).toFixed(1), y: top + h + 20, 'text-anchor': 'middle' }, label));
    });
    $('rel-cap').textContent = 'Releases per week, last ' + WEEKS + ' weeks, from the kit\'s own change log.';
    const ol = $('rel-list');
    ol.replaceChildren();
    list.slice(0, 5).forEach((r, i) => {
      const li = document.createElement('li');
      li.style.animationDelay = reduced ? '0s' : (i * 70) + 'ms';
      const v = document.createElement('span'); v.className = 'rel__v'; v.textContent = r.version;
      const d = document.createElement('span'); d.className = 'rel__d'; d.textContent = r.date;
      const t = document.createElement('span'); t.className = 'rel__s'; t.textContent = r.summary;
      li.append(v, d, t);
      ol.append(li);
    });
  }
  async function loadReleases() {
    try { drawReleases(await invoke('kit_releases')); }
    catch (err) { $('rel-count').textContent = ''; $('rel-cap').textContent = 'The release log could not be read: ' + String(err); }
  }

  async function start() {
    if (!invoke) { setState('bad', 'No app bridge'); return; }
    try {
      const info = await invoke('app_info');
      $('versions').textContent = 'App ' + info.app_version + ' · Kit ' + (info.kit_version || 'missing');
      $('workspace').textContent = info.workspace;
    } catch (err) { $('versions').textContent = String(err); }
    $('recheck').addEventListener('click', check);
    loadReleases();
    // About: the one outside page this window can open, a fixed address held in the app (open_game takes no argument).
    $('play-game').addEventListener('click', () => { invoke('open_game').catch((err) => { $('error').textContent = String(err); $('error').hidden = false; }); });
    // About is a popup from the header button (Goliath, 2026-12-10: the front spot is for work, not a note). A native
    // <dialog>: Escape closes it, focus returns to the button, and a click on the dimmed backdrop closes it too.
    const dlg = $('about-dlg');
    const menu = $('menu');
    $('about-open').addEventListener('click', () => { menu.open = false; dlg.showModal(); });
    $('menu-recheck').addEventListener('click', () => { menu.open = false; check(); });
    $('menu-play').addEventListener('click', () => { menu.open = false; $('play-game').click(); });
    // The menu closes on Escape and on a click outside it, as a menu should.
    document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    menu.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
    $('about-close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    check();
  }
  start();
})();

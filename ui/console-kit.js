// CONSOLE SCREENS, first part: the pieces every console screen shares. The app's own Runs, The line, Suites, Speed,
// Team board, Channels, Reactor, Amazing3D and VR screens read the same books the kit's Console and Admin keep,
// counted by the kit's own code. Every screen opens with an In short line, then number tiles, a filter row, a paged
// list (20 a page) and, for a row, a detail drawer beside it. Everything is written with textContent.
// Flow: this part builds tiles, selects, search, tables, the drawer, the frame and the chart panels and puts them on
// window.DSConsole; ui/console-ops.js and ui/console-board.js draw the screens with them; ui/console.js loads a
// section and picks its screen. A filter change redraws from the answer already held, so paging is instant.
// Works with: ui/console-ops.js, ui/console-board.js, ui/console.js (the other parts), ui/chart3d.js (3D columns),
// ui/app.js (go, VIEWS), ui/app-comms.css (.cv).
(function () {
  'use strict';
  // Reuse one live query so redraws follow the system preference without allocating another query.
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const SECTIONS = ['runs', 'line', 'suites', 'speed', 'team', 'chan', 'reactor', 'a3d', 'vr'];
  const PER = 20;
  const held = {}; // section -> { data, page, filter, open }
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // An ISO time as the local date and time, or a dash.
  function when(t) {
    if (!t) return '-';
    const d = new Date(t);
    return isNaN(d) ? String(t) : d.toLocaleString();
  }
  // Seconds as minutes and seconds.
  function dur(s) {
    if (s == null) return '-';
    return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s';
  }
  // A whole share as a percent, or a dash when there is nothing to count.
  function pct(n, d) {
    return d ? Math.round((n / d) * 100) + '%' : '-';
  }
  // A count with its word, made plural when it is not one.
  function n(c, w) {
    return c + ' ' + w + (c === 1 ? '' : 's');
  }
  // A place word as people say it.
  const PLACE = { local: 'This PC', 'own-runner': 'Own runner', cloud: 'Cloud', hosted: 'Hosted' };
  // The station words of the line, in order.
  const STATIONS = [
    ['ours', 'Our checks'],
    ['pr', 'Pull request gate'],
    ['main', 'Default branch'],
    ['live', 'Live'],
  ];

  // Builds the number tiles row.
  function kpis(list) {
    const ul = el('ul', 'dt__kpis');
    list.forEach(([label, v, tone]) => {
      const li = el('li', 'dt__kpi' + (tone ? ' cv__kpi--' + tone : ''));
      li.append(el('strong', '', String(v)), el('span', '', label));
      ul.append(li);
    });
    return ul;
  }
  // Builds a select from [value, label] pairs.
  function select(label, pairs, value, on) {
    const l = el('label', '', label + ' ');
    const s = el('select');
    pairs.forEach(([v, t]) => {
      const o = el('option', '', t);
      o.value = v;
      s.append(o);
    });
    s.value = value || pairs[0][0];
    s.addEventListener('change', () => on(s.value));
    l.append(s);
    return l;
  }
  // Builds the search box; it redraws a moment after typing stops.
  function search(placeholder, value, on) {
    const l = el('label', '', 'Search ');
    const i = el('input');
    i.maxLength = 60;
    i.placeholder = placeholder;
    i.value = value || '';
    let t = null;
    i.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => on(i.value.trim().toLowerCase()), 250);
    });
    l.append(i);
    return l;
  }
  // A coloured word for a result or a state.
  function word(text, tone) {
    const s = el('span', 'cv__w cv__w--' + (tone || 'grey'), text);
    return s;
  }
  // The tone a result word wears.
  function tone(r) {
    return r === 'pass' || r === 'green' || r === 'live' || r === 'resolved' || r === 'closed'
      ? 'good'
      : r === 'fail' || r === 'red'
        ? 'bad'
        : r === 'running' || r === 'yellow' || r === 'waiting'
          ? 'warn'
          : 'grey';
  }

  // Draws a paged table: head words, rows of cells, and a click that opens the drawer for a row.
  function table(section, head, rows, cells, onOpen) {
    const h = held[section];
    const pages = Math.max(1, Math.ceil(rows.length / PER));
    h.page = Math.min(h.page || 0, pages - 1);
    const wrap = el('div', 'dt__wrap');
    const tb = el('table', 'dt__table cv__table');
    const thead = el('thead');
    const tr = el('tr');
    head.forEach((x) => tr.append(el('th', '', x)));
    thead.append(tr);
    tb.append(thead);
    const body = el('tbody');
    if (!rows.length) {
      const r = el('tr');
      const td = el(
        'td',
        'stackp__none',
        h.data && h.data.found === false
          ? "Nothing here yet. It fills in with the mission's first harness run."
          : 'Nothing matches this filter.',
      );
      td.colSpan = head.length;
      r.append(td);
      body.append(r);
    }
    rows.slice(h.page * PER, h.page * PER + PER).forEach((row, i) => {
      const r = el('tr', 'cv__row');
      r.tabIndex = 0;
      r.setAttribute('role', 'button');
      cells(row).forEach((c) => {
        const td = el('td');
        if (c instanceof Node) td.append(c);
        else td.textContent = c == null ? '-' : String(c);
        r.append(td);
      });
      const open = () => {
        h.open = h.page * PER + i;
        onOpen(row);
        body.querySelectorAll('.cv__row').forEach((x) => x.removeAttribute('aria-current'));
        r.setAttribute('aria-current', 'true');
      };
      r.addEventListener('click', open);
      r.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
      body.append(r);
    });
    tb.append(body);
    wrap.append(tb);
    const pager = el('div', 'pager dt__pager');
    const prev = el('button', 'ghost', 'Back a page');
    prev.type = 'button';
    const next = el('button', 'ghost', 'Next page');
    next.type = 'button';
    prev.disabled = h.page <= 0;
    next.disabled = h.page >= pages - 1;
    prev.addEventListener('click', () => {
      h.page -= 1;
      window.DSConsole.draw(section);
    });
    next.addEventListener('click', () => {
      h.page += 1;
      window.DSConsole.draw(section);
    });
    pager.append(prev, el('span', '', 'Page ' + (h.page + 1) + ' of ' + pages + ' (' + rows.length + ')'), next);
    return [wrap, pager];
  }

  // Fills the drawer beside the list with a title and labelled lines.
  function drawer(box, title, lines, extra) {
    box.textContent = '';
    box.hidden = false;
    if (window.TeamAct) window.TeamAct.context(['Open item: ' + title], box);
    const head = el('div', 'cv__dhead');
    head.append(el('h3', '', title));
    const x = el('button', 'ghost', 'Close');
    x.type = 'button';
    x.addEventListener('click', () => {
      box.hidden = true;
      if (window.TeamAct) window.TeamAct.context([]);
    });
    head.append(x);
    box.append(head);
    const dl = el('dl', 'cv__dl');
    lines.forEach(([k, v]) => {
      if (v == null || v === '') return;
      dl.append(el('dt', '', k));
      const dd = el('dd');
      if (v instanceof Node) dd.append(v);
      else dd.textContent = String(v);
      dl.append(dd);
    });
    box.append(dl);
    if (extra) box.append(extra);
  }

  // The frame every screen shares: In short, tiles, filters, then the list and its drawer side by side.
  function frame(section, short, tiles, filters) {
    const root = document.getElementById('cv-' + section);
    const controls = '.dt__q input, .dt__q select';
    const active = document.activeElement;
    const index = [...root.querySelectorAll(controls)].indexOf(active);
    const selection =
      index >= 0 && active.tagName === 'INPUT'
        ? [active.selectionStart, active.selectionEnd, active.selectionDirection]
        : null;
    root.textContent = '';
    const top = el('div', 'cv__top');
    top.append(el('p', 'tl', 'In short: ' + short));
    const tr = el('button', 'ghost', 'Train with Samantha');
    tr.type = 'button';
    tr.addEventListener('click', () => {
      if (window.SamStage && window.SamStage.train) window.SamStage.train('m-console');
    });
    top.append(tr);
    root.append(top);
    if (tiles) root.append(kpis(tiles));
    if (filters && filters.length) {
      const f = el('form', 'form dt__q');
      f.addEventListener('submit', (e) => e.preventDefault());
      filters.forEach((x) => f.append(x));
      root.append(f);
    }
    const two = el('div', 'cv__two');
    const list = el('div', 'cv__list');
    const box = el('aside', 'cv__drawer card');
    box.hidden = true;
    box.setAttribute('aria-live', 'polite');
    two.append(list, box);
    root.append(two);
    const replacement = root.querySelectorAll(controls)[index];
    if (replacement && replacement.tagName === active.tagName) {
      if (selection) replacement.value = active.value;
      replacement.focus({ preventScroll: true });
      if (selection) replacement.setSelectionRange(...selection);
    }
    return { root, list, box };
  }
  // Sets one filter value and redraws from the first page.
  function setF(section, k, v) {
    held[section].filter[k] = v;
    held[section].page = 0;
    window.DSConsole.draw(section);
  }

  // CHARTS. Every screen with numbers gets a row of panels above its list: stacked columns (with a 3D / Flat switch,
  // three.js columns from chart3d.js), horizontal bars, and a ring with its total in the middle. Colours keep one
  // meaning everywhere (checked with the palette validator on the dark surface): teal passed or good, pink failed,
  // lavender kept or waiting, amber other. Each panel has a legend, the totals are written on the marks, and hovering a
  // mark gives its numbers, so colour is never the only cue. The 3D view follows Settings, 3D views on the charts, and
  // remembers its own pick.
  const C = { good: '#2fa8c8', bad: '#e86a7e', kept: '#9a86f5', other: '#c98f35', none: '#5a5480' };
  const SV = 'http://www.w3.org/2000/svg';
  // Makes an SVG element with attributes.
  function sv(tag, at, text) {
    const e = document.createElementNS(SV, tag);
    for (const k in at) e.setAttribute(k, at[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  // A hover title for an SVG mark.
  function tip(node, text) {
    node.append(sv('title', {}, text));
    return node;
  }
  // The legend under a panel: a swatch and a name for each part.
  function legend(parts) {
    const ul = el('ul', 'cv__leg');
    parts.forEach(([name, color]) => {
      const li = el('li');
      const sw = el('span', 'cv__sw');
      sw.style.background = color;
      li.append(sw, document.createTextNode(name));
      ul.append(li);
    });
    return ul;
  }
  // One chart panel: a title, the chart, its legend and a line saying how to read it.
  function panel(title, chart, parts, how, tools) {
    const f = el('figure', 'cv__panel');
    const head = el('div', 'cv__phead');
    head.append(el('h4', '', title));
    if (tools) head.append(tools);
    f.append(head, chart);
    if (parts && parts.length > 1) f.append(legend(parts));
    if (how) f.append(el('figcaption', 'hint', how));
    return f;
  }
  // Stacked columns: bars = [{ label, parts: [{ v, color, name }] }]. The total is written over each column.
  function columnsSvg(bars, title) {
    const W = 400,
      H = 160,
      B = 22,
      max = Math.max(1, ...bars.map((b) => b.parts.reduce((a, p) => a + p.v, 0)));
    const g = sv('svg', { viewBox: '0 0 ' + W + ' ' + (H + B + 16), class: 'cv__chart', role: 'img' });
    g.append(sv('title', {}, title));
    for (let k = 1; k <= 3; k++) {
      const y = 16 + H - (H * k) / 3;
      g.append(sv('line', { x1: 0, x2: W, y1: y, y2: y, class: 'cv__grid' }));
    }
    const step = W / Math.max(bars.length, 1),
      bw = Math.max(4, Math.min(46, step * 0.62));
    const every = Math.ceil(bars.length / 10);
    bars.forEach((b, i) => {
      const x = i * step + (step - bw) / 2;
      let y = 16 + H;
      const tot = b.parts.reduce((a, p) => a + p.v, 0);
      b.parts.forEach((p) => {
        if (!p.v) return;
        const h = (p.v / max) * H;
        y -= h;
        g.append(
          tip(
            sv('rect', {
              x: x.toFixed(1),
              y: y.toFixed(1),
              width: bw.toFixed(1),
              height: Math.max(1, h - 2).toFixed(1),
              rx: 3,
              fill: p.color,
              class: 'cv__mark',
            }),
            b.label + ': ' + p.v + ' ' + (p.name || ''),
          ),
        );
      });
      if (tot)
        g.append(sv('text', { x: (x + bw / 2).toFixed(1), y: (y - 4).toFixed(1), class: 'cv__val' }, String(tot)));
      if (i % every === 0)
        g.append(sv('text', { x: (x + bw / 2).toFixed(1), y: 16 + H + 16, class: 'cv__lab' }, b.short || b.label));
    });
    return g;
  }
  // Horizontal stacked bars, one row a name: rows = [{ label, parts: [{ v, color, name }], note }].
  function barsSvg(rows, title, unit) {
    const W = 400,
      RH = 26,
      L = 128,
      H = rows.length * RH + 6,
      max = Math.max(1, ...rows.map((r) => r.parts.reduce((a, p) => a + p.v, 0)));
    const g = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'cv__chart', role: 'img' });
    g.append(sv('title', {}, title));
    rows.forEach((r, i) => {
      const y = 4 + i * RH;
      let x = L;
      const tot = r.parts.reduce((a, p) => a + p.v, 0);
      g.append(
        sv(
          'text',
          { x: L - 8, y: y + 16, class: 'cv__rlab' },
          r.label.length > 18 ? r.label.slice(0, 17) + '…' : r.label,
        ),
      );
      r.parts.forEach((p) => {
        if (!p.v) return;
        const w = (p.v / max) * (W - L - 78);
        g.append(
          tip(
            sv('rect', {
              x: x.toFixed(1),
              y: y + 4,
              width: Math.max(1, w - 2).toFixed(1),
              height: RH - 10,
              rx: 3,
              fill: p.color,
              class: 'cv__mark',
            }),
            r.label + ': ' + p.v + (unit || '') + ' ' + (p.name || ''),
          ),
        );
        x += w;
      });
      g.append(
        sv('text', { x: (x + 6).toFixed(1), y: y + 16, class: 'cv__val cv__val--l' }, r.note || tot + (unit || '')),
      );
    });
    return g;
  }
  // A ring: parts = [[name, value, color]] with the total in the middle.
  function ringSvg(parts, word) {
    const S = 200,
      r = 72,
      w = 22,
      tot = parts.reduce((a, p) => a + p[1], 0);
    const g = sv('svg', { viewBox: '0 0 ' + S + ' ' + S, class: 'cv__ring', role: 'img' });
    g.append(sv('title', {}, parts.map((p) => p[0] + ' ' + p[1]).join(', ')));
    g.append(sv('circle', { cx: S / 2, cy: S / 2, r, fill: 'none', stroke: C.none, 'stroke-width': w, opacity: 0.35 }));
    let a0 = -Math.PI / 2;
    parts.forEach(([name, v, color]) => {
      if (!v || !tot) return;
      const a1 = a0 + (v / tot) * Math.PI * 2 - (parts.filter((p) => p[1]).length > 1 ? 0.03 : 0);
      const big = a1 - a0 > Math.PI ? 1 : 0,
        pt = (a) => [(S / 2 + r * Math.cos(a)).toFixed(2), (S / 2 + r * Math.sin(a)).toFixed(2)];
      const d = v === tot ? null : 'M' + pt(a0).join(' ') + ' A' + r + ' ' + r + ' 0 ' + big + ' 1 ' + pt(a1).join(' ');
      g.append(
        tip(
          d
            ? sv('path', {
                d,
                fill: 'none',
                stroke: color,
                'stroke-width': w,
                'stroke-linecap': 'butt',
                class: 'cv__mark',
              })
            : sv('circle', { cx: S / 2, cy: S / 2, r, fill: 'none', stroke: color, 'stroke-width': w }),
          name + ': ' + v + ' of ' + tot + ' (' + Math.round((v / tot) * 100) + '%)',
        ),
      );
      a0 += (v / tot) * Math.PI * 2;
    });
    g.append(
      sv('text', { x: S / 2, y: S / 2 + 6, class: 'cv__big' }, String(tot)),
      sv('text', { x: S / 2, y: S / 2 + 28, class: 'cv__small' }, word),
    );
    return g;
  }
  // The 3D / Flat switch for a columns panel; the 3D view is three.js columns from chart3d.js, the flat one is kept.
  function with3d(id, flat, bars) {
    const box = el('div', 'cv__c3');
    box.append(flat);
    const cv = el('canvas', 'c3');
    cv.hidden = true;
    cv.setAttribute('aria-label', 'This chart in 3D: drag to turn it, scroll to zoom. Flat gives exact values.');
    box.append(cv);
    const tg = el('span', 'c3-toggle');
    tg.setAttribute('role', 'group');
    tg.setAttribute('aria-label', 'Chart view');
    const b3 = el('button', 'ghost tiny', '3D'),
      bf = el('button', 'ghost tiny', 'Flat');
    b3.type = bf.type = 'button';
    tg.append(b3, bf);
    const key = 'ds.c3.cv-' + id;
    let chart = null;
    const pick = () => {
      try {
        const v = localStorage.getItem(key);
        return v ? v === '3d' : localStorage.getItem('ds.set.3d') !== '0';
      } catch {
        return false;
      }
    };
    // Shows the 3D or the flat view as picked, drawing the 3D one the first time.
    async function show() {
      const want = pick();
      b3.setAttribute('aria-pressed', String(want));
      bf.setAttribute('aria-pressed', String(!want));
      cv.hidden = !want;
      flat.style.display = want ? 'none' : '';
      if (!want || chart) return;
      try {
        const m = await import('./chart3d.js');
        chart = await m.columns(cv, {
          bars: bars.map((b) => ({
            label: b.short || b.label,
            parts: b.parts.map((p) => ({ v: p.v, color: p.color })),
          })),
          reduced: motionQuery.matches,
        });
      } catch (e) {
        b3.disabled = true;
        b3.title = '3D needs WebGL: ' + String((e && e.message) || e);
        cv.hidden = true;
        flat.style.display = '';
      }
    }
    b3.addEventListener('click', () => {
      try {
        localStorage.setItem(key, '3d');
      } catch {
        /* private mode */
      }
      show();
    });
    bf.addEventListener('click', () => {
      try {
        localStorage.setItem(key, 'flat');
      } catch {
        /* private mode */
      }
      show();
    });
    setTimeout(show, 0);
    return [box, tg];
  }
  // Puts a row of panels on a screen, above its list.
  function charts(root, panels) {
    const row = el('div', 'cv__charts');
    panels.filter(Boolean).forEach((p) => row.append(p));
    root.insertBefore(row, root.querySelector('.cv__two'));
  }
  // The last n days as day keys, oldest first.
  function lastDays(n) {
    const out = [];
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    for (let i = n - 1; i >= 0; i--) {
      const x = new Date(d);
      x.setDate(d.getDate() - i);
      out.push(x);
    }
    return out;
  }
  // A day key for a time, in this computer's own time zone.
  function dayKey(t) {
    const d = new Date(t);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  // What the other parts read from this one.
  window.DSConsole = {
    C,
    PLACE,
    SECTIONS,
    STATIONS,
    barsSvg,
    charts,
    columnsSvg,
    dayKey,
    drawer,
    dur,
    el,
    frame,
    held,
    invoke,
    lastDays,
    n,
    panel,
    pct,
    ringSvg,
    search,
    select,
    setF,
    table,
    tone,
    when,
    with3d,
    word,
  };
})();

// CONSOLE SCREENS: the app's own Runs, The line, Suites, Speed, Team board, Channels and Reactor screens, from the same
// books the kit's Console and Admin keep, counted by the kit's own code. Every screen opens with an In short line, then
// number tiles, a filter row, a paged list (20 a page) and, for a row, a detail drawer beside it. Read only, except the
// Team board: its items are answered here through ui/team.js (team_reply, team_post); a channel is still answered in
// the Admin, signed in.
// Flow: go in app.js fires linetab with the section; load asks console_view for it and draws; filters and the pager
// redraw from the answer already held, so paging is instant. Everything is written with textContent.
// Works with: src-tauri/src/lib.rs (console_view), src-tauri/engine/console-view.mjs, ui/app.js (go, VIEWS),
// ui/robot.js (Bot.come), ui/samstage.js (train), ui/team.js (TeamAct), ui/app.css (.cv).
(function () {
  'use strict';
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
      draw(section);
    });
    next.addEventListener('click', () => {
      h.page += 1;
      draw(section);
    });
    pager.append(prev, el('span', '', 'Page ' + (h.page + 1) + ' of ' + pages + ' (' + rows.length + ')'), next);
    return [wrap, pager];
  }

  // Fills the drawer beside the list with a title and labelled lines.
  function drawer(box, title, lines, extra) {
    box.textContent = '';
    box.hidden = false;
    if (window.TeamAct) window.TeamAct.context(['Open item: ' + title]);
    const head = el('div', 'cv__dhead');
    head.append(el('h3', '', title));
    const x = el('button', 'ghost', 'Close');
    x.type = 'button';
    x.addEventListener('click', () => {
      box.hidden = true;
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
    return { root, list, box };
  }
  // Sets one filter value and redraws from the first page.
  function setF(section, k, v) {
    held[section].filter[k] = v;
    held[section].page = 0;
    draw(section);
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
      } catch (e) {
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
          reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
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
      } catch (e) {
        /* private mode */
      }
      show();
    });
    bf.addEventListener('click', () => {
      try {
        localStorage.setItem(key, 'flat');
      } catch (e) {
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

  // RUNS: every build and run, filtered by kind, result and place, with its suites and last lines in the drawer.
  function drawRuns(d) {
    const f = held.runs.filter;
    const rs = d.runs || [];
    const pass = rs.filter((r) => r.result === 'pass').length;
    const fail = rs.filter((r) => r.result === 'fail').length;
    const rows = rs.filter(
      (r) =>
        (!f.kind || f.kind === 'all' || r.kind === f.kind) &&
        (!f.result || f.result === 'all' || r.result === f.result) &&
        (!f.place || f.place === 'all' || r.place === f.place) &&
        (!f.q ||
          [r.branch, r.subject, String(r.pr || ''), r.commit, r.machine, ...r.suites.map((s) => s.s)].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(f.q),
          )),
    );
    const { root, list, box } = frame(
      'runs',
      d.found
        ? n(rs.length, 'run') +
            ' on record, ' +
            fail +
            ' failed. Press a run for its checks, times and the last lines of each failed check.'
        : 'no runs yet. Every precheck and gate run lands here.',
      [
        ['runs', d.total || 0],
        ['passed', pass, 'good'],
        ['failed', fail, fail ? 'bad' : ''],
        ['pass rate', pct(pass, pass + fail)],
        ['only on this PC', d.local || 0],
      ],
      [
        select(
          'Kind',
          [
            ['all', 'All'],
            ['precheck', 'Precheck'],
            ['gate', 'Gate'],
          ],
          f.kind,
          (v) => setF('runs', 'kind', v),
        ),
        select(
          'Result',
          [
            ['all', 'All'],
            ['pass', 'Pass'],
            ['fail', 'Fail'],
            ['running', 'Running'],
            ['cancelled', 'Cancelled'],
            ['skipped', 'Skipped'],
          ],
          f.result,
          (v) => setF('runs', 'result', v),
        ),
        select(
          'Where',
          [
            ['all', 'All'],
            ['local', 'This PC'],
            ['own-runner', 'Own runner'],
            ['cloud', 'Cloud'],
            ['hosted', 'Hosted'],
          ],
          f.place,
          (v) => setF('runs', 'place', v),
        ),
        search('branch, title, PR, commit or check', f.q, (v) => setF('runs', 'q', v)),
      ],
    );
    if (rs.length) {
      const days = lastDays(14).map((dd) => ({
        k: dayKey(dd),
        label: dd.toLocaleDateString([], { month: 'short', day: 'numeric' }),
        short: dd.toLocaleDateString([], { day: 'numeric' }),
        p: 0,
        f: 0,
        o: 0,
      }));
      const at = new Map(days.map((x) => [x.k, x]));
      rs.forEach((r) => {
        const x = at.get(dayKey(r.started));
        if (!x) return;
        if (r.result === 'pass') x.p += 1;
        else if (r.result === 'fail') x.f += 1;
        else x.o += 1;
      });
      const bars = days.map((x) => ({
        label: x.label,
        short: x.short,
        parts: [
          { v: x.p, color: C.good, name: 'passed' },
          { v: x.f, color: C.bad, name: 'failed' },
          { v: x.o, color: C.other, name: 'other (running, cancelled, skipped)' },
        ],
      }));
      const [c1, t1] = with3d(
        'runs-days',
        columnsSvg(bars, 'Runs per day for 14 days, passed, failed and other'),
        bars,
      );
      const byPlace = {};
      rs.forEach((r) => {
        const k = PLACE[r.place] || r.place || 'unknown';
        byPlace[k] = byPlace[k] || { p: 0, f: 0, o: 0 };
        byPlace[k][r.result === 'pass' ? 'p' : r.result === 'fail' ? 'f' : 'o'] += 1;
      });
      const failCount = {};
      rs.forEach((r) =>
        r.suites.forEach((x) => {
          if (x.r === 'fail') failCount[x.s] = (failCount[x.s] || 0) + 1;
        }),
      );
      const worst = Object.entries(failCount)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);
      charts(root, [
        panel(
          'Runs per day, last 14 days',
          c1,
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Other', C.other],
          ],
          "The number over a column is that day's runs. Hover a part for its count.",
          t1,
        ),
        panel(
          'Results',
          ringSvg(
            [
              ['Passed', pass, C.good],
              ['Failed', fail, C.bad],
              ['Other', rs.length - pass - fail, C.other],
            ],
            'runs',
          ),
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Other', C.other],
          ],
          'Every run on record.',
        ),
        panel(
          'Where they ran',
          barsSvg(
            Object.entries(byPlace).map(([k, v]) => ({
              label: k,
              parts: [
                { v: v.p, color: C.good, name: 'passed' },
                { v: v.f, color: C.bad, name: 'failed' },
                { v: v.o, color: C.other, name: 'other' },
              ],
            })),
            'Runs by place',
          ),
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Other', C.other],
          ],
        ),
        worst.length
          ? panel(
              'Checks that failed most',
              barsSvg(
                worst.map(([k, v]) => ({ label: k, parts: [{ v, color: C.bad, name: 'failures' }] })),
                'Failures per check',
                '',
              ),
              null,
              'Fix the top one first: it broke the most runs.',
            )
          : null,
      ]);
    }
    list.append(
      ...table(
        'runs',
        ['Started', 'Kind', 'Where', 'Result', 'Time', 'Change', 'Failed checks'],
        rows,
        (r) => [
          when(r.started),
          r.kind,
          PLACE[r.place] || r.place,
          word(r.result, tone(r.result)),
          dur(r.seconds),
          (r.pr ? '#' + r.pr + ' ' : '') + (r.subject || r.branch) + ' (' + r.commit + ')',
          r.suites
            .filter((s) => s.r === 'fail')
            .map((s) => s.s)
            .join(', '),
        ],
        (r) => {
          const ul = el('ul', 'cv__suites');
          r.suites
            .slice()
            .sort((a, b) => (a.r === 'fail' ? -1 : 0) - (b.r === 'fail' ? -1 : 0) || (b.sec || 0) - (a.sec || 0))
            .forEach((s) => {
              const li = el('li');
              li.append(word(s.r, tone(s.r)), el('code', '', s.s), el('span', 'hint', s.sec != null ? dur(s.sec) : ''));
              if (s.left) li.append(el('span', 'hint', ' left ' + s.left.files + ' files behind'));
              if (s.tail) {
                const pre = el('pre', 'cv__tail');
                pre.textContent = s.tail.join('\n');
                li.append(pre);
              }
              ul.append(li);
            });
          drawer(
            box,
            (r.pr ? '#' + r.pr + ' ' : '') + (r.subject || r.branch || 'Run'),
            [
              ['Result', word(r.result, tone(r.result))],
              ['Started', when(r.started)],
              ['Took', dur(r.seconds)],
              ['Kind', r.kind],
              [
                'Where',
                (PLACE[r.place] || r.place) + (r.machine ? ', ' + r.machine : '') + (r.os ? ' (' + r.os + ')' : ''),
              ],
              ['Branch', r.branch],
              ['Commit', r.commit],
              ['Why it ran', r.why],
              ['GitHub run', r.github ? r.github.repo + ' run ' + r.github.run + ' attempt ' + r.github.attempt : null],
              ['Checks', r.suites.length + ' (' + r.suites.filter((s) => s.r === 'fail').length + ' failed)'],
            ],
            ul,
          );
        },
      ),
    );
  }

  // THE LINE: each change and the station it reached, with what needs you on top.
  function drawLine(d) {
    const f = held.line.filter;
    const bs = d.builds || [];
    const furthest = (b) => {
      let at = null;
      STATIONS.forEach(([k]) => {
        if (b.stages && b.stages[k] && b.stages[k].light !== 'grey') at = k;
      });
      return at;
    };
    const red = bs.filter((b) => b.light === 'red').length;
    const live = bs.filter((b) => b.stages && b.stages.live && b.stages.live.light === 'green').length;
    const rows = bs.filter(
      (b) =>
        (!f.light || f.light === 'all' || b.light === f.light) &&
        (!f.q ||
          [b.title, String(b.pr || ''), b.branch].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(f.q),
          )),
    );
    const { root, list, box } = frame(
      'line',
      d.found
        ? n(bs.length, 'change') +
            ' on the line, ' +
            red +
            ' red. Each row is one change and the furthest station it reached.'
        : 'no changes yet. Each pull request and push shows here with the station it reached.',
      [
        ['changes', bs.length],
        ['red', red, red ? 'bad' : ''],
        ['live', live, 'good'],
        [
          'needs you',
          (d.needs || []).filter((n) => n.level !== 'grey').length,
          (d.needs || []).some((n) => n.level === 'red') ? 'bad' : '',
        ],
      ],
      [
        select(
          'Light',
          [
            ['all', 'All'],
            ['red', 'Red'],
            ['yellow', 'Running'],
            ['green', 'Green'],
            ['grey', 'Grey'],
          ],
          f.light,
          (v) => setF('line', 'light', v),
        ),
        search('title, pull request or branch', f.q, (v) => setF('line', 'q', v)),
      ],
    );
    if (bs.length) {
      const cnt = STATIONS.map(([k, label]) => {
        const c = { label, g: 0, r: 0, y: 0 };
        bs.forEach((b) => {
          const st = b.stages && b.stages[k];
          if (!st) return;
          if (st.light === 'green') c.g += 1;
          else if (st.light === 'red') c.r += 1;
          else if (st.light === 'yellow') c.y += 1;
        });
        return c;
      });
      const bars = cnt.map((c) => ({
        label: c.label,
        parts: [
          { v: c.g, color: C.good, name: 'green' },
          { v: c.r, color: C.bad, name: 'red' },
          { v: c.y, color: C.kept, name: 'running' },
        ],
      }));
      const [c1, t1] = with3d(
        'line-stations',
        columnsSvg(bars, 'Changes at each station: green, red and running'),
        bars,
      );
      const lights = { green: 0, red: 0, yellow: 0, grey: 0 };
      bs.forEach((b) => {
        lights[b.light || 'grey'] = (lights[b.light || 'grey'] || 0) + 1;
      });
      charts(root, [
        panel(
          'How far changes got',
          c1,
          [
            ['Green', C.good],
            ['Red', C.bad],
            ['Running', C.kept],
          ],
          'Each column is a station, left to right as a change travels. A tall red part is where the line breaks most.',
          t1,
        ),
        panel(
          'The line now',
          ringSvg(
            [
              ['Green', lights.green, C.good],
              ['Red', lights.red, C.bad],
              ['Running', lights.yellow, C.kept],
              ['Not started', lights.grey, C.none],
            ],
            'changes',
          ),
          [
            ['Green', C.good],
            ['Red', C.bad],
            ['Running', C.kept],
            ['Not started', C.none],
          ],
        ),
      ]);
    }
    if ((d.needs || []).length) {
      const ul = el('ul', 'cv__needs');
      d.needs.slice(0, 6).forEach((n) => {
        const li = el('li', 'cv__need cv__need--' + n.level);
        li.append(el('strong', '', n.title), el('span', 'hint', n.act));
        ul.append(li);
      });
      root.insertBefore(ul, root.querySelector('.cv__two'));
    }
    list.append(
      ...table(
        'line',
        ['Change', 'Light', ...STATIONS.map((s) => s[1])],
        rows,
        (b) => [
          (b.pr ? '#' + b.pr + ' ' : '') + (b.title || b.branch || b.key),
          word(b.light || 'grey', tone(b.light)),
          ...STATIONS.map(([k]) => {
            const s = b.stages && b.stages[k];
            return s ? word(s.word || s.light, tone(s.light)) : '-';
          }),
        ],
        (b) =>
          drawer(box, (b.pr ? '#' + b.pr + ' ' : '') + (b.title || 'Change'), [
            ['Branch', b.branch],
            ['Furthest station', (STATIONS.find((s) => s[0] === furthest(b)) || [0, 'none yet'])[1]],
            ...STATIONS.map(([k, label]) => {
              const s = b.stages && b.stages[k];
              return [
                label,
                s
                  ? (s.word || s.light) +
                    (s.at ? ', ' + when(s.at) : '') +
                    (s.minutes != null ? ', ' + s.minutes + ' min' : '')
                  : 'not yet',
              ];
            }),
            ['Runs', (b.runs || []).length],
          ]),
      ),
    );
  }

  // SUITES: every check of the last 30 days, slowest first, flaky and let-through marked.
  function drawSuites(d) {
    const f = held.suites.filter;
    const ss = d.suites || [];
    const rows = ss
      .filter(
        (s) =>
          (!f.only ||
            f.only === 'all' ||
            (f.only === 'flaky' && s.flaky) ||
            (f.only === 'failing' && s.fail) ||
            (f.only === 'let' && s.letThrough)) &&
          (!f.q || s.s.toLowerCase().includes(f.q)),
      )
      .sort((a, b) =>
        f.sort === 'fails' ? b.fail - a.fail : f.sort === 'runs' ? b.runs - a.runs : (b.usual || 0) - (a.usual || 0),
      );
    const fl = ss.filter((s) => s.flaky).length;
    const lt = (d.letThrough || []).length;
    const { root, list, box } = frame(
      'suites',
      ss.length
        ? n(ss.length, 'check') +
            ' ran in the last 30 days. ' +
            (fl ? fl + ' flaky: fix those first, they waste the most time.' : 'None is flaky.') +
            (lt ? ' ' + lt + ' failed at the gate after passing here (let through).' : '')
        : 'no checks have run in the last 30 days.',
      [
        ['checks', ss.length],
        ['flaky', fl, fl ? 'warn' : 'good'],
        ['let through', lt, lt ? 'bad' : 'good'],
        ['slowest usual', ss.length ? dur(Math.max(...ss.map((s) => s.usual || 0))) : '-'],
      ],
      [
        select(
          'Show',
          [
            ['all', 'All'],
            ['failing', 'Failed at least once'],
            ['flaky', 'Flaky'],
            ['let', 'Let through'],
          ],
          f.only,
          (v) => setF('suites', 'only', v),
        ),
        select(
          'Sort',
          [
            ['usual', 'Slowest first'],
            ['fails', 'Most failures'],
            ['runs', 'Most runs'],
          ],
          f.sort,
          (v) => setF('suites', 'sort', v),
        ),
        search('check name', f.q, (v) => setF('suites', 'q', v)),
      ],
    );
    if (ss.length) {
      const slow = ss
        .slice()
        .sort((a, b) => (b.usual || 0) - (a.usual || 0))
        .slice(0, 10);
      const tot = ss.reduce((a, x) => ({ p: a.p + x.pass, f: a.f + x.fail, k: a.k + x.kept, s: a.s + x.skip }), {
        p: 0,
        f: 0,
        k: 0,
        s: 0,
      });
      const bars = ss
        .slice()
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 14)
        .map((x) => ({
          label: x.s,
          short: x.s.replace(/^check:/, ''),
          parts: [
            { v: x.pass, color: C.good, name: 'passed' },
            { v: x.fail, color: C.bad, name: 'failed' },
            { v: x.kept, color: C.kept, name: 'kept' },
          ],
        }));
      const [c1, t1] = with3d('suites-runs', columnsSvg(bars, 'Results per check over 30 days'), bars);
      charts(root, [
        panel(
          'Slowest checks (usual time, then the slowest on top)',
          barsSvg(
            slow.map((x) => ({
              label: x.s,
              parts: [
                { v: x.usual || 0, color: C.good, name: 'usual seconds' },
                { v: Math.max(0, (x.slowest || 0) - (x.usual || 0)), color: C.other, name: 'more on its slowest run' },
              ],
              note: dur(x.usual) + ' / ' + dur(x.slowest),
            })),
            'Usual and slowest seconds per check',
            ' s',
          ),
          [
            ['Usual time', C.good],
            ['Extra on its slowest run', C.other],
          ],
          'Speeding up the top check saves the most on every run.',
        ),
        panel(
          'Every check result, 30 days',
          ringSvg(
            [
              ['Passed', tot.p, C.good],
              ['Failed', tot.f, C.bad],
              ['Kept', tot.k, C.kept],
              ['Skipped', tot.s, C.other],
            ],
            'results',
          ),
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Kept', C.kept],
            ['Skipped', C.other],
          ],
          'Kept means nothing it read changed, so its pass was kept and no time was spent.',
        ),
        panel(
          'Results per check (busiest 14)',
          c1,
          [
            ['Passed', C.good],
            ['Failed', C.bad],
            ['Kept', C.kept],
          ],
          null,
          t1,
        ),
      ]);
    }
    list.append(
      ...table(
        'suites',
        ['Check', 'Usual time', 'Slowest', 'Runs', 'Failed', 'Last', 'Marks'],
        rows,
        (s) => {
          const m = el('span');
          if (s.flaky) m.append(word('flaky', 'warn'));
          if (s.letThrough) m.append(word('let through ' + s.letThrough, 'bad'));
          return [
            s.s,
            dur(s.usual),
            dur(s.slowest),
            s.runs,
            s.fail,
            s.lastResult ? word(s.lastResult, tone(s.lastResult)) : '-',
            m,
          ];
        },
        (s) => {
          const lts = (d.letThrough || []).filter((x) => x.s === s.s);
          const ul = el('ul', 'cv__suites');
          lts.forEach((x) => {
            const li = el('li');
            li.append(
              word(x.open ? 'open' : 'answered', x.open ? 'bad' : 'good'),
              el(
                'span',
                '',
                (x.pr ? '#' + x.pr : 'a push') +
                  ' on ' +
                  when(x.at) +
                  ': ' +
                  (x.how === 'passed-here'
                    ? 'passed in our check, failed at the gate'
                    : 'not run in our check, failed at the gate'),
              ),
            );
            ul.append(li);
          });
          drawer(
            box,
            s.s,
            [
              ['Runs in 30 days', s.runs],
              ['Passed', s.pass],
              ['Failed', s.fail],
              ['Kept from an earlier pass', s.kept],
              ['Skipped', s.skip],
              ['Usual time', dur(s.usual)],
              ['Slowest', dur(s.slowest)],
              ['Last ran', when(s.last)],
              [
                'Flaky',
                s.flaky
                  ? 'Yes: it failed and passed on the same code with the same tools. Flake is not a root cause: find why.'
                  : 'No',
              ],
            ],
            lts.length ? ul : null,
          );
        },
      ),
    );
  }

  // SPEED: each run against its allowance, double green for the week, and where the time went.
  function drawSpeed(d) {
    const pts = d.points || [];
    const dbl = d.double || {};
    const out = d.outside || [];
    const lim = d.limits || {};
    const { root, list, box } = frame(
      'speed',
      pts.length
        ? 'double green is ' +
            (dbl.percent == null ? 'not counted yet' : dbl.percent + '%') +
            ' this week (target ' +
            (dbl.target || lim.doubleGreenPercent) +
            '%), and ' +
            out.length +
            (out.length === 1 ? ' run' : ' runs') +
            ' went over the allowance.'
        : 'no timed runs in the last 14 days yet.',
      [
        ['runs timed (14 days)', pts.length],
        [
          'double green',
          dbl.percent == null ? '-' : dbl.percent + '%',
          dbl.percent != null && dbl.percent >= (dbl.target || 98) ? 'good' : 'warn',
        ],
        ['over allowance (7 days)', out.length, out.length ? 'warn' : 'good'],
        ['allowance', (lim.allowancePercent || 150) + '% + ' + (lim.slackMinutes || 10) + ' min'],
      ],
      null,
    );
    // The speed chart: one bar per run, its minutes against its allowance line.
    if (pts.length) {
      const W = 1000,
        H = 170,
        max = Math.max(...pts.map((p) => Math.max(p.minutes || 0, p.allowed || 0)), 1);
      const bw = Math.max(2, Math.floor((W - 40) / pts.length) - 2);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + (H + 20));
      svg.setAttribute('class', 'cv__chart');
      svg.setAttribute('role', 'img');
      const title = document.createElementNS(svg.namespaceURI, 'title');
      title.textContent = 'Minutes per run over the last 14 days; a marked bar went over its allowance';
      svg.append(title);
      pts.forEach((p, i) => {
        const x = 30 + i * (bw + 2);
        const h = Math.round(((p.minutes || 0) / max) * H);
        const r = document.createElementNS(svg.namespaceURI, 'rect');
        r.setAttribute('x', x);
        r.setAttribute('y', H - h + 4);
        r.setAttribute('width', bw);
        r.setAttribute('height', Math.max(h, 1));
        r.setAttribute('rx', 2);
        r.setAttribute(
          'class',
          p.outside ? 'cv__bar cv__bar--over' : p.result === 'fail' ? 'cv__bar cv__bar--fail' : 'cv__bar',
        );
        const t = document.createElementNS(svg.namespaceURI, 'title');
        t.textContent =
          when(p.at) +
          ': ' +
          p.minutes +
          ' min' +
          (p.allowed != null ? ' (allowed ' + p.allowed + ')' : '') +
          (p.outside ? ', over its allowance' : '');
        r.append(t);
        svg.append(r);
        if (p.allowed != null) {
          const l = document.createElementNS(svg.namespaceURI, 'line');
          const y = H - Math.round((p.allowed / max) * H) + 4;
          l.setAttribute('x1', x - 1);
          l.setAttribute('x2', x + bw + 1);
          l.setAttribute('y1', y);
          l.setAttribute('y2', y);
          l.setAttribute('class', 'cv__cap');
          svg.append(l);
        }
      });
      const lab = document.createElementNS(svg.namespaceURI, 'text');
      lab.setAttribute('x', 0);
      lab.setAttribute('y', 14);
      lab.setAttribute('class', 'cv__axis');
      lab.textContent = Math.round(max) + ' min';
      svg.append(lab);
      const fig = el('figure', 'cv__fig');
      fig.append(
        svg,
        el(
          'figcaption',
          'hint',
          "Each bar is a run; the short line over it is its allowance (its checks' usual time x " +
            (lim.allowancePercent || 150) +
            '% + ' +
            (lim.slackMinutes || 10) +
            ' min). Teal bars passed in time; lavender bars with a dashed edge went over their allowance; pink bars failed. Hover a bar for its numbers.',
        ),
      );
      root.insertBefore(fig, root.querySelector('.cv__two'));
    }
    const items = (dbl.items || [])
      .map((x) => Object.assign({ type: 'double' }, x))
      .concat(out.map((p) => Object.assign({ type: 'slow' }, p)));
    const KIND = {
      double: 'Double green',
      runner: 'Green on own runner',
      'main-red': 'Red on the default branch',
      flake: 'Flaky',
      escape: 'Passed here, failed at the gate',
      'runner-red': 'Red on own runner',
      unchecked: 'Red precheck before the gate',
      'no-precheck': 'No precheck before the gate',
    };
    list.append(
      ...table(
        'speed',
        ['What', 'When', 'Change', 'Detail'],
        items,
        (x) =>
          x.type === 'slow'
            ? [
                word('Over allowance', 'warn'),
                when(x.at),
                x.pr ? '#' + x.pr : x.kind,
                x.minutes + ' min (allowed ' + x.allowed + ')',
              ]
            : [
                word(KIND[x.kind] || x.kind, x.kind === 'double' || x.kind === 'runner' ? 'good' : 'bad'),
                when(x.at),
                x.pr ? '#' + x.pr : 'a push',
                (x.failed || []).join(', ') || (x.open ? 'open' : ''),
              ],
        (x) =>
          drawer(
            box,
            x.type === 'slow' ? 'Over its allowance' : KIND[x.kind] || x.kind,
            x.type === 'slow'
              ? [
                  ['When', when(x.at)],
                  ['Took', x.minutes + ' min'],
                  ['Usual', x.expected + ' min'],
                  ['Allowed', x.allowed + ' min'],
                  ['Where', PLACE[x.place] || x.place],
                  [
                    'Slower than usual',
                    (x.slow || []).map((s) => s.s + ' ' + dur(s.sec) + ' (usual ' + dur(s.usual) + ')').join('; ') ||
                      'no single check stands out',
                  ],
                ]
              : [
                  ['Change', x.pr ? '#' + x.pr : 'a push to the default branch'],
                  ['When', when(x.at)],
                  ['Failed checks', (x.failed || []).join(', ')],
                  ['Still open', x.open ? 'Yes' : 'No'],
                ],
          ),
      ),
    );
  }

  // TEAM BOARD: items between the owner and the AI agents, answered here with TeamAct (decisions take a 2FA Auth Code).
  function drawTeam(d) {
    const f = held.team.filter;
    const its = (d.items || []).slice().reverse();
    const waiting = its.filter((x) => x.approval && x.approval.state === 'waiting').length;
    const open = its.filter((x) => x.status !== 'resolved').length;
    const st = f.status || 'open';
    const rows = its.filter(
      (x) =>
        (st === 'all' || (st === 'open' ? x.status !== 'resolved' : x.status === st)) &&
        (!f.type || f.type === 'all' || x.type === f.type) &&
        (!f.q ||
          [x.title, x.body, x.from, x.to].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(f.q),
          )),
    );
    const { root, list, box } = frame(
      'team',
      its.length
        ? n(open, 'open item') + ', ' + waiting + ' waiting for your go-ahead. Press an item to answer it.'
        : 'the board is empty. Press New message to ask an agent something; agents post here too.',
      [
        ['open', open],
        ['waiting for you', waiting, waiting ? 'warn' : 'good'],
        ['resolved', its.length - open],
      ],
      [
        select(
          'Status',
          [['open', 'Open'], ['all', 'All'], ...d.statuses.map((s) => [s, s[0].toUpperCase() + s.slice(1)])],
          f.status || 'open',
          (v) => setF('team', 'status', v),
        ),
        select('Type', [['all', 'All'], ...d.types.map((s) => [s, s[0].toUpperCase() + s.slice(1)])], f.type, (v) =>
          setF('team', 'type', v),
        ),
        search('title, words or agent', f.q, (v) => setF('team', 'q', v)),
      ],
    );
    const T = window.TeamAct;
    if (T) {
      T.parties(its.flatMap((x) => [x.from, x.to]));
      const top = root.querySelector('.cv__top');
      if (top) top.append(T.newButton());
    }
    if (its.length) {
      const types = d.types
        .map((t) => ({
          label: t,
          o: its.filter((x) => x.type === t && x.status !== 'resolved').length,
          r: its.filter((x) => x.type === t && x.status === 'resolved').length,
        }))
        .filter((x) => x.o + x.r);
      const who = {};
      its.forEach((x) => {
        const k = (x.from || '?') + ' to ' + (x.to || '?');
        who[k] = (who[k] || 0) + 1;
      });
      charts(root, [
        panel(
          'Items by type',
          barsSvg(
            types.map((x) => ({
              label: x.label,
              parts: [
                { v: x.o, color: C.kept, name: 'open' },
                { v: x.r, color: C.good, name: 'resolved' },
              ],
            })),
            'Team board items by type',
          ),
          [
            ['Open', C.kept],
            ['Resolved', C.good],
          ],
        ),
        panel(
          'The board now',
          ringSvg(
            [
              ['Waiting for you', waiting, C.bad],
              ['Open', open - waiting, C.kept],
              ['Resolved', its.length - open, C.good],
            ],
            'items',
          ),
          [
            ['Waiting for you', C.bad],
            ['Open', C.kept],
            ['Resolved', C.good],
          ],
        ),
        panel(
          'Who talks to whom',
          barsSvg(
            Object.entries(who)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 8)
              .map(([k, v]) => ({ label: k, parts: [{ v, color: C.other, name: 'items' }] })),
            'Items between each pair',
          ),
          null,
          'The busiest pairs, by items posted.',
        ),
      ]);
    }
    list.append(
      ...table(
        'team',
        ['Item', 'Type', 'From', 'To', 'Status', 'Updated'],
        rows,
        (x) => [
          x.title,
          x.type,
          x.from,
          x.to,
          word(
            x.approval && x.approval.state === 'waiting' ? 'needs go-ahead' : x.status,
            x.approval && x.approval.state === 'waiting' ? 'warn' : tone(x.status),
          ),
          when(x.updatedAt || x.at),
        ],
        (x) => {
          const ul = el('ul', 'cv__suites');
          (x.history || [])
            .slice()
            .reverse()
            .forEach((h) => {
              const li = el('li');
              li.append(
                el('span', 'hint', when(h.at)),
                el('strong', '', ' ' + (h.name || h.by) + ' '),
                el('span', '', h.kind + (h.status ? ' to ' + h.status : '') + (h.words ? ': ' + h.words : '')),
              );
              ul.append(li);
            });
          const more = el('div');
          more.append(ul);
          if (T) more.append(T.panel(x));
          drawer(
            box,
            x.title,
            [
              ['Type', x.type],
              ['Tier', x.tier],
              ['From', x.from],
              ['To', x.to],
              ['Status', x.status],
              ['Go-ahead', x.approval ? x.approval.state : 'not needed'],
              ['Decided', x.decision ? x.decision.label : ''],
              ['Words', x.body],
              ['Opened', when(x.at)],
            ],
            more,
          );
        },
      ),
    );
  }

  // CHANNELS: the owner's words in, the AI's contract, the owner's decision, and the pull requests that came of it.
  function drawChan(d) {
    const f = held.chan.filter;
    const cs = d.channels || [];
    const open = cs.filter((c) => (d.open || []).includes(c.status)).length;
    const wait = cs.filter((c) => c.status === 'contract').length;
    const cst = f.status || 'open';
    const rows = cs.filter(
      (c) =>
        (cst === 'all' || (cst === 'open' ? (d.open || []).includes(c.status) : c.status === cst)) &&
        (!f.q ||
          [c.title, c.seed].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(f.q),
          )),
    );
    const { root, list, box } = frame(
      'chan',
      cs.length
        ? n(open, 'channel') + ' open, ' + n(wait, 'contract') + ' waiting for your approval in the Admin.'
        : 'no requirements channels yet. Open one in the Admin with your words; the AI drafts the contract.',
      [
        ['open', open],
        ['contract waiting', wait, wait ? 'warn' : 'good'],
        ['closed or dropped', cs.length - open],
      ],
      [
        select(
          'Status',
          [['open', 'Open'], ['all', 'All'], ...d.statuses.map((s) => [s, s[0].toUpperCase() + s.slice(1)])],
          f.status || 'open',
          (v) => setF('chan', 'status', v),
        ),
        search('title or your words', f.q, (v) => setF('chan', 'q', v)),
      ],
    );
    if (cs.length) {
      const order = d.statuses || [];
      const col = {
        seed: C.other,
        contract: C.bad,
        approved: C.kept,
        building: C.kept,
        live: C.good,
        closed: C.none,
        dropped: C.none,
      };
      charts(root, [
        panel(
          'Channels by status',
          barsSvg(
            order.map((st) => ({
              label: st,
              parts: [{ v: cs.filter((c) => c.status === st).length, color: col[st] || C.other, name: 'channels' }],
            })),
            'Channels in each status',
          ),
          null,
          'From your words (seed) to the contract, your approval, the build and live.',
        ),
        panel(
          'Open now',
          ringSvg(
            [
              ['Contract waiting for you', wait, C.bad],
              ['Other open', open - wait, C.kept],
              ['Closed or dropped', cs.length - open, C.none],
            ],
            'channels',
          ),
          [
            ['Contract waiting for you', C.bad],
            ['Other open', C.kept],
            ['Closed or dropped', C.none],
          ],
        ),
      ]);
    }
    list.append(
      ...table(
        'chan',
        ['Channel', 'Status', 'Tier', 'Pull requests', 'Updated'],
        rows,
        (c) => [
          c.title,
          word(c.status, c.status === 'contract' ? 'warn' : tone(c.status)),
          c.tier,
          (c.prs || []).length,
          when(c.updatedAt || c.openedAt),
        ],
        (c) => {
          const ul = el('ul', 'cv__suites');
          (c.notes || [])
            .slice()
            .reverse()
            .slice(0, 30)
            .forEach((n) => {
              const li = el('li');
              li.append(
                el('span', 'hint', when(n.at)),
                el('strong', '', ' ' + (n.kind || 'note') + ' '),
                el('span', '', n.text || n.words || ''),
              );
              ul.append(li);
            });
          const contract = c.contract
            ? typeof c.contract === 'string'
              ? c.contract
              : c.contract.text || c.contract.summary || JSON.stringify(c.contract)
            : 'not drafted yet';
          drawer(
            box,
            c.title,
            [
              ['Status', c.status],
              ['Your words', c.seed],
              ['Contract', contract],
              ['Opened', when(c.openedAt) + (c.openedBy ? ' by ' + c.openedBy : '')],
              ['Pull requests', (c.prs || []).map((p) => '#' + (p.pr || p)).join(', ')],
              ['Work before approval', c.beforeApproval ? 'Yes: work started before you approved' : 'No'],
            ],
            ul,
          );
        },
      ),
    );
  }

  // REACTOR: the decision tables, every row in plain words, and what the linter says about their shape.
  function drawReactor(d) {
    const f = held.reactor.filter;
    const rows = [];
    (d.tables || []).forEach((t) => t.rows.forEach((r) => rows.push(Object.assign({ table: t.name, hit: t.hit }, r))));
    const shown = rows.filter(
      (r) =>
        (!f.table || f.table === 'all' || r.table === f.table) &&
        (!f.kind || f.kind === 'all' || (r.then && r.then.kind === f.kind)) &&
        (!f.q || JSON.stringify(r).toLowerCase().includes(f.q)),
    );
    const wr = (d.wired_by_app || {}).reactor || {};
    const { root, list, box } = frame(
      'reactor',
      d.found
        ? (d.tables || []).length +
            ((d.tables || []).length === 1 ? ' table' : ' tables') +
            ' with ' +
            rows.length +
            ' rows' +
            (wr.state === 'seeded' ? ", started for you from the kit's seed just now" : '') +
            '. ' +
            ((d.problems || []).length
              ? (d.problems || []).length + ' shape problems to fix (listed below).'
              : 'Their shape is sound.')
        : "No reactor tables yet. They start by themselves, from the kit's seed, once Set it up (Home) puts the kit in this mission. Nothing to type.",
      [
        ['tables', (d.tables || []).length],
        ['rows', rows.length],
        ['refuse rows', rows.filter((r) => r.then && r.then.kind === 'REFUSE').length],
        [
          'shape problems',
          d.found ? (d.problems || []).length : '-',
          !d.found ? '' : (d.problems || []).length ? 'bad' : 'good',
        ],
      ],
      [
        select('Table', [['all', 'All'], ...(d.tables || []).map((t) => [t.name, t.name])], f.table, (v) =>
          setF('reactor', 'table', v),
        ),
        select(
          'Asks',
          [
            ['all', 'All'],
            ['STEP', 'Step'],
            ['ASK', 'Ask'],
            ['READ', 'Read'],
            ['REFUSE', 'Refuse'],
          ],
          f.kind,
          (v) => setF('reactor', 'kind', v),
        ),
        search('row, rule or words', f.q, (v) => setF('reactor', 'q', v)),
      ],
    );
    if (rows.length) {
      const K = [
        ['REFUSE', 'Refuse', C.bad],
        ['ASK', 'Ask', C.other],
        ['STEP', 'Step', C.kept],
        ['READ', 'Read', C.good],
      ];
      const bars = (d.tables || []).map((t) => ({
        label: t.name,
        parts: K.map(([k, nm, c]) => ({
          v: t.rows.filter((r) => r.then && r.then.kind === k).length,
          color: c,
          name: nm,
        })),
      }));
      const [c1, t1] = with3d('reactor-tables', columnsSvg(bars, 'Rows per table by what they ask'), bars);
      charts(root, [
        panel(
          'Rows per table',
          c1,
          K.map(([, nm, c]) => [nm, c]),
          'Refuse rows stop a change; Ask rows need you.',
          t1,
        ),
        panel(
          'What the rows ask',
          ringSvg(
            K.map(([k, nm, c]) => [nm, rows.filter((r) => r.then && r.then.kind === k).length, c]),
            'rows',
          ),
          K.map(([, nm, c]) => [nm, c]),
        ),
      ]);
    }
    const extra = el('div');
    if ((d.problems || []).length) {
      const ul = el('ul', 'cv__needs');
      d.problems.forEach((p) => {
        const li = el('li', 'cv__need cv__need--red');
        li.append(el('strong', '', p));
        ul.append(li);
      });
      extra.append(ul);
    }
    if ((d.drive || []).length) {
      const ul = el('ul', 'cv__needs');
      d.drive.forEach((x) => {
        const li = el('li', 'cv__need cv__need--grey');
        li.append(
          el('strong', '', 'Driving: ' + (x.says || x.id)),
          el('span', 'hint', (x.by ? 'by ' + x.by : '') + (x.measure ? ', measured by ' + x.measure : '')),
        );
        ul.append(li);
      });
      extra.append(ul);
    }
    root.insertBefore(extra, root.querySelector('.cv__two'));
    list.append(
      ...table(
        'reactor',
        ['Table', 'Row', 'Rule', 'Asks', 'Says'],
        shown,
        (r) => [
          r.table,
          r.id,
          r.rule,
          r.then
            ? word(r.then.kind || 'case', r.then.kind === 'REFUSE' ? 'bad' : r.then.kind === 'ASK' ? 'warn' : 'grey')
            : '-',
          r.then ? r.then.text || (r.then.case ? 'hands over to ' + r.then.case : '') : '',
        ],
        (r) => {
          const pre = el('pre', 'cv__tail');
          pre.textContent = JSON.stringify(r.when, null, 2);
          drawer(box, r.id || 'Row', [
            ['Table', r.table + ' (' + r.hit + ')'],
            ['Rule it carries out', r.rule],
            ['Asks', r.then && r.then.kind],
            ['Says', r.then && r.then.text],
            ['Hands over to', r.then && r.then.case],
            ['When (facts it reads)', pre],
          ]);
        },
      ),
    );
  }

  // AMAZING3D: every 3D rule, searchable by words, kind and area; the build checklist on top; where they came from.
  function drawA3d(d) {
    const f = held.a3d.filter;
    const ws = (f.q || '').split(/\s+/).filter(Boolean);
    const rows = d.rows.filter(
      (r) =>
        (!f.kind || f.kind === 'all' || r.kinds.includes(f.kind) || r.kinds.includes('any')) &&
        (!f.area || f.area === 'all' || r.area === f.area) &&
        ws.every((w) => [r.id, r.title, r.area].concat(r.tags, r.topics).join(' ').toLowerCase().includes(w)),
    );
    const src = d.source || {};
    const { root, list, box } = frame(
      'a3d',
      d.count +
        ' 3D rules, each one paid for by a real model, and an ' +
        ((d.checklist && d.checklist.steps) || []).length +
        '-step build checklist. Search a word, pick your kind of model, press a rule for what holds it.',
      [
        ['rules', d.count],
        ['areas', (d.lists.areas || []).length],
        ['model kinds', (d.kinds || []).length],
        ['from rig kit', src.rigKit ? src.rigKit.commit : '-'],
      ],
      [
        select(
          'Kind of model',
          [
            ['all', 'All'],
            ...(d.kinds || []).filter((k) => k !== 'any').map((k) => [k, k[0].toUpperCase() + k.slice(1)]),
          ],
          f.kind,
          (v) => setF('a3d', 'kind', v),
        ),
        select('Area', [['all', 'All'], ...(d.lists.areas || []).map((a) => [a, a])], f.area, (v) =>
          setF('a3d', 'area', v),
        ),
        search('face, hands, hair, paint...', f.q, (v) => setF('a3d', 'q', v)),
      ],
    );
    if (d.checklist && (d.checklist.steps || []).length) {
      const det = el('details', 'card cv__check');
      det.append(el('summary', '', 'The build checklist (' + d.checklist.steps.length + ' steps)'));
      const ol = el('ol');
      d.checklist.steps.forEach((x) => {
        const li = el('li');
        li.append(el('strong', '', x.title + ': '), el('span', '', x.text));
        ol.append(li);
      });
      det.append(ol);
      root.insertBefore(det, root.querySelector('.cv__two'));
    }
    {
      const areas = {};
      d.rows.forEach((r) => {
        areas[r.area] = (areas[r.area] || 0) + 1;
      });
      const bars = Object.entries(areas)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 14)
        .map(([k, v]) => ({
          label: k,
          short: k.length > 9 ? k.slice(0, 8) + '…' : k,
          parts: [{ v, color: C.kept, name: 'rules' }],
        }));

      const kinds = (d.kinds || [])
        .filter((k) => k !== 'any')
        .map((k) => [k, d.rows.filter((r) => r.kinds.includes(k)).length])
        .sort((a, b) => b[1] - a[1]);
      const held = d.rows.filter((r) => r.held && !/written/i.test(r.held)).length;
      charts(root, [
        panel(
          'Rules per area (largest 14)',
          barsSvg(
            bars.map((b) => ({ label: b.label, parts: b.parts })),
            'Amazing3D rules per area',
          ),
          null,
          'The biggest areas hold the most hard-won lessons.',
        ),
        panel(
          'Rules for each kind of model',
          barsSvg(
            kinds.map(([k, v]) => ({ label: k, parts: [{ v, color: C.good, name: 'rules' }] })),
            'Rules per kind of model',
          ),
          null,
          'A rule for any model counts under every kind.',
        ),
        panel(
          'Held by a check',
          ringSvg(
            [
              ['Held by a check or step', held, C.good],
              ['Written rule only', d.rows.length - held, C.other],
            ],
            'rules',
          ),
          [
            ['Held by a check or step', C.good],
            ['Written rule only', C.other],
          ],
        ),
      ]);
    }
    list.append(
      ...table(
        'a3d',
        ['Rule', 'Area', 'Says', 'For'],
        rows,
        (r) => [r.id, r.area, r.title, r.kinds.join(', ')],
        (r) =>
          drawer(box, r.id + ': ' + r.title, [
            ['Area', r.area],
            ['For models', r.kinds.join(', ')],
            ['Tags', (r.tags || []).join(', ')],
            ['Topics', (r.topics || []).join(', ')],
            ['Held by', r.held || 'a written rule only'],
          ]),
      ),
    );
  }

  // VR TEST YARD: every check the kit plays on its stand-in Quest 3 and Vision Pro, whether the mission has them wired,
  // its VR pages, and the runs that played check:vr. The checks run in the precheck and the gate, never from here.
  function drawVr(d) {
    const f = held.vr.filter;
    const ws = (f.q || '').split(/\s+/).filter(Boolean);
    const H = d.headsets || {};
    const w = d.wired || {};
    const ready = w.config && w.script && w.suite;
    const wv = (d.wired_by_app || {}).vr || {};
    const last = (d.runs || [])[0];
    const lastR = last
      ? last.suites.some((x) => x.r === 'fail')
        ? 'fail'
        : last.suites.some((x) => x.r === 'pass')
          ? 'pass'
          : 'kept'
      : null;
    const rows = (d.checks || []).filter(
      (c) =>
        (!f.area || f.area === 'all' || c.area === f.area) &&
        (!f.level || f.level === 'all' || c.level === f.level) &&
        (!f.hs || f.hs === 'all' || !c.headsets || c.headsets.includes(f.hs)) &&
        ws.every((x) => [c.id, c.area, c.name, c.rule].join(' ').toLowerCase().includes(x)),
    );
    const areas = [...new Set((d.checks || []).map((c) => c.area))];
    const short = ready
      ? n((d.pages || []).length, 'VR page') +
        ' played on the ' +
        Object.values(H).join(' and ') +
        ' stand-ins in every precheck and gate. ' +
        (last
          ? 'The newest VR run ' +
            (lastR === 'fail'
              ? 'failed: its last lines are open below.'
              : lastR === 'pass'
                ? 'passed.'
                : 'kept an earlier pass.')
          : 'No VR run is in the book yet.')
      : !w.runner
        ? 'The VR checks set themselves up once Set it up (Home) puts the kit in this mission. Nothing to type.'
        : wv.state === 'none' && !(wv.missing || []).length
          ? 'No page in this mission uses WebXR, so there is nothing to play in VR. VR stays optional: when a page gets an Enter VR button, this screen wires it into every precheck and gate by itself.'
          : 'A page uses WebXR, but its Enter VR button has no name the app can find. The note below says which page and what to do.';
    const { root, list, box } = frame(
      'vr',
      short,
      [
        ['checks', (d.checks || []).length],
        ['must pass', (d.checks || []).filter((c) => c.level === 'must').length],
        ['VR pages', (d.pages || []).length],
        ['newest VR run', lastR || '-', lastR === 'fail' ? 'bad' : lastR === 'pass' ? 'good' : ''],
      ],
      [
        select('Area', [['all', 'All'], ...areas.map((a) => [a, a[0].toUpperCase() + a.slice(1)])], f.area, (v) =>
          setF('vr', 'area', v),
        ),
        select(
          'Level',
          [
            ['all', 'All'],
            ['must', 'Must pass'],
            ['should', 'Should (warns)'],
          ],
          f.level,
          (v) => setF('vr', 'level', v),
        ),
        select('Headset', [['all', 'Both'], ...Object.entries(H)], f.hs, (v) => setF('vr', 'hs', v)),
        search('pinch, sound, recentre...', f.q, (v) => setF('vr', 'q', v)),
      ],
    );
    const extra = el('div');
    if (ready && wv.state === 'wired') {
      const p = el(
        'p',
        'hint',
        'DreamSuite set this up for you just now: ' +
          (wv.pages || []).join(', ') +
          ' in harness.vr.json, and check:vr in package.json and the suites. Commit them with your next change.',
      );
      extra.append(p);
    }
    if ((wv.missing || []).length) {
      const ul = el('ul', 'cv__needs');
      wv.missing.forEach((pg) => {
        const li = el('li', 'cv__need cv__need--yellow');
        li.append(
          el('strong', '', pg + ' uses WebXR, but its Enter VR button has no id the app can find'),
          el(
            'span',
            'hint',
            'Give that button an id with vr in it, such as id="enter-vr" (or ask your AI agent to). This screen then wires the page in by itself.',
          ),
        );
        ul.append(li);
      });
      extra.append(ul);
    }
    if ((d.pages || []).length) {
      const ul = el('ul', 'cv__needs');
      d.pages.forEach((pg) => {
        const li = el('li', 'cv__need cv__need--grey');
        li.append(
          el('strong', '', (pg.name || 'page') + ' ' + pg.path),
          el(
            'span',
            'hint',
            'on ' +
              pg.headsets.map((h) => H[h] || h).join(' and ') +
              (pg.skips.length ? '; skips ' + pg.skips.join(', ') : ''),
          ),
        );
        ul.append(li);
      });
      extra.append(ul);
    }
    if ((d.runs || []).length) {
      const det = el('details', 'card cv__check');
      det.append(el('summary', '', 'VR runs (' + d.runs.length + ', newest first)'));
      const ol = el('ol');
      d.runs.slice(0, 20).forEach((r) => {
        const li = el('li');
        const bad = r.suites.find((x) => x.r === 'fail');
        li.append(
          word(bad ? 'fail' : (r.suites[0] || {}).r || '-', tone(bad ? 'fail' : (r.suites[0] || {}).r)),
          el(
            'span',
            '',
            ' ' +
              when(r.started) +
              ', ' +
              (PLACE[r.place] || r.place) +
              ', ' +
              (r.pr ? 'pull request ' + r.pr : r.branch || r.commit),
          ),
        );
        if (bad && bad.tail) {
          const pre = el('pre', 'cv__tail');
          pre.textContent = bad.tail.join('\n');
          li.append(pre);
        }
        ol.append(li);
      });
      det.append(ol);
      if (lastR === 'fail') det.open = true;
      extra.append(det);
    }
    root.insertBefore(extra, root.querySelector('.cv__two'));
    if ((d.checks || []).length) {
      const bars = areas.map((a) => ({
        label: a,
        parts: [
          { v: d.checks.filter((c) => c.area === a && c.level === 'must').length, color: C.bad, name: 'must pass' },
          {
            v: d.checks.filter((c) => c.area === a && c.level === 'should').length,
            color: C.other,
            name: 'should (warns)',
          },
        ],
      }));
      const [c1, t1] = with3d('vr-areas', columnsSvg(bars, 'VR checks per area, must and should'), bars);
      const both = d.checks.filter((c) => !c.headsets && !c.once).length,
        q = d.checks.filter((c) => c.headsets && c.headsets.length === 1 && c.headsets[0] === 'quest3').length,
        vp = d.checks.filter((c) => c.headsets && c.headsets.length === 1 && c.headsets[0] === 'visionpro').length,
        once = d.checks.filter((c) => c.once).length;
      charts(root, [
        panel(
          'Checks per area',
          c1,
          [
            ['Must pass', C.bad],
            ['Should (warns)', C.other],
          ],
          'From getting in, through frames and hands, to sound.',
          t1,
        ),
        panel(
          'Which headset plays them',
          ringSvg(
            [
              ['Both stand-ins', both, C.kept],
              ['Quest 3 only', q, C.good],
              ['Vision Pro only', vp, C.other],
              ['Once a page, no headset', once, C.none],
            ],
            'checks',
          ),
          [
            ['Both stand-ins', C.kept],
            ['Quest 3 only', C.good],
            ['Vision Pro only', C.other],
            ['Once a page', C.none],
          ],
        ),
      ]);
    }
    list.append(
      ...table(
        'vr',
        ['Check', 'Area', 'Level', 'Headsets', 'Holds'],
        rows,
        (c) => [
          c.id,
          c.area,
          word(c.level === 'must' ? 'must' : 'should', c.level === 'must' ? 'bad' : 'warn'),
          c.once ? 'once a page' : (c.headsets || Object.keys(H)).map((h) => H[h] || h).join(', '),
          c.name,
        ],
        (c) =>
          drawer(box, c.id, [
            ['What it holds', c.name],
            ['Level', c.level === 'must' ? 'Must pass: a failure fails the run' : 'Should: a miss only warns'],
            [
              'Played on',
              c.once
                ? 'once a page, no headset needed'
                : (c.headsets || Object.keys(H)).map((h) => H[h] || h).join(' and '),
            ],
            ['The rule it comes from', c.rule],
            [
              'What it cannot prove',
              "How it looks in the lenses, how fast the headset's own chip draws it, or comfort: only a person in the headset can say those.",
            ],
          ]),
      ),
    );
  }

  const DRAW = {
    a3d: drawA3d,
    runs: drawRuns,
    line: drawLine,
    suites: drawSuites,
    speed: drawSpeed,
    team: drawTeam,
    chan: drawChan,
    reactor: drawReactor,
    vr: drawVr,
  };
  // Draws a section from the answer already held.
  function draw(section) {
    const h = held[section];
    if (!h || !h.data) return;
    try {
      DRAW[section](h.data);
    } catch (e) {
      const r = document.getElementById('cv-' + section);
      r.textContent = '';
      r.append(el('p', 'error', 'This screen could not be drawn: ' + String(e)));
    }
  }

  // Asks the app for a section's numbers, then draws it; the robot sums up what needs looking at.
  async function load(section) {
    if (!invoke) return;
    held[section] = held[section] || { data: null, page: 0, filter: {}, open: null };
    const root = document.getElementById('cv-' + section);
    if (!root) return;
    if (!held[section].data) {
      root.textContent = '';
      root.append(el('p', 'hint', "Reading the mission's books."));
    }
    try {
      held[section].data = await invoke('console_view', { section });
      draw(section);
      botSays(section, held[section].data);
    } catch (e) {
      root.textContent = '';
      root.append(el('p', 'error', String(e)));
    }
  }

  // The helper robot's one line for a screen when something there needs looking at, at most once in 10 minutes.
  function botSays(section, d) {
    if (!window.Bot) return;
    let say = null;
    let pose = 'scan';
    if (section === 'runs' && d.runs && d.runs[0] && d.runs[0].result === 'fail') {
      say = "The newest run failed. Press it to read the failed check's last lines.";
      pose = 'wrench';
    }
    if (section === 'suites' && (d.suites || []).some((s) => s.flaky)) {
      {
        const n = d.suites.filter((s) => s.flaky).length;
        say = n + (n === 1 ? ' flaky check. Fix it first.' : ' flaky checks. Fix the slowest one first.');
      }
      pose = 'wrench';
    }
    if (section === 'speed' && d.double && d.double.percent != null && d.double.percent >= d.double.target) {
      say = 'Double green is on target this week.';
      pose = 'thumb';
    }
    if (section === 'line' && (d.builds || []).some((b) => b.light === 'red')) {
      say = 'A change on the line is red. Its row says which station.';
      pose = 'wrench';
    }
    if (section === 'team' && (d.items || []).some((x) => x.approval && x.approval.state === 'waiting')) {
      say = 'An agent is waiting for your go-ahead. Press its row to answer.';
      pose = 'wave';
    }
    if (section === 'reactor' && (d.problems || []).length) {
      say = 'The reactor tables have shape problems. They are listed on top.';
      pose = 'wrench';
    }
    if (section === 'vr' && d.runs && d.runs[0] && d.runs[0].suites.some((x) => x.r === 'fail')) {
      say = 'The newest VR run failed. Its last lines are open on top.';
      pose = 'wrench';
    }
    if (section === 'vr' && d.wired && !d.wired.config) {
      say = 'VR checks are not set up here yet. Four short steps are listed on top.';
      pose = 'wave';
    }
    if (say) window.Bot.come(pose, say, { kind: 'console-' + section, from: 'wave' });
  }

  // Loads a screen each time it is opened.
  function wire() {
    document.addEventListener('linetab', (e) => {
      if (SECTIONS.includes(e.detail)) load(e.detail);
    });
    const L = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
    if (L)
      L('team-changed', () => {
        if (held.team && held.team.data) load('team');
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();

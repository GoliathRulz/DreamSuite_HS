// portfolio.js - runs the Portfolio Dashboard (portfolio.html): the tiles that count Missions by health, the client
// picker when Clients is on, then one panel per Mission with its health chip and reason, the plain numbers with a
// "what this means" line each, three small charts (burndown, velocity, bugs found and fixed) that each have a legend
// and a Show as a table view, and Epic progress bars.
// Charts are drawn as SVG with createElementNS and textContent only; the server checks every call again.
// Flow: Suite.who -> web_portfolio ({ client }) -> drawTiles + drawMission per Mission; the client picker asks again;
// Print calls window.print().
// Works with: web/public/portfolio.html, portfolio.css, shell.js, websam.js, web/server/lib/portfolio.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const NS = 'http://www.w3.org/2000/svg';
  // The drawing box every chart uses; the SVG scales to its panel.
  const W = 320;
  const H = 170;
  // Room kept for the axis words on each side of a chart.
  const PAD = { l: 34, r: 10, t: 10, b: 28 };
  // The icon shown beside each health word, so health never rests on colour alone.
  const ICON = { on: '✔', risk: '⚠', off: '✖', none: '–' };

  // Makes one SVG element with its attributes.
  function svg(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
    return n;
  }
  // Makes an SVG text label with its words set as text.
  function label(x, y, words, anchor) {
    const t = svg('text', { x, y, 'text-anchor': anchor || 'middle' });
    t.textContent = words;
    return t;
  }
  // A health chip: icon plus word, coloured by health.
  function chip(h, words) {
    const c = el('span', 'chip chip--' + h);
    c.append(el('span', '', ICON[h] || ''), el('span', '', words));
    c.firstChild.setAttribute('aria-hidden', 'true');
    return c;
  }
  // One plain number with its title and the line that says what it means.
  function num(title, value, means) {
    const d = el('div');
    d.append(el('span', 'hint', title), el('b', '', value), el('p', '', means));
    return d;
  }
  // A short month and day for an ISO date, for axis labels.
  function short(iso) {
    const d = new Date(iso + 'T00:00:00Z');
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  // A rounded top for a scale: four even steps of 1, 2 or 5 times a power of ten, so every gridline is a whole number.
  function top(max) {
    const raw = Math.max(1, max) / 4;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map((k) => k * p).find((x) => x >= raw);
    return Math.max(4, Math.ceil(step) * 4);
  }
  // The chart frame: an SVG with the y gridlines and their numbers, and the x and y mapping functions.
  function frame(name, max, count) {
    const s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': name });
    const ymax = top(max);
    const iw = W - PAD.l - PAD.r;
    const ih = H - PAD.t - PAD.b;
    const y = (v) => PAD.t + ih - (v / ymax) * ih;
    const x = (i) => PAD.l + (count <= 1 ? iw / 2 : (i * iw) / (count - 1));
    for (let k = 0; k <= 4; k++) {
      const v = (ymax * k) / 4;
      s.append(svg('line', { class: 'grid', x1: PAD.l, x2: W - PAD.r, y1: y(v), y2: y(v) }));
      s.append(label(PAD.l - 6, y(v) + 4, String(Math.round(v)), 'end'));
    }
    return { s, x, y, iw, ih };
  }
  // A legend list; each entry is [css key class, words].
  function legend(items) {
    const ul = el('ul', 'legend');
    for (const [k, w] of items) ul.append(el('li', k, w));
    return ul;
  }
  // The table view of a chart: a caption, headings and rows of plain values.
  function table(caption, heads, rows) {
    const t = el('table');
    t.append(el('caption', '', caption));
    const hr = el('tr');
    for (const h of heads) {
      const th = el('th', '', h);
      th.scope = 'col';
      hr.append(th);
    }
    const head = el('thead');
    head.append(hr);
    const body = el('tbody');
    for (const r of rows) {
      const tr = el('tr');
      for (const c of r) tr.append(el('td', '', c === null || c === undefined ? '-' : String(c)));
      body.append(tr);
    }
    t.append(head, body);
    return t;
  }
  // Wraps a chart with its heading, legend and a button that swaps it for its table.
  function box(title, chart, keys, tbl) {
    const f = el('figure', 'chart');
    f.append(el('figcaption', '', title));
    if (keys) f.append(keys);
    tbl.hidden = true;
    const b = el('button', 'ghost', 'Show as a table');
    b.type = 'button';
    b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', () => {
      const show = tbl.hidden;
      tbl.hidden = !show;
      chart.style.display = show ? 'none' : '';
      b.textContent = show ? 'Show as a chart' : 'Show as a table';
      b.setAttribute('aria-expanded', String(show));
    });
    f.append(chart, tbl, b);
    return f;
  }

  // The active sprint's burndown: points left each day against the straight ideal line.
  function burnChart(sp) {
    const d = sp.days;
    const max = Math.max(sp.planned, sp.scope, ...d.map((p) => p.left), 1);
    const span = Math.max(d.length, d.length && d[0].ideal !== null && sp.timeUsed ? d.length / sp.timeUsed : 1);
    const c = frame(sp.name + ' burndown: points left each day', max, Math.round(span));
    const pts = (key) =>
      d
        .filter((p) => p[key] !== null)
        .map((p, i) => c.x(i) + ',' + c.y(p[key]))
        .join(' ');
    if (d.some((p) => p.ideal !== null)) c.s.append(svg('polyline', { class: 'ideal', points: pts('ideal') }));
    c.s.append(svg('polyline', { class: 'line s1', points: pts('left'), fill: 'none' }));
    const last = d.length - 1;
    if (last >= 0) c.s.append(svg('circle', { class: 's1', cx: c.x(last), cy: c.y(d[last].left), r: 4 }));
    if (d.length) {
      c.s.append(label(c.x(0), H - 8, short(d[0].day), 'start'));
      c.s.append(label(c.x(last), H - 8, short(d[last].day), 'end'));
    }
    const keys = legend([
      ['k1', 'Points left'],
      ['kd', 'Ideal'],
    ]);
    const tbl = table(
      sp.name + ' burndown',
      ['Day', 'Points left', 'Ideal'],
      d.map((p) => [p.day, p.left, p.ideal]),
    );
    return box('Sprint burndown: ' + sp.name, c.s, keys, tbl);
  }
  // Two bars per group (series 1 then series 2), with a 2px gap between them.
  function pairBars(title, name, rows, k1, k2, w1, w2, xlab) {
    const max = Math.max(1, ...rows.map((r) => Math.max(r[k1] || 0, r[k2] || 0)));
    const c = frame(name, max, rows.length);
    const slot = c.iw / Math.max(rows.length, 1);
    const bw = Math.max(3, Math.min(16, slot / 2 - 4));
    rows.forEach((r, i) => {
      const mid = PAD.l + slot * i + slot / 2;
      for (const [k, cls, dx] of [
        [k1, 's1', -bw - 1],
        [k2, 's2', 1],
      ]) {
        const v = r[k];
        if (v === null || v === undefined) continue;
        const y = c.y(v);
        const h = Math.max(0, H - PAD.b - y);
        c.s.append(svg('rect', { class: cls, x: mid + dx, y, width: bw, height: h, rx: 2 }));
      }
    });
    if (rows.length) {
      c.s.append(label(PAD.l + slot / 2, H - 8, xlab(rows[0]), 'start'));
      if (rows.length > 1) c.s.append(label(W - PAD.r - slot / 2, H - 8, xlab(rows[rows.length - 1]), 'end'));
    }
    const keys = legend([
      ['k1', w1],
      ['k2', w2],
    ]);
    const tbl = table(
      name,
      ['', w1, w2],
      rows.map((r) => [xlab(r), r[k1], r[k2]]),
    );
    return box(title, c.s, keys, tbl);
  }

  // Draws one Mission's panel: chip, reason, numbers, charts.
  function drawMission(m) {
    const p = el('section', 'panel');
    const hid = 'pm-' + m.id;
    const h = el('h2', '', m.name);
    h.id = hid;
    p.setAttribute('aria-labelledby', hid);
    const head = el('p', 'row');
    head.append(chip(m.health, m.health_words));
    if (m.client) head.append(el('span', 'hint', 'Client: ' + m.client));
    p.append(h, head, el('p', '', m.why));
    const n = el('div', 'nums');
    if (m.agile) {
      const v = m.velocity || [];
      const avg = v.length ? Math.round(v.reduce((a, x) => a + x.done, 0) / v.length) : null;
      n.append(
        num(
          'Velocity',
          avg === null ? '-' : avg + ' pts',
          'Points the team finishes in a sprint, on average over the last ' +
            (v.length === 1 ? 'sprint.' : v.length + ' sprints.'),
        ),
        num(
          'Steady pace',
          m.steady === null ? 'Too soon' : m.steady ? 'Yes' : 'No',
          'Yes when sprint totals stay close to each other, so plans can trust them.',
        ),
        num(
          'Said and did',
          m.sayDo === null ? '-' : m.sayDo + '%',
          'How much of what sprints planned they finished. 80% or more is healthy.',
        ),
        num(
          'Cycle time',
          m.cycleDays === null ? '-' : m.cycleDays + ' days',
          'Middle time from starting a story to finishing it, over 90 days.',
        ),
        num(
          'UAT pass rate',
          m.uat.passRate === null ? 'Too few' : m.uat.passRate + '%',
          'Share of acceptance checks testers passed (' + m.uat.results + ' results, needs 5).',
        ),
      );
    }
    n.append(
      num('Open bugs', String(m.openBugs), 'Bugs not fixed yet.'),
      num('Escaped bugs', String(m.escaped), 'Bugs found by testers or the Help desk, not by the team first.'),
    );
    if (m.feedback !== null) n.append(num('Open feedback', String(m.feedback), 'Help desk tickets still waiting.'));
    if (m.gate)
      n.append(
        num(
          'Gate',
          m.gate.passRate === null ? m.gate.runs + ' runs' : m.gate.passRate + '% passed',
          m.gate.runs + ' runs this week from a linked PC' + (m.gate.at ? ', ' + S.ago(m.gate.at) : '') + '.',
        ),
      );
    p.append(n);
    const charts = el('div', 'charts');
    if (m.sprint && m.sprint.days.length) charts.append(burnChart(m.sprint));
    if (m.velocity && m.velocity.length)
      charts.append(
        pairBars(
          'Velocity: done and planned',
          'Points done and planned per sprint',
          m.velocity,
          'done',
          'planned',
          'Done',
          'Planned',
          (r) => r.name,
        ),
      );
    if (m.bugs && m.bugs.some((b) => b.found || b.fixed))
      charts.append(
        pairBars(
          'Bugs found and fixed each week',
          'Bugs found and fixed each week',
          m.bugs,
          'found',
          'fixed',
          'Found',
          'Fixed',
          (r) => short(r.week),
        ),
      );
    if (charts.childNodes.length) p.append(charts);
    if (m.epics && m.epics.length) {
      p.append(el('h3', '', 'Epic progress'));
      const ul = el('ul', 'epics');
      for (const e of m.epics) {
        const li = el('li');
        const bar = el('div', 'bar');
        const fill = el('span');
        fill.style.width = e.pct + '%';
        bar.append(fill);
        bar.setAttribute('role', 'img');
        bar.setAttribute('aria-label', e.title + ': ' + e.pct + '% done');
        li.append(el('span', '', e.title + ': ' + e.done + ' of ' + e.total + ' points (' + e.pct + '%)'), bar);
        ul.append(li);
      }
      p.append(ul);
    }
    return p;
  }

  // The tiles at the top: how many Missions sit in each health.
  function drawTiles(v) {
    const t = v.totals;
    const tile = (words, count, h) => {
      const li = el('li');
      li.append(el('b', '', String(count)));
      li.append(h ? chip(h, words) : el('span', '', words));
      return li;
    };
    $('p-tiles').replaceChildren(
      tile('Missions', t.missions),
      tile(v.health.on, t.on, 'on'),
      tile(v.health.risk, t.risk, 'risk'),
      tile(v.health.off, t.off, 'off'),
      tile(v.health.none, t.none, 'none'),
    );
  }
  // The client picker: shown only when Clients is on.
  function drawClients(v) {
    const f = $('f-client');
    if (!v.clients) {
      f.hidden = true;
      return;
    }
    f.hidden = false;
    const sel = $('p-client');
    const all = el('option', '', 'All clients');
    all.value = '';
    sel.replaceChildren(all, ...v.clients.map((c) => Object.assign(el('option', '', c.title), { value: c.id })));
    sel.value = v.client || '';
  }

  let dashboard;
  // Show a count and denominator for each check without confusing unavailable reports with passes.
  function validation(v) {
    dashboard = v;
    const grid = $('validation-grid');
    grid.replaceChildren();
    const by = $('validation-by').value;
    const groups = new Map();
    for (const m of v.missions) {
      const label = by === 'all' ? 'All visible Missions' : m[by] || 'Unassigned';
      const key = JSON.stringify([m.clientId || '', label]);
      const group = by === 'all' ? label : by === 'client' ? m.clientId || label : key;
      if (!groups.has(group))
        groups.set(group, {
          label: by === 'product' || by === 'office' ? [m.client, label].filter(Boolean).join(' / ') : label,
          rows: [],
        });
      groups.get(group).rows.push(m);
    }
    for (const { label, rows } of groups.values()) {
      const d = el('details', 'panel');
      d.open = by === 'all';
      const total = rows.length;
      const done = rows.filter((m) => m.validation?.complete).length;
      d.append(el('summary', '', label + ' · ' + done + ' of ' + total + ' complete'));
      const list = el('ul', 'tiles');
      for (const key of v.validationKeys || []) {
        const n = rows.filter((m) => m.validation?.current && m.validation.areas[key] === 'passed').length;
        const item = el('li', '', '' + key.replaceAll('-', ' ') + ' · ' + n + '/' + total);
        const meter = el('progress', '');
        meter.max = total;
        meter.value = n;
        meter.setAttribute('aria-label', key);
        item.append(meter);
        list.append(item);
      }
      const vr = rows.filter((m) => m.validation?.areas?.vr);
      if (vr.length) {
        const passed = vr.filter((m) => m.validation.current && m.validation.areas.vr === 'passed').length;
        const item = el('li', '', 'Orbit Lab · VR simulation · ' + passed + '/' + vr.length);
        const meter = el('progress', '');
        meter.max = vr.length;
        meter.value = passed;
        meter.setAttribute('aria-label', 'VR simulations passed');
        item.append(meter);
        list.append(item);
      }
      d.append(list);
      for (const m of rows) {
        const r = m.validation;
        const status = !r
          ? 'No report'
          : !r.current
            ? 'Stale or uncommitted'
            : r.complete
              ? 'All checked'
              : 'Review needed';
        const detail = el('details', '');
        detail.append(el('summary', '', m.name + ' · ' + status));
        if (r) {
          detail.append(el('p', 'hint', 'Checked ' + new Date(r.checkedAt * 1000).toLocaleString()));
          for (const [k, state] of Object.entries(r.areas))
            detail.append(el('p', '', (k === 'vr' ? 'VR simulation' : k) + ' · ' + state));
        }
        if (v.canGroup) {
          const product = el('input', ''),
            office = el('input', '');
          product.value = m.product;
          office.value = m.office;
          const save = el('button', 'ghost', 'Save with 2FA');
          save.type = 'button';
          for (const [n, field] of [
            ['Product', product],
            ['Program office', office],
          ]) {
            field.maxLength = 60;
            const l = el('label', '', n);
            l.append(field);
            detail.append(l);
          }
          save.onclick = () => authorize('group', { mission: m.id, product: product.value, office: office.value });
          detail.append(save);
        }
        d.append(detail);
      }
      grid.append(d);
    }
  }
  // Only audited and freshly recomputed totals are exposed to the browser print dialog.
  async function authorize(action, extra = {}) {
    const code = $('portfolio-code').value;
    $('portfolio-code').value = '';
    try {
      const result = await S.invoke('web_portfolio_output', {
        action,
        ...extra,
        client: $('p-client').value || '',
        code,
      });
      if (action === 'group') {
        await load();
        return;
      }
      const text = [
        'DreamSuite / Mission validation',
        'Missions checked in full: ' + result.complete + ' / ' + result.total,
      ];
      for (const [key, count] of Object.entries(result.counts)) text.push(key + '   ' + count + ' / ' + result.total);
      if (result.vr?.reported)
        text.push('VR simulation   ' + result.vr.passed + ' / ' + result.vr.reported + ' reporting VR Missions');
      text.push('Device reports only. Missing or stale checks are excluded from pass counts.');
      document.documentElement.dataset.safePrint = text.join('\n');
      try {
        window.print();
      } finally {
        delete document.documentElement.dataset.safePrint;
      }
    } catch (e) {
      S.err(String(e));
    }
  }
  // Asks the server for the dashboard and draws it.
  function load() {
    const client = $('p-client').value || '';
    return S.invoke('web_portfolio', { client }).then(
      (v) => {
        drawTiles(v);
        drawClients(v);
        $('p-at').textContent = 'Worked out ' + new Date(v.at).toLocaleString() + '.';
        $('p-list').replaceChildren(...v.missions.map(drawMission));
        validation(v);
        $('p-none').hidden = v.missions.length > 0;
      },
      (x) => S.err(String(x)),
    );
  }

  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('portfolio'));
  S.who.then((me) => {
    if (!me) return;
    if (!S.can(me, 'portfolio_view')) {
      for (const panel of document.querySelectorAll('main .panel')) panel.hidden = true;
      S.err('Your role does not allow this page.');
      return;
    }
    $('p-client').addEventListener('change', load);
    $('f-client').addEventListener('submit', (e) => e.preventDefault());
    $('validation-by').onchange = () => {
      if (dashboard) validation(dashboard);
    };
    $('p-print').onclick = () => authorize('print');
    $('p-pdf').onclick = () => authorize('pdf');
    $('p-refresh').onclick = load;
    load();
  });
})();

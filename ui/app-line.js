// The window's main script, part 3: The Line's tabs: kit releases, gate health and the flow log, each read from the
// kit's own change log, run book and flow records. Text is set with textContent only (never HTML).
// Flow: go() in app.js opens a tab; its load function asks gate_stats or kit_releases and draws the
// charts, KPIs and lists; nothing is counted here that the kit cannot give.
// Works with: ui/app.js (the shared helpers), ui/chart3d.js (the 3D charts), ui/console.js, src-tauri/src/lib.rs.
(function () {
  'use strict';
  // What this part reads from the parts before it.
  const { $, botSum, invoke, pager, reduced, shared, store } = window.DSApp;
  // KIT RELEASES: the chart and the newest five, from the kit's own change log (the app checks the kit against its
  // manifest before it reads it). The chart is drawn with DOM calls, never HTML strings.
  const SVG = 'http://www.w3.org/2000/svg';
  // Makes an element with attributes and text, never HTML.
  function el(name, attrs, text) {
    const n = document.createElementNS(SVG, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  // 3D VIEWS ON THE CHARTS (Studio 2 step 6). Every flat
  // chart gets a 3D / Flat switch of its own; the flat chart is always drawn and stays the one for exact reading. The
  // default comes from Settings (3D views, on unless turned off); a chart's own pick is remembered on this computer.
  // With no WebGL the chart stays flat and says why.
  const c3 = {};
  const c3On = () => store.get('set.3d') !== '0';
  // Reuse one live query so redraws follow the system preference without allocating another query.
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const c3Reduced = () => motionQuery.matches;
  // True when a chart should show in 3D, by its own switch or the global one.
  function c3Mode(id) {
    const m = store.get('c3.' + id);
    return m ? m === '3d' : c3On();
  }
  // Finds or makes the 3D slot that sits beside one flat chart.
  function c3Slot(id) {
    if (c3[id]) return c3[id];
    const svg = $(id),
      fig = svg.closest('figure');
    const cv = document.createElement('canvas');
    cv.className = 'c3';
    cv.hidden = true;
    cv.setAttribute(
      'aria-label',
      'This chart in 3D: drag to turn it, scroll to zoom. The flat view gives exact values.',
    );
    svg.after(cv);
    const box = document.createElement('span');
    box.className = 'c3-toggle';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Chart view');
    const b3 = document.createElement('button'),
      bf = document.createElement('button');
    b3.type = bf.type = 'button';
    b3.className = bf.className = 'ghost tiny';
    b3.textContent = '3D';
    bf.textContent = 'Flat';
    box.append(b3, bf);
    const head = fig.querySelector('.chart__head');
    if (head) head.append(box);
    else {
      const h = document.createElement('div');
      h.className = 'chart__head c3-head';
      h.append(box);
      fig.prepend(h);
    }
    const s = (c3[id] = { svg, cv, b3, bf, chart: null, bars: null, failed: false });
    b3.addEventListener('click', () => {
      store.set('c3.' + id, '3d');
      c3Show(id);
    });
    bf.addEventListener('click', () => {
      store.set('c3.' + id, 'flat');
      c3Show(id);
    });
    return s;
  }
  // Shows or hides one chart's 3D view and draws it.
  async function c3Show(id) {
    const s = c3[id];
    const want = c3Mode(id) && !s.failed && !!s.bars;
    s.b3.setAttribute('aria-pressed', String(want));
    s.bf.setAttribute('aria-pressed', String(!want));
    s.cv.hidden = !want;
    s.svg.style.display = want ? 'none' : '';
    if (!want) return;
    try {
      if (!s.chart) {
        const m = await import('./chart3d.js');
        s.chart = await m.columns(s.cv, { bars: s.bars, reduced: c3Reduced() });
      } else s.chart.update(s.bars);
    } catch (err) {
      s.failed = true;
      s.b3.disabled = true;
      s.b3.title = '3D needs WebGL, which this computer did not give: ' + String((err && err.message) || err);
      s.cv.hidden = true;
      s.svg.style.display = '';
      s.b3.setAttribute('aria-pressed', 'false');
      s.bf.setAttribute('aria-pressed', 'true');
    }
  }
  // Gives a chart's bars to its 3D view and redraws it.
  function feed3d(id, bars) {
    c3Slot(id).bars = bars;
    c3Show(id);
  }
  // The Monday that starts the week of a date.
  function weekStart(d) {
    const t = new Date(d + 'T00:00:00Z');
    const day = (t.getUTCDay() + 6) % 7;
    t.setUTCDate(t.getUTCDate() - day);
    return t;
  }
  // Draws the releases charts from the kit's release list.
  function drawReleases(list) {
    $('rel-count').textContent = list.length + ' releases since ' + (list.length ? list[list.length - 1].date : '');
    const WEEKS = 8;
    const last = weekStart(list.length ? list[0].date : new Date().toISOString().slice(0, 10));
    const weeks = [];
    for (let i = WEEKS - 1; i >= 0; i--) {
      const w = new Date(last);
      w.setUTCDate(w.getUTCDate() - 7 * i);
      weeks.push({ start: w, n: 0 });
    }
    for (const r of list) {
      const w = weekStart(r.date).getTime();
      const hit = weeks.find((x) => x.start.getTime() === w);
      if (hit) hit.n += 1;
    }
    const svg = $('rel-chart');
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const defs = el('defs', {});
    const g = el('linearGradient', { id: 'rel-grad', x1: '0', y1: '0', x2: '0', y2: '1' });
    g.append(
      el('stop', { offset: '0', 'stop-color': '#ff9ed8' }),
      el('stop', { offset: '1', 'stop-color': '#b9a3ff' }),
    );
    defs.append(g);
    svg.append(defs);
    const max = Math.max(1, ...weeks.map((w) => w.n));
    // Drawn in the chart's real pixels. The width follows the panel; the height and the 13px text stay put.
    const W = Math.max(280, Math.round(svg.getBoundingClientRect().width) || 400),
      H = 132;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const slot = W / WEEKS,
      bw = Math.min(slot * 0.56, 56),
      top = 22,
      h = 76;
    svg.append(el('line', { class: 'base', x1: 0, x2: W, y1: top + h, y2: top + h }));
    weeks.forEach((w, i) => {
      const bh = Math.round((w.n / max) * h);
      const x = i * slot + (slot - bw) / 2;
      const bar = el('rect', {
        class: 'bar',
        x: x.toFixed(1),
        y: top + h - bh,
        width: bw.toFixed(1),
        height: Math.max(bh, w.n ? 2 : 0),
        rx: 4,
      });
      bar.append(el('title', {}, w.n + ' in the week of ' + w.start.toISOString().slice(5, 10)));
      svg.append(bar);
      if (w.n)
        svg.append(
          el(
            'text',
            { class: 'val', x: (x + bw / 2).toFixed(1), y: top + h - bh - 5, 'text-anchor': 'middle' },
            String(w.n),
          ),
        );
      const label = w.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
      svg.append(
        el('text', { class: 'axis', x: (x + bw / 2).toFixed(1), y: top + h + 20, 'text-anchor': 'middle' }, label),
      );
    });
    feed3d(
      'rel-chart',
      weeks.map((w) => ({ label: w.start.toISOString().slice(0, 10), parts: [{ v: w.n, color: '#b9a3ff' }] })),
    );
    $('rel-cap').textContent = 'Releases per week, last ' + WEEKS + " weeks, from the kit's own change log.";
    drawRelKpis(list);
    wireRelFilters(list);
  }
  // KIT RELEASES TAB. Every field comes from the kit's own change log, read by the core after the kit
  // passed its check: the kind (major, minor, patch, against the release before), whether it is the kit in this app,
  // every change line, what an upgrade needs by hand, whether the by-hand part says how to roll back, and the rule ids
  // it names. Text only, built with DOM calls.
  const KIND = { major: 'Major', minor: 'Minor', patch: 'Patch', first: 'First release' };
  // Makes one number tile with its label and note.
  function tile(n, label, sub) {
    const li = document.createElement('li');
    const v = document.createElement('span');
    v.className = 'kpi__v';
    v.textContent = n;
    const l = document.createElement('span');
    l.className = 'kpi__l';
    l.textContent = label;
    li.append(v, l);
    if (sub) {
      const s2 = document.createElement('span');
      s2.className = 'kpi__s';
      s2.textContent = sub;
      li.append(s2);
    }
    return li;
  }
  // Draws the number tiles above the releases list.
  function drawRelKpis(list) {
    const now = list.length ? new Date(list[0].date + 'T00:00:00Z') : new Date();
    const since = (days) => list.filter((r) => (now - new Date(r.date + 'T00:00:00Z')) / 864e5 < days).length;
    const hand = list.filter((r) => !r.nothing_by_hand).length;
    const back = list.filter((r) => !r.nothing_by_hand && r.rollback).length;
    const ul = $('rel-kpis');
    ul.replaceChildren(
      tile(list.length ? list[0].version : '-', 'Kit in this app', list.length ? 'released ' + list[0].date : ''),
      tile(String(since(30)), 'Releases, last 30 days', since(7) + ' in the last 7'),
      tile(
        String(list.filter((r) => r.kind === 'major').length) +
          ' / ' +
          list.filter((r) => r.kind === 'minor').length +
          ' / ' +
          list.filter((r) => r.kind === 'patch').length,
        'Major / minor / patch',
        '',
      ),
      tile(String(hand), 'Need steps by hand', list.length - hand + ' need nothing extra'),
      tile(
        hand ? Math.round((back / hand) * 100) + '%' : '-',
        'Hand steps with a way back',
        back + ' of ' + hand + ' say how to roll back',
      ),
      tile(String(new Set(list.flatMap((r) => r.rules)).size), 'Rules named', 'across every release'),
    );
  }
  // Makes a small coloured tag with a hover title.
  function tag(text, cls, title) {
    const t = document.createElement('span');
    t.className = 'tag ' + cls;
    t.textContent = text;
    if (title) t.title = title;
    return t;
  }
  // Like marked, for release text, keeping the line breaks.
  function withMarks(text, words) {
    const frag = document.createDocumentFragment();
    if (!words.length) {
      frag.append(text);
      return frag;
    }
    const low = text.toLowerCase();
    let i = 0;
    while (i < text.length) {
      let best = -1,
        len = 0;
      for (const w of words) {
        const at = low.indexOf(w, i);
        if (at !== -1 && (best === -1 || at < best)) {
          best = at;
          len = w.length;
        }
      }
      if (best === -1) {
        frag.append(text.slice(i));
        break;
      }
      if (best > i) frag.append(text.slice(i, best));
      const m = document.createElement('mark');
      m.textContent = text.slice(best, best + len);
      frag.append(m);
      i = best + len;
    }
    return frag;
  }
  let relWired = false;
  // Builds the releases filter chips and hooks them up.
  function wireRelFilters(list) {
    const groups = [
      {
        name: 'Kind',
        key: 'kind',
        opts: [
          ['major', 'Major'],
          ['minor', 'Minor'],
          ['patch', 'Patch'],
        ],
        test: (r, v) => r.kind === v,
      },
      {
        name: 'Upgrade',
        key: 'hand',
        opts: [
          ['hand', 'Steps by hand'],
          ['none', 'Nothing by hand'],
          ['back', 'Says how to roll back'],
        ],
        test: (r, v) =>
          v === 'hand' ? !r.nothing_by_hand : v === 'none' ? r.nothing_by_hand : !r.nothing_by_hand && r.rollback,
      },
      {
        name: 'When',
        key: 'when',
        one: true,
        opts: [
          ['7', 'Last 7 days'],
          ['30', 'Last 30 days'],
        ],
        test: (r, v) => (new Date(list[0].date + 'T00:00:00Z') - new Date(r.date + 'T00:00:00Z')) / 864e5 < Number(v),
      },
    ];
    const picked = {};
    groups.forEach((g) => {
      picked[g.key] = new Set();
    });
    const pg = { page: 0, size: 10 };
    shared.findRels = list;
    const box = $('rel-filters');
    box.replaceChildren();
    const chips = [];
    groups.forEach((g) => {
      const fs = document.createElement('fieldset');
      const lg = document.createElement('legend');
      lg.textContent = g.name;
      fs.append(lg);
      g.opts.forEach(([v, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'fchip';
        b.setAttribute('aria-pressed', 'false');
        const n = document.createElement('span');
        b.append(label, n);
        b.addEventListener('click', () => {
          const set = picked[g.key];
          if (set.has(v)) set.delete(v);
          else {
            if (g.one) set.clear();
            set.add(v);
          }
          pg.page = 0;
          render();
        });
        chips.push({ b, n, g, v });
        fs.append(b);
      });
      box.append(fs);
    });
    const hay = list.map((r) =>
      [
        r.version,
        r.date,
        KIND[r.kind] || '',
        r.current ? 'in this app current bundled' : '',
        r.changes.join(' '),
        r.by_hand.join(' '),
        r.rules.join(' '),
        r.nothing_by_hand ? 'nothing by hand' : 'steps by hand',
        r.rollback ? 'roll back rollback restore' : '',
      ]
        .join(' ')
        .toLowerCase(),
    );
    // True when a release passes every filter except the one named.
    function passes(r, except) {
      return groups.every(
        (g) => g.key === except || !picked[g.key].size || [...picked[g.key]].some((v) => g.test(r, v)),
      );
    }
    // Draws the releases list filtered by the search words and chips.
    function render() {
      const words = $('rel-q').value.toLowerCase().split(/\s+/).filter(Boolean);
      const byWords = list.filter((r, i) => words.every((w) => hay[i].includes(w)));
      chips.forEach(({ b, n, g, v }) => {
        b.setAttribute('aria-pressed', String(picked[g.key].has(v)));
        n.textContent = String(byWords.filter((r) => passes(r, g.key) && g.test(r, v)).length);
      });
      const shown = byWords.filter((r) => passes(r));
      const any = words.length || groups.some((g) => picked[g.key].size);
      $('rel-shown').textContent = any
        ? shown.length + ' of ' + list.length + ' releases'
        : 'All ' + list.length + ' releases, newest first';
      $('rel-clear').hidden = !any;
      const ol = $('rel-list');
      ol.replaceChildren();
      const [a0, a1] = pager($('rel-pager'), shown.length, pg, render, 'releases');
      if (!shown.length) {
        const li = document.createElement('li');
        li.className = 'rule-none';
        li.textContent = 'No release matches that. Try fewer or other words, or clear a filter.';
        ol.append(li);
        return;
      }
      shown.slice(a0, a1).forEach((r, i) => {
        const li = document.createElement('li');
        li.className = 'rel';
        if (i < 8) li.style.animationDelay = reduced ? '0s' : i * 50 + 'ms';
        const d = document.createElement('details');
        const sm = document.createElement('summary');
        const v = document.createElement('span');
        v.className = 'rel__v';
        v.append(withMarks(r.version, words));
        const dt = document.createElement('span');
        dt.className = 'rel__d';
        dt.append(withMarks(r.date, words));
        const t = document.createElement('span');
        t.className = 'rel__s';
        t.append(withMarks(r.summary, words));
        const tags = document.createElement('span');
        tags.className = 'rel__tags';
        if (r.current)
          tags.append(tag('In this app', 'tag--now', 'The kit this app carries and checks before every run'));
        tags.append(tag(KIND[r.kind] || r.kind, 'tag--' + r.kind));
        tags.append(tag(r.changes.length + (r.changes.length === 1 ? ' change' : ' changes'), ''));
        tags.append(
          r.nothing_by_hand
            ? tag('Nothing by hand', 'tag--ok', 'An upgrade needs nothing beyond replacing the kit')
            : tag(
                'Steps by hand',
                'tag--hand',
                'An upgrade to this version needs a person to do something; open it to see what',
              ),
        );
        if (!r.nothing_by_hand)
          tags.append(
            r.rollback
              ? tag('Way back written', 'tag--back', 'The by-hand part says how to roll back')
              : tag('No way back written', '', 'The by-hand part does not name a roll back or a restore'),
          );
        sm.append(v, dt, t, tags);
        const more = document.createElement('div');
        more.className = 'rel__more';
        const h1 = document.createElement('h4');
        h1.textContent = 'What changed';
        const u1 = document.createElement('ul');
        r.changes.forEach((c) => {
          const x = document.createElement('li');
          x.append(withMarks(c, words));
          u1.append(x);
        });
        more.append(h1, u1);
        if (r.by_hand.length) {
          const h2 = document.createElement('h4');
          h2.textContent = 'By hand, to upgrade';
          const u2 = document.createElement('ul');
          r.by_hand.forEach((c) => {
            const x = document.createElement('li');
            x.append(withMarks(c, words));
            u2.append(x);
          });
          more.append(h2, u2);
        }
        if (r.rules.length) {
          const p2 = document.createElement('p');
          p2.className = 'rel__rules';
          p2.append('Rules named: ', withMarks(r.rules.join(', '), words));
          more.append(p2);
        }
        d.append(sm, more);
        li.append(d);
        ol.append(li);
      });
    }
    if (!relWired) {
      relWired = true;
      $('rel-q').addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          $('rel-q').value = '';
          $('rel-q').dispatchEvent(new Event('input'));
        }
      });
    }
    $('rel-q').oninput = () => {
      pg.page = 0;
      render();
    };
    $('rel-clear').onclick = () => {
      $('rel-q').value = '';
      groups.forEach((g) => picked[g.key].clear());
      pg.page = 0;
      render();
      $('rel-q').focus();
    };
    render();
  }
  // TABS under the Line: arrow keys move between them, as a tab list should.
  // GATE HEALTH. Two charts and the KPIs from the project's own run book, counted by the kit's own book.mjs
  // (gate_stats). One measure per chart, one axis each. Charts are drawn in real pixels, like the releases.
  let gate = null;
  const shortDay = (d) =>
    new Date(d + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const minsOf = (sec) => (sec == null ? null : Math.round(sec / 6) / 10);
  // Draws stacked day bars into an SVG with 2px gaps and labels.
  function bars(svg, days, layers, fmt) {
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const W = Math.max(280, Math.round(svg.getBoundingClientRect().width) || 400),
      H = 132,
      top = 18,
      h = 82;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const n = days.length,
      slot = W / n,
      bw = Math.min(slot * 0.6, 28);
    const total = (d) => layers.reduce((t, l) => t + (l.value(d) || 0), 0);
    // A day with no measurement at all (null, not 0) is drawn as a dashed gap, never as a zero (Codex interface audit).
    const missing = (d) => layers.every((l) => l.value(d) == null);
    const max = Math.max(1, ...days.map(total));
    svg.append(el('line', { class: 'base', x1: 0, x2: W, y1: top + h, y2: top + h }));
    let maxI = -1,
      maxV = -1;
    days.forEach((d, i) => {
      const t = total(d);
      if (t > maxV) {
        maxV = t;
        maxI = i;
      }
    });
    days.forEach((d, i) => {
      const x = i * slot + (slot - bw) / 2;
      let y = top + h;
      if (missing(d)) {
        const g = el('line', {
          class: 'gap',
          x1: x.toFixed(1),
          x2: (x + bw).toFixed(1),
          y1: top + h - 4,
          y2: top + h - 4,
        });
        g.append(el('title', {}, shortDay(d.day) + ': ' + fmt(d)));
        svg.append(g);
      }
      layers.forEach((l) => {
        const v = l.value(d) || 0;
        if (!v) return;
        const bh = Math.max(2, Math.round((v / max) * h));
        y -= bh;
        // 2px gap between stacked parts, rounded ends.
        const r = el('rect', {
          class: 'bar ' + l.cls,
          x: x.toFixed(1),
          y: y + 1,
          width: bw.toFixed(1),
          height: Math.max(1, bh - 2),
          rx: 3,
        });
        r.append(el('title', {}, shortDay(d.day) + ': ' + fmt(d)));
        svg.append(r);
      });
      const t = total(d);
      // Selective labels: the latest day and the highest day only.
      if (t && (i === n - 1 || i === maxI))
        svg.append(
          el(
            'text',
            { class: 'val', x: (x + bw / 2).toFixed(1), y: y - 5, 'text-anchor': 'middle' },
            layers.length > 1 ? String(t) : String(layers[0].value(d)),
          ),
        );
      if (i % 2 === (n - 1) % 2)
        svg.append(
          el(
            'text',
            { class: 'axis', x: (x + bw / 2).toFixed(1), y: top + h + 20, 'text-anchor': 'middle' },
            shortDay(d.day),
          ),
        );
    });
  }
  // Draws Gate health's tiles and charts from the gate numbers.
  function drawGate(g) {
    gate = g;
    setTimeout(
      () =>
        botSum(
          'gate',
          'scan',
          g.runs
            ? 'Gate check: ' +
                g.week.runs +
                (g.week.runs === 1 ? ' run' : ' runs') +
                ' this week' +
                (g.week.passRate == null ? '.' : ', ' + g.week.passRate + '% passed.') +
                (g.month.flaky ? ' ' + g.month.flaky + ' flaky, worth a look.' : '')
            : 'No gate runs in the book yet. Once your checks run, I chart them here.',
        ),
      1200,
    );
    const pct = (v) => (v == null ? 'none yet' : v + '%');
    const tiles = [
      [
        pct(g.week.passRate),
        'all runs passed, 7 days (' + g.week.passes + ' of ' + (g.week.passes + g.week.fails) + ')',
      ],
      [
        pct(g.month.gatePassRate),
        'gate runs passed, 30 days' +
          (g.month.gatePasses == null ? '' : ' (' + g.month.gatePasses + ' of ' + g.month.gates + ')'),
      ],
      [
        pct(g.month.firstTryRate),
        'gate passed on the first try, 30 days' +
          (g.month.firstTries == null ? '' : ' (' + g.month.firstTryPasses + ' of ' + g.month.firstTries + ')'),
      ],
      [
        g.month.gateMedian == null ? 'none yet' : minsOf(g.month.gateMedian) + ' min',
        'median gate run, 30 days (' + g.month.gates + ' runs)',
      ],
      [String(g.month.caught), 'reds caught before the gate, 30 days'],
      [String(g.month.flaky), (g.month.flaky === 1 ? 'flaky check' : 'flaky checks') + ', 30 days'],
      [
        g.flow && g.flow.counts ? String(g.flow.counts.open) : 'none yet',
        'flow faults open, 30 days (' + (g.flow && g.flow.counts ? g.flow.counts.fixed + ' fixed' : 'Flow log') + ')',
      ],
    ];
    const ul = $('kpis');
    ul.replaceChildren();
    tiles.forEach(([v, l]) => {
      const li = document.createElement('li');
      const a = document.createElement('span');
      a.className = 'kpi__v';
      a.textContent = v;
      const b = document.createElement('span');
      b.className = 'kpi__l';
      b.textContent = l;
      li.append(a, b);
      ul.append(li);
    });
    $('gate-sub').textContent = g.runs
      ? g.runs + ' runs in the book' + (g.dropped ? ', ' + g.dropped + ' left out (wrong shape)' : '')
      : '';
    $('gate-empty').hidden = g.runs > 0;
    $('gate-charts').hidden = !g.runs;
    if (!g.runs) return;
    bars(
      $('qc-chart'),
      g.days,
      [
        { cls: 'bar--pass', value: (d) => d.pass },
        { cls: 'bar--fail', value: (d) => d.fail },
      ],
      (d) =>
        d.pass +
        ' passed, ' +
        d.fail +
        ' failed' +
        (d.pass + d.fail ? ' (' + Math.round((d.pass / (d.pass + d.fail)) * 100) + '% passed)' : ''),
    );
    bars($('speed-chart'), g.days, [{ cls: 'bar--speed', value: (d) => minsOf(d.gateMedian) }], (d) =>
      d.gateMedian == null
        ? 'no gate run'
        : minsOf(d.gateMedian) +
          ' min median gate run' +
          (d.precheckMedian != null ? ', ' + minsOf(d.precheckMedian) + ' min precheck' : ''),
    );
    feed3d(
      'qc-chart',
      g.days.map((d) => ({
        label: d.day,
        parts: [
          { v: d.pass, color: '#2fa8c8' },
          { v: d.fail, color: '#e86a7e' },
        ],
      })),
    );
    feed3d(
      'speed-chart',
      g.days.map((d) => ({ label: d.day, parts: [{ v: minsOf(d.gateMedian), color: '#b9a3ff' }] })),
    );
    // The scope beside each chart title: its period, who is counted and how many samples.
    const sum = (k) => g.days.reduce((t, d) => t + (d[k] || 0), 0);
    const timed = g.days.filter((d) => d.gateMedian != null).length;
    $('qc-scope').textContent =
      '\u00b7 ' +
      (sum('pass') + sum('fail')) +
      ' runs in these ' +
      g.days.length +
      ' days, ' +
      sum('pass') +
      ' passed, ' +
      sum('fail') +
      ' failed';
    $('speed-scope').textContent = '\u00b7 ' + timed + ' of ' + g.days.length + ' days had a timed gate run';
    drawFlow(g.flow);
    const ol = $('slow-list');
    ol.replaceChildren();
    g.slowest.forEach((s) => {
      const li = document.createElement('li');
      const c = document.createElement('code');
      c.textContent = s.s;
      const t = document.createElement('span');
      t.textContent = ' ' + minsOf(s.median) + ' min, ' + s.runs + ' runs';
      li.append(c, t);
      ol.append(li);
    });
  }
  // THE FLOW LOG (kit 2.10.0, P-42): each record, its state and its last step, from the kit's own flow.mjs.
  const FLOW_KIND = {
    flaky: 'Flaky check',
    escape: 'Let through by the precheck',
    'main-red': 'Main went red',
    quiet: 'A run went quiet',
    machine: 'Machine fault',
  };
  const FLOW_STATE = { open: 'Open', tightened: 'Tightened', fixed: 'Fixed', reopened: 'Came back' };
  // Open and reopened faults first, then the rest in the kit's order, 5 a page (Codex interface audit).
  const FLOW_RANK = { reopened: 0, open: 1, tightened: 2, fixed: 3 };
  const flowPg = { page: 0, size: 5 };
  let flowLast = null;
  // Draws the Flow log of found and fixed check faults.
  function drawFlow(f) {
    flowLast = f;
    const ul = $('flow-list');
    ul.replaceChildren();
    $('flow-pg').replaceChildren();
    const say = (t) => {
      const li = document.createElement('li');
      li.className = 'flow-none';
      li.textContent = t;
      ul.append(li);
    };
    if (!f) return say('This kit has no Flow log yet.');
    if (!f.records.length) return say('Nothing found in the flow. Good.');
    const recs = f.records
      .map((r, i) => [r, i])
      .sort((a, b) => (FLOW_RANK[a[0].state] ?? 2) - (FLOW_RANK[b[0].state] ?? 2) || a[1] - b[1])
      .map((x) => x[0]);
    const [a0, a1] = pager($('flow-pg'), recs.length, flowPg, () => drawFlow(flowLast), 'records');
    recs.slice(a0, a1).forEach((r) => {
      const li = document.createElement('li');
      li.className = 'flow-row flow-row--' + r.state;
      const st = document.createElement('span');
      st.className = 'flow-state';
      st.textContent = FLOW_STATE[r.state] || r.state;
      const what = document.createElement('span');
      what.className = 'flow-what';
      what.textContent = (FLOW_KIND[r.kind] || r.kind) + (r.suite ? ': ' : '');
      if (r.suite) {
        const c = document.createElement('code');
        c.textContent = r.suite;
        what.append(c);
      }
      const last = r.actions[r.actions.length - 1];
      const note = document.createElement('span');
      note.className = 'flow-note';
      note.textContent =
        (last ? last.did + ': ' + last.note : '') +
        (r.before && r.after && r.after.percent != null
          ? '. Failed ' +
            (r.before.percent == null ? '?' : r.before.percent) +
            '% before, ' +
            r.after.percent +
            '% since'
          : '');
      li.append(st, what, note);
      ul.append(li);
    });
  }
  let gateW = 0;
  if (window.ResizeObserver)
    new ResizeObserver(() => {
      const w = Math.round($('qc-chart').getBoundingClientRect().width);
      if (gate && gate.runs && w && w !== gateW) {
        gateW = w;
        drawGate(gate);
      }
    }).observe($('gate-charts'));
  // Draws the five measures: value, change on the week before, target, and the state as a word and a colour.
  function drawFive(v) {
    const box = $('five');
    box.hidden = !v || !v.measures;
    if (box.hidden) return;
    const SAY = { ok: 'On target', watch: 'Watch', act: 'Act', none: 'No data yet' };
    const acts = v.measures.filter((m) => m.state === 'act').length;
    const watch = v.measures.filter((m) => m.state === 'watch').length;
    $('five-n').textContent = acts ? acts + ' to act on' : watch ? watch + ' to watch' : 'All on target';
    $('five-list').replaceChildren(
      ...v.measures.map((m) => {
        const li = document.createElement('li');
        li.dataset.state = m.state;
        const val = document.createElement('span');
        val.className = 'kpi__v';
        val.textContent = m.value == null ? 'none yet' : m.value + '%';
        const name = document.createElement('span');
        name.className = 'kpi__l';
        name.textContent = m.name;
        const st = document.createElement('span');
        st.className = 'five__st';
        st.textContent = SAY[m.state] || m.state;
        const sub = document.createElement('span');
        sub.className = 'kpi__s';
        sub.textContent =
          'target ' +
          m.target +
          '%' +
          (m.change == null ? '' : ', ' + (m.change > 0 ? '+' : '') + m.change + ' on last week') +
          ', ' +
          m.counted;
        li.append(name, val, st, sub);
        return li;
      }),
    );
    $('five-needs').replaceChildren(
      ...(v.needs || []).map((n) => {
        const li = document.createElement('li');
        li.dataset.level = n.level;
        const b = document.createElement('strong');
        b.textContent = n.title;
        li.append(b, document.createTextNode('. ' + n.act));
        return li;
      }),
    );
  }
  // Reads the gate numbers, the five measures and the Flow log, and draws Gate health.
  async function loadGate() {
    try {
      const g = await invoke('gate_stats');
      drawGate(g);
      drawFive(g.value);
    } catch (err) {
      $('gate-sub').textContent = '';
      $('gate-empty').hidden = false;
      $('gate-empty').textContent = 'Gate health could not be read: ' + String(err);
    }
  }

  let releases = null;
  let relWidth = 0;
  // Redraw when the panel's width changes (window resized, full screen), so the chart always fits it.
  if (window.ResizeObserver)
    new ResizeObserver(() => {
      const w = Math.round($('rel-chart').getBoundingClientRect().width);
      if (releases && w && w !== relWidth) {
        relWidth = w;
        drawReleases(releases);
      }
    }).observe($('rel-chart'));
  // Reads the kit's releases and draws the Releases screen.
  async function loadReleases() {
    try {
      releases = await invoke('kit_releases');
      drawReleases(releases);
    } catch (err) {
      $('rel-count').textContent = '';
      $('rel-cap').textContent = 'The release log could not be read: ' + String(err);
    }
  }

  // What the other parts read from this one.
  Object.assign(window.DSApp, { bars, c3, c3On, c3Show, el, feed3d, loadGate, loadReleases, shortDay });
})();

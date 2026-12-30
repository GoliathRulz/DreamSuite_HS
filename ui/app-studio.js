// The window's main script, part 6: Studio 2's Admin, device review, play tester and logic map, each read through
// the checked kit. Text is set with textContent only (never HTML).
// Flow: go() in app.js opens a view; its load function asks the kit's view command and draws the answer; a playing
// run is read again on a timer while its view shows.
// Works with: ui/app.js (the shared helpers), ui/space.js (the logic map's sky), src-tauri/src/lib.rs.
(function () {
  'use strict';
  // Reuse one live query so redraws follow the system preference without allocating another query.
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  // What this part reads from the parts before it.
  const { $, botSum, invoke, shared, store } = window.DSApp;
  // THE ADMIN (Studio 2, step 1): the kit's own Admin for the workspace's project, in a window of its own.
  function admDraw(st) {
    const p = $('adm-state');
    p.style.animation = 'none';
    if (st.running) {
      p.dataset.state = 'ok';
      p.textContent = 'Running';
    } else if (st.ready) {
      p.dataset.state = 'busy';
      p.textContent = 'Ready to open' + (st.kit ? ', kit ' + st.kit : '');
    } else {
      p.dataset.state = 'bad';
      p.textContent = 'Cannot open yet';
    }
    $('adm-err').textContent = st.reason || '';
    $('adm-err').hidden = !st.reason;
    $('adm-open').disabled = !st.ready;
    $('adm-open').textContent = st.running ? 'Show the Admin' : 'Open the Admin';
    $('adm-stop').hidden = !st.running;
    $('adm-code-box').hidden = !st.setup_code;
    $('adm-code').textContent = st.setup_code || '';
  }
  // Convert resolved palette values to six plain colors without passing arbitrary style text.
  function consolePalette() {
    const style = getComputedStyle(document.body);
    const context = document.createElement('canvas').getContext('2d');
    return ['bg', 'panel', 'ink', 'quiet', 'teal', 'edge'].map((key) => {
      context.fillStyle = '#191340';
      context.fillStyle = style.getPropertyValue('--' + key).trim();
      const value = context.fillStyle;
      if (value.startsWith('#')) return value;
      return (
        '#' +
        value
          .match(/\d+/g)
          .slice(0, 3)
          .map((v) => Number(v).toString(16).padStart(2, '0'))
          .join('')
      );
    });
  }
  // Reads the Admin Console's state and draws its card.
  async function admRead() {
    try {
      admDraw(await invoke('admin_status'));
    } catch (err) {
      admDraw({ running: false, ready: false, reason: String(err) });
    }
  }
  // Hooks up the Admin Console buttons.
  function wireAdmin() {
    $('adm-open').addEventListener('click', async () => {
      $('adm-open').disabled = true;
      const p = $('adm-state');
      p.dataset.state = 'busy';
      p.textContent = 'Starting';
      try {
        $('adm-open').disabled = true;
        $('adm-state').textContent = 'Signing in with the Mission owner in your vault…';
        const info = await invoke('admin_open', { colors: consolePalette() });
        admDraw(info);
        if (!info.reason) $('adm-state').textContent = 'Local owner session opened';
      } catch (err) {
        $('adm-err').textContent = String(err);
        $('adm-err').hidden = false;
      } finally {
        $('adm-open').disabled = false;
      }
    });
    $('adm-stop').addEventListener('click', async () => {
      try {
        admDraw(await invoke('admin_stop'));
      } catch (err) {
        $('adm-err').textContent = String(err);
        $('adm-err').hidden = false;
      }
      admRead();
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'admin') admRead();
    });
  }

  // DEVICE REVIEW (Studio 2 step 3): the project's last device size walk, read through the kit. Pictures by number.
  const DV_PAGE = 12;
  let dv = null,
    dvAt = 0;
  // Device names say portrait and landscape. The kit's report says upright and sideways; only the words shown change
  // here.
  const orient = (t) =>
    String(t || '')
      .replace(/\bheld sideways\b/g, 'landscape')
      .replace(/\bsideways\b/g, 'landscape')
      .replace(/\bupright\b/g, 'portrait');
  // The device review rows that pass the group, screen and only-problems filters.
  function dvRows() {
    const g = $('dv-group').value,
      s = $('dv-screen').value,
      only = $('dv-only').checked;
    return dv.rows.filter((r) => (!g || r.group === g) && (!s || r.screen === s) && (!only || r.p1 + r.p2 + r.p3 > 0));
  }
  // Loads one device picture into its frame on demand.
  async function dvPicture(kind, i, alt, into) {
    try {
      const b = await invoke('devices_shot', { kind, i });
      if (!b) return;
      const img = document.createElement('img');
      img.className = 'dv-shot';
      img.alt = alt;
      img.src = 'data:image/png;base64,' + b;
      img.addEventListener('click', () => img.classList.toggle('big'));
      into.prepend(img);
    } catch {
      /* the card keeps its words */
    }
  }
  // Draws the device review table and pager.
  function dvDraw() {
    const rows = dvRows();
    const pages = Math.max(1, Math.ceil(rows.length / DV_PAGE));
    dvAt = Math.min(dvAt, pages - 1);
    const grid = $('dv-grid');
    grid.replaceChildren();
    if (!rows.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = 'Nothing matches.';
      grid.appendChild(p);
    }
    rows.slice(dvAt * DV_PAGE, dvAt * DV_PAGE + DV_PAGE).forEach((r) => {
      const c = document.createElement('article');
      c.className = 'dv-card' + (r.p1 ? ' bad' : '');
      const body = document.createElement('div');
      const h = document.createElement('h4');
      h.textContent = orient(r.deviceName || r.device);
      body.appendChild(h);
      const m = document.createElement('p');
      m.className = 'hint';
      m.textContent = orient(r.group) + ', ' + r.w + ' x ' + r.h + ', ' + r.screen;
      body.appendChild(m);
      const pill = document.createElement('p');
      pill.className = 'pill';
      pill.dataset.state = r.p1 ? 'bad' : r.p2 ? 'warn' : 'ok';
      pill.textContent =
        r.p1 + r.p2 + r.p3 ? r.p1 + ' blocking, ' + r.p2 + ' to fix, ' + r.p3 + ' small' : 'Nothing found';
      body.appendChild(pill);
      if (r.findings.length) {
        const ul = document.createElement('ul');
        ul.className = 'hint plain';
        r.findings.forEach((f) => {
          const li = document.createElement('li');
          li.textContent = f.severity + ' ' + f.rule + ': ' + f.what;
          ul.appendChild(li);
        });
        body.appendChild(ul);
      }
      c.appendChild(body);
      grid.appendChild(c);
      if (r.shot) dvPicture('walk', r.i, orient(r.deviceName || r.device) + ', ' + r.screen, c);
    });
    $('dv-page').textContent = 'Page ' + (dvAt + 1) + ' of ' + pages;
    $('dv-prev').disabled = dvAt === 0;
    $('dv-next').disabled = dvAt >= pages - 1;
  }
  // Reads the project's device review and draws it.
  async function dvRead() {
    $('dv-err').hidden = true;
    try {
      dv = await invoke('devices_view');
    } catch (err) {
      $('dv-err').textContent = String(err);
      $('dv-err').hidden = false;
      return;
    }
    const any = dv.found || dv.vr.length;
    $('dv-empty').hidden = !!any;
    $('dv-list').hidden = !any;
    if (!any) return;
    $('dv-from').textContent = dv.found
      ? (dv.name ? dv.name + ', ' : '') +
        (dv.build ? 'build ' + dv.build + ', ' : '') +
        'checked ' +
        new Date(dv.finished || dv.started).toLocaleString()
      : 'No size walk yet: only the headset pictures.';
    const k = $('dv-kpis');
    k.replaceChildren();
    if (dv.found)
      [
        ['Pictures', dv.rows.length],
        ['Blocking', dv.counts.p1],
        ['To fix', dv.counts.p2],
        ['Small', dv.counts.p3],
      ].forEach(([a, b]) => {
        const li = document.createElement('li');
        const x = document.createElement('span');
        x.className = 'kpi__v';
        x.textContent = String(b);
        const y = document.createElement('span');
        y.className = 'kpi__l';
        y.textContent = a;
        li.append(x, y);
        k.appendChild(li);
      });
    for (const [id, key, all] of [
      ['dv-group', 'group', 'Every device'],
      ['dv-screen', 'screen', 'Every screen'],
    ]) {
      const sel = $(id);
      const was = sel.value;
      sel.replaceChildren(new Option(all, ''));
      [...new Set(dv.rows.map((r) => r[key]))].forEach((v) =>
        sel.appendChild(new Option(key === 'group' ? orient(v) : v, v)),
      );
      sel.value = was;
    }
    dvAt = 0;
    dvDraw();
    const vr = $('dv-vr');
    vr.replaceChildren();
    $('dv-vr-h').hidden = !dv.vr.length && !dv.vrOn;
    if (!dv.vr.length && dv.vrOn) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent =
        'VR is on in this project: its headset checks keep pictures here when run with --shots vr-report.';
      vr.appendChild(p);
    }
    dv.vr.forEach((v) => {
      const c = document.createElement('article');
      c.className = 'dv-card';
      const h = document.createElement('h4');
      h.textContent = v.name;
      c.appendChild(h);
      vr.appendChild(c);
      dvPicture('vr', v.i, v.name, c);
    });
  }
  // Hooks up the device review filters and pager.
  function wireDevices() {
    ['dv-group', 'dv-screen', 'dv-only'].forEach((id) =>
      $(id).addEventListener('change', () => {
        dvAt = 0;
        dvDraw();
      }),
    );
    $('dv-prev').addEventListener('click', () => {
      dvAt = Math.max(0, dvAt - 1);
      dvDraw();
    });
    $('dv-next').addEventListener('click', () => {
      dvAt += 1;
      dvDraw();
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'devices') dvRead();
    });
  }

  // THE PLAY TESTER (Studio 2 step 4): the kit's play tester's runs, read through the kit; a playing run is read every
  // 2 s. Numbers over time as 3D walls (chart3d.js) or flat small charts, one per number. Pictures by number.
  const PT_PAGE = 12;
  // the categorical palette, dark steps, in fixed order (validated against this surface: every check passes)
  const PT_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
  let pt = null,
    ptAt = 0,
    ptOpen = null,
    ptTimer = 0,
    ptChart = null;
  shared.ptFlat = store.get('pt.flat') ? store.get('pt.flat') === '1' : store.get('set.3d') === '0';
  const ptWhen = (iso) => (iso ? new Date(iso).toLocaleString() : '');
  // The play test runs that pass the game and verdict filters.
  function ptRows() {
    const g = $('pt-game').value,
      v = $('pt-verdict').value;
    return pt.runs.filter((r) => (!g || r.game === g) && (!v || r.verdict === v));
  }
  // Draws one page of the play test runs list.
  function ptList() {
    const rows = ptRows(),
      pages = Math.max(1, Math.ceil(rows.length / PT_PAGE));
    ptAt = Math.min(ptAt, pages - 1);
    const body = $('pt-rows');
    body.replaceChildren();
    rows.slice(ptAt * PT_PAGE, ptAt * PT_PAGE + PT_PAGE).forEach((r) => {
      const tr = document.createElement('tr');
      tr.className = 'pick' + (ptOpen && ptOpen.runId === r.runId ? ' on' : '');
      tr.tabIndex = 0;
      const res = document.createElement('td');
      if (r.state === 'playing') {
        const d = document.createElement('span');
        d.className = 'live-dot';
        res.append(d, 'playing');
      } else res.textContent = r.verdict;
      [ptWhen(r.started), r.game, r.deviceName || r.device, r.kind].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        tr.appendChild(td);
      });
      tr.appendChild(res);
      [r.screens, r.moves, (r.counts && r.counts.problem) || 0].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        tr.appendChild(td);
      });
      tr.addEventListener('click', () => ptShow(r.game, r.runId));
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') ptShow(r.game, r.runId);
      });
      body.appendChild(tr);
    });
    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.className = 'hint';
      td.textContent = 'Nothing matches.';
      tr.appendChild(td);
      body.appendChild(tr);
    }
    $('pt-page').textContent = 'Page ' + (ptAt + 1) + ' of ' + pages;
    $('pt-prev').disabled = ptAt === 0;
    $('pt-next').disabled = ptAt >= pages - 1;
  }
  // the numbers as series: the run's own counts first, then the project's, at most 8 (one hue each, never cycled)
  function ptSeries(r) {
    const own = [
      ['Screens found', 'screens'],
      ['Moves made', 'moves'],
      ['Moves that changed something', 'worked'],
    ].map(([name, k]) => ({ name, points: r.series.map((p) => ({ t: p.t, v: p.own[k] })) }));
    const mine = r.metrics.map((m) => ({
      name: m,
      points: r.series.filter((p) => m in p.m).map((p) => ({ t: p.t, v: p.m[m] })),
    }));
    return own
      .concat(mine)
      .slice(0, PT_COLORS.length)
      .map((x, i) => Object.assign(x, { color: PT_COLORS[i] }));
  }
  // Draws a small sparkline of one stat for a run.
  function ptSmall(sr) {
    const NS = 'http://www.w3.org/2000/svg';
    const el = (tag, at) => {
      const e = document.createElementNS(NS, tag);
      Object.entries(at).forEach(([k, v]) => e.setAttribute(k, String(v)));
      return e;
    };
    const fig = document.createElement('figure');
    fig.className = 'pt-chart';
    const pts = sr.points,
      last = pts.length ? pts[pts.length - 1].v : 0;
    const cap = document.createElement('figcaption');
    cap.textContent = sr.name + ': ' + last;
    fig.appendChild(cap);
    const Wd = 300,
      Ht = 120,
      L = 36,
      B = 18,
      T = 8,
      R = 10;
    const svg = el('svg', {
      viewBox: `0 0 ${Wd} ${Ht}`,
      role: 'img',
      'aria-label': sr.name + ' over the run, last ' + last,
    });
    const t1 = pts.length ? Math.max(1, pts[pts.length - 1].t) : 1;
    let lo = Math.min(0, ...pts.map((p) => p.v)),
      hi = Math.max(1, ...pts.map((p) => p.v));
    if (hi === lo) hi = lo + 1;
    const x = (t) => L + ((Wd - L - R) * t) / t1,
      y = (v) => T + (Ht - T - B) * (1 - (v - lo) / (hi - lo));
    [lo, hi].forEach((v) => {
      svg.appendChild(el('line', { x1: L, x2: Wd - R, y1: y(v), y2: y(v), class: 'grid' }));
      const tx = el('text', { x: L - 4, y: y(v) + 4, 'text-anchor': 'end', class: 'axis' });
      tx.textContent = String(Math.round(v * 100) / 100);
      svg.appendChild(tx);
    });
    const tx = el('text', { x: Wd - R, y: Ht - 4, 'text-anchor': 'end', class: 'axis' });
    tx.textContent = Math.round(t1) + ' s';
    svg.appendChild(tx);
    if (pts.length > 1)
      svg.appendChild(
        el('polyline', {
          points: pts.map((p) => x(p.t).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' '),
          class: 'line',
          stroke: sr.color,
        }),
      );
    if (pts.length)
      svg.appendChild(el('circle', { cx: x(pts[pts.length - 1].t), cy: y(last), r: 4, class: 'dot', fill: sr.color }));
    fig.appendChild(svg);
    return fig;
  }
  // Draws a run's charts, flat and in 3D.
  async function ptCharts(r) {
    const sr = ptSeries(r);
    $('pt-3d').setAttribute('aria-pressed', String(!shared.ptFlat));
    $('pt-flat').setAttribute('aria-pressed', String(shared.ptFlat));
    $('pt-3d-box').hidden = shared.ptFlat;
    $('pt-flat-box').hidden = !shared.ptFlat;
    const flat = $('pt-flat-box');
    flat.replaceChildren();
    sr.forEach((x) => flat.appendChild(ptSmall(x)));
    const lg = $('pt-legend');
    lg.replaceChildren();
    sr.forEach((x) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'sw';
      sw.style.background = x.color;
      const last = x.points.length ? x.points[x.points.length - 1].v : 0;
      li.append(sw, x.name + ': ' + last);
      lg.appendChild(li);
    });
    if (shared.ptFlat) return;
    try {
      if (!ptChart) {
        const m = await import('./chart3d.js');
        ptChart = await m.walls($('pt-canvas'), {
          series: sr,
          reduced: motionQuery.matches,
        });
      } else ptChart.update(sr);
    } catch (err) {
      shared.ptFlat = true;
      $('pt-3d').disabled = true;
      $('pt-3d').title = '3D needs WebGL, which this computer did not give: ' + String((err && err.message) || err);
      $('pt-3d-box').hidden = true;
      $('pt-flat-box').hidden = false;
    }
  }
  // Draws one play test run's numbers and verdict.
  function ptDraw(r) {
    $('pt-run').hidden = false;
    const t = $('pt-title');
    t.replaceChildren();
    if (r.state === 'playing') {
      const d = document.createElement('span');
      d.className = 'live-dot';
      t.appendChild(d);
    }
    t.append(
      r.game + ' on ' + (r.deviceName || r.device) + (r.state === 'playing' ? ', playing now' : ': ' + r.verdict),
    );
    $('pt-sub').textContent =
      (r.kind ? r.kind + ' run' : '') +
      (r.side ? ' as ' + r.side : '') +
      ', started ' +
      ptWhen(r.started) +
      (r.note ? '. ' + r.note : '');
    const k = $('pt-kpis');
    k.replaceChildren();
    const c = r.counts || {};
    [
      ['Seconds', Math.round(r.seconds)],
      ['Screens', r.screens],
      ['Moves', r.moves],
      ['Changed something', r.worked],
      ['Problems', c.problem || 0],
      ['Leads', (c.layout || 0) + (c.covered || 0) + (c.dead || 0)],
    ].forEach(([a, b]) => {
      const li = document.createElement('li');
      const v = document.createElement('span');
      v.className = 'kpi__v';
      v.textContent = String(b);
      const l = document.createElement('span');
      l.className = 'kpi__l';
      l.textContent = a;
      li.append(v, l);
      k.appendChild(li);
    });
    ptCharts(r);
    const f = $('pt-finds');
    f.replaceChildren();
    $('pt-find-h').hidden = r.state === 'playing';
    r.findings.forEach((x) => {
      const li = document.createElement('li');
      li.textContent =
        x.kind + ': ' + x.what + (x.where ? ' (on ' + x.where + ')' : '') + (x.detail ? ': ' + x.detail : '');
      f.appendChild(li);
    });
    if (!r.findings.length && r.state !== 'playing') {
      const li = document.createElement('li');
      li.textContent = 'Nothing went wrong that the play tester can see.';
      f.appendChild(li);
    }
    const mv = $('pt-moves');
    mv.replaceChildren();
    r.moveList.forEach((x) => {
      const tr = document.createElement('tr');
      [x.name.replace(/_/g, ' '), x.tried, x.worked, x.failed, x.ms].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        tr.appendChild(td);
      });
      mv.appendChild(tr);
    });
  }
  // Loads a run's pictures into the gallery.
  async function ptPictures(r) {
    const box = $('pt-shots');
    box.replaceChildren();
    $('pt-shots-h').hidden = !r.shots;
    for (let i = 0; i < r.shots; i++) {
      const card = document.createElement('article');
      card.className = 'dv-card';
      box.appendChild(card);
      try {
        const b = await invoke('playtest_shot', { game: r.game, run: r.runId, i });
        if (!b) continue;
        const img = document.createElement('img');
        img.className = 'dv-shot';
        img.alt = 'Screen ' + (i + 1);
        img.src = 'data:image/jpeg;base64,' + b;
        img.addEventListener('click', () => img.classList.toggle('big'));
        card.appendChild(img);
      } catch {
        /* the card stays empty */
      }
    }
  }
  // Shows one game run in the detail panel.
  async function ptShow(game, runId, quiet) {
    clearTimeout(ptTimer);
    let r;
    try {
      r = await invoke('playtest_run', { game, run: runId });
    } catch (err) {
      $('pt-err').textContent = String(err);
      $('pt-err').hidden = false;
      return;
    }
    if (!r) return;
    const changed = !ptOpen || ptOpen.runId !== r.runId || ptOpen.state !== r.state;
    ptOpen = r;
    ptDraw(r);
    ptList();
    if (changed || !quiet) ptPictures(r);
    if (r.state === 'playing' && window.DSApp.current === 'play') {
      clearTimeout(ptTimer);
      ptTimer = setTimeout(() => ptRead(true), 2000);
    }
  }
  // Reads the play tester's runs and draws them.
  async function ptRead(quiet) {
    clearTimeout(ptTimer);
    $('pt-err').hidden = true;
    try {
      pt = await invoke('playtest_view');
    } catch (err) {
      $('pt-err').textContent = String(err);
      $('pt-err').hidden = false;
      return;
    }
    $('pt-context').textContent =
      (pt.gameCheck
        ? 'Game-specific test available. '
        : pt.configured
          ? 'Standard play test available. '
          : 'Set up the play tester in this Mission. ') +
      (pt.deviceChecks ? pt.deviceChecks + ' device checks are available separately under Device review. ' : '') +
      (pt.found ? pt.runs.length + ' gameplay reports.' : 'No gameplay report yet.');
    $('pt-command').textContent = pt.gameCheck ? 'npm run playtest:game' : 'npm run playtest';
    $('pt-empty').hidden = pt.found;
    $('pt-list').hidden = !pt.found;
    if (!pt.found) {
      $('pt-run').hidden = true;
      if (window.DSApp.current === 'play') ptTimer = setTimeout(() => ptRead(true), 5000);
      return;
    }
    for (const [id, key, all] of [
      ['pt-game', 'game', 'Every game'],
      ['pt-verdict', 'verdict', 'Every result'],
    ]) {
      const sel = $(id);
      const was = sel.value;
      sel.replaceChildren(new Option(all, ''));
      [...new Set(pt.runs.map((r) => r[key]))].forEach((v) => sel.appendChild(new Option(v, v)));
      sel.value = was;
    }
    ptList();
    setTimeout(
      () =>
        botSum(
          'play',
          'scan',
          pt.runs.length +
            (pt.runs.length === 1 ? ' play test' : ' play tests') +
            ' on record. Pick one to see how it went.',
        ),
      1200,
    );
    if (window.DSApp.current === 'play') ptTimer = setTimeout(() => ptRead(true), 60000);
    const pick = ptOpen && quiet ? ptOpen : pt.latest || pt.runs[0];
    if (pick) ptShow(pick.game, pick.runId, quiet);
  }
  // Hooks up the play tester's filters and buttons.
  function wirePlay() {
    $('pt-reload').onclick = () => ptRead(false);
    $('pt-devices').onclick = () => window.DS.go('devices');
    $('pt-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('pt-command').textContent);
        $('pt-context').textContent = 'Copied. Run it in your trusted Mission folder.';
      } catch {
        $('pt-context').textContent = 'Select the command below and copy it.';
      }
    };
    ['pt-game', 'pt-verdict'].forEach((id) =>
      $(id).addEventListener('change', () => {
        ptAt = 0;
        ptList();
      }),
    );
    $('pt-prev').addEventListener('click', () => {
      ptAt = Math.max(0, ptAt - 1);
      ptList();
    });
    $('pt-next').addEventListener('click', () => {
      ptAt += 1;
      ptList();
    });
    $('pt-3d').addEventListener('click', () => {
      shared.ptFlat = false;
      store.set('pt.flat', '0');
      if (ptOpen) ptCharts(ptOpen);
    });
    $('pt-flat').addEventListener('click', () => {
      shared.ptFlat = true;
      store.set('pt.flat', '1');
      if (ptOpen) ptCharts(ptOpen);
    });
    document.addEventListener('linetab', (e) => {
      clearTimeout(ptTimer);
      if (e.detail === 'play') ptRead(false);
    });
  }

  // THE LOGIC MAP (Studio 2 step 5): the project's precheck run as suites, coloured and named by state, linked by how
  // they tie together (the kit's admin/logicmap.mjs through the app). Read every 2 s while a run is going. A 3D cloud
  // (space.js, a solar system) or a flat map, the same fixed layout start each time so a node stays put. Every state
  // has its name beside its colour (legend, table, details).
  const LM_STATE = {
    running: ['#338ced', 'Running'],
    waiting: ['#8a8fa3', 'Waiting'],
    pass: ['#0aac23', 'Passed'],
    fail: ['#e24d4d', 'Failed'],
    kept: ['#00a888', 'Kept (unchanged)'],
    skip: ['#d28e05', 'Skipped'],
    idle: ['#5a5480', 'Not in this run'],
  };
  const LM_PAGE = 15;
  let lm = null,
    lmAt = 0,
    lmPick = null,
    lmTimer = 0,
    lmMap = null,
    lmPos = {};
  shared.lmFlat = store.get('lm.flat') ? store.get('lm.flat') === '1' : store.get('set.3d') === '0';
  const lmSt = (n) => LM_STATE[n.state] || LM_STATE.idle;
  // The logic map nodes and links left after the state filter.
  function lmShown() {
    const only = $('lm-only').value;
    let nodes = lm.nodes;
    const links = lm.links.filter((l) => l.kind === 'feeds' || $('lm-shares').checked);
    if (only === 'run') nodes = nodes.filter((n) => n.inRun);
    if (only === 'fail') {
      const keep = new Set(nodes.filter((n) => n.state === 'fail').map((n) => n.id)),
        near = new Set(keep);
      links.forEach((l) => {
        if (keep.has(l.from) || keep.has(l.to)) {
          near.add(l.from);
          near.add(l.to);
        }
      });
      nodes = nodes.filter((n) => near.has(n.id));
    }
    const have = new Set(nodes.map((n) => n.id));
    return { nodes, links: links.filter((l) => have.has(l.from) && have.has(l.to)) };
  }
  // Places the logic map's nodes in layers by how they link.
  function lmLayout(nodes, links, W, H) {
    const ids = nodes.map((n) => n.id).sort(),
      p = {};
    ids.forEach((id, i) => {
      if (lmPos[id]) {
        p[id] = { ...lmPos[id] };
        return;
      }
      const a = i * 2.39996,
        r = 28 * Math.sqrt(i + 1);
      p[id] = { x: W / 2 + r * Math.cos(a), y: H / 2 + r * Math.sin(a) };
    });
    const steps = Object.keys(lmPos).length ? 60 : 260;
    for (let k = 0; k < steps; k++) {
      const f = {};
      ids.forEach((id) => {
        f[id] = { x: 0, y: 0 };
      });
      for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) {
          const A = p[ids[i]],
            B = p[ids[j]],
            dx = A.x - B.x,
            dy = A.y - B.y,
            d2 = dx * dx + dy * dy + 0.01,
            d = Math.sqrt(d2);
          if (d > 340) continue;
          const push = 5200 / d2;
          f[ids[i]].x += (push * dx) / d;
          f[ids[i]].y += (push * dy) / d;
          f[ids[j]].x -= (push * dx) / d;
          f[ids[j]].y -= (push * dy) / d;
        }
      links.forEach((l) => {
        const A = p[l.from],
          B = p[l.to];
        if (!A || !B) return;
        const dx = B.x - A.x,
          dy = B.y - A.y,
          d = Math.sqrt(dx * dx + dy * dy) + 0.01,
          want = l.kind === 'feeds' ? 70 : 110;
        const pull = (d - want) * (l.kind === 'feeds' ? 0.04 : 0.02 * l.weight);
        f[l.from].x += (pull * dx) / d;
        f[l.from].y += (pull * dy) / d;
        f[l.to].x -= (pull * dx) / d;
        f[l.to].y -= (pull * dy) / d;
      });
      ids.forEach((id) => {
        const q = p[id];
        q.x += Math.max(-8, Math.min(8, f[id].x + (W / 2 - q.x) * 0.002));
        q.y += Math.max(-8, Math.min(8, f[id].y + (H / 2 - q.y) * 0.004));
        q.x = Math.max(24, Math.min(W - 24, q.x));
        q.y = Math.max(24, Math.min(H - 24, q.y));
      });
    }
    lmPos = p;
  }
  // Draws the flat logic map into its SVG.
  function lmFlatDraw(g) {
    const NS = 'http://www.w3.org/2000/svg',
      W = 960,
      H = 520;
    const el = (tag, at) => {
      const e = document.createElementNS(NS, tag);
      Object.entries(at).forEach(([k, v]) => e.setAttribute(k, String(v)));
      return e;
    };
    lmLayout(g.nodes, g.links, W, H);
    const svg = $('lm-svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const defs = el('defs', {}),
      mk = el('marker', {
        id: 'lm-arrow',
        viewBox: '0 0 10 10',
        refX: 18,
        refY: 5,
        markerWidth: 7,
        markerHeight: 7,
        orient: 'auto-start-reverse',
      });
    mk.appendChild(el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'lm-arrow' }));
    defs.appendChild(mk);
    svg.appendChild(defs);
    g.links.forEach((l) => {
      const A = lmPos[l.from],
        B = lmPos[l.to];
      const ln = el('line', {
        x1: A.x.toFixed(1),
        y1: A.y.toFixed(1),
        x2: B.x.toFixed(1),
        y2: B.y.toFixed(1),
        class: 'lm-link ' + l.kind + (lmPick && (lmPick === l.from || lmPick === l.to) ? ' hot' : ''),
      });
      if (l.kind === 'feeds') ln.setAttribute('marker-end', 'url(#lm-arrow)');
      const tt = el('title', {});
      tt.textContent =
        l.kind === 'feeds' ? l.to + ' feeds on ' + l.from : l.from + ' and ' + l.to + ' share ' + l.files + ' files';
      ln.appendChild(tt);
      svg.appendChild(ln);
    });
    g.nodes.forEach((n) => {
      const q = lmPos[n.id],
        one = el('g', {
          class: 'lm-node' + (lmPick === n.id ? ' on' : '') + (n.state === 'running' ? ' running' : ''),
          tabindex: 0,
          role: 'button',
          'aria-label': n.id + ': ' + lmSt(n)[1],
        });
      one.appendChild(
        el('circle', { cx: q.x.toFixed(1), cy: q.y.toFixed(1), r: n.state === 'running' ? 11 : 8, fill: lmSt(n)[0] }),
      );
      const tx = el('text', { x: (q.x + 13).toFixed(1), y: (q.y + 4).toFixed(1), class: 'lm-label' });
      tx.textContent = n.id;
      one.appendChild(tx);
      one.addEventListener('click', () => lmChoose(n.id));
      one.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          lmChoose(n.id);
        }
      });
      svg.appendChild(one);
    });
  }
  // Draws the logic map, flat or in 3D.
  async function lmDraw() {
    const g = lmShown();
    $('lm-3d').setAttribute('aria-pressed', String(!shared.lmFlat));
    $('lm-flat').setAttribute('aria-pressed', String(shared.lmFlat));
    $('lm-3d-box').hidden = shared.lmFlat;
    if (lmPick) lmDetail();
    $('lm-flat-box').hidden = !shared.lmFlat;
    $('lm-full').hidden = shared.lmFlat;
    if (shared.lmFlat) {
      lmFlatDraw(g);
      return;
    }
    const colors = Object.fromEntries(Object.entries(LM_STATE).map(([k, v]) => [k, v[0]]));
    try {
      if (!lmMap) {
        const m = await import('./space.js');
        lmMap = await m.cosmos($('lm-canvas'), {
          nodes: g.nodes,
          links: g.links,
          colors,
          reduced: motionQuery.matches,
          onPick: (id) => {
            if (id !== lmPick) lmChoose(id);
          },
          // Samantha stands beside the map in the headset and speaks with her own recorded voice (samstage.js).
          onHer: (what) => {
            const s = window.SamStage;
            if (s) ({ here: s.brief, pointed: s.quip, gone: s.hush })[what]();
          },
        });
        // Enter VR shows only when this window can reach a headset (WebXR immersive-vr); full screen always works,
        // including on a headset's virtual monitor.
        if (await m.xrSupported()) $('lm-vr').hidden = false;
        if (await m.passthroughSupported()) $('lm-pt').hidden = false;
      } else lmMap.update(g.nodes, g.links);
      lmMap.select(lmPick);
    } catch (err) {
      shared.lmFlat = true;
      $('lm-3d').disabled = true;
      $('lm-3d').title = '3D needs WebGL, which this computer did not give: ' + String((err && err.message) || err);
      lmDraw();
    }
  }
  // Picks or unpicks one node and redraws its details.
  function lmChoose(id) {
    lmPick = lmPick === id ? null : id;
    lmDraw();
    lmDetail();
    lmRows();
  }
  // Shows the picked node's details.
  function lmDetail() {
    const n = lmPick && lm.nodes.find((x) => x.id === lmPick);
    $('lm-detail').hidden = !n;
    if (!n) return;
    const box = shared.lmFlat ? $('lm-flat-box') : $('lm-3d-box');
    if ($('lm-detail').parentElement !== box) box.append($('lm-detail'));
    $('lm-d-title').textContent = n.id;
    $('lm-action').textContent =
      n.state === 'running'
        ? 'In flight · checking now. Results update every two seconds.'
        : n.state === 'fail'
          ? 'Failed · open Runs to inspect the failed check.'
          : n.state === 'pass'
            ? 'Passed · review its dependencies below.'
            : n.state === 'kept'
              ? 'Kept · unchanged work reused the previous result.'
              : 'Docked · ' + lmSt(n)[1] + '. Check the last result and dependencies.';
    const f = $('lm-d-facts');
    f.replaceChildren();
    [
      ['State', lmSt(n)[1]],
      ['Seconds', n.sec != null ? n.sec : 'not yet'],
      ['Why it runs', n.why || (n.inRun ? 'Selected for this run' : 'not picked this run')],
      ['Revision', lm.run?.commit?.slice(0, 8) || 'Not reported'],
      ['Branch', lm.run?.branch || 'Not reported'],
      [
        'Last result here',
        n.last ? n.last.result + ', ' + (n.last.at ? new Date(n.last.at).toLocaleString() : '') : 'none recorded',
      ],
      ['Files it read last time', n.reads],
    ].forEach(([a, b]) => {
      const li = document.createElement('li');
      li.textContent = a + ': ' + b;
      f.appendChild(li);
    });
    const l = $('lm-d-links');
    l.replaceChildren();
    lm.links.forEach((x) => {
      if (x.from !== n.id && x.to !== n.id) return;
      const other = x.from === n.id ? x.to : x.from;
      const li = document.createElement('li'),
        b = document.createElement('button');
      b.type = 'button';
      b.className = 'linkish';
      b.textContent = other;
      b.addEventListener('click', () => lmChoose(other));
      li.append(
        x.kind === 'feeds' ? (x.to === n.id ? 'Feeds on ' : 'Feeds ') : 'Shares ' + x.files + ' files with ',
        b,
      );
      l.appendChild(li);
    });
    if (!l.children.length) {
      const li = document.createElement('li');
      li.textContent = 'No links: it stands alone.';
      l.appendChild(li);
    }
  }
  // Draws the logic map's table of nodes.
  function lmRows() {
    const rank = (n) => (n.state === 'fail' ? 0 : n.state === 'running' ? 1 : 2);
    const list = lmShown()
      .nodes.slice()
      .sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
    const pages = Math.max(1, Math.ceil(list.length / LM_PAGE));
    lmAt = Math.min(lmAt, pages - 1);
    const deg = {};
    lm.links.forEach((l) => {
      deg[l.from] = (deg[l.from] || 0) + 1;
      deg[l.to] = (deg[l.to] || 0) + 1;
    });
    const body = $('lm-rows');
    body.replaceChildren();
    list.slice(lmAt * LM_PAGE, lmAt * LM_PAGE + LM_PAGE).forEach((n) => {
      const tr = document.createElement('tr');
      tr.className = 'pick' + (lmPick === n.id ? ' on' : '');
      tr.tabIndex = 0;
      const id = document.createElement('td');
      id.textContent = n.id;
      const st = document.createElement('td');
      const sw = document.createElement('span');
      sw.className = 'lm-sw';
      sw.style.background = lmSt(n)[0];
      st.append(sw, lmSt(n)[1]);
      tr.append(id, st);
      [n.sec != null ? n.sec : '', n.why, n.last ? n.last.result : '', deg[n.id] || 0].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        tr.appendChild(td);
      });
      tr.addEventListener('click', () => lmChoose(n.id));
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') lmChoose(n.id);
      });
      body.appendChild(tr);
    });
    if (!list.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'hint';
      td.textContent = 'Nothing matches.';
      tr.appendChild(td);
      body.appendChild(tr);
    }
    $('lm-page').textContent = 'Page ' + (lmAt + 1) + ' of ' + pages;
    $('lm-prev').disabled = lmAt === 0;
    $('lm-next').disabled = lmAt >= pages - 1;
  }
  // Draws the logic map's title line and counts.
  function lmTop() {
    const r = lm.run,
      c = lm.counts;
    const t = $('lm-title');
    t.replaceChildren();
    if (r && r.state === 'running') {
      const d = document.createElement('span');
      d.className = 'live-dot';
      t.appendChild(d);
    }
    t.append(
      !r
        ? 'Last results on this computer'
        : r.state === 'running'
          ? 'Run going now' + (r.running ? ': ' + r.running : '')
          : 'Last run: ' + (r.result || 'ended'),
    );
    $('lm-sub').textContent = r
      ? [
          r.kind && r.kind + ' run',
          r.branch && 'on ' + r.branch,
          r.commit,
          r.started && 'started ' + new Date(r.started).toLocaleString(),
          r.estimate ? 'about ' + r.estimate.minutes + ' min expected' : '',
        ]
          .filter(Boolean)
          .join(', ')
      : 'No run has written its live file yet; each check shows its last result.';
    const k = $('lm-kpis');
    k.replaceChildren();
    [
      ['Suites', c.suites],
      ['Running', c.running],
      ['Waiting', c.waiting],
      ['Passed', c.pass],
      ['Failed', c.fail],
      ['Kept', c.kept],
      ['Links', lm.links.length],
    ].forEach(([a, b]) => {
      const li = document.createElement('li');
      const v = document.createElement('span');
      v.className = 'kpi__v';
      v.textContent = String(b);
      const l = document.createElement('span');
      l.className = 'kpi__l';
      l.textContent = a;
      li.append(v, l);
      k.appendChild(li);
    });
    const lg = $('lm-legend');
    lg.replaceChildren();
    Object.values(LM_STATE).forEach(([col, name]) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'lm-sw';
      sw.style.background = col;
      li.append(sw, name);
      lg.appendChild(li);
    });
    [
      ['feeds', 'Feeds on (arrow)'],
      ['shares', 'Reads the same files'],
    ].forEach(([k2, name]) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'lm-key ' + k2;
      li.append(sw, name);
      lg.appendChild(li);
    });
  }
  // Reads the run's logic map and draws it.
  async function lmRead() {
    clearTimeout(lmTimer);
    $('lm-err').hidden = true;
    try {
      lm = await invoke('logicmap_view');
    } catch (err) {
      $('lm-err').textContent = String(err);
      $('lm-err').hidden = false;
      return;
    }
    $('lm-empty').hidden = lm.found;
    $('lm-on').hidden = !lm.found;
    if (!lm.found) {
      if (window.DSApp.current === 'map') lmTimer = setTimeout(lmRead, 5000);
      return;
    }
    lmTop();
    lmDraw();
    lmDetail();
    lmRows();
    setTimeout(
      () =>
        botSum(
          'map',
          'scan',
          lm.run && lm.run.state === 'running'
            ? 'A run is going right now' +
                (lm.run.running ? ': ' + lm.run.running : '') +
                '. I will keep the map moving.'
            : 'Here is how your checks tie together. Tap any one for its details.',
        ),
      1200,
    );
    if (window.DSApp.current === 'map') lmTimer = setTimeout(lmRead, lm.run?.state === 'running' ? 2000 : 60000);
  }
  // Hooks up the logic map's filter and refresh.
  function wireMap() {
    $('lm-close').onclick = () => {
      lmChoose(null);
      $('lm-canvas').focus();
    };
    $('lm-history').onclick = () => window.DS.go('runs');
    $('lm-only').addEventListener('change', () => {
      lmAt = 0;
      lmDraw();
      lmRows();
    });
    $('lm-shares').addEventListener('change', () => lmDraw());
    $('lm-prev').addEventListener('click', () => {
      lmAt = Math.max(0, lmAt - 1);
      lmRows();
    });
    $('lm-next').addEventListener('click', () => {
      lmAt += 1;
      lmRows();
    });
    // Full screen: the space view fills the screen (or the headset's virtual monitor); Esc leaves.
    $('lm-full').addEventListener('click', () => {
      const b = $('lm-3d-box');
      if (document.fullscreenElement) document.exitFullscreen();
      else if (b.requestFullscreen)
        b.requestFullscreen().catch((e) => {
          $('lm-err').hidden = false;
          $('lm-err').textContent = 'Full screen was refused: ' + String(e);
        });
    });
    // Enter VR: opens the system in the headset; the robot says how to steer it there.
    // Passthrough: the same, with the room showing around the planets, so the desk stays in sight.
    [
      ['lm-vr', false],
      ['lm-pt', true],
    ].forEach(([id, pt]) =>
      $(id).addEventListener('click', async () => {
        try {
          await lmMap.enterVR(pt);
          if (window.Bot)
            window.Bot.come(
              'wave',
              'Look around: you are among the planets. Point and pull the trigger, or use your keyboard: arrows turn, Tab picks, Enter flies there.',
              { kind: 'lm-vr', always: true, from: 'map' },
            );
        } catch (e) {
          $('lm-err').hidden = false;
          $('lm-err').textContent = (pt ? 'Passthrough' : 'VR') + ' could not start: ' + String((e && e.message) || e);
        }
      }),
    );
    $('lm-3d').addEventListener('click', () => {
      shared.lmFlat = false;
      store.set('lm.flat', '0');
      if (lm) lmDraw();
    });
    $('lm-flat').addEventListener('click', () => {
      shared.lmFlat = true;
      store.set('lm.flat', '1');
      if (lm) lmDraw();
    });
    document.addEventListener('linetab', (e) => {
      clearTimeout(lmTimer);
      if (e.detail === 'map') lmRead();
    });
  }

  // VR mode: a look (bigger text and targets) kept in this computer's settings, shared by popped windows
  const vrOn = () => store.get('set.vr') === '1';
  // Turns VR mode's larger controls on or off.
  function vrApply() {
    document.body.classList.toggle('vr', vrOn());
  }

  // What the other parts read from this one.
  Object.assign(window.DSApp, {
    lm,
    lmDraw,
    ptCharts,
    ptOpen,
    vrApply,
    vrOn,
    wireAdmin,
    wireDevices,
    wireMap,
    wirePlay,
  });
})();

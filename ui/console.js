// CONSOLE SCREENS (Goliath, 2026-12-11: "I want no features missing from this that are in ActionHub"; 2026-12-13:
// "finish the platform"): the app's own Runs, The line, Suites, Speed, Team board, Channels and Reactor screens, from
// the same books the kit's Console and Admin keep, counted by the kit's own code. Every screen opens with an In short
// line, then number tiles, a filter row, a paged list (20 a page) and, for a row, a detail drawer beside it.
// Read only: nothing here changes a book; acting on a Team board item or a channel stays in the Admin, signed in.
// Flow: go() in app.js fires linetab with the section; load() asks console_view for it and draws; filters and the
// pager redraw from the answer already held, so paging is instant. Everything is written with textContent.
// Works with: src-tauri/src/lib.rs (console_view), src-tauri/engine/console-view.mjs, ui/app.js (go, VIEWS),
// ui/robot.js (Bot.come), ui/samstage.js (train), ui/app.css (.cv).
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const SECTIONS = ['runs', 'line', 'suites', 'speed', 'team', 'chan', 'reactor', 'a3d', 'vr'];
  const PER = 20;
  const held = {}; // section -> { data, page, filter, open }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // An ISO time as the local date and time, or a dash.
  function when(t) { if (!t) return '-'; const d = new Date(t); return isNaN(d) ? String(t) : d.toLocaleString(); }
  // Seconds as minutes and seconds.
  function dur(s) { if (s == null) return '-'; return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s'; }
  // A whole share as a percent, or a dash when there is nothing to count.
  function pct(n, d) { return d ? Math.round((n / d) * 100) + '%' : '-'; }
  // A count with its word, made plural when it is not one.
  function n(c, w) { return c + ' ' + w + (c === 1 ? '' : 's'); }
  // A place word as people say it.
  const PLACE = { local: 'This PC', 'own-runner': 'Own runner', cloud: 'Cloud', hosted: 'Hosted' };
  // The station words of the line, in order.
  const STATIONS = [['ours', 'Our checks'], ['pr', 'Pull request gate'], ['main', 'Default branch'], ['live', 'Live']];

  // Builds the number tiles row.
  function kpis(list) { const ul = el('ul', 'dt__kpis'); list.forEach(([label, v, tone]) => { const li = el('li', 'dt__kpi' + (tone ? ' cv__kpi--' + tone : '')); li.append(el('strong', '', String(v)), el('span', '', label)); ul.append(li); }); return ul; }
  // Builds a select from [value, label] pairs.
  function select(label, pairs, value, on) { const l = el('label', '', label + ' '); const s = el('select'); pairs.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.append(o); }); s.value = value || pairs[0][0]; s.addEventListener('change', () => on(s.value)); l.append(s); return l; }
  // Builds the search box; it redraws a moment after typing stops.
  function search(placeholder, value, on) { const l = el('label', '', 'Search '); const i = el('input'); i.maxLength = 60; i.placeholder = placeholder; i.value = value || ''; let t = null; i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => on(i.value.trim().toLowerCase()), 250); }); l.append(i); return l; }
  // A coloured word for a result or a state.
  function word(text, tone) { const s = el('span', 'cv__w cv__w--' + (tone || 'grey'), text); return s; }
  // The tone a result word wears.
  function tone(r) { return r === 'pass' || r === 'green' || r === 'live' || r === 'resolved' || r === 'closed' ? 'good' : r === 'fail' || r === 'red' ? 'bad' : r === 'running' || r === 'yellow' || r === 'waiting' ? 'warn' : 'grey'; }

  // Draws a paged table: head words, rows of cells, and a click that opens the drawer for a row.
  function table(section, head, rows, cells, onOpen) {
    const h = held[section]; const pages = Math.max(1, Math.ceil(rows.length / PER)); h.page = Math.min(h.page || 0, pages - 1);
    const wrap = el('div', 'dt__wrap'); const tb = el('table', 'dt__table cv__table'); const thead = el('thead'); const tr = el('tr');
    head.forEach((x) => tr.append(el('th', '', x))); thead.append(tr); tb.append(thead); const body = el('tbody');
    if (!rows.length) { const r = el('tr'); const td = el('td', 'stackp__none', h.data && h.data.found === false ? 'Nothing here yet. It fills in with the mission\'s first harness run.' : 'Nothing matches this filter.'); td.colSpan = head.length; r.append(td); body.append(r); }
    rows.slice(h.page * PER, h.page * PER + PER).forEach((row, i) => {
      const r = el('tr', 'cv__row'); r.tabIndex = 0; r.setAttribute('role', 'button');
      cells(row).forEach((c) => { const td = el('td'); if (c instanceof Node) td.append(c); else td.textContent = c == null ? '-' : String(c); r.append(td); });
      const open = () => { h.open = h.page * PER + i; onOpen(row); body.querySelectorAll('.cv__row').forEach((x) => x.removeAttribute('aria-current')); r.setAttribute('aria-current', 'true'); };
      r.addEventListener('click', open); r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      body.append(r);
    });
    tb.append(body); wrap.append(tb);
    const pager = el('div', 'pager dt__pager'); const prev = el('button', 'ghost', 'Back a page'); prev.type = 'button'; const next = el('button', 'ghost', 'Next page'); next.type = 'button';
    prev.disabled = h.page <= 0; next.disabled = h.page >= pages - 1;
    prev.addEventListener('click', () => { h.page -= 1; draw(section); }); next.addEventListener('click', () => { h.page += 1; draw(section); });
    pager.append(prev, el('span', '', 'Page ' + (h.page + 1) + ' of ' + pages + ' (' + rows.length + ')'), next);
    return [wrap, pager];
  }

  // Fills the drawer beside the list with a title and labelled lines.
  function drawer(box, title, lines, extra) {
    box.textContent = ''; box.hidden = false;
    const head = el('div', 'cv__dhead'); head.append(el('h3', '', title)); const x = el('button', 'ghost', 'Close'); x.type = 'button'; x.addEventListener('click', () => { box.hidden = true; }); head.append(x); box.append(head);
    const dl = el('dl', 'cv__dl'); lines.forEach(([k, v]) => { if (v == null || v === '') return; dl.append(el('dt', '', k)); const dd = el('dd'); if (v instanceof Node) dd.append(v); else dd.textContent = String(v); dl.append(dd); }); box.append(dl);
    if (extra) box.append(extra);
  }

  // The frame every screen shares: In short, tiles, filters, then the list and its drawer side by side.
  function frame(section, short, tiles, filters) {
    const root = document.getElementById('cv-' + section); root.textContent = '';
    const top = el('div', 'cv__top'); top.append(el('p', 'tl', 'In short: ' + short));
    const tr = el('button', 'ghost', 'Train with Samantha'); tr.type = 'button';
    tr.addEventListener('click', () => { if (window.SamStage && window.SamStage.train) window.SamStage.train('m-console'); });
    top.append(tr); root.append(top);
    if (tiles) root.append(kpis(tiles));
    if (filters && filters.length) { const f = el('form', 'form dt__q'); f.addEventListener('submit', (e) => e.preventDefault()); filters.forEach((x) => f.append(x)); root.append(f); }
    const two = el('div', 'cv__two'); const list = el('div', 'cv__list'); const box = el('aside', 'cv__drawer card'); box.hidden = true; box.setAttribute('aria-live', 'polite');
    two.append(list, box); root.append(two);
    return { root, list, box };
  }
  // Sets one filter value and redraws from the first page.
  function setF(section, k, v) { held[section].filter[k] = v; held[section].page = 0; draw(section); }

  // RUNS: every build and run, filtered by kind, result and place, with its suites and last lines in the drawer.
  function drawRuns(d) {
    const f = held.runs.filter; const rs = d.runs || [];
    const pass = rs.filter((r) => r.result === 'pass').length; const fail = rs.filter((r) => r.result === 'fail').length;
    const rows = rs.filter((r) => (!f.kind || f.kind === 'all' || r.kind === f.kind) && (!f.result || f.result === 'all' || r.result === f.result) && (!f.place || f.place === 'all' || r.place === f.place)
      && (!f.q || [r.branch, r.subject, String(r.pr || ''), r.commit, r.machine, ...r.suites.map((s) => s.s)].some((v) => String(v || '').toLowerCase().includes(f.q))));
    const { list, box } = frame('runs', d.found ? n(rs.length, 'run') + ' on record, ' + fail + ' failed. Press a run for its checks, times and the last lines of each failed check.' : 'no runs yet. Every precheck and gate run lands here.',
      [['runs', d.total || 0], ['passed', pass, 'good'], ['failed', fail, fail ? 'bad' : ''], ['pass rate', pct(pass, pass + fail)], ['only on this PC', d.local || 0]],
      [select('Kind', [['all', 'All'], ['precheck', 'Precheck'], ['gate', 'Gate']], f.kind, (v) => setF('runs', 'kind', v)),
        select('Result', [['all', 'All'], ['pass', 'Pass'], ['fail', 'Fail'], ['running', 'Running'], ['cancelled', 'Cancelled'], ['skipped', 'Skipped']], f.result, (v) => setF('runs', 'result', v)),
        select('Where', [['all', 'All'], ['local', 'This PC'], ['own-runner', 'Own runner'], ['cloud', 'Cloud'], ['hosted', 'Hosted']], f.place, (v) => setF('runs', 'place', v)),
        search('branch, title, PR, commit or check', f.q, (v) => setF('runs', 'q', v))]);
    list.append(...table('runs', ['Started', 'Kind', 'Where', 'Result', 'Time', 'Change', 'Failed checks'], rows,
      (r) => [when(r.started), r.kind, PLACE[r.place] || r.place, word(r.result, tone(r.result)), dur(r.seconds), (r.pr ? '#' + r.pr + ' ' : '') + (r.subject || r.branch) + ' (' + r.commit + ')', r.suites.filter((s) => s.r === 'fail').map((s) => s.s).join(', ')],
      (r) => {
        const ul = el('ul', 'cv__suites');
        r.suites.slice().sort((a, b) => (a.r === 'fail' ? -1 : 0) - (b.r === 'fail' ? -1 : 0) || (b.sec || 0) - (a.sec || 0)).forEach((s) => {
          const li = el('li'); li.append(word(s.r, tone(s.r)), el('code', '', s.s), el('span', 'hint', s.sec != null ? dur(s.sec) : ''));
          if (s.left) li.append(el('span', 'hint', ' left ' + s.left.files + ' files behind'));
          if (s.tail) { const pre = el('pre', 'cv__tail'); pre.textContent = s.tail.join('\n'); li.append(pre); }
          ul.append(li);
        });
        drawer(box, (r.pr ? '#' + r.pr + ' ' : '') + (r.subject || r.branch || 'Run'), [['Result', word(r.result, tone(r.result))], ['Started', when(r.started)], ['Took', dur(r.seconds)], ['Kind', r.kind], ['Where', (PLACE[r.place] || r.place) + (r.machine ? ', ' + r.machine : '') + (r.os ? ' (' + r.os + ')' : '')],
          ['Branch', r.branch], ['Commit', r.commit], ['Why it ran', r.why], ['GitHub run', r.github ? r.github.repo + ' run ' + r.github.run + ' attempt ' + r.github.attempt : null], ['Checks', r.suites.length + ' (' + r.suites.filter((s) => s.r === 'fail').length + ' failed)']], ul);
      }));
  }

  // THE LINE: each change and the station it reached, with what needs you on top.
  function drawLine(d) {
    const f = held.line.filter; const bs = d.builds || [];
    const furthest = (b) => { let at = null; STATIONS.forEach(([k]) => { if (b.stages && b.stages[k] && b.stages[k].light !== 'grey') at = k; }); return at; };
    const red = bs.filter((b) => b.light === 'red').length; const live = bs.filter((b) => b.stages && b.stages.live && b.stages.live.light === 'green').length;
    const rows = bs.filter((b) => (!f.light || f.light === 'all' || b.light === f.light) && (!f.q || [b.title, String(b.pr || ''), b.branch].some((v) => String(v || '').toLowerCase().includes(f.q))));
    const { root, list, box } = frame('line', d.found ? n(bs.length, 'change') + ' on the line, ' + red + ' red. Each row is one change and the furthest station it reached.' : 'no changes yet. Each pull request and push shows here with the station it reached.',
      [['changes', bs.length], ['red', red, red ? 'bad' : ''], ['live', live, 'good'], ['needs you', (d.needs || []).filter((n) => n.level !== 'grey').length, (d.needs || []).some((n) => n.level === 'red') ? 'bad' : '']],
      [select('Light', [['all', 'All'], ['red', 'Red'], ['yellow', 'Running'], ['green', 'Green'], ['grey', 'Grey']], f.light, (v) => setF('line', 'light', v)), search('title, pull request or branch', f.q, (v) => setF('line', 'q', v))]);
    if ((d.needs || []).length) { const ul = el('ul', 'cv__needs'); d.needs.slice(0, 6).forEach((n) => { const li = el('li', 'cv__need cv__need--' + n.level); li.append(el('strong', '', n.title), el('span', 'hint', n.act)); ul.append(li); }); root.insertBefore(ul, root.querySelector('.cv__two')); }
    list.append(...table('line', ['Change', 'Light', ...STATIONS.map((s) => s[1])], rows,
      (b) => [(b.pr ? '#' + b.pr + ' ' : '') + (b.title || b.branch || b.key), word(b.light || 'grey', tone(b.light)), ...STATIONS.map(([k]) => { const s = b.stages && b.stages[k]; return s ? word(s.word || s.light, tone(s.light)) : '-'; })],
      (b) => drawer(box, (b.pr ? '#' + b.pr + ' ' : '') + (b.title || 'Change'), [['Branch', b.branch], ['Furthest station', (STATIONS.find((s) => s[0] === furthest(b)) || [0, 'none yet'])[1]],
        ...STATIONS.map(([k, label]) => { const s = b.stages && b.stages[k]; return [label, s ? (s.word || s.light) + (s.at ? ', ' + when(s.at) : '') + (s.minutes != null ? ', ' + s.minutes + ' min' : '') : 'not yet']; }),
        ['Runs', (b.runs || []).length]])));
  }

  // SUITES: every check of the last 30 days, slowest first, flaky and let-through marked.
  function drawSuites(d) {
    const f = held.suites.filter; const ss = d.suites || [];
    const rows = ss.filter((s) => (!f.only || f.only === 'all' || (f.only === 'flaky' && s.flaky) || (f.only === 'failing' && s.fail) || (f.only === 'let' && s.letThrough)) && (!f.q || s.s.toLowerCase().includes(f.q)))
      .sort((a, b) => f.sort === 'fails' ? b.fail - a.fail : f.sort === 'runs' ? b.runs - a.runs : (b.usual || 0) - (a.usual || 0));
    const fl = ss.filter((s) => s.flaky).length; const lt = (d.letThrough || []).length;
    const { list, box } = frame('suites', ss.length ? n(ss.length, 'check') + ' ran in the last 30 days. ' + (fl ? fl + ' flaky: fix those first, they waste the most time.' : 'None is flaky.') + (lt ? ' ' + lt + ' failed at the gate after passing here (let through).' : '') : 'no checks have run in the last 30 days.',
      [['checks', ss.length], ['flaky', fl, fl ? 'warn' : 'good'], ['let through', lt, lt ? 'bad' : 'good'], ['slowest usual', ss.length ? dur(Math.max(...ss.map((s) => s.usual || 0))) : '-']],
      [select('Show', [['all', 'All'], ['failing', 'Failed at least once'], ['flaky', 'Flaky'], ['let', 'Let through']], f.only, (v) => setF('suites', 'only', v)),
        select('Sort', [['usual', 'Slowest first'], ['fails', 'Most failures'], ['runs', 'Most runs']], f.sort, (v) => setF('suites', 'sort', v)), search('check name', f.q, (v) => setF('suites', 'q', v))]);
    list.append(...table('suites', ['Check', 'Usual time', 'Slowest', 'Runs', 'Failed', 'Last', 'Marks'], rows,
      (s) => { const m = el('span'); if (s.flaky) m.append(word('flaky', 'warn')); if (s.letThrough) m.append(word('let through ' + s.letThrough, 'bad')); return [s.s, dur(s.usual), dur(s.slowest), s.runs, s.fail, s.lastResult ? word(s.lastResult, tone(s.lastResult)) : '-', m]; },
      (s) => {
        const lts = (d.letThrough || []).filter((x) => x.s === s.s); const ul = el('ul', 'cv__suites');
        lts.forEach((x) => { const li = el('li'); li.append(word(x.open ? 'open' : 'answered', x.open ? 'bad' : 'good'), el('span', '', (x.pr ? '#' + x.pr : 'a push') + ' on ' + when(x.at) + ': ' + (x.how === 'passed-here' ? 'passed in our check, failed at the gate' : 'not run in our check, failed at the gate'))); ul.append(li); });
        drawer(box, s.s, [['Runs in 30 days', s.runs], ['Passed', s.pass], ['Failed', s.fail], ['Kept from an earlier pass', s.kept], ['Skipped', s.skip], ['Usual time', dur(s.usual)], ['Slowest', dur(s.slowest)], ['Last ran', when(s.last)],
          ['Flaky', s.flaky ? 'Yes: it failed and passed on the same code with the same tools. Flake is not a root cause: find why.' : 'No']], lts.length ? ul : null);
      }));
  }

  // SPEED: each run against its allowance, double green for the week, and where the time went.
  function drawSpeed(d) {
    const pts = d.points || []; const dbl = d.double || {}; const out = d.outside || []; const lim = d.limits || {};
    const { root, list, box } = frame('speed', pts.length ? 'double green is ' + (dbl.percent == null ? 'not counted yet' : dbl.percent + '%') + ' this week (target ' + (dbl.target || lim.doubleGreenPercent) + '%), and ' + out.length + (out.length === 1 ? ' run' : ' runs') + ' went over the allowance.' : 'no timed runs in the last 14 days yet.',
      [['runs timed (14 days)', pts.length], ['double green', dbl.percent == null ? '-' : dbl.percent + '%', dbl.percent != null && dbl.percent >= (dbl.target || 98) ? 'good' : 'warn'], ['over allowance (7 days)', out.length, out.length ? 'warn' : 'good'],
        ['allowance', (lim.allowancePercent || 150) + '% + ' + (lim.slackMinutes || 10) + ' min']], null);
    // The speed chart: one bar per run, its minutes against its allowance line.
    if (pts.length) {
      const W = 1000, H = 170, max = Math.max(...pts.map((p) => Math.max(p.minutes || 0, p.allowed || 0)), 1); const bw = Math.max(2, Math.floor((W - 40) / pts.length) - 2);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + (H + 20)); svg.setAttribute('class', 'cv__chart'); svg.setAttribute('role', 'img');
      const title = document.createElementNS(svg.namespaceURI, 'title'); title.textContent = 'Minutes per run over the last 14 days; a marked bar went over its allowance'; svg.append(title);
      pts.forEach((p, i) => {
        const x = 30 + i * (bw + 2); const h = Math.round(((p.minutes || 0) / max) * H);
        const r = document.createElementNS(svg.namespaceURI, 'rect'); r.setAttribute('x', x); r.setAttribute('y', H - h + 4); r.setAttribute('width', bw); r.setAttribute('height', Math.max(h, 1)); r.setAttribute('rx', 2);
        r.setAttribute('class', p.outside ? 'cv__bar cv__bar--over' : p.result === 'fail' ? 'cv__bar cv__bar--fail' : 'cv__bar');
        const t = document.createElementNS(svg.namespaceURI, 'title'); t.textContent = when(p.at) + ': ' + p.minutes + ' min' + (p.allowed != null ? ' (allowed ' + p.allowed + ')' : '') + (p.outside ? ', over its allowance' : ''); r.append(t); svg.append(r);
        if (p.allowed != null) { const l = document.createElementNS(svg.namespaceURI, 'line'); const y = H - Math.round((p.allowed / max) * H) + 4; l.setAttribute('x1', x - 1); l.setAttribute('x2', x + bw + 1); l.setAttribute('y1', y); l.setAttribute('y2', y); l.setAttribute('class', 'cv__cap'); svg.append(l); }
      });
      const lab = document.createElementNS(svg.namespaceURI, 'text'); lab.setAttribute('x', 0); lab.setAttribute('y', 14); lab.setAttribute('class', 'cv__axis'); lab.textContent = Math.round(max) + ' min'; svg.append(lab);
      const fig = el('figure', 'cv__fig'); fig.append(svg, el('figcaption', 'hint', 'Each bar is a run; the short line over it is its allowance (its checks\' usual time x ' + (lim.allowancePercent || 150) + '% + ' + (lim.slackMinutes || 10) + ' min). Teal bars passed in time; lavender bars with a dashed edge went over their allowance; pink bars failed. Hover a bar for its numbers.'));
      root.insertBefore(fig, root.querySelector('.cv__two'));
    }
    const items = (dbl.items || []).map((x) => Object.assign({ type: 'double' }, x)).concat(out.map((p) => Object.assign({ type: 'slow' }, p)));
    const KIND = { double: 'Double green', runner: 'Green on own runner', 'main-red': 'Red on the default branch', flake: 'Flaky', escape: 'Passed here, failed at the gate', 'runner-red': 'Red on own runner', unchecked: 'Red precheck before the gate', 'no-precheck': 'No precheck before the gate' };
    list.append(...table('speed', ['What', 'When', 'Change', 'Detail'], items,
      (x) => x.type === 'slow' ? [word('Over allowance', 'warn'), when(x.at), x.pr ? '#' + x.pr : x.kind, x.minutes + ' min (allowed ' + x.allowed + ')'] : [word(KIND[x.kind] || x.kind, x.kind === 'double' || x.kind === 'runner' ? 'good' : 'bad'), when(x.at), x.pr ? '#' + x.pr : 'a push', (x.failed || []).join(', ') || (x.open ? 'open' : '')],
      (x) => drawer(box, x.type === 'slow' ? 'Over its allowance' : (KIND[x.kind] || x.kind), x.type === 'slow'
        ? [['When', when(x.at)], ['Took', x.minutes + ' min'], ['Usual', x.expected + ' min'], ['Allowed', x.allowed + ' min'], ['Where', PLACE[x.place] || x.place], ['Slower than usual', (x.slow || []).map((s) => s.s + ' ' + dur(s.sec) + ' (usual ' + dur(s.usual) + ')').join('; ') || 'no single check stands out']]
        : [['Change', x.pr ? '#' + x.pr : 'a push to the default branch'], ['When', when(x.at)], ['Failed checks', (x.failed || []).join(', ')], ['Still open', x.open ? 'Yes' : 'No']])));
  }

  // TEAM BOARD: items between the owner and the AI agents; acting on one stays in the signed-in Admin.
  function drawTeam(d) {
    const f = held.team.filter; const its = (d.items || []).slice().reverse();
    const waiting = its.filter((x) => x.approval && x.approval.state === 'waiting').length; const open = its.filter((x) => x.status !== 'resolved').length;
    const st = f.status || 'open';
    const rows = its.filter((x) => (st === 'all' || (st === 'open' ? x.status !== 'resolved' : x.status === st)) && (!f.type || f.type === 'all' || x.type === f.type)
      && (!f.q || [x.title, x.body, x.from, x.to].some((v) => String(v || '').toLowerCase().includes(f.q))));
    const { list, box } = frame('team', its.length ? n(open, 'open item') + ', ' + waiting + ' waiting for your go-ahead. To answer or approve one, open the Admin.' : 'the board is empty. Agents post here with their keys, and you answer in the Admin.',
      [['open', open], ['waiting for you', waiting, waiting ? 'warn' : 'good'], ['resolved', its.length - open]],
      [select('Status', [['open', 'Open'], ['all', 'All'], ...d.statuses.map((s) => [s, s[0].toUpperCase() + s.slice(1)])], f.status || 'open', (v) => setF('team', 'status', v)),
        select('Type', [['all', 'All'], ...d.types.map((s) => [s, s[0].toUpperCase() + s.slice(1)])], f.type, (v) => setF('team', 'type', v)), search('title, words or agent', f.q, (v) => setF('team', 'q', v))]);
    list.append(...table('team', ['Item', 'Type', 'From', 'To', 'Status', 'Updated'], rows,
      (x) => [x.title, x.type, x.from, x.to, word(x.approval && x.approval.state === 'waiting' ? 'needs go-ahead' : x.status, x.approval && x.approval.state === 'waiting' ? 'warn' : tone(x.status)), when(x.updatedAt || x.at)],
      (x) => {
        const ul = el('ul', 'cv__suites'); (x.history || []).slice().reverse().forEach((h) => { const li = el('li'); li.append(el('span', 'hint', when(h.at)), el('strong', '', ' ' + (h.name || h.by) + ' '), el('span', '', h.kind + (h.status ? ' to ' + h.status : '') + (h.words ? ': ' + h.words : ''))); ul.append(li); });
        drawer(box, x.title, [['Type', x.type], ['Tier', x.tier], ['From', x.from], ['To', x.to], ['Status', x.status], ['Go-ahead', x.approval ? x.approval.state : 'not needed'], ['Words', x.body], ['Opened', when(x.at)]], ul);
      }));
  }

  // CHANNELS: the owner's words in, the AI's contract, the owner's decision, and the pull requests that came of it.
  function drawChan(d) {
    const f = held.chan.filter; const cs = d.channels || [];
    const open = cs.filter((c) => (d.open || []).includes(c.status)).length; const wait = cs.filter((c) => c.status === 'contract').length;
    const cst = f.status || 'open';
    const rows = cs.filter((c) => (cst === 'all' || (cst === 'open' ? (d.open || []).includes(c.status) : c.status === cst)) && (!f.q || [c.title, c.seed].some((v) => String(v || '').toLowerCase().includes(f.q))));
    const { list, box } = frame('chan', cs.length ? n(open, 'channel') + ' open, ' + n(wait, 'contract') + ' waiting for your approval in the Admin.' : 'no requirements channels yet. Open one in the Admin with your words; the AI drafts the contract.',
      [['open', open], ['contract waiting', wait, wait ? 'warn' : 'good'], ['closed or dropped', cs.length - open]],
      [select('Status', [['open', 'Open'], ['all', 'All'], ...d.statuses.map((s) => [s, s[0].toUpperCase() + s.slice(1)])], f.status || 'open', (v) => setF('chan', 'status', v)), search('title or your words', f.q, (v) => setF('chan', 'q', v))]);
    list.append(...table('chan', ['Channel', 'Status', 'Tier', 'Pull requests', 'Updated'], rows,
      (c) => [c.title, word(c.status, c.status === 'contract' ? 'warn' : tone(c.status)), c.tier, (c.prs || []).length, when(c.updatedAt || c.openedAt)],
      (c) => {
        const ul = el('ul', 'cv__suites'); (c.notes || []).slice().reverse().slice(0, 30).forEach((n) => { const li = el('li'); li.append(el('span', 'hint', when(n.at)), el('strong', '', ' ' + (n.kind || 'note') + ' '), el('span', '', n.text || n.words || '')); ul.append(li); });
        const contract = c.contract ? (typeof c.contract === 'string' ? c.contract : c.contract.text || c.contract.summary || JSON.stringify(c.contract)) : 'not drafted yet';
        drawer(box, c.title, [['Status', c.status], ['Your words', c.seed], ['Contract', contract], ['Opened', when(c.openedAt) + (c.openedBy ? ' by ' + c.openedBy : '')], ['Pull requests', (c.prs || []).map((p) => '#' + (p.pr || p)).join(', ')], ['Work before approval', c.beforeApproval ? 'Yes: work started before you approved' : 'No']], ul);
      }));
  }

  // REACTOR: the decision tables, every row in plain words, and what the linter says about their shape.
  function drawReactor(d) {
    const f = held.reactor.filter; const rows = [];
    (d.tables || []).forEach((t) => t.rows.forEach((r) => rows.push(Object.assign({ table: t.name, hit: t.hit }, r))));
    const shown = rows.filter((r) => (!f.table || f.table === 'all' || r.table === f.table) && (!f.kind || f.kind === 'all' || (r.then && r.then.kind === f.kind)) && (!f.q || JSON.stringify(r).toLowerCase().includes(f.q)));
    const { root, list, box } = frame('reactor', d.found ? (d.tables || []).length + ((d.tables || []).length === 1 ? ' table' : ' tables') + ' with ' + rows.length + ' rows. ' + ((d.problems || []).length ? (d.problems || []).length + ' shape problems to fix (listed below).' : 'Their shape is sound.') : 'no reactor tables yet. Start them from the seed: npm run harness:reactor -- init --tables harness/reactor.json',
      [['tables', (d.tables || []).length], ['rows', rows.length], ['refuse rows', rows.filter((r) => r.then && r.then.kind === 'REFUSE').length], ['shape problems', (d.problems || []).length, (d.problems || []).length ? 'bad' : 'good']],
      [select('Table', [['all', 'All'], ...(d.tables || []).map((t) => [t.name, t.name])], f.table, (v) => setF('reactor', 'table', v)),
        select('Asks', [['all', 'All'], ['STEP', 'Step'], ['ASK', 'Ask'], ['READ', 'Read'], ['REFUSE', 'Refuse']], f.kind, (v) => setF('reactor', 'kind', v)), search('row, rule or words', f.q, (v) => setF('reactor', 'q', v))]);
    const extra = el('div');
    if ((d.problems || []).length) { const ul = el('ul', 'cv__needs'); d.problems.forEach((p) => { const li = el('li', 'cv__need cv__need--red'); li.append(el('strong', '', p)); ul.append(li); }); extra.append(ul); }
    if ((d.drive || []).length) { const ul = el('ul', 'cv__needs'); d.drive.forEach((x) => { const li = el('li', 'cv__need cv__need--grey'); li.append(el('strong', '', 'Driving: ' + (x.says || x.id)), el('span', 'hint', (x.by ? 'by ' + x.by : '') + (x.measure ? ', measured by ' + x.measure : ''))); ul.append(li); }); extra.append(ul); }
    root.insertBefore(extra, root.querySelector('.cv__two'));
    list.append(...table('reactor', ['Table', 'Row', 'Rule', 'Asks', 'Says'], shown,
      (r) => [r.table, r.id, r.rule, r.then ? word(r.then.kind || 'case', r.then.kind === 'REFUSE' ? 'bad' : r.then.kind === 'ASK' ? 'warn' : 'grey') : '-', r.then ? (r.then.text || (r.then.case ? 'hands over to ' + r.then.case : '')) : ''],
      (r) => { const pre = el('pre', 'cv__tail'); pre.textContent = JSON.stringify(r.when, null, 2); drawer(box, r.id || 'Row', [['Table', r.table + ' (' + r.hit + ')'], ['Rule it carries out', r.rule], ['Asks', r.then && r.then.kind], ['Says', r.then && r.then.text], ['Hands over to', r.then && r.then.case], ['When (facts it reads)', pre]]); }));
  }

  // AMAZING3D: every 3D rule, searchable by words, kind and area; the build checklist on top; where they came from.
  function drawA3d(d) {
    const f = held.a3d.filter; const ws = (f.q || '').split(/\s+/).filter(Boolean);
    const rows = d.rows.filter((r) => (!f.kind || f.kind === 'all' || r.kinds.includes(f.kind) || r.kinds.includes('any')) && (!f.area || f.area === 'all' || r.area === f.area)
      && ws.every((w) => [r.id, r.title, r.area].concat(r.tags, r.topics).join(' ').toLowerCase().includes(w)));
    const src = d.source || {};
    const { root, list, box } = frame('a3d', d.count + ' 3D rules, each one paid for by a real model, and an ' + ((d.checklist && d.checklist.steps) || []).length + '-step build checklist. Search a word, pick your kind of model, press a rule for what holds it.',
      [['rules', d.count], ['areas', (d.lists.areas || []).length], ['model kinds', (d.kinds || []).length], ['from rig kit', src.rigKit ? src.rigKit.commit : '-']],
      [select('Kind of model', [['all', 'All'], ...(d.kinds || []).filter((k) => k !== 'any').map((k) => [k, k[0].toUpperCase() + k.slice(1)])], f.kind, (v) => setF('a3d', 'kind', v)),
        select('Area', [['all', 'All'], ...(d.lists.areas || []).map((a) => [a, a])], f.area, (v) => setF('a3d', 'area', v)), search('face, hands, hair, paint...', f.q, (v) => setF('a3d', 'q', v))]);
    if (d.checklist && (d.checklist.steps || []).length) {
      const det = el('details', 'card cv__check'); det.append(el('summary', '', 'The build checklist (' + d.checklist.steps.length + ' steps)'));
      const ol = el('ol'); d.checklist.steps.forEach((x) => { const li = el('li'); li.append(el('strong', '', x.title + ': '), el('span', '', x.text)); ol.append(li); }); det.append(ol); root.insertBefore(det, root.querySelector('.cv__two'));
    }
    list.append(...table('a3d', ['Rule', 'Area', 'Says', 'For'], rows, (r) => [r.id, r.area, r.title, r.kinds.join(', ')],
      (r) => drawer(box, r.id + ': ' + r.title, [['Area', r.area], ['For models', r.kinds.join(', ')], ['Tags', (r.tags || []).join(', ')], ['Topics', (r.topics || []).join(', ')], ['Held by', r.held || 'a written rule only']])));
  }

  // VR TEST YARD: every check the kit plays on its stand-in Quest 3 and Vision Pro, whether the mission has them wired,
  // its VR pages, and the runs that played check:vr. The checks run in the precheck and the gate, never from here.
  function drawVr(d) {
    const f = held.vr.filter; const ws = (f.q || '').split(/\s+/).filter(Boolean); const H = d.headsets || {};
    const w = d.wired || {}; const ready = w.config && w.script && w.suite;
    const last = (d.runs || [])[0]; const lastR = last ? (last.suites.some((x) => x.r === 'fail') ? 'fail' : last.suites.some((x) => x.r === 'pass') ? 'pass' : 'kept') : null;
    const rows = (d.checks || []).filter((c) => (!f.area || f.area === 'all' || c.area === f.area) && (!f.level || f.level === 'all' || c.level === f.level)
      && (!f.hs || f.hs === 'all' || !c.headsets || c.headsets.includes(f.hs)) && ws.every((x) => [c.id, c.area, c.name, c.rule].join(' ').toLowerCase().includes(x)));
    const areas = [...new Set((d.checks || []).map((c) => c.area))];
    const short = ready ? n((d.pages || []).length, 'VR page') + ' played on the ' + Object.values(H).join(' and ') + ' stand-ins in every precheck and gate. ' + (last ? 'The newest VR run ' + (lastR === 'fail' ? 'failed: its last lines are open below.' : lastR === 'pass' ? 'passed.' : 'kept an earlier pass.') : 'No VR run is in the book yet.')
      : 'VR checks are not set up in this mission yet. The steps are below; the list shows every check they would play.';
    const { root, list, box } = frame('vr', short,
      [['checks', (d.checks || []).length], ['must pass', (d.checks || []).filter((c) => c.level === 'must').length], ['VR pages', (d.pages || []).length], ['newest VR run', lastR || '-', lastR === 'fail' ? 'bad' : lastR === 'pass' ? 'good' : '']],
      [select('Area', [['all', 'All'], ...areas.map((a) => [a, a[0].toUpperCase() + a.slice(1)])], f.area, (v) => setF('vr', 'area', v)),
        select('Level', [['all', 'All'], ['must', 'Must pass'], ['should', 'Should (warns)']], f.level, (v) => setF('vr', 'level', v)),
        select('Headset', [['all', 'Both'], ...Object.entries(H)], f.hs, (v) => setF('vr', 'hs', v)), search('pinch, sound, recentre...', f.q, (v) => setF('vr', 'q', v))]);
    const extra = el('div');
    if (!ready) {
      const ul = el('ul', 'cv__needs');
      [[w.runner, 'The kit\'s VR runner is in harness/vr/', 'Set it up (Home) puts the kit in the mission, harness/vr/ included.'],
        [w.config, 'harness.vr.json names the VR pages', 'Run node harness/vr/run.mjs --init in the mission, then name each page and its Enter VR control.'],
        [w.script, 'package.json has check:vr', 'Add "check:vr": "node harness/vr/run.mjs" to its scripts.'],
        [w.suite, 'harness.config.json lists check:vr', 'Add check:vr to its suites, so the gate plays it and keeps its pass while nothing it read changed.']]
        .forEach(([ok, t, how]) => { const li = el('li', 'cv__need cv__need--' + (ok ? 'grey' : 'yellow')); li.append(el('strong', '', (ok ? 'Done: ' : 'Not yet: ') + t), el('span', 'hint', ok ? '' : how)); ul.append(li); });
      extra.append(ul);
    }
    if ((d.pages || []).length) { const ul = el('ul', 'cv__needs'); d.pages.forEach((pg) => { const li = el('li', 'cv__need cv__need--grey'); li.append(el('strong', '', (pg.name || 'page') + ' ' + pg.path), el('span', 'hint', 'on ' + pg.headsets.map((h) => H[h] || h).join(' and ') + (pg.skips.length ? '; skips ' + pg.skips.join(', ') : ''))); ul.append(li); }); extra.append(ul); }
    if ((d.runs || []).length) {
      const det = el('details', 'card cv__check'); det.append(el('summary', '', 'VR runs (' + d.runs.length + ', newest first)'));
      const ol = el('ol'); d.runs.slice(0, 20).forEach((r) => { const li = el('li'); const bad = r.suites.find((x) => x.r === 'fail');
        li.append(word(bad ? 'fail' : (r.suites[0] || {}).r || '-', tone(bad ? 'fail' : (r.suites[0] || {}).r)), el('span', '', ' ' + when(r.started) + ', ' + (PLACE[r.place] || r.place) + ', ' + (r.pr ? 'pull request ' + r.pr : r.branch || r.commit)));
        if (bad && bad.tail) { const pre = el('pre', 'cv__tail'); pre.textContent = bad.tail.join('\n'); li.append(pre); } ol.append(li); });
      det.append(ol); if (lastR === 'fail') det.open = true; extra.append(det);
    }
    root.insertBefore(extra, root.querySelector('.cv__two'));
    list.append(...table('vr', ['Check', 'Area', 'Level', 'Headsets', 'Holds'], rows,
      (c) => [c.id, c.area, word(c.level === 'must' ? 'must' : 'should', c.level === 'must' ? 'bad' : 'warn'), c.once ? 'once a page' : (c.headsets || Object.keys(H)).map((h) => H[h] || h).join(', '), c.name],
      (c) => drawer(box, c.id, [['What it holds', c.name], ['Level', c.level === 'must' ? 'Must pass: a failure fails the run' : 'Should: a miss only warns'], ['Played on', c.once ? 'once a page, no headset needed' : (c.headsets || Object.keys(H)).map((h) => H[h] || h).join(' and ')], ['The rule it comes from', c.rule],
        ['What it cannot prove', 'How it looks in the lenses, how fast the headset\'s own chip draws it, or comfort: only a person in the headset can say those.']])));
  }

  const DRAW = { a3d: drawA3d, runs: drawRuns, line: drawLine, suites: drawSuites, speed: drawSpeed, team: drawTeam, chan: drawChan, reactor: drawReactor, vr: drawVr };
  // Draws a section from the answer already held.
  function draw(section) { const h = held[section]; if (!h || !h.data) return; try { DRAW[section](h.data); } catch (e) { const r = document.getElementById('cv-' + section); r.textContent = ''; r.append(el('p', 'error', 'This screen could not be drawn: ' + String(e))); } }

  // Asks the app for a section's numbers, then draws it; the robot sums up what needs looking at.
  async function load(section) {
    if (!invoke) return;
    held[section] = held[section] || { data: null, page: 0, filter: {}, open: null };
    const root = document.getElementById('cv-' + section); if (!root) return;
    if (!held[section].data) { root.textContent = ''; root.append(el('p', 'hint', 'Reading the mission\'s books.')); }
    try { held[section].data = await invoke('console_view', { section }); draw(section); botSays(section, held[section].data); }
    catch (e) { root.textContent = ''; root.append(el('p', 'error', String(e))); }
  }

  // The helper robot's one line for a screen when something there needs looking at, at most once in 10 minutes.
  function botSays(section, d) {
    if (!window.Bot) return;
    let say = null; let pose = 'scan';
    if (section === 'runs' && d.runs && d.runs[0] && d.runs[0].result === 'fail') { say = 'The newest run failed. Press it to read the failed check\'s last lines.'; pose = 'wrench'; }
    if (section === 'suites' && (d.suites || []).some((s) => s.flaky)) { say = (d.suites.filter((s) => s.flaky).length) + ' flaky checks. Fix the slowest one first.'; pose = 'wrench'; }
    if (section === 'speed' && d.double && d.double.percent != null && d.double.percent >= d.double.target) { say = 'Double green is on target this week.'; pose = 'thumb'; }
    if (section === 'line' && (d.builds || []).some((b) => b.light === 'red')) { say = 'A change on the line is red. Its row says which station.'; pose = 'wrench'; }
    if (section === 'team' && (d.items || []).some((x) => x.approval && x.approval.state === 'waiting')) { say = 'An agent is waiting for your go-ahead. Answer it in the Admin.'; pose = 'wave'; }
    if (section === 'reactor' && (d.problems || []).length) { say = 'The reactor tables have shape problems. They are listed on top.'; pose = 'wrench'; }
    if (section === 'vr' && d.runs && d.runs[0] && d.runs[0].suites.some((x) => x.r === 'fail')) { say = 'The newest VR run failed. Its last lines are open on top.'; pose = 'wrench'; }
    if (section === 'vr' && d.wired && !d.wired.config) { say = 'VR checks are not set up here yet. Four short steps are listed on top.'; pose = 'wave'; }
    if (say) window.Bot.come(pose, say, { kind: 'console-' + section, from: section });
  }

  // Loads a screen each time it is opened.
  function wire() { document.addEventListener('linetab', (e) => { if (SECTIONS.includes(e.detail)) load(e.detail); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();

// Flow: Select a recorded game session and chart its measurements.
// Works with: the administrative dashboard and project state.
// The Play tests page: the play tester's runs, newest first, and one run's numbers over time, findings, moves and
// pictures. A run that is playing is read again every 2 seconds. Every value from the server is written with
// textContent or as SVG attributes, never as markup (LESSONS.md S-9). Pictures are asked for by number.
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  // Namespace for drawing scalable chart elements.
  var SVG = 'http://www.w3.org/2000/svg';
  // Rows displayed per page of recorded runs.
  var PAGE = 15;
  // Create an HTML element with the supplied content.
  function h(tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = String(text); return el; }
  // Create a namespaced element for the chart.
  function s(tag, attrs) { var el = document.createElementNS(SVG, tag); Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, String(attrs[k])); }); return el; }
  // Display feedback for the current operation.
  function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
  // Fetch the requested data for this view.
  function get(url) { return fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); }); }
  // Format a timestamp for local display.
  function when(iso) { return iso ? new Date(iso).toLocaleString() : ''; }
  // Add a labelled choice to the selector.
  function option(sel, v) { var o = h('option', null, v); o.value = v; sel.appendChild(o); }

  var view = null, at = 0, open = null, timer = null, wired = false;

  // Prepare the rows shown for this selection.
  function rows() {
    var g = $('game').value, v = $('verdict').value;
    return view.runs.filter(function (r) { return (!g || r.game === g) && (!v || r.verdict === v); });
  }
  // Render the list of recorded playtest sessions.
  function drawList() {
    var list = rows(), pages = Math.max(1, Math.ceil(list.length / PAGE));
    at = Math.min(at, pages - 1);
    var body = $('rows'); body.replaceChildren();
    list.slice(at * PAGE, at * PAGE + PAGE).forEach(function (r) {
      var tr = h('tr', 'pick' + (open && open.runId === r.runId ? ' on' : ''));
      var res = h('td');
      if (r.state === 'playing') { res.appendChild(h('span', 'live-dot')); res.appendChild(document.createTextNode('playing')); } else res.textContent = r.verdict;
      [when(r.started), r.game, r.deviceName || r.device, r.kind].forEach(function (v) { tr.appendChild(h('td', null, v)); });
      tr.appendChild(res);
      [r.screens, r.moves, r.counts.problem || 0].forEach(function (v) { tr.appendChild(h('td', null, v)); });
      tr.tabIndex = 0;
      tr.addEventListener('click', function () { show(r.game, r.runId); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') show(r.game, r.runId); });
      body.appendChild(tr);
    });
    if (!list.length) { var tr = h('tr'); var td = h('td', 'muted', 'Nothing matches.'); td.colSpan = 8; tr.appendChild(td); body.appendChild(tr); }
    $('page').textContent = 'Page ' + (at + 1) + ' of ' + pages;
    $('prev').disabled = at === 0; $('next').disabled = at >= pages - 1;
  }

  // One small chart per number: one series, one axis, the last value labelled (a chart per scale, never two axes).
  function chart(title, pts) {
    var box = h('figure', 'chart');
    var last = pts.length ? pts[pts.length - 1].v : 0;
    box.appendChild(h('figcaption', 'small', title + ': ' + last));
    var W = 300, H = 120, L = 34, B = 18, T = 8, R = 8;
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': title + ' over the run, last ' + last });
    var t1 = pts.length ? pts[pts.length - 1].t : 1, lo = Math.min.apply(null, pts.map(function (p) { return p.v; }).concat([0])), hi = Math.max.apply(null, pts.map(function (p) { return p.v; }).concat([1]));
    if (hi === lo) hi = lo + 1;
    var x = function (t) { return L + (W - L - R) * (t1 ? t / t1 : 0); }, y = function (v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); };
    [lo, hi].forEach(function (v) { svg.appendChild(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' })); var tx = s('text', { x: L - 4, y: y(v) + 4, 'text-anchor': 'end', class: 'axis' }); tx.textContent = String(Math.round(v * 100) / 100); svg.appendChild(tx); });
    var tx = s('text', { x: W - R, y: H - 4, 'text-anchor': 'end', class: 'axis' }); tx.textContent = Math.round(t1) + ' s'; svg.appendChild(tx);
    if (pts.length > 1) svg.appendChild(s('polyline', { points: pts.map(function (p) { return x(p.t).toFixed(1) + ',' + y(p.v).toFixed(1); }).join(' '), class: 'line' }));
    if (pts.length) svg.appendChild(s('circle', { cx: x(t1), cy: y(last), r: 4, class: 'dot' }));
    box.appendChild(svg);
    return box;
  }

  // Display the measurements from one recorded run.
  function drawRun(r) {
    $('run').hidden = false;
    $('run-title').replaceChildren();
    if (r.state === 'playing') $('run-title').appendChild(h('span', 'live-dot'));
    $('run-title').appendChild(document.createTextNode(r.game + ' on ' + (r.deviceName || r.device) + (r.state === 'playing' ? ', playing now' : ': ' + r.verdict)));
    $('run-note').textContent = (r.kind ? r.kind + ' run' : '') + (r.side ? ' as ' + r.side : '') + ', started ' + when(r.started) + (r.note ? '. ' + r.note : '');
    var k = $('kpis'); k.replaceChildren();
    [['Seconds', Math.round(r.seconds)], ['Screens', r.screens], ['Moves', r.moves], ['Changed something', r.worked], ['Problems', r.counts.problem || 0], ['Leads', (r.counts.layout || 0) + (r.counts.covered || 0) + (r.counts.dead || 0)]].forEach(function (x) { var li = h('li', null); li.appendChild(h('b', null, x[1])); li.appendChild(h('span', 'small muted', x[0])); k.appendChild(li); });
    var c = $('charts'); c.replaceChildren();
    var own = [['Screens found', 'screens'], ['Moves made', 'moves'], ['Moves that changed something', 'worked']];
    own.forEach(function (o) { c.appendChild(chart(o[0], r.series.map(function (p) { return { t: p.t, v: p.own[o[1]] }; }))); });
    r.metrics.forEach(function (m) { c.appendChild(chart(m, r.series.filter(function (p) { return m in p.m; }).map(function (p) { return { t: p.t, v: p.m[m] }; }))); });
    var f = $('finds'); f.replaceChildren();
    $('find-h').hidden = r.state === 'playing';
    r.findings.forEach(function (x) { f.appendChild(h('li', null, x.kind + ': ' + x.what + (x.where ? ' (on ' + x.where + ')' : '') + (x.detail ? ': ' + x.detail : ''))); });
    if (!r.findings.length && r.state !== 'playing') f.appendChild(h('li', 'muted', 'Nothing went wrong that the play tester can see.'));
    var m = $('moves'); m.replaceChildren();
    r.moveList.forEach(function (x) { var tr = h('tr'); [x.name.replace(/_/g, ' '), x.tried, x.worked, x.failed, x.ms].forEach(function (v) { tr.appendChild(h('td', null, v)); }); m.appendChild(tr); });
    var sh = $('shots'); sh.replaceChildren();
    for (var i = 0; i < r.shots; i++) {
      var img = h('img', 'shot'); img.loading = 'lazy'; img.alt = 'Screen ' + (i + 1); img.src = '/api/playtest/shot?game=' + encodeURIComponent(r.game) + '&run=' + encodeURIComponent(r.runId) + '&i=' + i;
      var card = h('article', 'item device'); card.appendChild(img); sh.appendChild(card);
    }
    $('shots-h').hidden = !r.shots;
  }

  // Select a recorded run for closer inspection.
  function show(game, runId) {
    clearTimeout(timer);
    get('/api/playtest/run?game=' + encodeURIComponent(game) + '&run=' + encodeURIComponent(runId)).then(function (j) {
      if (!j.ok) { status('That run did not load: ' + (j.reason || j.status)); return; }
      open = j.run; drawRun(open); drawList();
      if (open.state === 'playing') timer = setTimeout(function () { load(function () { show(game, runId); }); }, 2000);
    });
  }

  // Load game and run data into the viewer.
  function load(then) {
    get('/api/playtest').then(function (j) {
      if (j.status === 401 || j.status === 403) { status(''); $('signin').hidden = false; return; }
      if (!j.ok) { status('The play tests did not load: ' + (j.reason || j.status)); return; }
      view = j; status('');
      if (!j.found) { $('none').hidden = false; timer = setTimeout(load, 5000); return; }
      $('none').hidden = true; $('list').hidden = false;
      $('count').textContent = j.runs.length + ' runs' + (j.latest && j.latest.state === 'playing' ? ', one playing now' : '');
      var first = !wired;
      if (first) {
        wired = true;
        var games = [], verdicts = [];
        j.runs.forEach(function (r) { if (games.indexOf(r.game) < 0) games.push(r.game); if (verdicts.indexOf(r.verdict) < 0) verdicts.push(r.verdict); });
        games.forEach(function (v) { option($('game'), v); }); verdicts.forEach(function (v) { option($('verdict'), v); });
        ['game', 'verdict'].forEach(function (id) { $(id).addEventListener('change', function () { at = 0; drawList(); }); });
        $('prev').addEventListener('click', function () { at = Math.max(0, at - 1); drawList(); });
        $('next').addEventListener('click', function () { at += 1; drawList(); });
      }
      drawList();
      if (then) then();
      else if (first) { var pick = j.latest || j.runs[0]; show(pick.game, pick.runId); }
    }).catch(function () { status('The play tests could not be reached.'); });
  }
  load();
}());

// Flow: Map recorded suites to nodes and show details for the selected node.
// Works with: the administrative dashboard and project state.
// The Logic map page: a precheck run's suites as nodes, coloured and named by state, linked by how they tie together
// ("feeds": one suite reads what another writes; "shares": they read many of the same files). While the run is going
// the map is read again every 2 seconds. The layout is worked out here, the same way every time (no random start), so
// a node stays where it was between reads. Every value from the server is written with textContent or as SVG
// attributes, never as markup (LESSONS.md S-9).
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  // Namespace for drawing scalable chart elements.
  var SVG = 'http://www.w3.org/2000/svg';
  // Row count for paging through the map.
  var PAGE = 20, W = 960, H = 560;
  // State colours: each state also carries its name (legend, title, table), never colour alone.
  var STATE = {
    running: { c: '#338ced', name: 'Running' }, waiting: { c: '#8a8fa3', name: 'Waiting' }, pass: { c: '#0aac23', name: 'Passed' },
    fail: { c: '#e24d4d', name: 'Failed' }, kept: { c: '#00a888', name: 'Kept (unchanged)' }, skip: { c: '#d28e05', name: 'Skipped' },
    idle: { c: '#4a4e63', name: 'Not in this run' },
  };
  // Create an HTML element with the supplied content.
  function h(tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = String(text); return el; }
  // Create a namespaced element for the chart.
  function s(tag, attrs) { var el = document.createElementNS(SVG, tag); Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, String(attrs[k])); }); return el; }
  // Display feedback for the current operation.
  function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
  // Fetch the requested data for this view.
  function get(url) { return fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); }); }
  // Format a timestamp for local display.
  function when(v) { return v ? new Date(v).toLocaleString() : ''; }
  // Choose the visual state of a map entry.
  function st(n) { return STATE[n.state] || STATE.idle; }

  var view = null, pos = {}, pick = null, at = 0, timer = null, wired = false;

  // A fixed start (nodes on a spiral in name order), then a short force pass: links pull, nodes push apart.
  function layout(nodes, links) {
    var ids = nodes.map(function (n) { return n.id; }).sort();
    var p = {};
    ids.forEach(function (id, i) {
      if (pos[id]) { p[id] = { x: pos[id].x, y: pos[id].y }; return; }
      var a = i * 2.39996, r = 28 * Math.sqrt(i + 1);
      p[id] = { x: W / 2 + r * Math.cos(a), y: H / 2 + r * Math.sin(a) };
    });
    var steps = Object.keys(pos).length ? 60 : 260;
    for (var k = 0; k < steps; k++) {
      var f = {}; ids.forEach(function (id) { f[id] = { x: 0, y: 0 }; });
      for (var i = 0; i < ids.length; i++) for (var j = i + 1; j < ids.length; j++) {
        var A = p[ids[i]], B = p[ids[j]], dx = A.x - B.x, dy = A.y - B.y, d2 = dx * dx + dy * dy + 0.01, d = Math.sqrt(d2);
        if (d > 340) continue;
        var push = 5200 / d2;
        f[ids[i]].x += push * dx / d; f[ids[i]].y += push * dy / d; f[ids[j]].x -= push * dx / d; f[ids[j]].y -= push * dy / d;
      }
      links.forEach(function (l) {
        var A = p[l.from], B = p[l.to]; if (!A || !B) return;
        var dx = B.x - A.x, dy = B.y - A.y, d = Math.sqrt(dx * dx + dy * dy) + 0.01, want = l.kind === 'feeds' ? 70 : 110;
        var pull = (d - want) * (l.kind === 'feeds' ? 0.04 : 0.02 * l.weight);
        f[l.from].x += pull * dx / d; f[l.from].y += pull * dy / d; f[l.to].x -= pull * dx / d; f[l.to].y -= pull * dy / d;
      });
      ids.forEach(function (id) {
        var q = p[id];
        q.x += Math.max(-8, Math.min(8, f[id].x + (W / 2 - q.x) * 0.002));
        q.y += Math.max(-8, Math.min(8, f[id].y + (H / 2 - q.y) * 0.004));
        q.x = Math.max(24, Math.min(W - 24, q.x)); q.y = Math.max(24, Math.min(H - 24, q.y));
      });
    }
    pos = p;
  }

  // Filter map entries using the current controls.
  function shown() {
    var only = $('only').value, nodes = view.nodes, links = view.links.filter(function (l) { return l.kind === 'feeds' || $('shares').checked; });
    if (only === 'run') nodes = nodes.filter(function (n) { return n.inRun; });
    if (only === 'fail') {
      var keep = {};
      nodes.forEach(function (n) { if (n.state === 'fail') keep[n.id] = 1; });
      links.forEach(function (l) { if (keep[l.from] === 1 || keep[l.to] === 1) { keep[l.from] = keep[l.from] || 2; keep[l.to] = keep[l.to] || 2; } });
      nodes = nodes.filter(function (n) { return keep[n.id]; });
    }
    var have = {}; nodes.forEach(function (n) { have[n.id] = true; });
    return { nodes: nodes, links: links.filter(function (l) { return have[l.from] && have[l.to]; }) };
  }

  // Lay out the visible nodes and their connections.
  function drawGraph() {
    var g = shown(), svg = $('graph');
    layout(g.nodes, g.links);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.replaceChildren();
    var defs = s('defs'), mk = s('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 18, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    mk.appendChild(s('path', { d: 'M0,0 L10,5 L0,10 z', class: 'lm-arrow' })); defs.appendChild(mk); svg.appendChild(defs);
    g.links.forEach(function (l) {
      var A = pos[l.from], B = pos[l.to];
      var line = s('line', { x1: A.x.toFixed(1), y1: A.y.toFixed(1), x2: B.x.toFixed(1), y2: B.y.toFixed(1), class: 'lm-link ' + l.kind + (pick && (pick === l.from || pick === l.to) ? ' hot' : '') });
      if (l.kind === 'feeds') line.setAttribute('marker-end', 'url(#arrow)');
      var t = s('title'); t.textContent = l.kind === 'feeds' ? l.to + ' feeds on ' + l.from : l.from + ' and ' + l.to + ' share ' + l.files + ' files (' + Math.round(l.weight * 100) + '%)';
      line.appendChild(t); svg.appendChild(line);
    });
    g.nodes.forEach(function (n) {
      var q = pos[n.id], one = s('g', { class: 'lm-node' + (pick === n.id ? ' on' : '') + (n.state === 'running' ? ' running' : ''), tabindex: 0, role: 'button', 'aria-label': n.id + ': ' + st(n).name });
      one.appendChild(s('circle', { cx: q.x.toFixed(1), cy: q.y.toFixed(1), r: n.state === 'running' ? 11 : 8, fill: st(n).c }));
      var tx = s('text', { x: (q.x + 13).toFixed(1), y: (q.y + 4).toFixed(1), class: 'lm-label' }); tx.textContent = n.id; one.appendChild(tx);
      var t = s('title'); t.textContent = n.id + ': ' + st(n).name + (n.sec != null ? ', ' + n.sec + ' s' : ''); one.appendChild(t);
      one.addEventListener('click', function () { choose(n.id); });
      one.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(n.id); } });
      svg.appendChild(one);
    });
    if (!g.nodes.length) { var e = s('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'lm-label' }); e.textContent = 'Nothing matches.'; svg.appendChild(e); }
  }

  // Select a node and refresh its details.
  function choose(id) { pick = pick === id ? null : id; drawGraph(); drawDetail(); drawRows(); }

  // Display the selected node and its relationships.
  function drawDetail() {
    var n = pick && view.nodes.filter(function (x) { return x.id === pick; })[0];
    $('detail').hidden = !n; if (!n) return;
    $('d-title').textContent = n.id;
    var f = $('d-facts'); f.replaceChildren();
    [['State', st(n).name], ['Seconds', n.sec != null ? n.sec : 'not yet'], ['Why it runs', n.why || (n.inRun ? '' : 'not picked this run')], ['Last result here', n.last ? n.last.result + ', ' + when(n.last.at) : 'none recorded'], ['Files it read last time', n.reads]].forEach(function (x) { f.appendChild(h('li', null, x[0] + ': ' + x[1])); });
    var l = $('d-links'); l.replaceChildren();
    view.links.forEach(function (x) {
      if (x.from !== n.id && x.to !== n.id) return;
      var other = x.from === n.id ? x.to : x.from;
      var li = h('li'), b = h('button', 'linkish', other); b.type = 'button'; b.addEventListener('click', function () { choose(other); });
      li.appendChild(document.createTextNode(x.kind === 'feeds' ? (x.to === n.id ? 'Feeds on ' : 'Feeds ') : 'Shares ' + x.files + ' files with '));
      li.appendChild(b); l.appendChild(li);
    });
    if (!l.children.length) l.appendChild(h('li', 'muted', 'No links: it stands alone.'));
  }

  // Populate the paged list of map entries.
  function drawRows() {
    var list = shown().nodes.slice().sort(function (a, b) { return (a.state === 'fail' ? 0 : a.state === 'running' ? 1 : 2) - (b.state === 'fail' ? 0 : b.state === 'running' ? 1 : 2) || (a.id < b.id ? -1 : 1); });
    var pages = Math.max(1, Math.ceil(list.length / PAGE)); at = Math.min(at, pages - 1);
    var body = $('rows'); body.replaceChildren();
    var deg = {}; view.links.forEach(function (l) { deg[l.from] = (deg[l.from] || 0) + 1; deg[l.to] = (deg[l.to] || 0) + 1; });
    list.slice(at * PAGE, at * PAGE + PAGE).forEach(function (n) {
      var tr = h('tr', 'pick' + (pick === n.id ? ' on' : ''));
      var stc = h('td'); var sw = h('span', 'lm-sw'); sw.style.background = st(n).c; stc.appendChild(sw); stc.appendChild(document.createTextNode(st(n).name));
      tr.appendChild(h('td', null, n.id)); tr.appendChild(stc);
      [n.sec != null ? n.sec : '', n.why, n.last ? n.last.result : '', deg[n.id] || 0].forEach(function (v) { tr.appendChild(h('td', null, v)); });
      tr.tabIndex = 0;
      tr.addEventListener('click', function () { choose(n.id); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') choose(n.id); });
      body.appendChild(tr);
    });
    if (!list.length) { var tr = h('tr'); var td = h('td', 'muted', 'Nothing matches.'); td.colSpan = 6; tr.appendChild(td); body.appendChild(tr); }
    $('page').textContent = 'Page ' + (at + 1) + ' of ' + pages;
    $('prev').disabled = at === 0; $('next').disabled = at >= pages - 1;
  }

  // Refresh the map summary above the graph.
  function drawTop() {
    var r = view.run, c = view.counts;
    $('run-title').replaceChildren();
    if (r && r.state === 'running') $('run-title').appendChild(h('span', 'live-dot'));
    $('run-title').appendChild(document.createTextNode(!r ? 'Last results on this machine' : r.state === 'running' ? 'Run going now' + (r.running ? ': ' + r.running : '') : 'Last run: ' + (r.result || 'ended')));
    $('run-note').textContent = r ? [r.kind && r.kind + ' run', r.branch && 'on ' + r.branch, r.commit, 'started ' + when(r.started), r.estimate ? 'about ' + r.estimate.minutes + ' min expected' : ''].filter(Boolean).join(', ') : 'No run has written its live file yet; states are each suite’s last result.';
    $('count').textContent = c.suites + ' suites';
    var k = $('kpis'); k.replaceChildren();
    [['Suites', c.suites], ['Running', c.running], ['Waiting', c.waiting], ['Passed', c.pass], ['Failed', c.fail], ['Kept', c.kept], ['Links', view.links.length]].forEach(function (x) { var li = h('li'); li.appendChild(h('b', null, x[1])); li.appendChild(h('span', 'small muted', x[0])); k.appendChild(li); });
    var lg = $('legend'); lg.replaceChildren();
    Object.keys(STATE).forEach(function (key) { var li = h('li'); var sw = h('span', 'lm-sw'); sw.style.background = STATE[key].c; li.appendChild(sw); li.appendChild(document.createTextNode(STATE[key].name)); lg.appendChild(li); });
    var a = h('li'); a.appendChild(h('span', 'lm-key feeds')); a.appendChild(document.createTextNode('Feeds on (arrow)')); lg.appendChild(a);
    var b = h('li'); b.appendChild(h('span', 'lm-key shares')); b.appendChild(document.createTextNode('Reads the same files')); lg.appendChild(b);
  }

  // Attach map actions to the page controls.
  function wire() {
    if (wired) return; wired = true;
    $('only').addEventListener('change', function () { at = 0; drawGraph(); drawRows(); });
    $('shares').addEventListener('change', function () { drawGraph(); });
    $('prev').addEventListener('click', function () { at--; drawRows(); });
    $('next').addEventListener('click', function () { at++; drawRows(); });
  }

  // Load the latest graph and refresh the view.
  function read() {
    clearTimeout(timer);
    return get('/api/logicmap').then(function (j) {
      if (j.status === 401 || j.status === 403) { status(''); $('signin').hidden = false; return; }
      if (j.status !== 200) { status('The map could not be read (' + j.status + ').'); return; }
      status('');
      view = j;
      if (!j.found) { $('none').hidden = false; $('map').hidden = true; return; }
      $('none').hidden = true; $('map').hidden = false;
      wire(); drawTop(); drawGraph(); drawDetail(); drawRows();
      if (j.run && j.run.state === 'running' && !document.hidden) timer = setTimeout(read, 2000);
    }).catch(function () { status('The map could not be read.'); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && view && view.run && view.run.state === 'running') read(); });
  read();
})();

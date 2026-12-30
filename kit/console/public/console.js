// Flow: Open a session and display queue progress, run details and timing trends.
// Works with: the console dashboard and run ledger.
// The Harness Console's page. Every value from the server is written with textContent, never as markup
// (LESSONS.md S-9). Every POST carries the console's header and JSON (the server refuses anything else).
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  // Labels explaining the run status indicators.
  var LIGHT_WORDS = { green: 'passed', red: 'failed', yellow: 'running', grey: 'not run' };
  // Namespace for drawing scalable chart elements.
  var SVGNS = 'http://www.w3.org/2000/svg';

  // Create an HTML element with the supplied content.
  function h(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = String(text);
    return el;
  }
  // Create a namespaced element for the chart.
  function s(tag, attrs) {
    var el = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  // Display feedback for the current operation.
  function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
  // Describe how recently an event occurred.
  function ago(iso) {
    var t = Date.parse(iso);
    if (!t) return '';
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    if (m < 48 * 60) return Math.round(m / 60) + ' h ago';
    return Math.round(m / 1440) + ' days ago';
  }
  // Format elapsed time for the dashboard.
  function dur(sec) {
    if (sec == null) return '';
    if (sec < 60) return sec + ' s';
    return Math.floor(sec / 60) + ' min ' + (sec % 60) + ' s';
  }
  // A light, drawn: a halo, the lamp and its shine, coloured by its class (currentColor), named for a screen reader.
  function lamp(light, label) {
    var word = label + ': ' + (LIGHT_WORDS[light] || light);
    var svg = s('svg', { viewBox: '0 0 20 20', width: 20, height: 20, class: 'lamp ' + (light || 'grey'), role: 'img', 'aria-label': word });
    var t = s('title');
    t.textContent = word;
    svg.appendChild(t);
    svg.appendChild(s('circle', { cx: 10, cy: 10, r: 9.5, class: 'lamp-halo' }));
    svg.appendChild(s('circle', { cx: 10, cy: 10, r: 6, class: 'lamp-core' }));
    svg.appendChild(s('circle', { cx: 8, cy: 8, r: 1.8, class: 'lamp-shine' }));
    return svg;
  }
  // Place a text label on the chart.
  function svgText(attrs, words) { var t = s('text', attrs); t.textContent = words; return t; }

  // Send a request to the console service.
  function api(method, url, body) {
    var o = { method: method, credentials: 'same-origin', headers: {} };
    if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.headers['X-Harness-Console'] = '1'; o.body = JSON.stringify(body); }
    return fetch(url, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); });
  }
  // Collect values from the current form.
  function formValues(form) {
    var out = {};
    Array.prototype.forEach.call(form.elements, function (el) { if (el.name) out[el.name] = el.value; });
    return out;
  }
  // Readable explanations for rejected requests.
  var REASONS = {
    'bad-setup-code': 'That setup code is not the one in the console\'s log.',
    'setup-code-expired': 'The setup code ran out. Restart the console for a new one.',
    'weak-password': 'The password needs ',
    'bad-name': 'A name is 3 to 40 letters, digits, dots, dashes or underscores.',
    'bad-code': 'That code is not the one the authenticator shows now.',
    'start-again': 'That took more than 10 minutes. Start again.',
    'sign-in-refused': 'The name, the password or the code is wrong.',
    'throttled': 'Too many tries. Wait 15 minutes.',
    'code': 'That code is not current, or was already used. Wait for the next one.',
    'too-many-keys': 'Ten keys is the most. Cancel one first.',
  };
  // Show feedback for the current operation.
  function say(j) { return (REASONS[j.reason] || 'It did not work (' + (j.reason || j.status) + ').') + (j.need ? j.need + '.' : ''); }

  // Activate the requested panel in the console.
  function show(which) {
    ['setup', 'signin', 'board'].forEach(function (id) { $(id).hidden = id !== which; });
    $('signout').hidden = which !== 'board';
  }

  // Begin setup or open the current session.
  function start() {
    api('GET', '/api/session').then(function (j) {
      if (j.project) $('project').textContent = '/ ' + j.project;
      if (j.damaged) { status('The console\'s book could not be read. Nothing is written until it is fixed. See the console\'s log.'); }
      if (!j.owner) { status(''); show('setup'); return; }
      if (!j.signedIn) { status(''); show('signin'); return; }
      $('who').textContent = j.name;
      show('board');
      load();
    }).catch(function () { status('The console did not answer.'); });
  }

  $('setup-a').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = formValues(e.target);
    api('POST', '/api/setup/start', v).then(function (j) {
      if (!j.ok) { status(say(j)); return; }
      status('');
      $('secret').textContent = j.secret.replace(/(.{4})/g, '$1 ').trim();
      $('uri').textContent = j.uri;
      $('setup-b').dataset.setup = v.setup;
      e.target.hidden = true;
      $('setup-b').hidden = false;
    });
  });
  $('setup-b').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = formValues(e.target);
    api('POST', '/api/setup/finish', { setup: e.target.dataset.setup, code: v.code }).then(function (j) {
      if (!j.ok) { status(say(j)); return; }
      start();
    });
  });
  $('signin-form').addEventListener('submit', function (e) {
    e.preventDefault();
    api('POST', '/api/signin', formValues(e.target)).then(function (j) {
      if (!j.ok) { status(say(j)); return; }
      e.target.reset();
      start();
    });
  });
  $('signout').addEventListener('click', function () { api('POST', '/api/signout', {}).then(start); });
  $('detail-close').addEventListener('click', function () { $('detail').hidden = true; });

  $('key-form').addEventListener('submit', function (e) {
    e.preventDefault();
    api('POST', '/api/keys', formValues(e.target)).then(function (j) {
      if (!j.ok) { status(say(j)); return; }
      status('');
      e.target.reset();
      var p = $('new-key');
      p.textContent = j.key;
      p.hidden = false;
      p.title = 'Shown once. Copy it into the CI secret HARNESS_KEY now.';
      load();
    });
  });

  // Withdraw access for the selected key.
  function revoke(id, name) {
    var code = window.prompt('Cancel the runner key "' + name + '"? Type the current authenticator code.');
    if (!code) return;
    api('POST', '/api/keys/revoke', { id: id, code: code }).then(function (j) { if (!j.ok) status(say(j)); load(); });
  }

  var keyTrash = false;
  ['keys-active', 'keys-trash'].forEach(function (id) { $(id).addEventListener('click', function () { keyTrash = id === 'keys-trash'; load(); }); });
  // Refresh the console with current run records.
  function load() {
    api('GET', '/api/board').then(function (j) {
      if (j.status === 401) { show('signin'); return; }
      if (!j.ok) { status('The board did not load (' + (j.reason || j.status) + ').'); return; }
      status('');
      draw(j);
    });
  }

  // A meter: its number, and when the number is a share, a ring that shows it (pct 0 to 100; null draws none).
  function ring(pct, tone) {
    var r = 26, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct));
    var svg = s('svg', { viewBox: '0 0 64 64', width: 64, height: 64, class: 'ring ' + (tone || 'good'), 'aria-hidden': 'true' });
    svg.appendChild(s('circle', { cx: 32, cy: 32, r: r, class: 'ring-track' }));
    svg.appendChild(s('circle', { cx: 32, cy: 32, r: r, class: 'ring-arc', 'stroke-dasharray': (c * v / 100).toFixed(1) + ' ' + c.toFixed(1), transform: 'rotate(-90 32 32)' }));
    svg.appendChild(svgText({ x: 32, y: 36.5, class: 'ring-text' }, Math.round(v) + '%'));
    return svg;
  }
  // Draw a usage indicator for the measured value.
  function meter(label, value, note, pct, tone) {
    var d = h('div', 'meter');
    var top = h('div', 'meter-top');
    top.appendChild(h('p', 'meter-value', value));
    if (pct != null) top.appendChild(ring(pct, tone));
    d.appendChild(top);
    d.appendChild(h('p', 'meter-label', label));
    if (note) d.appendChild(h('p', 'meter-note', note));
    return d;
  }

  // The line: the four stations as lights on one rail, each lit as the newest change stands there, with how many of
  // the last 20 changes are green at that station. The rail between two stations is lit once the change has passed
  // the first of them.
  var STAGES = [['ours', 'Our checks', 'Ours'], ['pr', 'Pull request gate', 'PR gate'], ['main', 'Default branch gate', 'Branch'], ['live', 'Live', 'Live']];
  // Display the progress of the merge queue.
  function drawLine(list) {
    var box = $('line');
    box.textContent = '';
    var recent = list.slice(0, 20), newest = list[0];
    var narrow = box.clientWidth > 0 && box.clientWidth < 480;
    var W = narrow ? 360 : 640, H = 104, x0 = narrow ? 44 : 70, step = (W - x0 * 2) / 3, y = 34;
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': newest ? 'The newest change at each of the four lights, and how many of the last ' + recent.length + ' changes are green at each' : 'The four lights, no change yet' });
    STAGES.forEach(function (k, i) {
      if (i < 3) {
        var lit = newest && newest.stages[k[0]].light === 'green';
        svg.appendChild(s('line', { x1: x0 + i * step + 14, x2: x0 + (i + 1) * step - 14, y1: y, y2: y, class: 'rail' + (lit ? ' lit' : '') }));
        svg.appendChild(s('line', { x1: x0 + i * step + 14, x2: x0 + (i + 1) * step - 14, y1: y + 6, y2: y + 6, class: 'rail' + (lit ? ' lit' : '') }));
      }
    });
    STAGES.forEach(function (k, i) {
      var light = newest ? newest.stages[k[0]].light : 'grey';
      var green = recent.filter(function (b) { return b.stages[k[0]].light === 'green'; }).length;
      var g = s('g', { class: 'station lamp ' + light, transform: 'translate(' + (x0 + i * step) + ' ' + (y + 3) + ')' });
      var t = s('title');
      t.textContent = k[1] + ': the newest change ' + (LIGHT_WORDS[light] || light) + '; ' + green + ' of the last ' + recent.length + ' green';
      g.appendChild(t);
      g.appendChild(s('circle', { r: 17, class: 'lamp-halo' }));
      g.appendChild(s('circle', { r: 11, class: 'lamp-core' }));
      g.appendChild(s('circle', { cx: -3.5, cy: -3.5, r: 3, class: 'lamp-shine' }));
      svg.appendChild(g);
      svg.appendChild(svgText({ x: x0 + i * step, y: y + 40, class: 'station-name' }, narrow ? k[2] : k[1]));
      svg.appendChild(svgText({ x: x0 + i * step, y: y + 58, class: 'station-count' }, recent.length ? (narrow ? green + '/' + recent.length : green + ' of ' + recent.length + ' green') : (narrow ? 'none' : 'no change yet')));
    });
    box.appendChild(svg);
  }

  // The Yardmaster: a green lantern while nothing red needs you, the red one and his whistle when something does.
  function drawYardmaster(needs) {
    var red = needs.filter(function (n) { return n.level === 'red'; });
    var img = $('yardmaster');
    var stop = red.length > 0;
    var src = stop ? '/manual/art/yardmaster-stop.webp' : '/manual/art/yardmaster-pass.webp';
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    img.alt = stop ? 'The Yardmaster holding up a red lantern: the line is stopped' : 'The Yardmaster waving a green lantern: the line is clear';
    img.width = stop ? 498 : 455;
    $('yardmaster-says').textContent = stop ? 'Stop. ' + red[0].title + (red.length > 1 ? ' (and ' + (red.length - 1) + ' more)' : '') + '.' : 'The line is clear.';
    $('yardmaster-says').className = stop ? 'stop' : 'clear';
  }

  // The slowest suites as bars against the slowest one, the name and its median beside each.
  function drawSlowest(list) {
    var box = $('slowest');
    box.textContent = '';
    if (!list.length) { box.appendChild(h('p', 'muted', 'No timed suite yet.')); return; }
    var W = 560, row = 30, lw = 180, max = Math.max.apply(null, list.map(function (x) { return x.median || 0; })) || 1;
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + (list.length * row + 4), role: 'img', 'aria-label': 'The slowest suites by median time a run' });
    list.forEach(function (x, i) {
      var y = i * row + 4, w = Math.max(3, ((x.median || 0) / max) * (W - lw - 96));
      var g = s('g');
      var t = s('title');
      t.textContent = x.s + ': ' + dur(x.median) + ' median over ' + x.runs + ' runs';
      g.appendChild(t);
      g.appendChild(svgText({ x: lw - 10, y: y + 15, class: 'bar-name' }, x.s.length > 22 ? x.s.slice(0, 21) + '...' : x.s));
      g.appendChild(s('rect', { x: lw, y: y + 3, width: w, height: 16, rx: 4, class: 'bar-slow' + (i === 0 ? ' top' : '') }));
      g.appendChild(svgText({ x: lw + w + 8, y: y + 15, class: 'bar-value' }, dur(x.median)));
      svg.appendChild(g);
    });
    box.appendChild(svg);
  }

  // The speed chart (LESSONS.md P-40): each run a dot at its minutes, its allowance a tick above it; red when outside.
  var MISS = { 'main-red': 'red on the default branch', flake: 'failed and passed on the same code', escape: 'green here, red at the gate',
    'runner-red': 'red on the own runner', unchecked: 'gate after a red precheck', 'no-precheck': 'no precheck', runner: 'green on the own runner', double: 'double green' };
  // Show timing trends for recorded suites.
  function drawSpeed(sp, lt) {
    var box = $('speed');
    box.textContent = '';
    var pts = sp.points || [];
    $('speed-sub').textContent = 'Each run\'s minutes against what its suites usually take there (allowance ' + sp.allowance.percent + '% and ' + sp.allowance.slack + ' minutes). A red dot is outside it: find its root cause (LESSONS.md P-40).';
    if (!pts.length) box.appendChild(h('p', 'muted', 'No timed run in the last 14 days.'));
    else {
      var W = 760, H = 200, L = 40, B = 24, max = Math.max.apply(null, pts.map(function (p) { return Math.max(p.minutes, p.allowed || 0); })) || 1;
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Run minutes for the last 14 days, against each run\'s allowance' });
      var x = function (i) { return L + (pts.length === 1 ? (W - L) / 2 : i * (W - L - 12) / (pts.length - 1)); };
      var y = function (m) { return H - B - (m / max) * (H - B - 12); };
      [0, 0.5, 1].forEach(function (f) { svg.appendChild(s('line', { x1: L, x2: W, y1: y(max * f), y2: y(max * f), class: 'grid-line' })); svg.appendChild(svgText({ x: L - 6, y: y(max * f) + 4, class: 'axis-text', 'text-anchor': 'end' }, Math.round(max * f) + 'm')); });
      pts.forEach(function (p, i) {
        var g = s('g'); var t = s('title');
        t.textContent = (p.pr ? '#' + p.pr + ' ' : '') + p.kind + ' on ' + p.place + ': ' + p.minutes + ' min' + (p.expected != null ? ', usual ' + p.expected + ', allowed ' + p.allowed : ', no usual time yet');
        g.appendChild(t);
        if (p.allowed != null) g.appendChild(s('line', { x1: x(i) - 5, x2: x(i) + 5, y1: y(p.allowed), y2: y(p.allowed), class: 'allow-tick' }));
        g.appendChild(s('circle', { cx: x(i), cy: y(p.minutes), r: 5, class: 'speed-dot' + (p.outside ? ' out' : p.result === 'fail' ? ' fail' : '') }));
        g.addEventListener('click', function () { openRun(p.run); });
        svg.appendChild(g);
      });
      box.appendChild(svg);
    }
    var out = $('speed-out'); out.textContent = '';
    (sp.outside || []).forEach(function (p) {
      var li = h('li', 'link'); li.appendChild(h('span', 'mono', (p.pr ? '#' + p.pr + ' ' : '') + p.kind));
      li.appendChild(h('span', 'muted', p.minutes + ' of ' + p.allowed + ' min' + (p.slow.length ? '; slower: ' + p.slow.map(function (x) { return x.s; }).join(', ') : '')));
      li.addEventListener('click', function () { openRun(p.run); }); out.appendChild(li);
    });
    var d = sp.double;
    $('double-num').textContent = d.percent == null ? 'Nothing to count yet' : d.percent + '% (' + d.green + ' of ' + d.counted + '; target ' + d.target + '%)';
    var dl = $('double'); dl.textContent = '';
    var misses = d.items.filter(function (x) { return x.kind !== 'double' && x.kind !== 'runner'; });
    if (!misses.length) dl.appendChild(h('li', 'muted', d.counted ? 'Every pull request this week was double green.' : 'Nothing to count yet.'));
    misses.forEach(function (x) {
      var li = h('li', 'link'); li.appendChild(h('span', 'mono', x.pr ? '#' + x.pr : 'default branch'));
      li.appendChild(h('span', 'muted', MISS[x.kind] + (x.failed.length ? ': ' + x.failed.join(', ') : '') + (x.open ? '' : ' (answered)')));
      li.addEventListener('click', function () { openRun(x.run); }); dl.appendChild(li);
    });
    var ll = $('let-through'); ll.textContent = '';
    if (!lt.length) ll.appendChild(h('li', 'muted', 'None. Good.'));
    lt.forEach(function (x) {
      var li = h('li', 'link'); li.appendChild(h('span', 'mono', x.s));
      li.appendChild(h('span', 'muted', '#' + x.pr + ', ' + (x.how === 'passed-here' ? 'passed here' : 'not run here') + (x.open ? '' : ' (answered)')));
      li.addEventListener('click', function () { openRun(x.run); }); ll.appendChild(li);
    });
  }

  // The Flow log (LESSONS.md P-42): each thing the harness found in its own flow, what it did and whether that held.
  var FLOW_KIND = { flaky: 'Flaky check', escape: 'Let through by the precheck', 'main-red': 'Default branch red', quiet: 'Run went quiet', machine: 'Machine fault' };
  var FLOW_STATE = { open: 'Open', tightened: 'Tightened', fixed: 'Fixed', reopened: 'Came back' };
  // Present recent changes in check reliability.
  function drawFlow(f) {
    var c = f.counts;
    var m = $('flow-meters'); m.textContent = '';
    m.appendChild(meter('Open', String(c.open), 'still being watched or fixed'));
    m.appendChild(meter('Fixed', String(c.fixed), 'cleared by the runs after it, 90 days'));
    m.appendChild(meter('Came back', String(c.reopened), 'a fix that did not hold'));
    m.appendChild(meter('This week', c.week.found + ' found', c.week.fixed + ' fixed'));
    var tb = $('flow').tBodies[0]; tb.textContent = '';
    if (!f.records.length) { var tr0 = h('tr'); var td0 = h('td', 'muted', 'Nothing found in the flow. Good.'); td0.colSpan = 5; tr0.appendChild(td0); tb.appendChild(tr0); }
    f.records.slice(0, 80).forEach(function (r) {
      var tr = h('tr');
      tr.appendChild(h('td', 'flow-state ' + r.state, FLOW_STATE[r.state] || r.state));
      var what = h('td', 'title');
      what.appendChild(h('b', null, FLOW_KIND[r.kind] || r.kind));
      if (r.suite) what.appendChild(h('span', 'mono block', r.suite));
      tr.appendChild(what);
      var did = h('td', 'small');
      r.actions.slice(-3).forEach(function (a) { did.appendChild(h('span', 'block', a.at.slice(0, 16).replace('T', ' ') + ' ' + a.did + ': ' + a.note)); });
      tr.appendChild(did);
      var b = r.before, a2 = r.after;
      tr.appendChild(h('td', 'small', b ? (b.percent == null ? 'no runs' : b.percent + '% of ' + b.runs) + ' / ' + (a2.percent == null ? 'no runs yet' : a2.percent + '% of ' + a2.runs) + (r.helped === true ? ' (helped)' : r.helped === false ? ' (did not help)' : '') : ''));
      tr.appendChild(h('td', 'small muted', ago(r.opened)));
      tb.appendChild(tr);
    });
  }

  // One run's time, suite by suite in the order they ran: where the minutes went, and which suite turned it red.
  function drawRunTime(r) {
    var box = $('detail-chart');
    box.textContent = '';
    var timed = r.suites.filter(function (x) { return x.sec; });
    var total = timed.reduce(function (n, x) { return n + x.sec; }, 0);
    if (!total) return;
    var W = 1000, H = 34, x = 0;
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + (H + 22), role: 'img', 'aria-label': 'This run\'s time, suite by suite in the order they ran' });
    timed.forEach(function (x0) {
      var w = (x0.sec / total) * W;
      var rect = s('rect', { x: x, y: 0, width: Math.max(w - 1, 1), height: H, class: 'seg ' + x0.r });
      var t = s('title');
      t.textContent = x0.s + ': ' + x0.r + ', ' + dur(x0.sec);
      rect.appendChild(t);
      svg.appendChild(rect);
      x += w;
    });
    [0, 0.25, 0.5, 0.75, 1].forEach(function (f) {
      svg.appendChild(svgText({ x: Math.min(W - 2, Math.max(2, f * W)), y: H + 16, class: 'tick' + (f === 0 ? ' start' : f === 1 ? ' end' : '') }, dur(Math.round(total * f))));
    });
    box.appendChild(svg);
    var kept = r.suites.length - timed.length;
    box.appendChild(h('p', 'small muted', timed.length + ' suites ran for ' + dur(total) + (kept ? '; ' + kept + ' kept a pass or did not run, so they took no time' : '') + '. Point at a block for its suite.'));
  }

  // Refresh the overview from the supplied records.
  function draw(j) {
    var st = j.stats;
    var green = j.builds.filter(function (b) { return b.light === 'green'; }).length;
    $('headline').textContent = j.builds.length ? green + ' of ' + j.builds.length + ' changes are green to the end of their line.' : 'No runs yet. Send the first one.';
    $('subline').textContent = 'Default branch: ' + j.branch + '. Read at ' + j.at.slice(0, 16).replace('T', ' ') + ' UTC.';
    drawLine(j.builds);
    drawYardmaster(j.needs);

    var needs = $('needs-list');
    needs.textContent = '';
    if (!j.needs.length) needs.appendChild(h('li', 'need ok', 'Nothing needs you. Every line is where it should be.'));
    j.needs.forEach(function (n) {
      var li = h('li', 'need ' + n.level);
      li.appendChild(h('b', null, n.title));
      li.appendChild(h('span', null, n.act));
      needs.appendChild(li);
    });

    var m = $('meters');
    m.textContent = '';
    m.appendChild(meter('Runs this week', String(st.week.runs), st.week.passRate == null ? 'no finished run' : st.week.passRate + '% passed', st.week.passRate, st.week.passRate != null && st.week.passRate < 80 ? 'warn' : 'good'));
    m.appendChild(meter('Minutes on our machines', String(st.week.ourMinutes), st.week.ourShare == null ? 'this week' : st.week.ourShare + '% of all check minutes', st.week.ourShare, 'good'));
    m.appendChild(meter('Minutes on the hosted CI', String(st.week.hostedMinutes), 'this week; ours at the hosted rate: about $' + st.week.ourMinutesAtHostedRate.toFixed(2) + ' (estimate)', st.week.ourShare == null ? null : 100 - st.week.ourShare, 'cost'));
    m.appendChild(meter('Reds caught before CI', String(st.caught), 'our own failed checks, 30 days'));
    m.appendChild(meter('Passes kept', String(st.kept.passes), 'about ' + st.kept.minutes + ' suite minutes not run again, 30 days'));
    m.appendChild(meter('Median run', st.median == null ? 'none' : dur(st.median), 'finished runs, 30 days'));

    drawPlaces(st.week, st.hostedPerMinute);
    drawDays(st.days);

    var tb = $('builds').tBodies[0];
    tb.textContent = '';
    j.builds.slice(0, 60).forEach(function (b) {
      var tr = h('tr');
      var c = h('td', 'title');
      c.appendChild(h('b', null, b.pr ? '#' + b.pr + ' ' : ''));
      c.appendChild(document.createTextNode(b.title));
      c.appendChild(h('span', 'small muted block', (b.branch || '') + ' ' + b.commit.slice(0, 7)));
      tr.appendChild(c);
      [['ours', 'Our checks'], ['pr', 'Pull request gate'], ['main', 'Default branch gate'], ['live', 'Live']].forEach(function (k) {
        var td = h('td', 'lampcell');
        var st0 = b.stages[k[0]];
        td.appendChild(lamp(st0.light, k[1]));
        if (st0.run) { td.classList.add('link'); td.addEventListener('click', function () { openRun(st0.run); }); }
        tr.appendChild(td);
      });
      tr.appendChild(h('td', 'small muted', ago(b.at)));
      tb.appendChild(tr);
    });

    drawSlowest(st.slowest);
    if (j.speed) drawSpeed(j.speed, j.letThrough || []);
    if (j.flow) drawFlow(j.flow);
    var fl = $('flaky');
    fl.textContent = '';
    if (!st.flaky.length) fl.appendChild(h('li', 'muted', 'None. Good.'));
    st.flaky.forEach(function (x) { var li = h('li'); li.appendChild(h('span', 'mono', x.s)); li.appendChild(h('span', 'muted', x.trees + ' code version(s)')); fl.appendChild(li); });

    var rb = $('runs').tBodies[0];
    rb.textContent = '';
    j.runs.slice(0, 120).forEach(function (r) {
      var tr = h('tr', 'link');
      var light = r.result === 'pass' ? 'green' : r.result === 'fail' ? 'red' : r.result === 'running' ? 'yellow' : 'grey';
      var td = h('td');
      td.appendChild(lamp(light, 'This run'));
      td.appendChild(h('span', 'small', ' ' + r.result));
      tr.appendChild(td);
      tr.appendChild(h('td', null, r.kind === 'gate' ? 'gate' : 'our check'));
      tr.appendChild(h('td', null, r.place));
      tr.appendChild(h('td', 'small', (r.git.pr ? '#' + r.git.pr + ' ' : '') + r.git.branch));
      tr.appendChild(h('td', 'small', r.counts.pass + ' passed, ' + r.counts.kept + ' kept, ' + r.counts.fail + ' failed' + (r.counts.skip ? ', ' + r.counts.skip + ' not run' : '')));
      tr.appendChild(h('td', 'small', dur(r.seconds)));
      tr.appendChild(h('td', 'small muted', ago(r.started)));
      tr.addEventListener('click', function () { openRun(r.id); });
      rb.appendChild(tr);
    });

    var kb = $('keys').tBodies[0];
    kb.textContent = '';
    $('keys-active').setAttribute('aria-pressed', String(!keyTrash));
    $('keys-trash').setAttribute('aria-pressed', String(keyTrash));
    j.keys.filter(function (k) { return Boolean(k.revokedAt) === keyTrash; }).sort(function (a, b) { return Date.parse(keyTrash ? b.revokedAt : b.at) - Date.parse(keyTrash ? a.revokedAt : a.at); }).forEach(function (k) {
      var tr = h('tr', k.revokedAt ? 'muted' : '');
      tr.appendChild(h('td', null, k.name));
      tr.appendChild(h('td', 'small', k.at.slice(0, 10)));
      tr.appendChild(h('td', 'small', k.lastAt ? ago(k.lastAt) : 'never'));
      tr.appendChild(h('td', 'small', String(k.runs)));
      var td = h('td');
      if (k.revokedAt) td.textContent = 'cancelled ' + k.revokedAt.slice(0, 10);
      else { var b = h('button', 'ghost small', 'Cancel'); b.type = 'button'; b.addEventListener('click', function () { revoke(k.id, k.name); }); td.appendChild(b); }
      tr.appendChild(td);
      kb.appendChild(tr);
    });

    $('mapline').textContent = j.map ? 'The gate\'s newest read map: ' + j.map.suites + ' suites, ' + j.map.keys + ' files and folders, sent ' + ago(j.map.at) + '. A fresh machine\'s precheck picks suites with it.' : 'No read map yet: the gate sends one at the end of its first run with a runner key.';
    var dl = $('deploys');
    dl.textContent = '';
    if (!j.deploys.length) dl.appendChild(h('li', 'muted', 'No deploy reported yet. The host\'s deploy step runs: node harness/bin/send-run.mjs --deploy <commit>'));
    j.deploys.forEach(function (d) { dl.appendChild(h('li', 'mono small', d.commit.slice(0, 7) + '  ' + d.at.slice(0, 16).replace('T', ' ') + 'Z  ' + (d.host || ''))); });
  }

  // Display names of the execution locations.
  var PLACE_WORDS = { local: 'Our own machines', cloud: 'Cloud sessions', 'own-runner': 'Our own runner', hosted: 'Hosted CI (billed)' };
  // Compare usage across execution environments.
  function drawPlaces(week, rate) {
    var box = $('places');
    var list = $('place-list');
    box.textContent = '';
    list.textContent = '';
    var rows = week.byPlace || [];
    var total = rows.reduce(function (n, r) { return n + r.minutes; }, 0);
    var W = 700, H = 26;
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'This week\'s check minutes split by place' });
    if (!total) svg.appendChild(s('rect', { x: 0, y: 0, width: W, height: H, rx: 8, class: 'bar-none' }));
    var x = 0;
    rows.forEach(function (r) {
      if (!r.minutes) return;
      var w = (r.minutes / total) * W;
      var rect = s('rect', { x: x, y: 0, width: Math.max(w, 2), height: H, class: 'bar-' + r.place });
      var t = s('title');
      t.textContent = (PLACE_WORDS[r.place] || r.place) + ': ' + r.minutes + ' min, ' + r.runs + ' runs';
      rect.appendChild(t);
      svg.appendChild(rect);
      x += w;
    });
    box.appendChild(svg);
    rows.forEach(function (r) {
      var li = h('li');
      li.appendChild(h('i', 'swatch ' + r.place));
      li.appendChild(h('b', null, PLACE_WORDS[r.place] || r.place));
      var share = total ? Math.round((r.minutes / total) * 1000) / 10 + '%' : '0%';
      var cost = r.place === 'hosted' ? ', about $' + (week.hostedCost || 0).toFixed(2) + ' (estimate at $' + rate + ' a minute)' : '';
      li.appendChild(h('span', 'muted', r.minutes + ' min in ' + r.runs + ' runs, ' + share + cost));
      list.appendChild(li);
    });
  }

  // Group and display recorded work by day.
  function drawDays(days) {
    var box = $('days');
    box.textContent = '';
    var W = 700, H = 180, pad = 28, bw = (W - pad * 2) / days.length;
    var max = Math.max(1, Math.max.apply(null, days.map(function (d) { return d.ourMinutes + d.hostedMinutes; })));
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + (H + 30), role: 'img', 'aria-label': 'Check minutes per day for the last 14 days, our machines and the hosted CI' });
    svg.appendChild(s('line', { x1: pad, x2: W - pad, y1: H, y2: H, class: 'axis' }));
    days.forEach(function (d, i) {
      var x = pad + i * bw + bw * 0.18, w = bw * 0.64;
      var ho = (d.ourMinutes / max) * (H - 20), hh = (d.hostedMinutes / max) * (H - 20);
      var g = s('g');
      var t = s('title');
      t.textContent = d.day + ': ' + d.ourMinutes + ' min ours, ' + d.hostedMinutes + ' min hosted, ' + d.runs + ' runs (' + d.pass + ' passed, ' + d.fail + ' failed)';
      g.appendChild(t);
      if (ho > 0) g.appendChild(s('rect', { x: x, y: H - ho, width: w, height: ho, class: 'bar-ours', rx: 2 }));
      if (hh > 0) g.appendChild(s('rect', { x: x, y: H - ho - hh - (ho > 0 ? 2 : 0), width: w, height: hh, class: 'bar-hosted', rx: 2 }));
      if (i % 2 === 0 || i === days.length - 1) { var lab = s('text', { x: x + w / 2, y: H + 18, class: 'tick' }); lab.textContent = d.day.slice(5); g.appendChild(lab); }
      svg.appendChild(g);
    });
    var top = s('text', { x: pad, y: 12, class: 'tick start' });
    top.textContent = max + ' min';
    svg.appendChild(top);
    box.appendChild(svg);
    var leg = h('p', 'small chart-legend');
    var a = h('span'); a.appendChild(h('i', 'swatch ours')); a.appendChild(document.createTextNode('Our machines'));
    var b = h('span'); b.appendChild(h('i', 'swatch hosted')); b.appendChild(document.createTextNode('Hosted CI'));
    leg.appendChild(a); leg.appendChild(b);
    box.appendChild(leg);
  }

  // Show the details of the selected run.
  function openRun(id) {
    api('GET', '/api/run?id=' + encodeURIComponent(id)).then(function (j) {
      if (!j.ok) return;
      var r = j.run;
      $('detail-title').textContent = (r.kind === 'gate' ? 'Gate run' : 'Our check') + ': ' + r.result;
      $('detail-meta').textContent = r.place + ', ' + (r.where.machine || '') + ' ' + (r.where.os || '') + ', Node ' + (r.where.node || '?') + '. ' + (r.git.branch || '') + ' ' + r.git.commit.slice(0, 7) + ' ' + (r.git.subject || '') + '. ' + (r.why || '');
      drawRunTime(r);
      var box = $('detail-suites');
      box.textContent = '';
      r.suites.forEach(function (x) {
        var row = h('div', 'suite ' + x.r);
        row.appendChild(h('span', 'mono', x.s));
        row.appendChild(h('span', 'small', x.r + (x.sec != null ? ', ' + dur(x.sec) : '')));
        if (x.tail) { var pre = h('pre', 'tail', x.tail.join('\n')); row.appendChild(pre); }
        box.appendChild(row);
      });
      $('detail').hidden = false;
      $('detail').scrollIntoView({ behavior: 'smooth' });
    });
  }

  start();
  setInterval(function () { if (!$('board').hidden && document.visibilityState === 'visible') load(); }, 60000);
})();

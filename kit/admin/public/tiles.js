// Flow: Choose the appropriate dashboard view and render the latest service data.
// Works with: the administrative dashboard and project state.
// The Security, Server health, Page errors, Kit and AI roles pages: one script, the page's body names its tile.
// Every value from
// the server is written with textContent, never as markup (LESSONS.md S-9). The page policy allows only this origin.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  // Create an HTML element with the supplied content.
  function h(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = String(text);
    return el;
  }
  // Append the supplied elements to their parent.
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  // Display feedback for the current operation.
  function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
  // Format a timestamp for local display.
  function when(iso) { return iso ? new Date(iso).toLocaleString() : 'never'; }
  // Format a ratio for percentage display.
  function pct(x) { return x == null ? 'not measured' : (Math.floor(x * 10000) / 100) + '%'; }
  // Format a byte count using readable units.
  function bytes(n) { if (n == null) return 'not read'; var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (Math.round(n * 10) / 10) + ' ' + u[i]; }
  // Fetch the requested data for this view.
  function get(url) { return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.http = r.status; return j; }); }); }
  // Submit the request and read the server response.
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Harness-Console': '1' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.http = r.status; return j; }); });
  }
  // Show a status indicator with its label.
  function light(word, cls) { var l = $('light'); l.textContent = word; l.className = 'pill light-' + cls; }
  var tile = document.body.getAttribute('data-tile');
  var API = { security: '/api/admin/security', health: '/api/admin/health', errors: '/api/admin/errors', kit: '/api/admin/kit', ai: '/api/admin/ai', reactor: '/api/admin/reactor', amazing3d: '/api/admin/amazing3d' };

  // ---- Security -----------------------------------------------------------------------------------------------------
  var WORD = { green: 'Green', incomplete: 'Incomplete', yellow: 'Yellow', stop: 'Stop', red: 'Red', grey: 'No audit yet' };
  var CLS = { green: 'ok', incomplete: 'wait', yellow: 'wait', stop: 'bad', red: 'bad', grey: 'wait' };
  // Summarize the latest security checks for staff.
  function security(v) {
    var b = $('body');
    light(WORD[v.status] || v.status, CLS[v.status] || 'wait');
    var top = h('div', 'card');
    var latest = v.latest;
    add(top, h('h2', null, latest ? 'Last audit ' + when(latest.at) + (latest.why === 'manual' ? ', asked by ' + latest.by : ', the monthly one') : 'No audit yet'));
    if (latest) add(top, h('p', null, latest.counts.critical + ' critical, ' + latest.counts.serious + ' serious, ' + latest.counts.warning + ' warning, ' + latest.counts.passed + ' passed, ' + latest.counts.unread + ' not read.'));
    if (v.stale) add(top, h('p', 'warnline', 'The last audit is over ' + v.staleDays + ' days old: its evidence is no pass. Run it now.'));
    if (v.damaged) add(top, h('p', 'warnline', 'The audit\'s book could not be read: nothing is written until it is fixed or moved (see the manual).'));
    add(top, h('p', 'small muted', Date.parse(v.nextMonthly) <= Date.now() + 60000 ? 'This month\'s audit is due: it runs within the hour while the Admin is running.' : 'The next monthly audit: ' + when(v.nextMonthly) + '.'));
    var run = h('button', null, v.running ? 'Running...' : 'Run now');
    run.disabled = !!v.running || !!v.runFrom;
    if (v.runFrom) add(top, h('p', 'small muted', 'Run now opens again at ' + when(v.runFrom) + '.'));
    run.addEventListener('click', function () {
      run.disabled = true; run.textContent = 'Running...'; status('Running the audit: it asks the site and the internet, so it takes up to a minute.');
      post('/api/admin/security/run').then(function (j) { if (!j.ok) { status('Not run: ' + (j.reason || j.http)); load(); return; } status(''); draw(j); });
    });
    add(top, run);
    add(b, top);
    if (latest) {
      var byId = {};
      latest.results.forEach(function (r) { byId[r.id] = r; });
      v.catalog.groups.forEach(function (g) {
        var sec = add(h('section', 'card'), h('h2', null, g.name), h('p', 'small muted', g.about));
        v.catalog.checks.filter(function (c) { return c.group === g.id; }).forEach(function (c) {
          var r = byId[c.id] || {};
          var state = r.ok === true ? 'pass' : r.ok === false ? 'fail' : (r.last && r.last.ok === false ? 'still failing' : 'not read');
          var row = h('details', 'check ' + (r.ok === true ? 'ok' : r.ok === false || (r.last && r.last.ok === false) ? 'bad' : 'wait'));
          var sum = h('summary');
          add(sum, h('span', 'pill', state), document.createTextNode(' ' + c.name + ' '), h('span', 'small muted', r.level || c.level));
          add(row, sum, h('p', null, r.detail || ''));
          if (r.last) add(row, h('p', 'small muted', 'Last read ' + when(r.last.at) + ': ' + r.last.detail));
          if (r.ok !== true) add(row, h('p', null, 'To fix: ' + c.fix));
          add(row, h('p', 'small muted', 'Protects ' + c.cia.join(', ') + '; impact ' + c.impact + '; ISO/IEC 27001 ' + c.iso.map(function (x) { return x.id + ' ' + x.name; }).join(', ') + (c.owasp ? '; OWASP ' + c.owasp.id + ' ' + c.owasp.name : '') + '.'));
          add(sec, row);
        });
        add(b, sec);
      });
      if (!latest.reviewed) {
        var rv = add(h('form', 'card'), h('h2', null, 'Mark this audit reviewed'));
        var note = h('textarea'); note.maxLength = 300; note.placeholder = 'What you will do about it (optional)';
        var lab = add(h('label', null, 'Note '), note);
        add(rv, lab, h('button', null, 'Reviewed'));
        rv.addEventListener('submit', function (e) { e.preventDefault(); post('/api/admin/security/review', { id: latest.id, note: note.value }).then(function (j) { if (!j.ok) status('Not saved: ' + (j.reason || j.http)); else draw(j); }); });
        add(b, rv);
      } else add(b, h('p', 'small muted', 'Reviewed by ' + latest.reviewed.by + ' ' + when(latest.reviewed.at) + (latest.reviewed.note ? ': ' + latest.reviewed.note : '.')));
    }
    var log = add(h('section', 'card'), h('h2', null, 'The log'));
    var t = h('table', 'agents');
    add(t, add(h('tr'), h('th', null, 'When'), h('th', null, 'Status'), h('th', null, 'Why'), h('th', null, 'Reviewed')));
    v.log.slice(0, 24).forEach(function (a) { add(t, add(h('tr'), h('td', null, when(a.at)), h('td', null, (WORD[a.status] || a.status) + (a.complete ? '' : ', not every check read')), h('td', null, a.why === 'manual' ? 'asked by ' + a.by : 'monthly'), h('td', null, a.reviewed ? 'yes' : 'not yet'))); });
    add(log, v.log.length ? t : h('p', 'muted', 'No audit yet.'));
    add(b, log);
  }

  // ---- Server health ------------------------------------------------------------------------------------------------
  // Present service health and recent interruptions.
  function health(v) {
    var b = $('body');
    if (!v.url) { light('Not set up', 'wait'); add(b, add(h('div', 'card warn'), h('h2', null, 'No site to watch yet'), h('p', null, 'Put your live site\'s address in admin.tiles.json, "site": { "url": "https://...", "health": "/health" }, then restart the Admin (the setup page\'s Project step does it for you).'))); }
    else {
      light(v.now.up === true ? 'Up' : v.now.up === false ? 'Down' : 'Waiting for the first probe', v.now.up === true ? 'ok' : v.now.up === false ? 'bad' : 'wait');
      var c = add(h('div', 'card'), h('h2', null, v.url), h('p', null, v.now.up === null ? 'The first probe runs a few seconds after the Admin starts.' : (v.now.up ? 'Up' : 'Down') + ' since ' + when(v.now.since) + (v.now.last && v.now.last.up ? ', last answer in ' + v.now.last.ms + ' ms.' : v.now.last ? ': ' + v.now.last.why + '.' : '.')));
      add(c, h('p', null, 'Up the last day ' + pct(v.uptime.day) + ', the last week ' + pct(v.uptime.week) + ', the last 30 days ' + pct(v.uptime.month) + '.'));
      if (!v.on) add(c, h('p', 'small muted', 'Probing is off in this Admin.'));
      add(b, c);
      var days = add(h('section', 'card'), h('h2', null, 'The last 30 days'));
      var strip = h('div', 'days');
      v.days.forEach(function (d) {
        var cell = h('span', 'day ' + (d.share == null ? 'none' : d.share >= 0.999 ? 'ok' : d.share >= 0.99 ? 'wait' : 'bad'));
        cell.title = d.day + ': ' + (d.share == null ? 'not measured' : pct(d.share) + ' up, about ' + d.avgMs + ' ms, slowest ' + d.maxMs + ' ms');
        add(strip, cell);
      });
      add(days, strip, h('p', 'small muted', 'Each square is a day (UTC); hold or hover for its numbers. Grey: the Admin was not measuring.'));
      add(b, days);
      var downs = add(h('section', 'card'), h('h2', null, 'Outages'));
      if (!v.downs.length) add(downs, h('p', 'muted', 'None seen.'));
      v.downs.forEach(function (d) { add(downs, h('p', null, when(d.from) + ' to ' + (d.to ? when(d.to) : 'now') + ': ' + d.why)); });
      add(b, downs);
    }
    var sm = add(h('section', 'card'), h('h2', null, 'Smoke tests after each deploy'));
    if (!v.smokes.length) add(sm, h('p', 'muted', 'None yet. One runs a minute after a runner reports a deploy (harness/HARNESS.md, the console\'s deploys).'));
    v.smokes.slice(0, 20).forEach(function (s) { add(sm, h('p', s.ok ? null : 'warnline', s.commit.slice(0, 7) + ', ' + when(s.at) + ': ' + (s.ok ? 'passed' : 'FAILED') + '. ' + s.detail)); });
    add(b, sm);
    var m = v.machine;
    var mc = add(h('section', 'card'), h('h2', null, 'This machine (where the Admin runs)'));
    add(mc, h('p', null, 'Memory: ' + bytes(m.total - m.free) + ' used of ' + bytes(m.total) + '; the Admin itself ' + bytes(m.adminRss) + '.'));
    add(mc, h('p', null, 'CPU: ' + m.cores + ' cores' + (m.load ? ', load ' + m.load.join(' / ') + ' (1, 5, 15 minutes)' : '') + '.'));
    add(mc, h('p', null, 'Disk with the Admin\'s books: ' + (m.disk ? bytes(m.disk.free) + ' free of ' + bytes(m.disk.total) : 'not read here') + '.'));
    add(mc, h('p', 'small muted', 'Node ' + m.node + ' on ' + m.platform + '; the Admin has run ' + Math.round(m.adminUp / 60) + ' minutes.'));
    add(b, mc, add(h('section', 'card'), h('h2', null, 'Backups'), h('p', null, v.backups.why)));
  }

  // ---- Page errors --------------------------------------------------------------------------------------------------
  // Summarize groups of reported application errors.
  function errors(v) {
    var b = $('body');
    light(v.open ? v.open + ' open' : 'None open', v.open ? 'wait' : 'ok');
    var setup = add(h('details', 'card' + (v.from.length ? '' : ' warn')), h('summary', null, v.from.length ? 'Reports are taken from ' + v.from.join(', ') : 'Not set up: no site may send reports yet'));
    add(setup, h('p', null, 'Copy /report-errors.js from this Admin into your site, and load it first in each page\'s head:'));
    add(setup, h('pre', 'mono', '<script src="/report-errors.js" data-to="' + location.origin + '"></script>'));
    add(setup, h('p', null, 'List your site in admin.tiles.json "site.errorsFrom" (or "site.url"), and allow ' + location.origin + ' in your page policy\'s connect-src. This Admin must be reachable from your users\' browsers for reports to arrive.'));
    var dl = h('a', 'button', 'Download report-errors.js'); dl.href = '/report-errors.js'; dl.setAttribute('download', 'report-errors.js');
    add(setup, dl);
    add(b, setup);
    var list = add(h('section', null), h('h2', null, 'Groups'));
    if (!v.groups.length) add(list, h('p', 'muted', 'Nothing reported in the last ' + v.keepDays + ' days.'));
    v.groups.forEach(function (g) {
      var c = h('article', 'item' + (g.status === 'fixed' ? '' : ' t2'));
      add(c, add(h('div', 'meta'), h('span', 'pill', g.status), h('span', 'pill', g.kind), h('span', null, g.count + ' in all, ' + g.week + ' this week, ' + g.today + ' today'), h('span', null, 'last ' + when(g.last))));
      add(c, h('h3', null, g.message), h('p', 'mono small', g.file + ':' + g.line + ':' + g.col));
      var more = add(h('details'), h('summary', null, 'Pages, browsers and the stack'));
      add(more, h('p', 'small', 'Pages: ' + g.pages.map(function (x) { return x.name + ' (' + x.n + ')'; }).join(', ')));
      add(more, h('p', 'small', 'Browsers: ' + g.browsers.map(function (x) { return x.name + ' (' + x.n + ')'; }).join(', ')));
      if (g.stack.length) add(more, h('pre', 'mono small', g.stack.join('\n')));
      add(c, more);
      if (g.status !== 'fixed') {
        var fix = h('button', 'small ghost', 'Mark fixed');
        fix.addEventListener('click', function () { post('/api/admin/errors/fixed', { key: g.key }).then(function (j) { if (!j.ok) status('Not saved: ' + (j.reason || j.http)); else draw(j); }); });
        add(c, fix);
      }
      add(list, c);
    });
    add(b, list);
  }

  // ---- Kit ----------------------------------------------------------------------------------------------------------
  // Display the installed harness version and status.
  function kit(v) {
    var b = $('body');
    light(v.version ? 'Version ' + v.version : 'Version not known', v.version ? 'ok' : 'wait');
    add(b, add(h('div', 'card'), h('h2', null, v.version ? 'Harness Kit ' + v.version + (v.date ? ', ' + v.date : '') : 'The installed version could not be read'),
      h('p', null, 'To upgrade, follow ' + v.upgrade + ' (an AI agent can follow it step by step). The Admin\'s manual is ' + v.manual + '.')));
    v.entries.forEach(function (e, i) {
      var d = add(h('details', 'card'), h('summary', null, e.version + ', ' + e.date + (i === 0 ? ' (installed)' : '')));
      if (i === 0) d.open = true;
      var ul = h('ul'); e.changed.forEach(function (x) { add(ul, h('li', null, x)); });
      add(d, h('h3', null, 'What changed'), ul);
      var bh = h('ul'); e.byHand.forEach(function (x) { add(bh, h('li', null, x)); });
      add(d, h('h3', null, 'By hand'), e.byHand.length ? bh : h('p', 'muted', 'Nothing.'));
      add(b, d);
    });
  }

  // ---- AI roles -----------------------------------------------------------------------------------------------------
  // Show the current model and role settings.
  function ai(v) {
    var b = $('body');
    var ready = v.found && !v.problems.length && v.roles.every(function (r) { return r.provider && r.keySet; });
    light(!v.found ? 'Not set up' : ready ? 'Ready' : 'Needs a look', ready ? 'ok' : 'wait');
    var top = add(h('div', 'card'), h('h2', null, v.found ? 'Who does what' : v.file + ' is not there yet'));
    if (!v.found) add(top, h('p', null, 'Make it on the setup page (npm run harness:setup, the AI roles step) or by hand: ' + v.guide + ' has the file.'));
    if (v.all) add(top, h('p', null, 'One provider for every role unless a role names its own: ' + v.all + '.'));
    v.problems.forEach(function (p) { add(top, h('p', 'warnline', p)); });
    var t = h('table', 'agents'); var hr = h('tr'); ['Role', 'Provider', 'Model', 'Key variable', 'Key on this machine'].forEach(function (x) { add(hr, h('th', null, x)); }); add(t, hr);
    v.roles.forEach(function (r) {
      var tr = h('tr');
      add(tr, add(h('td'), h('b', null, r.name), h('div', 'small muted roleline', r.line)), h('td', null, r.provider || 'none named'), h('td', 'mono small', r.model || ''), h('td', 'mono small', r.keyEnv || ''),
        h('td', r.keySet ? null : 'warnline', r.provider ? (r.keySet ? 'set' : 'not set') : ''));
      add(t, tr);
    });
    add(top, t, h('p', 'small muted', 'Keys live only in environment variables, never in ' + v.file + ', a page or a log. "Not set" here is about the machine the Admin runs on; the runner and your agents each need the variable where they run. Check from a terminal with: npm run harness:ai -- check --live'));
    add(b, top);
    var u = add(h('div', 'card'), h('h2', null, 'Tokens this month (' + v.usage.month + ')'));
    if (!v.usage.rows.length) add(u, h('p', 'muted', 'No asks through npm run harness:ai this month.'));
    else {
      var ut = h('table', 'agents'); var uh = h('tr'); ['Role', 'Provider', 'Model', 'Asks', 'Tokens in', 'Tokens out'].forEach(function (x) { add(uh, h('th', null, x)); }); add(ut, uh);
      v.usage.rows.forEach(function (r) { add(ut, add(h('tr'), h('td', null, r.role), h('td', null, r.provider), h('td', 'mono small', r.model), h('td', null, r.asks), h('td', null, r.in), h('td', null, r.out))); });
      add(u, ut, h('p', 'small muted', 'Token counts only, never the prompts or answers. Prices change, so the cost is your provider\'s bill.'));
    }
    add(b, u);
  }

  // ---- Reactor (Reactive Harness Engineering, harness/REACTOR.md) -------------------------------------------------
  function reactor(v) {
    var ok = v.found && !v.problems.length;
    light(ok ? 'Tables sound' : (v.found ? 'Fix the tables' : 'No tables yet'), ok ? 'ok' : (v.found ? 'bad' : 'wait'));
    var top = add($('body'), h('section', 'card'));
    add(top, h('h2', null, 'Driving statements'));
    if (!v.drive.length) add(top, h('p', 'muted', 'None yet. Add what you want the line to push toward to "drive" in ' + v.file + '.'));
    v.drive.forEach(function (d) { add(top, h('p', null, d.says + ' (' + d.by + (d.measure ? '; measured by ' + d.measure : '') + ')')); });
    v.problems.forEach(function (p) { add(top, h('p', 'warnline', p)); });
    add(top, h('p', 'small muted', 'Start tables: ' + (v.start.join(', ') || 'none') + '. Run it on a change from a terminal: npm run harness:reactor -- next --tables ' + v.file + ' --why. Read ' + v.guide + ' and ' + v.channels + '.'));
    v.tables.forEach(function (t) {
      var c = add($('body'), h('section', 'card'));
      add(c, h('h2', null, t.name + ' (' + t.hit + ')'));
      var tb = h('table', 'agents'); var hr = h('tr'); ['Row', 'Rule', 'When', 'Then', 'Says'].forEach(function (x) { add(hr, h('th', null, x)); }); add(tb, hr);
      t.rows.forEach(function (r) { add(tb, add(h('tr', r.kind === 'ASK' ? 'warnline' : null), h('td', 'mono small', r.id), h('td', 'mono small', r.rule), h('td', 'mono small', r.when), h('td', null, r.kind === 'ASK' ? 'ASK (a person decides)' : r.kind), h('td', null, r.text))); });
      add(c, tb);
      if (t.otherwise) add(c, h('p', 'small muted', 'Otherwise: ' + t.otherwise.kind + ', ' + t.otherwise.text));
    });
  }

  // ---- Amazing3D (harness/amazing3d/README.md) ------------------------------------------------------------------
  var a3dQuery = { q: '', kind: '', area: '' };
  // Present the status of the design studio.
  function amazing3d(v) {
    light(v.count + ' rules', 'ok');
    var top = add($('body'), h('section', 'card'));
    add(top, h('p', 'small muted', 'Rules from the Character Rig Kit at ' + v.source.rigKit.commit + ' (' + v.source.rigKit.copied + '); engine ' + v.source.engine.name + ' on ' + v.source.engine.upstream + '. Read ' + v.guide + '.'));
    var f = h('form', 'row');
    var q = h('input'); q.type = 'search'; q.placeholder = 'Words: arm shoulder, eyes, walk'; q.value = a3dQuery.q; q.setAttribute('aria-label', 'Search words');
    // Build a selector for the available choices.
    function sel(name, list) { var s = h('select'); s.setAttribute('aria-label', name); add(s, h('option', null, 'Any ' + name)).value = ''; list.forEach(function (x) { var o = add(s, h('option', null, x)); o.value = x; }); return s; }
    var kind = sel('kind', v.lists.kinds); kind.value = a3dQuery.kind;
    var area = sel('area', v.lists.areas); area.value = a3dQuery.area;
    var go = h('button', null, 'Search'); go.type = 'submit';
    add(f, q, kind, area, go); add(top, f);
    f.addEventListener('submit', function (e) {
      e.preventDefault(); a3dQuery = { q: q.value, kind: kind.value, area: area.value };
      var u = new URLSearchParams(); Object.keys(a3dQuery).forEach(function (k) { if (a3dQuery[k]) u.set(k, a3dQuery[k]); });
      get(API.amazing3d + '?' + u.toString()).then(function (j) { if (!j.ok) { status('Not searched: ' + (j.reason || j.http)); return; } status(''); draw(j); });
    });
    add(top, h('p', 'small', v.hits.length + ' shown' + (v.hits.length >= 100 ? ' (the first 100)' : '')));
    var tb = h('table', 'agents'); var hr = h('tr'); ['Rule', 'Says', 'Area', 'Held by'].forEach(function (x) { add(hr, h('th', null, x)); }); add(tb, hr);
    v.hits.forEach(function (r) { add(tb, add(h('tr'), h('td', 'mono small', r.id), h('td', null, r.title), h('td', 'small', r.area), h('td', 'small muted', r.held))); });
    add(top, tb);
    var au = add($('body'), h('section', 'card'));
    add(au, h('h2', null, 'Check an art audit'));
    add(au, h('p', 'small muted', 'Paste an audit (JSON, up to 128 KB): the art audit gives its verdict line by line. Nothing pasted is kept.'));
    var ta = h('textarea'); ta.rows = 8; ta.setAttribute('aria-label', 'Audit JSON'); add(au, ta);
    var run = add(au, h('button', null, 'Check it')); var out = add(au, h('div'));
    run.addEventListener('click', function () {
      var a; try { a = JSON.parse(ta.value); } catch (e) { out.textContent = 'That is not JSON.'; return; }
      post('/api/admin/amazing3d/audit', { audit: a }).then(function (j) {
        out.textContent = '';
        if (!j.ok) { add(out, h('p', 'warnline', 'Not checked: ' + (j.reason || j.http))); return; }
        add(out, h('p', j.result.ok ? null : 'warnline', j.result.ok ? 'Passes the art audit.' : j.result.fails.length + ' fails, ' + (j.result.open || []).length + ' open'));
        j.result.fails.forEach(function (x) { add(out, h('p', 'small warnline', x)); });
        (j.result.open || []).forEach(function (x) { add(out, h('p', 'small', 'Open: ' + x)); });
      });
    });
    var ck = add($('body'), h('section', 'card'));
    add(ck, h('h2', null, 'The build checklist'));
    var ol = h('ol'); v.checklist.steps.forEach(function (x) { add(ol, h('li', null, (x.title ? x.title + ': ' : '') + x.text)); }); add(ck, ol);
  }

  // Dashboard renderers indexed by tile identifier.
  var DRAW = { security: security, health: health, errors: errors, kit: kit, ai: ai, reactor: reactor, amazing3d: amazing3d };
  // Choose the renderer for this tile.
  function draw(v) { $('body').textContent = ''; DRAW[tile](v); }
  // Fetch tile data and refresh the dashboard.
  function load() {
    get(API[tile]).then(function (v) {
      if (v.http === 401) { status(''); $('signin').hidden = false; return; }
      if (!v.ok) { status('Could not load: ' + (v.reason || v.http)); return; }
      status(''); $('tile').hidden = false; draw(v);
    }).catch(function () { status('The Admin did not answer.'); });
  }
  load();
}());

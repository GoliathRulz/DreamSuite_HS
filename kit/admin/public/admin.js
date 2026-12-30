// Flow: Fetch the signed-in dashboard and display available tools and agents.
// Works with: the administrative dashboard and project state.
// The Admin home. Every value from the server is written with textContent, never as markup (LESSONS.md S-9). Every
// POST carries the page's header and JSON (the server refuses anything else).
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
  // Display feedback for the current operation.
  function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
  // Format a timestamp for local display.
  function when(iso) { return iso ? new Date(iso).toLocaleString() : 'never'; }
  // Readable explanations for rejected requests.
  var REASONS = { code: 'That code did not work. Wait for the next one and try again.', name: 'Use lower case letters, digits and dashes, starting with a letter.', 'name-taken': 'An agent of that name already has a live key.', 'too-many-agents': 'Ten agent keys is the most: cancel one first.', throttled: 'Too many tries. Wait 15 minutes.' };

  // Submit the request and read the server response.
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Harness-Console': '1' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); });
  }

  var inboxWaits = {};
  // Render the available administrative dashboard tiles.
  function tiles(list, waits) {
    var box = $('tiles');
    box.replaceChildren();
    list.forEach(function (t) {
      var a = h('a', 'tile');
      a.href = t.href;
      a.appendChild(h('h2', null, t.name));
      a.appendChild(h('p', null, t.line));
      if (t.id === 'team' && waits) a.appendChild(h('span', 'chip', waits + ' for you'));
      if (inboxWaits[t.id]) a.appendChild(h('span', 'chip', inboxWaits[t.id] + ' new'));
      if (t.own) a.appendChild(h('span', 'own', 'Your tile'));
      box.appendChild(a);
    });
  }

  // Show the registered agents and their current state.
  function agents(list) {
    var rows = $('agent-rows');
    rows.replaceChildren();
    if (!list.length) { var tr0 = h('tr'); var td0 = h('td', 'muted', 'No agent keys yet.'); td0.colSpan = 4; tr0.appendChild(td0); rows.appendChild(tr0); }
    list.forEach(function (a) {
      var tr = h('tr');
      tr.appendChild(h('td', null, a.name));
      tr.appendChild(h('td', null, when(a.at)));
      tr.appendChild(h('td', null, a.revokedAt ? 'cancelled ' + when(a.revokedAt) : when(a.lastAt)));
      var td = h('td');
      if (!a.revokedAt) {
        var b = h('button', 'ghost small', 'Cancel');
        b.type = 'button';
        b.addEventListener('click', function () {
          var code = window.prompt('Code from your authenticator, to cancel the key of ' + a.name);
          if (!code) return;
          post('/api/admin/agents/revoke', { id: a.id, code: code.trim() }).then(function (j) { if (!j.ok) status(REASONS[j.reason] || 'Not cancelled: ' + j.reason); load(); });
        });
        td.appendChild(b);
      }
      tr.appendChild(td);
      rows.appendChild(tr);
    });
  }

  // Fetch dashboard data and refresh the panels.
  function load() {
    return fetch('/api/admin/home', { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); }).then(function (j) {
      if (j.status === 401) { status(''); $('signin').hidden = false; $('home').hidden = true; return; }
      if (!j.ok) { status('The Admin did not answer: ' + (j.reason || j.status)); return; }
      status(j.damaged ? 'The Admin\'s book could not be read, so nothing is saved until it is fixed. The Admin\'s log says which file.' : '');
      $('signin').hidden = true; $('home').hidden = false;
      $('project').textContent = j.project || '';
      $('version').textContent = j.version ? 'kit ' + j.version : '';
      $('who').replaceChildren();
      if (j.name && j.role !== 'owner') { var me = h('a', null, 'Signed in as ' + j.name + ' (' + j.role + ')'); me.href = '/signin.html'; $('who').appendChild(me); }
      else $('who').textContent = j.name ? 'Signed in as ' + j.name : '';
      document.title = (j.project ? j.project + ' ' : '') + 'Admin';
      inboxWaits = j.inbox || {};
      tiles(j.tiles, j.waits);
      $('agents-card').hidden = !j.agents;
      if (j.agents) agents(j.agents);
      var pl = $('problem-list');
      pl.replaceChildren();
      (j.problems || []).forEach(function (p) { pl.appendChild(h('li', null, p)); });
      $('problems').hidden = !(j.problems || []).length;
    }).catch(function () { status('The Admin could not be reached.'); });
  }

  $('agent-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target;
    post('/api/admin/agents', { name: f.name.value.trim(), code: f.code.value.trim() }).then(function (j) {
      if (!j.ok) { status(REASONS[j.reason] || 'Not made: ' + j.reason); return; }
      var k = $('new-key');
      k.textContent = 'The key for ' + j.row.name + ', shown this once: ' + j.key;
      k.hidden = false;
      f.reset();
      load();
    });
  });

  load();
}());

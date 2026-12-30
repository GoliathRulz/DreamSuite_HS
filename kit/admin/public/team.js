// Flow: List team requests and submit replies with their supporting evidence.
// Works with: the administrative dashboard and project state.
// The Team board's page. Every value from the server is written with textContent, never as markup (LESSONS.md S-9);
// a link is an https link the server checked, opened with rel="noopener noreferrer".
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
  // Labels for the states of a team request.
  var STATUS = { new: 'new', acknowledged: 'acknowledged', working: 'working', ready: 'ready for review', resolved: 'resolved' };
  // Human-readable labels for board participants.
  var NAME = function (p) { return p === 'owner' ? 'you' : p === 'line' ? 'the line' : p; };
  // Readable explanations for rejected requests.
  var REASONS = { code: 'That code did not work: type the next one from your authenticator.', 'not-waiting': 'That item is not waiting for a go-ahead.', 'decided-already': 'That decision is already made.' };

  // Submit the request and read the server response.
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Harness-Console': '1' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); });
  }
  // Read the confirmation code for this action.
  function code() { return $('code').value.trim(); }
  // Update the board after a completed operation.
  function done(j) {
    if (!j.ok) { status(REASONS[j.reason] || 'Not saved: ' + (j.reason || j.status) + (j.field ? ' (' + j.field + ')' : '')); return; }
    $('code').value = '';
    status('Saved.');
    load();
  }
  // Submit a response to a board item.
  function reply(id, r) {
    if (!/^\d{6}$/.test(code())) { status('Type a code from your authenticator first, at the top.'); $('code').focus(); return; }
    post('/api/team/reply', { id: id, reply: r, code: code() }).then(done);
  }

  // Format the supporting evidence for a request.
  function evidence(list) {
    var ul = h('ul');
    list.forEach(function (e) {
      var li = h('li');
      li.appendChild(document.createTextNode(e.kind + ': '));
      if (e.ref && /^https:\/\//.test(e.ref)) { var a = h('a', null, e.ref); a.href = e.ref; a.rel = 'noopener noreferrer'; a.target = '_blank'; li.appendChild(a); }
      else if (e.ref) li.appendChild(h('span', 'mono', e.ref));
      if (e.note) li.appendChild(document.createTextNode(' ' + e.note));
      ul.appendChild(li);
    });
    return ul;
  }

  // Build a card for a team decision.
  function card(x, open) {
    var c = h('article', 'item t' + x.tier);
    var meta = h('div', 'meta');
    meta.appendChild(h('span', 'pill', 'tier ' + x.tier));
    meta.appendChild(h('span', 'pill', x.type + (x.rank ? ' #' + x.rank : '')));
    meta.appendChild(h('span', null, NAME(x.from) + ' to ' + NAME(x.to)));
    meta.appendChild(h('span', 'pill', STATUS[x.status] || x.status));
    if (x.approval && x.approval.state === 'waiting') meta.appendChild(h('span', 'pill wait', 'waits for your go-ahead'));
    if (x.approval && x.approval.state === 'declined') meta.appendChild(h('span', 'pill', 'not now'));
    meta.appendChild(h('span', null, new Date(x.updatedAt).toLocaleString()));
    c.appendChild(meta);
    c.appendChild(h('h3', null, x.title));
    if (x.body) c.appendChild(h('p', 'body', x.body));
    if (x.evidence && x.evidence.length) c.appendChild(evidence(x.evidence));
    if (x.options && x.options.length) {
      var ol = h('ol');
      x.options.forEach(function (op, i) {
        var li = h('li', null, op.label + (op.consequence ? ': ' + op.consequence : '') + (x.recommended === i ? ' (recommended)' : ''));
        if (open && !x.decision) { var b = h('button', 'ghost small', 'Pick this'); b.type = 'button'; b.addEventListener('click', function () { reply(x.id, { choice: i }); }); li.appendChild(document.createTextNode(' ')); li.appendChild(b); }
        ol.appendChild(li);
      });
      c.appendChild(ol);
    }
    if (x.decision) c.appendChild(h('p', 'small', 'Decided: ' + (x.decision.label || '') + (x.decision.words ? ' ' + x.decision.words : '')));
    var hist = h('details');
    hist.appendChild(h('summary', null, x.history.length + ' in its history'));
    var ul = h('ul');
    x.history.forEach(function (l) {
      ul.appendChild(h('li', null, new Date(l.at).toLocaleString() + ', ' + NAME(l.by) + ': ' + l.kind + (l.status ? ' (' + (STATUS[l.status] || l.status) + ')' : '') + (l.goAhead === true ? ', go ahead' : l.goAhead === false ? ', not now' : '') + (l.words ? ': ' + l.words : '')));
    });
    hist.appendChild(ul);
    c.appendChild(hist);
    if (open) {
      var f = h('form');
      var ta = h('textarea'); ta.maxLength = 3000; ta.setAttribute('aria-label', 'Your reply'); ta.placeholder = 'Your reply';
      f.appendChild(ta);
      var row = h('div', 'row');
      var sel = h('select'); sel.setAttribute('aria-label', 'Move it to');
      [['', 'Leave its status'], ['working', 'Back to work'], ['resolved', 'Resolve it']].forEach(function (o) { var op = h('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
      row.appendChild(sel);
      var send = h('button', null, 'Reply'); send.type = 'submit';
      row.appendChild(send);
      if (x.approval && x.approval.state === 'waiting') {
        var go = h('button', null, 'Go ahead'); go.type = 'button';
        go.addEventListener('click', function () { reply(x.id, { goAhead: true, words: ta.value.trim() || null }); });
        var no = h('button', 'ghost', 'Not now'); no.type = 'button';
        no.addEventListener('click', function () { reply(x.id, { goAhead: false, words: ta.value.trim() || null }); });
        row.appendChild(go); row.appendChild(no);
      }
      if (x.type === 'work') {
        ['top', 'up', 'down', 'bottom'].forEach(function (p) { var b = h('button', 'ghost small', p === 'top' ? 'To the top' : p === 'bottom' ? 'To the bottom' : p === 'up' ? 'Up one' : 'Down one'); b.type = 'button'; b.addEventListener('click', function () { reply(x.id, { place: p }); }); row.appendChild(b); });
      }
      f.appendChild(row);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var r = {};
        if (ta.value.trim()) r.words = ta.value.trim();
        if (sel.value) r.status = sel.value;
        reply(x.id, r);
      });
      c.appendChild(f);
    }
    return c;
  }

  // Fetch the latest board items and refresh the page.
  function load() {
    return fetch('/api/team', { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); }).then(function (j) {
      if (j.status === 401) { status(''); $('signin').hidden = false; $('board').hidden = true; return; }
      if (!j.ok) { status('The board did not answer: ' + (j.reason || j.status)); return; }
      if ($('status').textContent === 'Loading...') status('');
      $('signin').hidden = true; $('board').hidden = false;
      $('waits').textContent = (j.waits.owner || 0) + ' for you';
      var to = $('to');
      to.replaceChildren();
      j.parties.filter(function (p) { return p !== 'owner'; }).forEach(function (p) { var op = h('option', null, p); op.value = p; to.appendChild(op); });
      if (!to.children.length) { var op0 = h('option', null, 'No agent keys yet: make one on the Admin home'); op0.value = ''; to.appendChild(op0); }
      var open = $('open'); open.replaceChildren();
      if (!j.open.length) open.appendChild(h('p', 'muted', 'Nothing open.'));
      j.open.forEach(function (x) { open.appendChild(card(x, true)); });
      var res = $('resolved'); res.replaceChildren();
      j.resolved.forEach(function (x) { res.appendChild(card(x, false)); });
    }).catch(function () { status('The board could not be reached.'); });
  }

  $('post-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target;
    if (!/^\d{6}$/.test(code())) { status('Type a code from your authenticator first, at the top.'); $('code').focus(); return; }
    post('/api/team/items', { code: code(), item: { to: f.to.value, type: f.type.value, tier: Number(f.tier.value), title: f.title.value.trim(), body: f.body.value.trim() || null } }).then(function (j) { if (j.ok) f.reset(); done(j); });
  });

  load();
}());

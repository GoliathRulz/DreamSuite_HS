// Flow: Display channel agreements and submit confirmed updates to the board.
// Works with: the administrative dashboard and project state.
// The requirements channels page and the releases page. Every value from the server is written with textContent, never
// as markup (LESSONS.md S-9). Each change posts with the console's header and a fresh authenticator code.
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
  // Fetch the requested data for this view.
  function get(url) { return fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); }); }
  // Format a timestamp for local display.
  function when(iso) { return iso ? new Date(iso).toLocaleString() : ''; }

  // ---- the releases page ----------------------------------------------------------------------------------------
  if (document.body.getAttribute('data-page') === 'releases') {
    var all = [];
    var draw = function () {
      var q = $('find').value.trim().toLowerCase();
      var box = $('releases'); box.replaceChildren();
      var list = all.filter(function (r) { return !q || (r.title + ' ' + r.users + ' ' + r.returning + ' ' + r.why.join(' ')).toLowerCase().indexOf(q) >= 0; });
      if (!list.length) box.appendChild(h('p', 'muted', all.length ? 'No release matches.' : 'No major release in the notes yet.'));
      list.forEach(function (r) {
        var c = h('article', 'item');
        var meta = h('div', 'meta');
        meta.appendChild(h('span', null, r.date));
        r.why.forEach(function (w) { meta.appendChild(h('span', 'pill', w)); });
        c.appendChild(meta);
        c.appendChild(h('h3', null, r.title));
        if (r.users) c.appendChild(h('p', 'body', r.users));
        if (r.returning) c.appendChild(h('p', 'small', 'A returning user sees: ' + r.returning));
        var tail = [];
        if (r.prs.length) tail.push('Pull requests ' + r.prs.map(function (n) { return '#' + n; }).join(', '));
        if (r.channels.length) tail.push('Channels ' + r.channels.join(', '));
        if (tail.length) c.appendChild(h('p', 'small muted', tail.join('. ')));
        box.appendChild(c);
      });
    };
    get('/api/releases').then(function (j) {
      if (j.status === 401 || j.status === 403) { status(''); $('signin').hidden = false; return; }
      if (!j.ok) { status('The releases did not load: ' + (j.reason || j.status)); return; }
      status(''); $('list').hidden = false;
      all = j.major;
      $('count').textContent = j.major.length + ' major, ' + j.minor + ' minor';
      $('from').textContent = 'Read from ' + j.file + ' and ' + j.changes + '/, never a second copy. A release is major when it says so, changes what users see or do, moves the kit to a new version, or migrates data.';
      $('find').addEventListener('input', draw);
      draw();
    }).catch(function () { status('The releases could not be reached.'); });
    return;
  }

  // ---- the channels page ----------------------------------------------------------------------------------------
  var STATUS = { seed: 'seed', contract: 'contract to approve', approved: 'approved', building: 'building', live: 'live', closed: 'closed', dropped: 'dropped' };
  var REASONS = { code: 'That code did not work: type the next one from your authenticator.', 'not-now': 'That is not possible in this status.', closed: 'That channel is closed.', full: 'Too many open channels: close some first.' };
  // Submit the request and read the server response.
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Harness-Console': '1' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); });
  }
  // Read the confirmation code for this action.
  function code() { return $('code').value.trim(); }
  // Determine whether this action requires confirmation.
  function needCode() { if (/^\d{6}$/.test(code())) return false; status('Type a code from your authenticator first, at the top.'); $('code').focus(); return true; }
  // Refresh the channel after a completed request.
  function done(j) {
    if (!j.ok) { status(REASONS[j.reason] || 'Not saved: ' + (j.reason || j.status) + (j.field ? ' (' + j.field + ')' : '') + (j.words ? ': ' + j.words : '')); return; }
    $('code').value = ''; status('Saved.'); load();
  }
  // Submit an action for the selected channel.
  function act(id, a, words) { if (needCode()) return; post('/api/channels/act', { id: id, act: { act: a, words: words || null }, code: code() }).then(done); }

  // Build a card for one conversation.
  function card(c, open) {
    var el = h('article', 'item t' + c.tier);
    var meta = h('div', 'meta');
    meta.appendChild(h('span', 'pill', 'tier ' + c.tier));
    meta.appendChild(h('span', 'pill' + (c.status === 'contract' || c.status === 'live' ? ' wait' : ''), STATUS[c.status] || c.status));
    meta.appendChild(h('span', 'mono', c.id));
    meta.appendChild(h('span', null, 'opened by ' + (c.openedBy === 'owner' ? 'you' : c.openedBy) + ', ' + when(c.openedAt)));
    if (c.beforeApproval) meta.appendChild(h('span', 'pill', 'a pull request before approval'));
    el.appendChild(meta);
    el.appendChild(h('h3', null, c.title));
    el.appendChild(h('p', 'body', '"' + c.seed.words + '"'));
    el.appendChild(h('p', 'small muted', 'Seed from ' + (c.seed.where || 'the Admin') + (c.seed.when ? ', ' + when(c.seed.when) : '')));
    if (c.contract) {
      var k = h('details', 'card');
      k.open = c.status === 'contract';
      k.appendChild(h('summary', null, 'The contract, by ' + c.contract.by + (c.contract.approvedAt ? ', approved ' + when(c.contract.approvedAt) : ', waiting for your approval')));
      [['Scope', c.contract.scope], ['Done means', c.contract.done], ['Checks that prove it', c.contract.checks], ['Waits on', c.contract.waits]].forEach(function (x) { var p = h('p'); p.appendChild(h('b', null, x[0] + ': ')); p.appendChild(document.createTextNode(x[1])); k.appendChild(p); });
      if (c.contract.files.length) { var ul = h('ul'); c.contract.files.forEach(function (f) { ul.appendChild(h('li', 'mono', f)); }); k.appendChild(ul); }
      el.appendChild(k);
    }
    if (c.prs.length) el.appendChild(h('p', 'small', 'Pull requests: ' + c.prs.map(function (n) { return '#' + n; }).join(', ')));
    var hist = h('details');
    var folded = Object.keys(c.folded || {}).reduce(function (n, k2) { return n + c.folded[k2]; }, 0);
    hist.appendChild(h('summary', null, c.notes.length + (c.notes.length === 1 ? ' note' : ' notes') + (folded ? ', and ' + folded + ' older ones counted' : '')));
    var nl = h('ul');
    c.notes.forEach(function (n) { nl.appendChild(h('li', null, when(n.at) + ', ' + (n.who === 'owner' ? 'you' : n.who) + ': ' + n.kind + (n.ref ? ' ' + n.ref : '') + (n.words ? ': ' + n.words : '') + (n.beforeApproval ? ' (before approval)' : ''))); });
    hist.appendChild(nl);
    el.appendChild(hist);
    var row = h('div', 'row');
    var b = function (label, a, ghost) { var x = h('button', ghost ? 'ghost' : null, label); x.type = 'button'; x.addEventListener('click', function () { act(c.id, a, ta.value.trim()); }); row.appendChild(x); };
    var ta = h('textarea'); ta.maxLength = 1000; ta.placeholder = open ? 'A note, or your words with an approval' : 'Why you reopen it'; ta.setAttribute('aria-label', 'Your words');
    if (open) {
      if (c.status === 'contract') b('Approve the contract', 'approve');
      if (['approved', 'building', 'live'].indexOf(c.status) >= 0) b('Close it', 'close');
      b('Drop it', 'drop', true);
      var add = h('button', 'ghost', 'Add the note'); add.type = 'button';
      add.addEventListener('click', function () { if (needCode()) return; if (!ta.value.trim()) { status('Write the note first.'); return; } post('/api/channels/note', { id: c.id, note: { kind: 'note', words: ta.value.trim() }, code: code() }).then(done); });
      row.appendChild(add);
    } else b('Reopen it', 'reopen', true);
    el.appendChild(ta);
    el.appendChild(row);
    return el;
  }

  // Fetch the current channels and redraw the list.
  function load() {
    return get('/api/channels').then(function (j) {
      if (j.status === 401 || j.status === 403) { status(''); $('signin').hidden = false; $('board').hidden = true; return; }
      if (!j.ok) { status('The channels did not answer: ' + (j.reason || j.status)); return; }
      if ($('status').textContent === 'Loading...') status('');
      if (j.damaged && j.damaged.length) status(j.damaged.length + ' channel file(s) could not be read and are left alone: ' + j.damaged.join(', '));
      $('signin').hidden = true; $('board').hidden = false;
      $('waits').textContent = j.waits.length + ' for you';
      var o = $('open'); o.replaceChildren();
      if (!j.open.length) o.appendChild(h('p', 'muted', 'No open channel. Write a seed above.'));
      j.open.forEach(function (c) { o.appendChild(card(c, true)); });
      var d = $('done'); d.replaceChildren();
      j.done.forEach(function (c) { d.appendChild(card(c, false)); });
      var t = j.totals;
      $('totals').textContent = 'Details are kept ' + t.keptDays + ' days; before that: ' + t.closed + ' closed and ' + t.dropped + ' dropped, carrying ' + t.prs + ' pull requests.';
    }).catch(function () { status('The channels could not be reached.'); });
  }

  $('seed-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (needCode()) return;
    var f = ev.target;
    post('/api/channels/open', { code: code(), channel: { title: f.title.value.trim(), tier: Number(f.tier.value), seed: { words: f.words.value.trim() } } }).then(function (j) { if (j.ok) f.reset(); done(j); });
  });
  load();
}());

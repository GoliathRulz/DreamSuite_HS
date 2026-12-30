// Flow: Load account and invitation data and submit authorized staff actions.
// Works with: the administrative dashboard and project state.
// The Accounts, Invite codes, Access requests, Contact, Help desk and Feedback pages: one script, the page's body names
// its tile. Every value from the server is written with textContent, never as markup (LESSONS.md S-9); what people
// send from your site is shown as text only. A change that needs a fresh code asks for one from your authenticator.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  // Create an HTML element with the supplied content.
  function h(tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = String(text); return el; }
  // Append the supplied elements to their parent.
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  // Display feedback for the current operation.
  function status(t) { $('status').textContent = t || ''; $('status').hidden = !t; }
  // Format a timestamp for local display.
  function when(iso) { return iso ? new Date(iso).toLocaleString() : 'never'; }
  // Fetch the requested data for this view.
  function get(url) { return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.http = r.status; return j; }); }); }
  // Submit the request and read the server response.
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Harness-Console': '1' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.http = r.status; return j; }); });
  }
  var REASONS = { code: 'That authenticator code did not work: wait for the next one and try again.', name: 'Use lower case letters, digits, dots and dashes, starting with a letter (2 to 31).', 'name-taken': 'That name is taken.', role: 'Pick a role.', label: 'Give it a label.', uses: 'Uses: 1 to 1000.', days: 'Days: 1 to 365.', status: 'That state cannot be set here.', nothing: 'Nothing to save.', 'decided-already': 'Already approved.', throttled: 'Too many tries: wait 15 minutes.', 'not-allowed': 'Your role cannot do that.' };
  // Translate a rejection into a readable explanation.
  function why(j) { return REASONS[j.reason] || 'Not saved: ' + (j.reason || j.http); }
  // Read the confirmation code for this action.
  function code(what) { var c = window.prompt('A code from your authenticator, to ' + what); return c ? c.trim() : null; }
  // Create an input for an account field.
  function input(label, name, attrs) { var l = h('label', null, label + ' '); var i = h('input'); i.name = name; Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); }); return add(l, i); }
  // Create a choice of permitted account values.
  function select(label, name, options) { var l = h('label', null, label + ' '); var s = h('select'); s.name = name; options.forEach(function (o) { var x = h('option', null, o[1]); x.value = o[0]; s.appendChild(x); }); return add(l, s); }
  // Display the issued secret above the current form.
  function shown(box, text) { var p = h('p', 'mono secret', text); box.insertBefore(p, box.firstChild); }
  var tile = document.body.getAttribute('data-tile');
  var body = $('body');

  // ---- Accounts -----------------------------------------------------------------------------------------------------
  // Render accounts and their permitted management actions.
  function accounts(v) {
    $('light').textContent = v.accounts.filter(function (a) { return a.state === 'active'; }).length + ' active';
    var make = add(h('form', 'card'), h('h2', null, 'Add a member'), add(h('div', 'row'), input('Name', 'name', { required: '', maxlength: '31', pattern: '[a-z][a-z0-9._-]{1,30}', placeholder: 'for example sam' }), select('Role', 'role', v.roles.map(function (r) { return [r, r]; })), h('button', null, 'Make the account')));
    add(make, h('p', 'small muted', 'admin: every tile but your keys, the Console, the Team board and changing accounts. staff: works Contact and Help desk, reads Access requests, Feedback and Page errors. viewer: the home only, until you give it more in harness/admin/roles.mjs.'));
    make.addEventListener('submit', function (e) {
      e.preventDefault(); var c = code('make an account'); if (!c) return;
      post('/api/admin/accounts', { name: make.name.value.trim(), role: make.role.value, code: c }).then(function (j) {
        if (!j.ok) { status(why(j)); return; }
        load(function () { shown(body, 'The join code for ' + j.account.name + ', shown this once, good for 24 hours: ' + j.code + '. They open /join.html on this Admin and type it.'); });
      });
    });
    add(body, make);
    var t = h('table', 'agents');
    add(t, add(h('tr'), h('th', null, 'Name'), h('th', null, 'Role'), h('th', null, 'State'), h('th', null, 'Last sign-in'), h('th', null, '')));
    v.accounts.forEach(function (a) {
      var td = h('td');
      // Build the button for an account management operation.
      function act(label, action, extra) {
        var b = h('button', 'ghost small', label); b.type = 'button';
        b.addEventListener('click', function () {
          var c = code(label.toLowerCase() + ' ' + a.name); if (!c) return;
          post('/api/admin/accounts/update', Object.assign({ id: a.id, action: action, code: c }, extra || {})).then(function (j) {
            if (!j.ok) { status(why(j)); return; }
            load(function () { if (j.code) shown(body, 'The new join code for ' + a.name + ', shown this once, good for 24 hours: ' + j.code); });
          });
        });
        td.appendChild(b);
      }
      if (!a.disabledAt) {
        var rs = h('select', 'small'); v.roles.forEach(function (r) { var x = h('option', null, r); x.value = r; x.selected = r === a.role; rs.appendChild(x); });
        rs.addEventListener('change', function () { var c = code('change the role of ' + a.name); if (!c) { rs.value = a.role; return; } post('/api/admin/accounts/update', { id: a.id, action: 'role', role: rs.value, code: c }).then(function (j) { if (!j.ok) status(why(j)); load(); }); });
        td.appendChild(rs);
        act('Reset', 'reset'); if (a.sessions) act('Sign out', 'signout'); act('Disable', 'disable');
      } else act('Enable', 'enable');
      add(t, add(h('tr'), h('td', null, a.name), h('td', null, a.role), h('td', null, a.state + (a.lockedUntil ? ' until ' + when(a.lockedUntil) : '')), h('td', null, when(a.lastAt)), td));
    });
    add(body, add(h('section', 'card'), h('h2', null, 'Members'), v.accounts.length ? t : h('p', 'muted', 'No members yet: you are the only account.'),
      h('p', 'small muted', 'Reset: a lost password or authenticator; it ends their sessions and gives a new join code. Five wrong sign-ins lock an account for 15 minutes.')));
  }

  // ---- Invite codes
  // ---------------------------------------------------------------------------------------------------
  // Show invitation codes and their remaining uses.
  function codes(v) {
    $('light').textContent = v.codes.filter(function (c) { return c.state === 'live'; }).length + ' live';
    var make = add(h('form', 'card'), h('h2', null, 'Make a code'), add(h('div', 'row'), input('What it is for', 'label', { required: '', maxlength: '80', placeholder: 'for example the spring testers' }), input('Uses', 'uses', { type: 'number', min: '1', max: '1000', value: '1' }), input('Days', 'days', { type: 'number', min: '1', max: '365', value: '30' }), h('button', null, 'Make the code')));
    make.addEventListener('submit', function (e) {
      e.preventDefault(); var c = code('make an invite code'); if (!c) return;
      post('/api/admin/codes', { label: make.label.value, uses: Number(make.uses.value), days: Number(make.days.value), code: c }).then(function (j) {
        if (!j.ok) { status(why(j)); return; }
        load(function () { shown(body, 'The code, shown this once: ' + j.code); });
      });
    });
    add(body, make);
    var t = h('table', 'agents');
    add(t, add(h('tr'), h('th', null, 'For'), h('th', null, 'Starts'), h('th', null, 'Used'), h('th', null, 'State'), h('th', null, 'Until'), h('th', null, '')));
    v.codes.forEach(function (c) {
      var td = h('td');
      if (c.state === 'live') { var b = h('button', 'ghost small', 'Cancel'); b.type = 'button'; b.addEventListener('click', function () { var k = code('cancel this code'); if (!k) return; post('/api/admin/codes/revoke', { id: c.id, code: k }).then(function (j) { if (!j.ok) status(why(j)); load(); }); }); td.appendChild(b); }
      add(t, add(h('tr'), h('td', null, c.label), h('td', 'mono', c.start + '...'), h('td', null, c.used + ' of ' + c.uses), h('td', null, c.state), h('td', null, when(c.exp)), td));
    });
    add(body, add(h('section', 'card'), h('h2', null, 'Codes'), v.codes.length ? t : h('p', 'muted', 'No codes yet.')));
    var keys = add(h('section', 'card'), h('h2', null, 'Site keys'), h('p', 'small muted', 'Your app\'s server checks a code with a site key: POST /api/codes/redeem with Authorization: Bearer hs_... and { "code": "..." }. Keep the key in that server\'s environment, never in a page. Only the owner makes or cancels one.'));
    v.keys.forEach(function (k) {
      var p = add(h('p'), document.createTextNode(k.name + ', made ' + when(k.at) + (k.revokedAt ? ', cancelled ' + when(k.revokedAt) : ', last used ' + when(k.lastAt)) + ' '));
      if (!k.revokedAt) { var b = h('button', 'ghost small', 'Cancel'); b.type = 'button'; b.addEventListener('click', function () { var c = code('cancel the site key ' + k.name); if (!c) return; post('/api/admin/codes/keys/revoke', { id: k.id, code: c }).then(function (j) { if (!j.ok) status(why(j)); load(); }); }); p.appendChild(b); }
      keys.appendChild(p);
    });
    var kf = add(h('form', 'row'), input('Key name', 'name', { required: '', maxlength: '60', placeholder: 'for example the app server' }), h('button', null, 'Make a site key'));
    kf.addEventListener('submit', function (e) {
      e.preventDefault(); var c = code('make a site key'); if (!c) return;
      post('/api/admin/codes/keys', { name: kf.name.value, code: c }).then(function (j) { if (!j.ok) { status(why(j)); return; } load(function () { shown(body, 'The site key, shown this once (put it in your app server\'s environment): ' + j.key); }); });
    });
    add(keys, kf);
    add(body, keys);
  }

  // ---- The four inboxes
  // -----------------------------------------------------------------------------------------------
  var LABEL = { name: 'Name', contact: 'How to reach them', about: 'About', subject: 'Subject', message: 'Message', page: 'Page', build: 'Build', rating: 'Rating (1 to 5)' };
  var filter = null;
  // Render the outstanding requests for staff review.
  function inbox(v) {
    var open = Object.keys(v.counts).filter(function (s) { return s === v.statuses[0]; }).reduce(function (n, s) { return n + v.counts[s]; }, 0);
    $('light').textContent = open + ' ' + v.statuses[0];
    var setup = add(h('details', 'card' + (v.from.length ? '' : ' warn')), h('summary', null, v.from.length ? 'Taken from ' + v.from.join(', ') : 'Not set up: no site may send to it yet'));
    add(setup, h('p', null, 'Copy /send-form.js from this Admin into your site and load it on the page with the form; mark the form data-harness-form="' + tile + '" data-to="' + location.origin + '". List your site in admin.tiles.json "site.formsFrom" (or "site.url") and allow this Admin in your page policy\'s connect-src. The manual has a whole worked form.'));
    var dl = h('a', 'button', 'Download send-form.js'); dl.href = '/send-form.js'; dl.setAttribute('download', 'send-form.js'); add(setup, dl);
    add(body, setup);
    var bar = h('p', 'row');
    [null].concat(v.statuses).forEach(function (s) {
      var b = h('button', 'small' + (filter === s ? '' : ' ghost'), s ? s + ' (' + (v.counts[s] || 0) + ')' : 'all (' + v.items.length + ')'); b.type = 'button';
      b.addEventListener('click', function () { filter = s; load(); });
      bar.appendChild(b);
    });
    add(body, bar);
    var items = v.items.filter(function (x) { return !filter || x.status === filter; });
    if (!items.length) add(body, h('p', 'muted', 'Nothing here.'));
    items.forEach(function (x) { add(body, item(v, x)); });
    add(body, h('p', 'small muted', 'An item closed ' + v.keepDays + ' days ago is deleted with anything it holds. Say so on your privacy page.'));
  }
  // Build a row for an individual request.
  function item(v, x) {
    var c = h('article', 'item' + (x.status === v.statuses[0] ? ' t2' : ''));
    add(c, add(h('div', 'meta'), h('span', 'pill', x.status), h('span', null, when(x.at)), x.forgotten ? h('span', 'pill', 'forgotten') : null));
    add(c, h('h3', null, x.fields.subject || x.fields.name || x.fields.page || 'Feedback'));
    var dl = h('dl', 'fields');
    Object.keys(x.fields).forEach(function (k) { add(dl, h('dt', null, LABEL[k] || k), h('dd', 'body', x.fields[k])); });
    add(c, dl);
    if (x.shot) { var a = h('a', null, 'Open the screenshot'); a.href = '/api/admin/feedback/shot?id=' + x.id; a.target = '_blank'; a.rel = 'noopener noreferrer'; add(c, add(h('p'), a)); }
    if (x.code) add(c, h('p', 'small muted', 'Invite code made: ' + x.code));
    (x.replies || []).forEach(function (r) { add(c, h('p', 'reply ' + r.from, (r.from === 'staff' ? r.by + ' answered' : 'They wrote') + ', ' + when(r.at) + ': ' + r.text)); });
    if (x.notes.length) { var n = add(h('details'), h('summary', null, 'Staff notes (' + x.notes.length + ')')); x.notes.forEach(function (o) { add(n, h('p', 'small', o.by + ', ' + when(o.at) + ': ' + o.text)); }); add(c, n); }
    if (x.forgotten) return c;
    var f = h('form');
    var states = v.statuses.filter(function (s) { return tile !== 'access' || (s !== 'approved' && s !== 'denied'); });
    add(f, select('State', 'status', [['', 'keep it ' + x.status]].concat(states.filter(function (s) { return s !== x.status; }).map(function (s) { return [s, s]; }))));
    if (tile === 'helpdesk') { var rl = h('label', null, 'Reply (they read it on your site) '); var rt = h('textarea'); rt.name = 'reply'; rt.maxLength = 3000; add(f, add(rl, rt)); }
    var nl = h('label', null, 'Staff note (only staff see it) '); var nt = h('textarea'); nt.name = 'note'; nt.maxLength = 2000; add(f, add(nl, nt));
    var row = add(h('p', 'row'), h('button', 'small', 'Save'));
    if (tile === 'access' && x.status !== 'approved') {
      ['approved', 'denied', 'waitlist'].forEach(function (d) {
        if (d === x.status) return;
        var b = h('button', 'small ghost', d === 'approved' ? 'Approve' : d === 'denied' ? 'Deny' : 'Waitlist'); b.type = 'button';
        b.addEventListener('click', function () { var k = code(b.textContent.toLowerCase() + ' this request'); if (!k) return; post('/api/admin/inbox/access/decide', { id: x.id, decision: d, code: k }).then(function (j) { if (!j.ok) { status(why(j)); return; } load(function () { if (j.code) shown(body, 'The invite code for ' + (x.fields.name || 'them') + ', shown this once, one use, 30 days: ' + j.code + '. Hand it to them yourself.'); }); }); });
        row.appendChild(b);
      });
    }
    var fg = h('button', 'small ghost', 'Forget them'); fg.type = 'button';
    fg.addEventListener('click', function () { var k = code('wipe what names this person (it cannot be undone; owner only)'); if (!k) return; post('/api/admin/inbox/' + tile + '/forget', { id: x.id, code: k }).then(function (j) { if (!j.ok) status(why(j)); load(); }); });
    row.appendChild(fg);
    add(f, row);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      post('/api/admin/inbox/' + tile + '/update', { id: x.id, status: f.status.value, note: f.note.value, reply: f.reply ? f.reply.value : '' }).then(function (j) { if (!j.ok) { status(why(j)); return; } status(''); load(); });
    });
    add(c, f);
    return c;
  }

  // Service routes for each staff management view.
  var API = { accounts: '/api/admin/accounts', codes: '/api/admin/codes', access: '/api/admin/inbox/access', contact: '/api/admin/inbox/contact', helpdesk: '/api/admin/inbox/helpdesk', feedback: '/api/admin/inbox/feedback' };
  // Renderers for account and invitation records.
  var DRAW = { accounts: accounts, codes: codes };
  // Refresh the account and invitation lists.
  function load(after) {
    get(API[tile]).then(function (v) {
      if (v.http === 401) { status(''); $('signin').hidden = false; return; }
      if (!v.ok) { status(v.http === 403 ? 'Your role cannot open this tile.' : 'Could not load: ' + (v.reason || v.http)); return; }
      status(v.damaged ? 'This tile\'s book could not be read: nothing is saved until it is fixed (see the manual).' : '');
      $('tile').hidden = false; body.replaceChildren(); (DRAW[tile] || inbox)(v);
      if (after) after();
    }).catch(function () { status('The Admin did not answer.'); });
  }
  load();
}());

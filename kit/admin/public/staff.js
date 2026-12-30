// Flow: Collect enrollment or login details and display the next authentication step.
// Works with: the administrative dashboard and project state.
// The staff's own pages: joining with the code the owner gave you, and signing in. Every value from the server is
// written with textContent (LESSONS.md S-9); every POST carries the page's header and JSON.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  // Create an HTML element with the supplied content.
  function h(tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = String(text); return el; }
  // Append the supplied elements to their parent.
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  // Display feedback for the current operation.
  function status(t) { $('status').textContent = t || ''; }
  // Submit the request and read the server response.
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Harness-Console': '1' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.http = r.status; return j; }); });
  }
  // Create a labelled field for staff credentials.
  function field(label, name, type, extra) {
    var l = h('label', null, label + ' '); var i = h('input'); i.name = name; i.type = type || 'text'; i.required = true;
    Object.keys(extra || {}).forEach(function (k) { i.setAttribute(k, extra[k]); });
    return add(l, i);
  }
  var REASONS = { 'bad-join-code': 'That join code is wrong, used or past its day. Ask the owner for a new one.', password: 'The password needs ', 'bad-code': 'That authenticator code did not work: wait for the next one and try again.', 'start-again': 'That took too long: start again.', 'sign-in-refused': 'Name, password or code is wrong.', locked: 'Too many wrong tries: the account is locked for 15 minutes.', throttled: 'Too many tries from here: wait 15 minutes.' };
  // Translate a rejection into a readable explanation.
  function why(j) { return j.reason === 'password' ? REASONS.password + j.detail + '.' : REASONS[j.reason] || 'Refused: ' + (j.reason || j.http); }
  var box = $('box');
  var page = document.body.getAttribute('data-page');

  // Register a staff account using an invitation.
  function join() {
    add(box, h('h1', null, 'Set up your account'), h('p', null, 'Type the join code the owner gave you and a password of 12 characters or more. Next you add a key to your authenticator app.'));
    var f = add(h('form'), field('Join code', 'code', 'text', { autocomplete: 'off', placeholder: 'ABCD-EFGH-JKLM' }), field('New password', 'password', 'password', { autocomplete: 'new-password', minlength: '12' }), h('button', null, 'Next'));
    add(box, f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = f.code.value.trim();
      post('/api/staff/join/start', { code: code, password: f.password.value }).then(function (j) {
        if (!j.ok) { status(why(j)); return; }
        status('');
        box.replaceChildren();
        add(box, h('h1', null, 'Add the key to your authenticator'), h('p', null, 'In your authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and the like), add an account by typing this key:'), h('p', 'mono secret', j.secret),
          h('p', 'small muted', 'Or paste this link into an app that takes one: ' + j.uri), h('p', null, 'Then type the 6-digit code it shows. Your account name is ' + j.name + '.'));
        var g = add(h('form'), field('Code from your authenticator', 'totp', 'text', { inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]{6}', maxlength: '6' }), h('button', null, 'Finish'));
        add(box, g);
        g.addEventListener('submit', function (ev) {
          ev.preventDefault();
          post('/api/staff/join/finish', { code: code, totp: g.totp.value.trim() }).then(function (k) {
            if (!k.ok) { status(why(k)); return; }
            status('');
            box.replaceChildren();
            var a = h('a', 'button', 'Sign in'); a.href = '/signin.html';
            add(box, h('h1', null, 'Your account is ready'), h('p', null, 'Sign in as ' + k.name + ' with your password and a code from your authenticator.'), a);
          });
        });
      });
    });
  }

  // Submit credentials and handle the required sign-in steps.
  function signin(me) {
    if (me.signedIn) {
      var out = h('button', null, 'Sign out');
      out.addEventListener('click', function () { post('/api/staff/signout').then(function () { location.reload(); }); });
      var home = h('a', 'button', 'Admin home'); home.href = '/';
      add(box, h('h1', null, 'Signed in as ' + me.name), h('p', null, 'Your role: ' + me.role + '.'), add(h('p', 'row'), home, out));
      if (me.role === 'owner') add(box, h('p', 'small muted', 'The owner signs out on the Console page.'));
      return;
    }
    add(box, h('h1', null, 'Staff sign-in'), h('p', 'small muted', 'The owner signs in on the Console page instead.'));
    var f = add(h('form'), field('Account name', 'name', 'text', { autocomplete: 'username' }), field('Password', 'password', 'password', { autocomplete: 'current-password' }),
      field('Code from your authenticator', 'code', 'text', { inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]{6}', maxlength: '6' }), h('button', null, 'Sign in'));
    add(box, f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      post('/api/staff/signin', { name: f.name.value.trim(), password: f.password.value, code: f.code.value.trim() }).then(function (j) {
        if (!j.ok) { status(why(j)); f.code.value = ''; return; }
        location.href = '/';
      });
    });
  }

  fetch('/api/staff/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (me) {
    $('project').textContent = me.project || '';
    if (page === 'join') join(); else signin(me);
  }).catch(function () { status('The Admin did not answer.'); });
}());

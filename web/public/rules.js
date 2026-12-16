// rules.js - runs the Rules of Behavior page (rules.html): shows the current rules as plain text, takes the
// person's acceptance (a ticked box, then I accept) and goes on to Home; the Owner also sees who has accepted which
// version and can save a new version with a fresh 2FA Auth Code. Built with DOM calls and textContent only.
// Flow: Suite.who (shell.js) -> web_rules -> draw(); I accept -> web_rules_accept -> Home; Owner -> web_rules_accepts,
// Save -> web_rules_set.
// Works with: web/public/rules.html, shell.js, websam.js, web/server/lib/rules.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  let view = null;
  // Draws the rules, one paragraph a line, and whether this person has accepted them.
  function draw(v) {
    view = v;
    $('r-ver').textContent = 'version ' + v.version;
    $('r-text').replaceChildren(
      ...v.body
        .split(/\n+/)
        .filter((l) => l.trim())
        .map((l, i) => el(i === 0 ? 'h3' : 'p', null, l)),
    );
    $('r-accept').hidden = v.accepted;
    $('r-done').hidden = !v.accepted;
    $('r-done').textContent = v.accepted ? 'You accepted this version. Thank you.' : '';
    if (v.owner) {
      $('r-owner').hidden = false;
      if (!$('r-body').value) $('r-body').value = v.body;
      owner();
    }
  }
  // Fills the Owner's table of who accepted which version and when.
  async function owner() {
    try {
      const a = await S.invoke('web_rules_accepts');
      $('r-who').replaceChildren(
        ...a.people.map((p) => {
          const tr = el('tr');
          tr.append(
            el('td', null, p.name),
            el('td', null, p.version ? 'Version ' + p.version + (p.current ? ' (current)' : ' (older)') : 'Not yet'),
            el('td', null, p.at ? new Date(p.at).toLocaleString() : ''),
          );
          return tr;
        }),
      );
    } catch (x) {
      S.err(String(x));
    }
  }
  $('r-accept').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!$('r-read').checked) return S.err('Tick the box to say you have read the rules first.');
    try {
      draw(await S.invoke('web_rules_accept', { version: view.version }));
      S.err('');
      if (!view.owner) location.replace('/web/home.html');
    } catch (x) {
      S.err(String(x));
      load();
    }
  });
  $('r-set').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('r-code').value.trim();
    $('r-code').value = '';
    try {
      draw(await S.invoke('web_rules_set', { body: $('r-body').value, code }));
      S.err('');
    } catch (x) {
      S.err(String(x));
    }
  });
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('rules'));
  // Reads the rules and draws them.
  async function load() {
    try {
      draw(await S.invoke('web_rules'));
    } catch (x) {
      S.err(String(x));
    }
  }
  load();
})();

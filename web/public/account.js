// account.js - runs the Account page (account.html) for everyone signed in: shows recovery codes left and open
// sign-ins, makes new recovery codes and changes the passphrase (each with a fresh 2FA Auth Code), and signs out
// everywhere. Everything is drawn as text, never markup.
// Flow: Suite.who (shell.js) -> web_account -> draw(); the forms call web_recovery_new, web_pass_change,
// web_signout_all.
// Works with: web/public/account.html, shell.js, web/server/lib/auth.mjs (account, recoveryNew, passChange,
// signOutAll).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  // Shows a sentence that a step worked, or clears it.
  const ok = (t) => {
    $('ok').textContent = t || '';
  };
  // Draws the name, recovery codes left and sign-ins.
  function draw(a) {
    $('a-who').textContent =
      'Signed in as ' +
      a.name +
      '. Your role: ' +
      ({
        owner: 'Owner',
        admin: 'Admin',
        lead: 'Mission lead',
        power: 'Power user',
        viewer: 'Viewer',
        client: 'Client',
      }[a.role] || a.role) +
      '.';
    $('a-rec-left').textContent = a.recovery_left + ' of 10 recovery codes left.';
    $('a-sessions').textContent =
      a.sessions === 1 ? 'Signed in here only.' : 'Signed in in ' + a.sessions + ' places, this one included.';
  }
  // Asks for the account again and redraws.
  async function load() {
    try {
      draw(await S.invoke('web_account'));
    } catch (x) {
      S.err(String(x));
    }
  }
  $('f-rec').addEventListener('submit', async (e) => {
    e.preventDefault();
    S.err('');
    ok('');
    const code = $('rec-code').value.trim();
    $('rec-code').value = '';
    try {
      const r = await S.invoke('web_recovery_new', { code });
      $('rec-list').replaceChildren(...r.recovery.map((c) => S.el('li', null, c)));
      $('rec-out').hidden = false;
      ok('New recovery codes made. The old ones no longer work.');
      load();
    } catch (x) {
      S.err(String(x));
    }
  });
  $('f-pass').addEventListener('submit', async (e) => {
    e.preventDefault();
    S.err('');
    ok('');
    if ($('p-new').value !== $('p-new2').value) {
      S.err('The two new passphrases are not the same.');
      $('p-new2').focus();
      return;
    }
    const v = { old: $('p-old').value, pass: $('p-new').value, code: $('p-code').value.trim() };
    for (const id of ['p-old', 'p-new', 'p-new2', 'p-code']) $(id).value = '';
    try {
      draw(await S.invoke('web_pass_change', v));
      ok('Passphrase changed. Your other sign-ins are closed.');
    } catch (x) {
      S.err(String(x));
    }
  });
  $('out-all').addEventListener('click', async () => {
    try {
      await S.invoke('web_signout_all', {});
    } catch {
      /* signed out below either way */
    }
    location.replace('/web/start.html');
  });
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('account'));
  $('walks-again').addEventListener('click', () => {
    if (window.WebSam) window.WebSam.walksAgain();
    $('walks-again-say').textContent = 'Done: every page shows its big tour button again.';
  });
  S.who.then(load).catch((x) => S.err(String(x)));
})();

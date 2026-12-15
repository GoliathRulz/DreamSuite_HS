// team.js - runs the people page (team.html): shows who is signed in; for the owner, makes invite links with a fresh
// code and lists the newest audit rows, all as text.
// Flow: load -> Suite.who (shell.js) -> (owner) web_audit; the form -> web_invite; Walk me through -> WebSam.walk.
// Works with: web/public/team.html, shell.js, websam.js, web/server/lib/routes.mjs.
(function () {
  const $ = (id) => document.getElementById(id);
  const invoke = window.__TAURI__.core.invoke;
  // Shows one sentence as the error, or hides it.
  const err = (t) => { $('err').textContent = t || ''; $('err').hidden = !t; };
  // Fills the audit table with the newest rows.
  async function audit() {
    const rows = await invoke('web_audit');
    $('log').replaceChildren(...rows.map((r) => {
      const tr = document.createElement('tr');
      for (const v of [new Date(r.at).toLocaleString(), r.what, r.ok ? 'yes' : 'no', r.detail]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
      return tr;
    }));
  }
  $('f-inv').addEventListener('submit', async (e) => {
    e.preventDefault(); err('');
    const code = $('inv-code').value.trim(); $('inv-code').value = '';
    try { const r = await invoke('web_invite', { code }); $('inv-link').textContent = r.link; $('inv-out').hidden = false; if (window.Bot) window.Bot.come('thumb', 'Invite link made. It works once, for 72 hours.', { kind: 'invite' }); audit(); }
    catch (x) { err(String(x)); }
  });
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('people'));
  window.Suite.who.then((w) => {
    $('who').textContent = 'Signed in as ' + w.name + (w.role === 'owner' ? ' (owner)' : '');
    if (w.role === 'owner') { $('owner').hidden = false; audit().catch((x) => err(String(x))); }
  }).catch((x) => err(String(x)));
})();

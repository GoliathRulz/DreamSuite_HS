// team.js - runs the people page (team.html): shows who is signed in; for the owner, makes invite links with a fresh
// code and lists the newest audit rows, all as text.
// Flow: load -> web_whoami -> (owner) web_audit; the form -> web_invite; Sign out -> /api/signout.
// Works with: web/public/team.html, web/public/bridge.js, web/server/lib/routes.mjs.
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
    try { const r = await invoke('web_invite', { code }); $('inv-link').textContent = r.link; $('inv-out').hidden = false; audit(); }
    catch (x) { err(String(x)); }
  });
  $('out').addEventListener('click', async () => {
    await window.DS_WEB.ready;
    const st = await (await fetch('/api/state')).json();
    await fetch('/api/signout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': st.csrf }, body: '{}' });
    location.replace('/web/start.html');
  });
  invoke('web_whoami').then((w) => {
    $('who').textContent = 'Signed in as ' + w.name + (w.role === 'owner' ? ' (owner)' : '');
    if (w.role === 'owner') { $('owner').hidden = false; audit().catch((x) => err(String(x))); }
  }).catch((x) => err(String(x)));
})();

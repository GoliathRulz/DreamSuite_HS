// team.js - runs the people page (team.html): shows who is signed in; for the owner, makes invite links with a fresh
// code, lists everyone with an account (remove a member or let them back in, each with a fresh code), cancels open
// invite links and lists the newest audit rows with who and from where, all as text.
// Flow: load -> Suite.who (shell.js) -> (owner) web_people + web_audit; the forms -> web_invite, web_person_set,
// web_invites_cancel; Walk me through -> WebSam.walk.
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
      for (const v of [new Date(r.at).toLocaleString(), r.what, r.name || '-', r.ok ? 'yes' : 'no', r.detail, r.ip]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
      return tr;
    }));
  }
  const el = window.Suite.el;
  // Draws everyone with an account; a member gets Remove (or Let back in) with a code box.
  function people(v) {
    $('pp-n').textContent = String(v.people.length);
    $('pp-list').replaceChildren(...v.people.map((p) => {
      const li = el('li');
      const who = el('span', 'who'); who.append(el('b', null, p.name), document.createTextNode(' ' + (p.role === 'owner' ? 'owner' : 'member') + (p.me ? ', you' : '') + (p.removed ? ', removed' : p.on ? ', signed in now' : '') + '. Last sign-in ' + window.Suite.ago(p.last) + '.'));
      li.append(who);
      if (p.role !== 'owner') {
        const f = el('form', 'inline'); const l = el('label', null, '2FA Auth Code'); const i = el('input');
        i.inputMode = 'numeric'; i.autocomplete = 'one-time-code'; i.maxLength = 6; i.placeholder = '123456'; i.required = true; l.append(i);
        const b = el('button', p.removed ? 'ghost' : 'danger', p.removed ? 'Let ' + p.name + ' back in' : 'Remove ' + p.name); b.type = 'submit';
        f.addEventListener('submit', async (e) => { e.preventDefault(); err(''); const code = i.value.trim(); i.value = ''; try { people(await invoke('web_person_set', { id: p.id, removed: !p.removed, code })); audit(); } catch (x) { err(String(x)); } });
        f.append(l, b); li.append(f);
      }
      return li;
    }));
    $('pp-inv').textContent = v.invites ? v.invites + (v.invites === 1 ? ' invite link is' : ' invite links are') + ' open (not used yet).' : 'No open invite links.';
    $('f-invx').hidden = !v.invites;
  }
  // Asks the server for everyone again and redraws.
  async function loadPeople() { people(await invoke('web_people')); }
  $('f-invx').addEventListener('submit', async (e) => {
    e.preventDefault(); err('');
    const code = $('invx-code').value.trim(); $('invx-code').value = '';
    try { people(await invoke('web_invites_cancel', { code })); audit(); } catch (x) { err(String(x)); }
  });
  $('f-inv').addEventListener('submit', async (e) => {
    e.preventDefault(); err('');
    const code = $('inv-code').value.trim(); $('inv-code').value = '';
    try { const r = await invoke('web_invite', { code }); $('inv-link').textContent = r.link; $('inv-out').hidden = false; if (window.Bot) window.Bot.come('thumb', 'Invite link made. It works once, for 72 hours.', { kind: 'invite' }); audit(); loadPeople().catch(() => {}); }
    catch (x) { err(String(x)); }
  });
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('people'));
  window.Suite.who.then((w) => {
    $('who').textContent = 'Signed in as ' + w.name + (w.role === 'owner' ? '. You are the owner.' : '.');
    if (w.role === 'owner') { $('owner').hidden = false; loadPeople().catch((x) => err(String(x))); audit().catch((x) => err(String(x))); }
  }).catch((x) => err(String(x)));
})();

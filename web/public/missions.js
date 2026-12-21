// missions.js - runs the Missions page (missions.html): each Mission as a card with its repository, its people and its
// devices. A manager (Owner, Admin, or a Mission lead on that Mission) adds and takes off people and devices; anyone
// on a Mission adds or takes off their own devices; the Owner and Admins make, rename and archive Missions. Everything
// goes in as text; the server checks every call again (lib/missions.mjs).
// Each card links its Mission brief (brief.html) and its Who's on what board (board.html).
// Flow: Suite.who (shell.js) -> web_missions (+ web_directory for managers) -> draw(); the forms -> web_mission_make,
// web_mission_set, web_mission_person, web_mission_device, web_mission_delete (archived only, Archived section); Walk
// me through -> WebSam.walk('missions').
// Works with: web/public/missions.html, shell.js, websam.js, web/server/lib/missions.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const invoke = S.invoke;
  let dir = null;
  const err = (t) => S.err(t);
  // A small button of a kind with words.
  function btn(cls, words, fn) {
    const b = el('button', cls, words);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  // Runs one change and redraws from the answer, or shows its error.
  async function change(cmd, args) {
    err('');
    try {
      draw(await invoke(cmd, args));
    } catch (x) {
      err(String(x));
    }
  }
  // A labelled select with options (value, words).
  function picker(words, list) {
    const l = el('label', null, words);
    const s = el('select');
    s.append(
      ...list.map(([v, w]) => {
        const o = el('option', null, w);
        o.value = v;
        return o;
      }),
    );
    l.append(s);
    return { l, s };
  }
  // Draws every Mission this person sees.
  function draw(v) {
    $('m-make').hidden = !v.make;
    const live = v.missions.filter((m) => !m.archived);
    const gone = v.missions.filter((m) => m.archived);
    $('m-n').textContent = String(live.length);
    $('m-none').hidden = live.length > 0;
    $('m-arch-p').hidden = !gone.length;
    $('m-arch-t').textContent = 'Archived (' + gone.length + ')';
    const cards = v.missions.map((m) => {
      const card = el('article', 'card');
      card.setAttribute('aria-labelledby', 'm-' + m.id);
      const h = el('h3', null, m.name + (m.archived ? ' (archived)' : ''));
      h.id = 'm-' + m.id;
      card.append(h);
      if (v.summary) {
        const progress = el('a', null, 'View Mission progress');
        progress.href = '/web/report.html#r-' + encodeURIComponent(m.id);
        card.append(progress);
        return card;
      }
      const links = el('p');
      const bl = el('a', null, 'Brief');
      bl.href = '/web/brief.html?m=' + encodeURIComponent(m.id);
      bl.setAttribute('aria-label', m.name + ' brief');
      const wl = el('a', null, "Who's on what");
      wl.href = '/web/board.html?m=' + encodeURIComponent(m.id);
      wl.setAttribute('aria-label', "Who's on what for " + m.name);
      links.append(bl, document.createTextNode(' · '), wl);
      card.append(links);
      if (m.client) card.append(el('p', 'hint', 'Client: ' + m.client));
      if (m.repo) {
        const p = el('p', 'hint');
        const a = el('a', null, m.repo);
        a.href = m.repo;
        a.rel = 'noopener';
        a.target = '_blank';
        p.append(document.createTextNode('Repository: '), a);
        card.append(p);
      }
      // People on the Mission.
      card.append(el('h4', null, 'People (' + m.people.length + ')'));
      const pl = el('ul', 'mini');
      for (const p of m.people) {
        const li = el('li');
        li.append(el('span', 'what', p.name + ', ' + p.role + (p.me ? ', you' : '')));
        if (m.manage)
          li.append(
            btn('ghost', 'Take ' + p.name + ' off', () =>
              change('web_mission_person', { mission: m.id, account: p.id, on: false }),
            ),
          );
        pl.append(li);
      }
      if (!m.people.length) pl.append(el('li', 'empty', 'Nobody yet.'));
      card.append(pl);
      if (m.manage && dir) {
        const left = dir.filter((d) => !m.people.some((p) => p.id === d.id));
        if (left.length) {
          const f = el('form', 'inline');
          const { l, s } = picker(
            'Add a person',
            left.map((d) => [d.id, d.name + ', ' + d.role]),
          );
          const b = el('button', null, 'Add');
          b.type = 'submit';
          f.addEventListener('submit', (e) => {
            e.preventDefault();
            change('web_mission_person', { mission: m.id, account: s.value, on: true });
          });
          f.append(l, b);
          card.append(f);
        }
      }
      // Devices on the Mission.
      card.append(el('h4', null, 'Devices (' + m.devices.length + ')'));
      const dl = el('ul', 'mini');
      for (const d of m.devices) {
        const li = el('li');
        li.append(el('span', 'what', d.name + ' (' + d.who + ')'));
        if (m.manage || (d.mine && m.on))
          li.append(
            btn('ghost', 'Take ' + d.name + ' off', () =>
              change('web_mission_device', { mission: m.id, device: d.id, on: false }),
            ),
          );
        dl.append(li);
      }
      if (!m.devices.length) dl.append(el('li', 'empty', 'No devices yet.'));
      card.append(dl);
      const mine = (v.my_devices || []).filter((d) => !m.devices.some((x) => x.id === d.id));
      if (m.on && !m.archived && mine.length) {
        const f = el('form', 'inline');
        const { l, s } = picker(
          'Add your device',
          mine.map((d) => [d.id, d.name]),
        );
        const b = el('button', null, 'Add');
        b.type = 'submit';
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          change('web_mission_device', { mission: m.id, device: s.value, on: true });
        });
        f.append(l, b);
        card.append(f);
      }
      // Rename and archive (Owner and Admins).
      if (v.make) {
        const d = el('details');
        d.append(el('summary', null, 'Rename or archive ' + m.name));
        const f = el('form', 'stack');
        const nl = el('label', null, 'Name');
        const n = el('input');
        n.maxLength = 60;
        n.value = m.name;
        nl.append(n);
        const rl = el('label', null, 'Repository address');
        const r = el('input');
        r.type = 'url';
        r.maxLength = 200;
        r.value = m.repo;
        rl.append(r);
        const save = el('button', null, 'Save');
        save.type = 'submit';
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          change('web_mission_set', { id: m.id, name: n.value, repo: r.value });
        });
        f.append(nl, rl, save);
        d.append(
          f,
          btn(m.archived ? 'ghost' : 'danger', m.archived ? 'Bring it back' : 'Archive this Mission', () =>
            change('web_mission_set', { id: m.id, archived: !m.archived }),
          ),
        );
        card.append(d);
        if (m.archived) card.append(remover(m));
      }
      return { m, card };
    });
    $('m-list').replaceChildren(...cards.filter((x) => !x.m.archived).map((x) => x.card));
    $('m-arch').replaceChildren(...cards.filter((x) => x.m.archived).map((x) => x.card));
  }
  // The Delete for good form of an archived Mission: its name typed exactly and a fresh 2FA Auth Code.
  function remover(m) {
    const d = el('details');
    d.append(el('summary', null, 'Delete ' + m.name + ' for good'));
    const f = el('form', 'stack');
    const nl = el('label', null, 'Type ' + m.name + ' to confirm');
    const n = el('input');
    n.maxLength = 60;
    n.autocomplete = 'off';
    nl.append(n);
    const cl = el('label', null, '2FA Auth Code');
    const c = el('input');
    c.inputMode = 'numeric';
    c.maxLength = 6;
    c.autocomplete = 'one-time-code';
    cl.append(c);
    const go = el('button', 'danger', 'Delete for good');
    go.type = 'submit';
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      change('web_mission_delete', { id: m.id, name: n.value, code: c.value });
    });
    f.append(
      el('p', 'hint', 'This cannot be undone. Work items, timelines and briefs are deleted with it.'),
      nl,
      cl,
      go,
    );
    d.append(f);
    return d;
  }
  $('f-make').addEventListener('submit', async (e) => {
    e.preventDefault();
    await change('web_mission_make', {
      name: $('mk-name').value,
      repo: $('mk-repo').value,
      devHost: $('mk-devHost').value,
      prodHost: $('mk-prodHost').value,
    });
    if ($('err').hidden) {
      $('f-make').reset();
      $('mk-name').value = '';
      $('mk-repo').value = '';
    }
  });
  // Goes to the Mission or the Archived list the menu linked to (#m-<id> or #m-arch-p), opening Archived when needed.
  function jump() {
    const t = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    if (!t) return;
    if (t.id === 'm-arch-p' || t.closest('#m-arch-d')) $('m-arch-d').open = true;
    t.scrollIntoView({ block: 'start' });
    if (t.tabIndex < 0) t.tabIndex = -1;
    t.focus({ preventScroll: true });
  }
  window.addEventListener('hashchange', jump);
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('missions'));
  S.who
    .then(async (w) => {
      try {
        if (S.can(w, 'missions_make') || S.can(w, 'missions_members')) dir = await invoke('web_directory');
        draw(await invoke('web_missions'));
        jump();
      } catch (x) {
        err(String(x));
      }
    })
    .catch((x) => err(String(x)));
})();

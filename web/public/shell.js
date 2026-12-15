// shell.js - the Admin suite's frame on every signed-in page: the dreamy sky, the top bar (brand, version, the pages,
// Sign out), the footer that always says this is built with DreamSuite HE, and Suite, the small helper the pages use
// (invoke, el, err, who, ago, versions). Built with DOM calls and textContent only, never markup strings. A member
// (not the owner) sees Home, People and Help; the owner also sees Devices and Jobs and deploys.
// Flow: bridge.js signs the page in -> shell.js draws the frame on DOMContentLoaded and asks web_whoami once ->
// the page's own script awaits Suite.who and draws its panels; websam.js adds Samantha.
// Works with: web/public/bridge.js, admin.css, websam.js, home.js, devices.js, jobs.js, team.js, help.js.
(function () {
  'use strict';
  const invoke = window.__TAURI__.core.invoke;
  const PAGES = [
    { id: 'home', href: '/web/home.html', label: 'Home' },
    { id: 'devices', href: '/web/devices.html', label: 'Devices', owner: true },
    { id: 'jobs', href: '/web/jobs.html', label: 'Jobs and deploys', owner: true },
    { id: 'people', href: '/web/team.html', label: 'People' },
    { id: 'help', href: '/web/help.html', label: 'Help' },
  ];
  // Makes an element with an optional class and text.
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  // Shows one sentence in the page's error line, or hides it.
  function err(t) { const e = document.getElementById('err'); if (!e) return; e.textContent = t || ''; e.hidden = !t; }
  // A short "how long ago" for a time.
  function ago(t) {
    if (!t) return 'never';
    const s = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 1000));
    return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(t).toLocaleDateString();
  }
  // The words for how a device's version stands against this Admin's.
  const VWORDS = { same: 'up to date', behind: 'behind: update it', ahead: 'ahead: update the web Admin', old: 'too old: update it first', unknown: 'version not known yet' };
  // A small tag that shows a device's version and how it stands.
  function vtag(version, state) { return el('span', 'vtag ' + (state || 'unknown'), (version ? 'DreamSuite ' + version + ', ' : '') + (VWORDS[state] || VWORDS.unknown)); }

  const who = invoke('web_whoami');
  // The page's id (data-page on <body>), read once the body exists: this script runs in <head>.
  const pageId = () => (document.body && document.body.dataset.page) || '';

  // Draws the sky, the top bar and the footer, then marks the pages the person may open.
  function frame(me) {
    const sky = el('div', 'sky'); sky.setAttribute('aria-hidden', 'true');
    const top = el('header', 'top');
    const brand = el('a', 'brand'); brand.href = '/web/home.html';
    const mark = el('img'); mark.src = '/mark.svg'; mark.alt = ''; mark.width = 40; mark.height = 40;
    const words = el('span'); words.append(el('b', null, 'DreamSuite'), el('small', null, 'Admin suite'));
    brand.append(mark, words);
    const ver = el('span', 'ver', me && me.version ? 'v' + me.version : 'web'); ver.title = 'This web Admin runs DreamSuite ' + ((me && me.version) || '');
    const nav = el('nav', 'nav'); nav.setAttribute('aria-label', 'Admin suite');
    for (const p of PAGES) {
      if (p.owner && (!me || me.role !== 'owner')) continue;
      const a = el('a', null, p.label); a.href = p.href; if (p.id === pageId()) a.setAttribute('aria-current', 'page'); nav.append(a);
    }
    const out = el('button', 'out', 'Sign out'); out.type = 'button';
    out.addEventListener('click', async () => {
      try { await fetch('/api/signout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': await csrf() }, body: '{}' }); } catch (e) { /* signed out anyway below */ }
      location.replace('/web/start.html');
    });
    nav.append(out);
    top.append(brand, ver, nav);
    document.body.prepend(top);
    document.body.prepend(sky);
    const foot = el('footer', 'foot');
    const made = el('p'); made.append(document.createTextNode('Built with '));
    const link = el('a', null, 'DreamSuite HE'); link.href = 'https://dreamsuitehe.com'; link.rel = 'noopener'; link.target = '_blank';
    made.append(link, document.createTextNode(', the free and open source harness studio. ' + (me && me.version ? 'Version ' + me.version + '.' : '')));
    foot.append(made);
    document.body.append(foot);
  }
  // The session's CSRF token (asked again, as the bridge keeps its own copy private).
  function csrf() { return fetch('/api/state', { credentials: 'same-origin' }).then((r) => r.json()).then((s) => s.csrf || ''); }

  window.Suite = Object.freeze({ invoke, el, err, ago, vtag, VWORDS, who, get page() { return pageId(); } });
  document.addEventListener('DOMContentLoaded', () => { who.then(frame, () => frame(null)); });
})();

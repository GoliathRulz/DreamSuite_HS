// YOUR ADMIN ON THE WEB, THE HELPER. The Admin screen's card walks the owner through putting DreamSuite on the web:
// Render's Deploy page, the address and the two values made from it (DREAMSUITE_ORIGIN and the DNS record's name) with
// Copy buttons, Render's dashboard, a live check (name found, HTTPS, health check) and Open my web Admin once it
// answers.
// Flow: typing the address -> the values (made here, checked again by the app); Check -> web_site_check -> one light
// each; the address is kept in localStorage ds.web.addr (an address only, never a key or a code), and a passed check
// sets ds.web.up, which ends Home's optional to do (app.js webTodo).
// Works with: ui/index.html (#webh), lib.rs web_site_check, web_site_open and setup_fix_open (render-deploy,
// render-dashboard), watch.rs (web_origin, dns_light, web_check), ui/help.html (m-webput), ui/app.css (.web-help).
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  const KEY = 'ds.web.addr';
  let origin = '';

  // The address as the app will check it: https, a bare public name, no path (the app checks it again).
  function tidy(s) {
    s = String(s || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    try {
      const u = new URL(s);
      if (u.protocol !== 'https:' || u.pathname.replace(/\/+$/, '') || u.search || u.hash || u.port || u.username)
        return '';
      return 'https://' + u.hostname.toLowerCase();
    } catch (e) {
      return '';
    }
  }
  // The DNS record's Name: everything before the last two parts (admin for admin.example.com), or @ for the bare domain.
  function dnsName(o) {
    const parts = o.replace('https://', '').split('.');
    return parts.length > 2 ? parts.slice(0, -2).join('.') : '@';
  }
  // Shows one line under the card.
  function say(t, bad) {
    const m = $('webh-msg');
    m.textContent = t;
    m.classList.toggle('error', !!bad);
  }
  // Draws the values made from the typed address, or hides them while it is not a usable address.
  function draw() {
    origin = tidy($('webh-addr').value);
    $('webh-vals').hidden = !origin;
    if (origin) {
      $('webh-origin').textContent = origin;
      $('webh-name').textContent = dnsName(origin);
    }
    try {
      if (origin) localStorage.setItem(KEY, origin);
    } catch (e) {
      /* kept for this visit */
    }
  }
  // Runs the app's check and shows one light per part, green or red, each with its sentence.
  async function check() {
    draw();
    if (!origin) {
      say('Type the address first, starting with https:// and with nothing after the name.', true);
      return;
    }
    const b = $('webh-check');
    b.disabled = true;
    b.textContent = 'Checking...';
    say('');
    try {
      const [o, lights] = await invoke('web_site_check', { address: origin });
      const ul = $('webh-lights');
      ul.replaceChildren();
      lights.forEach((l) => {
        const li = document.createElement('li');
        li.dataset.ok = l.ok ? '1' : '0';
        const s = document.createElement('strong');
        s.textContent = (l.ok ? '✓ ' : '✗ ') + l.what + ': ';
        li.append(s, document.createTextNode(l.say));
        ul.append(li);
      });
      const all = lights.every((l) => l.ok);
      $('webh-open').disabled = !all;
      try {
        if (all) localStorage.setItem('ds.web.up', '1');
      } catch (e) {
        /* the Home to do stays */
      }
      say(
        all
          ? 'Your web Admin is up at ' + o + ". Next: make the owner with the setup code from Render's Logs."
          : 'Not up yet. Fix the first red light, then check again.',
        !all,
      );
    } catch (e) {
      say(String(e), true);
    } finally {
      b.disabled = false;
      b.textContent = 'Check my web Admin';
    }
  }
  // Copies the value the button names.
  async function copy(b) {
    const t = $(b.dataset.copy).textContent;
    try {
      await navigator.clipboard.writeText(t);
      b.textContent = 'Copied';
      setTimeout(() => {
        b.textContent = 'Copy';
      }, 1500);
    } catch (e) {
      say('Could not copy: select it and copy by hand.', true);
    }
  }

  // Hooks the card up once the page is ready.
  function start() {
    if (!$('webh') || !invoke) return;
    try {
      $('webh-addr').value = localStorage.getItem(KEY) || '';
    } catch (e) {
      /* nothing kept */
    }
    draw();
    $('webh-addr').addEventListener('input', draw);
    $('webh-addr').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        check();
      }
    });
    $('webh-check').addEventListener('click', check);
    $('webh-deploy').addEventListener('click', () =>
      invoke('setup_fix_open', { which: 'render-deploy' }).catch((e) => say(String(e), true)),
    );
    $('webh-dash').addEventListener('click', () =>
      invoke('setup_fix_open', { which: 'render-dashboard' }).catch((e) => say(String(e), true)),
    );
    $('webh-open').addEventListener('click', () => {
      if (origin) invoke('web_site_open', { address: origin }).catch((e) => say(String(e), true));
    });
    document.querySelectorAll('#webh [data-copy]').forEach((b) => b.addEventListener('click', () => copy(b)));
  }
  window.WebHelp = { tidy, dnsName };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

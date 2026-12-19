// YOUR ADMIN ON THE WEB, THE HELPER. The Admin screen's card walks the owner through putting DreamSuite on the web:
// Render's Deploy page, the address and the two values made from it (DREAMSUITE_ORIGIN and the DNS record's name) with
// Copy buttons, Render's dashboard, a live check (name found, HTTPS, health check) and Open my web Admin once it
// answers.
// Flow: typing the address -> the values (made here, checked again by the app); Check -> web_site_check -> one light
// each; the address is kept in localStorage ds.web.addr (an address only, never a key or a code), and a passed check
// sets ds.web.up, which ends Home's optional to do (app.js webTodo).
// Works with: ui/index.html (#webh), lib.rs web_site_check, web_site_open and setup_fix_open (render-deploy,
// render-dashboard), watch.rs (web_origin, dns_light, web_check), ui/help.html (m-webput), ui/app-tours.css
// (.web-help).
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
    } catch {
      return '';
    }
  }
  // The DNS record's Name: everything before the last two parts (admin for admin.example.com), or @ for the bare
  // domain.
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
    const next = tidy($('webh-addr').value);
    if (origin !== next) {
      $('webh-open').disabled = true;
      $('webh-lights').replaceChildren();
      $('verify-address-result').textContent = '';
      say('');
      if (origin)
        try {
          localStorage.removeItem('ds.web.up');
        } catch {
          /* storage disabled */
        }
    }
    origin = next;
    $('webh-vals').hidden = !origin;
    if (origin) {
      $('webh-origin').textContent = origin;
      $('webh-name').textContent = dnsName(origin);
    }
    try {
      if (origin) localStorage.setItem(KEY, origin);
    } catch {
      /* kept for this visit */
    }
  }
  // Runs the app's check and shows one light per part, green or red, each with its sentence.
  async function check() {
    draw();
    const address = origin;
    const result = $('verify-address-result');
    if (!origin) {
      result.textContent = 'Enter an HTTPS address without a path.';
      say('Type the address first, starting with https:// and with nothing after the name.', true);
      return;
    }
    const b = $('webh-check');
    if (b.disabled) return;
    b.disabled = true;
    $('verify-address').disabled = true;
    result.textContent = 'Checking DNS, HTTPS and DreamSuite…';
    b.textContent = 'Checking...';
    say('');
    try {
      const [o, lights] = await invoke('web_site_check', { address: origin });
      if (origin !== address || o !== address) return;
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
      const all = lights.length >= 3 && lights.every((l) => l.ok);
      result.textContent = all
        ? 'Server reachable. Check Web Admin above for this PC’s pairing and sync.'
        : lights
            .filter((l) => !l.ok)
            .map((l) => l.what + ' · ' + l.say)
            .join(' ') || 'Incomplete checks.';
      if (all && !$('link-addr').value) $('link-addr').value = o;
      $('webh-open').disabled = !all;
      try {
        if (all) localStorage.setItem('ds.web.up', '1');
        else localStorage.removeItem('ds.web.up');
      } catch {
        /* the Home to do stays */
      }
      say(
        all
          ? 'Your web Admin is up at ' +
              o +
              '. For a new deployment only, create the owner account. Otherwise sign in to your existing Admin.'
          : 'Not up yet. Fix the first red light, then check again.',
        !all,
      );
    } catch (e) {
      if (origin === address) {
        result.textContent = 'Address check failed. Try again.';
        $('webh-open').disabled = true;
        say(String(e), true);
      }
    } finally {
      $('verify-address').disabled = false;
      b.disabled = false;
      b.textContent = 'Check my web Admin';
    }
  }
  // Copies the value the button names.
  async function copy(b) {
    const original = b.textContent;
    const t = $(b.dataset.copy).textContent;
    try {
      await navigator.clipboard.writeText(t);
      b.textContent = 'Copied';
      setTimeout(() => {
        b.textContent = original;
      }, 1500);
    } catch {
      say('Could not copy: select it and copy by hand.', true);
    }
  }

  // Hooks the card up once the page is ready.
  function start() {
    if (!$('webh') || !invoke) return;
    try {
      $('webh-addr').value = localStorage.getItem(KEY) || '';
    } catch {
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
    $('verify-address').addEventListener('click', check);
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

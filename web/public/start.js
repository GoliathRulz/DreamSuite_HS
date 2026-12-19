// start.js - runs the web edition's front door (start.html): picks sign-in, owner setup or invite from /api/state and
// the address (#<invite>), sends each form as JSON with the site's own Origin, draws the authenticator QR code as SVG
// squares (never markup from the server), and opens the Admin suite's Home once signed in.
// Flow: load -> /api/state -> one form -> /api/signin, or /api/setup/start, /api/invite/start or /api/recover/start
// (lost authenticator) then /api/enrol/confirm.
// Works with: web/public/start.html, web/server/lib/auth.mjs, web/server/lib/routes.mjs.
(function () {
  const $ = (id) => document.getElementById(id);
  const invite = location.pathname.endsWith('/invite.html') || location.hash.length > 20 ? location.hash.slice(1) : '';
  const routes = {
    test: 'home.html#phone-panel',
    contracts: 'home.html#contract-panel',
    jobs: 'jobs.html',
    devices: 'devices.html',
    missions: 'missions.html#intake-panel',
    policy: 'home.html#policy-panel',
    bell: 'flight.html',
  };
  const alertKey = location.hash.startsWith('#alert-') ? location.hash.slice(7) : '';
  const afterSignIn = Object.hasOwn(routes, alertKey) ? '/web/' + routes[alertKey] : '/web/home.html';
  let pending = '';
  // Shows one sentence as the error, or hides it.
  const err = (t) => {
    $('err').textContent = t || '';
    $('err').hidden = !t;
  };
  // Shows one form and hides the others.
  const show = (id) => {
    for (const f of ['f-signin', 'f-recover', 'f-make', 'f-confirm']) $(f).hidden = f !== id;
    const first = $(id).querySelector('input');
    if (first) first.focus();
  };
  // Sends JSON to the server and returns its answer, or throws its sentence.
  async function post(url, value) {
    const r = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'The server answered ' + r.status + '.');
    return j;
  }
  // Draws the QR modules ('1' dark, '0' light) as SVG squares.
  function qr(svg, size, bits) {
    const ns = 'http://www.w3.org/2000/svg';
    svg.textContent = '';
    svg.setAttribute('viewBox', '-2 -2 ' + (size + 4) + ' ' + (size + 4));
    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('x', '-2');
    bg.setAttribute('y', '-2');
    bg.setAttribute('width', size + 4);
    bg.setAttribute('height', size + 4);
    bg.setAttribute('fill', '#fff');
    svg.append(bg);
    for (let i = 0; i < bits.length; i++)
      if (bits[i] === '1') {
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', i % size);
        r.setAttribute('y', Math.floor(i / size));
        r.setAttribute('width', 1);
        r.setAttribute('height', 1);
        svg.append(r);
      }
  }
  // Shows the authenticator step for a new account.
  function toConfirm(en) {
    pending = en.pending;
    qr($('cf-qr'), en.qr_size, en.qr);
    $('cf-secret').textContent = en.secret;
    $('cf-rec').textContent = '';
    for (const c of en.recovery || []) {
      const li = document.createElement('li');
      li.textContent = c;
      $('cf-rec').append(li);
    }
    show('f-confirm');
  }
  $('f-signin').addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    try {
      await post('/api/signin', {
        name: $('si-name').value.trim(),
        pass: $('si-pass').value,
        code: $('si-code').value.trim(),
      });
      location.replace(afterSignIn);
    } catch (x) {
      $('si-code').value = '';
      err(x.message);
    }
  });
  // Lost authenticator: passphrase and a recovery code start a new authenticator set-up, then the same confirm step.
  $('to-recover').addEventListener('click', () => {
    err('');
    $('rc-name').value = $('si-name').value;
    show('f-recover');
  });
  $('to-signin').addEventListener('click', () => {
    err('');
    show('f-signin');
  });
  $('f-recover').addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    try {
      toConfirm(
        await post('/api/recover/start', {
          name: $('rc-name').value.trim(),
          pass: $('rc-pass').value,
          recovery: $('rc-code').value.trim(),
        }),
      );
      $('rc-pass').value = '';
      $('rc-code').value = '';
    } catch (x) {
      err(x.message);
    }
  });
  $('f-make').addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    if ($('mk-pass').value !== $('mk-pass2').value) {
      err('The two passphrases are not the same.');
      return;
    }
    const v = { name: $('mk-name').value.trim(), pass: $('mk-pass').value };
    try {
      toConfirm(
        invite
          ? await post('/api/invite/start', { ...v, invite })
          : await post('/api/setup/start', { ...v, setupCode: $('mk-setup').value }),
      );
    } catch (x) {
      err(x.message);
    }
  });
  $('f-confirm').addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    if (!$('cf-saved').checked) {
      err('Write your recovery codes down first.');
      return;
    }
    try {
      await post('/api/enrol/confirm', { pending, code: $('cf-code').value.trim() });
      history.replaceState(null, '', '/web/start.html');
      location.replace(afterSignIn);
    } catch (x) {
      $('cf-code').value = '';
      err(x.message);
    }
  });
  fetch('/api/state', { credentials: 'same-origin' })
    .then((r) => r.json())
    .then((st) => {
      if (st.signedIn) {
        location.replace(afterSignIn);
        return;
      }
      if (invite) {
        $('mk-h').textContent = 'Join this DreamSuite';
        $('mk-hint').textContent = 'The owner invited you. Pick your name and passphrase; this link works once.';
        $('mk-setup-row').hidden = true;
        show('f-make');
        return;
      }
      if (!st.owner) {
        show('f-make');
        return;
      }
      show('f-signin');
    })
    .catch(() => err('The server cannot be reached.'));
})();

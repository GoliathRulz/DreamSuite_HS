// SEVERAL DEVICES, ONE ADMIN, THE CARD. The Admin screen's card links this DreamSuite to the owner's web Admin: the
// address (filled from the web helper's, ds.web.addr), a name for this device, the pairing code from the web's Devices
// page and this vault's 2FA Auth Code; once linked it shows where, whether the link is on, the last jobs the web asked
// for, and Unlink.
// Flow: link_status every 5 s while the Admin screen is showing; the form -> link_pair; Unlink -> link_forget. Codes
// are cleared from their boxes the moment they are sent and are never kept.
// Works with: ui/index.html (#link), lib.rs link_status / link_pair / link_forget and link_loop, link.rs,
// web/public/devices.html (the web side), ui/help.html (m-devices).
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  if (!invoke || !$('link')) return;

  // Shows one line under the card.
  const say = (t) => {
    $('link-msg').textContent = t || '';
  };
  // A time as "12 s ago" or the clock.
  function ago(t) {
    if (!t) return 'not yet';
    const s = Math.max(0, Math.round(Date.now() / 1000 - t));
    return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : new Date(t * 1000).toLocaleString();
  }
  // Draws the card from the app's link status.
  function draw(st) {
    const tag = $('link-state');
    $('link-new').hidden = st.linked;
    $('link-on').hidden = !st.linked;
    if (!st.linked) {
      tag.dataset.state = 'busy';
      tag.textContent = 'Not linked';
      if (!$('link-addr').value) $('link-addr').value = localStorage.getItem('ds.web.addr') || '';
      return;
    }
    tag.dataset.state = st.online ? 'ok' : 'bad';
    tag.textContent = st.online ? 'Linked and on' : 'Linked, not connected now';
    $('link-where').textContent =
      'This device is "' +
      st.name +
      '" on ' +
      st.origin +
      '. Last got through: ' +
      ago(st.last_ok) +
      '.' +
      (st.error ? ' ' + st.error : '');
    $('link-recent').replaceChildren(
      ...(st.recent || []).map((r) => {
        const li = document.createElement('li');
        li.dataset.ok = r.ok ? '1' : '0';
        const b = document.createElement('strong');
        b.textContent = r.ok ? 'Done: ' : 'Did not run: ';
        li.append(b, document.createTextNode(r.title + (r.text ? ' (' + r.text + ')' : '') + ', ' + ago(r.at)));
        return li;
      }),
    );
  }
  // Asks the app how the link stands, quietly.
  async function refresh() {
    try {
      draw(await invoke('link_status'));
    } catch {
      /* the app is locked: the lock screen says so */
    }
  }
  $('link-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    say('');
    const code = $('link-code').value.trim();
    $('link-code').value = '';
    const pair = $('link-pair').value.trim();
    $('link-pair').value = '';
    $('link-go').disabled = true;
    say('Linking...');
    try {
      draw(
        await invoke('link_pair', { address: $('link-addr').value, pairCode: pair, name: $('link-name').value, code }),
      );
      say("Linked. It shows on your web Admin's Devices page in a few seconds.");
    } catch (x) {
      say(String(x));
    } finally {
      $('link-go').disabled = false;
    }
  });
  $('link-forget').addEventListener('submit', async (e) => {
    e.preventDefault();
    say('');
    const code = $('link-fcode').value.trim();
    $('link-fcode').value = '';
    try {
      draw(await invoke('link_forget', { code }));
      say('Unlinked. Pair again any time with a new code from the Devices page.');
    } catch (x) {
      say(String(x));
    }
  });
  refresh();
  setInterval(() => {
    if (!document.hidden && !$('link').closest('[hidden]')) refresh();
  }, 5000);
})();

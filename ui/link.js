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
  let linkedOrigin = '';
  // Check the paired server independently of the optional setup form.
  $('verify-linked').onclick = async () => {
    const address = linkedOrigin;
    const result = $('verify-result');
    const b = $('verify-linked');
    b.disabled = true;
    result.textContent = 'Checking the address, secure connection and PC sync…';
    try {
      const [site, lights] = await invoke('web_site_check', { address });
      const status = await invoke('link_status');
      if (linkedOrigin !== address) return;
      draw(status);
      if (!status.linked || status.origin !== address || site !== address) {
        result.textContent = 'Connection changed. Check again.';
        return;
      }
      const failed = lights.filter((l) => !l.ok);
      result.textContent =
        (failed.length
          ? failed.map((l) => l.what + ' · ' + l.say).join(' ')
          : lights.length >= 3
            ? 'DNS, HTTPS and server health passed.'
            : 'Server checks incomplete.') +
        ' Paired. ' +
        (status.online ? 'Online. ' : 'Waiting to reconnect. ') +
        'Last successful sync · ' +
        ago(status.last_ok) +
        '. Check individual reports in Admin.';
    } catch {
      result.textContent = 'Verification unavailable. Check your network and unlock the vault, then retry.';
    } finally {
      b.disabled = false;
    }
  };
  $('linked-open').onclick = () => {
    if (linkedOrigin) invoke('link_admin_open').catch((e) => say(String(e)));
  };
  $('disconnect-panel').ontoggle = () => {
    if (!$('disconnect-panel').open) $('link-fcode').value = '';
  };
  // Draws the card from the app's link status.
  function draw(st) {
    const tag = $('link-state');
    $('link-new').hidden = st.linked;
    $('link-on').hidden = !st.linked;
    if (linkedOrigin !== st.origin || !st.linked) $('verify-result').textContent = '';
    if (!st.linked) {
      if (linkedOrigin) {
        $('link-addr').value = linkedOrigin;
        $('link-go').textContent = 'Reconnect this PC';
        $('pair-panel').open = true;
        $('disconnect-panel').open = false;
        linkedOrigin = '';
      }
      tag.dataset.state = 'busy';
      tag.textContent = 'Not linked';
      if (!$('link-addr').value) $('link-addr').value = localStorage.getItem('ds.web.addr') || '';
      return;
    }
    if (!linkedOrigin) {
      $('webh').open = false;
      $('pair-panel').open = false;
    }
    linkedOrigin = st.origin;
    tag.dataset.state = st.online ? 'ok' : 'bad';
    tag.textContent = st.online ? 'Linked and on' : 'Linked · waiting to reconnect. Keep the vault open.';
    $('link-where').textContent =
      'This device is "' +
      st.name +
      '" on ' +
      st.origin +
      '. Last successful sync · ' +
      ago(st.last_ok) +
      '.' +
      (st.error ? ' ' + st.error : '') +
      (st.reportPending
        ? ' Section 508 receipt pending. Check the Mission name and your membership in Admin. This PC will retry in five minutes.'
        : '');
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
      say('Disconnected. Reconnect with a new code from Devices.');
    } catch (x) {
      say(String(x));
    }
  });
  refresh();
  setInterval(() => {
    if (!document.hidden && !$('link').closest('[hidden]')) refresh();
  }, 5000);
})();

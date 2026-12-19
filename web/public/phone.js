// Enable or remove alerts for this browser and signed-in account.
// Flow: explicit browser permission and a fresh code before registration.
// Works with: phone.mjs and alerts-worker.js.
(function () {
  const S = window.Suite;
  const el = (id) => document.getElementById('phone-' + id);
  const message = (t) => {
    el('status').textContent = t;
  };
  S.who
    .then(async (me) => {
      if (!me || me.role === 'client') return;
      el('panel').hidden = false;
      el('recover').onsubmit = async (event) => {
        event.preventDefault();
        const code = el('fresh').value;
        const form = event.currentTarget;
        form.reset();
        const button = form.querySelector('button');
        button.disabled = true;
        try {
          const r = await S.invoke('web_lost_phone', { code, confirm: true });
          el('result').textContent =
            `Signed out ${r.sessions} other sessions. Removed ${r.phones} phone registrations and ${r.pairs} pairing codes. Cancelled ${r.orders} work orders, ${r.jobs} jobs, ${r.intake} intake requests and ${r.contracts} contract reviews. Check Devices for ${r.claimed} claims or dispatched jobs. Replace the lost authenticator and review account activity. Reload to enable alerts on a trusted phone.`;
          message('Phone registrations removed. Previously sent alerts may still arrive.');
          el('enable').hidden = el('remove').hidden = true;
        } catch (e) {
          el('result').textContent = String(e);
        } finally {
          button.disabled = false;
        }
      };
      if (location.hash === '#phone-panel') el('panel').open = true;
      if (!window.isSecureContext || !navigator.serviceWorker || !window.PushManager || !window.Notification) {
        message('Use HTTPS. On iPhone, add Admin to your Home Screen, then open it from there.');
        return;
      }
      const old = await navigator.serviceWorker.getRegistration('/web/');
      let sub = await old?.pushManager.getSubscription();
      const state = await S.invoke('web_phone', { endpoint: sub?.endpoint });
      // Keep browser controls consistent with server enrollment.
      function show(on) {
        el('enable').hidden = on || !state.available;
        el('remove').hidden = !sub;
        message(
          on
            ? 'Alerts on for this account on this phone.'
            : !state.available
              ? 'Alerts unavailable. Check HTTPS and team settings.'
              : 'Alerts off. Enable them to receive a test notification.',
        );
      }
      show(state.registered);
      el('remove').onclick = async () => {
        try {
          await S.invoke('web_phone', { action: 'remove', endpoint: sub.endpoint });
          await sub.unsubscribe();
          sub = null;
          show(false);
        } catch (e) {
          message(String(e));
        }
      };
      el('enable').onsubmit = async (e) => {
        e.preventDefault();
        const code = el('code').value;
        el('code').value = '';
        try {
          if ((await Notification.requestPermission()) !== 'granted') {
            message('Allow notifications in your browser settings first.');
            return;
          }
          await navigator.serviceWorker.register('/web/alerts-worker.js', { scope: '/web/' });
          const reg = await navigator.serviceWorker.ready;
          sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: state.key });
          const result = await S.invoke('web_phone', { action: 'enable', sub: sub.toJSON(), code });
          show(result.registered);
        } catch (e) {
          message(String(e));
        }
      };
    })
    .catch((e) => message(String(e)));
})();

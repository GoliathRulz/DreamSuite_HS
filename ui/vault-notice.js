// Show a work or read choice and warn before protected actions. Native checks remain authoritative.
// Flow: use existing vault updates and refresh after focus or navigation. Never retain credentials.
// Works with: app-vault.js, app-start.js and the main stage in index.html.
(() => {
  const $ = (id) => document.getElementById(id);
  const wrap = $('vault-notice');
  let reading = false,
    version = 0,
    status = null,
    where = 'home';
  // Passive reference pages do not keep a warning after the startup choice.
  const passive = new Set(['help', 'brief', 'map', 'speed', 'line']);
  // Keep the warning visible on protected screens even after choosing to browse.
  function render() {
    const offer = status?.exists && !reading;
    wrap.hidden =
      !status || !!status.open || (!offer && passive.has(where)) || document.body.classList.contains('demo');
    $('vault-read').hidden = !offer;
    $('vault-work').textContent = status?.exists ? 'Open vault for work' : 'Set up vault';
    $('vault-head').textContent = status?.exists ? 'Vault locked' : 'Set up your key vault';
    $('vault-note').textContent = offer
      ? 'Working today? Open your vault first. You can browse without unlocking.'
      : 'Open the vault before protected actions. You can still read this page.';
  }
  // Ignore results that predate a newer vault action.
  function update(value) {
    version++;
    status = { open: !!value.open, exists: !!value.exists || !!value.open };
    const words = status.open ? 'Open' : status.exists ? 'Locked' : 'Not made yet';
    $('sb-vault').textContent = 'Vault: ' + words.toLowerCase();
    for (const id of ['vault-state', 'keys-vault-state']) {
      $(id).textContent = 'Status: ' + words;
      $(id).dataset.state = status.open ? 'ok' : status.exists ? 'bad' : 'busy';
    }
    if (status.open) reading = false;
    render();
  }
  // Check again after the owner returns from another window.
  async function refresh() {
    if (!window.DS || document.hidden) return;
    const n = ++version;
    try {
      const state = await window.__TAURI__.core.invoke('vault_status');
      if (n === version) update(state);
    } catch {
      /* A locked window cannot read the vault. Retry on focus. */
    }
  }
  $('vault-work').onclick = () => window.DS.openVault();
  $('vault-read').onclick = () => {
    reading = true;
    render();
    $('view-title').focus();
  };
  document.addEventListener('linetab', (e) => {
    where = e.detail;
    render();
    refresh();
  });
  document.addEventListener('vault-state-changed', (e) => update(e.detail));
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  // Catch idle expiry even when the user stays on one tab.
  setInterval(refresh, 60000);
})();

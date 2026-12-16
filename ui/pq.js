// POST-QUANTUM: the Security screen's Post-quantum tab. Shows whether the app's HTTPS offers the hybrid key exchange
// first and whether this PC is linked to a web Admin (its calls then carry the ML-DSA signature too), and checks the
// key exchange a server agrees to: the linked Admin's host unless another is typed.
// Flow: the tab opening -> pq_status; Check it -> post_quantum_check(host) -> one line of what was agreed.
// Works with: src-tauri/src/commands/pq.rs, src-tauri/src/pqtls.rs, ui/index.html (#sec-p-pq), docs/POST-QUANTUM.md.
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);

  // Reads what is set and fills the tab.
  async function load() {
    try {
      const s = await invoke('pq_status');
      $('pq-tls').textContent = s.tls_hybrid ? 'Hybrid, X25519MLKEM768 first' : 'Not hybrid: tell us';
      $('pq-link').textContent = s.admin_host ? 'Ed25519 + ML-DSA-65' : 'Not linked';
      if (!$('pq-host').value) $('pq-host').value = s.admin_host || '';
    } catch (err) {
      $('pq-msg').textContent = String(err);
    }
  }

  // Hooks up the tab once the page is ready.
  function wire() {
    if (!invoke || !$('sec-p-pq')) return;
    $('sec-t-pq').addEventListener('click', load);
    $('pq-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = $('pq-go');
      b.disabled = true;
      $('pq-msg').textContent = 'Checking...';
      try {
        const f = await invoke('post_quantum_check', { host: $('pq-host').value });
        $('pq-msg').textContent = f.hybrid
          ? f.host + ' agreed to ' + f.group + ' (hybrid post-quantum) over ' + f.tls + '.'
          : f.host + ' agreed to ' + f.group + ' over ' + f.tls + ': it does not offer post-quantum key exchange yet.';
      } catch (err) {
        $('pq-msg').textContent = String(err);
      } finally {
        b.disabled = false;
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();

// POST-QUANTUM: the Security screen's Post-quantum tab. Shows whether the app's HTTPS offers the hybrid key exchange
// first and whether this PC is linked to a web Admin (its calls then carry the ML-DSA signature too); sets the
// Mission on board's encryption level (Post-quantum unless picked otherwise), scans its code and settings against it,
// and checks a live server: the linked Admin's host unless another is typed.
// Flow: the tab opening -> pq_status + crypto_state; a level -> Apply (a lower one with the code) -> crypto_set;
// Scan -> crypto_scan; Check it -> crypto_server (post_quantum_check, said to be partial, when the kit's cannot run).
// Works with: src-tauri/src/commands/pq.rs, commands/crypto.rs, src-tauri/src/pqtls.rs, ui/index.html (#sec-p-pq),
// docs/POST-QUANTUM.md, kit crypto/LEVELS.md.
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  // The levels' names as people read them.
  const NAMES = { pq: 'Post-quantum', modern: 'Modern', compatible: 'Compatible' };
  // The level the Mission on board asks for, once read.
  let level = 'pq';

  // Puts one line in a list, as text only.
  function line(list, text, cls) {
    const li = document.createElement('li');
    li.textContent = text;
    if (cls) li.className = cls;
    list.appendChild(li);
  }

  // Shows the Mission's level, its step-downs and whether the check runs.
  function drawState(s) {
    const steps = $('cr-steps');
    steps.textContent = '';
    if (!s || s.ok === false) {
      $('cr-state').textContent =
        s && s.reason === 'config-broken'
          ? 'crypto.config.json in this Mission cannot be read: fix or remove it.'
          : s && s.reason === 'level-unknown'
            ? 'crypto.config.json asks for a level DreamSuite does not know: pick Post-quantum, Modern or Compatible and press Apply.'
            : 'Board a Mission to set its level.';
      steps.hidden = true;
      return;
    }
    level = s.level;
    document.querySelectorAll('input[name="cr-level"]').forEach((r) => (r.checked = r.value === s.level));
    let text = NAMES[s.level] + (s.from === 'default' ? ' (the default)' : '') + '.';
    if (!s.installed) text += ' This Mission has an older kit: update its harness to check it.';
    else text += s.on ? ' Checked with every run.' : ' Not checked yet: pick a level and press Apply to add the check.';
    $('cr-state').textContent = text;
    for (const d of s.stepDowns || [])
      line(steps, d.path + ' steps down to ' + (NAMES[d.level] || d.level) + ': ' + d.reason);
    steps.hidden = !(s.stepDowns || []).length;
  }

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
    try {
      drawState(await invoke('crypto_state'));
    } catch {
      drawState(null);
    }
  }

  // How strong each level is, and what a step down gives up, in plain words.
  const RANK = { compatible: 1, modern: 2, pq: 3 };
  const LOSS = {
    modern: 'Modern drops the requirement for post-quantum key exchange: traffic recorded today could be read later.',
    compatible:
      'Compatible allows TLS 1.2, so older and weaker connections are accepted, and post-quantum is not required.',
  };

  // The level the person has picked in the group, not yet applied.
  function picked() {
    const r = document.querySelector('input[name="cr-level"]:checked');
    return r ? r.value : level;
  }

  // Shows Apply for a new pick; a lower level also shows what is lost and asks for the 2FA Auth Code.
  function preview() {
    const v = picked();
    const lower = (RANK[v] || 0) < (RANK[level] || 3);
    $('cr-apply').hidden = v === level;
    $('cr-loss').textContent = lower ? LOSS[v] + ' Lowering it takes your 2FA Auth Code.' : '';
    $('cr-loss').hidden = !lower;
    $('cr-code-l').hidden = !lower;
    $('cr-code').value = '';
  }

  // Puts the group back on the level the Mission has.
  function undo() {
    document.querySelectorAll('input[name="cr-level"]').forEach((r) => (r.checked = r.value === level));
    preview();
  }

  // Applies the picked level (with the code when it is lower) and shows what changed.
  async function apply() {
    const v = picked();
    const b = $('cr-go');
    b.disabled = true;
    try {
      const code = $('cr-code-l').hidden ? null : $('cr-code').value.trim();
      const r = await invoke('crypto_set', { level: v, code });
      if (r.ok === false) {
        $('cr-state').textContent =
          r.reason === 'install-first' ? 'Set up this Mission first: its harness is not installed.' : String(r.reason);
        return;
      }
      drawState(await invoke('crypto_state'));
      preview();
    } catch (err) {
      $('cr-state').textContent = String(err);
    } finally {
      b.disabled = false;
    }
  }

  // Scans the Mission and lists what blocks, what warns, the waivers and the platform's limits.
  async function scan() {
    const list = $('cr-found');
    const b = $('cr-scan');
    b.disabled = true;
    list.textContent = '';
    list.hidden = false;
    line(list, 'Scanning...');
    try {
      const r = await invoke('crypto_scan');
      list.textContent = '';
      if (r.reason) {
        line(list, r.message || String(r.reason), 'bad');
        return;
      }
      line(
        list,
        r.ok ? 'Meets ' + NAMES[r.level] + '.' : r.blocked + ' to fix before it meets ' + NAMES[r.level] + '.',
        r.ok ? 'good' : 'bad',
      );
      for (const f of r.findings)
        line(
          list,
          (f.severity === 'block' ? 'Fix: ' : 'Look: ') + f.file + ' line ' + f.line + ', ' + f.what,
          f.severity === 'block' ? 'bad' : 'warn',
        );
      for (const w of r.waivers) line(list, 'Allowed: ' + w.file + ' line ' + w.line + ', ' + w.reason);
      for (const n of r.notes) line(list, n.text, n.severity === 'warn' ? 'warn' : '');
    } catch (err) {
      list.textContent = '';
      line(list, String(err), 'bad');
    } finally {
      b.disabled = false;
    }
  }

  // Says what one server check found, in plain words.
  function serverText(r) {
    const h = r.handshakes;
    const parts = [
      r.target +
        ': ' +
        (h.pq.ok ? 'offers post-quantum key exchange (' + h.pq.group + ')' : 'no post-quantum key exchange'),
    ];
    parts.push(
      'TLS 1.3 ' +
        (h.t13.ok ? 'yes' : 'no') +
        ', TLS 1.2 ' +
        (h.t12.ok ? 'yes' : 'no') +
        ', TLS 1.1 ' +
        (h.t11.ok ? 'yes' : 'no'),
    );
    const who = h.t13.issuer || h.t12.issuer;
    if (who) parts.push('certificate from ' + who);
    for (const f of r.findings) if (f.severity !== 'warn') parts.push(f.what);
    parts.push(r.ok ? 'meets ' + NAMES[r.level] : 'does not meet ' + NAMES[r.level]);
    return parts.join('. ') + '.';
  }

  // Hooks up the tab once the page is ready.
  function wire() {
    if (!invoke || !$('sec-p-pq')) return;
    $('sec-t-pq').addEventListener('click', load);
    $('cr-levels').addEventListener('change', preview);
    $('cr-go').addEventListener('click', apply);
    $('cr-undo').addEventListener('click', undo);
    $('cr-scan').addEventListener('click', scan);
    $('pq-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = $('pq-go');
      const host = $('pq-host').value;
      b.disabled = true;
      $('pq-msg').textContent = 'Checking...';
      try {
        $('pq-msg').textContent = serverText(await invoke('crypto_server', { host, level }));
      } catch {
        try {
          const f = await invoke('post_quantum_check', { host });
          $('pq-msg').textContent =
            'The full check could not run, so this is only a partial answer: ' +
            (f.hybrid
              ? f.host + ' agreed to ' + f.group + ' (hybrid post-quantum) over ' + f.tls + '.'
              : f.host +
                ' agreed to ' +
                f.group +
                ' over ' +
                f.tls +
                ': it does not offer post-quantum key exchange yet.');
        } catch (err2) {
          $('pq-msg').textContent = String(err2);
        }
      } finally {
        b.disabled = false;
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();

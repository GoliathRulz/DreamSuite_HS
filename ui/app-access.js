// Inspect agent permissions and revoke reviewed handles on this PC.
// Flow: Security opens Agent keys, reads a snapshot and submits a selection and a fresh code.
// Works with: app-security.js, index.html and commands/keys_and_views.rs.
// Bind once and redraw when the user refreshes or changes access.
window.wireAgentAccess = function (keys) {
  'use strict';
  const { $, invoke } = window.DSApp;
  // A selection is a snapshot, so confirming it cannot affect a later grant.
  let selection = [];
  // Drop the typed code and return focus to a stable control.
  function cancelAccess() {
    selection = [];
    $('access-code').value = '';
    $('access-confirm').hidden = true;
    $('access-refresh').focus();
  }
  // Offer only revocation, never a way to extend or create a grant.
  function accessButton(label, rows) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ghost';
    b.textContent = label;
    b.addEventListener('click', () => {
      selection = rows.map((r) => r.id);
      $('access-scope').textContent = 'Revoke ' + rows.map((r) => r.agent + ' / ' + r.action).join(', ') + '?';
      $('access-code').value = '';
      $('access-confirm').hidden = false;
      $('access-code').focus();
    });
    return b;
  }
  // Plain text only, including Mission names and client labels.
  function accessView(v) {
    const rows = v.grants || [];
    const list = $('access-current');
    list.replaceChildren();
    const count = document.createElement('p');
    count.textContent =
      rows.length +
      ' reusable grants at ' +
      new Date().toLocaleTimeString() +
      '. See the audit log below for decisions and use.';
    list.append(count);
    if (rows.length) list.append(accessButton('Revoke all on this PC', rows));
    for (const agent of new Set(rows.map((r) => r.agent))) {
      const group = rows.filter((r) => r.agent === agent);
      const p = document.createElement('p');
      p.append(accessButton('Revoke all for ' + agent, group));
      list.append(p);
      for (const r of group) {
        const line = document.createElement('p');
        line.append(
          agent +
            ' / ' +
            r.action.replaceAll('_', ' ') +
            ' until about ' +
            new Date(Date.now() + r.remaining * 1000).toLocaleTimeString() +
            ' ',
          accessButton('Revoke ' + r.action.replaceAll('_', ' ') + ' for ' + agent, [r]),
        );
        list.append(line);
      }
    }
    const audit = v.baseline || {};
    const results = $('access-results');
    const when = (t) => new Date(t * 1000).toLocaleString();
    const labels = {
      full: 'Full access setting',
      silent: 'Approval prompts disabled',
      workspace: 'Workspace writes',
      read: 'Read only',
      bypass: 'Bypass requested (may be ignored)',
      custom: 'Review custom rules',
      network: 'Network access',
      extra: 'Additional folders',
      shell: 'Shell rules',
      write: 'File changes',
      files: 'File reads',
      auto: 'Automatic decisions',
      edits: 'Accept edits',
      allow: 'Allow rules',
      deny: 'Deny rules',
      ask: 'Ask rules',
    };
    const records = audit.rows || [];
    $('access-summary').textContent =
      'Client settings audit / ' +
      (audit.at ? when(audit.at) : 'No scan yet') +
      ' / ' +
      records.filter((r) => r.changed).length +
      ' changed, ' +
      records.filter((r) => r.state === 'unknown').length +
      ' unreadable';
    results.replaceChildren(
      ...records.map((r) => {
        const li = document.createElement('li');
        li.textContent = [
          r.agent,
          r.mission,
          r.source,
          r.state === 'missing' ? 'File absent' : r.state === 'unknown' ? 'Unreadable' : 'Checked',
          ...(r.flags || []).map((x) => labels[x] || x),
          r.verified ? 'Verified ' + when(r.verified) : 'No verified result',
          r.changed ? 'Changed ' + when(r.changed) : '',
        ]
          .filter(Boolean)
          .join(' / ');
        return li;
      }),
    );
  }
  $('access-cancel').addEventListener('click', cancelAccess);
  $('access-refresh').addEventListener('click', () => {
    cancelAccess();
    keys();
  });
  $('access-scan').addEventListener('click', async () => {
    const msg = $('access-feedback');
    msg.textContent = 'Checking client settings...';
    try {
      await invoke('access_scan');
      await keys();
      msg.textContent = 'Check complete. Review the client settings audit.';
    } catch (err) {
      msg.textContent = String(err);
    }
  });
  $('access-accept').addEventListener('click', async () => {
    const code = $('access-code').value.trim();
    $('access-code').value = '';
    const msg = $('access-feedback');
    if (!/^\d{6}$/.test(code)) {
      msg.textContent = 'Enter a fresh six-digit code.';
      $('access-code').focus();
      return;
    }
    const ids = selection;
    cancelAccess();
    try {
      const n = await invoke('key_revoke', { ids, code });
      msg.textContent =
        'Revoked ' + n + ' of ' + ids.length + ' selected grants. Expired or replaced grants are skipped.';
    } catch (err) {
      msg.textContent = String(err);
    }
    await keys();
  });
  return accessView;
};

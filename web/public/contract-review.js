// Phone review of work contracts on the owner's paired PCs.
// Flow: check status, open a snapshot, submit an explicit decision and confirm pickup.
// Works with: home.html and contracts.mjs.
(function () {
  const S = window.Suite;
  const panel = document.getElementById('contract-panel');
  const list = document.getElementById('contract-list');
  const status = document.getElementById('contract-status');
  const refresh = document.getElementById('contract-refresh');
  const names = {
    waiting: 'Needs your review',
    approved: 'Approved, waiting for PC',
    applied: 'Applied on PC',
    declined: 'Declined',
    expired: 'Expired',
    stale: 'Changed on PC',
  };
  let busy = false;
  // Inputs remain separate so a code cannot be submitted against the wrong row.
  function card(r) {
    const row = S.el('details', 'card');
    const w = r.work;
    row.append(
      S.el(
        'summary',
        null,
        names[r.state] + ' · ' + r.name + ' · ' + (w ? w.mission + ' / ' + w.title : r.id.slice(0, 10)),
      ),
    );
    row.append(S.el('p', 'hint', 'Request ' + r.id.slice(0, 10) + ' · Revision ' + r.revision.slice(0, 12)));
    if (r.decided) row.append(S.el('p', null, 'Decision recorded ' + new Date(r.decided).toLocaleString()));
    if (r.report)
      row.append(
        S.el(
          'p',
          null,
          'One precheck and report · ' +
            (r.result || (r.state === 'approved' ? 'Waiting for PC' : 'No confirmed result')),
        ),
      );
    if (!w) return row;
    row.append(S.el('p', 'hint', 'Private work details. Do not screenshot or forward.'));
    for (const [key, label] of Object.entries({
      contract: 'Contract',
      need: 'Your decision',
      scope: 'Scope',
      done: 'Completion criteria',
      checks: 'Checks',
      waits_on: 'Depends on',
    }))
      row.append(S.el('p', null, label + ' · ' + (w[key] || 'Not specified')));
    row.append(
      S.el(
        'p',
        null,
        'Expires ' +
          new Date(r.expires).toLocaleString() +
          '. Approval agrees to this scope only. Crew assignments, completion and release require separate decisions.',
      ),
    );
    if (w.head)
      row.append(
        S.el(
          'p',
          null,
          'Optional order · Run the project tests once on commit ' +
            w.head +
            ' with the local reporting key. Only approve trusted project code. This starts immediately on pickup.',
        ),
      );
    const label = S.el('label', null, '2FA Auth Code for ' + w.title);
    const input = S.el('input');
    input.type = 'password';
    input.inputMode = 'numeric';
    input.autocomplete = 'one-time-code';
    input.maxLength = 6;
    label.append(input);
    row.append(label);
    for (const [action, title] of [
      ['approve', 'Approve contract'],
      ...(w.head ? [['approve-check', 'Approve and run one precheck']] : []),
      ['decline', 'Decline'],
    ]) {
      const button = S.el('button', null, title);
      button.type = 'button';
      button.onclick = () => {
        if (!/^\d{6}$/.test(input.value)) {
          status.textContent = 'Enter your six-digit code.';
          input.focus();
          return;
        }
        const code = input.value;
        input.value = '';
        load({ action, id: r.id, revision: r.revision, head: w.head, code });
      };
      row.append(button);
    }
    row.addEventListener('toggle', () => {
      if (!row.open) input.value = '';
    });
    return row;
  }
  // Keep the open contract still while the user reads.
  async function load(args = {}, background = false) {
    if (busy) return;
    busy = true;
    refresh.disabled = true;
    list.inert = true;
    try {
      const rows = await S.invoke('web_contracts', args);
      if (background && list.querySelector('details[open]')) return;
      const n = rows.filter((r) => r.state === 'waiting').length;
      list.replaceChildren(...rows.map(card));
      status.textContent =
        (args.action ? 'Decision saved. ' : '') + (n ? n + ' awaiting your review.' : 'No contracts awaiting review.');
      if (args.action) status.focus();
    } catch (e) {
      status.textContent = String(e);
    } finally {
      busy = false;
      refresh.disabled = false;
      list.inert = false;
    }
  }
  S.who
    .then((me) => {
      if (!['owner', 'admin'].includes(me?.role) || !S.can(me, 'missions_make')) return;
      panel.hidden = false;
      refresh.onclick = () => load();
      load();
      setInterval(() => {
        if (!document.hidden && !list.querySelector('details[open]')) load({}, true);
      }, 60000);
    })
    .catch(S.err);
})();

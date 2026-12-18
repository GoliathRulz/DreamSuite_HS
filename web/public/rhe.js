// Review Common Core and Mission rules without changing the base RHE process.
// Flow: load assigned scopes, review evidence and send explicit decisions with 2FA.
// Works with: missions.html and server/lib/rhe.mjs.
(function () {
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const scope = $('rhe-scope');
  const status = $('rhe-status');
  let ticket = 0;
  // Ignore late replies after switching Missions.
  async function refresh() {
    const key = ++ticket;
    const selected = scope.value || 'core';
    const data = await S.invoke('web_rhe_view', { scope: selected });
    if (key !== ticket) return;
    scope.replaceChildren(new Option('Common Core', 'core'), ...data.missions.map((m) => new Option(m.name, m.id)));
    scope.value = selected;
    $('rhe-mode').textContent = data.team ? 'Team review applies.' : 'Solo. The owner can approve their own proposals.';
    $('tech').hidden = !data.team || selected === 'core';
    $('host-request').hidden = !data.edit;
    $('tech-form').hidden = !data.edit;
    const list = $('tech-list');
    list.replaceChildren();
    for (const t of data.tech) {
      const row = S.el('article', 'card');
      row.append(S.el('h3', null, t.name + ' / ' + t.state), S.el('p', null, t.component + ' / ' + t.reason));
      if (data.manager) {
        const form = S.el('form');
        const note = S.el('textarea');
        const code = S.el('input');
        code.autocomplete = 'one-time-code';
        code.maxLength = 6;
        for (const [title, input] of [
          ['Decision reason', note],
          ['2FA Auth Code', code],
        ]) {
          const label = S.el('label', null, title);
          label.append(input);
          form.append(label);
        }
        for (const [state, title] of [
          ['approved', t.name.startsWith('server ') ? 'Approve ' + t.name : 'Approve production'],
          ['rejected', t.name.startsWith('server ') ? 'Reject ' + t.name : 'Reject production'],
          ['removed', 'Confirm removal'],
        ]) {
          if (t.state === state) continue;
          const action = S.el('button', null, title);
          action.type = 'button';
          action.onclick = async () => {
            const args = { scope: selected, id: t.id, previous: t.state, state, reason: note.value, code: code.value };
            code.value = '';
            try {
              await S.invoke('web_technology', args);
              await refresh();
              status.textContent = 'Technology decision recorded.';
            } catch (x) {
              status.textContent = String(x);
            }
          };
          form.append(action);
        }
        row.append(form);
      }
      list.append(row);
    }
    $('rhe-new').hidden = !data.edit;
    $('rhe-revoke').hidden = !data.manager;
    $('rhe-active').replaceChildren(
      ...data.current.map((r) =>
        S.el(
          'li',
          null,
          (r.scope === 'core' ? 'Common Core' : 'Mission') + ' / ' + r.rule + ' v' + r.version + ' / ' + r.body,
        ),
      ),
    );
    $('rhe-count').textContent = data.current.length
      ? 'Published additions to RHE'
      : 'Only base RHE applies. No additions published.';
    const history = $('rhe-history');
    history.replaceChildren();
    for (const r of data.history) {
      const card = S.el('article', 'card');
      card.append(
        S.el('h4', null, r.rule + ' / ' + (r.retire ? 'Revocation' : 'Revision') + ' ' + r.id + ' / ' + r.state),
        S.el('p', null, r.body),
        S.el('p', 'hint', 'Proposed by ' + r.proposer + ' on ' + new Date(r.created).toLocaleDateString()),
      );
      for (const [name, text] of Object.entries(r.evidence)) card.append(S.el('p', null, name + ' / ' + text));
      if (r.reviewer) card.append(S.el('p', null, r.reviewer + ' / ' + r.reason));
      if (r.state === 'pending' && data.edit && ((selected !== 'core' && !r.retire) || data.manager)) {
        const f = S.el('form');
        const reason = S.el('textarea');
        const code = S.el('input');
        const check = S.el('input');
        check.type = 'checkbox';
        code.inputMode = 'numeric';
        code.autocomplete = 'one-time-code';
        code.maxLength = 6;
        for (const [label, input] of [
          ['Decision reason', reason],
          ['2FA Auth Code', code],
          ['I verified the failure, test, result and scope', check],
        ]) {
          const l = S.el('label', null, label);
          l.append(input);
          f.append(l);
        }
        const reject = S.el('button', null, 'Reject');
        const accept = S.el('button', null, 'Approve');
        accept.disabled = data.team && selected === 'core' && r.author === data.account;
        f.append(reject, accept);
        f.onsubmit = async (e) => {
          e.preventDefault();
          const args = {
            id: r.id,
            approve: e.submitter === accept,
            reason: reason.value,
            verified: check.checked,
            code: code.value,
          };
          code.value = '';
          try {
            await S.invoke('web_rhe_decide', args);
            await refresh();
            status.textContent = 'Decision saved.';
          } catch (x) {
            status.textContent = String(x);
          }
        };
        card.append(f);
      }
      history.append(card);
    }
    $('rhe-panel').hidden = false;
  }
  $('host-request').onsubmit = $('tech-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    try {
      await S.invoke('web_technology', { scope: scope.value, ...Object.fromEntries(new FormData(f)) });
      f.reset();
      await refresh();
      status.textContent =
        f.id === 'host-request'
          ? 'Server request sent for review. No resources created.'
          : 'Trial recorded. Production held.';
    } catch (x) {
      status.textContent = String(x);
    }
  };
  scope.onchange = () => {
    $('host-request').reset();
    $('tech-form').reset();
    $('tech').hidden = true;
    $('rhe-new').reset();
    status.textContent = '';
    $('rhe-history').replaceChildren();
    $('rhe-active').replaceChildren();
    refresh().catch(S.err);
  };
  $('rhe-new').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const args = Object.fromEntries(new FormData(f));
    try {
      await S.invoke('web_rhe_propose', { ...args, scope: scope.value, retire: args.retire === 'on' });
      f.reset();
      await refresh();
      status.textContent = 'Proposed for review. Published rules are unchanged.';
    } catch (x) {
      status.textContent = String(x);
    }
  };
  S.who.then(refresh).catch(S.err);
})();

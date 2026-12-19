// Admin-only review for new Mission requests. Never trust display text from a PC.
// Flow: fetch current state, show the scope, submit one decision, then refresh.
// Works with: missions.html and server/lib/intake.mjs.
(function () {
  const S = window.Suite;
  const $ = (id) => document.getElementById(id);
  const say = $('intake-message');
  let busy = false;
  // Each decision has a separate, explicitly labelled, short-lived code field.
  function controls(row, actions, scope, label) {
    const form = S.el('form');
    const field = S.el('label', null, '2FA Auth Code for ' + label);
    const input = S.el('input');
    input.type = 'password';
    input.inputMode = 'numeric';
    input.autocomplete = 'one-time-code';
    input.pattern = '[0-9]{6}';
    input.maxLength = 6;
    input.required = true;
    field.append(input);
    form.append(field);
    if (actions.capacity) {
      const label = S.el('label', null, 'Active Missions per workspace');
      const limit = S.el('input');
      Object.assign(limit, {
        type: 'number',
        value: String(scope.expected),
        name: 'limit',
        min: '1',
        max: '1637',
        required: true,
      });
      label.append(limit);
      form.prepend(label);
    }
    for (const [action, title] of Object.entries(actions)) {
      const button = S.el('button', null, title);
      button.type = 'submit';
      button.value = action;
      form.append(button);
    }
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!event.submitter || busy) return;
      const action = event.submitter.value;
      const code = input.value;
      input.value = '';
      if (action === 'capacity')
        return load({ ...scope, action, code, limit: form.elements.namedItem('limit').valueAsNumber });
      await load({ ...scope, action, code });
    };
    row.append(form);
  }
  // Refresh only in response to an explicit user action to preserve keyboard focus.
  async function load(args = {}) {
    if (busy) return;
    busy = true;
    try {
      const data = await S.invoke('web_intake', args);
      const box = $('intake-list');
      box.replaceChildren();
      const initial = $('intake-panel').hidden;
      $('intake-panel').hidden = false;
      const state = data.enabled ? 'On' : 'Off';
      controls(
        box,
        data.enabled ? { disable: 'Turn off and cancel pending requests' } : { enable: 'Allow requests' },
        { expected: data.enabled },
        'the enterprise policy',
      );
      if (Number.isInteger(data.missionLimit)) {
        const capacity = S.el('article', 'card');
        capacity.append(
          S.el('h3', null, 'Mission capacity'),
          S.el(
            'p',
            null,
            'Default 21 per linked workspace. Active and paused Missions count. Archived Missions do not. Lowering the limit preserves existing work. Linked PCs receive changes at their next sync.',
          ),
        );
        controls(capacity, { capacity: 'Save Mission limit' }, { expected: data.missionLimit }, 'the Mission limit');
        box.append(capacity);
      }
      for (const r of data.requests) {
        const row = S.el('article', 'card');
        row.append(S.el('h3', null, r.plan.name), S.el('p', null, r.agent + ' on ' + r.name + ' (' + r.device + ')'));
        const waiting = r.state === 'waiting';
        row.append(
          S.el(
            'p',
            null,
            waiting
              ? 'Review by ' + new Date(r.expires).toLocaleString()
              : 'Admin follow-up. Confirm creation on the PC, verify contacts and record outstanding work.',
          ),
        );
        for (const [key, title] of Object.entries({
          devHost: 'DEV/TEST server',
          prodHost: 'PROD server',
          stage: 'Audience',
          purpose: 'Goal',
          kind: 'Starter',
          client: 'Client',
          customer: 'End customer',
          uat: 'User acceptance testers',
          requirements: 'Requirements',
          stack: 'Proposed technology',
          checks: 'Checks',
          rules: 'Proposed rules',
        })) {
          row.append(S.el('p', null, title + ' / ' + (r.plan[key] || 'Follow up')));
        }
        controls(
          row,
          waiting ? { reject: 'Decline', approve: 'Approve creation once' } : { reviewed: 'Complete follow-up' },
          { id: r.id },
          r.plan.name,
        );
        box.append(row);
      }
      say.textContent = 'Remote creation requests are ' + state + '. ' + data.requests.length + ' items to review.';
      if (initial && location.hash === '#intake-panel') $('intake-panel').scrollIntoView();
      if (args.action) say.focus();
    } catch (e) {
      say.textContent = String(e);
    } finally {
      busy = false;
    }
  }
  $('intake-refresh').onclick = () => load();
  S.who
    .then((me) => {
      if (['owner', 'admin'].includes(me?.role) && S.can(me, 'missions_make')) {
        $('init-approve').onclick = () => load();
        return load();
      }
    })
    .catch(S.err);
})();

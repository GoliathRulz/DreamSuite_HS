// Parallel onboarding in Bays. No live worker changes before the native approval.
// Flow: open, discover, map, compare, choose. Samantha reads the visible step on request.
// Works with: commands/overlap.rs, index.html, overlap.css and samstage.js.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const dialog = $('parallel');
  const body = $('parallel-body');
  const status = $('parallel-note');
  const steps = ['Discover', 'Map crew', 'Compare', 'Decide'];
  const advice = [
    'Pick a local checkout. If the project is on GitHub, use a clean clone. Keep the original workflow in charge.',
    'Look for the jobs each agent actually does. Confirm suggestions against your handoff notes. Empty roles follow your normal Crew defaults.',
    'Use the same revision, inputs and checks in both environments. Compare a stable output like a sorted test summary. Keep timestamps and personal data out.',
    'Seven days never trigger a switch by themselves. Extend if you need more evidence. Keep the previous workflow available for rollback.',
  ];
  let state = null,
    busy = false;
  const date = (n) => new Date(n * 1000).toLocaleString();
  // Action buttons stay keyboard operable even when a native picker is canceled.
  function button(text, action, main = false) {
    const b = el('button', text, main ? 'go' : 'ghost');
    b.type = 'button';
    b.addEventListener('click', () => {
      if (!busy) action();
    });
    return b;
  }
  // Show one task at a time and restore a useful focus point.
  function render(step) {
    body.replaceChildren();
    status.textContent = '';
    const bar = el('ol', '', 'parallel-steps');
    for (const [i, text] of steps.entries()) {
      const li = el('li', i + 1 + ' · ' + text);
      if (i === step) li.setAttribute('aria-current', 'step');
      bar.append(li);
    }
    body.append(bar);
    const h = el('h3', step === 0 ? 'Bring your workflow with you' : state.name + ' · ' + steps[step]);
    h.tabIndex = -1;
    const note = el('p', advice[step], 'tl');
    body.append(h, note);
    [discover, map, compare, decide][step]();
    h.focus();
  }
  // The bridge owns elapsed time, source selection, approval and writes.
  async function run(action, args = {}, next) {
    if (busy) return;
    busy = true;
    status.textContent =
      action === 'compare' ? 'Select two fresh outputs. Reading locally…' : 'Checking your workspace…';
    body.setAttribute('aria-busy', 'true');
    try {
      state = await window.__TAURI__.core.invoke('mission_overlap', {
        request: { action, version: state?.version || 0, ...args },
      });
      const active = state.start && !state.outcome;
      if (dialog.open) render(next ?? (active ? (state.checks.length ? 2 : 1) : 0));
      if (action === 'approve')
        status.textContent = 'New Mission ready. Open Bays again to select it. The original remains available.';
    } catch (e) {
      status.textContent = String(e);
    } finally {
      busy = false;
      body.removeAttribute('aria-busy');
    }
  }
  // A new trial never switches the active project.
  function discover() {
    if (state.outcome)
      body.append(
        el(
          'p',
          state.outcome === 'Declined'
            ? 'Comparison closed. Existing work continues.'
            : 'New Mission in Bays: ' + state.outcome,
        ),
      );
    const name = el('input');
    name.maxLength = 60;
    name.placeholder = 'Example: Orchard pilot';
    const label = el('label', 'New Mission name');
    label.append(name);
    body.append(
      label,
      el(
        'p',
        'One comparison at a time in this workspace. DreamSuite reads the selected folder, detects tools and saves a private plan on this PC. It never runs your scripts or pushes changes.',
      ),
      button('Choose existing project', () => run('begin', { name: name.value.trim() }, 1), true),
    );
  }
  // Show only connected, policy-eligible agents supplied by the main process.
  function map() {
    const info = state.info;
    if (!info) {
      body.append(
        el('p', 'Restore the original folder or decline this comparison.'),
        button('Review options', () => render(3)),
      );
      return;
    }
    body.append(
      el('p', 'Repository · ' + (info.repo || 'Local or other Git host')),
      el(
        'p',
        'Found · ' + ([...info.processes, ...info.sources].join(', ') || 'No recognized files. Review your workflow.'),
      ),
    );
    body.append(
      el(
        'p',
        'Suggestions come from role words in agent instructions. Check them before accepting. Changing saved assignments restarts the seven days.',
      ),
    );
    const grid = el('div', '', 'parallel-grid');
    const inputs = {};
    for (const r of state.roles) {
      const label = el('label', r.bot + ' · ' + r.title);
      const select = el('select');
      inputs[r.id] = select;
      select.add(new Option('Use Team or Solo default', ''));
      for (const a of r.agents)
        select.add(new Option(a.name + (info.hints[r.id] === a.id ? ' · suggested' : ''), a.id));
      if (state.picks[r.id] && !r.agents.some((a) => a.id === state.picks[r.id]))
        select.add(new Option('Unavailable · reconnect or change', state.picks[r.id]));
      select.value = state.picks[r.id] || '';
      label.append(select);
      grid.append(label);
    }
    body.append(
      button('Fill suggested roles', () => {
        let count = 0;
        for (const r of state.roles) {
          const hint = info.hints[r.id];
          if (hint && !inputs[r.id].value && r.agents.some((a) => a.id === hint)) {
            inputs[r.id].value = hint;
            count++;
          }
        }
        status.textContent = count
          ? count + ' suggested. Review before saving.'
          : 'No additional matches. Check Connections or choose manually.';
      }),
      grid,
    );
    const save = () => {
      const roles = Object.fromEntries(
        Object.entries(inputs)
          .filter(([, s]) => s.value)
          .map(([k, s]) => [k, s.value]),
      );
      run('roles', { roles }, 2);
    };
    body.append(
      button('Save roles and continue', save, true),
      button('Decision options', () => {
        if (Object.entries(inputs).some(([id, input]) => input.value !== (state.picks[id] || ''))) {
          status.textContent = 'Save your role changes first or reopen to discard them.';
          return;
        }
        render(3);
      }),
    );
  }
  // Daily results have text labels as well as color.
  function history() {
    const n = state.streak;
    body.append(
      el(
        'p',
        n + ' consecutive matching day' + (n === 1 ? '' : 's') + ' · Earliest review ' + date(state.until),
        'parallel-score',
      ),
    );
    const meter = el('progress');
    meter.max = 7;
    meter.value = Math.min(n, 7);
    meter.setAttribute('aria-label', 'Matching days out of seven');
    body.append(meter);
    if (state.checks.length) {
      const list = el('ol');
      for (const c of [...state.checks].reverse().slice(0, 14))
        list.append(el('li', (c.matched ? 'Match' : 'Mismatch · review required') + ' · ' + date(c.at)));
      body.append(list);
    }
  }
  // The user runs the existing checks in two isolated environments. No raw reports enter chat.
  function compare() {
    history();
    body.append(
      el(
        'p',
        'Need a test folder? Make a new practice copy in your workspace. It omits Git history and remotes. Review project settings and scripts before running anything. Copies stay on this device until you remove them.',
      ),
      button('Create verified practice copy', () => run('practice', {}, 2)),
    );
    if (state.practice) body.append(el('div', 'Latest practice copy · ' + state.practice, 'hint'));

    body.append(
      el(
        'p',
        'Run your original checks and the proposed process in a separate test checkout with publishing disabled. Only compare passing runs. Pick two new, nonempty files up to 64 MiB each. DreamSuite checks exact bytes, not whether the test itself is correct.',
      ),
    );
    body.append(
      el(
        'p',
        'Return every 24 hours. A missed day or mismatch breaks the streak. Correct the difference and compare again. The latest match must be under a day old.',
      ),
    );
    const confirm = el('input');
    confirm.type = 'checkbox';
    const label = el('label');
    label.append(confirm, ' Both runs passed on the same revision and inputs.');
    const action = button('Compare two files', () => run('compare', {}, 2), true);
    action.disabled = true;
    confirm.onchange = () => {
      action.disabled = !confirm.checked;
    };
    body.append(
      label,
      action,
      button('Review decisions', () => render(3)),
      button('Edit roles', () => render(1)),
    );
  }
  // Explicit alternatives stay available when the seven-day evidence gate is closed.
  function decide() {
    history();
    body.append(
      el(
        'p',
        'Cutover makes a new local Mission and applies your saved roles. It does not change your active Mission, disable prior tools, deploy, or approve production. To revert, switch back and archive the new Mission.',
      ),
    );
    if (state.eligible) {
      const name = el('input'),
        code = el('input');
      code.type = 'password';
      code.inputMode = 'numeric';
      code.autocomplete = 'one-time-code';
      code.maxLength = 6;
      const nl = el('label', 'Confirm Mission name');
      nl.append(name);
      const cl = el('label', 'Fresh 2FA Auth Code');
      cl.append(code);
      body.append(
        nl,
        cl,
        button(
          'Authorize cutover',
          () => {
            const value = code.value;
            code.value = '';
            run('approve', { code: value, name: name.value }, 0);
          },
          true,
        ),
      );
    } else
      body.append(
        el('p', 'Cutover is locked until seven full days and seven consecutive matching days have been verified.'),
      );
    body.append(
      button('Back to comparison', () => render(2)),
      button('Extend seven days', () => run('extend', {}, 2)),
    );
    const stop = button('Decline cutover', () => {
      stop.replaceWith(button('Confirm decline and close trial', () => run('decline', {}, 0)));
    });
    body.append(stop);
  }
  // Speak only visible, non-secret guidance, never credentials or output files.
  function read() {
    const lines = [...body.querySelectorAll('h3,p,label,li,button')].map((n) => {
      const select = n.querySelector('select');
      return select ? n.firstChild.textContent + ' ' + select.selectedOptions[0].textContent : n.textContent;
    });
    window.SamStage?.speak(lines);
  }
  // Both entry points open the same resumable trial.
  function open() {
    if (busy) return;
    body.replaceChildren();
    dialog.showModal();
    run('view');
  }
  $('parallel-open').onclick = open;
  $('parallel-start').onclick = open;
  $('parallel-read').onclick = read;
  $('parallel-help').onclick = () => {
    const tip = body.querySelector('.tl')?.textContent || advice[0];
    status.textContent = 'Orion · ' + tip;
    window.Bot?.come('scan', tip, { always: true });
  };
  $('parallel-close').onclick = () => {
    if (!busy) dialog.close();
  };
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  dialog.onclose = () => window.SamStage?.hush();
})();

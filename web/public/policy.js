// Protected team policy editor and separate exception intake.
// Flow: unlock, draft, compare, obtain both approvals. Clear restricted content on concealment.
// Works with: home.html, policy.mjs and officer.js.
(function () {
  const S = window.Suite,
    $ = (n) => document.getElementById('policy-' + n),
    host = $('work');
  const node = (tag, text = '') => S.el(tag, '', text);
  const names = {
    claudecode: 'Claude Code',
    codex: 'Codex',
    antigravity: 'Antigravity CLI',
    lmstudio: 'LM Studio',
    qwen2: 'Ollama Qwen 2B',
    qwen4: 'Ollama Qwen 4B',
    security: 'Security & compliance',
    performance: 'Memory & processing',
    integrity: 'Sync & data integrity',
    accessibility: 'Section 508 & accessibility',
    pairing: 'New PC connections',
    'remote-jobs': 'Admin device jobs',
    'remote-work': 'Remote prechecks',
    'remote-contract': 'Remote contract approvals',
    'remote-intake': 'Remote Mission creation',
    'phone-alerts': 'Phone alerts',
  };
  const title = (x) => names[x] || x.charAt(0).toUpperCase() + x.slice(1);
  const label = (parent, text, control) => {
    const l = node('label', text);
    l.append(control);
    parent.append(l);
    return control;
  };
  const select = (parent, text, items) => {
    const el = label(parent, text, node('select'));
    for (const [key, name] of items) el.add(new Option(name, key));
    return el;
  };
  const button = (parent, text, fn) => {
    const b = node('button', text);
    b.type = 'button';
    b.onclick = fn;
    parent.append(b);
    return b;
  };
  const box = (parent, text) => {
    const el = node('details');
    el.append(node('summary', text));
    parent.append(el);
    return el;
  };
  const input = (parent, text) => {
    const el = label(parent, text, node('input'));
    el.maxLength = 240;
    return el;
  };
  const options = (keys) => keys.map((x) => [x, title(x)]);
  let version = 0,
    timer,
    busy = false;
  // Leave no stale private responses after clearing.
  function clear() {
    version++;
    clearTimeout(timer);
    host.replaceChildren();
    $('code').value = '';
    $('status').textContent = '';
    $('ex').replaceChildren();
    exception();
  }
  // Require a new code for every protected operation.
  async function run(action, args = {}) {
    if (busy) return;
    const code = $('code').value;
    if (!/^\d{6}$/.test(code)) {
      $('status').textContent = 'Enter a fresh code before continuing.';
      $('code').focus();
      return;
    }
    const epoch = version;
    $('code').value = '';
    busy = true;
    $('status').textContent = 'Checking…';
    try {
      const data = await S.invoke('web_policy', { action, code, ...args });
      if (epoch !== version) return;
      clear();
      if (action === 'exception') {
        $('status').textContent = 'Request submitted for both reviews.';
        return;
      }
      render(data);
      timer = setTimeout(clear, 300000);
      $('status').textContent =
        action === 'open'
          ? 'Private view open for five minutes. Do not screenshot or forward.'
          : 'Saved. Check both sign-offs below.';
    } catch (e) {
      if (epoch === version) $('status').textContent = String(e);
    } finally {
      busy = false;
    }
  }
  // Anyone on staff can request relief without reading the private plan.
  function exception() {
    const p = $('ex'),
      key = select(
        p,
        'Action',
        options([
          'pairing',
          'remote-jobs',
          'remote-work',
          'remote-intake',
          'remote-contract',
          'phone-alerts',
          'captain',
          'coordinate',
          'build',
          'test',
          'review',
          'security',
          'accessibility',
          'performance',
          'integrity',
          'art',
          'sound',
          'interface',
          'help',
        ]),
      );
    const agent = select(
      p,
      'Agent for crew roles',
      options(['codex', 'claudecode', 'lmstudio', 'antigravity', 'qwen2', 'qwen4']),
    );
    key.onchange = () => {
      agent.parentElement.hidden = key.value.includes('-') || key.value === 'pairing';
    };
    key.onchange();
    const reason = input(p, 'Why is access needed?');
    button(p, 'Request one hour', () =>
      run('exception', { key: key.value, agent: agent.parentElement.hidden ? '' : agent.value, reason: reason.value }),
    );
  }
  // Drafts remain local until explicitly submitted.
  function render(d) {
    const who = (id) => d.people.find((p) => p.id === id)?.name || 'Unavailable';
    if (d.owner) {
      const place = box(host, 'Designate Enterprise Architecture reviewers');
      const person = select(
        place,
        'Team member',
        d.people.map((p) => [p.id, p.name + (p.ea ? ' (EA)' : '')]),
      );
      for (const grant of [true, false])
        button(place, grant ? 'Designate EA reviewer' : 'Remove EA designation', () =>
          run('designate', { id: person.value, grant }),
        );
    }
    if (!d.plan) return;
    const describe = (p, plan) => {
      for (const g of plan.groups)
        p.append(node('p', g.name + ' · ' + (g.members.map(who).join(', ') || 'Empty group')));
      for (const r of plan.rules)
        p.append(
          node(
            'p',
            (r.group || 'Everyone') + ' · ' + title(r.key) + ' · ' + (r.allow.map(title).join(', ') || 'Blocked'),
          ),
        );
      if (plan.idle)
        p.append(
          node(
            'p',
            `All paired PCs and runners pause after ${plan.idle.pause} days without sync. Archive after ${plan.idle.archive} total days. Existing inactive devices can be affected immediately. Archived devices require new pairing.`,
          ),
        );
      if (!plan.rules.length && !plan.idle) p.append(node('p', 'No active restrictions'));
    };
    host.append(node('h2', 'Current plan · revision ' + d.version));
    describe(host, d.plan);
    const look = box(host, 'Check one person');
    const person = select(
      look,
      'Team member',
      d.people.map((p) => [p.id, p.name]),
    );
    const result = node('div');
    look.append(result);
    person.onchange = () => {
      const groups = d.plan.groups.filter((g) => g.members.includes(person.value)).map((g) => g.name);
      result.replaceChildren(node('p', 'Groups · ' + (groups.join(', ') || 'None')));
      for (const [key, choices] of Object.entries(d.catalog)) {
        const rules = d.plan.rules.filter((r) => r.key === key && (!r.group || groups.includes(r.group)));
        if (rules.length)
          result.append(
            node(
              'p',
              title(key) +
                ' · ' +
                (choices
                  .filter((x) => rules.every((r) => r.allow.includes(x)))
                  .map(title)
                  .join(', ') || 'Blocked'),
            ),
          );
      }
      for (const r of d.requests.filter((r) => r.author === person.value && r.state === 'approved'))
        result.append(
          node(
            'p',
            'Exception · ' + title(r.body.key) + ' ' + r.body.agent + ' until ' + new Date(r.expires).toLocaleString(),
          ),
        );
    };
    person.onchange();
    host.append(node('h2', 'Reviews and active exceptions · ' + d.requests.length));
    for (const r of d.requests) {
      const p = box(host, r.name + ' · ' + r.kind + ' · ' + r.state);
      p.append(
        node('p', r.reason),
        node(
          'p',
          'EA · ' +
            (r.ea_by ? who(r.ea_by) : 'Waiting') +
            ' / Security · ' +
            (r.security_by ? who(r.security_by) : 'Waiting'),
        ),
      );
      if (r.kind === 'lesson') {
        p.append(
          node('h3', r.body.rule + ' · revision ' + r.body.revision),
          node('p', r.body.text),
          node('p', 'Only the rule text, scope and revision go to linked devices. Review the evidence here.'),
        );
        for (const [k, v] of Object.entries(r.body.evidence)) p.append(node('p', title(k) + ' · ' + v));
      } else if (r.kind === 'plan') describe(p, r.body);
      else
        p.append(
          node(
            'p',
            title(r.body.key) +
              ' ' +
              r.body.agent +
              (r.expires ? ' until ' + new Date(r.expires).toLocaleString() : ''),
          ),
        );
      if (r.state === 'approved') {
        if (d.security) button(p, 'Revoke now', () => run('revoke', { id: r.id }));
        continue;
      }
      if (r.author === d.me) continue;
      if (d.ea && !r.ea_by && r.security_by !== d.me) button(p, 'Sign for EA', () => run('ea', { id: r.id }));
      if (d.security && !r.security_by && r.ea_by !== d.me)
        button(p, 'Sign for Security', () => run('security', { id: r.id }));
      button(p, 'Reject', () => run('reject', { id: r.id }));
    }
    const editor = box(host, 'Propose a change');
    const plan = structuredClone(d.plan);
    const preview = node('div');
    const group = input(editor, 'Group name');
    group.maxLength = 40;
    const people = select(
      editor,
      'Members (select all who belong)',
      d.people.map((p) => [p.id, p.name]),
    );
    people.multiple = true;
    const target = node('select');
    const redraw = () => {
      preview.replaceChildren();
      describe(preview, plan);
      target.replaceChildren(new Option('Everyone', ''), ...plan.groups.map((g) => new Option(g.name, g.name)));
    };
    const pause = input(editor, 'Pause linked computers after idle days (14 to 180)');
    const archive = input(editor, 'Archive after total idle days (at least 14 more, up to 365)');
    for (const field of [pause, archive]) field.type = 'number';
    pause.value = plan.idle?.pause ?? 30;
    archive.value = plan.idle?.archive ?? 90;
    button(editor, 'Include inactivity policy in draft', () => {
      if (
        !Number.isInteger(+pause.value) ||
        !Number.isInteger(+archive.value) ||
        +pause.value < 14 ||
        +pause.value > 180 ||
        +archive.value < +pause.value + 14 ||
        +archive.value > 365
      ) {
        pause.setCustomValidity('Choose 14 to 180 days, then at least 14 more for archive, up to 365.');
        pause.reportValidity();
        pause.setCustomValidity('');
        return;
      }
      plan.idle = { pause: +pause.value, archive: +archive.value };
      redraw();
    });
    button(editor, 'Remove inactivity policy from draft', () => {
      delete plan.idle;
      redraw();
    });
    button(editor, 'Save group in draft', () => {
      const name = group.value.trim();
      if (!name) return;
      const members = Array.from(people.selectedOptions, (o) => o.value);
      plan.groups = plan.groups.filter((g) => g.name !== name).concat({ name, members });
      redraw();
      target.value = name;
    });
    label(editor, 'Rule applies to', target);
    target.onchange = () => {
      group.value = target.value;
      const g = plan.groups.find((x) => x.name === target.value);
      for (const o of people.options) o.selected = !!g?.members.includes(o.value);
    };
    const key = select(editor, 'Policy template', options(Object.keys(d.catalog)));
    const models = node('div');
    editor.append(models);
    key.onchange = () => {
      models.replaceChildren(
        node(
          'p',
          d.catalog[key.value].length
            ? 'Select allowed agents. Leave all unchecked to block this role.'
            : 'This template blocks the selected action.',
        ),
      );
      for (const agent of d.catalog[key.value]) {
        const check = label(models, title(agent), node('input'));
        check.type = 'checkbox';
        check.value = agent;
      }
    };
    key.onchange();
    for (const add of [true, false])
      button(editor, add ? 'Apply template to draft' : 'Remove rule from draft', () => {
        const scope = target.value;
        plan.rules = plan.rules.filter((r) => r.key !== key.value || r.group !== scope);
        if (add)
          plan.rules.push({
            group: scope,
            key: key.value,
            allow: Array.from(models.querySelectorAll('input:checked'), (c) => c.value),
          });
        redraw();
        target.value = scope;
      });
    button(editor, 'Draft turning all rules off', () => {
      plan.rules = [];
      delete plan.idle;
      redraw();
    });
    editor.append(node('h3', 'Complete proposed plan'), preview);
    redraw();
    const reason = input(editor, 'Reason for the change');
    button(editor, 'Submit for EA and Security review', () =>
      run('plan', { version: d.version, plan, reason: reason.value }),
    );
    if (!d.help.length) {
      if (d.security) host.append(node('p', 'Private training is not provisioned. Contact your Admin operator.'));
      return;
    }
    const help = box(host, 'Ask Samantha · private training');
    const search = input(help, 'Search by topic or question');
    const answers = node('div');
    help.append(answers);
    search.oninput = () => {
      const words = search.value
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length > 2);
      answers.replaceChildren();
      for (const [heading, body] of d.help)
        if (!words.length || words.some((w) => (heading + ' ' + body).toLowerCase().includes(w)))
          answers.append(node('h3', heading), node('p', body));
      if (!answers.childElementCount) answers.append(node('p', 'Try groups, roles or exceptions.'));
    };
    search.oninput();
  }
  S.who
    .then(async (me) => {
      if (!me || me.role === 'client') return;
      const status = await S.invoke('web_policy', { action: 'status' });
      $('panel').hidden = !status.enabled;
      if (status.enabled && location.hash === '#policy-panel') {
        $('panel').open = true;
        $('panel').scrollIntoView();
      }
      $('open').hidden = !status.review;
      $('open').onclick = () => run('open');
      $('clear').onclick = clear;
      $('panel').ontoggle = () => {
        if (!$('panel').open) clear();
      };
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) clear();
      });
      window.addEventListener('pagehide', clear);
      exception();
    })
    .catch(S.err);
})();

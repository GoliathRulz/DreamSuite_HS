// Client Lobby and EA review use one account-scoped view from the signed-in Admin.
// Flow: guide a draft through submission, then show its decisions, delivery and acceptance.
// Works with: shell.js, lobby.html, home.html and server/lib/lobby.mjs.
(() => {
  'use strict';
  const S = window.Suite;
  const e = S.el;
  const root = document.getElementById('lobby');
  const home = S.page === 'home';
  if (!home)
    document.getElementById('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('lobby'));
  let data,
    as = '',
    serial = 0;
  const labels = {
    draft: 'Draft',
    review: 'EA review',
    clarify: 'Your input',
    hangar: 'Hangar',
    scrap: 'Scrap Yard',
    mission: 'Mission',
    ready: 'Acceptance',
    accepted: 'Accepted',
    launched: 'Launched',
  };
  const policies = {
    dual: 'Admin and Team Lead',
    lead: 'Team Lead only',
    defer: 'Defer sharing',
    off: 'No preapproval',
  };
  const metricNames = {
    hours: 'Team hours',
    team: 'Labor cost',
    ai: 'AI cost',
    budget: 'AI budget',
    tokens: 'AI tokens',
    cloud: 'Cloud cost',
    cloudHours: 'Cloud hours',
    users: 'Active users',
  };
  const fields = {
    title: 'Give your idea a short name',
    program: 'Which program will use this?',
    need: 'What should change in the day-to-day work?',
    stakeholders: 'Who will use, test and accept it?',
    first: 'What must the first version do?',
    look: 'How should it look or feel?',
    existing: 'Could a current tool help?',
    reuse: 'Which tool could we improve?',
    constraints: 'Any deadlines, accessibility, data or budget limits?',
    firstDate: 'First useful feature by',
    due: 'Complete by',
    support: 'Support after launch',
    success: 'What would prove it works?',
  };
  const required = ['title', 'program', 'need', 'stakeholders', 'first', 'success'];
  // Make every action keyboard operable and report failures without discarding the form.
  function button(label, fn, cls = 'ghost') {
    const b = e('button', cls, label);
    b.type = 'button';
    b.onclick = async () => {
      b.disabled = true;
      S.err('');
      try {
        await fn();
      } catch (x) {
        S.err(String(x));
      } finally {
        b.disabled = false;
      }
    };
    return b;
  }
  // Keep records collapsed until the reader asks for details.
  function fold(parent, label) {
    const box = e('details', 'panel gap');
    box.append(e('summary', null, label));
    parent.append(box);
    return box;
  }
  // Label the summary for search without indexing private form contents.
  function heading(parent, label) {
    const h = e('h3', null, label);
    h.dataset.summary = label;
    parent.append(h);
    return h;
  }
  // Build a labeled field from a fixed schema.
  function field(parent, label, kind = 'text', value = '') {
    const wrap = e('label', null, label);
    const t = e(kind === 'textarea' ? 'textarea' : kind === 'select' ? 'select' : 'input');
    if (t.tagName === 'INPUT') t.type = kind;
    t.value = value;
    t.autocomplete = 'off';
    if (kind === 'textarea') t.rows = 3;
    if (['text', 'textarea'].includes(kind)) t.maxLength = 800;
    if (kind === 'number') {
      t.min = '0';
      t.step = 'any';
    }
    wrap.append(t);
    parent.append(wrap);
    return t;
  }
  // Choices use opaque record identifiers only as values.
  function choices(parent, label, items) {
    const t = field(parent, label, 'select');
    for (const [id, name] of items) t.add(new Option(name, id));
    return t;
  }
  // Read a fresh code only inside the signed-in interface.
  function factor(parent) {
    const t = field(parent, 'Authenticator code', 'password');
    t.inputMode = 'numeric';
    t.maxLength = 6;
    return () => {
      const code = t.value;
      t.value = '';
      return code;
    };
  }
  // Redirect neither drafts nor shared screens to another account after a slow response.
  async function load(args = {}, next = as) {
    const ticket = ++serial;
    const result = await S.invoke('web_lobby', { ...args, ...(next ? { as: next } : {}) });
    if (ticket !== serial) return;
    as = next;
    data = result;
    document.dispatchEvent(new Event('ds-perspective'));
    document.body.classList.toggle('meeting', !!as);
    draw();
    if (!home) {
      root.tabIndex = -1;
      root.focus();
    }
  }
  // Display all supplied answers before any submission.
  function answers(box, f) {
    for (const [key, title] of Object.entries(fields)) {
      const p = e('p');
      p.append(e('strong', null, title + ' '), document.createTextNode(f[key] || 'To be agreed'));
      box.append(p);
    }
  }
  // One question per screen or a complete form over the same draft.
  function wizard(record) {
    root.replaceChildren();
    const form = { ...record?.form };
    const id = record?.id || crypto.randomUUID().replaceAll('-', '').slice(0, 24);
    const title = e('h2');
    title.tabIndex = -1;
    const body = e('div', 'stack');
    const actions = e('div', 'row intake-actions');
    const progress = e('progress');
    progress.setAttribute('aria-label', 'Intake steps');
    const modes = e('div', 'row');
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'Intake style');
    const shell = e('section', 'panel guided');
    shell.append(modes, title, progress, body, actions);
    root.append(shell);
    const hints = {
      title: 'Example: Mobile order pickup. A few memorable words will do.',
      program: 'Example: Retail operations. Use the team or service name if there is no formal program.',
      need: 'Example: Staff enter the same order twice. They want to enter it once and see the order on the warehouse screen.',
      stakeholders: 'Which roles will use it, test the result and give final approval? No personal details needed.',
      first: 'If the team could deliver one thing first, what would you try? Example: Scan a label to find an order.',
      existing: 'We can check for a solution you already have before the team builds a new one.',
      reuse: 'Name the tool and one thing you wish it did better. EA can explore an enhancement.',
      look: 'Example: Large buttons, keyboard navigation and a clear pickup status. Describe what staff see first.',
      constraints:
        'Consider accessibility, offline work, sensitive information and the budget. Describe the type of data only.',
      firstDate: 'An estimate is enough. Leave this blank if you are flexible.',
      due: 'When should everyone be able to use it? Leave it open if you are still planning.',
      support: 'Example: Training before launch and weekday support for the first month.',
      success:
        'Example: A colleague can scan an order and confirm pickup in under a minute, without entering the same item twice.',
    };
    const prompts = {
      title:
        'What would you call this in a meeting? Try combining the task and where it happens, like Warehouse pickup.',
      program: 'Who would notice first if the work stopped tomorrow? Use their team name.',
      need: 'Picture the last time this went wrong. What were you doing, what got in the way, and what should happen instead?',
      stakeholders: 'Try three roles. Who does the work? Who can test it? Who can say it is ready?',
      first: 'If you could fix just one part this week, which change would save the most work?',
      look: 'Imagine opening it on your busiest day. What should you see or be able to do immediately?',
      existing: 'Do you use a spreadsheet, app or shared inbox for part of this today? Choose Maybe if you are unsure.',
      reuse: 'What does it already do well? Which missing feature would make it worth keeping?',
      constraints:
        'What could prevent people from using it? Think about weak Wi-Fi, screen readers or a spending limit.',
      firstDate: 'Is there a pilot or meeting where you could try one feature? Use that date if it helps.',
      due: 'Is there a real deadline or just a preference? Put the reason under limits if the date is fixed.',
      support: 'Who can answer questions on day one? Think about training, support hours and ongoing fixes.',
      success:
        'Try completing this sentence in your own words. We will know it works when someone can ___ in ___ without ___.',
    };
    let key = record?.cursor || 'title',
      lastField = '',
      full = false,
      review = false,
      editing = false,
      reply = '';
    // A possible existing solution gets one follow-up. Hidden answers never leave the form.
    const route = () => Object.keys(fields).filter((k) => k !== 'reuse' || ['Maybe', 'Yes'].includes(form.existing));
    const draft = () => Object.fromEntries(route().map((k) => [k, form[k] || '']));
    const guided = button('Guided', () => {
      full = false;
      review = false;
      render();
    });
    const all = button('Full form', () => {
      full = true;
      review = false;
      render();
    });
    modes.append(guided, all);
    // Rebuild a question only on explicit navigation, preserving typed answers.
    function render() {
      if (review || full) editing = false;
      if (!route().includes(key)) key = 'existing';
      const keys = route();
      const position = keys.indexOf(key);
      title.textContent = review
        ? 'Review your request'
        : full
          ? 'Mission Intake Form'
          : 'Question ' + (position + 1) + ' of ' + keys.length;
      guided.setAttribute('aria-pressed', String(!full));
      all.setAttribute('aria-pressed', String(full));
      shell.classList.toggle('single', !full && !review);
      progress.max = keys.length + 1;
      progress.value = review ? keys.length + 1 : full ? keys.filter((k) => form[k]).length : position + 1;
      body.replaceChildren();
      actions.replaceChildren();
      const controls = {};
      if (review) {
        body.append(
          e(
            'p',
            'lobby-tip',
            'Submitting sends a real request to Enterprise Architecture. Check your answers and change anything that needs work. Unknowns can be agreed later.',
          ),
        );
        for (const name of keys) {
          const row = e('div', 'review-answer');
          row.append(
            e('strong', null, fields[name]),
            e('p', null, form[name] || 'To be agreed'),
            button('Edit', () => {
              review = false;
              full = false;
              editing = true;
              key = name;
              render();
            }),
          );
          row.lastElementChild.setAttribute('aria-label', 'Edit ' + fields[name]);
          body.append(row);
        }
        if (record?.state === 'clarify') {
          const t = field(body, 'Your reply to EA', 'textarea', reply);
          t.required = true;
          t.oninput = () => {
            reply = t.value;
          };
          controls.reply = t;
        }
      } else {
        body.append(e('p', 'quiet', 'Keep personal details, keys and passwords out of your answers.'));
        for (const name of full ? Object.keys(fields) : [key]) {
          const group = e('div', 'guide-question');
          group.id = 'question-' + name;
          body.append(group);
          const label = fields[name] + (required.includes(name) ? ' (required)' : ' (optional)');
          const control =
            name === 'existing'
              ? choices(group, label, [
                  ['', 'Not sure yet'],
                  ['Yes', 'Yes'],
                  ['Maybe', 'Maybe'],
                  ['No', 'No'],
                ])
              : field(
                  group,
                  label,
                  ['firstDate', 'due'].includes(name)
                    ? 'date'
                    : ['program', 'title'].includes(name)
                      ? 'text'
                      : 'textarea',
                  form[name] || '',
                );
          if (full)
            control.onfocus = () => {
              lastField = name;
            };
          if (name === 'existing') control.value = form[name] || '';
          control.required = required.includes(name);
          if (name === 'title') control.maxLength = 60;
          controls[name] = control;
          group.hidden = !keys.includes(name);
          const hint = e('p', 'quiet', hints[name]);
          hint.id = 'hint-' + name;
          control.setAttribute('aria-describedby', hint.id);
          group.append(hint);
          control.oninput = () => {
            form[name] = control.value;
            if (full && name === 'existing')
              document.getElementById('question-reuse').hidden = !route().includes('reuse');
            if (full) {
              progress.max = route().length + 1;
              progress.value = route().filter((k) => form[k]).length;
            }
          };
        }
        const tip = e('p', 'lobby-tip', 'Hints stay on this device.');
        tip.setAttribute('role', 'status');
        const coach = button('Ask Samantha', async () => {
          const topic = full
            ? (route().includes(lastField) && lastField) ||
              route().find((k) => required.includes(k) && !form[k]?.trim()) ||
              'success'
            : key;
          const fallback = prompts[topic];
          tip.textContent = fallback;
          const sample = ['program', 'stakeholders'].includes(topic) ? '' : form[topic] || '';
          try {
            const result = await S.assist(
              'Give one clarifying question and one short example for ' +
                fields[topic] +
                ' Answer so far: ' +
                JSON.stringify(sample),
            );
            if (result && sample && sample !== form[topic]) return;
            tip.textContent = result ? 'Local AI suggestion · ' + result : fallback;
          } catch {
            tip.textContent = fallback;
          }
        });
        coach.setAttribute('aria-label', 'Ask Samantha for a suggestion');
        const help = e('div', 'intake-help');
        const face = e('img');
        face.src = '/sam/smirk-rest.webp';
        face.alt = '';
        const copy = e('div');
        copy.append(coach, tip);
        help.append(face, copy);
        body.append(help);
      }
      if (review || (!full && position > 0))
        actions.append(
          button('Back', () => {
            if (review) review = false;
            else key = keys[position - 1];
            render();
          }),
        );
      const last = full || key === keys.at(-1);
      actions.append(
        button(
          review
            ? record?.state === 'clarify'
              ? 'Send reply to EA'
              : 'Submit to EA'
            : editing
              ? 'Return to review'
              : last
                ? 'Review request'
                : 'Continue',
          async () => {
            for (const [name, t] of Object.entries(controls)) {
              if (t.closest('[hidden]')) continue;
              t.setCustomValidity(
                t.required && !t.value.trim()
                  ? 'Please add an answer.'
                  : name === 'due' && form.firstDate && t.value && t.value < form.firstDate
                    ? 'Choose a date on or after the first feature.'
                    : '',
              );
              if (!t.reportValidity()) return;
            }
            if (review)
              return load({
                action: record?.state === 'clarify' ? 'reply' : 'submit',
                form: draft(),
                id,
                version: record?.version || 0,
                note: reply,
              });
            const next = route()[route().indexOf(key) + 1];
            if (editing && form.due && form.firstDate && form.due < form.firstDate) key = 'due';
            else if (editing && key === 'existing' && next === 'reuse' && !form.reuse) key = next;
            else if (editing || full || !next) review = true;
            else key = next;
            render();
          },
          '',
        ),
      );
      if (!record || record.state === 'draft')
        actions.append(
          button('Save draft and exit', () =>
            load({
              action: 'draft',
              cursor: full && lastField ? lastField : key,
              form: draft(),
              id,
              version: record?.version || 0,
            }),
          ),
        );
      actions.append(
        button('Discard unsaved edits', () => {
          if (
            window.confirm('Leave this request and discard unsaved changes? Your last saved draft will stay available.')
          )
            draw();
        }),
      );
      title.focus();
    }
    render();
  }
  // One decision per current revision, with feedback visible to the client.
  function request(parent, r) {
    const box = fold(
      parent,
      labels[r.state] + ' · ' + (r.form.title || 'Untitled') + ' · ' + (r.form.program || 'Program pending'),
    );
    box.id = 'idea-' + r.id;
    const manager = data.role === 'admin';
    box.append(
      e(
        'p',
        'quiet',
        (manager ? r.name + ' · ' : '') +
          'Reference ' +
          r.id.slice(0, 8) +
          ' · ' +
          new Date(r.changed).toLocaleDateString(),
      ),
    );
    const timeline = e('ol');
    for (const h of [...r.history].reverse())
      timeline.append(
        e('li', null, new Date(h.made).toLocaleDateString() + ' · ' + labels[h.state] + (h.note ? ' · ' + h.note : '')),
      );
    box.append(timeline);
    answers(fold(box, 'Original answers and current requirements'), r.form);
    if (as) return;
    if (!manager && ['draft', 'clarify'].includes(r.state))
      box.append(button(r.state === 'draft' ? 'Continue draft' : 'Reply to EA', () => wizard(r)));
    const verbs = manager
      ? {
          review: ['ask', 'park', 'approve', 'decline'],
          hangar: ['resume', 'decline'],
          mission: ['ready'],
          accepted: ['launch'],
        }
      : { review: ['cancel'], hangar: ['cancel'], ready: ['accept', 'revise'] };
    if (!verbs[r.state]) return;
    const words = {
      ask: 'Ask for detail',
      park: 'Move to Hangar',
      approve: 'Authorize Mission',
      decline: 'Move to Scrap Yard',
      resume: 'Resume EA review',
      ready: 'Request client acceptance',
      accept: 'Accept delivery',
      revise: 'Request changes',
      launch: 'Confirm launch',
      cancel: 'Cancel request',
    };
    const note = field(box, manager ? 'Client feedback, rationale and next step' : 'Your response', 'textarea');
    let client, name;
    if (manager && r.state === 'review') {
      box.append(
        e(
          'p',
          'quiet',
          'Consider reuse or enhancement first. Send a proposal for client feedback before authorizing new work.',
        ),
      );
      client = choices(box, 'Client for authorization', [
        ['', 'Choose client'],
        ...data.clients.map((c) => [c.id, c.title]),
      ]);
      name = field(box, 'Mission name', 'text', r.form.title);
    }
    const code = factor(box);
    const row = e('div', 'row');
    box.append(row);
    for (const action of verbs[r.state])
      row.append(
        button(words[action], () =>
          load({
            action,
            id: r.id,
            version: r.version,
            client: client?.value,
            name: name?.value,
            note: note.value,
            code: code(),
          }),
        ),
      );
  }

  // Show the number behind each progress bar and keep missing readings distinct from zero.
  function meter(parent, label, value, total) {
    const p = e('p', null, label + ' · ' + (total ? value + ' of ' + total : 'Not reported'));
    parent.append(p);
    if (total) {
      const bar = e('progress');
      bar.max = total;
      bar.value = value;
      bar.setAttribute('aria-label', p.textContent);
      parent.append(bar);
    }
  }
  // Show client-safe aggregates and who owns the next decision.
  function mission(parent, m) {
    const box = e('article', 'panel lobby-card');
    box.id = 'mission-' + m.id;
    parent.append(box);
    const summary = heading(box, m.name);
    summary.dataset.summary =
      m.name +
      ' · ' +
      m.done +
      ' of ' +
      m.total +
      ' items complete · UAT ' +
      m.passed +
      ' passed, ' +
      m.failed +
      ' need work, ' +
      m.waiting +
      ' waiting';
    box.append(e('p', 'quiet', m.client || 'Client to be assigned'));
    meter(box, 'Delivery items complete', m.done, m.total);
    meter(box, 'User acceptance checks passed', m.passed, m.passed + m.failed + m.waiting);
    box.append(e('p', null, m.failed + ' need work · ' + m.waiting + ' awaiting testing'));
    const t = m.metrics || {};
    const cells = e('div', 'lobby-stats');
    box.append(cells);
    for (const [key, label] of Object.entries(metricNames)) {
      const n = t[key];
      const cell = e('div');
      cell.append(
        e('span', 'quiet', label),
        e(
          'strong',
          null,
          n == null
            ? 'Unreported'
            : (['ai', 'cloud', 'budget', 'team'].includes(key) ? '$' : '') + n.toLocaleString('en-US'),
        ),
      );
      cells.append(cell);
    }
    if ([t.ai, t.cloud, t.team].every(Number.isFinite)) {
      const total = t.ai + t.cloud + t.team;
      const chart = e('div', 'lobby-chart');
      chart.append(e('strong', null, 'Total cost · $' + total.toFixed(2)));
      if (total > 0)
        for (const key of ['team', 'ai', 'cloud']) {
          const line = e('div');
          const label = metricNames[key] + ' · ' + ((100 * t[key]) / total).toFixed(1) + '%';
          const bar = e('progress');
          bar.max = total;
          bar.value = t[key];
          bar.setAttribute('aria-label', label);
          line.append(e('span', null, label), bar);
          chart.append(line);
        }
      box.append(chart);
    }
    if (t.budget && t.ai != null) meter(box, 'AI budget used (USD)', t.ai, t.budget);
    box.append(
      e(
        'p',
        'quiet',
        m.asOf
          ? 'Reported totals in USD · ' + new Date(m.asOf).toLocaleDateString()
          : 'No costs or usage reported yet.',
      ),
    );
    const items = data.updates.filter((i) => i.mission === m.id);
    if (items.length) heading(box, "What's New");
    for (const item of items) showUpdate(box, m, item);
    if (data.role === 'client') return;
    const p = m.policy;
    box.append(e('p', null, 'Client updates · ' + policies[p.mode] + (p.name ? ' · Set by ' + p.name : ' · Default')));
    if (data.role === 'admin') {
      if (m.approved) {
        const change = fold(box, 'Change approval policy');
        change.append(
          e(
            'p',
            null,
            'Applies to this Mission only. Pending decisions restart. Previously approved updates stay visible. Deferred updates stay private. No preapproval still requires explicit sharing.',
          ),
        );
        const mode = choices(change, 'Publication rule', Object.entries(policies));
        mode.value = p.mode;
        const code = factor(change);
        change.append(
          button('Save Mission policy', () =>
            load({ action: 'policy', mission: m.id, policy: m.policy.id, mode: mode.value, code: code() }),
          ),
        );
      }
      const report = fold(box, 'Report totals to client');
      const inputs = Object.entries(metricNames).map(([k, label]) => [k, field(report, label, 'number', t[k] ?? '')]);
      const code = factor(report);
      report.append(
        button('Publish totals', () =>
          load({
            action: 'metrics',
            baseline: m.baseline,
            mission: m.id,
            metrics: Object.fromEntries(inputs.filter(([, v]) => v.value !== '').map(([k, v]) => [k, v.valueAsNumber])),
            code: code(),
          }),
        ),
      );
    }
    updateForm(box, m);
  }
  // No screenshots are included in lists. Request the reviewed image only on demand.
  function showUpdate(parent, m, item) {
    const box = fold(parent, (item.published ? 'Shared' : 'In review') + ' · ' + item.title);
    box.id = 'update-' + item.id;
    box.append(e('p', null, item.note), e('p', 'quiet', new Date(item.published || item.made).toLocaleDateString()));
    let seen = !item.picture;
    const approve = button('Approve for client', () =>
      load({ action: 'sign', item: item.id, policy: m.policy.id, code: code() }),
    );
    if (item.picture) {
      const img = e('img');
      img.alt = item.alt;
      img.hidden = true;
      const open = button('View screenshot', async () => {
        const reply = await S.invoke('web_lobby', { action: 'image', item: item.id, as });
        img.src = 'data:image/webp;base64,' + reply.image;
        await img.decode();
        img.hidden = false;
        seen = true;
        approve.disabled = false;
        open.hidden = true;
      });
      box.append(open, img);
    }
    if (data.role === 'client') return;
    box.append(e('p', 'quiet', 'Prepared by ' + item.author));
    for (const v of item.votes)
      box.append(
        e(
          'p',
          null,
          v.duty +
            ' · ' +
            v.name +
            ' · ' +
            new Date(v.made).toLocaleString() +
            (v.policy_id !== (item.published ? item.policy : m.policy.id) ? ' (prior policy)' : ''),
        ),
      );
    const code = factor(box);
    if (needsVote(m, item)) {
      approve.disabled = !seen;
      if (m.policy.mode === 'off') approve.textContent = 'Share with client';
      box.append(approve);
    }
    if (data.role === 'admin' || item.mine) {
      box.append(button('Withdraw update', () => load({ action: 'withdraw', item: item.id, code: code() })));
      updateForm(box, m, item);
    }
  }
  // Read one locally generated review file without granting it a submission action.
  function importReview(box, title, note, file, alt) {
    const input = field(box, 'Import review draft (.json)', 'file');
    input.accept = '.json';
    const status = e('p', 'quiet');
    status.setAttribute('role', 'status');
    const preview = e('img');
    preview.hidden = true;
    box.append(status, preview);
    file.onchange = () => {
      preview.hidden = true;
      status.textContent = '';
    };
    input.onchange = async () => {
      const source = input.files[0];
      if (!source) return;
      input.disabled = true;
      try {
        if (source.size > 4300000) throw Error();
        const draft = JSON.parse(await source.text());
        if (
          draft.format !== 'ds-review-1' ||
          ![draft.title, draft.note, draft.alt, draft.image].every((v) => typeof v === 'string' && v.trim()) ||
          draft.title.length > 100 ||
          draft.note.length > 800 ||
          draft.alt.length > 200 ||
          !draft.image.startsWith('iVBORw0KGgo')
        )
          throw Error();
        const bytes = Uint8Array.from(atob(draft.image), (c) => c.charCodeAt(0));
        const info = new DataView(bytes.buffer);
        if (bytes.length > 3145728 || info.getUint32(16) > 4096 || info.getUint32(20) > 4096) throw Error();
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], 'sample.png', { type: 'image/png' }));
        const image = e('img');
        image.src = 'data:image/png;base64,' + draft.image;
        await image.decode();
        if (
          (title.value || note.value || alt.value || file.files.length) &&
          !window.confirm('Replace the current draft and its screenshot?')
        )
          return;
        file.files = transfer.files;
        title.value = draft.title;
        note.value = draft.note;
        alt.value = draft.alt;
        preview.alt = draft.alt;
        preview.src = image.src;
        preview.hidden = false;
        status.textContent = 'Draft loaded. Check all text and the screenshot before sending.';
      } catch {
        status.textContent =
          'This review file could not be opened. Choose a DreamSuite review draft with a sample PNG.';
      } finally {
        input.disabled = false;
        input.value = '';
      }
    };
  }
  // All replacements are new immutable revisions and must be reviewed independently.
  function updateForm(parent, m, item) {
    const box = fold(parent, item ? 'Replace and restart review' : "Prepare What's New");
    box.append(
      e(
        'p',
        'quiet',
        'Use demo data only. Check every pixel for private content. Replacing a shared update immediately removes the old version.',
      ),
    );
    const title = field(box, 'Release title', 'text', item?.title || '');
    const note = field(box, 'What changed for the client?', 'textarea', item?.note || '');
    const file = field(box, 'Optional sample screenshot (3 MB max)', 'file');
    file.accept = 'image/png,image/jpeg,image/webp';
    const alt = field(box, 'Describe the screenshot', 'text');
    importReview(box, title, note, file, alt);
    const code = factor(box);
    box.append(
      button('Send for review', async () => {
        const shot = file.files[0];
        if (shot?.size > 3145728) throw Error('Choose an image under 3 MB.');
        let image = '';
        if (shot)
          image = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1]);
            reader.onerror = () => reject(Error('Cannot open image.'));
            reader.readAsDataURL(shot);
          });
        await load({
          action: 'release',
          mission: m.id,
          title: title.value,
          note: note.value,
          previous: item?.id,
          image,
          alt: alt.value,
          code: code(),
        });
      }),
    );
  }
  // A current policy decision is independently verified on the server.
  function needsVote(m, i) {
    const p = m.policy;
    return (
      p &&
      !i.published &&
      p.mode !== 'defer' &&
      (p.mode !== 'lead' || data.role === 'lead') &&
      !i.votes.some((v) => v.duty === data.role && v.policy_id === p.id)
    );
  }
  // Group client decisions with a single jump to the underlying record.
  function queue(parent) {
    const list = [];
    for (const r of data.requests) {
      if (
        (data.role === 'admin' && ['review', 'accepted'].includes(r.state)) ||
        (data.role === 'client' && ['ready', 'clarify'].includes(r.state))
      )
        list.push([labels[r.state], r.form.title, r.form.program, 'idea-' + r.id, r.changed]);
    }
    for (const item of data.updates) {
      const m = data.missions.find((x) => x.id === item.mission);
      if (m && needsVote(m, item))
        list.push(['Client updates', m.name + ' · ' + item.title, m.client, 'update-' + item.id, item.made]);
    }
    const panel = e('section', 'panel gap lobby-queue');
    parent.append(panel);
    heading(panel, 'Waiting for you · ' + list.length);
    if (as && !list.length) return;
    if (!list.length) {
      panel.append(e('p', 'quiet', 'You are caught up on client decisions.'));
      return;
    }
    const search = field(panel, 'Filter by client, program, Mission or update', 'search');
    if (as) search.parentElement.remove();
    const groups = e('div', 'lobby-groups');
    panel.append(groups);
    // Reuse filtered client-safe labels without an additional server request.
    function filter() {
      groups.replaceChildren();
      for (const kind of new Set(list.map((row) => row[0]))) {
        const matches = list.filter(
          (r) => r[0] === kind && r.slice(1, 3).join(' ').toLowerCase().includes(search.value.trim().toLowerCase()),
        );
        if (!matches.length) continue;
        const group = e('div');
        group.append(e('h4', null, kind + ' · ' + matches.length));
        groups.append(group);
        for (const [, name, program, id, date] of matches) {
          const a = e('a', null, [program, name, new Date(date).toLocaleDateString()].filter(Boolean).join(' · '));
          a.href = home ? '/web/lobby.html#' + id : '#' + id;
          a.onclick = () => {
            if (!home) jump(id);
          };
          group.append(a);
        }
      }
      if (!groups.children.length)
        groups.append(e('p', null, list.length ? 'No matching decisions.' : 'You are caught up on client decisions.'));
    }
    search.oninput = filter;
    filter();
  }
  // Open the requested record without searching other accounts.
  function jump(id) {
    const target = document.getElementById(id);
    if (!target || !root.contains(target)) return;
    if (target.tagName === 'DETAILS') target.open = true;
    target.scrollIntoView();
    target.querySelector('summary')?.focus();
  }
  // Render strictly from the current projection. Clear staff data on entering a meeting.
  function draw() {
    root.replaceChildren();
    root.hidden = false;
    if (home) {
      queue(root);
      return;
    }
    const staff = data.role === 'admin';
    const bar = e('div', 'row');
    root.append(bar);
    if (as)
      bar.append(
        e('strong', null, 'Read-only · Viewing as ' + data.viewer),
        button('Exit Client View', () => load({}, '')),
      );
    else if (staff) {
      const who = choices(bar, 'Client account', [
        ['', 'Choose an account'],
        ...data.people.map((p) => [p.id, p.name]),
      ]);
      bar.append(
        button('Client View', () => {
          if (!who.value) throw Error('Select a client account.');
          return load({}, who.value);
        }),
      );
    }
    bar.append(button('Refresh', () => load()));
    if (!as && data.role === 'client') {
      const intro = fold(root, 'How your idea becomes a Mission');
      intro.open = !data.requests.length;
      intro.append(
        e(
          'p',
          null,
          'Tell us the problem, who will use it and how we will know it works. Save a private draft or submit it to Enterprise Architecture (EA).',
        ),
        e(
          'p',
          null,
          'EA will consider existing solutions first. Check Waiting for you for questions and the timeline for decisions. Hangar means parked. Scrap Yard means closed.',
        ),
        e(
          'p',
          null,
          'After approval, track delivery and user acceptance testing (UAT). Try the agreed checks, request changes or accept. EA confirms launch after your acceptance.',
        ),
      );
      bar.append(button('Start a Mission Intake Form', () => wizard(), ''));
      const recent = data.requests.find((item) => item.state === 'draft');
      if (recent) bar.append(button('Continue draft · ' + (recent.form.title || 'Untitled'), () => wizard(recent)));
    }
    queue(root);
    if (data.role !== 'lead') {
      const counts = e('div', 'lobby-stats lobby-counts');
      root.append(counts);
      for (const [state, label] of Object.entries(labels)) {
        const n = data.requests.filter((r) => r.state === state).length;
        if (!n) continue;
        const card = e('div');
        card.append(e('strong', null, String(n)), e('span', null, label));
        counts.append(card);
      }
      const requests = e('section', 'gap');
      root.append(requests);
      heading(requests, 'Ideas and decisions');
      if (!data.requests.length) requests.append(e('p', 'quiet', 'No ideas submitted yet.'));
      for (const r of data.requests) request(requests, r);
    }
    heading(root, 'Mission progress');
    const grid = e('div', 'lobby-grid');
    root.append(grid);
    for (const m of data.missions) mission(grid, m);
    if (!data.missions.length) grid.append(e('p', 'quiet', 'Approved Missions will appear here.'));
    if (staff) {
      const audit = fold(root, 'Approval policy history');
      for (const row of data.audit)
        audit.append(
          e(
            'p',
            null,
            [
              data.missions.find((m) => m.id === row.mission)?.name || 'Archived',
              policies[row.mode],
              row.name,
              new Date(row.made).toLocaleString(),
            ].join(' · '),
          ),
        );
    }
    if (location.hash) jump(location.hash.slice(1));
  }
  S.who
    .then((me) => {
      if (!me || !me.clients || !['owner', 'lead', 'admin', 'client'].includes(me.role)) {
        if (!home) S.err('Sign in with an authorized account and ask the Owner to enable Clients.');
        return;
      }
      return load();
    })
    .catch((x) => S.err(String(x)));
})();

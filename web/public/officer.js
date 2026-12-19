// Restricted package investigations are separate from routine reports.
// Flow: check current role, require a code per action, clear records on timeout or concealment.
// Works with: home.html, security-officer.mjs and rules.html.
(function () {
  const S = window.Suite;
  const panel = document.getElementById('officer-panel');
  const $ = (id) => document.getElementById('of-' + id);
  const form = document.getElementById('officer-form');
  let timer,
    revision = 0,
    busy = false;
  // Close the directory and remove any protected information from the DOM.
  function clear() {
    revision++;
    clearTimeout(timer);
    $('results').replaceChildren();
    $('target').replaceChildren();
    $('assign').hidden = true;
    $('export').open = false;
    form.reset();
    $('status').textContent = '';
  }
  // Show only actions available to the current person. The server checks again.
  async function load() {
    const v = await S.invoke('web_officer', {});
    panel.hidden = !(v.owner || v.officer);
    $('directory').hidden = !v.owner;
    $('course').hidden = $('view').hidden = $('query').hidden = $('export').hidden = !v.officer;
    $('package').replaceChildren(new Option('All packages', ''), ...v.packages.map((x) => new Option(x, x)));
  }
  // Render authorized text only, without persistent storage or external content.
  function lesson(rows) {
    let index = 0,
      correct = 0;
    const host = $('results');
    const draw = () => {
      const item = document.createElement('li');
      host.replaceChildren(item);
      const add = (tag, text) => {
        const node = document.createElement(tag);
        node.textContent = text;
        item.append(node);
        return node;
      };
      if (index === rows.length) {
        add('h3', 'Practice complete / ' + correct + ' of ' + rows.length);
        add('p', 'Practice results stay in this view. Training does not change permissions.');
        add('button', 'Try again').onclick = () => lesson(rows);
        return;
      }
      const [title, body, question, choices, answer, why] = rows[index];
      $('status').textContent =
        'Private practice / ' + (index + 1) + ' of ' + rows.length + ' / Hidden after ten minutes or when you leave.';
      const heading = add('h3', title);
      heading.tabIndex = -1;
      heading.focus();
      add('p', body);
      add('strong', question);
      const buttons = choices.map((text, n) => {
        const choice = add('button', text);
        choice.onclick = () => {
          for (const b of buttons) b.disabled = true;
          if (n === answer) correct++;
          const feedback = add('p', (n === answer ? 'Correct. ' : 'Review this. ' + choices[answer] + '. ') + why);
          feedback.tabIndex = -1;
          feedback.focus();
          add('button', 'Continue').onclick = () => {
            index++;
            draw();
          };
        };
        return choice;
      });
    };
    draw();
  }
  // Capture the identity before sending so a changed selection cannot redirect approval.
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!e.submitter || busy) return;
    const action = e.submitter.value;
    const args = {
      action,
      code: $('code').value,
      user: $('user').value.trim(),
      days: Number($('days').value),
      package: $('package').value,
      ack: $('ack').checked,
      id: $('target').value,
      grant: $('target').selectedOptions[0]?.dataset.grant === 'true',
    };
    const before = revision;
    $('code').value = '';
    $('ack').checked = false;
    busy = true;
    try {
      const result = await S.invoke('web_officer', args);
      if (revision !== before) return;
      clear();
      timer = setTimeout(clear, 120000);
      if (result.course) {
        clearTimeout(timer);
        timer = setTimeout(clear, 600000);
        lesson(result.course);
      } else if (result.accounts) {
        $('assign').hidden = false;
        $('target').replaceChildren(
          ...result.accounts.map((a) => {
            const o = new Option(a.name + (a.officer ? ' / Security Officer' : ''), a.id);
            o.dataset.grant = String(!a.officer);
            return o;
          }),
        );
        $('target').onchange();
        $('status').textContent = 'Select a staff member and enter a new code for the change.';
        if (action === 'designate') await load();
      } else if (action === 'export') {
        const file = new Blob([JSON.stringify(result.rows, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(file);
        link.download = 'restricted-incident.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        $('status').textContent = 'Restricted report requested. Store it securely and follow your retention policy.';
      } else {
        $('status').textContent =
          result.rows.length +
          ' events' +
          (result.more ? ' / narrow your search for more' : '') +
          '. Hidden after two minutes.';
        for (const r of result.remote || []) {
          const entry = document.createElement('li');
          entry.textContent = [
            'Remote work',
            r.name,
            r.state,
            r.mission || '',
            r.head?.slice(0, 12),
            r.approver ? 'Approved by ' + r.approver : '',
            r.expires ? 'Expires ' + new Date(r.expires).toLocaleString() : '',
            r.seen ? 'Last contact ' + new Date(r.seen).toLocaleString() : '',
            !r.fresh && ['claimed', 'ready', 'approved'].includes(r.state) ? 'Current state unknown' : '',
          ]
            .filter(Boolean)
            .join(' / ');
          $('results').append(entry);
        }
        for (const r of result.rows) {
          const item = document.createElement('li');
          item.textContent = [
            new Date(r.at).toLocaleString(),
            r.package,
            r.version || 'No version',
            r.event,
            'Device ' + r.deviceRef,
            'Device account ' + r.owner,
            'Initiator ' + (r.actor || 'unknown'),
          ].join(' / ');
          $('results').append(item);
        }
      }
    } catch (error) {
      clear();
      $('status').textContent = String(error);
    } finally {
      busy = false;
    }
  };
  $('target').onchange = () => {
    $('grant').textContent =
      $('target').selectedOptions[0]?.dataset.grant === 'true' ? 'Grant designation' : 'Revoke designation';
  };
  $('hide').onclick = clear;
  panel.ontoggle = () => {
    if (!panel.open) clear();
  };
  window.addEventListener('pagehide', clear);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clear();
  });
  S.who.then(load).catch(S.err);
})();

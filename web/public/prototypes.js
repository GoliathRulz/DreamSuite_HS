// A separate, limited view of local experiments. Display device descriptions only as text.
// Flow: authenticated read, a fresh code per decision, then replace the board with current results.
// Works with: missions.html and server/lib/prototypes.mjs.
(() => {
  const $ = (id) => document.getElementById('lite-' + id);
  const make = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  let busy = false;
  // Explain why review is separate from production authorization.
  function render(row) {
    const card = make('article', '');
    const title = 'Prototype ' + row.num;
    card.append(
      make('h3', title + ' / ' + row.state),
      make('p', row.description || 'No description supplied.'),
      make('p', 'Updated ' + new Date(row.updated).toLocaleString()),
    );
    const first = row.state === 'requested';
    if (first || row.state === 'reviewed') {
      const form = make('form', ''),
        label = make('label', title + ' 2FA code '),
        code = make('input', '');
      code.required = true;
      code.type = 'password';
      code.inputMode = 'numeric';
      code.pattern = '[0-9]{6}';
      code.autocomplete = 'off';
      label.append(code);
      form.append(label);
      for (const [value, text] of [
        [
          first ? 'architecture' : 'approve',
          first ? 'Confirm architecture review' : 'Approve conversion as a different manager',
        ],
        ['decline', 'Decline'],
      ]) {
        const btn = make('button', text);
        btn.type = 'submit';
        btn.value = value;
        form.append(btn);
      }
      form.onsubmit = (e) => {
        e.preventDefault();
        if (!e.submitter || busy) return;
        const digits = code.value;
        code.value = '';
        load({ num: row.num, revision: row.revision, action: e.submitter.value, code: digits });
      };
      card.append(
        make(
          'p',
          'Review the local checkpoint with the owner before deciding. Server and technology approvals remain separate.',
        ),
        form,
      );
    }
    return card;
  }
  // Do not display stale rows after a permission or network failure.
  async function load(args = {}) {
    if (busy) return;
    busy = true;
    try {
      const data = await window.Suite.invoke('web_prototypes', args);
      $('rows').replaceChildren(...data.map(render));
      $('panel').hidden = false;
      $('message').textContent = data.length ? data.length + ' recent prototypes.' : 'No prototypes reported.';
    } catch (err) {
      $('rows').replaceChildren();
      $('message').textContent = String(err);
    } finally {
      busy = false;
    }
  }
  $('refresh').onclick = () => load();
  window.Suite.who
    .then((me) => {
      if (['owner', 'admin'].includes(me?.role) && window.Suite.can(me, 'missions_make')) return load();
    })
    .catch(window.Suite.err);
})();

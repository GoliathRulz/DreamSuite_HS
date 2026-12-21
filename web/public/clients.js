// clients.js - runs the Clients page (clients.html): the Owner's switch for the whole Admin, the flex fields every
// client shares, each client with its title and field values, archive or bring back, and which Missions belong to
// which client. Field values arrive opened from their seal only for people with the Manage clients switch; the server
// checks every call again. Built with DOM calls and textContent only.
// Flow: Suite.who -> web_clients -> draw(); the switch -> web_clients_switch; Save field -> web_client_field;
// Remove -> web_client_field (remove); a client form -> web_client_save; Archive or Bring back ->
// web_client_archive; a Mission's picker -> web_mission_client. Every call answers with the whole view to draw.
// Works with: web/public/clients.html, shell.js, websam.js, admin.css, portfolio.css, web/server/lib/clients.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  let view = null;

  // A small button with words that runs fn.
  function btn(cls, words, fn, aria) {
    const b = el('button', cls, words);
    b.type = 'button';
    if (aria) b.setAttribute('aria-label', aria);
    b.addEventListener('click', fn);
    return b;
  }
  // Runs one change and draws the view it answers with, or shows its error.
  async function change(cmd, args) {
    S.err('');
    try {
      draw(await S.invoke(cmd, args));
      return true;
    } catch (x) {
      S.err(String(x));
      return false;
    }
  }
  // A labelled input for one flex field, filled with its value; returns the label and a reader.
  function input(f, value, prefix) {
    const id = prefix + '-f' + f.n;
    const l = el('label', f.kind === 'checkbox' || f.kind === 'toggle' ? 'inline' : '');
    let box;
    if (f.kind === 'dropdown') {
      box = el('select');
      const none = el('option', '', 'None');
      none.value = '';
      box.append(none, ...f.choices.map((c) => Object.assign(el('option', '', c), { value: c })));
      box.value = value || '';
    } else if (f.kind === 'checkbox' || f.kind === 'toggle') {
      box = el('input');
      box.type = 'checkbox';
      if (f.kind === 'toggle') box.setAttribute('role', 'switch');
      box.checked = !!value;
    } else {
      box = el('input');
      box.maxLength = 200;
      box.value = value || '';
    }
    box.id = id;
    if (f.required) box.required = true;
    const words = f.name + (f.required ? ' (required)' : '');
    if (box.type === 'checkbox') l.append(box, document.createTextNode(' ' + words));
    else l.append(document.createTextNode(words), box);
    const read = () => (box.type === 'checkbox' ? box.checked : box.value);
    return { l, read };
  }
  // A client's form: title then every field; Save sends web_client_save.
  function form(f, c, prefix) {
    f.replaceChildren();
    const t = el('input');
    t.maxLength = 80;
    t.required = true;
    t.value = c ? c.title : '';
    const tl = el('label', '', 'Title');
    tl.append(t);
    f.append(tl);
    const readers = {};
    for (const d of view.fields) {
      const { l, read } = input(d, c ? c.values[d.n] : '', prefix);
      readers[d.n] = read;
      f.append(l);
    }
    const save = el('button', '', c ? 'Save ' + c.title : 'Add client');
    save.type = 'submit';
    const row = el('p', 'row');
    row.append(save);
    f.append(row);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const values = {};
      for (const [n, read] of Object.entries(readers)) values[n] = read();
      const ok = await change('web_client_save', { id: c ? c.id : undefined, title: t.value, values });
      if (ok && !c) $('c-list-t').focus();
    };
  }

  // Draws the whole page from one view.
  function draw(v) {
    view = v;
    $('c-state').textContent = v.on
      ? 'Clients is on for this Admin.'
      : 'Clients is off for this Admin.' + (v.owner ? '' : ' Only the Owner switches it on.');
    $('c-sw-row').hidden = !v.owner;
    $('c-sw').textContent = v.on ? 'Switch Clients off' : 'Switch Clients on';
    for (const id of ['c-fields-p', 'c-list-p', 'c-ms-p']) $(id).hidden = !v.on;
    if (!v.on) return;
    // The fields.
    $('c-fields').replaceChildren(
      ...(v.fields.length
        ? v.fields.map((f) => {
            const li = el('li');
            const extra = f.kind === 'dropdown' ? ': ' + f.choices.join(', ') : '';
            li.append(
              el(
                'span',
                'what',
                f.n + '. ' + f.name + ', ' + v.kinds[f.kind] + (f.required ? ', required' : '') + extra,
              ),
              btn(
                'ghost',
                'Remove',
                () => change('web_client_field', { n: f.n, remove: true }),
                'Remove field ' + f.name,
              ),
            );
            return li;
          })
        : [el('li', 'empty', 'No fields yet. Every client has a title; add fields for anything else you track.')]),
    );
    // The clients.
    const cards = v.clients.map((c) => {
      const card = el('article', 'card');
      const hid = 'cl-' + c.id;
      const h = el('h3', '', c.title + (c.archived ? ' (archived)' : ''));
      h.id = hid;
      card.setAttribute('aria-labelledby', hid);
      card.append(h, el('p', 'hint', c.missions.length ? 'Missions: ' + c.missions.join(', ') : 'No Missions yet.'));
      if (!c.archived) {
        const f = el('form', 'stack');
        f.setAttribute('aria-labelledby', hid);
        form(f, c, hid);
        card.append(f);
      }
      card.append(
        btn(
          'ghost',
          c.archived ? 'Bring back' : 'Archive',
          () => change('web_client_archive', { id: c.id, archived: !c.archived }),
          (c.archived ? 'Bring back ' : 'Archive ') + c.title,
        ),
      );
      return card;
    });
    $('c-list').replaceChildren(...(cards.length ? cards : [el('p', 'empty', 'No clients yet.')]));
    form($('f-new'), null, 'new');
    // Which Missions are for which client.
    const live = v.clients.filter((c) => !c.archived);
    $('c-ms').replaceChildren(
      ...(v.missions.length
        ? v.missions.map((m) => {
            const li = el('li');
            const l = el('label', 'inline', m.name + ' is for ');
            const s = el('select');
            const none = el('option', '', 'No client');
            none.value = '';
            s.append(none, ...live.map((c) => Object.assign(el('option', '', c.title), { value: c.id })));
            s.value = live.some((c) => c.id === m.client) ? m.client : '';
            s.addEventListener('change', () => change('web_mission_client', { mission: m.id, client: s.value }));
            l.append(s);
            li.append(l);
            return li;
          })
        : [el('li', 'empty', 'No open Missions yet.')]),
    );
  }

  // Fills the field kind picker and shows the choices box only for a dropdown.
  function fieldForm() {
    const k = $('cf-kind');
    const kinds = view ? view.kinds : { text: 'Text', dropdown: 'Dropdown', checkbox: 'Checkbox', toggle: 'Toggle' };
    k.replaceChildren(...Object.entries(kinds).map(([id, w]) => Object.assign(el('option', '', w), { value: id })));
    const sync = () => {
      $('cf-ch-l').hidden = k.value !== 'dropdown';
      $('cf-req').disabled = k.value === 'checkbox' || k.value === 'toggle';
    };
    k.addEventListener('change', sync);
    sync();
    $('f-field').addEventListener('submit', (e) => {
      e.preventDefault();
      const choices = $('cf-ch')
        .value.split('\n')
        .map((x) => x.trim())
        .filter(Boolean);
      change('web_client_field', {
        n: Number($('cf-n').value),
        name: $('cf-name').value,
        kind: k.value,
        choices,
        required: $('cf-req').checked,
      });
    });
  }

  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('clients'));
  S.who
    .then(async (me) => {
      if (!me) return;
      if (!S.can(me, 'clients_manage')) {
        for (const panel of document.querySelectorAll('main .panel')) panel.hidden = true;
        S.err('Your role does not allow this page.');
        return;
      }
      $('c-sw-p').hidden = false;
      $('c-sw').addEventListener('click', () => change('web_clients_switch', { on: !(view && view.on) }));
      try {
        draw(await S.invoke('web_clients'));
      } catch (x) {
        S.err(String(x));
      }
      fieldForm();
    })
    .catch((x) => S.err(String(x)));
})();

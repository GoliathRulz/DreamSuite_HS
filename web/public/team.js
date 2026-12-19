// team.js - runs the People page (team.html) for the Owner and Admins: invite links for a role (fresh code); everyone
// with an account, with Change role and Remove (or Let back in), each with a fresh code, for the people this person
// may handle; the inventory (role, status, last sign-in, devices and their reported Missions, Missions) with Unlink for
// anyone's device; the role switches as a table of checkboxes (a change needs a fresh code and signs that role out);
// open invites; and the newest audit rows. Everything goes in as text; the server checks every call again.
// Flow: Suite.who (shell.js) -> (people_view) web_people, web_inventory, web_switches, (audit_view) web_audit; the
// forms -> web_invite, web_role_set, web_person_set, web_invites_cancel, web_device_unlink_any, web_switch_set;
// Walk me through -> WebSam.walk('people').
// Works with: web/public/team.html, shell.js, websam.js, web/server/lib/routes.mjs, lib/roles.mjs, lib/missions.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const invoke = S.invoke;
  let me = null;
  let roles = [];
  // Shows one sentence as the error, or hides it.
  const err = (t) => S.err(t);
  // Makes a 2FA Auth Code box inside its label.
  function codeBox() {
    const l = el('label', null, '2FA Auth Code');
    const i = el('input');
    i.inputMode = 'numeric';
    i.autocomplete = 'one-time-code';
    i.maxLength = 6;
    i.placeholder = '123456';
    i.required = true;
    l.append(i);
    return { l, i };
  }
  // Fills a select with options (value, words) and picks one.
  function options(sel, list, pick) {
    sel.replaceChildren(
      ...list.map(([v, w]) => {
        const o = el('option', null, w);
        o.value = v;
        if (v === pick) o.selected = true;
        return o;
      }),
    );
  }
  // Fills the audit table with the newest rows.
  async function audit() {
    if (!S.can(me, 'audit_view')) return;
    const rows = await invoke('web_audit');
    $('log').replaceChildren(
      ...rows.map((r) => {
        const tr = el('tr');
        for (const v of [new Date(r.at).toLocaleString(), r.what, r.name || '-', r.ok ? 'yes' : 'no', r.detail, r.ip])
          tr.append(el('td', null, v));
        return tr;
      }),
    );
  }
  // The words for a role id.
  const label = (id) => (roles.find((r) => r.id === id) || { label: id }).label;
  // Draws everyone; the people this person may handle get a role picker, Change role and Remove or Let back in.
  function people(v) {
    roles = v.roles;
    $('pp-n').textContent = String(v.people.length);
    $('pp-list').replaceChildren(
      ...v.people.map((p) => {
        const li = el('li');
        const who = el('span', 'who');
        who.append(
          el('b', null, p.name),
          document.createTextNode(
            ', ' +
              label(p.role) +
              (p.me ? ', you' : '') +
              (p.removed ? ', removed' : p.on ? ', signed in now' : '') +
              '. Last sign-in ' +
              S.ago(p.last) +
              '.',
          ),
        );
        li.append(who);
        if (p.handle) {
          const f = el('form', 'inline');
          const rl = el('label', null, 'Role for ' + p.name);
          const sel = el('select');
          rl.append(sel);
          options(
            sel,
            v.roles.filter((r) => r.give).map((r) => [r.id, r.label]),
            p.role,
          );
          const { l, i } = codeBox();
          const change = el('button', 'ghost', 'Change role');
          change.type = 'submit';
          change.value = 'role';
          const rm = el(
            'button',
            p.removed ? 'ghost' : 'danger',
            p.removed ? 'Let ' + p.name + ' back in' : 'Remove ' + p.name,
          );
          rm.type = 'submit';
          rm.value = 'remove';
          f.addEventListener('submit', async (e) => {
            e.preventDefault();
            err('');
            const code = i.value.trim();
            i.value = '';
            try {
              people(
                e.submitter && e.submitter.value === 'role'
                  ? await invoke('web_role_set', { id: p.id, role: sel.value, code })
                  : await invoke('web_person_set', { id: p.id, removed: !p.removed, code }),
              );
              inventory();
              audit();
            } catch (x) {
              err(String(x));
            }
          });
          f.append(rl, l, change, rm);
          li.append(f);
        }
        return li;
      }),
    );
    $('pp-inv').textContent = v.invites
      ? v.invites + (v.invites === 1 ? ' invite link is' : ' invite links are') + ' open (not used yet).'
      : 'No open invite links.';
    $('f-invx').hidden = !v.invites || !S.can(me, 'people_manage');
    $('inv-p').hidden = !S.can(me, 'people_manage');
    options(
      $('inv-role'),
      v.roles.filter((r) => r.give).map((r) => [r.id, r.label]),
      $('inv-role').value || 'power',
    );
  }
  // Draws the inventory and the device picker for Unlink.
  async function inventory() {
    const v = await invoke('web_inventory');
    $('iv-rows').replaceChildren(
      ...v.people.map((p) => {
        const tr = el('tr');
        const th = el('th', null, p.name);
        th.scope = 'row';
        tr.append(th);
        tr.append(
          el('td', null, p.role_label),
          el('td', null, p.removed ? 'Removed' : p.on ? 'Signed in now' : 'Active'),
          el('td', null, S.ago(p.last)),
        );
        const dv = el('td');
        if (!p.devices.length) dv.textContent = 'None';
        for (const d of p.devices) {
          const line = el(
            'div',
            null,
            d.name +
              ' (' +
              (d.inactivity?.paused ? 'paused' : d.online ? 'on' : 'off') +
              ', ' +
              (d.version ? 'DreamSuite ' + d.version : 'version not known') +
              ', seen ' +
              S.ago(d.seen) +
              ')',
          );
          const ms = [...new Set(d.on_missions.map((m) => m.name).concat(d.missions))];
          if (ms.length) line.append(el('div', 'hint', 'Missions: ' + ms.join(', ')));
          dv.append(line);
        }
        tr.append(dv, el('td', null, p.missions.length ? p.missions.map((m) => m.name).join(', ') : 'None'));
        return tr;
      }),
    );
    const devs = v.people.flatMap((p) => p.devices.map((d) => [d.id, p.name + ': ' + d.name]));
    options($('ul-dev'), devs, $('ul-dev').value);
    $('f-unlink').hidden = !v.devices_all || !devs.length;
    $('managed-devices').hidden = !v.devices_all || !devs.length;
    const devices = v.people.flatMap((p) => p.devices);
    options($('roll-device'), devs, $('roll-device').value);
    const refs = devices.filter((d) => d.online && d.shared && d.version === d.adminVersion);
    options(
      $('roll-ref'),
      refs.map((d) => [d.id, d.name + ' / ' + d.shared]),
      $('roll-ref').value,
    );
    // Show the selected device and its most recent update policy.
    function displayPolicy() {
      const d = devices.find((x) => x.id === $('roll-device').value);
      if (!d) return;
      $('roll-base').hidden = $('roll-action').value !== 'enforce';
      $('roll-info').textContent = [
        d.name,
        d.inactivity?.paused ? 'Paused. Owner must renew with Admin 2FA' : d.online ? 'Online' : 'Offline at last sync',
        d.inactivity?.due
          ? (d.inactivity.paused ? 'Archive' : 'Pause') +
            ' if inactive on ' +
            new Date(d.inactivity.due).toLocaleDateString()
          : '',
        'Installed ' + (d.version || 'unknown'),
        'Admin version ' + d.adminVersion,
        d.pack ? (d.runnerShared ? 'Enterprise wide · assigned Mission members' : 'Local only · station owner') : '',
        d.pack ? (d.runnerManage ? 'Runner Pack control allowed' : 'Runner Pack control blocked') : '',
        d.pack
          ? 'Used by ' +
            (devices
              .filter((p) => p.selected === d.id)
              .map((p) => p.name)
              .join(', ') || 'no reported PCs')
          : d.selected
            ? 'Runner ' + (devices.find((p) => p.id === d.selected)?.name || 'unavailable')
            : '',
        d.head
          ? 'Reported revision ' +
            d.head.slice(0, 10) +
            ' / last check ' +
            d.result +
            (d.tested !== d.head ? ' (different revision)' : '') +
            (d.failed?.length ? ' / failed ' + d.failed.join(', ') : '')
          : '',
        d.digest ? 'Rules receipt ' + d.digest.slice(0, 12) : 'No rules receipt',
        'PC runner: ' +
          (d.runner || 'unknown') +
          (d.runnerAllowed ? ', remote start allowed' : ', remote start blocked'),
        d.away ? 'Away updates enabled' : 'Away updates unavailable',
        d.installed
          ? 'Approved version reported installed'
          : d.target
            ? 'Approved ' + d.target + ', awaiting installation report'
            : 'No pending approval',
        d.changed
          ? d.confirmed
            ? d.online
              ? 'Policy confirmed by PC'
              : 'Policy confirmed at last sync'
            : d.shared
              ? 'Awaiting policy confirmation from PC'
              : 'Update the PC and sync to confirm policy'
          : '',
        d.policy
          ? d.aligned
            ? 'Reported versions match. Full checks required'
            : 'Version mismatch. Admin holds managed pushes'
          : 'Standard checks',
        d.baseline ? 'Required kit / rules / graphics ' + d.baseline : '',
        d.shared ? 'Reported kit / rules / graphics ' + d.shared : 'Versions unavailable',
      ]
        .filter(Boolean)
        .join('. ');
    }
    $('roll-device').onchange = $('roll-action').onchange = () => {
      $('roll-result').textContent = '';
      $('roll-code').value = '';
      displayPolicy();
    };
    displayPolicy();
    $('rollout-form').onsubmit = async (e) => {
      e.preventDefault();
      const id = $('roll-device').value;
      const d = devices.find((x) => x.id === id);
      const reference = $('roll-ref').value;
      const code = $('roll-code').value.trim();
      $('roll-code').value = '';
      if (!d) return;
      try {
        await invoke('web_rollout', {
          id,
          reference,
          baseline: refs.find((x) => x.id === reference)?.shared,
          operation: $('roll-action').value,
          code,
          target: d.adminVersion,
        });
        $('roll-result').textContent =
          'Saved for ' + d.name + '. Check the next device report to confirm installation or enforcement.';
        await inventory();
        audit();
      } catch (x) {
        $('roll-result').textContent = String(x);
      }
    };
  }
  // Draws the role switches: one row per switch, one checkbox per role; locked cells cannot be changed.
  function switches(v) {
    const hr = el('tr');
    hr.append(el('th', null, 'Switch'));
    for (const r of v.roles) {
      const th = el('th', null, r.label);
      th.scope = 'col';
      hr.append(th);
    }
    $('sw-head').replaceChildren(hr);
    $('sw-rows').replaceChildren(
      ...v.perms.map((pm) => {
        const tr = el('tr');
        const th = el('th', null, pm.label + (pm.account ? ' (account)' : ''));
        th.scope = 'row';
        tr.append(th);
        for (const g of v.grid) {
          const cell = g.perms.find((x) => x.perm === pm.id);
          const td = el('td');
          const box = el('input');
          box.type = 'checkbox';
          box.checked = cell.on;
          box.disabled = cell.locked || !cell.mine;
          box.setAttribute('aria-label', label(g.role) + ': ' + pm.label + (cell.locked ? ' (locked)' : ''));
          box.addEventListener('change', async () => {
            err('');
            const code = $('sw-code').value.trim();
            if (!/^[0-9]{6}$/.test(code)) {
              box.checked = !box.checked;
              err('Type your 2FA Auth Code first, then tick the switch.');
              $('sw-code').focus();
              return;
            }
            $('sw-code').value = '';
            try {
              switches(await invoke('web_switch_set', { role: g.role, perm: pm.id, on: box.checked, code }));
              audit();
            } catch (x) {
              box.checked = !box.checked;
              err(String(x));
            }
          });
          td.append(box);
          if (cell.locked) td.append(el('span', 'hint', ' locked'));
          tr.append(td);
        }
        return tr;
      }),
    );
  }
  $('f-invx').addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    const code = $('invx-code').value.trim();
    $('invx-code').value = '';
    try {
      people(await invoke('web_invites_cancel', { code }));
      audit();
    } catch (x) {
      err(String(x));
    }
  });
  $('f-inv').addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    const code = $('inv-code').value.trim();
    $('inv-code').value = '';
    try {
      const r = await invoke('web_invite', { code, role: $('inv-role').value });
      $('inv-link').textContent = r.link + ' (for a ' + label(r.role) + ')';
      $('inv-out').hidden = false;
      if (window.Bot) window.Bot.come('thumb', 'Invite link made. It works once, for 72 hours.', { kind: 'invite' });
      audit();
      invoke('web_people')
        .then(people)
        .catch(() => {});
    } catch (x) {
      err(String(x));
    }
  });
  $('f-unlink').addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    const code = $('ul-code').value.trim();
    $('ul-code').value = '';
    try {
      await invoke('web_device_unlink_any', { id: $('ul-dev').value, code });
      inventory();
      audit();
    } catch (x) {
      err(String(x));
    }
  });
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('people'));
  S.who
    .then(async (w) => {
      me = w;
      $('who').textContent = 'Signed in as ' + w.name + ', ' + w.role_label + '.';
      if (!S.can(w, 'people_view')) {
        err('Your role does not see people. Ask an Admin if you need to.');
        return;
      }
      $('owner').hidden = false;
      $('audit').hidden = !S.can(w, 'audit_view');
      try {
        people(await invoke('web_people'));
        await inventory();
        switches(await invoke('web_switches'));
        await audit();
      } catch (x) {
        err(String(x));
      }
    })
    .catch((x) => err(String(x)));
})();

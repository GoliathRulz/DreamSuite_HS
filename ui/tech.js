// CATALOGUE: the tech every mission may use, one page each, and the new-tech path: ask with a reason, page drafted,
// checked (licence, OSV, the asking mission's threat model row), then approved with a 2FA Auth Code. Removing approved
// tech is the same path in reverse, once no mission uses it.
// Flow: load asks tech_view and draws the pages and requests; Ask, Check it, Approve and Remove each call one tech_*
// command and draw again. Page text is drawn as text nodes only, never as HTML.
// Works with: src-tauri/src/tech.rs and lib.rs (the commands), src-tauri/tech/*.md (the pages), ui/index.html.
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  let view = null;

  // Draws a page's text: "## " lines become headings and the rest paragraphs, all as plain text.
  function body(text) {
    const box = el('div', 'tech__body');
    text.split(/\n\s*\n/).forEach((block) => {
      const t = block.trim();
      if (!t) return;
      if (t.startsWith('## ')) {
        const [h, ...rest] = t.split('\n');
        box.append(el('h4', '', h.slice(3)));
        if (rest.length) box.append(el('p', '', rest.join(' ')));
      } else box.append(el('p', '', t.replace(/\n/g, ' ')));
    });
    return box;
  }

  // One fact line of a page, left out when the page has nothing for it.
  function fact(dl, k, v) {
    if (!v) return;
    dl.append(el('dt', '', k), el('dd', '', v));
  }

  // One catalogue page as a card: name, area, licence and who uses it; its facts and text open below.
  function pageCard(p) {
    const li = el('li', 'tech__card');
    const used = view.used_by[p.id] || [];
    const head = el('div', 'tech__head');
    head.append(
      el('strong', '', p.name),
      el('span', 'tech__area', p.area),
      el('span', 'tech__origin' + (p.origin === 'approved' ? ' tech__origin--new' : ''), p.origin),
    );
    li.append(
      head,
      el(
        'p',
        'tech__lic',
        p.licence + (p.osi === 'yes' ? ' (open source)' : p.osi === 'no' ? ' (not open source)' : ''),
      ),
    );
    li.append(el('p', 'tech__used', used.length ? 'Used by ' + used.join(', ') : 'No mission uses it yet'));
    const d = el('details', 'tech__more');
    d.append(el('summary', '', 'Page'));
    const dl = el('dl', 'facts tech__facts');
    fact(dl, 'Version', p.version);
    fact(dl, 'Hosts', p.hosts);
    fact(dl, 'Ports', p.ports);
    fact(dl, 'Keys', p.keys);
    fact(dl, 'Watched', p.sources);
    d.append(dl, body(p.body));
    li.append(d);
    return li;
  }

  // One request on the new-tech path: its drafted page, its checks and the next button.
  function reqCard(r) {
    const li = el('li', 'tech__req');
    const head = el('div', 'tech__head');
    head.append(
      el('strong', '', r.name + ' ' + r.version),
      el('span', 'tech__area', r.eco + ' ' + r.package),
      el('span', 'tech__origin' + (r.state === 'approved' ? ' tech__origin--new' : ''), r.state),
    );
    li.append(head, el('p', 'hint', 'For ' + r.mission + ': ' + r.why));
    if (r.checks.length) {
      const ul = el('ul', 'tech__checks');
      r.checks.forEach((c) => {
        const x = el('li', c.ok ? 'ok' : 'bad');
        x.append(el('strong', '', (c.ok ? 'Pass ' : 'Fail ') + c.name + ': '), document.createTextNode(c.detail));
        ul.append(x);
      });
      li.append(ul);
    }
    const d = view.drafts.find((x) => x.id === r.id);
    if (d) {
      const det = el('details', 'tech__more');
      det.append(el('summary', '', 'Drafted page'), body(d.body));
      li.append(det);
    }
    const row = el('div', 'row tech__acts');
    const msg = el('span', 'hint');
    msg.setAttribute('role', 'status');
    if (r.state !== 'approved') {
      const b = el('button', 'ghost', r.checks.length ? 'Check it again' : 'Check it');
      b.type = 'button';
      b.addEventListener('click', async () => {
        msg.textContent = 'Checking: licence, OSV and the threat model row.';
        b.disabled = true;
        try {
          await invoke('tech_check', { id: r.id });
          await load();
        } catch (e) {
          msg.textContent = String(e);
          b.disabled = false;
        }
      });
      row.append(b);
    }
    const allOk = r.checks.length && r.checks.every((c) => c.ok);
    const code = el('input');
    code.inputMode = 'numeric';
    code.maxLength = 6;
    code.autocomplete = 'one-time-code';
    code.placeholder = '123456';
    const lab = el('label', 'tech__code', '2FA Auth Code ');
    lab.append(code);
    if (r.state !== 'approved' && allOk) {
      const a = el('button', '', 'Approve into the catalogue');
      a.type = 'button';
      a.addEventListener('click', () =>
        guarded('tech_approve', r.id, code, msg, 'Approved. Missions may use ' + r.name + ' now.'),
      );
      row.append(lab, a);
    }
    const rm = el('button', 'ghost', r.state === 'approved' ? 'Remove from the catalogue' : 'Remove the request');
    rm.type = 'button';
    rm.addEventListener('click', () => {
      if (!lab.isConnected) row.append(lab);
      guarded('tech_remove', r.id, code, msg, 'Removed.');
    });
    row.append(rm, msg);
    li.append(row);
    return li;
  }

  // Runs an approve or remove with the 2FA Auth Code, saying what happened.
  async function guarded(cmd, id, input, msg, done) {
    const code = input.value.trim();
    input.value = '';
    if (!/^[0-9]{6}$/.test(code)) {
      msg.textContent = 'Type the 6-digit 2FA Auth Code from your authenticator app.';
      input.focus();
      return;
    }
    try {
      await invoke(cmd, { id, code });
      await load();
      if (window.Bot) window.Bot.come('thumb', done, { always: true });
    } catch (e) {
      msg.textContent = String(e);
    }
  }

  // Reads the catalogue and the requests and draws them.
  async function load() {
    if (!invoke) return;
    try {
      view = await invoke('tech_view');
    } catch (e) {
      $('tc-n').textContent = String(e);
      return;
    }
    $('tc-n').textContent = view.pages.length + ' items';
    const ul = $('tc-pages');
    ul.textContent = '';
    view.pages.forEach((p) => ul.append(pageCard(p)));
    const eco = $('tc-eco');
    if (!eco.options.length)
      view.ecosystems.forEach((x) => {
        const o = el('option', '', x);
        o.value = x;
        eco.append(o);
      });
    const ms = $('tc-mission');
    const keep = ms.value;
    ms.textContent = '';
    view.missions.forEach((x) => {
      const o = el('option', '', x);
      o.value = x;
      ms.append(o);
    });
    if (keep) ms.value = keep;
    const rq = $('tc-reqs');
    rq.textContent = '';
    if (!view.requests.length) rq.append(el('li', 'stackp__none', 'No new tech asked for yet.'));
    view.requests.forEach((r) => rq.append(reqCard(r)));
  }

  // Hooks up the ask form and reloads whenever the Catalogue screen opens.
  function wire() {
    $('tc-ask').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('tc-ask-msg');
      msg.textContent = '';
      try {
        await invoke('tech_request', {
          name: $('tc-name').value,
          eco: $('tc-eco').value,
          package: $('tc-pkg').value,
          version: $('tc-ver').value,
          licence: $('tc-lic').value,
          why: $('tc-why').value,
          mission: $('tc-mission').value,
        });
        ['tc-name', 'tc-pkg', 'tc-ver', 'tc-lic', 'tc-why'].forEach((id) => {
          $(id).value = '';
        });
        msg.textContent = 'Asked. Press Check it on the request below.';
        await load();
      } catch (err) {
        msg.textContent = String(err);
      }
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'tech') load();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();

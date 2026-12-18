// board.js - runs the Who's on what page (board.html): pick a Mission, see its work in three stage columns
// (Development, Pre-production, Production) with each item's owner, device, branch, what the PC reports about that
// branch, a waiting handoff and the last lines of its timeline. With the work switch: add work, move it to the next or
// previous stage, change owner, device or branch, hand it off with why and the phase still owed, mark it done. The
// person a handoff waits on accepts or turns it down here or on Home. Everything goes in as text; the server checks
// each call again (lib/work.mjs). The board refreshes quietly every 30 seconds so PC reports stay current.
// Flow: Suite.who -> web_missions -> pick (address ?m=id, else the first) -> web_board -> draw(); forms ->
// web_work_make, web_work_set, web_handoff, web_handoff_answer; Walk me through -> WebSam.walk('board').
// Works with: web/public/board.html, shell.js, websam.js, web/server/lib/work.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const invoke = S.invoke;
  const ORDER = ['dev', 'preprod', 'prod'];
  let cur = null,
    epoch = 0,
    writing = false,
    polling = false;
  const drafts = new Map();
  const err = (t) => S.err(t);
  // A small button with words that runs fn.
  function btn(cls, words, fn) {
    const b = el('button', cls, words);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  // Runs one change and redraws from the board it returns, or shows its error.
  async function change(cmd, args) {
    if (writing) {
      err('A change is still saving. Please try again when it finishes.');
      return false;
    }
    writing = true;
    const key = ++epoch;
    err('');
    try {
      const v = await invoke(cmd, args);
      if (key !== epoch) return false;
      if (v && v.items) draw(v);
      else await load();
      return true;
    } catch (x) {
      err(String(x));
      return false;
    } finally {
      writing = false;
    }
  }
  // Fills a select with [value, words] pairs, keeping value v picked.
  function fill(sel, list, v) {
    sel.replaceChildren(
      ...list.map(([k, w]) => {
        const o = el('option', null, w);
        o.value = k;
        if (k === v) o.selected = true;
        return o;
      }),
    );
  }
  // A labelled select made from pairs.
  function picker(words, list, v) {
    const l = el('label', null, words);
    const s = el('select');
    fill(s, list, v);
    l.append(s);
    return { l, s };
  }
  // A labelled text input with a length limit.
  function field(words, v, max) {
    const l = el('label', null, words);
    const i = el('input');
    i.maxLength = max;
    i.value = v || '';
    l.append(i);
    return { l, i };
  }
  // The owner, device and stage choices for this board.
  const people = (v) => [['', 'Nobody yet'], ...v.people.map((p) => [p.id, p.name])];
  const devices = (v) => [['', 'No device'], ...v.devices.map((d) => [d.id, d.name + ' (' + d.who + ')'])];
  // One item as a card.
  function card(v, i) {
    const c = el('article', 'card work');
    c.setAttribute('aria-labelledby', 'w-' + i.id);
    const h = el('h4', null, i.title);
    h.id = 'w-' + i.id;
    c.append(h);
    const facts = el('ul', 'mini');
    facts.append(el('li', null, 'Owner: ' + (i.owner ? i.owner.name + (i.owner.me ? ' (you)' : '') : 'nobody yet')));
    if (i.device || i.branch)
      facts.append(
        el(
          'li',
          null,
          'Where: ' + [i.device && i.device.name, i.branch && 'branch ' + i.branch].filter(Boolean).join(', '),
        ),
      );
    if (i.evidence.words) {
      const li = el('li', 'ev ev--' + i.evidence.level);
      li.append(
        el(
          'span',
          'vtag ' + (i.evidence.level === 'ok' ? 'same' : i.evidence.level === 'warn' ? 'behind' : 'unknown'),
          i.evidence.level === 'ok' ? 'Pushed' : i.evidence.level === 'warn' ? 'Check' : 'PC says',
        ),
        document.createTextNode(' ' + i.evidence.words),
      );
      facts.append(li);
    }
    c.append(facts);
    if (i.handoff) {
      const p = el(
        'p',
        'handoff',
        'Handoff to ' +
          i.handoff.to.name +
          ': ' +
          i.handoff.why +
          (i.handoff.owed ? '. Still owed: ' + i.handoff.owed : ''),
      );
      c.append(p);
      if (i.handoff.to.me)
        c.append(
          btn(null, 'Accept it', () => change('web_handoff_answer', { id: i.id, accept: true })),
          btn('ghost', 'Turn it down', () => change('web_handoff_answer', { id: i.id, accept: false })),
        );
      else if (v.edit)
        c.append(btn('ghost', 'Take the handoff back', () => change('web_handoff', { id: i.id, to: '' })));
    }
    if (v.edit && i.state === 'open') {
      const at = ORDER.indexOf(i.stage);
      const row = el('p', 'btns');
      if (at < 2)
        row.append(
          btn(null, 'Move to ' + v.stages[ORDER[at + 1]], () =>
            change('web_work_set', { id: i.id, stage: ORDER[at + 1] }),
          ),
        );
      if (at > 0)
        row.append(
          btn('ghost', 'Back to ' + v.stages[ORDER[at - 1]], () =>
            change('web_work_set', { id: i.id, stage: ORDER[at - 1] }),
          ),
        );
      row.append(btn('ghost', 'Mark done', () => change('web_work_set', { id: i.id, done: true })));
      c.append(row);
      // Hand it off.
      const hd = el('details');
      hd.append(el('summary', null, 'Hand off ' + i.title));
      const hf = el('form', 'stack');
      const to = picker(
        'To',
        v.people.filter((p) => !i.owner || p.id !== i.owner.id).map((p) => [p.id, p.name]),
      );
      const why = field('Why it is moving', '', 300);
      why.i.required = true;
      const owed = field('Phase still owed (optional)', '', 300);
      const send = el('button', null, 'Offer the handoff');
      send.type = 'submit';
      hf.addEventListener('submit', (e) => {
        e.preventDefault();
        change('web_handoff', { id: i.id, to: to.s.value, why: why.i.value, owed: owed.i.value });
      });
      hf.append(to.l, why.l, owed.l, send);
      hd.append(hf);
      c.append(hd);
      // Change details.
      const ed = el('details');
      ed.append(el('summary', null, 'Change ' + i.title));
      const ef = el('form', 'stack');
      const t = field('What is it', i.title, 120);
      const o = picker('Owner', people(v), i.owner ? i.owner.id : '');
      const d = picker('Device', devices(v), i.device ? i.device.id : '');
      const b = field('Branch', i.branch, 120);
      b.i.spellcheck = false;
      b.i.autocomplete = 'off';
      const save = el('button', null, 'Save');
      save.type = 'submit';
      ef.addEventListener('submit', (e) => {
        e.preventDefault();
        change('web_work_set', { id: i.id, title: t.i.value, owner: o.s.value, device: d.s.value, branch: b.i.value });
      });
      ef.append(t.l, o.l, d.l, b.l, save);
      ed.append(ef);
      c.append(ed);
    }
    if (i.events.length) {
      const tl = el('details');
      tl.append(el('summary', null, 'Timeline'));
      const ul = el('ul', 'mini');
      for (const e of i.events)
        ul.append(el('li', null, new Date(e.at).toLocaleString() + ', ' + e.who + ': ' + e.words));
      tl.append(ul);
      c.append(tl);
    }
    return c;
  }
  // Draws one Mission board: summary, columns, done.
  function draw(v) {
    $('technology-hold').textContent = v.review?.length
      ? 'Production held for technology review. ' +
        v.review.map((t) => t.name + ' / ' + t.component + ' / ' + t.state).join('. ')
      : '';
    $('b-sum').textContent =
      v.mission.name +
      ': ' +
      v.counts.dev +
      ' in Development, ' +
      v.counts.preprod +
      ' in Pre-production, ' +
      v.counts.prod +
      ' in Production, ' +
      v.counts.done +
      ' done.';
    $('b-brief').href = '/web/brief.html?m=' + encodeURIComponent(v.mission.id);
    $('b-add').hidden = !v.edit;
    if (v.edit) {
      fill($('a-owner'), people(v), $('a-owner').value);
      fill($('a-device'), devices(v), $('a-device').value);
      fill(
        $('a-stage'),
        ORDER.map((k) => [k, v.stages[k]]),
        $('a-stage').value || 'dev',
      );
    }
    $('b-cols').replaceChildren(
      ...ORDER.map((k) => {
        const col = el('section', 'panel stage');
        col.setAttribute('aria-labelledby', 'col-' + k);
        const list = v.items.filter((i) => i.state === 'open' && i.stage === k);
        const h = el('h2', null, v.stages[k] + ' ');
        h.id = 'col-' + k;
        h.append(el('span', 'count', String(list.length)));
        col.append(h);
        col.append(
          el(
            'p',
            'hint',
            k === 'dev' ? 'On a PC, in a branch.' : k === 'preprod' ? 'Merged to the private GitHub main.' : 'Live.',
          ),
        );
        if (!list.length) col.append(el('p', 'empty', 'Nothing here.'));
        for (const i of list) col.append(card(v, i));
        return col;
      }),
    );
    const done = v.items.filter((i) => i.state === 'done');
    $('b-done-t').textContent = 'Done (' + done.length + ')';
    $('b-done').replaceChildren(
      ...done.map((i) => {
        const li = el('li');
        li.append(el('span', 'what', i.title + ', ' + i.stage_label + (i.owner ? ', ' + i.owner.name : '')));
        if (v.edit)
          li.append(
            btn('ghost', 'Open ' + i.title + ' again', () => change('web_work_set', { id: i.id, done: false })),
          );
        return li;
      }),
    );
    if (!done.length) $('b-done').append(el('li', 'empty', 'Nothing done yet.'));
  }
  // Loads the picked Mission's board.
  async function load(quiet) {
    if (!cur || (quiet && (document.hidden || polling || writing))) return;
    const key = ++epoch;
    if (quiet) polling = true;
    try {
      const v = await (quiet ? window.DS_WEB.poll : invoke)('web_board', { mission: cur });
      if (
        key !== epoch ||
        (quiet &&
          (document.hidden ||
            document.querySelector('#main details[open] form') ||
            $('f-add').contains(document.activeElement)))
      )
        return;
      draw(v);
      $('b-brief').hidden = false;
    } catch (x) {
      if (!quiet && key === epoch) err(String(x));
    } finally {
      if (quiet) polling = false;
    }
  }
  $('f-pick').addEventListener('submit', (e) => e.preventDefault());
  $('b-pick').addEventListener('change', () => {
    drafts.set(cur, [$('a-title').value, $('a-branch').value]);
    cur = $('b-pick').value;
    $('f-add').reset();
    [$('a-title').value, $('a-branch').value] = drafts.get(cur) || ['', ''];
    $('b-brief').hidden = $('b-add').hidden = true;
    $('b-cols').replaceChildren();
    $('b-done').replaceChildren();
    $('b-done-t').textContent = 'Done';
    $('technology-hold').textContent = '';
    $('b-sum').textContent = 'Loading Mission...';
    history.replaceState(null, '', '?m=' + encodeURIComponent(cur));
    load();
  });
  $('f-add').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('a-title').value,
      branch = $('a-branch').value;
    const saved = await change('web_work_make', {
      mission: cur,
      title: $('a-title').value,
      owner: $('a-owner').value,
      device: $('a-device').value,
      branch: $('a-branch').value,
      stage: $('a-stage').value,
    });
    if (saved && title === $('a-title').value && branch === $('a-branch').value) {
      $('a-title').value = '';
      $('a-branch').value = '';
    }
  });
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('board'));
  S.who
    .then(async () => {
      try {
        const ms = (await invoke('web_missions')).missions.filter((m) => !m.archived);
        $('b-none').hidden = ms.length > 0;
        $('f-pick').hidden = !ms.length;
        if (!ms.length) return;
        fill(
          $('b-pick'),
          ms.map((m) => [m.id, m.name]),
        );
        const want = new URLSearchParams(location.search).get('m');
        cur = ms.some((m) => m.id === want) ? want : ms[0].id;
        $('b-pick').value = cur;
        await load();
        setInterval(() => {
          if (!document.hidden && !document.querySelector('#main details[open] form')) load(true);
        }, 30000);
      } catch (x) {
        err(String(x));
      }
    })
    .catch((x) => err(String(x)));
})();

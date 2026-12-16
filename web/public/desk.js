// desk.js - runs the Help desk page (desk.html): pick a Mission (or every ticket you filed or hold), file a ticket
// with screenshots (picked or pasted into the description), find tickets by status, area, words and "only mine",
// open one for its conversation and screenshots, and, for people who triage, change its status, area and assignee,
// confirm a duplicate, turn it into a story, and keep the Mission's areas and owners. The Mission's manager switches
// its Help desk on or off. Built with DOM calls and textContent only; screenshots are sent as base64 and come back
// only as the server's own WebP; the server checks every call again (lib/helpdesk.mjs).
// Flow: Suite.who -> web_missions -> pick (address ?t=ticket or ?m=Mission, else the first) -> web_desk + web_tickets
// -> draw; each form or button calls one web_ticket_*, web_desk_area or web_desk_switch command, then draws again.
// Works with: web/public/desk.html, desk-crew.js (told by a desk:mission event), shell.js, websam.js, admin.css,
// web/server/lib/helpdesk.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const invoke = S.invoke;
  // The pictures a screenshot may be, the largest one sent, and the most on one ticket (the server checks again).
  const PIC_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  const PIC_MAX = 3 * 1024 * 1024;
  const PICS_MAX = 5;
  let me = null; // who is signed in
  let cur = ''; // the Mission shown, or '' for every ticket you filed or hold
  let d = null; // the Mission's desk as the server last sent it
  let open = null; // the ticket open, as the server last sent it
  let pics = []; // screenshots waiting to be sent with a new ticket: { name, data (base64), url (data: address) }
  const err = (t) => S.err(t);

  // A small button with words that runs fn.
  function btn(cls, words, fn) {
    const b = el('button', cls, words);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  // Fills a select with [value, words] pairs, keeping value w picked.
  function fill(sel, list, w) {
    sel.replaceChildren(
      ...list.map(([k, t]) => {
        const o = el('option', null, t);
        o.value = k;
        if (String(k) === String(w)) o.selected = true;
        return o;
      }),
    );
  }
  // Runs one command and returns its answer, or null after showing its error.
  async function run(cmd, args) {
    err('');
    try {
      return await invoke(cmd, args);
    } catch (x) {
      err(String(x));
      return null;
    }
  }

  // Reads one picked or pasted picture as base64 after checking its kind and size here first.
  function readPic(file) {
    return new Promise((resolve, reject) => {
      if (!PIC_TYPES.includes(file.type)) return reject(new Error('Screenshots are PNG, JPEG or WebP pictures only.'));
      if (file.size > PIC_MAX) return reject(new Error('A screenshot is up to 3 MB.'));
      const r = new FileReader();
      r.onload = () => {
        const url = String(r.result);
        resolve({ name: file.name || 'Pasted screenshot', url, data: url.slice(url.indexOf(',') + 1) });
      };
      r.onerror = () => reject(new Error('That picture could not be read.'));
      r.readAsDataURL(file);
    });
  }
  // Adds pictures to the new ticket's list (up to 5) and draws the list.
  async function addPics(files) {
    for (const f of files) {
      if (pics.length >= PICS_MAX) {
        err('A ticket holds up to ' + PICS_MAX + ' screenshots.');
        break;
      }
      try {
        pics.push(await readPic(f));
      } catch (x) {
        err(x.message);
      }
    }
    drawPics();
  }
  // Draws the screenshots waiting to go with a new ticket, each with Remove.
  function drawPics() {
    $('d-thumbs').replaceChildren(
      ...pics.map((p, i) => {
        const li = el('li');
        const img = el('img');
        img.src = p.url;
        img.alt = 'Screenshot ' + (i + 1) + ' to send: ' + p.name;
        li.append(
          img,
          btn('ghost', 'Remove', () => {
            pics.splice(i, 1);
            drawPics();
            $('d-pics').focus();
          }),
        );
        return li;
      }),
    );
  }

  // Draws the Mission picker: "Every ticket you filed or hold" first, then each open Mission.
  async function missions() {
    const ms = (((await run('web_missions')) || {}).missions || []).filter((m) => !m.archived);
    const list = [['', 'Every ticket you filed or hold']].concat(ms.map((m) => [m.id, m.name]));
    if (!cur && ms.length) cur = ms[0].id;
    fill($('d-pick'), list, cur);
    $('d-none').hidden = ms.length > 0;
  }
  // Loads the Mission's desk (or none for "every ticket") and the ticket list.
  async function load() {
    d = null;
    $('d-off').hidden = true;
    if (cur) {
      try {
        d = await invoke('web_desk', { mission: cur });
      } catch (x) {
        if (/switched off/.test(String(x))) $('d-off').hidden = false;
        else err(String(x));
      }
    }
    drawDesk();
    await list();
    // Crew Honors and the AI review (desk-crew.js) follow the Mission picked.
    document.dispatchEvent(
      new CustomEvent('desk:mission', { detail: { mission: d ? cur : '', triage: !!(d && d.may.triage) } }),
    );
  }
  // Draws what the Mission's desk allows: the file form, filters, areas and the switch.
  function drawDesk() {
    const on = !cur || !!d;
    $('d-body').hidden = !on;
    $('d-file-p').hidden = !(d && d.may.file);
    $('d-areas-p').hidden = !(d && d.may.triage);
    $('f-switch').hidden = !cur || !(me && (S.can(me, 'missions_make') || S.can(me, 'missions_members')));
    $('d-switch').checked = !!d;
    $('d-sum').textContent = d
      ? (d.may.triage ? 'You triage tickets here. ' : d.may.see_all ? 'You see every ticket here. ' : '') +
        (d.may.file ? 'You can file tickets here.' : '')
      : cur
        ? ''
        : 'Every ticket you filed or hold, on every Mission.';
    const kinds = d ? d.kinds : { bug: 'Something is broken', idea: 'An idea', question: 'A question' };
    fill($('d-kind'), Object.entries(kinds), 'bug');
    const areas = d ? d.areas.map((a) => [a.id, a.name + (a.owner_name ? ' (' + a.owner_name + ')' : '')]) : [];
    fill($('d-area'), [['', "Not sure (the team's box)"]].concat(areas), '');
    fill($('d-farea'), [['', 'Any area']].concat(areas), $('d-farea').value);
    const sts = d ? d.statuses : {};
    fill(
      $('d-st'),
      [
        ['open', 'Open'],
        ['', 'All but archived'],
      ].concat(Object.entries(sts)),
      $('d-st').value || 'open',
    );
    $('d-farea').closest('label').hidden = !d;
    if (d && d.may.triage) drawAreas();
  }
  // Draws the Mission's areas with an owner pick, Save and Remove each.
  function drawAreas() {
    const team = [['', 'No owner']].concat(d.team.map((p) => [p.id, p.name]));
    fill($('d-aowner'), team, '');
    $('d-areas').replaceChildren(
      ...d.areas.map((a) => {
        const li = el('li');
        const sel = el('select');
        sel.setAttribute('aria-label', 'Owner of ' + a.name);
        fill(sel, team, a.owner || '');
        li.append(
          el('strong', null, a.name),
          ' ',
          sel,
          ' ',
          btn('ghost', 'Save owner', async () => {
            const r = await run('web_desk_area', { mission: cur, id: a.id, owner: sel.value });
            if (r) await load();
          }),
          ' ',
          btn('ghost', 'Remove', async () => {
            const r = await run('web_desk_area', { mission: cur, id: a.id, remove: true });
            if (r) await load();
          }),
        );
        return li;
      }),
    );
  }
  // Asks for the tickets with the filters set and draws the list.
  async function list() {
    if (cur && !d) {
      $('d-list').replaceChildren();
      $('d-n').textContent = '0';
      return;
    }
    const rows =
      (await run('web_tickets', {
        mission: cur || undefined,
        status: $('d-st').value,
        area: (d && $('d-farea').value) || undefined,
        words: $('d-words').value,
        mine: $('d-mine').checked,
      })) || [];
    $('d-n').textContent = String(rows.length);
    if (!rows.length) {
      $('d-list').replaceChildren(el('li', 'empty', 'No tickets here.'));
      return;
    }
    $('d-list').replaceChildren(
      ...rows.map((t) => {
        const li = el('li', 'ticket st-' + t.status);
        const b = btn('link', '#' + t.no + ' ' + t.title, () => view(t.id));
        li.append(
          b,
          el(
            'span',
            'hint',
            t.status_words +
              ' · ' +
              t.kind_words +
              (cur ? '' : ' · ' + t.mission_name) +
              (t.area_name ? ' · ' + t.area_name : '') +
              ' · ' +
              (t.assignee_name ? 'with ' + t.assignee_name : "in the team's box") +
              ' · ' +
              S.ago(t.changed),
          ),
        );
        return li;
      }),
    );
  }

  // Opens one ticket: its words, screenshots, possible duplicates, triage and conversation.
  async function view(id) {
    const g = await run('web_ticket_get', { id });
    if (!g) return;
    open = g;
    const t = g.ticket;
    $('d-view-p').hidden = false;
    $('d-view-t').textContent = '#' + t.no + ' ' + t.title;
    $('d-meta').textContent =
      t.kind_words +
      ' on ' +
      t.mission_name +
      ' · ' +
      t.status_words +
      (t.area_name ? ' · area ' + t.area_name : '') +
      ' · filed by ' +
      t.filer_name +
      ' ' +
      S.ago(t.made) +
      ' · ' +
      (t.assignee_name ? 'with ' + t.assignee_name : "in the team's box");
    $('d-text').textContent = t.body || '(No description.)';
    $('d-imgs').replaceChildren(
      ...g.images.map((im, i) => {
        const li = el('li');
        const a = el('a');
        a.href = '/api/ticket-image/' + im.id;
        a.target = '_blank';
        a.rel = 'noopener';
        const img = el('img');
        img.src = '/api/ticket-image/' + im.id;
        img.alt = 'Screenshot ' + (i + 1) + ' of ticket #' + t.no + ', ' + im.width + ' by ' + im.height + ' pixels';
        img.width = Math.min(im.width, 320);
        img.height = Math.round((img.width / im.width) * im.height);
        a.append(img);
        li.append(a);
        return li;
      }),
    );
    $('f-pic').hidden = !g.may.image;
    drawDupes(g);
    drawTriage(g);
    $('d-notes').replaceChildren(
      ...g.notes.map((n) => {
        const li = el('li', 'tnote ' + n.kind);
        li.append(el('span', 'who', n.who + ' · ' + S.ago(n.at)), el('p', null, n.words));
        return li;
      }),
    );
    $('f-comment').hidden = !g.may.comment;
    let h = $('d-answer-h');
    if (g.may.answer && !h) {
      h = el('p', 'hint', 'The team is waiting on your answer. Sending it puts the ticket back under review.');
      h.id = 'd-answer-h';
      $('f-comment').prepend(h);
    } else if (!g.may.answer && h) h.remove();
    if (g.may.answer) $('d-say').setAttribute('aria-describedby', 'd-answer-h');
    else $('d-say').removeAttribute('aria-describedby');
    $('d-view-t').focus();
    history.replaceState(null, '', '?t=' + encodeURIComponent(t.id));
  }
  // Lists the open tickets this one reads like, each with Mark as duplicate of it (people who triage).
  function drawDupes(g) {
    const box = $('d-dupes');
    box.replaceChildren();
    if (!g.dupes.length || !g.may.triage) return;
    box.append(el('h3', null, 'Reads like'));
    const ul = el('ul', 'mini');
    for (const x of g.dupes) {
      const li = el('li');
      li.append(
        btn('link', '#' + x.no + ' ' + x.title, () => view(x.id)),
        ' ',
        btn('ghost', 'Mark this ticket a duplicate of #' + x.no, async () => {
          if (await run('web_ticket_duplicate', { id: g.ticket.id, of: x.id })) {
            await view(g.ticket.id);
            await list();
          }
        }),
      );
      ul.append(li);
    }
    box.append(ul);
  }
  // Draws the triage form (status, area, assignee, why) and Turn into a story, for people who triage.
  function drawTriage(g) {
    const f = $('f-triage');
    f.hidden = !g.may.triage;
    if (!g.may.triage || !d) {
      f.hidden = true;
      return;
    }
    const t = g.ticket;
    const pick = ['new', 'review', 'waiting', 'resolved', 'cancelled', 'archived'];
    const sts = Object.entries(d.statuses).filter(([k]) => pick.includes(k) || k === t.status);
    fill($('d-tst'), sts, t.status);
    fill($('d-tarea'), [['', 'No area']].concat(d.areas.map((a) => [a.id, a.name])), t.area || '');
    fill($('d-tto'), [['', "The team's box"]].concat(d.team.map((p) => [p.id, p.name])), t.assignee || '');
    $('d-why').value = '';
    const box = $('d-story-box');
    box.replaceChildren();
    if (g.may.story) box.append(btn('ghost', 'Turn into a story', () => askStory(box, t)));
    else if (t.story) box.append(el('span', 'hint', 'This ticket follows its story on the Requirements page.'));
  }
  // Turning a ticket into a story is a decision, so the person says yes first, inside the page (never a browser
  // dialog), and focus moves to the yes button.
  function askStory(box, t) {
    const ask = el('span', 'ask', 'This makes an Inbox story on Requirements, and the ticket follows it. ');
    const yes = btn('', 'Yes, make the story', async () => {
      if (await run('web_ticket_story', { id: t.id })) await view(t.id);
    });
    const no = btn('ghost', 'Not now', () => drawTriage(open));
    ask.append(yes, ' ', no);
    box.replaceChildren(ask);
    yes.focus();
  }

  // Wires every form and button on the page, once.
  function wire() {
    $('f-pick').addEventListener('change', async () => {
      cur = $('d-pick').value;
      $('d-view-p').hidden = true;
      await load();
    });
    $('f-pick').addEventListener('submit', (e) => e.preventDefault());
    $('f-switch').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (await run('web_desk_switch', { mission: cur, on: $('d-switch').checked })) await load();
    });
    $('f-find').addEventListener('submit', async (e) => {
      e.preventDefault();
      await list();
    });
    $('d-pics').addEventListener('change', async () => {
      await addPics([...$('d-pics').files]);
      $('d-pics').value = '';
    });
    $('d-body-t').addEventListener('paste', async (e) => {
      const files = [...((e.clipboardData && e.clipboardData.items) || [])]
        .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
        .map((i) => i.getAsFile())
        .filter(Boolean);
      if (!files.length) return;
      e.preventDefault();
      await addPics(files);
    });
    $('f-file').addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = await run('web_ticket_file', {
        mission: cur,
        kind: $('d-kind').value,
        title: $('d-title').value,
        body: $('d-body-t').value,
        area: $('d-area').value || undefined,
      });
      if (!r) return;
      const failed = [];
      for (const p of pics) if (!(await run('web_ticket_image', { id: r.id, data: p.data }))) failed.push(p.name);
      pics = [];
      drawPics();
      $('f-file').reset();
      const out = $('d-filed');
      out.replaceChildren(
        el(
          'p',
          'ok-note',
          'Thank you. Ticket #' +
            r.no +
            ' is in.' +
            (failed.length ? ' These screenshots did not go: ' + failed.join(', ') + '.' : ''),
        ),
      );
      if (r.dupes.length) {
        out.append(el('p', 'hint', 'It reads like these open tickets. The team will check:'));
        const ul = el('ul', 'mini');
        for (const x of r.dupes) {
          const li = el('li');
          li.append(btn('link', '#' + x.no + ' ' + x.title, () => view(x.id)));
          ul.append(li);
        }
        out.append(ul);
      }
      await list();
    });
    $('f-triage').addEventListener('submit', async (e) => {
      e.preventDefault();
      const g = await run('web_ticket_set', {
        id: open.ticket.id,
        status: $('d-tst').value,
        area: $('d-tarea').value,
        assignee: $('d-tto').value,
        why: $('d-why').value,
      });
      if (g) {
        await view(open.ticket.id);
        await list();
      }
    });
    $('f-comment').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (await run('web_ticket_comment', { id: open.ticket.id, words: $('d-say').value })) {
        $('d-say').value = '';
        await view(open.ticket.id);
        await list();
      }
    });
    $('d-pic').addEventListener('change', async () => {
      const f = $('d-pic').files[0];
      $('d-pic').value = '';
      if (!f) return;
      try {
        const p = await readPic(f);
        if (await run('web_ticket_image', { id: open.ticket.id, data: p.data })) await view(open.ticket.id);
      } catch (x) {
        err(x.message);
      }
    });
    $('f-area').addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = await run('web_desk_area', { mission: cur, name: $('d-aname').value, owner: $('d-aowner').value });
      if (r) {
        $('d-aname').value = '';
        await load();
      }
    });
    $('d-close').addEventListener('click', () => {
      $('d-view-p').hidden = true;
      open = null;
      history.replaceState(null, '', location.pathname + (cur ? '?m=' + encodeURIComponent(cur) : ''));
      $('d-pick').focus();
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('desk'));
    try {
      me = await S.who;
    } catch {
      return;
    }
    wire();
    const qs = new URLSearchParams(location.search);
    cur = qs.get('m') || '';
    const t = qs.get('t');
    let first = null;
    if (t) {
      first = await run('web_ticket_get', { id: t });
      if (first) cur = first.ticket.mission;
    }
    await missions();
    cur = $('d-pick').value;
    await load();
    if (first) await view(first.ticket.id);
  });
})();

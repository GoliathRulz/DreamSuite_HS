// flight.js - runs Flight Deck (flight.html), each person's own page. Needs you now: one plain line per thing that
// waits on them (a handoff, a ticket waiting on their answer, a ticket assigned to them, a story to test in UAT,
// unread chat), each with one button. Then their open tickets, their work, and the bell's notices with Mark all read.
// Asked again every 30 seconds as a background call, so an open tab never keeps a quiet session alive. Built with DOM
// calls and textContent only; the server checks every call again.
// Flow: Suite.who -> web_flight + web_tickets (mine, open) + web_bells -> draw(); Accept or Turn down ->
// web_handoff_answer; a notice opened -> web_bells_read (its id), then its page; Mark all read -> web_bells_read.
// Works with: web/public/flight.html, shell.js, websam.js, admin.css, web/server/lib/bell.mjs, lib/helpdesk.mjs,
// lib/work.mjs, lib/stories.mjs (toTest), lib/chat.mjs (unread).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  // How often the page asks again while it is open.
  const EVERY_MS = 30 * 1000;
  let me = null;

  // A small button with words that runs fn.
  function btn(cls, words, fn) {
    const b = el('button', cls, words);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  // A link that looks like a button.
  function go(words, href, label) {
    const a = el('a', 'button', words);
    a.href = href;
    if (label) a.setAttribute('aria-label', label);
    return a;
  }
  // One "needs you now" line: a tag, the words, then its one button.
  function line(tag, cls, words, ...buttons) {
    const li = el('li');
    li.append(el('span', 'vtag ' + cls, tag), el('span', 'now__w', words), ...buttons);
    return li;
  }
  // Fills a list, or shows one quiet line when it is empty.
  function fill(id, items, empty) {
    $(id).replaceChildren(...(items.length ? items : [el('li', 'empty', empty)]));
  }

  // Draws Needs you now from the counts and lists the server sent.
  function drawNow(f, tix) {
    const out = [];
    for (const i of f.work.waiting) {
      const answer = (accept) =>
        S.invoke('web_handoff_answer', { id: i.id, accept }).then(refresh, (x) => S.err(String(x)));
      const yes = btn('', 'Accept', () => answer(true));
      yes.setAttribute('aria-label', 'Accept ' + i.title);
      const no = btn('ghost', 'Turn down', () => answer(false));
      no.setAttribute('aria-label', 'Turn down ' + i.title);
      out.push(
        line(
          'Handoff',
          'behind',
          i.title +
            ' on ' +
            i.mission_name +
            ': ' +
            i.handoff.why +
            (i.handoff.owed ? '. Still owed: ' + i.handoff.owed : ''),
          yes,
          no,
        ),
      );
    }
    for (const t of tix.filter((x) => x.status === 'waiting' && x.filer === me.id))
      out.push(
        line(
          'Your answer',
          'behind',
          'Ticket #' + t.no + ' ' + t.title + ': the team needs your answer',
          go('Answer', '/web/desk.html?t=' + encodeURIComponent(t.id), 'Answer ticket #' + t.no),
        ),
      );
    for (const t of tix.filter((x) => x.assignee === me.id && ['new', 'review'].includes(x.status)))
      out.push(
        line(
          'Assigned',
          'unknown',
          'Ticket #' + t.no + ' ' + t.title + ' on ' + t.mission_name,
          go('Open', '/web/desk.html?t=' + encodeURIComponent(t.id), 'Open ticket #' + t.no),
        ),
      );
    for (const u of f.uat)
      out.push(
        line(
          'To test',
          'unknown',
          u.title + ' on ' + u.mission_name + ' is waiting in UAT for your test',
          go('Test it', '/web/reqs.html?m=' + encodeURIComponent(u.mission), 'Test ' + u.title),
        ),
      );
    if (f.chat)
      out.push(
        line('Chat', 'unknown', f.chat + ' unread message' + (f.chat === 1 ? '' : 's'), go('Read', '/web/chat.html')),
      );
    $('f-now-n').textContent = String(out.length);
    fill('f-now', out, 'Nothing needs you right now. Clear skies.');
  }
  // Draws the open tickets this person filed or holds.
  function drawTickets(tix) {
    $('f-tix-n').textContent = String(tix.length);
    fill(
      'f-tix',
      tix.map((t) => {
        const li = el('li', 'ticket st-' + t.status);
        const a = el('a', null, '#' + t.no + ' ' + t.title);
        a.href = '/web/desk.html?t=' + encodeURIComponent(t.id);
        li.append(
          a,
          el(
            'span',
            'hint',
            t.status_words + ' · ' + t.mission_name + ' · ' + (t.filer === me.id ? 'you filed it' : 'assigned to you'),
          ),
        );
        return li;
      }),
      'No open tickets.',
    );
  }
  // Draws the open work this person owns.
  function drawWork(w) {
    $('f-work-n').textContent = String(w.mine.length);
    fill(
      'f-work',
      w.mine.map((i) => {
        const li = el('li');
        const a = el('a', null, i.title);
        a.href = '/web/board.html?m=' + encodeURIComponent(i.mission);
        li.append(el('span', 'vtag same', i.stage_label), ' ', a, ' on ' + i.mission_name);
        return li;
      }),
      'No open work with your name on it.',
    );
  }
  // Draws the bell's notices, newest first; opening one marks it read, then goes to its page.
  function drawBells(b) {
    $('f-bell-n').textContent = String(b.unread);
    $('f-read').hidden = !b.unread;
    fill(
      'f-bells',
      b.bells.map((n) => {
        const li = el('li', n.read ? 'read' : 'new');
        const a = el('a', null, n.words);
        a.href = n.link;
        if (!n.read) a.setAttribute('aria-label', 'New: ' + n.words);
        a.addEventListener('click', async (e) => {
          if (n.read) return;
          e.preventDefault();
          try {
            await S.invoke('web_bells_read', { id: n.id });
          } finally {
            location.href = n.link;
          }
        });
        li.append(a, el('span', 'hint', ' ' + S.ago(n.at)));
        return li;
      }),
      'No notices yet.',
    );
  }

  // Asks for everything on the page (as a background call) and draws it.
  async function refresh() {
    try {
      const poll = window.DS_WEB.poll;
      const [f, tix, b] = await Promise.all([
        poll('web_flight'),
        poll('web_tickets', { mine: true, status: 'open' }),
        poll('web_bells'),
      ]);
      S.err('');
      drawNow(f, tix);
      drawTickets(tix);
      drawWork(f.work);
      drawBells(b);
    } catch (x) {
      S.err(String(x));
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      me = await S.who;
    } catch {
      return;
    }
    $('f-hello').textContent =
      'Hello, ' + me.name + '. What needs you now, your tickets, your work and your notices, in one place.';
    $('f-read').addEventListener('click', async () => {
      try {
        drawBells(await S.invoke('web_bells_read', {}));
        $('f-bell-t').focus();
      } catch (x) {
        S.err(String(x));
      }
    });
    await refresh();
    setInterval(refresh, EVERY_MS);
  });
})();

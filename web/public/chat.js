// chat.js - runs the Admin suite's team chat (chat.html): the list of chats with unread counts, the open chat with
// its messages (a log screen readers announce), the box to write in, New chat (one person or a group), Report on
// each message from someone else, and, for the Owner and Admins, Reported messages to keep or remove. Built with DOM
// calls and textContent only, so a message is always shown as text.
// Flow: Suite.who (shell.js) -> web_chats now and every 10 seconds; picking a chat -> web_chat_open now and every 5
// seconds; Send -> web_chat_send; New chat -> web_chat_people, web_chat_direct or web_chat_group; Report ->
// web_chat_report; (chat_review) web_chat_reports, web_chat_review.
// Works with: web/public/chat.html, shell.js, websam.js, web/server/lib/chat.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const KIND = { direct: 'Direct', group: 'Group', mission: 'Mission' };
  let open = null; // the open chat's id
  let generation = 0,
    revision = 0,
    reading = false,
    sending = false,
    listing = false,
    again = false;
  let listKey;
  const drafts = new Map();
  // A message's time as the person's own clock shows it.
  const when = (t) => new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  // Draws the list of chats, the open one marked.
  function drawList(list) {
    const focused = $('c-list').contains(document.activeElement) ? document.activeElement.dataset.chat : null;
    $('c-n').textContent = String(list.length);
    $('c-list').replaceChildren(
      ...(list.length
        ? list.map((c) => {
            const li = el('li');
            const b = el('button', 'clist__b' + (c.id === open ? ' on' : ''));
            b.dataset.chat = String(c.id);
            b.type = 'button';
            if (c.id === open) b.setAttribute('aria-current', 'true');
            b.append(el('span', 'vtag same', KIND[c.kind]), el('span', 'what', c.name));
            if (c.unread) {
              const u = el('span', 'count', String(c.unread));
              u.setAttribute('aria-label', c.unread + ' unread');
              b.append(u);
            }
            b.addEventListener('click', () => pick(c.id));
            li.append(b);
            return li;
          })
        : [el('li', 'empty', 'No chats yet. Mission chats appear when you are on a Mission; or start a new one.')]),
    );
    if (focused) {
      const buttons = [...$('c-list').querySelectorAll('button')];
      const target = buttons.find((b) => b.dataset.chat === focused) || buttons[0];
      if (target) target.focus({ preventScroll: true });
      else {
        $('c-list').tabIndex = -1;
        $('c-list').focus();
      }
    }
  }
  // Asks for the list of chats and redraws it.
  async function refreshList() {
    if (document.hidden) return;
    if (listing) {
      again = true;
      return;
    }
    listing = true;
    try {
      const list = await window.DS_WEB.poll('web_chats');
      const key = JSON.stringify([open, list]);
      if (key !== listKey && !document.hidden) {
        drawList(list);
        listKey = key;
      }
    } catch (x) {
      S.err(String(x));
    } finally {
      listing = false;
      if (again) {
        again = false;
        refreshList();
      }
    }
  }
  // Draws one message row: who, when, the words, and Report for someone else's message.
  function row(m) {
    const li = el('li', 'cmsg' + (m.mine ? ' mine' : ''));
    const head = el('p', 'cmsg__h');
    head.append(el('strong', null, m.mine ? 'You' : m.who), el('span', 'sub', ' ' + when(m.at)));
    li.append(head, el('p', 'cmsg__t', m.text));
    if (!m.mine) {
      const r = el('button', 'link', 'Report');
      r.type = 'button';
      r.setAttribute('aria-label', 'Report the message from ' + m.who + ' at ' + when(m.at));
      r.addEventListener('click', () => askReport(li, r, m));
      li.append(r);
    }
    return li;
  }
  // Reporting hides the message for everyone, so the person says yes first: Report turns into a short line with
  // Yes, report it and Keep it, inside the page (never a browser dialog), and focus moves to the yes button.
  function askReport(li, r, m) {
    const ask = el('p', 'cmsg__ask', 'Report hides this message for everyone until an Admin looks at it. ');
    const yes = el('button', 'danger', 'Yes, report it');
    const no = el('button', 'ghost', 'Keep it');
    yes.type = no.type = 'button';
    yes.addEventListener('click', async () => {
      try {
        const current = generation;
        await S.invoke('web_chat_report', { id: m.id });
        if (current !== generation) return;
        revision++;
        li.remove();
        S.err('');
        $('c-text').focus();
      } catch (x) {
        S.err(String(x));
      }
    });
    no.addEventListener('click', () => {
      ask.remove();
      r.hidden = false;
      r.focus();
    });
    ask.append(yes, ' ', no);
    r.hidden = true;
    li.append(ask);
    yes.focus();
  }
  // Draws the open chat: new messages are added (so screen readers announce only those).
  function drawChat(v, fresh) {
    $('c-title').textContent = v.name + (v.kind === 'mission' ? ' (Mission chat)' : '');
    $('c-sub').textContent = 'Messages are deleted for good ' + v.keep_days + ' days after they are sent.';
    $('c-send').hidden = false;
    $('c-leave').hidden = v.kind !== 'group';
    const scroll = $('c-scroll');
    const follow = fresh || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 24;
    const host = $('c-msgs');
    if (fresh) host.replaceChildren();
    const ids = new Set(v.messages.map((m) => String(m.id)));
    for (const li of [...host.children]) if (!ids.has(li.dataset.id)) li.remove();
    let cursor = host.firstElementChild;
    for (const m of v.messages) {
      if (cursor?.dataset.id === String(m.id)) {
        cursor = cursor.nextElementSibling;
        continue;
      }
      const li = row(m);
      li.dataset.id = m.id;
      host.insertBefore(li, cursor);
    }
    if (!v.messages.length) $('c-sub').textContent = 'No messages in the last 7 days. Say hello.';
    if (follow) scroll.scrollTop = scroll.scrollHeight;
  }
  // Ignore late answers even when a user returns to the same conversation.
  async function pick(id) {
    const current = ++generation;
    if (open) {
      if ($('c-text').value) drafts.set(open, $('c-text').value);
      else drafts.delete(open);
    }
    open = null;
    $('c-send').hidden = $('c-leave').hidden = true;
    $('c-msgs').replaceChildren();
    $('c-title').textContent = 'Opening chat...';
    $('c-sub').textContent = '';
    $('c-text').value = '';
    try {
      const v = await S.invoke('web_chat_open', { chat: id });
      if (current !== generation) return;
      open = id;
      $('c-text').value = drafts.get(id) || '';
      drafts.delete(id);
      drawChat(v, true);
      S.err('');
      refreshList();
      $('c-text').focus();
    } catch (x) {
      if (current === generation) {
        $('c-title').textContent = 'Pick a chat';
        S.err(String(x));
      }
    }
  }
  // Discard snapshots that predate a send, report or chat change.
  async function refreshChat() {
    if (!open || document.hidden || reading || sending) return;
    const current = generation,
      version = revision;
    reading = true;
    try {
      const v = await window.DS_WEB.poll('web_chat_open', { chat: open });
      if (current === generation && version === revision && !document.hidden) drawChat(v, false);
    } catch (x) {
      if (current === generation) S.err(String(x));
    } finally {
      reading = false;
    }
  }
  $('c-send').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('c-text').value;
    if (!text.trim() || !open || sending) return;
    const current = generation,
      chat = open;
    sending = true;
    revision++;
    try {
      const m = await S.invoke('web_chat_send', { chat, text });
      if (current !== generation) {
        if (drafts.get(chat) === text) drafts.delete(chat);
        return;
      }
      if ($('c-text').value === text) $('c-text').value = '';
      const li = row(m);
      li.dataset.id = m.id;
      $('c-msgs').append(li);
      $('c-scroll').scrollTop = $('c-scroll').scrollHeight;
      S.err('');
    } catch (x) {
      S.err(String(x));
    } finally {
      sending = false;
    }
  });
  $('c-text').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $('c-send').requestSubmit();
    }
  });
  $('c-leave').addEventListener('click', async () => {
    try {
      const current = generation,
        chat = open;
      await S.invoke('web_chat_leave', { chat });
      drafts.delete(chat);
      if (current !== generation) return;
      generation++;
      $('c-text').value = '';
      $('c-leave').hidden = true;
      open = null;
      $('c-msgs').replaceChildren();
      $('c-send').hidden = true;
      $('c-title').textContent = 'Pick a chat';
      $('c-sub').textContent = 'You left the group.';
      refreshList();
    } catch (x) {
      S.err(String(x));
    }
  });
  // NEW CHAT: one person or a group, from the people this person may reach.
  $('c-new-b').addEventListener('click', async () => {
    const show = $('c-new').hidden;
    $('c-new').hidden = !show;
    $('c-new-b').setAttribute('aria-expanded', String(show));
    if (!show) return;
    try {
      const ps = await S.invoke('web_chat_people');
      $('c-one').replaceChildren(...ps.map((p) => Object.assign(el('option', null, p.name), { value: p.name })));
      $('c-gpeople').replaceChildren(
        ...ps.map((p) => {
          const l = el('label', 'inline');
          const c = el('input');
          c.type = 'checkbox';
          c.value = p.name;
          l.append(c, document.createTextNode(' ' + p.name));
          return l;
        }),
      );
      if (!ps.length)
        S.err('Nobody to chat with yet: you can chat with people on your Missions, and the Owner and Admins.');
    } catch (x) {
      S.err(String(x));
    }
  });
  for (const r of document.querySelectorAll('input[name="c-kind"]'))
    r.addEventListener('change', () => {
      const g = document.querySelector('input[name="c-kind"]:checked').value === 'group';
      $('c-grp').hidden = !g;
      $('c-one-l').hidden = g;
    });
  $('c-new').addEventListener('submit', async (e) => {
    e.preventDefault();
    const g = document.querySelector('input[name="c-kind"]:checked').value === 'group';
    try {
      const r = g
        ? await S.invoke('web_chat_group', {
            name: $('c-gname').value,
            people: [...$('c-gpeople').querySelectorAll('input:checked')].map((x) => x.value),
          })
        : await S.invoke('web_chat_direct', { name: $('c-one').value });
      $('c-new').hidden = true;
      $('c-new-b').setAttribute('aria-expanded', 'false');
      await refreshList();
      pick(r.id);
    } catch (x) {
      S.err(String(x));
    }
  });
  // REPORTED MESSAGES (Owner and Admins): keep or remove each.
  function drawReports(list) {
    $('c-rep-n').textContent = String(list.length);
    $('c-rep-list').replaceChildren(
      ...(list.length
        ? list.map((r) => {
            const li = el('li');
            li.append(
              el(
                'span',
                'what',
                r.who + ' in ' + r.chat + ', ' + when(r.at) + ' (reported by ' + r.reporter + '): ' + r.text,
              ),
            );
            for (const [label, keep] of [
              ['Keep it', true],
              ['Remove it', false],
            ]) {
              const b = el('button', keep ? 'ghost' : null, label);
              b.type = 'button';
              b.setAttribute('aria-label', label + ': the message from ' + r.who + ' at ' + when(r.at));
              b.addEventListener('click', () =>
                S.invoke('web_chat_review', { id: r.id, keep }).then(drawReports, (x) => S.err(String(x))),
              );
              li.append(b);
            }
            return li;
          })
        : [el('li', 'empty', 'No reported messages.')]),
    );
  }
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('chat'));
  S.who
    .then((w) => {
      if (!S.can(w, 'chat_use')) {
        S.err('Your role does not use team chat. The Owner can turn it on for your role on People.');
        return;
      }
      refreshList();
      setInterval(refreshList, 10000);
      setInterval(refreshChat, 5000);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          refreshList();
          refreshChat();
        }
      });
      if (S.can(w, 'chat_review')) {
        $('c-rep').hidden = false;
        S.invoke('web_chat_reports').then(drawReports, (x) => S.err(String(x)));
      }
    })
    .catch((x) => S.err(String(x)));
})();

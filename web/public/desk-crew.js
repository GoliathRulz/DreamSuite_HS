// desk-crew.js - the Help desk page's Crew Honors board and AI review (desk.html), for the Mission desk.js picked.
// Crew Honors: everyone on the Mission with points or badges, most points first, each badge with what it was for;
// the Mission's manager switches it on or off. AI review: tickets that read alike (grouped on the server with no AI),
// asks for a brief or an idea sent to the team's agent on a linked PC, and each answer with its agent, device and
// time; a person who decides picks Plan it, Explore deeper or Park it. Built with DOM calls and textContent only; an
// agent's answer is shown as plain text, never as markup. The server checks every call again.
// Flow: desk.js fires desk:mission -> web_honors + web_review -> draw; switches call web_honors_switch and
// web_review_switch; the ask form calls web_review_ask; the decision buttons call web_review_decide.
// Works with: web/public/desk.html, desk.js, shell.js, desk.css, badges/*.svg, web/server/lib/honors.mjs,
// web/server/lib/review.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  // The most tickets one ask may carry (the server checks again).
  const ASK_TICKETS = 20;
  let cur = ''; // the Mission shown, or '' when its Help desk is off or none is picked
  let rv = null; // the AI review as the server last sent it
  let triage = false; // true when desk.js says this person triages the Mission (only they see the AI review)

  // Runs one command and returns its answer, or null after showing its error.
  async function run(cmd, args) {
    S.err('');
    try {
      return await S.invoke(cmd, args);
    } catch (x) {
      S.err(String(x));
      return null;
    }
  }
  // A small button with words that runs fn.
  function btn(cls, words, fn) {
    const b = el('button', cls, words);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  // One badge as a picture with its name and what it was for.
  function badge(b) {
    const li = el('li', 'badge');
    const img = el('img');
    img.src = '/web/badges/' + encodeURIComponent(b.id) + '.svg';
    img.alt = '';
    img.width = 40;
    img.height = 40;
    li.append(img, el('span', null, b.name + ': ' + b.why));
    return li;
  }

  // CREW HONORS: loads and draws the Mission's board and its switch.
  async function honors() {
    const p = $('d-crew-p');
    if (!cur) return (p.hidden = true);
    let h;
    try {
      h = await S.invoke('web_honors', { mission: cur });
    } catch {
      return (p.hidden = true);
    }
    p.hidden = false;
    $('d-crew-off').hidden = h.on;
    $('d-crew-h').hidden = !h.on;
    $('f-crew').hidden = !h.manage;
    $('d-crew-on').checked = h.on;
    $('d-crew').replaceChildren(
      ...(h.crew.length
        ? h.crew.map((c) => {
            const li = el('li', c.me ? 'me' : null);
            li.append(el('strong', null, c.name + (c.me ? ' (you)' : '')), el('span', 'count', c.points + ' points'));
            if (c.badges.length) {
              const ul = el('ul', 'badges');
              ul.setAttribute('aria-label', 'Badges of ' + c.name);
              ul.append(...c.badges.map(badge));
              li.append(ul);
            }
            return li;
          })
        : h.on
          ? [el('li', 'empty', 'No honors yet. They come when the team accepts, plans or ships a ticket.')]
          : []),
    );
  }

  // AI REVIEW: one ask with its answer and, for a person who decides, its buttons.
  function ask(a) {
    const li = el('li', 'ask');
    li.append(
      el('strong', null, a.kind_words + ': ' + a.title),
      el(
        'p',
        'hint',
        a.state_words +
          '. Tickets #' +
          a.tickets.join(', #') +
          '. Asked by ' +
          a.asked_by +
          ', ' +
          S.ago(a.asked_at) +
          '.',
      ),
    );
    if (a.note) li.append(el('p', null, 'Question: ' + a.note));
    if (a.body) {
      li.append(
        el(
          'p',
          'hint',
          'Answered by ' +
            (a.agent || 'an agent') +
            (a.device ? ' on ' + a.device : '') +
            ', ' +
            S.ago(a.answered_at) +
            '. A draft: check it against the tickets.',
        ),
        el('pre', 'notes', a.body),
      );
    }
    if (a.decided_by) li.append(el('p', 'hint', 'Decided by ' + a.decided_by + ', ' + S.ago(a.decided_at) + '.'));
    if (rv.decide && ['waiting', 'answered'].includes(a.state)) {
      const row = el('div', 'row');
      const decide = async (decision, extra) => {
        const r = await run('web_review_decide', { id: a.id, decision, ...(extra || {}) });
        if (r) draw(r);
      };
      if (a.state === 'answered') {
        if (rv.agile) row.append(btn('', 'Plan it', () => decide('planned')));
        const qn = el('input');
        qn.maxLength = 600;
        qn.setAttribute('aria-label', 'What to explore deeper on "' + a.title + '"');
        qn.placeholder = 'What to explore deeper';
        row.append(
          qn,
          btn('ghost', 'Explore deeper', () => decide('explore', { question: qn.value })),
        );
      }
      row.append(btn('ghost', 'Park it', () => decide('parked')));
      li.append(row);
    }
    return li;
  }
  // Draws the AI review: its switch, the roll-up, the ask form and every ask.
  function draw(r) {
    rv = r;
    $('d-ai-p').hidden = false;
    $('d-ai-off').hidden = r.on;
    $('f-ai-switch').hidden = !r.manage;
    $('d-ai-on').checked = r.on;
    $('d-ai-body').hidden = !r.on;
    if (!r.on) return;
    $('d-ai-groups').replaceChildren(
      ...(r.groups.length
        ? r.groups.map((g) => {
            const li = el('li');
            li.append(
              el(
                'span',
                null,
                g.map((t) => '#' + t.no + ' ' + t.title + (t.filer ? ' (' + t.filer + ')' : '')).join('; '),
              ),
              btn('ghost', 'Pick these', () => {
                const ids = new Set(g.map((t) => t.id));
                for (const c of $('d-ai-picks').querySelectorAll('input')) c.checked = ids.has(c.value);
                $('d-ai-title').value = $('d-ai-title').value || g[0].title.slice(0, 100);
                $('d-ai-title').focus();
              }),
            );
            return li;
          })
        : [el('li', 'empty', 'No open tickets read alike right now.')]),
    );
    const open = r.groups
      .flat()
      .concat(r.singles)
      .sort((x, y) => x.no - y.no);
    $('d-ai-picks').replaceChildren(
      ...open.map((t) => {
        const li = el('li');
        const lab = el('label', 'inline');
        const c = el('input');
        c.type = 'checkbox';
        c.value = t.id;
        lab.append(c, document.createTextNode(' #' + t.no + ' ' + t.title));
        li.append(lab);
        return li;
      }),
    );
    const kinds = [['brief', r.kinds.brief]].concat(r.decide ? [['idea', r.kinds.idea]] : []);
    $('d-ai-kind').replaceChildren(
      ...kinds.map(([k, t]) => {
        const o = el('option', null, t);
        o.value = k;
        return o;
      }),
    );
    $('d-ai-n').textContent = String(r.asks.length);
    $('d-ai-asks').replaceChildren(
      ...(r.asks.length ? r.asks.map(ask) : [el('li', 'empty', 'No asks yet. Pick tickets above and send one.')]),
    );
  }
  // Loads the AI review for the Mission; hidden for people who do not triage.
  async function review() {
    const p = $('d-ai-p');
    if (!cur || !triage) return (p.hidden = true);
    try {
      draw(await S.invoke('web_review', { mission: cur }));
    } catch {
      p.hidden = true;
    }
  }

  // Wires the switches and the ask form once.
  function wire() {
    $('d-crew-on').addEventListener('change', async () => {
      await run('web_honors_switch', { mission: cur, on: $('d-crew-on').checked });
      await honors();
    });
    $('d-ai-on').addEventListener('change', async () => {
      await run('web_review_switch', { mission: cur, on: $('d-ai-on').checked });
      await review();
    });
    $('f-ai-ask').addEventListener('submit', async (e) => {
      e.preventDefault();
      const tickets = [...$('d-ai-picks').querySelectorAll('input:checked')].map((c) => c.value);
      if (!tickets.length) return S.err('Pick at least one ticket to ask about.');
      if (tickets.length > ASK_TICKETS) return S.err('One ask covers up to ' + ASK_TICKETS + ' tickets.');
      const r = await run('web_review_ask', {
        mission: cur,
        kind: $('d-ai-kind').value,
        tickets,
        title: $('d-ai-title').value,
        note: $('d-ai-note').value,
      });
      if (r) {
        $('d-ai-title').value = '';
        $('d-ai-note').value = '';
        draw(r);
        if (window.Bot)
          window.Bot.come('thumb', 'Sent. The agent picks it up on its next sync.', { kind: 'ai-ask', always: true });
        $('d-ai-asks').focus();
      }
    });
  }

  document.addEventListener('desk:mission', async (e) => {
    cur = e.detail.mission || '';
    triage = !!e.detail.triage;
    await Promise.all([honors(), review()]);
  });
  document.addEventListener('DOMContentLoaded', wire);
})();

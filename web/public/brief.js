// brief.js - runs the Mission brief page (brief.html?m=id): the current brief as plain text, who set it and when; the
// suggestions waiting (from people, or from an agent on a linked PC) each with Accept and Decline for people with the
// brief switch; an editor that saves a new version (brief switch) or sends a suggestion (work switch); and every kept
// version to read. Text is shown as text only, never as HTML. The server checks each call again (lib/work.mjs).
// Flow: Suite.who -> web_brief -> draw(); forms -> web_brief_save or web_brief_suggest; Accept or Decline ->
// web_brief_answer; a version -> web_brief_version; Walk me through -> WebSam.walk('brief').
// Works with: web/public/brief.html, shell.js, websam.js, web/server/lib/work.mjs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const invoke = S.invoke;
  const mission = new URLSearchParams(location.search).get('m') || '';
  let mode = 'edit';
  let base = null;
  let original = '';
  const err = (t) => S.err(t);
  // Shows a short confirmation line, or clears it.
  const ok = (t) => {
    $('ok').textContent = t || '';
  };
  // A small button with words that runs fn.
  function btn(cls, words, fn) {
    const b = el('button', cls, words);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  // Who and when, in words.
  const byline = (x) => 'By ' + x.by + ', ' + new Date(x.at).toLocaleString() + (x.note ? '. ' + x.note : '');
  // Runs one change and redraws from the brief it returns, or shows its error.
  async function change(cmd, args, said) {
    err('');
    ok('');
    try {
      const updated = await invoke(cmd, args);
      if (cmd === 'web_brief_save' && $('br-body').value === args.body && updated.current?.body === args.body.trim())
        original = args.body;
      draw(updated);
      ok(said);
    } catch (x) {
      err(String(x));
    }
  }
  // Draws the brief, its suggestions, the editor and the versions.
  function draw(v) {
    $('br-h').textContent = 'Mission brief: ' + v.mission.name;
    document.title = 'DreamSuite Admin suite: ' + v.mission.name + ' brief';
    $('br-board').href = '/web/board.html?m=' + encodeURIComponent(v.mission.id);
    $('br-cur').textContent =
      v.current && v.current.body
        ? v.current.body
        : 'No brief written yet.' + (v.edit ? ' Write the first one below.' : '');
    $('br-by').textContent = v.current ? byline(v.current) : '';
    $('br-sug-p').hidden = !v.suggestions.length;
    $('br-sug-n').textContent = String(v.suggestions.length);
    $('br-sug').replaceChildren(
      ...v.suggestions.map((x) => {
        const c = el('article', 'card');
        c.setAttribute('aria-label', 'Suggestion ' + byline(x));
        c.append(el('p', 'hint', (x.agent ? 'Suggested by an agent. ' : '') + byline(x)));
        const t = el('div', 'brieftext', x.body);
        t.tabIndex = 0;
        c.append(t);
        if (v.edit)
          c.append(
            btn(null, 'Accept: make this the brief', () =>
              change(
                'web_brief_answer',
                { id: x.id, accept: true, base: v.current?.id ?? null },
                'Accepted. It is the current brief now; the old one is kept.',
              ),
            ),
            btn('ghost', 'Decline', () =>
              change('web_brief_answer', { id: x.id, accept: false }, 'Declined. The brief did not change.'),
            ),
          );
        return c;
      }),
    );
    mode = v.edit ? 'edit' : 'suggest';
    $('br-edit-p').hidden = !(v.edit || v.suggest) || v.mission.archived;
    $('br-edit-t').textContent = v.edit ? 'Edit the brief' : 'Suggest a change';
    $('br-save').textContent = v.edit ? 'Save a new version' : 'Send the suggestion';
    if ($('br-body').value === original || $('br-body').value === v.current?.body) {
      base = v.current?.id ?? null;
      original = v.current?.body ?? '';
      $('br-body').value = original;
    }
    $('br-ver-t').textContent = 'Versions (' + v.versions.length + ')';
    $('br-ver').replaceChildren(
      ...v.versions.map((x) => {
        const li = el('li');
        li.append(el('span', 'what', (x.current ? 'Current. ' : '') + byline(x)));
        li.append(
          btn('ghost', 'Read this version', async () => {
            try {
              const r = await invoke('web_brief_version', { id: x.id });
              $('br-old').textContent = r.body || '(empty)';
              $('br-old').hidden = false;
              $('br-old').focus();
            } catch (e) {
              err(String(e));
            }
          }),
        );
        return li;
      }),
    );
    if (!v.versions.length) $('br-ver').append(el('li', 'empty', 'No versions yet.'));
  }
  $('f-edit').addEventListener('submit', async (e) => {
    e.preventDefault();
    const args = { mission, base, body: $('br-body').value, note: $('br-note').value };
    if (mode === 'edit')
      await change('web_brief_save', args, 'Saved. This is the current brief now; the old one is kept.');
    else await change('web_brief_suggest', args, 'Sent. It waits for a yes from someone who edits the brief.');
    if ($('err').hidden) $('br-note').value = '';
  });
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('brief'));
  S.who
    .then(async () => {
      if (!mission) {
        err('Open a brief from a Mission on the Missions page.');
        return;
      }
      try {
        draw(await invoke('web_brief', { mission }));
      } catch (x) {
        err(String(x));
      }
    })
    .catch((x) => err(String(x)));
})();

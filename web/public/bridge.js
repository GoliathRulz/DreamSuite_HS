// bridge.js - the web edition's stand-in for the desktop window's command bridge (window.__TAURI__): the app's own
// pages call invoke(command, args) as on desktop, and this sends it to the server's /api/invoke/<command> with the
// session's CSRF token. A page opened without a session goes to the sign-in page. Events (live progress) are not sent
// to the browser yet, so listen() answers with a no-op (docs/WEB-EDITION.md, "What works today").
// Flow: routes.mjs puts this script first in every ui/ page; app.js and the other screens call window.__TAURI__.
// Works with: web/server/lib/routes.mjs (/api/state, /api/invoke), web/public/start.html (sign-in), ui/*.js.
(function () {
  let csrf = '';
  // Asks the server who is signed in; without a session the page moves to sign-in.
  const ready = fetch('/api/state', { credentials: 'same-origin' }).then((r) => r.json()).then((st) => {
    if (!st.signedIn) { location.replace('/web/start.html'); throw new Error('Sign in first.'); }
    csrf = st.csrf;
    return st;
  });
  // Sends one command and returns its value, or rejects with the server's sentence (as the desktop bridge does).
  const invoke = (cmd, args) => ready.then(() => fetch('/api/invoke/' + encodeURIComponent(cmd), {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify(args || {}),
  })).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { location.replace('/web/start.html'); }
    if (!r.ok) throw (j.error || ('The server answered ' + r.status + '.'));
    return j.value;
  });
  // No live events reach the browser yet: listening gives back a function that stops nothing.
  const listen = () => Promise.resolve(() => {});
  window.__TAURI__ = Object.freeze({
    core: Object.freeze({ invoke }),
    event: Object.freeze({ listen, emit: () => Promise.resolve() }),
  });
  window.DS_WEB = Object.freeze({ ready });
})();

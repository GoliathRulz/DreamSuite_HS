// bridge.js - the web edition's stand-in for the desktop window's command bridge (window.__TAURI__): the app's own
// pages call invoke(command, args) as on desktop, and this sends it to the server's /api/invoke/<command> with the
// session's CSRF token. A page opened without a session goes to the sign-in page, and one whose person has not yet
// accepted the Rules of Behavior goes to the Rules page. DS_WEB.poll sends a background
// refresh, which does not keep a quiet session open; DS_WEB.touched() is when the person last reached the server.
// Events (live progress) are not sent to the browser yet, so listen() answers with a no-op (docs/WEB-EDITION.md, "What
// works today").
// Flow: routes.mjs puts this script first in every ui/ page; app.js and the other screens call window.__TAURI__.
// Works with: web/server/lib/routes.mjs (/api/state, /api/invoke), web/public/start.html (sign-in), ui/*.js.
(function () {
  let csrf = '';
  // Asks the server who is signed in; without a session the page moves to sign-in.
  const ready = fetch('/api/state', { credentials: 'same-origin' })
    .then((r) => r.json())
    .then((st) => {
      if (!st.signedIn) {
        // The page is leaving for sign-in: wait quietly instead of failing every caller with a console error.
        location.replace('/web/start.html');
        return new Promise(() => {});
      }
      csrf = st.csrf;
      return st;
    });
  // When the person last did something that reached the server (a refresh in the background does not count), so the
  // page can warn before the 30 quiet minutes sign them out.
  let touched = Date.now();
  // Sends one command and returns its value, or rejects with the server's sentence (as the desktop bridge does). A
  // background refresh (poll) says so, and the server does not count it as the person being there.
  const send = (cmd, args, background) =>
    ready
      .then(() =>
        fetch('/api/invoke/' + encodeURIComponent(cmd), {
          method: 'POST',
          credentials: 'same-origin',
          headers: Object.assign(
            { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
            background ? { 'X-DS-Background': '1' } : {},
          ),
          body: JSON.stringify(args || {}),
        }),
      )
      .then(async (r) => {
        if (!background && r.ok) touched = Date.now();
        const j = await r.json().catch(() => ({}));
        if (r.status === 401) {
          location.replace('/web/start.html');
        }
        // The Rules of Behavior come first: until they are accepted, every page moves to the Rules page.
        if (r.status === 403 && j.rules && !/\/web\/rules\.html$/.test(location.pathname)) {
          location.replace('/web/rules.html');
        }
        if (!r.ok) throw j.error || 'The server answered ' + r.status + '.';
        return j.value;
      });
  const invoke = (cmd, args) => send(cmd, args, false);
  const poll = (cmd, args) => send(cmd, args, true);
  // No live events reach the browser yet: listening gives back a function that stops nothing.
  const listen = () => Promise.resolve(() => {});
  window.__TAURI__ = Object.freeze({
    core: Object.freeze({ invoke }),
    event: Object.freeze({ listen, emit: () => Promise.resolve() }),
  });
  window.DS_WEB = Object.freeze({ ready, poll, touched: () => touched });
})();

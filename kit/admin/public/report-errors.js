// Flow: Collect browser exceptions and submit their details to the reporting endpoint.
// Works with: the administrative dashboard and project state.
/*
 * report-errors.js - the Page errors tile's reporter. Copy this file into your site and load it first in each page's
 * head, with your Admin's address:
 *
 *   <script src="/report-errors.js" data-to="https://admin.example.org"></script>
 *
 * Then list your site in admin.tiles.json "site.errorsFrom" (or "site.url"), and allow the Admin's address in your
 * page policy's connect-src. When a script throws, or a promise is rejected with nothing to catch it, it sends the
 * page's path (no query, no hash), the kind, the message (300 characters at most), the file and line, and up to five
 * frames of the stack in your own site's files. It sends no cookie and nothing about who. At most 5 reports a page
 * load, each once; an error with no file or frame of your site (a browser extension, "Script error.") is not sent.
 * It never throws and never stops the page.
 */
(function () {
  'use strict';
  if (window.__harnessReportErrors) return;
  window.__harnessReportErrors = true;
  var me = document.currentScript;
  var to = me && me.getAttribute('data-to');
  if (!to) return;
  var url;
  try { url = new URL('/api/errors', to).href; } catch (e) { return; }
  var MAX = 5, sent = 0, seen = {};
  var origin = location.origin;

  /** This site's full address for a URL, or '' for another site's (or nothing). */
  function own(u) {
    if (!u) return '';
    try { var x = new URL(String(u), location.href); return x.origin === origin ? x.origin + x.pathname : ''; } catch (e) { return ''; }
  }
  /** The stack's frames in this site's files, as "https://site/path:line:col". */
  function frames(stack) {
    var out = [];
    if (typeof stack !== 'string') return out;
    var re = /(https?:\/\/[^\s()]+?):(\d+):(\d+)/g, m;
    while ((m = re.exec(stack)) && out.length < 5) { var p = own(m[1]); if (p) out.push(p + ':' + m[2] + ':' + m[3]); }
    return out;
  }
  // Send a browser fault to the error collector.
  function send(kind, message, file, line, col, stack) {
    try {
      if (sent >= MAX) return;
      var f = own(file), st = frames(stack);
      if (!f && !st.length) return;
      var msg = String(message == null ? '' : message).slice(0, 300);
      var key = kind + '|' + msg + '|' + (f || st[0]) + '|' + line;
      if (seen[key]) return;
      seen[key] = 1;
      sent++;
      fetch(url, {
        method: 'POST', mode: 'cors', credentials: 'omit', keepalive: true, cache: 'no-store',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ v: 1, page: location.pathname, kind: kind, message: msg, file: f, line: line | 0, col: col | 0, stack: st }),
      }).catch(function () { /* the reporter never gets in the way */ });
    } catch (e) { /* nor here */ }
  }
  window.addEventListener('error', function (ev) {
    try {
      if (!ev || !('message' in ev)) return;
      var err = ev.error;
      send('error', ev.message || (err && err.message), ev.filename, ev.lineno, ev.colno, err && err.stack);
    } catch (e) { /* never */ }
  });
  window.addEventListener('unhandledrejection', function (ev) {
    try {
      var r = ev && ev.reason;
      var msg = r && typeof r === 'object' && 'message' in r ? r.message : String(r);
      var st = r && typeof r === 'object' ? r.stack : '';
      var top = frames(st)[0] || '';
      var m = /^(.*):(\d+):(\d+)$/.exec(top);
      send('rejection', msg, m ? m[1] : '', m ? +m[2] : 0, m ? +m[3] : 0, st);
    } catch (e) { /* never */ }
  });
}());

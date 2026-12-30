// Flow: Validate form submission and display the inbox response on the page.
// Works with: the administrative dashboard and project state.
/*
 * send-form.js - sends a form on your site to your Admin's inboxes (Access requests, Contact, Help desk, Feedback).
 * Copy this file into your site, load it on the page with the form, and mark the form:
 *
 *   <form data-harness-form="contact" data-to="https://admin.example.org">
 *     <input name="name" required> <input name="contact" required> <input name="subject">
 *     <textarea name="message" required></textarea>
 *     <input name="website" tabindex="-1" autocomplete="off" hidden>   (left empty: only a robot fills it)
 *     <button>Send</button> <p data-harness-result></p>
 *   </form>
 *   <script src="/send-form.js"></script>
 *
 * The fields each kind takes are in harness/admin/README.md ("The inboxes"). List your site in admin.tiles.json
 * "site.formsFrom" (or "site.url") and allow the Admin's address in your page policy's connect-src. It sends no cookie.
 * A help desk ticket answers with its number and a private token: the person keeps them to read your replies, and
 * window.harnessTicket(to, id, token) fetches them for a page of yours to show. A feedback form may carry a screenshot
 * as a PNG, JPEG or WebP data URL in a field named "screenshot" (400 KB at most).
 */
(function () {
  'use strict';
  // Submit the request and read the server response.
  function post(to, path, body) {
    return fetch(new URL(path, to).href, { method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.http = r.status; return j; }); });
  }
  var SAID = { 400: 'Please fill in every required field.', 403: 'This form is not set up yet.', 413: 'That is too long.', 429: 'Too many sends from here: please try again later.', 503: 'We cannot take more right now: please try again later.' };
  // Connect the form controls to their submission handler.
  function wire(form) {
    var kind = form.getAttribute('data-harness-form');
    var to = form.getAttribute('data-to');
    var out = form.querySelector('[data-harness-result]');
    // Display the result beside the submitted form.
    function say(t) { if (out) out.textContent = t; }
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var body = {};
      Array.prototype.forEach.call(form.elements, function (el) { if (el.name && el.type !== 'submit' && el.type !== 'button') body[el.name] = el.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value; });
      if (kind === 'feedback' && !body.page) body.page = location.pathname;
      say('Sending...');
      post(to, '/api/public/' + kind, body).then(function (j) {
        if (!j.ok) { say(SAID[j.http] || 'It did not send: please try again.'); return; }
        form.reset();
        if (kind === 'helpdesk') say('Sent. Your ticket is ' + j.id + '. Keep this private code to read our answers: ' + j.token);
        else say('Sent. Thank you.');
        form.dispatchEvent(new CustomEvent('harness-sent', { detail: { id: j.id, token: j.token || null } }));
      }).catch(function () { say('It did not send: please try again.'); });
    });
  }
  window.harnessTicket = function (to, id, token) { return post(to, '/api/public/helpdesk/view', { id: id, token: token }); };
  window.harnessTicketReply = function (to, id, token, message) { return post(to, '/api/public/helpdesk/reply', { id: id, token: token, message: message }); };
  Array.prototype.forEach.call(document.querySelectorAll('form[data-harness-form]'), wire);
}());

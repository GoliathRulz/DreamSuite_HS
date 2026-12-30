// Flow: Select a device profile and display its screenshots and measured issues.
// Works with: the administrative dashboard and project state.
// The Device review page: the last size walk's pictures and findings, and the headset stand-ins' pictures. Every value
// from the server is written with textContent, never as markup (LESSONS.md S-9). Pictures are asked for by number.
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  // Create an HTML element with the supplied content.
  function h(tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = String(text); return el; }
  // Display feedback for the current operation.
  function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
  // Fetch the requested data for this view.
  function get(url) { return fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); }); }
  // Format a timestamp for local display.
  function when(iso) { return iso ? new Date(iso).toLocaleString() : ''; }
  // Add a labelled choice to the selector.
  function option(sel, v) { var o = h('option', null, v); o.value = v; sel.appendChild(o); }
  // Show the selected device screenshot and caption.
  function picture(kind, i, alt) {
    var img = h('img', 'shot');
    img.loading = 'lazy'; img.alt = alt; img.src = '/api/devices/shot?kind=' + kind + '&i=' + i;
    var a = h('a'); a.href = img.src; a.target = '_blank'; a.rel = 'noopener'; a.appendChild(img);
    return a;
  }

  var view = null;
  // Render the measurements for the selected device.
  function draw() {
    var g = $('group').value, s = $('screen').value, only = $('only').checked;
    var box = $('shots'); box.replaceChildren();
    var rows = view.rows.filter(function (r) { return (!g || r.group === g) && (!s || r.screen === s) && (!only || r.p1 + r.p2 + r.p3 > 0); });
    if (!rows.length) box.appendChild(h('p', 'muted', 'Nothing matches.'));
    rows.forEach(function (r) {
      var c = h('article', 'item device' + (r.p1 ? ' bad' : ''));
      c.appendChild(h('h3', null, r.deviceName || r.device));
      c.appendChild(h('p', 'small muted', r.group + ', ' + r.w + ' x ' + r.h + ', ' + r.screen + (r.variant && r.variant !== 'guest' ? ' (' + r.variant + ')' : '')));
      if (r.shot) c.appendChild(picture('walk', r.i, (r.deviceName || r.device) + ', ' + r.screen));
      var sum = r.p1 + r.p2 + r.p3 ? r.p1 + ' blocking, ' + r.p2 + ' to fix, ' + r.p3 + ' small' : 'Nothing found';
      c.appendChild(h('p', r.p1 ? 'pill red' : 'pill', sum));
      if (r.findings.length) {
        var ul = h('ul', 'small');
        r.findings.forEach(function (f) { ul.appendChild(h('li', null, f.severity + ' ' + f.rule + ': ' + f.what)); });
        c.appendChild(ul);
      }
      box.appendChild(c);
    });
  }

  get('/api/devices').then(function (j) {
    if (j.status === 401 || j.status === 403) { status(''); $('signin').hidden = false; return; }
    if (!j.ok) { status('The device review did not load: ' + (j.reason || j.status)); return; }
    view = j; status('');
    if (!j.found && !j.vr.length) { $('none').hidden = false; if (j.problem) status(j.problem); return; }
    $('list').hidden = false;
    if (j.found) {
      $('count').textContent = j.rows.length + ' pictures' + (j.verdict === 'blocked' ? ', ' + j.counts.p1 + ' blocking' : '');
      $('from').textContent = (j.name ? j.name + ', ' : '') + (j.build ? 'build ' + j.build + ', ' : '') + 'checked ' + when(j.finished || j.started) + (j.tier ? ' (' + j.tier + ' devices)' : '');
      var groups = [], screens = [];
      j.rows.forEach(function (r) { if (groups.indexOf(r.group) < 0) groups.push(r.group); if (screens.indexOf(r.screen) < 0) screens.push(r.screen); });
      groups.forEach(function (v) { option($('group'), v); });
      screens.forEach(function (v) { option($('screen'), v); });
      ['group', 'screen', 'only'].forEach(function (id) { $(id).addEventListener('change', draw); });
      draw();
    } else $('from').textContent = 'No size walk yet: only the headset pictures.';
    if (j.vr.length) {
      $('vr-title').hidden = false;
      j.vr.forEach(function (v) { var c = h('article', 'item device'); c.appendChild(h('h3', null, v.name)); c.appendChild(picture('vr', v.i, v.name)); $('vr').appendChild(c); });
    } else if (j.vrOn) { $('vr-title').hidden = false; $('vr').appendChild(h('p', 'muted', 'VR is on (harness.vr.json): run node harness/vr/run.mjs --shots vr-report to keep the headsets\' pictures here.')); }
  }).catch(function () { status('The device review could not be reached.'); });
}());

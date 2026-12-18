// home.js - runs the Admin suite's Home (home.html): devices at a glance with their lights, the jobs waiting for the
// person's approval, versions (each device's DreamSuite against this Admin's, with the robot sitting in the panel: a
// thumbs up when all match, a wrench when one is behind) and the latest results. Someone whose role links no devices
// sees a welcome instead.
// Everyone sees Your work: the open work they own and any handoff waiting on them, with Accept and Turn down. The
// Owner and Admins also see Server health: Memory Guard's chart of the server's memory (web_health every 30 seconds).
// Flow: Suite.who (shell.js) -> (devices_own) web_devices + web_jobs now and every 10 seconds -> draw(); Walk me
// through -> WebSam.walk('home'); web_my_work now and every 30 seconds -> drawWork(); Accept or Turn down ->
// web_handoff_answer.
// Works with: web/public/home.html, shell.js, websam.js, ui/robot.js, web/server/lib/link.mjs (devices, history),
// web/server/lib/work.mjs (your work, handoffs).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = window.Suite;
  const el = S.el;
  const DONE = {
    done: 'Done',
    failed: 'Failed',
    cancelled: 'Cancelled',
    expired: 'Ran out',
    waiting: 'Waiting for you',
    approved: 'On its way',
    sent: 'Running',
  };
  let bot = null;
  let botPose = '';
  // One list row: a light or a tag, then words.
  function row(lead, words, extra) {
    const li = el('li');
    if (lead) li.append(lead);
    li.append(el('span', 'what', words));
    if (extra) li.append(extra);
    return li;
  }
  // Fills a list, or shows one quiet line when it is empty.
  function fill(id, rows, empty) {
    $(id).replaceChildren(...(rows.length ? rows : [el('li', 'empty', empty)]));
  }
  // Puts the robot in the Versions panel in a pose (only when the pose changes, so he does not flicker).
  function sitBot(pose) {
    if (!window.Bot || pose === botPose) return;
    botPose = pose;
    bot = window.Bot.sit($('h-bot'), pose, 64);
    return bot;
  }
  // Draws the four panels from the devices and the jobs.
  function draw(v, h) {
    const on = v.devices.filter((d) => d.online).length;
    $('h-devices-n').textContent = on + ' of ' + v.devices.length + ' on';
    fill(
      'h-devices-list',
      v.devices.map((d) =>
        row(
          el('span', 'light ' + (d.online ? 'on' : 'off'), d.online ? 'On' : 'Off'),
          d.name + (d.info && d.info.mission ? ', ' + d.info.mission : ''),
          null,
        ),
      ),
      'No devices yet. Open Your devices to add one.',
    );
    const waiting = v.devices.flatMap((d) => d.jobs.filter((j) => j.state === 'waiting').map((j) => ({ d, j })));
    $('h-waiting-n').textContent = String(waiting.length);
    fill(
      'h-waiting-list',
      waiting.map(({ d, j }) => {
        const a = el('a', null, 'Approve on Devices');
        a.href = '/web/devices.html';
        return row(null, j.title + ' on ' + d.name, a);
      }),
      'Nothing is waiting for you.',
    );
    const off = v.devices.filter((d) => d.vstate !== 'same');
    $('h-vsum').textContent = !v.devices.length
      ? 'This web Admin runs DreamSuite ' + v.admin + '.'
      : off.length
        ? off.length +
          ' of ' +
          v.devices.length +
          (off.length === 1 ? ' device does' : ' devices do') +
          ' not match this web Admin (' +
          v.admin +
          ').'
        : 'Every device runs ' + v.admin + ', the same as this web Admin.';
    sitBot(off.length ? 'wrench' : 'thumb');
    fill(
      'h-versions-list',
      [row(null, 'This web Admin', el('span', 'vtag same', 'DreamSuite ' + v.admin))].concat(
        v.devices.map((d) => row(null, d.name, S.vtag(d.version, d.vstate))),
      ),
      '',
    );
    fill(
      'h-recent-list',
      h.jobs
        .slice(0, 6)
        .map((j) =>
          row(
            el(
              'span',
              'vtag ' +
                (j.state === 'done' ? 'same' : j.state === 'failed' || j.state === 'expired' ? 'old' : 'behind'),
              DONE[j.state] || j.state,
            ),
            j.title + ' on ' + j.device + ', ' + S.ago(j.ended || j.made),
            null,
          ),
        ),
      'No jobs yet.',
    );
  }
  // Asks for the devices and the jobs and redraws.
  async function refresh() {
    try {
      draw(await window.DS_WEB.poll('web_devices'), await window.DS_WEB.poll('web_jobs'));
      S.err('');
    } catch (x) {
      S.err(String(x));
    }
  }
  // Draws Your work: handoffs waiting on this person first, then the work they own.
  function drawWork(v) {
    $('h-work-n').textContent = String(v.mine.length + v.waiting.length);
    $('h-hand-list').replaceChildren(
      ...v.waiting.map((i) => {
        const li = row(
          el('span', 'vtag behind', 'Handoff'),
          i.title +
            ' on ' +
            i.mission_name +
            ', from ' +
            (i.owner ? i.owner.name : 'the team') +
            ': ' +
            i.handoff.why +
            (i.handoff.owed ? '. Still owed: ' + i.handoff.owed : ''),
        );
        const yes = el('button', null, 'Accept');
        yes.type = 'button';
        yes.setAttribute('aria-label', 'Accept ' + i.title);
        const no = el('button', 'ghost', 'Turn down');
        no.type = 'button';
        no.setAttribute('aria-label', 'Turn down ' + i.title);
        const answer = (accept) =>
          S.invoke('web_handoff_answer', { id: i.id, accept }).then(drawWork, (x) => S.err(String(x)));
        yes.addEventListener('click', () => answer(true));
        no.addEventListener('click', () => answer(false));
        li.append(yes, no);
        return li;
      }),
    );
    fill(
      'h-work-list',
      v.mine.map((i) =>
        row(
          el('span', 'vtag same', i.stage_label),
          i.title + ' on ' + i.mission_name + (i.evidence.words ? '. ' + i.evidence.words : ''),
        ),
      ),
      'No open work with your name on it.',
    );
  }
  // Asks for this person's work and redraws it.
  async function refreshWork() {
    try {
      drawWork(await window.DS_WEB.poll('web_my_work'));
    } catch (x) {
      S.err(String(x));
    }
  }
  // SERVER HEALTH (Owner and Admins, audit_view): Memory Guard's chart of the server's memory against its limit.
  const NS = 'http://www.w3.org/2000/svg';
  const LEVEL_WORDS = {
    ok: 'Fine',
    alert: 'High',
    pause: 'Holding heavy work',
    stop: 'Freeing memory',
  };
  // Makes one SVG element with its attributes.
  function svgEl(tag, attrs, text) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (text != null) n.textContent = text;
    return n;
  }
  // A time as hours and minutes.
  const clock = (s) => new Date(s * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  // Megabytes, rounded.
  const mb = (b) => Math.round(b / 1048576) + ' MB';
  // Draws the memory line and the guard's lines.
  function healthChart(v) {
    const svg = $('h-health-chart');
    while (svg.lastChild && svg.lastChild.nodeName !== 'title') svg.removeChild(svg.lastChild);
    const W = Math.max(240, Math.round(svg.getBoundingClientRect().width) || 400),
      H = 150,
      top = 8,
      h = 116,
      left = 34;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const y = (p) => top + h - (p / 100) * h;
    svg.append(svgEl('line', { class: 'base', x1: left, x2: W, y1: top + h, y2: top + h }));
    const L = v.lines;
    for (const [p, cls] of [
      [L.resume, 'gl good'],
      [L.alert, 'gl warn'],
      [L.pause, 'gl warn'],
      [L.stop, 'gl bad'],
    ])
      svg.append(svgEl('line', { class: cls, x1: left, x2: W, y1: y(p), y2: y(p) }));
    for (const p of [0, L.resume, L.stop])
      svg.append(svgEl('text', { class: 'axis', x: left - 4, y: y(p) + 4, 'text-anchor': 'end' }, p + '%'));
    const r = v.readings;
    const x = (i) => left + ((240 - r.length + i) / 239) * (W - left);
    if (r.length) {
      svg.append(
        svgEl('polyline', {
          class: 'mem',
          points: r.map((d, i) => x(i).toFixed(1) + ',' + y(d.share * 100).toFixed(1)).join(' '),
        }),
      );
      const last = r[r.length - 1];
      const dot = svgEl('circle', { class: 'mem-dot', cx: x(r.length - 1), cy: y(last.share * 100), r: 4 });
      dot.append(svgEl('title', {}, clock(last.at) + ': ' + Math.round(last.share * 100) + '% in use'));
      svg.append(dot);
    }
    svg.append(svgEl('text', { class: 'axis', x: left, y: H - 4 }, '2 h ago'));
    svg.append(svgEl('text', { class: 'axis', x: W, y: H - 4, 'text-anchor': 'end' }, 'now'));
  }
  // Draws Server health: the level, the warning, the chart, the actions and the table.
  function drawHealth(v) {
    const pct = v.share == null ? null : Math.round(v.share * 100);
    $('h-health-n').textContent = (LEVEL_WORDS[v.level] || 'Fine') + (pct == null ? '' : ', ' + pct + '%');
    $('h-health-n').dataset.level = v.level;
    const warn = v.level !== 'ok';
    $('h-health-warn').hidden = !warn;
    $('h-health-warn').textContent = warn
      ? v.held
        ? 'The server is at ' +
          pct +
          '% of its memory: sign-ins, invites and pairing wait until it is under 80%. If this lasts, move the Admin to a bigger Render plan.'
        : 'The server is at ' +
          pct +
          '% of its memory. Memory Guard holds heavy work at 90%. If this lasts, move the Admin to a bigger Render plan.'
      : '';
    $('h-health-cap').textContent =
      mb(v.used) + ' of ' + mb(v.limit) + ' in use (' + v.source + '); this program itself: ' + mb(v.rss) + '.';
    healthChart(v);
    fill(
      'h-health-list',
      v.actions.slice(0, 10).map((a) => row(null, clock(a.at) + ': ' + a.words)),
      'Nothing yet: memory has stayed under its lines.',
    );
    $('h-health-rows').replaceChildren(
      ...v.readings
        .slice(-10)
        .reverse()
        .map((d) => {
          const tr = el('tr');
          tr.append(el('td', null, clock(d.at)), el('td', null, Math.round(d.share * 100) + '%'));
          return tr;
        }),
    );
  }
  // Asks for Server health and redraws it.
  async function refreshHealth() {
    try {
      drawHealth(await window.DS_WEB.poll('web_health'));
    } catch (x) {
      S.err(String(x));
    }
  }
  // Count active creation requests without retrieving sensitive Mission plans.
  async function pendingCreations() {
    const el = $('remote-pending');
    try {
      const { waiting } = await window.DS_WEB.poll('web_intake', { action: 'count' });
      const label = waiting
        ? 'Waiting for you · ' +
          waiting +
          ' Mission creation ' +
          (waiting === 1 ? 'request' : 'requests') +
          ' · Review with 2FA'
        : 'No pending Mission creation requests';
      if (el.textContent !== label) el.textContent = label;
    } catch {
      el.textContent = 'Mission request count unavailable. Open Missions to check.';
    }
  }
  // Suspend recurring reads on hidden pages and avoid overlaps.
  function watch(read, ms) {
    let running = false;
    let timer;
    const tick = async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        await read();
      } finally {
        running = false;
        if (!document.hidden) timer = setTimeout(tick, ms);
      }
    };
    document.addEventListener('visibilitychange', () => {
      clearTimeout(timer);
      if (!document.hidden) tick();
    });
    tick();
  }
  $('walk').addEventListener('click', () => window.WebSam && window.WebSam.walk('home'));
  S.who
    .then((w) => {
      $('hello').textContent = 'Welcome, ' + w.name;
      if (['owner', 'admin', 'lead', 'power'].includes(w.role)) $('initiate-link').hidden = false;
      if (['owner', 'admin'].includes(w.role) && S.can(w, 'missions_make')) {
        $('remote-watch').hidden = false;
        watch(pendingCreations, 15000);
      }
      watch(refreshWork, 30000);
      if (S.can(w, 'audit_view')) {
        $('h-health').hidden = false;
        watch(refreshHealth, 30000);
      }
      if (!S.can(w, 'devices_own')) {
        $('member').hidden = false;
        return;
      }
      $('owner').hidden = false;
      watch(refresh, 10000);
    })
    .catch((x) => S.err(String(x)));
})();

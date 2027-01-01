// SAMANTHA'S STAGE.
// Three kinds of answer, all built with DOM calls and textContent, never HTML strings:
//  - the manual: Avalon (offline search) over window.HELP_PACK, the help page's sections (tools/help-pack.mjs);
//  - the project: the same summary Home shows (home_view, read only);
//  - the weather: weather_now (Open-Meteo, the town the user typed once; nothing looks up where the computer is).
// Her voice: clips recorded ahead for fixed lines, the optional offline speech engine for the rest; her round face's
//   mouth follows the sound (avatar.js). The moon phases are worked out here from the date (no service).
// Flow: her face (or a badge, or Train with Samantha) opens the stage; ask sends each question to the weather, the
//   project summary, training or the manual search, draws her bubble and plays her recorded voice.
// Works with: ui/help-pack.js (the manual), ui/voice/lines.js (her clips), ui/persona.js (her lines), ui/avatar.js,
//   src-tauri/src/lib.rs (home_view, weather_*, speech_*).
'use strict';
(() => {
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);
  const stage = $('samstage');
  if (!stage || !invoke) return;
  const A = window.Avalon;
  const H = window.HELP_PACK;
  const P = window.SAMANTHA_PERSONA || { hello: [], lost: [], cocky: [], treats: [], cats: [] };
  // Reuse one live query so redraws follow the system preference without allocating another query.
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => motionQuery.matches;
  const pick = (list, fallback) => (list && list.length ? list[Math.floor(Math.random() * list.length)] : fallback);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
    return n;
  };
  const synonyms = {
    key: ['keys', 'vault'],
    log: ['logs', 'runs'],
    remove: ['uninstall'],
    agent: ['agents'],
    rhe: ['reactive'],
    error: ['trouble'],
    workspace: ['folder', 'drive'],
    chart: ['charts', 'graph'],
    gate: ['kpi', 'pass', 'fail'],
    optional: ['addon', 'extras', 'install'],
  };
  const pack = A && H && typeof A.build === 'function' ? A.build(H.entries, { synonyms }) : null;
  const log = $('stage-log');
  const q = $('stage-q');
  const body = $('stage-sam');
  const wall = $('stage-wall');

  // ===== her voice (the same way as the help page's chat) =====
  const V = window.SAMANTHA_VOICE && window.SAMANTHA_VOICE.lines ? window.SAMANTHA_VOICE.lines : {};
  const vKeys = Object.keys(V);
  const SA = window.SamAvatar;
  let engine = false;
  let speak = true;
  let queue = [];
  let player = null;
  let src = null;
  let ctx = null;
  let gen = 0;
  let finished = null;
  // Tells whoever asked for the line that it is over, once: played out, interrupted or muted. Always the last step,
  // so the one told may ask for another line at once.
  function finishLine() {
    const done = finished;
    finished = null;
    done?.();
  }
  let mouth = false;
  const cut = (t) => (String(t).match(/[^.!?]+[.!?]*\s*/g) || [String(t)]).map((s) => s.trim()).filter(Boolean);
  const clipFor = (t) => {
    const s = String(t).trim();
    if (!s) return null;
    if (V[s]) return V[s];
    const k = vKeys.find((x) => x.startsWith(s));
    return k ? V[k] : null;
  };
  const mouthOn = () => {
    if (SA && !mouth) {
      mouth = true;
      SA.start();
    }
  };
  const mouthOff = () => {
    if (SA && mouth) {
      mouth = false;
      SA.stop();
    }
  };
  const out = () => (SA ? SA.input(ctx) : ctx.destination);
  // Stops her voice now and empties what she was going to say.
  function hush() {
    mouthOff();
    gen++;
    queue = [];
    if (player) {
      player.onended = null;
      player.pause();
      player = null;
    }
    if (src) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      src = null;
    }
    finishLine();
  }
  // Asks the speech engine for one sentence's audio, once.
  function made(item) {
    if (!item.p) {
      ctx = ctx || new AudioContext();
      item.p = invoke('speech_say', { text: item.text }).then((b) =>
        ctx.decodeAudioData(b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer),
      );
      item.p.catch(() => {});
    }
    return item.p;
  }
  // Plays the next clip or spoken sentence in her queue.
  function next() {
    const my = gen;
    const item = queue.shift();
    if (!item) {
      player = null;
      mouthOff();
      finishLine();
      return;
    }
    if (item.text) made(item);
    if (queue[0] && queue[0].text) made(queue[0]);
    if (item.clip) {
      ctx = ctx || new AudioContext();
      player = new Audio('voice/' + item.clip);
      try {
        ctx.createMediaElementSource(player).connect(out());
      } catch {
        /* plays without the meter */
      }
      player.onended = next;
      mouthOn();
      player.play().catch(() => {
        if (my !== gen) return;
        player = null;
        queue = [];
        mouthOff();
        finishLine();
      });
      return;
    }
    made(item)
      .then((buf) => {
        if (my !== gen) return;
        src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(out());
        src.onended = () => {
          src = null;
          if (my === gen) next();
        };
        mouthOn();
        src.start();
      })
      .catch(() => {
        if (my === gen) next();
      });
  }
  // Says some lines, using recorded clips and the engine for the rest. The line it replaces is told it is over only
  // after the new one is under way.
  function say(texts, done) {
    const replaced = finished;
    finished = null;
    hush();
    finished = done;
    if (speak) start(texts);
    else finishLine();
    replaced?.();
  }
  // Queues the clips and sentences for some lines and plays the first.
  function start(texts) {
    queue = texts.flatMap((t) => {
      const whole = clipFor(t);
      if (whole) return [{ clip: whole }];
      return cut(t)
        .map((s) => {
          const c = clipFor(s);
          return c ? { clip: c } : engine ? { text: s } : null;
        })
        .filter(Boolean);
    });
    next();
  }
  // HER FORECAST, ALOUD. A weather sentence is made of pieces (persona.js forecast), each recorded ahead: with the
  // speech engine she reads the whole sentences; without it she plays the pieces back to back, each loaded before the
  // first plays so they run together, with a short breath between sentences.
  function sayPieces(sentences, whole) {
    if (engine) {
      say(whole);
      return;
    }
    hush();
    if (!speak) return;
    const my = gen;
    ctx = ctx || new AudioContext();
    const list = [];
    sentences.forEach((s, i) =>
      s.forEach((piece, j) => {
        piece = V[piece] ? piece : piece.replace(/\.$/, '');
        if (V[piece]) list.push({ clip: V[piece], pause: i > 0 && j === 0 });
      }),
    );
    if (!list.length) return;
    const ready = list.map(
      (it) =>
        new Promise((ok) => {
          const a = new Audio('voice/' + it.clip);
          a.preload = 'auto';
          it.a = a;
          try {
            ctx.createMediaElementSource(a).connect(out());
          } catch {
            /* plays without the meter */
          }
          a.addEventListener('canplaythrough', ok, { once: true });
          a.addEventListener('error', ok, { once: true });
          setTimeout(ok, 3000);
        }),
    );
    Promise.all(ready).then(() => {
      if (my !== gen) return;
      let k = 0;
      const step = () => {
        if (my !== gen) return;
        const it = list[k++];
        if (!it) {
          player = null;
          mouthOff();
          return;
        }
        const go = () => {
          if (my !== gen) return;
          player = it.a;
          it.a.onended = step;
          it.a.play().catch(step);
        };
        if (it.pause) setTimeout(go, 280);
        else go();
      };
      mouthOn();
      step();
    });
  }
  const vBtn = $('stage-voice');
  vBtn.addEventListener('click', () => {
    speak = !speak;
    vBtn.setAttribute('aria-pressed', String(speak));
    vBtn.title = speak ? 'Voice on: click to mute' : 'Voice off: click to hear her';
    if (!speak) hush();
  });
  invoke('speech_status')
    .then((s) => {
      engine = !!(s && s.chosen && s.installed);
    })
    .catch(() => {});

  // ===== her poses: wave hello, present while answering, the confident one for the cocky line =====
  // She blinks now and then: each pose has an eyes-closed picture edited from that pose, changed only around the eyes;
  // she breathes and sways in the CSS.
  let posed = 'wave';
  const POSES = ['wave', 'present', 'confident'];
  POSES.forEach((p) => {
    [p, p + '-blink'].forEach((n) => {
      const i = new Image();
      i.src = 'sam/stand-' + n + '.webp';
    });
  });
  // Changes her standing pose with a short fade.
  function pose(p) {
    posed = p;
    const s = 'sam/stand-' + p + '.webp';
    if (body.getAttribute('src') === s) return;
    if (reduced()) {
      body.setAttribute('src', s);
      return;
    }
    body.classList.add('swap');
    setTimeout(() => {
      body.setAttribute('src', s);
      body.classList.remove('swap');
    }, 180);
  }
  // Makes her blink now and then while the stage is open.
  function blink() {
    const again = () => setTimeout(blink, 2600 + Math.random() * 3800);
    if (stage.hidden || reduced() || body.classList.contains('swap')) {
      again();
      return;
    }
    const p = posed;
    body.setAttribute('src', 'sam/stand-' + p + '-blink.webp');
    setTimeout(() => {
      if (posed === p) body.setAttribute('src', 'sam/stand-' + p + '.webp');
      again();
    }, 130);
  }
  setTimeout(blink, 3000);

  // ===== the chat =====
  // Adds one chat bubble, hers or the user's, and scrolls to it.
  function bubble(who, parts) {
    const li = el('li', 'sam__msg sam__msg--' + who);
    parts.forEach((p) => li.append(p));
    log.append(li);
    log.scrollTop = log.scrollHeight;
    return li;
  }
  const para = (t) => el('p', null, t);
  // Makes a reply chip that asks a question or runs an action.
  function chip(title, act) {
    const b = el('button', 'sam__chip', title);
    b.type = 'button';
    b.addEventListener('click', act || (() => ask(title)));
    return b;
  }
  const chips = (list) => {
    const d = el('div', 'sam__chips');
    list.forEach((c) => d.append(c));
    return d;
  };

  // The words that make a question about the weather or about the project.
  const WEATHER =
    /\b(weather|forecast|rain|raining|snow|snowing|temperature|temp|cold|hot|warm|outside|sunny|cloudy|storm|wind|umbrella|moon)\b/i;
  const PROJECT =
    /\b(project|projects|work|working|progress|going|status|line|build|builds|runs?|gate|deploy|live|ship|shipping|how.s it)\b/i;
  let sinceCocky = 3;

  // Answers from the manual with the best matching help section.
  function manual(t) {
    const found = pack ? A.ask(pack, t, { limit: 3 }) : [];
    if (!found.length) {
      const lost = pick(P.lost, 'I could not find that in the manual. Try other words, or pick one of these:');
      say([lost]);
      return [
        para(lost),
        chips([
          chip('How is my project going?'),
          chip('What is the weather?'),
          chip('Where do my keys go?'),
          chip('What is RHE?'),
        ]),
      ];
    }
    const top = found[0];
    sinceCocky += 1;
    let extra = '';
    const clear = found.length === 1 || top.matched > found[1].matched || top.score >= found[1].score * 1.5;
    if (sinceCocky >= 3 && clear && Math.random() < 0.2) {
      extra = pick(P.cocky, '');
      if (extra) sinceCocky = 0;
    }
    pose(extra ? 'confident' : 'present');
    const lead = 'Here is what the manual says in "' + top.entry.title + '":';
    say([lead, top.snippet].concat(extra ? [extra] : []));
    const parts = [para(lead), para(top.snippet)];
    if (extra) {
      const c = para(extra);
      c.classList.add('sam__cocky');
      parts.push(c);
    }
    const read = el('button', 'sam__read', 'Read the whole section');
    read.type = 'button';
    read.addEventListener('click', () => {
      location.href = 'help.html#' + encodeURIComponent(top.entry.id);
    });
    parts.push(read);
    if (found.length > 1)
      parts.push(para('You might also like:'), chips(found.slice(1).map((f) => chip(f.entry.title))));
    return parts;
  }

  // How Samantha says a count, and each station of the line in her words.
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const STATION = {
    precheck: 'at the precheck',
    gate: 'at the gate',
    merge: 'waiting to merge',
    deploy: 'deploying',
    smoke: 'live and in the smoke test',
  };
  // Answers how the project is going from the home summary.
  async function project() {
    pose('present');
    let v;
    try {
      v = await invoke('home_view');
    } catch (err) {
      const t = 'I could not read your project just now: ' + String(err);
      say([t]);
      return [para(t)];
    }
    if (!v || !v.found) {
      const t =
        'There are no runs in your project yet. Once your agents start working through the harness, I can tell you how it is going.';
      say([t]);
      return [para(t), chips([chip('How do I set it up?')])];
    }
    const lines = [];
    lines.push(
      v.active ? 'Right now ' + plural(v.active, 'run is', 'runs are') + ' going.' : 'Nothing is running right now.',
    );
    if (v.focus) {
      const f = v.focus;
      lines.push(
        'The change I am following' +
          (f.pr ? ', pull request ' + f.pr : '') +
          (f.title ? ', "' + f.title + '",' : '') +
          ' is ' +
          (STATION[f.at] || 'on the line') +
          '.',
      );
      if (f.light === 'red') lines.push('It has a red light, so it needs a look.');
    }
    if (v.lastLive && v.lastLive.title) lines.push('The last thing to go live was "' + v.lastLive.title + '".');
    if (v.week && v.week.runs)
      lines.push(
        'This week: ' +
          plural(v.week.runs, 'run', 'runs') +
          (v.week.passRate == null ? '.' : ', ' + Math.round(v.week.passRate) + ' percent passed.'),
      );
    const red = v.needs ? v.needs.red || 0 : 0;
    const amber = v.needs ? v.needs.amber || 0 : 0;
    if (red || amber)
      lines.push(
        (red ? plural(red, 'thing needs', 'things need') + ' you now' : '') +
          (red && amber ? ', and ' : '') +
          (amber ? plural(amber, 'thing is', 'things are') + ' worth a look' : '') +
          '.',
      );
    else lines.push('Nothing needs you. Nice work.');
    say(lines);
    const parts = lines.map(para);
    if (v.items && v.items.length) {
      const ul = el('ul', 'ss__items');
      v.items.slice(0, 3).forEach((it) => {
        const li = el('li', null, it.title);
        li.dataset.level = it.level;
        ul.append(li);
      });
      parts.push(ul);
    }
    parts.push(
      chips([
        chip('Open Home', () => {
          close();
          const b = document.querySelector('[data-go="home"]');
          if (b) b.click();
        }),
      ]),
    );
    return parts;
  }

  // ===== the weather =====
  // Weather pictures by WMO code: sun, sun and cloud, cloud, fog, rain, snow, storm.
  function kind(code) {
    if (code === 0 || code === 1) return 'sun';
    if (code === 2) return 'part';
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'cloud';
  }
  // Draws a weather picture for a WMO weather code.
  function icon(code, size) {
    const k = kind(code);
    const s = svg('svg', {
      viewBox: '0 0 48 48',
      width: size,
      height: size,
      class: 'wx wx--' + k,
      'aria-hidden': 'true',
    });
    const sun = (cx, cy, r) => {
      const g = svg('g', { class: 'wx__sun' });
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        g.append(
          svg('line', {
            x1: cx + Math.cos(a) * (r + 3),
            y1: cy + Math.sin(a) * (r + 3),
            x2: cx + Math.cos(a) * (r + 7),
            y2: cy + Math.sin(a) * (r + 7),
          }),
        );
      }
      g.append(svg('circle', { cx, cy, r }));
      return g;
    };
    const cloud = (dx, dy, cls) =>
      svg('path', {
        class: cls || 'wx__cloud',
        d: 'M' + (12 + dx) + ' ' + (34 + dy) + 'h22a7 7 0 0 0 0-14 10 10 0 0 0-19-2 7 7 0 0 0-3 16z',
      });
    if (k === 'sun') s.append(sun(24, 24, 9));
    if (k === 'part') {
      s.append(sun(17, 17, 7));
      s.append(cloud(4, 4));
    }
    if (k === 'cloud' || k === 'fog') s.append(cloud(0, 0));
    if (k === 'fog') [38, 43].forEach((y) => s.append(svg('line', { class: 'wx__fog', x1: 9, y1: y, x2: 39, y2: y })));
    if (k === 'rain' || k === 'storm' || k === 'snow') s.append(cloud(0, -4));
    if (k === 'rain')
      [14, 22, 30].forEach((x) => s.append(svg('line', { class: 'wx__drop', x1: x, y1: 36, x2: x - 3, y2: 44 })));
    if (k === 'snow')
      [15, 24, 33].forEach((x) => s.append(svg('circle', { class: 'wx__flake', cx: x, cy: 40, r: 2.2 })));
    if (k === 'storm') s.append(svg('path', { class: 'wx__bolt', d: 'M25 30l-6 9h5l-3 8 9-11h-5l3-6z' }));
    return s;
  }

  // THE MOON, from the date: days since a known new moon (2000-01-06 18:14 UTC, Julian day 2451550.1) over the mean
  // synodic month (29.530588853 days). The mean month, so a phase can be up to about a day off; the name says roughly.
  const NAMES = [
    'New moon',
    'Waxing crescent',
    'First quarter',
    'Waxing gibbous',
    'Full moon',
    'Waning gibbous',
    'Last quarter',
    'Waning crescent',
  ];
  // Works out the moon's phase and how lit it is on a date.
  function moon(dateStr) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    const jd = Date.UTC(y, (m || 1) - 1, d || 1, 12) / 86400000 + 2440587.5;
    const p = ((((jd - 2451550.1) / 29.530588853) % 1) + 1) % 1;
    const lit = (1 - Math.cos(2 * Math.PI * p)) / 2;
    return { p, lit, name: NAMES[Math.floor(p * 8 + 0.5) % 8] };
  }
  // Draws the moon's phase as a small picture.
  function moonIcon(mo, size) {
    const s = svg('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'moon', 'aria-hidden': 'true' });
    const r = 10;
    const c = 12;
    s.append(svg('circle', { class: 'moon__dark', cx: c, cy: c, r }));
    if (mo.lit > 0.02) {
      const waxing = mo.p < 0.5;
      const crescent = mo.lit < 0.5;
      const rx = Math.abs(Math.cos(2 * Math.PI * mo.p)) * r;
      const outer = waxing ? 1 : 0;
      const term = waxing ? (crescent ? 0 : 1) : crescent ? 1 : 0;
      s.append(
        svg('path', {
          class: 'moon__lit',
          d:
            'M' +
            c +
            ' ' +
            (c - r) +
            'A' +
            r +
            ' ' +
            r +
            ' 0 0 ' +
            outer +
            ' ' +
            c +
            ' ' +
            (c + r) +
            'A' +
            rx.toFixed(2) +
            ' ' +
            r +
            ' 0 0 ' +
            term +
            ' ' +
            c +
            ' ' +
            (c - r) +
            'z',
        }),
      );
    }
    return s;
  }

  const deg = (t, unit) => Math.round(t) + (unit || '°');
  const dayName = (iso, i) => {
    if (i === 0) return 'Today';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
  };

  // The map: the town in the middle, eight spots about 50 miles (80 km) out, each with its sky and temperature, over a
  // colour field blended between them (cold blue to warm amber). A compass map, not a country map: nothing names the
  // places out there, so the spots are named by direction and distance.
  const ANG = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
  // Picks a colour for a temperature on the forecast map.
  function tempColor(t, f) {
    const c = f ? (t - 32) / 1.8 : t;
    const x = Math.max(0, Math.min(1, (c + 15) / 50));
    const stops = [
      [60, 110, 230],
      [80, 190, 240],
      [150, 230, 200],
      [250, 215, 120],
      [245, 140, 80],
    ];
    const i = Math.min(stops.length - 2, Math.floor(x * (stops.length - 1)));
    const u = x * (stops.length - 1) - i;
    return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * u));
  }
  // Paints the forecast map's temperature field around the town.
  function drawField(canvas, spots, f) {
    const w = canvas.width;
    const h = canvas.height;
    const g = canvas.getContext('2d');
    const img = g.createImageData(w, h);
    const pts = spots.map((s) => {
      const a = s.dir ? (ANG[s.dir] * Math.PI) / 180 : 0;
      const r = s.dir ? 0.36 : 0;
      return { x: 0.5 + Math.sin(a) * r, y: 0.5 - Math.cos(a) * r, t: s.temp };
    });
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sw = 0;
        let st = 0;
        for (const p of pts) {
          const d2 = (x / w - p.x) ** 2 + (y / h - p.y) ** 2 + 1e-4;
          const wt = 1 / (d2 * d2);
          sw += wt;
          st += wt * p.t;
        }
        const [r, gg, b] = tempColor(st / sw, f);
        const fall = Math.max(0, 1 - Math.hypot(x / w - 0.5, y / h - 0.5) * 1.55);
        const o = (y * w + x) * 4;
        img.data[o] = r;
        img.data[o + 1] = gg;
        img.data[o + 2] = b;
        img.data[o + 3] = Math.round(200 * fall);
      }
    }
    g.putImageData(img, 0, 0);
  }

  // Draws the forecast wall: today, the map and ten days.
  function forecastWall(r) {
    wall.replaceChildren();
    const unit = r.unit || '°';
    const head = el('div', 'fc__head');
    const where = el('div', 'fc__where');
    where.append(
      el('p', 'fc__kicker', 'Forecast'),
      el('h3', 'fc__town', r.place.name + (r.place.region ? ', ' + r.place.region : '')),
    );
    const nowBox = el('div', 'fc__now');
    nowBox.append(icon(r.code, 64));
    const nb = el('div');
    nb.append(
      el('p', 'fc__temp', deg(r.temp, unit)),
      el('p', 'fc__words', r.words + (isFinite(r.feels) ? ', feels like ' + deg(r.feels, unit) : '')),
      el('p', 'fc__wind', 'Wind ' + Math.round(r.wind) + ' ' + r.wind_unit),
    );
    nowBox.append(nb);
    head.append(where, nowBox);
    // the map
    const map = el('div', 'fc__map');
    map.setAttribute('role', 'img');
    const spots = r.map || [];
    map.setAttribute(
      'aria-label',
      spots.length
        ? 'Forecast map around ' +
            r.place.name +
            ': ' +
            spots.map((s) => (s.dir ? s.dir + ' ' : 'town ') + deg(s.temp, unit) + ' ' + s.words).join(', ')
        : 'The forecast map could not be read this time.',
    );
    const cv = el('canvas', 'fc__field');
    cv.width = 180;
    cv.height = 180;
    map.append(cv);
    const rings = svg('svg', { class: 'fc__rings', viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    [12, 24, 36, 48].forEach((rr) => rings.append(svg('circle', { cx: 50, cy: 50, r: rr })));
    rings.append(svg('line', { x1: 50, y1: 2, x2: 50, y2: 98 }), svg('line', { x1: 2, y1: 50, x2: 98, y2: 50 }));
    map.append(rings, el('div', 'fc__sweep'));
    if (spots.length) {
      drawField(cv, spots, r.place.fahrenheit);
      spots.forEach((s, i) => {
        const a = s.dir ? (ANG[s.dir] * Math.PI) / 180 : 0;
        const rr = s.dir ? 36 : 0;
        const b = el('div', 'fc__spot' + (s.dir ? '' : ' fc__spot--home'));
        b.style.left = 50 + Math.sin(a) * rr + '%';
        b.style.top = 50 - Math.cos(a) * rr + '%';
        b.style.animationDelay = i * 70 + 'ms';
        b.append(
          icon(s.code, s.dir ? 30 : 40),
          el('span', 'fc__t', deg(s.temp, unit)),
          el('span', 'fc__d', s.dir ? s.dir : r.place.name),
        );
        map.append(b);
      });
    } else map.append(el('p', 'fc__nomap', 'The map could not be read this time.'));

    // the ten days, each with its moon
    const strip = el('ol', 'fc__days');
    (r.days || []).forEach((d, i) => {
      const li = el('li', 'fc__day');
      li.style.animationDelay = 300 + i * 60 + 'ms';
      const mo = moon(d.date);
      li.title =
        d.words +
        (d.rain_chance != null ? ', ' + Math.round(d.rain_chance) + '% chance of rain or snow' : '') +
        '. Moon: ' +
        mo.name +
        ' (about ' +
        Math.round(mo.lit * 100) +
        '% lit).';
      const moonBox = el('span', 'fc__moon');
      moonBox.append(moonIcon(mo, 18));
      moonBox.append(el('span', 'sr', mo.name));
      li.append(
        el('span', 'fc__dn', dayName(d.date, i)),
        icon(d.code, 34),
        el('span', 'fc__hi', deg(d.high, '°')),
        el('span', 'fc__lo', deg(d.low, '°')),
        el('span', 'fc__rain', d.rain_chance != null ? Math.round(d.rain_chance) + '%' : ''),
        moonBox,
      );
      strip.append(li);
    });
    const tonight = moon((r.days && r.days[0] && r.days[0].date) || new Date().toISOString().slice(0, 10));
    const moonLine = el('div', 'fc__tonight');
    moonLine.append(
      moonIcon(tonight, 26),
      el('span', null, 'Tonight: ' + tonight.name + ', about ' + Math.round(tonight.lit * 100) + '% lit'),
    );
    const foot = el('div', 'fc__foot');
    const forget = el('button', 'fc__forget', 'Change town');
    forget.type = 'button';
    forget.addEventListener('click', () => askTown('Sure. Which town should I forecast?'));
    const back = el('button', 'fc__forget', 'Back to chat');
    back.type = 'button';
    back.addEventListener('click', () => mode('chat'));
    foot.append(moonLine, el('p', 'fc__credit', r.credit), forget, back);
    wall.append(
      head,
      map,
      el(
        'p',
        'fc__scale',
        'Map: your town in the middle, spots about ' + r.map_reach + ' out, colour from cold blue to warm amber',
      ),
      strip,
      foot,
    );
    return tonight;
  }

  // The town: a name, a zip code, or "Town, State". One match is kept at once and named in full; several are listed to
  // pick from, by their place in the app's own list.
  const placeName = (p) =>
    [p.name, p.area, p.region, p.country].filter((x, i, all) => x && all.indexOf(x) === i).join(', ');
  // Asks for the user's town, with the choices the geocoder found.
  function askTown(lead) {
    pose('present');
    say([lead]);
    const f = el('form', 'ss__town');
    const inp = el('input');
    inp.type = 'text';
    inp.maxLength = 80;
    inp.placeholder = 'Town, zip code, or Town, State';
    inp.setAttribute('aria-label', 'Your town, zip code, or town and state');
    const b = el('button', 'btn', 'Find it');
    b.type = 'submit';
    const msg = el(
      'p',
      'hint',
      'For example 43215, or Columbus, Ohio. I keep only the place you pick, on this computer, and ask Open-Meteo for its weather. Nothing looks up where you are.',
    );
    const list = el('div', 'ss__picks');
    f.append(inp, b, msg, list);
    const done = (p) => {
      msg.textContent = 'Got it: ' + placeName(p) + '.';
      list.replaceChildren();
      f.querySelectorAll('input,button').forEach((n) => {
        n.disabled = true;
      });
      weather();
    };
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      b.disabled = true;
      msg.textContent = 'Looking for it...';
      list.replaceChildren();
      try {
        const r = await invoke('weather_place_find', { town: inp.value });
        if (r.saved) {
          done(r.saved);
          return;
        }
        b.disabled = false;
        const t = 'I found ' + r.choices.length + ' places by that name. Which one is yours?';
        say(['I found a few places by that name. Which one is yours?']);
        msg.textContent = t + ' Or add the state or a zip code.';
        r.choices.forEach((p, i) => {
          const c = el('button', 'sam__chip ss__pick', placeName(p) + (p.postcode ? ' (' + p.postcode + ')' : ''));
          c.type = 'button';
          c.addEventListener('click', async () => {
            list.querySelectorAll('button').forEach((n) => {
              n.disabled = true;
            });
            try {
              done(await invoke('weather_place_pick', { index: i }));
            } catch (err) {
              msg.textContent = String(err);
              list.querySelectorAll('button').forEach((n) => {
                n.disabled = false;
              });
            }
          });
          list.append(c);
        });
      } catch (err) {
        b.disabled = false;
        msg.textContent = String(err);
      }
    });
    bubble('her', [para(lead), f]);
    setTimeout(() => inp.focus(), 50);
  }

  // The user turned the weather off in Settings: she says so and offers to turn it back on.
  function weatherOff() {
    const lead = 'My weather is turned off in Settings. Want it back on?';
    say([lead]);
    const on = el('button', 'btn', 'Turn it on');
    on.type = 'button';
    const no = el('button', 'sam__chip', 'Not now');
    no.type = 'button';
    const note = el('p', 'hint', 'Settings, Samantha talks to me, Her weather forecasts turns it on or off.');
    on.addEventListener('click', async () => {
      on.disabled = true;
      no.disabled = true;
      try {
        await invoke('weather_set', { on: true });
        weather();
      } catch (err) {
        note.textContent = String(err);
        on.disabled = false;
        no.disabled = false;
      }
    });
    no.addEventListener('click', () => {
      on.disabled = true;
      no.disabled = true;
    });
    bubble('her', [para(lead), on, no, note]);
  }

  // Reads the weather and gives her forecast, or asks the town first.
  async function weather() {
    let r;
    const typing = bubble('her', [el('span', 'sam__typing', '')]);
    try {
      r = await invoke('weather_now');
    } catch (err) {
      typing.remove();
      if (String(err) === 'weather-off') {
        weatherOff();
        return;
      }
      const t = 'I could not get the weather just now: ' + String(err);
      say([t]);
      bubble('her', [para(t)]);
      return;
    }
    typing.remove();
    if (!r) {
      askTown('Tell me your town or zip code once and I will keep it here for next time. Where are you?');
      return;
    }
    mode('forecast');
    pose('present');
    const tonight = forecastWall(r);
    // Each sentence as recorded pieces (persona.js forecast); the screen and the speech engine read them joined.
    const n = (x) => {
      const v = Math.round(x);
      return v < 0 ? 'minus ' + -v : String(v);
    };
    const weekday = (iso) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    };
    const when = (d, i, end) => (i === 0 ? 'today' : i === 1 ? 'tomorrow' : weekday(d.date)) + end;
    const S = [['Here is your forecast.'], ['Right now it is', n(r.temp), 'with ' + r.words + '.']];
    if (isFinite(r.feels) && Math.abs(r.feels - r.temp) >= 3) S.push(['It feels like', n(r.feels) + '.']);
    S.push(['Today, a high of', n(r.today.high), 'and a low of', n(r.today.low) + '.']);
    if (r.today.rain_chance != null && r.today.rain_chance >= 30)
      S.push(['There is a', n(r.today.rain_chance), 'percent chance of rain or snow.']);
    if (r.tomorrow) S.push(['Tomorrow:', r.tomorrow.words + ',', 'with a high of', n(r.tomorrow.high) + '.']);
    const ds = r.days || [];
    if (ds.length > 2) {
      const hi = ds.reduce((a, d) => (d.high > a.high ? d : a), ds[0]);
      const hiAt = ds.indexOf(hi);
      S.push([
        'The warmest day ahead is',
        hiAt < 2 ? when(hi, hiAt, ',') : weekday(hi.date) + ',',
        'with a high of',
        n(hi.high) + '.',
      ]);
      const wetAt = ds.findIndex((d) => d.rain_chance != null && d.rain_chance >= 50);
      S.push(
        wetAt < 0
          ? ['It looks mostly dry.']
          : wetAt === 0
            ? ['Keep an umbrella handy today.']
            : ['Keep an umbrella handy on', weekday(ds[wetAt].date) + '.'],
      );
    }
    const MOON = {
      'New moon': 'a new moon.',
      'Waxing crescent': 'a waxing crescent.',
      'First quarter': 'at first quarter.',
      'Waxing gibbous': 'a waxing gibbous.',
      'Full moon': 'a full moon.',
      'Waning gibbous': 'a waning gibbous.',
      'Last quarter': 'at last quarter.',
      'Waning crescent': 'a waning crescent.',
    };
    S.push(["And tonight's moon is", MOON[tonight.name]]);
    const lines = S.map((s) => s.join(' '));
    lines[0] = 'Here is your forecast for ' + r.place.name + '.';
    sayPieces(S, lines);
    bubble('her', [
      para(lines.join(' ')),
      chips([chip('Back to chat', () => mode('chat')), chip('How is my project going?')]),
    ]);
  }

  // ===== training: mission training with examples =====
  // A help section with <h3> steps (tools/help-pack.mjs gives them as steps) becomes a lesson: one step at a time, with
  // Back, Next and Stop. She says each step's question and its answer, sentences from the help page, so every one is
  // recorded ahead in her voice.
  const TRAIN = /\b(train|training|teach|lesson|tutorial|first mission|walk me through)\b/i;
  // Runs one help section with steps as a lesson, one step at a time.
  function train(id) {
    const entry = H && H.entries.find((e) => e.id === id && e.steps && e.steps.length);
    if (!entry) return;
    if (stage.hidden) {
      opener = document.activeElement;
      stage.hidden = false;
      document.body.classList.add('stage-on');
    }
    mode('chat');
    pose('present');
    let row = null;
    const show = (i) => {
      if (row) row.remove();
      const st = entry.steps[i];
      const n = el('p', 'sam__step', 'Step ' + (i + 1) + ' of ' + entry.steps.length + ': ' + st.title);
      const list = [];
      if (i > 0) list.push(chip('Back', () => show(i - 1)));
      if (i < entry.steps.length - 1) list.push(chip('Next', () => show(i + 1)));
      else
        list.push(
          chip('Open Missions', () => {
            close();
            const b = document.querySelector('[data-go="missions"]');
            if (b) b.click();
          }),
        );
      list.push(
        chip('Stop the lesson', () => {
          hush();
          mode('chat');
        }),
      );
      row = chips(list);
      bubble('her', [n, para(st.text), row]);
      say([st.title, st.text]);
    };
    bubble('her', [para(entry.title)]);
    show(0);
    q.focus();
  }

  // ===== asking =====
  // Takes one question and sends it to the right kind of answer.
  async function ask(text) {
    const t = String(text || '')
      .trim()
      .slice(0, 300);
    if (!t) return;
    bubble('me', [para(t)]);
    if (WEATHER.test(t)) {
      weather();
      return;
    }
    if (TRAIN.test(t) && /rules? studio|rule notes?|loosen/i.test(t)) {
      train('m-rstudio');
      return;
    }
    if (
      TRAIN.test(t) &&
      /\bruns?\b|\bsuites?\b|\bspeed\b|\bthe line\b|\breactor\b|\bamazing3d\b|\bchannels?\b|\bvr\b|\byard\b/i.test(t)
    ) {
      train('m-console');
      return;
    }
    if (TRAIN.test(t) && /\bcontracts?\b|\bcarriers?\b|\bboard\b|\bmeasures?\b/i.test(t)) {
      train('m-ctrain');
      return;
    }
    if (TRAIN.test(t) && /\bmissions?\b|\bproject|\bstart|first/i.test(t)) {
      train('m-mtrain');
      return;
    }
    // A "what is X" question: the Mission's glossary, then the app's (glossary.js), before the manual.
    const g = window.Glossary ? window.Glossary.answer(t) : null;
    if (g) {
      pose('present');
      say([g.lead, g.meaning]);
      bubble('her', [
        para(g.lead),
        para(g.meaning),
        chips([
          chip('Show me the glossary', () => {
            location.href = 'help.html#m-glossary';
          }),
        ]),
      ]);
      return;
    }
    const typing = bubble('her', [el('span', 'sam__typing', '')]);
    typing.setAttribute('aria-label', 'Samantha is typing');
    const parts = PROJECT.test(t) && !/\b(how do i|what is|where)\b/i.test(t) ? await project() : manual(t);
    setTimeout(
      () => {
        typing.remove();
        bubble('her', parts);
      },
      reduced() ? 0 : 400,
    );
  }

  // Switches the stage between chat and the forecast wall.
  function mode(m) {
    stage.dataset.mode = m;
    wall.hidden = m !== 'forecast';
    $('stage-tab-chat').setAttribute('aria-pressed', String(m === 'chat'));
    $('stage-tab-fc').setAttribute('aria-pressed', String(m === 'forecast'));
  }

  // HER INTRO: a greeting by time of day and time away (never the same twice in a row), a short catch-up from the
  // harness's own numbers (home_view), and one offer. Each piece is recorded (persona.js catchup).
  function greeting() {
    const G = P.greet || {};
    const h = new Date().getHours();
    let away = 0;
    try {
      away = Date.now() - Number(localStorage.getItem('ds.sam.seen') || 0);
    } catch {
      /* private */
    }
    const set =
      away > 2 * 86400000 && away < 1e12
        ? G.away
        : away < 2 * 3600000
          ? G.again
          : h >= 5 && h < 12
            ? G.morning
            : h < 17
              ? G.afternoon
              : h < 22
                ? G.evening
                : G.late;
    let last = '';
    try {
      last = localStorage.getItem('ds.sam.hi') || '';
    } catch {
      /* private */
    }
    const list = (set && set.length ? set : P.hello).filter((x) => x !== last);
    const hi = pick(list, 'Hi, I am Samantha. Ask me anything about DreamSuite Harness Studio.');
    try {
      localStorage.setItem('ds.sam.hi', hi);
    } catch {
      /* private */
    }
    return hi;
  }
  // Works out her greeting and catch-up: S, each sentence as its recorded pieces, and the offer that ends it.
  async function catchUp() {
    const hi = greeting();
    let since = 0;
    try {
      since = Number(localStorage.getItem('ds.sam.seen') || 0);
      localStorage.setItem('ds.sam.seen', String(Date.now()));
    } catch {
      /* private */
    }
    let v = null;
    try {
      v = await invoke('home_view');
    } catch {
      /* said below */
    }
    const S = [[hi]];
    let offer;
    const many = (n, one, more) => [String(n), n === 1 ? one : more];
    if (!v || !v.found) {
      S.push(['Your harness has not reported a run yet.']);
      offer = 'What can I help you with?';
    } else {
      const bits = [];
      if (v.active) bits.push(['Right now,', ...many(v.active, 'run is going.', 'runs are going.')]);
      if (v.inFlight) bits.push(many(v.inFlight, 'change is in flight.', 'changes are in flight.'));
      const red = (v.needs && v.needs.red) || 0;
      const amber = (v.needs && v.needs.amber) || 0;
      if (red) bits.push(many(red, 'thing needs you now.', 'things need you now.'));
      if (amber) bits.push(many(amber, 'thing is worth a look.', 'things are worth a look.'));
      const went = since ? (v.shipped || []).filter((x) => Date.parse(x.at) > since).length : 0;
      if (went) bits.push(['Since you were last here,', ...many(went, 'change went live.', 'changes went live.')]);
      if (bits.length) {
        S.push(['Here is the quick version.']);
        bits.slice(0, 3).forEach((b) => S.push(b));
      } else S.push(['Everything is calm. Nothing needs you.']);
      offer =
        red || amber
          ? 'Want me to walk you through what needs you?'
          : v.inFlight
            ? 'Want the details on what is in flight?'
            : pick(['Want the weather while you are here?', 'What can I help you with?']);
    }
    return { S, offer };
  }
  // In the headset there is no chat to answer in, so her greeting there leaves the offer out.
  async function brief() {
    const { S } = await catchUp();
    sayPieces(
      S,
      S.map((x) => x.join(' ')),
    );
  }
  // Gives her greeting and quick catch-up when the stage first opens.
  async function intro() {
    const { S, offer } = await catchUp();
    S.push([offer]);
    const lines = S.map((x) => x.join(' '));
    sayPieces(S, lines);
    const act =
      offer.startsWith('Want me to walk') || offer.startsWith('Want the details')
        ? chip('Yes, please', () => ask('How is my project going?'))
        : offer.startsWith('Want the weather')
          ? chip('Yes, the weather', () => ask('What is the weather?'))
          : chip('How is my project going?');
    bubble('her', [
      para(lines[0]),
      ...(lines.length > 2 ? [para(lines.slice(1, -1).join(' '))] : []),
      para(offer),
      chips([act, chip('How do I set it up?'), chip('Train me on missions', () => train('m-mtrain'))]),
    ]);
  }

  let opener = null;
  // Opens the stage with her wave and greeting.
  function open() {
    opener = document.activeElement;
    stage.hidden = false;
    document.body.classList.add('stage-on');
    mode('chat');
    pose('wave');
    if (!log.children.length) intro();
    setTimeout(
      () => {
        pose('present');
      },
      reduced() ? 0 : 2600,
    );
    q.focus();
  }
  // Closes the stage and puts focus back where it was.
  function close() {
    hush();
    stage.hidden = true;
    document.body.classList.remove('stage-on');
    if (opener && opener.focus) opener.focus();
  }
  // A security badge pressed (badges.js): she shows the badge, says which one it is, then what it means and what that
  // area of security does. No greeting first.
  function present(b) {
    opener = document.activeElement;
    stage.hidden = false;
    document.body.classList.add('stage-on');
    mode('chat');
    pose('present');
    const lead = 'This is the ' + b.title + ' badge.';
    const art = window.DS_BADGE_ART ? window.DS_BADGE_ART(b.id) : null;
    const fig = el('div', 'sam__badge');
    if (art) fig.append(art);
    const cap = el('span', 'sam__badge-tag', b.tag);
    fig.append(cap);
    bubble('her', [
      fig,
      para(lead),
      para(b.text),
      para(b.more),
      chips([
        chip('Show me the next badge', () => {
          const all = window.DS_BADGES || [];
          const i = all.findIndex((x) => x.id === b.id);
          const n = all[(i + 1) % all.length];
          if (n && window.DS_BADGE_SHOW) window.DS_BADGE_SHOW(n.id);
        }),
        chip('Back to chat', () => mode('chat')),
      ]),
    ]);
    say([lead, b.text, b.more]);
    q.focus();
  }
  window.SamStage = {
    open,
    close,
    present,
    train,
    brief,
    hush,
    // Says lines she was given (narrate.js): recorded clips, the speech engine, or nothing; her mute holds.
    speak: (texts, done) => say(texts, done),
    // One short recorded line, for when someone points at her in the headset.
    quip: () => say([pick(P.cocky.concat(P.treats), '')]),
  };
  $('stage-x').addEventListener('click', close);
  $('stage-tab-chat').addEventListener('click', () => mode('chat'));
  $('stage-tab-fc').addEventListener('click', () => {
    if (!wall.childElementCount) weather();
    else mode('forecast');
  });
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  $('stage-form').addEventListener('submit', (e) => {
    e.preventDefault();
    ask(q.value);
    q.value = '';
  });
  // Her round face at the bottom right opens the stage (a click on the face, or Enter or Space on it).
  const face = document.querySelector('#guide img[data-sam]');
  if (face) {
    face.setAttribute('role', 'button');
    face.setAttribute('tabindex', '0');
    face.setAttribute('aria-label', 'Talk to Samantha');
    face.title = 'Talk to Samantha';
    face.addEventListener('click', open);
    face.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  }
  // the tests reach these through the page
  window.SamStage.moon = moon;

  // Settings, Samantha talks to me: the weather switch shows whether her weather is on and turns it on or off.
  function wireWeatherSwitch() {
    const sw = document.getElementById('set-weather');
    if (!sw || !invoke) return;
    invoke('weather_set', { on: null })
      .then((on) => (sw.checked = !!on))
      .catch(() => {});
    sw.addEventListener('change', async () => {
      try {
        sw.checked = !!(await invoke('weather_set', { on: sw.checked }));
      } catch {
        sw.checked = !sw.checked;
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireWeatherSwitch);
  else wireWeatherSwitch();
})();

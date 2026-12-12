// THE HELPER ROBOT (Goliath, 2026-12-11: "a character that is a robot for robot related actions that comes in from
// time to time. Also, animate him."). He shows up when the app does something by itself (installs an update, restarts
// a service, scans, sets a project up), says one short line, and floats away. He also sits in the Updates card with a
// thumbs up when everything is current. Pictures only (ui/bot/*.webp); no network, no data. Reduced motion: no float,
// no slide, no blinking; he simply appears and goes.
(function () {
  'use strict';
  const POSES = ['idle', 'thumb', 'wave', 'wrench', 'cheer', 'scan'];
  const BLINKS = { idle: 'idle-blink', thumb: 'thumb-blink' };
  const ALT = { 'Thumbs up': 'thumb', Waving: 'wave', 'Holding a wrench': 'wrench', Cheering: 'cheer', 'Looking through a magnifying glass': 'scan', Floating: 'idle' };
  const altOf = (pose) => Object.keys(ALT).find((k) => ALT[k] === pose) || 'Floating';
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const src = (f) => 'bot/' + f + '.webp';
  // Load every frame once so a pose change never flashes.
  POSES.concat(Object.values(BLINKS)).forEach((f) => { const i = new Image(); i.src = src(f); });

  function figure(pose, size) {
    const wrap = document.createElement('span'); wrap.className = 'bot'; wrap.style.setProperty('--bot', size + 'px');
    const glow = document.createElement('span'); glow.className = 'bot__glow'; glow.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img'); img.className = 'bot__img'; img.width = size; img.height = size; img.alt = 'Helper robot: ' + altOf(pose).toLowerCase();
    img.src = src(pose); img.dataset.pose = pose;
    wrap.append(glow, img);
    return { wrap, img };
  }
  function setPose(img, pose) {
    if (!POSES.includes(pose)) pose = 'idle';
    img.dataset.pose = pose; img.src = src(pose); img.alt = 'Helper robot: ' + altOf(pose).toLowerCase();
    if (reduced()) return;
    img.classList.remove('bot__img--pop'); void img.offsetWidth; img.classList.add('bot__img--pop');
  }
  // A blink every 3 to 6 s on the poses that have one.
  function blinker(img) {
    let t = null;
    const next = () => {
      t = setTimeout(() => {
        const p = img.dataset.pose;
        if (BLINKS[p] && !reduced() && !document.hidden && img.isConnected) {
          img.src = src(BLINKS[p]);
          setTimeout(() => { if (img.dataset.pose === p) img.src = src(p); }, 140);
        }
        if (img.isConnected) next();
      }, 3000 + Math.random() * 3000);
    };
    next();
    return () => clearTimeout(t);
  }

  // The visit: one robot at a time, in the bottom right corner. "From time to time": a visit for the same kind of
  // thing waits 90 s after the last one; a finished install always gets one.
  const last = {};
  let visit = null; let queue = [];
  function come(pose, text, opts) {
    const o = opts || {};
    const kind = o.kind || pose;
    const now = Date.now();
    if (!o.always && last[kind] && now - last[kind] < 90000) return;
    last[kind] = now;
    if (visit) { queue.push([pose, text, o]); queue = queue.slice(-3); return; }
    const box = document.createElement('div'); box.className = 'botvisit'; box.setAttribute('role', 'status');
    const f = figure(o.from || 'wave', 96);
    const say = document.createElement('p'); say.className = 'botvisit__say'; say.textContent = text;
    const shut = document.createElement('button'); shut.type = 'button'; shut.className = 'botvisit__x'; shut.setAttribute('aria-label', 'Close'); shut.textContent = '×';
    box.append(f.wrap, say, shut);
    document.body.append(box);
    const stopBlink = blinker(f.img);
    const leave = () => {
      if (!box.isConnected) return;
      stopBlink(); clearTimeout(tPose); clearTimeout(tGo);
      if (reduced()) box.remove(); else { box.classList.add('botvisit--out'); setTimeout(() => box.remove(), 450); }
      visit = null;
      const n = queue.shift(); if (n) setTimeout(() => come(n[0], n[1], Object.assign({}, n[2], { always: true })), 600);
    };
    shut.addEventListener('click', leave);
    // He waves in, then strikes the pose for the job.
    const tPose = setTimeout(() => setPose(f.img, pose), reduced() ? 0 : 700);
    const tGo = setTimeout(leave, o.hold || 6500);
    visit = { leave };
  }

  // He lives in a spot of a card (the Updates card's "up to date" line): floats, blinks, and gives a fresh thumbs up
  // now and then.
  function sit(host, pose, size) {
    if (!host) return null;
    const old = host.querySelector(':scope > .bot'); if (old) old.remove();
    const f = figure(pose || 'thumb', size || 72);
    host.prepend(f.wrap);
    blinker(f.img);
    return f;
  }

  window.Bot = { POSES, come, sit, setPose };
})();

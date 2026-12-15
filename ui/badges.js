// SECURITY BADGES. Written once here; help.html's "Security badges" section carries the same words (a test in
// manifest.rs holds them equal), so Samantha reads the recorded clips, Ctrl K finds them and her answers quote them.
// Every line is true of this app as built; none names an internal detail beyond what the open source code already
// shows.
// Flow: draw puts the badges on the Security wall; a press shows the badge in Samantha's chat; search finds them by
// their words.
// Works with: ui/help.html (Security badges), ui/samstage.js (present), ui/app.js.
'use strict';
(() => {
  const B = [
    {
      id: 'sealed',
      title: 'Vault Sealed',
      tag: 'AES-256-GCM',
      hue: ['#8ff0e4', '#2fa8c8'],
      icon: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2',
      text: 'Your keys are sealed on this computer with AES-256-GCM, the same encryption web browsers use to keep connections private. Without your passphrase, the vault file is only noise.',
      more: "The vault is one file in the app's own data folder. Every save seals it again under a fresh random number, and its header, which holds the settings and the salt, is sealed in too, so a file someone has changed refuses to open rather than opening weaker. An open vault locks itself after 15 minutes without use, and your keys are wiped from memory when it does.",
    },
    {
      id: 'slow',
      title: 'Slow to Guess',
      tag: 'Argon2id',
      hue: ['#b9a3ff', '#7a5cff'],
      icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 3',
      text: 'Your passphrase is stretched with Argon2id, using 64 megabytes of memory for every try. That makes each guess slow and costly for anyone trying to break in.',
      more: "Argon2id is the passphrase stretching method in RFC 9106, the internet standard for it. DreamSuite uses that standard's second recommended setting: 64 megabytes, 3 passes and 4 lanes, with a fresh random salt for every vault. The memory each try needs is what slows down the graphics cards attackers use to guess in bulk.",
    },
    {
      id: 'twofactor',
      title: 'Two-Factor Guard',
      tag: '2FA every time',
      hue: ['#ffd68a', '#e8a23a'],
      icon: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM10 8h4M9 12h1M12 12h1M15 12h0M9 15h1M12 15h1',
      text: 'Opening the vault, changing a key and allowing an agent each need a fresh code from your authenticator app. No code works twice.',
      more: 'The codes are the standard 6 digit, 30 second codes any authenticator app makes, and the secret behind them is kept inside the vault. After 3 wrong tries, each new try waits longer, up to 5 minutes. If you lose your phone, a recovery code and your passphrase let you set up a new authenticator.',
    },
    {
      id: 'quick',
      title: 'Quick, Still Guarded',
      tag: 'Windows Hello',
      hue: ['#ff9ec4', '#e8689f'],
      icon: 'M12 4c-4 0-7 3-7 7v3M19 14v-3c0-4-3-7-7-7M9 11c0-2 1.3-3 3-3s3 1 3 3v5M12 12v8M9 15v4M15 18v2',
      text: 'Windows Hello makes opening the vault quicker, and the 2FA Auth Code is still asked every time.',
      more: "Windows Hello keeps its key in this computer's security chip where one is present, and only your face, finger or Windows PIN can use it. It unlocks the vault's own sealed key, so your passphrase is never stored, and the security chip, not the app, locks out wrong tries. It is the same method KeePassXC uses for its Windows Hello unlock.",
    },
    {
      id: 'keys',
      title: 'Keys Never Leave',
      tag: 'agents never see one',
      hue: ['#8ff0e4', '#3fd08a'],
      icon: 'M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1M17 11h.01',
      text: 'Your agents ask, and the app uses the key itself, for that one run. Anything shaped like a key is taken out of what goes back, so an agent never sees a key.',
      more: 'An agent can only pick an action from a fixed list, and it sends nothing else: no key, command, path, address or flag. You confirm each action in the window with a code, or approve that agent for 30 minutes. Every action is written to an audit log that is only ever added to, shown on Security, and three refusals in a row pause that agent until you resume it.',
    },
    {
      id: 'signed',
      title: 'Signed Updates Only',
      tag: 'owner signature',
      hue: ['#ffd68a', '#b9a3ff'],
      icon: 'M4 17c3-1 4-6 6-6s1 5 3 5 2-3 4-3 2 2 3 2M4 21h16',
      text: "The app, Amazing3D and the rules update only when the owner's signature and every file check out. An unsigned or changed update is refused.",
      more: "App updates carry a signature the app checks against the owner's public key, built into the app. Amazing3D and rules packages carry a signed list of every file's fingerprint: the signature is checked first, then every file must be on the list and match it, with nothing extra. The copy you had before is kept.",
    },
    {
      id: 'home',
      title: 'Stays Home',
      tag: 'this computer only',
      hue: ['#9a86f5', '#2fa8c8'],
      icon: 'M4 11l8-6 8 6v9H4zM10 20v-5h4v5',
      text: 'The Admin and the agent bridge listen on this computer only, never on your network.',
      more: "The Admin Console runs on this computer's own address, 127.0.0.1, on a free port, and no keys are passed to it. Agents reach the app through that same local address with a token the app makes fresh each time it starts. Nothing on your network or the internet can reach either one.",
    },
    {
      id: 'window',
      title: 'Sealed Window',
      tag: 'fixed commands',
      hue: ['#b9a3ff', '#e8689f'],
      icon: 'M3 5h18v14H3zM3 9h18M7 7h.01M10 7h.01M8 13l3 3 5-5',
      text: 'The window has no file, shell or network access of its own. It can only ask the app for a fixed list of commands, and none of them takes a path or a program from the page.',
      more: "The page you see is walled off from your system by the app's permission list. It has no file system, shell or network plugin, and it cannot open links on its own. A folder is always picked in the system's own folder dialog, never typed in by the page, and the Admin Console opens in a separate plain window with no permissions at all.",
    },
    {
      id: 'watch',
      title: 'Always Watching',
      tag: 'scanned every 6 hours',
      hue: ['#8ff0e4', '#9a86f5'],
      icon: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
      text: 'Every package the app is built from is checked against OSV, the public vulnerability database, every 6 hours. Only names and versions are sent.',
      more: 'There are three scans. The app checks its own files against their fingerprints, asks OSV, the open source vulnerability database run by Google, about every package version it is built from, and searches what your harness writes for anything that looks like a key. A finding names the file, the line and the kind of key, never the key itself.',
    },
    {
      id: 'heal',
      title: 'Self-Healing',
      tag: 'restarts with care',
      hue: ['#3fd08a', '#2fa8c8'],
      icon: 'M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10zM12 10v5M9.5 12.5h5',
      text: "If the Admin or Samantha's voice stops, the app starts it again, waiting a little longer each time. Your key vault is never repaired by the app, only reported.",
      more: 'A stopped service is started again after 1 second, then 2, then 4, and so on, up to 60 seconds. After five stops in ten minutes the app stops trying and tells you on Security, so a broken service never spins. Every stop and restart goes in a short health log, which never holds a key.',
    },
    {
      id: 'strict',
      title: 'Strict by Default',
      tag: 'never loosens itself',
      hue: ['#e86a7e', '#ffd68a'],
      icon: 'M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5zM8.5 12l2.4 2.4 4.6-4.8',
      text: 'The harness only ever makes a check stricter by itself. Loosening a check is always your call.',
      more: 'When your harness finds a flaky check, or a problem that slipped past a precheck, it can only make things stricter: a check that let a problem through runs in every precheck for 14 days, and a flaky check is cleared only after 10 clean passes on 3 versions of the code. It never skips, switches off or loosens a check. A change that loosens one is named before its label and needs your go-ahead and a second reviewer.',
    },
  ];
  window.DS_BADGES = B;
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, at) => {
    const e = document.createElementNS(NS, tag);
    Object.entries(at || {}).forEach(([k, v]) => e.setAttribute(k, v));
    return e;
  };
  // One medallion: a scalloped outer seal, a jewelled ring in the badge's two colours, the icon, and a ribbon with the
  // badge's name. Drawn here, so it stays sharp at any size and in VR.
  function medal(b, where) {
    const g = 'bg-' + (where || '') + b.id;
    const svg = sv('svg', { viewBox: '0 0 160 176', class: 'medal__art', 'aria-hidden': 'true' });
    const defs = sv('defs');
    const lin = sv('linearGradient', { id: g, x1: '0', y1: '0', x2: '1', y2: '1' });
    lin.append(
      sv('stop', { offset: '0', 'stop-color': b.hue[0] }),
      sv('stop', { offset: '1', 'stop-color': b.hue[1] }),
    );
    const rad = sv('radialGradient', { id: g + '-in', cx: '.4', cy: '.35', r: '.75' });
    rad.append(
      sv('stop', { offset: '0', 'stop-color': '#3a2a8a' }),
      sv('stop', { offset: '1', 'stop-color': '#140c38' }),
    );
    defs.append(lin, rad);
    svg.append(defs);
    // Scalloped seal: 24 bumps.
    let d = '';
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 ? 66 : 72;
      d += (i ? 'L' : 'M') + (80 + r * Math.cos(a)).toFixed(1) + ' ' + (78 + r * Math.sin(a)).toFixed(1);
    }
    svg.append(sv('path', { d: d + 'Z', fill: 'url(#' + g + ')', class: 'medal__seal' }));
    svg.append(
      sv('circle', {
        cx: 80,
        cy: 78,
        r: 56,
        fill: 'url(#' + g + '-in)',
        stroke: 'rgba(255,255,255,.55)',
        'stroke-width': 2,
      }),
    );
    svg.append(
      sv('circle', {
        cx: 80,
        cy: 78,
        r: 49,
        fill: 'none',
        stroke: 'url(#' + g + ')',
        'stroke-width': 1.5,
        'stroke-dasharray': '2 5',
      }),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      svg.append(
        sv('circle', {
          cx: (80 + 53 * Math.cos(a)).toFixed(1),
          cy: (78 + 53 * Math.sin(a)).toFixed(1),
          r: 2.2,
          fill: '#fff4d6',
          opacity: '.85',
        }),
      );
    }
    const ic = sv('g', {
      transform: 'translate(56 54) scale(2)',
      fill: 'none',
      stroke: 'url(#' + g + ')',
      'stroke-width': 1.7,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    ic.append(sv('path', { d: b.icon }));
    svg.append(ic);
    svg.append(
      sv('path', { d: 'M6 140 h14 v16 h-14 l6 -8z M154 140 h-14 v16 h14 l-6 -8z', fill: b.hue[1], opacity: '.7' }),
    );
    svg.append(
      sv('path', { d: 'M14 130 h132 l-6 13 l6 13 H14 l6 -13z', fill: 'url(#' + g + ')', class: 'medal__ribbon' }),
    );
    const t = sv('text', { x: 80, y: 147, 'text-anchor': 'middle', class: 'medal__name' });
    t.textContent = b.title.toUpperCase();
    if (b.title.length > 11) {
      t.setAttribute('textLength', String(Math.min(112, b.title.length * 7)));
      t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
    svg.append(t);
    svg.append(
      sv('path', {
        d: 'M40 40 Q80 16 120 40',
        stroke: 'rgba(255,255,255,.35)',
        'stroke-width': 3,
        fill: 'none',
        'stroke-linecap': 'round',
        class: 'medal__shine',
      }),
    );
    return svg;
  }
  // Pressing a badge: its words under the wall, and Samantha shows the badge in her chat and reads it all.
  function show(b, from) {
    const box = document.getElementById('badge-say');
    if (!box) return;
    box.hidden = false;
    box.replaceChildren();
    const h = document.createElement('strong');
    h.textContent = b.title;
    const p = document.createElement('p');
    p.textContent = b.text + ' ' + b.more;
    box.append(h, p);
    document.querySelectorAll('.medal').forEach((x) => x.setAttribute('aria-pressed', String(x === from)));
    if (window.SamStage && window.SamStage.present) window.SamStage.present(b);
  }
  // The badge drawn again for her chat, with gradient names of its own so it never leans on the wall's copy.
  let drawn = 0;
  window.DS_BADGE_ART = (id) => {
    const b = B.find((x) => x.id === id);
    return b ? medal(b, 'c' + drawn++ + '-') : null;
  };
  // ALWAYS ONE ROW, OR EVEN ROWS: as few rows as fit at a badge's smallest readable width, with the badges shared
  // evenly between them.
  const MIN_W = 96;
  const GAP = 10;
  // Picks the fewest even rows of badges that fit the wall.
  function fit() {
    const wall = document.getElementById('sec-badges');
    if (!wall || !wall.clientWidth) return;
    const per = Math.max(1, Math.floor((wall.clientWidth + GAP) / (MIN_W + GAP)));
    const rows = Math.ceil(B.length / per);
    wall.style.setProperty('--cols', String(Math.ceil(B.length / rows)));
  }
  // Draws every badge on the Security wall.
  function draw() {
    const wall = document.getElementById('sec-badges');
    if (!wall) return;
    wall.replaceChildren(
      ...B.map((b, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'medal';
        btn.dataset.badge = b.id;
        btn.setAttribute('aria-pressed', 'false');
        btn.style.setProperty('--i', i);
        btn.setAttribute('aria-label', b.title + ': ' + b.text + ' Press to hear Samantha explain it.');
        const tag = document.createElement('span');
        tag.className = 'medal__tag';
        tag.textContent = b.tag;
        btn.append(medal(b), tag);
        btn.addEventListener('click', () => show(b, btn));
        return btn;
      }),
    );
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(wall);
  }
  window.DS_BADGE_SHOW = (id) => {
    const b = B.find((x) => x.id === id);
    const btn = document.querySelector('.medal[data-badge="' + id + '"]');
    if (b) {
      if (btn) btn.scrollIntoView({ block: 'center' });
      show(b, btn);
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', draw);
  else draw();
})();

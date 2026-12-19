// Local appearance controls for Settings. The default palette is untouched until Apply.
// Flow: validate a constrained draft, preview, persist locally and notify other windows.
// Works with: theme.css, index.html, crew.js and robot.js.
(() => {
  'use strict';
  const $ = (id) => document.getElementById('theme-' + id);
  const roles = {
    captain: ['Captain', 'Orion'],
    coordinate: ['Coordinator', 'Pip'],
    interface: ['Interface director', 'Iris'],
    art: ['Art director', 'Chroma'],
    sound: ['Sound and music director', 'Lyric'],
    build: ['Build', 'Bolt'],
    test: ['Test', 'Scout'],
    review: ['Review', 'Aegis'],
    security: ['Security & compliance', 'Sentinel'],
    performance: ['Memory & processing', 'Pulse'],
    integrity: ['Sync & data integrity', 'Ledger'],
    accessibility: ['Section 508 & accessibility', 'Lumen'],
    help: ['Help and training', 'Echo'],
  };
  const colors = ['bg', 'panel', 'heading', 'accent'];
  const fonts = {
    Orbitron: 'Orbitron,system-ui',
    System: 'system-ui',
    Georgia: 'Georgia,serif',
    Monospace: 'monospace',
  };
  const presets = {
    Nebula: ['#0e0a2e', '#191444', '#e4daff', '#8ff0e4'],
    Lagoon: ['#051d29', '#0e3142', '#d2faff', '#76ebca'],
    Ember: ['#231324', '#351c30', '#ffdfbb', '#ffc18f'],
  };
  const storage = 'ds.appearance.v1';
  const hex = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const allowed = (name) =>
    typeof name === 'string' &&
    /^[\p{L}\p{N} .'-]{1,24}$/u.test(name) &&
    !/samantha/i.test(name.normalize('NFKC').replace(/[^a-z]/gi, ''));
  const fresh = () => ({
    ...Object.fromEntries(colors.map((k, i) => [k, presets.Nebula[i]])),
    font: 'Orbitron',
    members: {},
  });
  // Calculate contrast from linearized sRGB channel values.
  function light(value) {
    return value
      .slice(1)
      .match(/../g)
      .reduce((sum, v, i) => {
        const x = parseInt(v, 16) / 255;
        return sum + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
      }, 0);
  }
  // Preserve strong contrast with existing text, links and fixed status colors.
  function problem(d) {
    if (!colors.every((k) => hex(d[k])) || !Object.hasOwn(fonts, d.font)) return 'Check your colors and font.';
    if (!d.members || typeof d.members !== 'object') return 'Check the crew list.';
    for (const [id, m] of Object.entries(d.members)) {
      if (!Object.hasOwn(roles, id) || !m || (m.name !== undefined && !allowed(m.name)))
        return 'Use a different nickname. Samantha is reserved for the guide.';
      if (
        m.image !== undefined &&
        (typeof m.image !== 'string' ||
          m.image.length > 62000 ||
          !/^data:image\/webp;base64,UklGR[A-Za-z0-9+/=]+$/.test(m.image))
      )
        return 'Choose a smaller portrait.';
    }
    for (const surface of ['bg', 'panel']) {
      for (const ink of [d.heading, d.accent, '#c9c2ea', '#ff8fa3', '#b9a3ff', '#7be8b4']) {
        if ((light(ink) + 0.05) / (light(d[surface]) + 0.05) < 4.5)
          return (
            'Increase contrast. Darken the ' +
            (surface === 'bg' ? 'background' : 'panels') +
            ' or lighten the headings and accent.'
          );
      }
    }
    if (light(d.accent) < 0.37 || light(d.heading) < 0.37)
      return 'Lighten the headings or accent for the station backdrop.';
    return '';
  }
  // Read only supported preferences and fall back to stock settings on invalid data.
  function read() {
    try {
      const data = JSON.parse(localStorage.getItem(storage));
      if (data && !problem(data)) return data;
    } catch {
      /* Use built-in colors when local storage is unavailable. */
    }
    return null;
  }
  let active = read(),
    draft = structuredClone(active || fresh()),
    prior,
    serial = 0,
    busy = false;
  // Apply only known properties. Never evaluate user style text.
  function paint(node, d) {
    for (const k of colors) node.style.setProperty('--tb-' + k, d[k]);
    node.style.setProperty('--tb-font', fonts[d.font]);
  }
  // Notify crew surfaces only after the change has taken effect.
  function show() {
    const root = document.documentElement;
    root.classList.toggle('personalized', !!active);
    paint(root, active || fresh());
    document.dispatchEvent(new Event('ds-theme'));
  }
  // Display normalized portraits only on allowlisted crew positions.
  function portrait(node, id, member = active?.members?.[id]) {
    if (!Object.hasOwn(roles, id)) return;
    node.classList.toggle('tb-custom', !!member?.image);
    node.replaceChildren();
    if (member?.image) {
      const image = document.createElement('img');
      image.alt = '';
      image.src = member.image;
      node.append(image);
    }
  }
  window.DSTheme = Object.freeze({
    portrait,
    name: (id, original) => (Object.hasOwn(roles, id) ? active?.members[id]?.name || original : original),
  });
  show();
  if (!$('role')) return;
  const selected = () => $('role').value;
  const message = (t) => {
    $('note').textContent = t;
  };
  // Update the isolated sample without touching the rest of the page.
  function preview() {
    const why = problem(draft);
    $('apply').disabled = !!why || busy;
    $('suggest').disabled = busy;
    $('undo').disabled = prior === undefined;
    $('status').textContent =
      why || 'Palette check passed. Text contrast is at least 4.5 to 1 on both selected surfaces.';
    const id = selected(),
      member = draft.members[id];
    $('face').className = 'crew-sprite ' + id;
    portrait($('face'), id, member || {});
    $('job').textContent = roles[id][0];
    $('name').textContent = member?.name || roles[id][1];
    paint($('preview'), draft);
  }
  // Cancel unfinished decoding when changing roles or undoing.
  function refresh() {
    serial++;
    busy = false;
    for (const k of [...colors, 'font']) $(k).value = draft[k];
    $('nickname').value = draft.members[selected()]?.name || '';
    $('image').value = '';
    message('');
    preview();
  }
  // Persist one complete snapshot. Keep only one session undo.
  function save(value) {
    if (value && problem(value)) return;
    try {
      if (value) localStorage.setItem(storage, JSON.stringify(value));
      else localStorage.removeItem(storage);
    } catch {
      message('This device could not save the theme. Your previous theme is unchanged.');
      return;
    }
    prior = active;
    active = value;
    draft = structuredClone(value || fresh());
    refresh();
    show();
    message(value ? 'Personal theme applied.' : 'Original DreamSuite appearance restored.');
  }
  for (const [id, [title]] of Object.entries(roles)) $('role').add(new Option(title, id));
  for (const [label, values] of Object.entries(presets)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ghost';
    b.textContent = label;
    b.style.setProperty('--chip', values[3]);
    b.onclick = () => {
      colors.forEach((k, i) => {
        draft[k] = values[i];
      });
      refresh();
    };
    $('presets').append(b);
  }
  for (const k of [...colors, 'font'])
    $(k).oninput = () => {
      draft[k] = $(k).value;
      preview();
    };
  $('role').onchange = refresh;
  $('nickname').oninput = () => {
    const member = (draft.members[selected()] ??= {});
    const value = $('nickname').value.trim();
    if (value) member.name = value;
    else delete member.name;
    preview();
  };
  $('clear').onclick = () => {
    delete draft.members[selected()];
    refresh();
  };
  $('apply').onclick = () => save(draft);
  $('reset').onclick = () => save(null);
  $('undo').onclick = () => {
    if (prior !== undefined) save(prior);
  };
  window.addEventListener('storage', (event) => {
    if (event.key !== storage && event.key !== null) return;
    prior = undefined;
    active = read();
    draft = structuredClone(active || fresh());
    refresh();
    show();
    message('Appearance updated in another window.');
  });
  // Reject oversized headers before decoding. Redraw only pixels into a small static portrait.
  $('image').onchange = async () => {
    const file = $('image').files[0],
      id = selected(),
      ticket = ++serial;
    if (!file) return;
    busy = true;
    preview();
    let bitmap;
    try {
      if (file.size > 2097152) throw Error();
      const header = new DataView(await file.slice(0, 24).arrayBuffer());
      if (
        header.getUint32(0) !== 0x89504e47 ||
        header.getUint32(4) !== 0x0d0a1a0a ||
        header.getUint32(12) !== 0x49484452 ||
        header.getUint32(16) > 2048 ||
        header.getUint32(20) > 2048
      )
        throw Error();
      bitmap = await createImageBitmap(file);
      if (ticket !== serial) return;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 160;
      const side = Math.min(bitmap.width, bitmap.height);
      canvas
        .getContext('2d')
        .drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 160, 160);
      const member = (draft.members[id] ??= {});
      member.image = canvas.toDataURL('image/webp', 0.88);
      message('Portrait ready. Check the crop before applying.');
    } catch {
      if (ticket === serial) message('Choose a valid PNG within the size limits.');
    } finally {
      bitmap?.close();
      if (ticket === serial) {
        busy = false;
        preview();
      }
    }
  };
  // Accept only known color properties regardless of where a suggestion came from.
  function suggestion(raw) {
    const obj = JSON.parse(raw);
    if (!Object.keys(obj).length || !Object.keys(obj).every((k) => colors.includes(k) && hex(obj[k]))) throw Error();
    return obj;
  }
  // Never download a model, send data over the network or silently save a result.
  $('suggest').onclick = async () => {
    const idea = $('idea').value.trim();
    if (!idea) return message('Describe the colors you would like first.');
    const ticket = ++serial;
    const before = JSON.stringify(draft);
    $('suggest').disabled = true;
    message('Preparing a preview on this device...');
    let ai, proposal;
    try {
      const model = window.LanguageModel;
      if (model && (await model.availability()) === 'available') {
        ai = await model.create();
        const result = await ai.prompt(
          'Return only JSON with keys bg, panel, heading, accent and six-digit #RRGGBB values. Use dark backgrounds and light text. Style request: ' +
            JSON.stringify(idea),
          { signal: AbortSignal.timeout(12000) },
        );
        proposal = suggestion(result);
        if (problem({ ...draft, ...proposal })) proposal = null;
      }
    } catch {
      proposal = null;
    } finally {
      ai?.destroy();
      $('suggest').disabled = false;
    }
    if (ticket !== serial) return;
    if (before !== JSON.stringify(draft) || idea !== $('idea').value.trim())
      return message('Your draft changed. Ask again for the latest version.');
    const values = /ocean|lagoon|sea|blue/i.test(idea)
      ? presets.Lagoon
      : /sunset|ember|warm/i.test(idea)
        ? presets.Ember
        : /violet|nebula|purple/i.test(idea)
          ? presets.Nebula
          : null;
    const fallback = values ? Object.fromEntries(colors.map((k, i) => [k, values[i]])) : {};
    for (const [word, tint] of Object.entries({ gold: '#ffdb87', mint: '#96ffcf', rose: '#ffb1d5', ice: '#c3f4ff' })) {
      if (idea.toLowerCase().includes(word)) fallback.accent = tint;
    }
    if (!proposal && !Object.keys(fallback).length)
      return message('Try one of the listed colors or copy your brief to your chosen AI.');
    Object.assign(draft, proposal || fallback);
    refresh();
    message(proposal ? 'Local AI preview ready.' : 'Built-in preview ready. Apply to keep these colors.');
  };
  $('copy').onclick = async () => {
    const palette = Object.fromEntries(colors.map((k) => [k, draft[k]]));
    try {
      await navigator.clipboard.writeText(
        '/art Suggest a dark, accessible palette. Return only JSON with these four hex colors, no extra keys. Keep headings and accent light, both backgrounds dark. Starting colors ' +
          JSON.stringify(palette) +
          ' Direction: ' +
          $('idea').value,
      );
      message('Brief copied. Paste it into your chosen AI.');
    } catch {
      message('Clipboard unavailable. Ask for bg, panel, heading and accent as six-digit hex colors in JSON.');
    }
  };
  $('import').onclick = () => {
    try {
      const obj = suggestion($('reply').value);
      Object.assign(draft, obj);
      refresh();
      message('Suggestion previewed. Apply only if you like it.');
    } catch {
      message('Use a JSON object with only bg, panel, heading or accent and six-digit hex colors.');
    }
  };
  refresh();
})();

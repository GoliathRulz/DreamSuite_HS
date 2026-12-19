// Private Mission art and separate enterprise reuse decisions.
// Flow: select scope, check files locally, transfer blocks, verify and review.
// Works with: missions.html, shell.js and art.mjs.
(function () {
  const S = window.Suite,
    el = (id) => document.getElementById('art-' + id);
  const unit = 192 * 1024;
  const call = (action, data = {}) => S.invoke('web_art', { action, mission: el('mission').value, ...data });
  const say = (t) => {
    el('status').textContent = t;
  };
  const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
  const hash = async (file) => hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  let config,
    offset = 0,
    busy = false;
  // Compare coarse color patterns before uploading an image.
  async function sample(file) {
    const image = await createImageBitmap(file, { resizeWidth: 8, resizeHeight: 8 });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    image.close();
    const pixels = ctx.getImageData(0, 0, 8, 8).data;
    if (!pixels.some((x, i) => i % 4 === 3 && x > 0)) throw Error('Blank image. Check the original.');
    return hex(pixels);
  }
  // Verify embedded-only GLB resources before a file leaves the computer.
  async function model(file) {
    const head = new DataView(await file.slice(0, 20).arrayBuffer());
    if (
      head.getUint32(0, true) !== 0x46546c67 ||
      head.getUint32(4, true) !== 2 ||
      head.getUint32(8, true) !== file.size ||
      head.getUint32(16, true) !== 0x4e4f534a
    )
      throw Error('Expected a GLB version 2.');
    const size = head.getUint32(12, true);
    if (size > 8 * 1024 * 1024) throw Error('Model metadata is too large.');
    const meta = JSON.parse(await file.slice(20, 20 + size).text());
    if (!meta.meshes?.length || [...(meta.buffers || []), ...(meta.images || [])].some((x) => x.uri))
      throw Error('Use a self-contained mesh without external resources.');
  }
  // Prevent a Mission change while requests are in flight.
  async function run(fn) {
    if (busy) return;
    busy = true;
    el('mission').disabled = true;
    try {
      await fn();
    } catch (e) {
      say(String(e));
    } finally {
      busy = false;
      el('mission').disabled = false;
      el('code').value = '';
    }
  }
  // Check embedded metadata locally before sending even a fingerprint.
  async function privacy(file) {
    const decoder = new TextDecoder('windows-1252');
    for (let offset = 0; offset < file.size; offset += unit) {
      const raw = decoder.decode(await file.slice(Math.max(0, offset - 32), offset + unit).arrayBuffer());
      if (
        raw.includes('Exif\x00\x00') ||
        /EXIF|eXIf|iTXt|zTXt|tEXt|XMP |xmpmeta|Photoshop 3\.0|GPSLatitude|GPSLongitude/.test(raw)
      )
        throw Error('Embedded metadata found. Export a clean copy and try again.');
    }
  }
  // Upload only files explicitly selected for this production Mission.
  async function submit() {
    if (!el('ready').checked) throw Error('Confirm this is production work first.');
    const parts = {},
      files = {};
    for (const part of el('variants').hidden ? ['original'] : ['original', 'pc', 'phone']) {
      const file = el(part).files[0];
      if (!file || file.size > 128 * 1024 * 1024) throw Error('Select each required file up to 128 MB.');
      const ext = file.name
        .split('.')
        .pop()
        .toLowerCase()
        .replace(/^jpeg$/, 'jpg');
      if (!['png', 'jpg', 'webp', 'glb'].includes(ext)) throw Error('Unsupported file type.');
      await privacy(file);
      if (ext === 'glb') await model(file);
      parts[part] = { size: file.size, hash: await hash(file), ext };
      files[part] = file;
    }
    const preview = parts.original.ext === 'glb' ? '' : await sample(files.original);
    say('Comparing this asset with the private catalog...');
    const { id } = await call('create', {
      name: el('name').value.trim(),
      rights: el('rights').value.trim(),
      production: true,
      parts,
      preview,
      code: el('code').value,
    });
    el('code').value = '';
    for (const [part, file] of Object.entries(files)) {
      for (let seq = 0; seq * unit < file.size; seq++) {
        say('Saving ' + part + ' ' + Math.floor((100 * seq * unit) / file.size) + '%');
        const b = new Uint8Array(await file.slice(seq * unit, (seq + 1) * unit).arrayBuffer());
        let raw = '';
        for (let i = 0; i < b.length; i += 8192) raw += String.fromCharCode(...b.subarray(i, i + 8192));
        await call('write', { id, part, seq, data: btoa(raw) });
      }
    }
    const result = await call('finish', { id });
    clear();
    offset = 0;
    el('filter').value = '';
    el('search').value = '';
    await list();
    say(result.state === 'review' ? 'Saved to the asset review queue.' : 'Saved to the Mission library.');
  }
  // Never place untrusted files into the Admin document.
  async function retrieve(r, part) {
    const meta = r.parts[part],
      blocks = [];
    for (let seq = 0; seq * unit < meta.size; seq++) {
      say('Retrieving ' + part + ' ' + Math.floor((100 * seq * unit) / meta.size) + '%');
      const { data } = await call('read', { id: r.id, part, seq });
      blocks.push(Uint8Array.from(atob(data), (x) => x.charCodeAt(0)));
    }
    const file = new Blob(blocks, { type: 'application/octet-stream' });
    if (file.size !== meta.size || (await hash(file)) !== meta.hash)
      throw Error('Integrity check failed. Download stopped.');
    if (meta.ext === 'glb') await model(file);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = r.name.replace(/[^a-z0-9_-]/gi, '-') + (part === 'original' ? '' : '.' + part) + '.' + meta.ext;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 20000);
    say('Download verified. Check usage rights before importing.');
  }
  // Render only text and controlled download actions.
  function card(r) {
    const box = document.createElement('article');
    box.className = 'card';
    const add = (tag, text) => {
      const x = document.createElement(tag);
      x.textContent = text;
      box.append(x);
      return x;
    };
    add('h3', r.name);
    add('p', { review: 'Awaiting review', shared: 'Enterprise', accepted: 'Mission only' }[r.state] + ' · ' + r.reason);
    add('p', r.rights);
    for (const part of Object.keys(r.parts))
      add('button', 'Download ' + part).onclick = () => run(() => retrieve(r, part));
    if (config.admin && r.own)
      for (const action of ['accept', 'share', 'withdraw']) {
        if ((action === 'accept' && r.state !== 'review') || (action === 'share' && r.state === 'shared')) continue;
        const label = {
          accept: 'Accept for this Mission',
          share: 'Approve enterprise reuse',
          withdraw: 'Withdraw from library',
        }[action];
        add('button', label).onclick = () =>
          run(async () => {
            if (!confirm(label + ' · ' + r.name + '? Confirm rights and quality first.')) return;
            await call(action, { id: r.id, digest: r.digest, code: el('code').value });
            await list();
          });
      }
    return box;
  }
  // Limit each view to a single searchable page.
  async function list() {
    el('results').replaceChildren();
    const space = config.spaces.find((x) => x.id === el('mission').value);
    el('browser').hidden = space.automatic === null;
    el('auto').checked = !!space.automatic;
    if (el('browser').hidden) return say('Confirm that this Mission is in production before enabling storage.');
    const rows = await call('list', { offset, search: el('search').value, state: el('filter').value });
    el('results').replaceChildren(...rows.map(card));
    el('back').hidden = !offset;
    el('more').hidden = rows.length < 60;
    say(rows.length ? rows.length + ' assets on this page.' : 'No matching assets.');
  }
  // Clear selected files and approval inputs between Missions.
  function clear() {
    for (const key of ['name', 'rights', 'original', 'pc', 'phone', 'code']) el(key).value = '';
    el('ready').checked = false;
    el('variants').hidden = true;
  }
  // Open no files and send no asset details at page load.
  async function open() {
    config = await call('spaces');
    if (!config.spaces.length) return;
    el('panel').hidden = false;
    el('settings').hidden = !config.admin;
    el('ai').textContent = config.ai
      ? 'Local model compares names. Similar images and all models need review.'
      : 'Local AI is off. New submissions require manual review.';
    el('send').disabled = !config.scanner;
    if (!config.scanner)
      el('ai').textContent += ' Submissions paused. Ask your administrator to configure the malware scanner.';
    const old = el('mission').value;
    el('mission').replaceChildren(...config.spaces.map((x) => new Option(x.name, x.id)));
    if (config.spaces.some((x) => x.id === old)) el('mission').value = old;
    await list();
  }
  el('enable').onclick = () =>
    run(async () => {
      if (
        !confirm(
          'Production Mission only. Exclude prototypes and experiments. Enable private storage for ' +
            el('mission').selectedOptions[0].text +
            '?',
        )
      )
        return;
      await call('enable', { automatic: el('auto').checked, code: el('code').value, production: true });
      await open();
    });
  el('mission').onchange = () => {
    clear();
    offset = 0;
    run(list);
  };
  el('original').onchange = () => {
    el('variants').hidden = !/\.glb$/i.test(el('original').files[0]?.name || '');
  };
  el('send').onclick = () => run(submit);
  el('find').onclick = el('filter').onchange = () => {
    offset = 0;
    run(list);
  };
  el('back').onclick = () => {
    offset = Math.max(0, offset - 60);
    run(list);
  };
  el('more').onclick = () => {
    offset += 60;
    run(list);
  };
  S.who
    .then((me) => {
      if (me && ['owner', 'admin', 'power', 'lead'].includes(me.role)) return run(open);
    })
    .catch(() => {});
})();

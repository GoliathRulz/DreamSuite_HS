// Flow: Exercise parts behavior with controlled cases and report each assertion.
// Works with: ../console/auth.mjs, ../amazing3d/desk.mjs, ../admin/server.mjs.
// harness/selftest/parts.mjs - the parts the one package brings beside the line: Amazing3D's rules desk and art audit,
// its self-run loop's pure parts (no Chrome here: the loop's whole run is proved where the kit is made), and the
// Admin's Reactor and Amazing3D tiles (shut to a stranger, the owner's view, an audit's verdict, nothing kept).
// Called by run.mjs.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import * as A from '../console/auth.mjs';
import * as desk from '../amazing3d/desk.mjs';
import { createAdmin } from '../admin/server.mjs';
import { STUDIO_CSP } from '../admin/amazing3d-studio.mjs';
import { readNativeGlb, writeNativeGlb } from '../amazing3d/project.mjs';
import { fitOutline, worldBox } from '../amazing3d/selfrun-fit.mjs';
import * as SR from '../amazing3d/selfrun.mjs';
import * as REP from '../amazing3d/selfrun-report.mjs';
import * as CUE from '../amazing3d/cues-data.js';
import * as PLAY from '../amazing3d/cues.js';

/** A plain upright tube (rings of points, one triangle list) as GLB bytes: a model the fit can reshape. */
function tube(rings = 24, sides = 12) {
  const pos = [], idx = [];
  for (let r = 0; r < rings; r++) for (let s = 0; s < sides; s++) { const a = (s / sides) * Math.PI * 2; pos.push(Math.cos(a) * 0.2, r / (rings - 1), Math.sin(a) * 0.2); }
  for (let r = 0; r < rings - 1; r++) for (let s = 0; s < sides; s++) { const a = r * sides + s, b = r * sides + (s + 1) % sides; idx.push(a, a + sides, b, b, a + sides, b + sides); }
  const p = new Float32Array(pos), i = new Uint16Array(idx);
  const bin = new Uint8Array(p.byteLength + i.byteLength);
  bin.set(new Uint8Array(p.buffer), 0); bin.set(new Uint8Array(i.buffer), p.byteLength);
  const min = [-0.2, 0, -0.2], max = [0.2, 1, 0.2];
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max }, { bufferView: 1, componentType: 5123, count: idx.length, type: 'SCALAR' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: p.byteLength }, { buffer: 0, byteOffset: p.byteLength, byteLength: i.byteLength }], buffers: [{ byteLength: bin.length }] };
  return writeNativeGlb(json, bin);
}

// Exercise parts behavior against controlled fixture data.
export async function partsSelftest(check, temp) {
  console.log('\nAmazing3D and the Reactor');
  const n = desk.load().count;
  check('the rules desk holds its rules and finds by words and kind', n > 500 && desk.find('arm shoulder', { kind: 'character' }).length > 0 && desk.find('zzzz-no-such-word').length === 0);
  const first = desk.load().rows[0];
  check('  one rule by its id, and the checklist', desk.rule(first.id).id === first.id && desk.checklist().steps.length > 0);
  const v = desk.audit('{}');
  check('an empty audit is failed by the art audit, with the reasons', v.ok && v.result.ok === false && v.result.fails.length > 0);
  check('  an audit that is not JSON, or over 128 KB, is refused before it is read', desk.audit('nope').reason === 'not-json' && desk.audit('x'.repeat(desk.AUDIT_MAX_BYTES + 1)).reason === 'too-big');
  const src = desk.source();
  check('the engine is the one source.json pins', /^[0-9a-f]{64}$/.test(src.engine.sha256) && fs.statSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'amazing3d', 'engine', 'amazing3d.min.js')).size > 100000);

  // the self-run loop (harness/amazing3d/SELF-RUN.md): five attempts, the fit, the learned book, its own small server
  const glb = readNativeGlb(tube());
  const box = worldBox(glb);
  check('the self-run loop: five attempts at most, the fit stage\'s bar 0.94, and the native GLB reads back what it wrote', SR.MAX_ATTEMPTS === 5 && SR.STAGES.fit.bar === 0.94 && Math.abs(box.max[1] - 1) < 1e-6 && Math.abs(box.max[0] - 0.2) < 1e-6 && Buffer.compare(Buffer.from(writeNativeGlb(glb.json, glb.bin)), Buffer.from(tube())) === 0);
  const flat = Array(48).fill(0.4), zero = Array(48).fill(0);
  const wide = fitOutline(glb, { world: box, views: { front: { model: { widths: flat, centres: zero }, art: { widths: flat.map((w) => w * 1.2), centres: zero } } } }, { gain: 1, smooth: 0 });
  const wb = worldBox({ json: wide.json, bin: wide.bin });
  check('  the outline fit widens a model toward wider art, and leaves its height and depth alone', wb.max[0] > 0.23 && wb.max[0] < 0.25 && Math.abs(wb.max[1] - 1) < 1e-6 && Math.abs(wb.max[2] - 0.2) < 1e-6, JSON.stringify(wb));
  const fails = SR.STAGES.fit.pass({ views: { front: { iou: 0.95 }, side: { iou: 0.9 } } });
  check('  a view under the bar is named, a view over it is not', fails.length === 1 && /^side outline 0\.900 < 0\.94$/.test(fails[0]), fails.join('; '));
  const set = { gain: 0.9, smooth: 1 };
  const once = [{ stage: 'fit', family: 'biped', piece: 'x', settings: set }, { stage: 'fit', family: 'biped', piece: 'x', settings: set }];
  const twice = once.concat([{ stage: 'fit', family: 'biped', piece: 'y', settings: { smooth: 1, gain: 0.9 } }, { stage: 'fit', family: 'biped', piece: 'z', settings: { gain: 1, smooth: 0 } }]);
  const order = SR.learnedOrder(twice, 'fit', 'biped');
  check('  the learned book: one model twice stays quarantined, two models promote a setting to go first, and a family learns only its own',
    SR.learnedOrder(once, 'fit', 'biped')[0].learned === 'quarantined' && order[0].learned === 'promoted' && order[0].gain === 0.9 && order[1].learned === 'quarantined' && SR.learnedOrder(twice, 'fit', 'quadruped').length === 0);
  let refused = '';
  try { await SR.selfRun({ piece: '../out', model: 'x', art: { front: 'y' } }); } catch (err) { refused = err.message; }
  check('  a piece id that could climb out of its work folder is refused before anything starts', /plain id/.test(refused), refused);
  const srv = await SR.startServer();
  try {
    const got = await Promise.all(['/measure.html', '/measure.js', '/engine/amazing3d.min.js', '/selfrun.mjs', '/../package.json'].map((p) => fetch(srv.url + p).then((x) => x.status)));
    check('  its server, on 127.0.0.1 only, serves the measure page, its script and the engine, and nothing else', /^http:\/\/127\.0\.0\.1:\d+$/.test(srv.url) && got.join() === '200,200,200,404,404', got.join());
  } finally { await srv.close(); }

  // the loop's performance dashboard: one pass in two tries and one hand-off after five, from the loop's own ledgers
  const work = path.join(temp, 'selfrun-work');
  const ledger = (piece, lines) => { fs.mkdirSync(path.join(work, piece, 'fit'), { recursive: true }); fs.writeFileSync(path.join(work, piece, 'fit', 'ledger.jsonl'), lines.map((l) => JSON.stringify(Object.assign({ at: '2026-12-08T10:00:00Z' }, l))).join('\n') + '\n'); };
  const tries = (n) => Array.from({ length: n }, (_, i) => ({ event: 'attempt', attempt: i + 1, counted: true, ms: 2000, scores: { front: 0.9 } }));
  ledger('a', [{ event: 'source', source: 's1', family: 'biped', art: { front: 'f.png' } }, { event: 'start', scores: { front: 0.8 } }, ...tries(2), { event: 'pass', attempts: 2 }]);
  ledger('b', [{ event: 'source', source: 's2', family: 'biped', art: { front: 'f.png' } }, { event: 'start', scores: { front: 0.5 } }, ...tries(5), { event: 'escalate', attempts: 5, reason: '5 measured attempts did not reach the bar' }]);
  const rep = REP.reportOf(REP.readRuns(work), { now: Date.parse('2026-12-09T00:00:00Z') });
  const page = REP.htmlOf(rep);
  check('the self-run dashboard reads the ledgers: two runs, half passed, two tries to pass, one handed on; its page runs no script',
    rep.all.runs === 2 && rep.all.passed === 1 && rep.all.handedOff === 1 && rep.all.passRate === 50 && rep.all.attemptsToPass.average === 2 && !/<script/i.test(page) && !/https?:\/\//.test(page), JSON.stringify(rep.all));

  // sound and effects (harness/amazing3d/SOUND-AND-FX.md): the cue book and its player
  const cue = { format: CUE.FORMAT, id: 'hound', attack: 'pounce', power: 'roar', tone: 'fire' };
  const dflt = CUE.cuesForClip(cue, 'attack');
  check('the cue book: a file of kinds alone is sound, its attack takes its kind\'s beats, and its cue file sits beside the model',
    CUE.faults(cue).length === 0 && dflt.length > 0 && dflt.every((c) => c.at >= 0 && c.at <= 1) && CUE.cuePathFor('/models/hound.phone.glb?v=2') === '/models/hound.cues.json');
  const bad = CUE.faults(Object.assign({}, cue, { clips: { attack: [{ at: 2, sound: 'no-such-sound' }] } }));
  check('  a beat outside 0 to 1 and a sound that does not exist are each named', bad.length === 2, bad.join('; '));
  const fxEngine = await PLAY.engine();
  check('  the sound and effects engine loads beside amazing3d.js, with its sound and particle parts', !!fxEngine && typeof fxEngine.Howler === 'object' && typeof fxEngine.zzfx === 'function' && !!fxEngine.Quarks);
  await import('../amazing3d/glb-bitmaps.js');
  const bm = globalThis.AMAZING3D_GLB_BITMAPS;
  check('  the picture decoder takes the WebP picture first, then the plain one', !!bm && bm.NAME === 'EXT_texture_webp' && bm.sources({ source: 1, extensions: { EXT_texture_webp: { source: 2 } } }).join() === '2,1');

  const root = path.join(temp, 'parts-repo');
  fs.mkdirSync(path.join(root, 'harness'), { recursive: true });
  const seed = JSON.parse(fs.readFileSync(new URL('../templates/reactor-seed.json', import.meta.url), 'utf8'));
  fs.writeFileSync(path.join(root, 'harness', 'reactor.json'), JSON.stringify(seed));
  const dir = path.join(temp, 'parts-book');
  fs.mkdirSync(dir, { recursive: true });
  let clock = Date.parse('2026-12-02T12:00:00Z');
  let setupCode = '';
  let app = null;
  const server = http.createServer((qq, rr) => app.handle(qq, rr));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  app = createAdmin({ dir, root, project: 'Parts', now: () => clock, log: () => {}, onSetupCode: (x) => { setupCode = x; }, ticks: false });
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: Object.assign({}, cookie ? { Cookie: cookie } : {}, body !== undefined ? { 'Content-Type': 'application/json', 'X-Harness-Console': '1' } : {}), body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const text = await res.text(); let json = {}; try { json = JSON.parse(text); } catch (err) { json = {}; }
    return { status: res.status, json, text };
  };
  try {
    check('the Reactor and Amazing3D tiles are shut to a stranger', (await call('GET', '/api/admin/reactor')).status === 401 && (await call('GET', '/api/admin/amazing3d')).status === 401 && (await call('POST', '/api/admin/amazing3d/audit', { audit: {} })).status === 401);
    let r = await call('POST', '/api/setup/start', { setup: setupCode, name: 'owner', password: 'a good long passphrase' });
    await call('POST', '/api/setup/finish', { setup: setupCode, code: A.codeAt(r.json.secret, Math.floor(clock / 30000)) });
    r = await call('GET', '/api/admin/reactor');
    check('  the owner reads the tables: the seed is sound, its driving statement and its rows shown', r.status === 200 && r.json.found && r.json.problems.length === 0 && r.json.drive.length > 0 && r.json.tables.some((t) => t.rows.length > 0));
    r = await call('GET', '/api/admin/amazing3d?q=arm%20shoulder&kind=character');
    check('  the owner searches the rules by words and kind', r.status === 200 && r.json.count === n && r.json.hits.length > 0 && r.json.lists.kinds.includes('character'));
    r = await call('GET', '/api/admin/amazing3d?kind=not-a-kind');
    check('  a kind the desk does not know is ignored, never passed on', r.status === 200 && r.json.hits.length > 0);
    r = await call('POST', '/api/admin/amazing3d/audit', { audit: {} });
    check('  an audit gets the art audit\'s verdict, and nothing is kept', r.status === 200 && r.json.result.ok === false && !fs.readdirSync(dir).some((f) => /audit-|amazing3d/.test(f) && !/^audit$/.test(f)));
    r = await call('POST', '/api/admin/amazing3d/audit', JSON.stringify({ audit: 'x'.repeat(desk.AUDIT_MAX_BYTES + 10) }));
    check('  one over 128 KB is refused', r.status === 413);
    const pages = await Promise.all(['/reactor.html', '/amazing3d.html'].map((p) => fetch(base + p).then((x) => x.text().then((t) => x.status === 200 && t.includes('data-tile="' + p.slice(1, -5) + '"')))));
    check('  both pages are served', pages.every(Boolean));
    // the studio (kit 2.0.0, harness/amazing3d/HOW-TO-ADD.md): its code is public, the project's models are not
    const stranger = (u, o) => fetch(base + u, Object.assign({ redirect: 'manual' }, o || {}));
    let s = await stranger('/amazing3d/');
    const page = await s.text();
    check('the studio page is served with its own strict policy and none of the kit author\'s names', s.status === 200 && /<title>Amazing3D<\/title>/.test(page) && s.headers.get('content-security-policy') === STUDIO_CSP && !/\/admin\/amazing3d|keep\.js|q-rework|aishare/i.test(page));
    check('  /amazing3d sends the browser to /amazing3d/', (await stranger('/amazing3d')).status === 302);
    const code = await Promise.all(['/amazing3d/studio/amazing3d.js', '/amazing3d/studio/picture.js', '/amazing3d/studio/help-pack.js', '/amazing3d/help/avalon.js', '/amazing3d/engine/amazing3d.min.js'].map((u) => stranger(u).then((x) => x.status)));
    check('  its code is served to the page', code.every((x) => x === 200));
    const outside = await Promise.all(['/amazing3d/desk.mjs', '/amazing3d/studio/..%2F..%2Fadmin%2Fserver.mjs', '/amazing3d/rules.json', '/amazing3d/source.json'].map((u) => stranger(u).then((x) => x.status)));
    check('  nothing beside its code is served (the desk, the rules file, an escape)', outside.every((x) => x === 404));
    check('  POST is refused', (await stranger('/amazing3d/library.json', { method: 'POST' })).status === 405);
    check('  the library is shut to a stranger', (await stranger('/amazing3d/library.json')).status === 401);
    r = await call('GET', '/amazing3d/library.json');
    check('  the owner gets an empty library of version 1 before the project has one', r.status === 200 && r.json.version === 1 && r.json.items.length === 0 && r.json.categories.length > 0);
    fs.mkdirSync(path.join(root, 'assets', 'models', 'goose'), { recursive: true });
    fs.writeFileSync(path.join(root, 'assets', 'models', 'library.json'), JSON.stringify({ version: 1, categories: [{ id: 'characters', name: 'Characters' }], items: [] }));
    fs.writeFileSync(path.join(root, 'assets', 'models', 'goose', 'goose.glb'), 'glTF');
    r = await call('GET', '/amazing3d/library.json');
    check('  then the project\'s own library', r.status === 200 && r.json.categories.length === 1);
    check('  a model file goes to the owner, never to a stranger', (await call('GET', '/assets/models/goose/goose.glb')).text === 'glTF' && (await stranger('/assets/models/goose/goose.glb')).status === 401);
    const esc = await Promise.all(['/assets/models/goose/..%2F..%2F..%2Fharness%2Freactor.json', '/assets/models/goose/../library.json', '/assets/models/goose/goose.mjs'].map((u) => call('GET', u).then((x) => x.status)));
    check('  a model path never leaves assets/models/ or serves code', esc.every((x) => x === 404));
    const helpDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'amazing3d', 'help');
    const offline = fs.readdirSync(helpDir).filter((f) => f.endsWith('.js')).every((f) => !/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|api[-_]?key/i.test(fs.readFileSync(path.join(helpDir, f), 'utf8')));
    check('  the help chat (Avalon) has no network and no key', offline);
    fs.rmSync(path.join(root, 'harness', 'reactor.json'));
    r = await call('GET', '/api/admin/reactor');
    check('  with no tables yet, the Reactor tile says how to start them', r.status === 200 && !r.json.found && /init/.test(r.json.problems[0]));
    clock += 30000;
  } finally {
    await app.flush();
    await new Promise((r) => server.close(r));
  }
}

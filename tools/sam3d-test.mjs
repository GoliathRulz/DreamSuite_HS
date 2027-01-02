// sam3d-test.mjs - Samantha in the headset, played in the kit's stand-in Meta Quest 3 (kit/vr/headset.js): opens the
//   app's own window page under the app's own content policy, draws the Logic map, presses Enter VR and checks that she
//   comes, speaks, moves her lips, answers when pointed at, goes when the session ends and leaves no GPU memory
//   behind. Then a second character on the same parts, the names of the face shapes, the shared voice and the clean-up
//   are checked in the same page. It proves the parts are wired right, never how a real headset shows her or how fast
//   it runs.
//
//   node tools/sam3d-test.mjs [--browser msedge] [--shots <folder>]
//
// Flow: serve ui/ from a made-up address with the policy from tauri.conf.json, mock the Tauri bridge with a small run,
//   enter VR, read the page, print every fault and exit 1 on any, 0 when clean.
// Works with: package.json (npm test), ui/space.js, ui/sam3d.js, ui/character.js, ui/samstage.js, ui/avatar.js,
//   kit/vr/headset.js.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { logicView } from '../kit/admin/logicmap.mjs';

const ROOT = path.resolve(import.meta.dirname, '..'); // the repository
const UI = path.join(ROOT, 'ui'); // the app's pages
const ORIGIN = 'http://app.local'; // a made-up address only this browser answers
const WAIT = 60000; // the longest she may take to come on a slow machine with no GPU
// The file types served from ui/, by their ending.
const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
};
// The content policy the app's window runs under, read from its own settings.
const POLICY = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8')).app.security.csp;
const HEADSET = fs.readFileSync(path.join(ROOT, 'kit/vr/headset.js'), 'utf8'); // the stand-in headset

const faults = [];
// Records a fault when something is not as it should be.
const must = (good, what) => {
  console.log((good ? '  ok   ' : '  FAIL ') + what);
  if (!good) faults.push(what);
};

// Serves one of the app's own files with the app's content policy, refusing anything outside ui/.
async function serve(route) {
  const file = path.join(UI, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!file.startsWith(UI + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({
    body: fs.readFileSync(file),
    contentType: TYPES[path.extname(file)] || 'application/octet-stream',
    headers: { 'content-security-policy': POLICY },
  });
}

// Makes a small sample run and has the kit's own reader turn it into the map the app would show.
function sampleRun() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-sam3d-'));
  try {
    const now = new Date().toISOString();
    const names = ['lint', 'types', 'units', 'pages', 'server', 'phone', 'build', 'release'];
    const deps = {
      units: ['types'],
      pages: ['units'],
      server: ['units'],
      build: ['pages', 'server'],
      release: ['build'],
    };
    fs.mkdirSync(path.join(dir, '.harness'));
    const write = (name, data) => fs.writeFileSync(path.join(dir, '.harness', name), JSON.stringify(data));
    write('live.json', {
      v: 1,
      state: 'running',
      started: now,
      running: 'pages',
      suites: names.map((s, i) => ({ s, state: i < 3 ? 'pass' : i === 3 ? 'running' : 'waiting', sec: 4 + i })),
    });
    write('local-map.json', {
      v: 1,
      suites: Object.fromEntries(names.map((s) => [s, { result: 'pass', at: now, deps: deps[s] || [] }])),
    });
    return logicView(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Stands in for the Rust side: the sample map, and every other command refused, so her greeting
//   is the one for no runs yet.
function bridge(run) {
  window.__TAURI__ = {
    core: {
      invoke: (cmd) =>
        cmd === 'logicmap_view' ? Promise.resolve(run) : Promise.reject('sam3d test: ' + cmd + ' is not mocked'),
    },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
  };
  // what she says and the mouths she makes, kept for the checks
  window.heard = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    window.heard.push(this.src);
    return play.call(this);
  };
}

// Runs in the page: a second character on the shipped shape, with its own voice, size and wardrobe.
async function secondProfile() {
  const { character } = await import('./character.js');
  const { META, BIN } = await import('./sam3d/model.js');
  const THREE = await import('./vendor/three/three.module.js');
  const renderer = new THREE.WebGLRenderer();
  const lines = [];
  const ends = [];
  let stopped = 0;
  let cue = 'PP';
  const outfits = { plain: [], coat: ['part_coat_body'] };
  const pack = { META, BIN, name: 'guide', folder: 'sam3d', sourceHeight: 1.91, height: 1.55, outfits };
  const voice = { speak: (_, done) => ends.push(done), stop: () => stopped++, cue: () => cue };
  const guide = await character({ renderer, reduced: true, pack, voice, caption: (text) => lines.push(text) });
  const body = guide.group.getObjectByName('body');
  const shapes = JSON.parse(META)
    .meshes.find((m) => m.name === 'body')
    .shapes.map((s) => s.name);
  const shown = (key) => body.morphTargetInfluences[shapes.indexOf(key)];
  const caption = () => lines.at(-1);
  const coat = guide.group.getObjectByName('part_coat_body');
  const tests = {};
  tests['its own name and height'] = guide.group.name === 'guide' && guide.hit.position.y === 1.55 / 2;
  tests['starts in its first outfit'] = !coat.visible;
  tests['changes outfit, and refuses one it lacks'] = guide.wear('coat') && coat.visible && !guide.wear('missing');

  guide.say('Please bring me five warm things.');
  guide.update(0.1);
  tests['lips close on P'] = shown('viseme_PP') > 0.5;
  cue = 'FF';
  guide.update(0.1);
  tests['teeth meet the lip on F'] = shown('viseme_FF') > 0.5;
  cue = 'oh';
  guide.update(0.1);
  tests['lips round on O with the shape made for it'] = shown('viseme_O') > 0.5;
  cue = null;
  guide.update(0.1);
  tests['a smile reaches the skin, eased in'] = guide.feel('smile', 1) && shown('smile') === 0;
  guide.update(0.1);
  tests['a smile reaches the skin, eased in'] &&= shown('smile') > 0.5 && shown('smile') < 1;
  tests['expressions cannot drive speech shapes'] = !guide.feel('viseme_PP', 1);

  guide.say('Another line.');
  ends[0]();
  tests['a late end of the old line leaves the new caption'] = caption() === 'Another line.' && stopped === 1;
  ends[1]();
  guide.update(0.1);
  tests['a line that ends early can still be read'] = caption() === 'Another line.';
  guide.update(5);
  tests['then the caption goes'] = caption() === '';
  guide.say('A long voice.');
  guide.update(60);
  tests['the caption stays as long as the voice'] = caption() === 'A long voice.';
  guide.stop();
  tests['stop ends voice and caption at once'] = stopped === 2 && caption() === '';
  guide.lookAt({ x: 4, z: 2 });
  tests['reduced motion keeps it still'] = guide.group.rotation.y === 0;
  guide.dispose();
  guide.dispose();
  const count = lines.length;
  guide.say('Too late.');
  tests['says nothing once disposed'] = lines.length === count;

  // the same character with motion allowed
  const mover = await character({ renderer, pack: { ...pack, talking: ['present'] }, voice });
  mover.play('wave');
  mover.say('Hello.');
  mover.lookAt({ x: 4, z: 0 });
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(mover.group.quaternion);
  tests['faces the point it looks at'] = front.x > 0.99;
  mover.dispose();
  renderer.dispose();
  return tests;
}

// Runs in the page: Samantha's whole body lives while she stands and talks, and her named moves still play as made.
async function livingBody() {
  const { character } = await import('./character.js');
  const { META, BIN } = await import('./sam3d/model.js');
  const THREE = await import('./vendor/three/three.module.js');
  const renderer = new THREE.WebGLRenderer();
  const pack = {
    META,
    BIN,
    name: 'guide',
    folder: 'sam3d',
    sourceHeight: 1.91,
    height: 1.68,
    personality: 'storyteller',
  };
  const PARTS = ['pelvis', 'head', 'hand.L', 'hand.R', 'foot.L', 'foot.R'];
  // A character with a voice the check controls, and a way to see how far each part travels over some seconds.
  const stand = async (change, reduced = false) => {
    const sound = { on: false };
    const voice = { mouth: () => (sound.on ? 'ah' : null), level: () => (sound.on ? 0.5 : 0) };
    const one = await character({ renderer, pack: { ...pack, ...change }, voice, reduced });
    const find = (n) => one.group.getObjectByName(n) || one.group.getObjectByName(n.replace('.', ''));
    const parts = PARTS.map(find);
    const where = () => {
      one.group.updateMatrixWorld(true);
      return parts.map((b) => b.getWorldPosition(new THREE.Vector3()));
    };
    const travel = (seconds) => {
      const boxes = parts.map(() => new THREE.Box3());
      for (let i = 0; i < seconds * 30; i++) {
        one.update(1 / 30);
        where().forEach((p, k) => boxes[k].expandByPoint(p));
      }
      return Object.fromEntries(PARTS.map((n, k) => [n, boxes[k].getSize(new THREE.Vector3()).length()]));
    };
    return { one, sound, where, travel };
  };
  const tests = {};
  const her = await stand();
  her.travel(3);
  const quiet = her.travel(20);
  her.sound.on = true;
  her.travel(1);
  const talking = her.travel(20);
  const cm = (o) => Object.values(o).map((v) => Math.round(v * 100));
  const seen = ' (cm, hips head hands feet: quiet ' + cm(quiet) + ', talking ' + cm(talking) + ')';
  tests['her weight shifts while she stands'] = quiet.pelvis > 0.02;
  tests['her hands and head move when she talks' + seen] =
    Math.max(talking['hand.L'], talking['hand.R']) > 0.25 && talking.head > 0.03;
  tests['her feet stay where they are'] = [quiet, talking].every((o) => o['foot.L'] < 0.02 && o['foot.R'] < 0.02);

  // the named move, beside one played with no personality at all
  const plain = await stand({ personality: undefined });
  plain.one.play('wave');
  her.sound.on = false;
  her.one.play('wave');
  plain.travel(1);
  her.travel(1);
  const apart = Math.max(...her.where().map((p, i) => p.distanceTo(plain.where()[i])));
  tests['a named move plays exactly as made'] = apart < 0.001;
  const before = her.where();
  her.one.update(0.016);
  const jump = Math.max(...her.where().map((p, i) => p.distanceTo(before[i])));
  her.travel(8);
  tests['and her own movement takes over again without a jump'] = jump < 0.1 && her.travel(15).pelvis > 0.02;

  const start = performance.now();
  for (let i = 0; i < 200; i++) her.one.update(1 / 72);
  const each = (performance.now() - start) / 200;
  tests['a frame of her takes under 3 ms (' + each.toFixed(2) + ')'] = each < 3;

  const calm = await stand({}, true);
  calm.sound.on = true;
  calm.travel(2);
  const still = calm.travel(10);
  tests['reduced motion leaves only breathing and a small lean (cm ' + cm(still) + ')'] = Object.values(still).every(
    (v) => v < 0.06,
  );
  const wrong = await stand({ personality: 'nobody' }).then(
    () => false,
    () => true,
  );
  tests['an unknown personality is refused'] = wrong;
  for (const s of [her, plain, calm]) s.one.dispose();
  renderer.dispose();
  return tests;
}

// Runs in the page: every speech sound finds its shape on her model and on a model made to the full face standard.
async function faceNames() {
  const { mouthWeights } = await import('./character.js');
  const { META } = await import('./sam3d/model.js');
  const body = JSON.parse(META).meshes.find((m) => m.name === 'body');
  const now = body.shapes.map((s) => s.name);
  const sounds = ['PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U'];
  const full = ['viseme_sil', 'mouthPucker', 'mouthSmileLeft', ...sounds.map((s) => 'viseme_' + s)];
  const meta = { ih: 'I', oh: 'O', ou: 'U' };
  const only = (names, heard, name) => {
    const found = mouthWeights(names, heard);
    return Object.keys(found).length === 1 && found[name] === 1;
  };
  return {
    'every sound has its own shape on a full face': sounds.every((s) => only(full, s, 'viseme_' + s)),
    'ih, oh and ou are read as I, O and U': Object.entries(meta).every(([k, s]) => only(full, k, 'viseme_' + s)),
    'every sound moves the mouth of her model': sounds.every((s) => Object.keys(mouthWeights(now, s)).length > 0),
    'her own O, F and P shapes are used': ['O', 'FF', 'PP'].every((s) => only(now, s, 'viseme_' + s)),
    'silence rests the mouth': [null, 'sil', 'rest', 'toString'].every(
      (s) => Object.keys(mouthWeights(full, s)).length === 0,
    ),
    'the round loudness mouth puckers on both':
      !!mouthWeights(now, 'oo').kiss && !!mouthWeights(full, 'oo').mouthPucker,
  };
}

// Runs in the page: Samantha on the app's real voice, with lines that end, are cut off, follow on and are muted.
async function sharedVoice() {
  const THREE = await import('./vendor/three/three.module.js');
  const { samantha } = await import('./sam3d.js');
  const stage = window.SamStage;
  const [short] = Object.keys(window.SAMANTHA_VOICE.lines).sort((a, b) => a.length - b.length);
  const long = Object.keys(window.SAMANTHA_VOICE.lines).find((t) => t.length > 120);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ended = (text) => Promise.race([new Promise((r) => stage.speak([text], () => r(true))), sleep(15000)]);
  const talking = () => window.SamAvatar.mouth() !== null;
  const tests = {};
  tests['a line that plays out says so'] = (await ended(short)) === true && !talking();

  let cut = 0;
  stage.speak([long], () => cut++);
  stage.speak([long]);
  await sleep(300);
  tests['a line cut off is told once and the new one plays on'] = cut === 1 && talking();

  let after = false;
  stage.speak([short], () => stage.speak([long], () => (after = true)));
  for (let i = 0; i < 100 && !window.heard.at(-1).endsWith(window.SAMANTHA_VOICE.lines[long]); i++) await sleep(100);
  await sleep(300);
  const followed = talking();
  stage.hush();
  tests['a line asked for when one ends plays, and can be stopped'] = followed && after && !talking();

  stage.speak([long], () => stage.speak([long]));
  await sleep(200);
  stage.hush();
  await sleep(200);
  tests['a line asked for when one is stopped plays'] = talking();
  stage.hush();

  const renderer = new THREE.WebGLRenderer();
  const lines = [];
  const her = await samantha({ renderer, caption: (t) => lines.push(t) });
  const mute = document.getElementById('stage-voice');
  her.say(long);
  await sleep(300);
  tests['she speaks with her caption up'] = talking() && lines.at(-1) === long;
  her.stop();
  tests['she stops at once'] = !talking() && lines.at(-1) === '';
  mute.click();
  her.say(short);
  her.update(0.1);
  tests['muted, her words can still be read'] = !talking() && lines.at(-1) === short;
  mute.click();
  stage.speak([long]);
  await sleep(200);
  her.dispose();
  tests['taking her away leaves other narration alone'] = talking() && lines.at(-1) === '';
  stage.hush();
  renderer.dispose();
  return tests;
}

// Runs in the page: what a character held is given back, and a pack that cannot be drawn is refused whole.
async function cleanUp() {
  const { character } = await import('./character.js');
  const { META, BIN } = await import('./sam3d/model.js');
  const THREE = await import('./vendor/three/three.module.js');
  const renderer = new THREE.WebGLRenderer();
  const held = () => renderer.info.memory.geometries + renderer.info.memory.textures;
  const pack = { META, BIN, name: 'guide', folder: 'sam3d', sourceHeight: 1.91, height: 1.55 };
  const make = (change) => character({ renderer, pack: { ...pack, ...change } });
  const refuses = (change) =>
    make(change).then(
      () => false,
      () => true,
    );
  const edit = (change) => {
    const meta = JSON.parse(META);
    change(meta);
    return { META: JSON.stringify(meta) };
  };
  const tests = {};
  const visit = async () => {
    const guide = await make({});
    const scene = new THREE.Scene();
    scene.add(guide.group);
    renderer.render(scene, new THREE.PerspectiveCamera());
    const most = held();
    scene.remove(guide.group);
    guide.dispose();
    return most;
  };
  await visit();
  const before = held();
  tests['a drawn character gives everything back'] = (await visit()) > before + 20 && held() === before;
  const folders = [undefined, '', '../sam3d', 'sam3d/..', 'http://example.com', '/sam3d', 'C:'];
  tests['refuses a folder that is not its own'] = (
    await Promise.all(folders.map((folder) => refuses({ folder })))
  ).every(Boolean);
  tests['refuses a picture from anywhere else'] = await refuses(
    edit((m) => (m.mats[0].map = 'https://example.com/a.png')),
  );
  tests['refuses a model with no face'] = await refuses(edit((m) => m.meshes.forEach((x) => (x.shapes = []))));
  tests['refuses a model with no idle move'] = await refuses(edit((m) => (m.clips = [])));
  tests['refuses a height of nothing'] = await refuses({ height: 0 });
  tests['a missing picture is refused and frees the rest'] =
    (await refuses({ folder: 'missing' })) && held() === before;
  renderer.dispose();
  return tests;
}

// Runs the whole visit in one browser and reports.
async function main() {
  const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
  const shots = arg('--shots');
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({
    ...(arg('--browser') ? { channel: arg('--browser') } : {}),
    args: ['--enable-unsafe-swiftshader', '--mute-audio', '--js-flags=--expose-gc'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (/Samantha could not|Content Security Policy|shader error|WebGL.*error/i.test(m.text())) errors.push(m.text());
    });
    await page.route(ORIGIN + '/**', serve);
    await page.addInitScript(bridge, sampleRun());
    await page.addInitScript('window.__vrStandInConfig = { headset: "quest3" };\n' + HEADSET);
    await page.goto(ORIGIN + '/index.html');
    await page.waitForTimeout(800);
    // Keeps the picture of one eye pair when pictures were asked for.
    const shot = async (name) => {
      if (!shots) return;
      const url = await page.evaluate(() => window.__vrKit.snapshot());
      if (url) fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    };
    await page.evaluate(() => {
      document.body.classList.remove('novr');
      document.querySelectorAll('.nav__grp[aria-expanded="false"]').forEach((g) => g.click());
      document.querySelector('.nav__b[data-go="map"]').click();
    });
    await page.locator('#lm-vr').waitFor({ state: 'visible', timeout: WAIT });
    const early = await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /sam3d/.test(r.name)));
    must(!early, 'her model is not loaded before Enter VR');

    for (const visit of [1, 2]) {
      await page.evaluate(() => (window.heard.length = 0));
      await page.locator('#lm-vr').click();
      const came = await page
        .waitForFunction(() => window.heard.length > 0, null, { timeout: WAIT })
        .then(() => true)
        .catch(() => false);
      must(came, 'visit ' + visit + ': she comes and speaks her greeting');
      if (!came) break;
      await page.evaluate(() => window.__vrKit.head({ yaw: -38 }));
      await page.waitForTimeout(900);
      await shot('visit' + visit + '-wave');
      const mouths = await page.evaluate(async () => {
        const seen = new Set();
        for (let i = 0; i < 80; i++) {
          seen.add(window.SamAvatar.mouth());
          await new Promise((r) => setTimeout(r, 40));
        }
        return [...seen];
      });
      must(mouths.length >= 3, 'visit ' + visit + ': her mouth changes while she talks (' + mouths.join(', ') + ')');
      await shot('visit' + visit + '-talk');
      const before = await page.evaluate(() => window.heard.length);
      await page.keyboard.press('h');
      await page.waitForTimeout(300);
      must((await page.evaluate(() => window.heard.length)) > before, 'visit ' + visit + ': H gets a line from her');
      await page.waitForTimeout(1500);
      await shot('visit' + visit + '-kiss');
      await page.evaluate(() => window.__vrKit.head({ yaw: 0 }));
      await page.waitForTimeout(200);
      await shot('visit' + visit + '-map');
      await page.evaluate(() => window.__vrKit.end());
      await page.waitForTimeout(600);
      must(
        await page.evaluate(() => window.SamAvatar.mouth() === null),
        'visit ' + visit + ': she stops talking when the session ends',
      );
      const held = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) {
          window.gc();
          await new Promise((r) => setTimeout(r, 100));
        }
        return window.__vrKit.gl();
      });
      console.log('       GPU objects still held: ' + JSON.stringify(held));
      if (visit === 1) page.held = held;
      else
        must(
          Object.keys(held).every((k) => held[k] <= page.held[k] + 1),
          'a second visit leaves nothing more on the GPU than the first',
        );
    }
    for (const part of [secondProfile, livingBody, faceNames, sharedVoice, cleanUp])
      for (const [what, passed] of Object.entries(await page.evaluate(part))) must(passed, part.name + ': ' + what);
    must(errors.length === 0, 'no script, policy or drawing error' + (errors.length ? ': ' + errors.join(' | ') : ''));
  } finally {
    await browser.close();
  }
  if (faults.length) {
    console.error('sam3d test: ' + faults.length + ' fault(s)');
    process.exit(1);
  }
  console.log('sam3d test: Samantha works in the stand-in headset');
}

await main();

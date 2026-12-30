// Exercise the standalone VR room and Mission confirmation without headset hardware.
// Flow: isolate wiring in a temporary Mission and walk controls in Chromium.
// Works with: src-tauri/engine/wire.mjs, ui/initiate.js and src-tauri/vr-lab.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

// Keep every generated Mission file under a unique temporary root.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-test-'));
// Exercise the same embedded wiring script and arguments as the desktop.
function wire(mode) {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        fs.readFileSync('src-tauri/engine/wire.mjs', 'utf8'),
        path.resolve('kit'),
        root,
        mode,
      ],
      { encoding: 'utf8' },
    ),
  );
}
try {
  const layout = fs.readFileSync('src-tauri/vr-lab/layout.js', 'utf8');
  const invalid = layout.replace('0.45, 1.15, -0.6', '0.45, 1.15, -9');
  assert.notEqual(invalid, layout);
  fs.writeFileSync(path.join(root, 'outside.js'), invalid);
  assert.throws(
    () => execFileSync(process.execPath, [path.join(root, 'outside.js')], { stdio: 'pipe' }),
    /outside the reach/,
  );
  fs.cpSync('src-tauri/vr-lab', path.join(root, 'vr-lab'), { recursive: true });
  fs.mkdirSync(path.join(root, 'harness/vr'), { recursive: true });
  fs.writeFileSync(path.join(root, 'harness/vr/run.mjs'), '');
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'harness.config.json'), '{"suites":[]}');
  assert.equal(wire('vr-off').vr.state, 'off');
  assert.equal(wire('vr-on').vr.state, 'wired');
  const cfg = path.join(root, 'harness.vr.json');
  assert.deepEqual(
    JSON.parse(fs.readFileSync(cfg))
      .pages.map((p) => p.path)
      .sort(),
    ['/vr-lab/dock.html', '/vr-lab/index.html', '/vr-lab/relay.html'],
  );
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).scripts['check:vr'],
    'node harness/vr/run.mjs',
  );
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'harness.config.json'))).suites, ['check:vr']);
  fs.writeFileSync(cfg, '{"pages":[]}');
  assert.equal(wire('vr-on').vr.state, 'there');
  assert.equal(fs.readFileSync(cfg, 'utf8'), '{"pages":[]}');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
// One browser checks keyboard fallback and the desktop command boundary.
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve('src-tauri/vr-lab/index.html')).href);
  // Let the device probes finish writing to the room before replacing it with the confirmation fixture.
  await page.waitForFunction(() => window.sample?.ready === true);
  await page.press('#flat', 'Enter');
  assert.equal(await page.textContent('#count'), '1');
  await page.press('#flat', 'Space');
  assert.equal(await page.textContent('#count'), '2');
  await page.goto('about:blank');
  await page.setContent(
    '<button id="lab-review">Choose</button><button hidden id="lab-create">Create</button><p id="lab-result"></p>',
  );
  await page.evaluate(() => {
    window.calls = [];
    window.__TAURI__ = {
      core: {
        invoke: async (cmd, args) => {
          if (cmd === 'missions_list') return { current: 'a', missions: [{ id: 'a', name: 'Test Mission' }] };
          window.calls.push([cmd, args]);
          return ['Created'];
        },
      },
    };
  });
  await page.addScriptTag({ path: 'ui/initiate.js' });
  await page.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
  await page.click('#lab-review');
  assert.match(await page.textContent('#lab-result'), /Test Mission/);
  assert.deepEqual(await page.evaluate(() => window.calls), []);
  await page.click('#lab-create');
  assert.deepEqual(await page.evaluate(() => window.calls), [['mission_vr_add', { labMission: 'a' }]]);
  assert.deepEqual(errors, []);
  console.log('Orbit Lab wiring, existing configuration, keyboard and Mission confirmation passed.');
} finally {
  await browser.close();
}

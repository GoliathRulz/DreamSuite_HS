// Exercise the local release workflow and isolated Admin board with no network or real secrets.
// Flow: save, verify, restore, switch Missions, review descriptions and decide by keyboard.
// Works with: ui/gitlite.js and web/public/prototypes.js.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const browser = await chromium.launch(process.argv.includes('--edge') ? { channel: 'msedge' } : {});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(4000);
  await page.route('**/*', (r) => r.abort());
  const fragment = (file, id) =>
    readFileSync(file, 'utf8')
      .split('<section ')
      .slice(1)
      .find((s) => s.split('>')[0].includes('id="' + id + '"'))
      .split('</section>')[0];
  await page.setContent(
    '<main><section ' +
      fragment('ui/index.html', 'gl-card') +
      '</section><section ' +
      fragment('web/public/missions.html', 'lite-panel') +
      '</section></main>',
  );
  await page.evaluate(() => {
    window.calls = [];
    window.Solo = { available: async () => false };
    window.__TAURI__ = {
      core: {
        invoke: async (cmd, { request: r }) => {
          if (cmd !== 'prototype_action') throw Error('Unexpected command');
          if (r.action === 'badge') return { prototype: r.mission === 'demo' };
          if (r.action === 'view')
            return {
              prototype: true,
              linked: true,
              description: 'Puzzle game',
              ready: true,
              changes: window.saved ? '' : '?? puzzle.js',
              head: window.saved ? 'abc' : '',
              history: window.released ? [[1, 'abc']] : [],
              state: 'testing',
            };
          if (r.code !== '123456') throw Error('Code missing');
          window.calls.push([r.action, r.expected, r.number || 0]);
          if (r.action === 'save') window.saved = true;
          if (r.action === 'release') window.released = true;
          return { message: r.action + ' complete' };
        },
      },
    };
    window.Suite = {
      who: Promise.resolve({ role: 'admin' }),
      can: (_, perm) => perm === 'missions_make',
      invoke: async (cmd, args) => {
        if (cmd !== 'web_prototypes') throw Error('Wrong route');
        if (args.action) window.decision = args;
        return [{ num: 14, state: 'requested', description: '<b>Puzzle</b>', revision: 'opaque', updated: 0 }];
      },
    };
  });
  for (const path of ['ui/gitlite.js', 'web/public/prototypes.js']) await page.addScriptTag({ path });
  await page.evaluate(() => window.GitLite.select('demo'));
  await page.press('#gl-detail summary', 'Enter');
  await page.waitForSelector('#gl-code');
  await page.press('#gl-main', 'Enter');
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  for (const [button, action] of [
    ['main', 'save'],
    ['main', 'release'],
    ['restore', 'restore'],
    ['promote', 'request'],
  ]) {
    await page.fill('#gl-code', '123456');
    await page.press('#gl-' + button, 'Enter');
    await page.getByText(action + ' complete', { exact: true }).waitFor();
    assert.equal(await page.inputValue('#gl-code'), '');
  }
  assert.deepEqual(await page.evaluate(() => window.calls), [
    ['save', '?? puzzle.js', 0],
    ['release', 'abc', 0],
    ['restore', 'abc', 1],
    ['request', 'abc', 0],
  ]);
  await page.evaluate(() => window.GitLite.select('other'));
  assert.equal(await page.isVisible('#gl-card'), false);
  assert.equal(await page.inputValue('#gl-description'), '');
  assert.equal(await page.locator('#lite-rows b').count(), 0);
  assert.match(await page.innerText('#lite-rows'), /<b>Puzzle/);
  await page.fill('#lite-rows input', '123456');
  await page.press('#lite-rows button', 'Enter');
  assert.equal(await page.evaluate(() => window.decision.action), 'architecture');
  assert.deepEqual(errors, []);
  console.log('GitLite and prototype board keyboard, isolation and conversion requests passed');
} finally {
  await browser.close();
}

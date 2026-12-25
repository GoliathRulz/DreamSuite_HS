// Exercise offline answers, explicit tuning and editable starter drafts without agent access.
// Flow: forbid network requests, use the actual browser scripts and check independent packs.
// Works with: ui/local-answers.js, ui/initiate.js and tools/test-queue.mjs.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 700 } });
  const failures = [];
  page.on('pageerror', (e) => failures.push(e.message));
  await page.route('**/*', (route) => {
    failures.push('Unexpected network request');
    return route.abort();
  });
  await page.setContent(
    '<dialog id="ini-dlg"><h2 id="ini-h"></h2><div id="ini-body"></div><div id="ini-actions"></div></dialog>',
  );
  await page.evaluate(() => {
    window.calls = [];
    window.__TAURI__ = {
      core: {
        invoke: async (name) => {
          window.calls.push(name);
          return {};
        },
      },
    };
  });
  for (const path of ['ui/avalon/avalon.js', 'ui/local-answers.js', 'ui/initiate.js'])
    await page.addScriptTag({ path });
  const ranking = await page.evaluate(() => {
    const a = window.Avalon,
      local = window.LocalAnswers;
    const entries = ['Intro', 'Build'].map((title, i) => ({ title, id: 'h' + i, text: 'accessibility guide' }));
    const pack = a.build(entries);
    const other = a.build(entries);
    const result = local.find(pack, 'accesibility');
    const controls = local.controls(pack, result, 'accesibility');
    document.body.append(controls);
    const best = (p) => local.find(p, 'accessibility').found[0].entry.id;
    const before = best(pack);
    controls.querySelectorAll('button')[1].click();
    const after = best(pack);
    const isolated = best(other);
    controls.querySelectorAll('button')[2].click();
    return [before, after, isolated, best(pack), result.corrected, local.find(pack, 'zzyyxx').found.length];
  });
  assert.deepEqual(ranking, ['h0', 'h1', 'h0', 'h0', true, 0]);
  await page.evaluate(() => window.Initiate.open());
  await page.getByRole('button', { name: 'Start', exact: true }).click({ timeout: 3000 });
  await page.fill('#ini-name', 'My test');
  for (const [label, levels] of [
    ['Festival', '5'],
    ['Deep space challenge', '8'],
    ['Quick trial', '3'],
  ]) {
    await page.getByRole('button', { name: label }).click({ timeout: 3000 });
    assert.equal(await page.inputValue('input[name=levels]:checked'), levels);
  }
  assert.equal(await page.inputValue('#ini-name'), 'My test');
  assert.equal(await page.inputValue('input[name=difficulty]:checked'), 'cadet');
  await page.getByRole('button', { name: 'Next: the theme' }).click();
  assert.equal(await page.inputValue('input[name=theme]:checked'), 'sea');
  assert.deepEqual(await page.evaluate(() => window.calls), ['app_info']);
  assert.deepEqual(failures, []);
  console.log('Local ranking, typo recovery, reset, isolation and starter drafts passed.');
} finally {
  await browser.close();
}

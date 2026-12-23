// Verify the Mission evidence workflow with synthetic native responses.
// Flow: show checks, open the tested component, authorize one safe print and clear the view.
// Works with: validation.js, validation.css and the release browser checks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
// Render the released controls and styles on each viewport.
const html = readFileSync('ui/index.html', 'utf8');
const card = html.match(/<section class="card" id="validation-reports"[\s\S]*?<\/section>/)[0];
const browser = await chromium.launch();
try {
  for (const width of [320, 390, 1180]) {
    const p = await browser.newPage({ viewport: { width, height: 840 } });
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.setContent('<!doctype html><html lang="en"><title>Test</title><main id="gate">' + card + '</main></html>');
    for (const [, file] of html.matchAll(/<link rel="stylesheet" href="([^"]+\.css)"/g))
      await p.addStyleTag({ path: 'ui/' + file });
    await p.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
    await p.evaluate(() => {
      window.print = () => {
        window.printed = document.documentElement.dataset.validationPrint;
      };
      window.__TAURI__ = {
        core: {
          invoke: async (cmd, a) => {
            if (cmd === 'mission_review') {
              window.target = a.request;
              return {};
            }
            if (a.action === 'read')
              return {
                mission: 'Sample',
                token: 'token',
                data: {
                  labels: [['functional', 'Functional']],
                  summary: { total: 1, passed: 0, areas: { functional: 'failed' } },
                  records: [
                    {
                      sha: 'a'.repeat(40),
                      at: '2026-12-22',
                      count: 1,
                      checks: [{ group: 'functional', suite: 'check:game', status: 'failed' }],
                    },
                  ],
                },
              };
            if (a.code !== '123456') throw 'New code required';
            return 'Functional failed';
          },
        },
      };
    });
    await p.addScriptTag({ path: 'ui/validation.js' });
    await p.click('#review-show');
    await p.waitForSelector('#review-content summary');
    await p.click('#review-content summary');
    await p.getByRole('button', { name: 'View tested component' }).click();
    assert.equal(await p.evaluate(() => window.target.suite), 'check:game');
    await p.click('#review-print');
    assert.equal(await p.evaluate(() => window.printed), undefined);
    await p.fill('#review-code', '123456');
    await p.click('#review-print');
    assert.equal(await p.evaluate(() => window.printed), 'Functional failed');
    assert.equal(await p.inputValue('#review-code'), '');
    assert.equal(await p.evaluate(() => document.documentElement.dataset.validationPrint), undefined);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow ' + width);
    const violations = await p.evaluate(async () =>
      (
        await window.axe.run(document.querySelector('#validation-reports'), {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
        })
      ).violations.map((v) => [v.id, v.nodes[0].target]),
    );
    assert.deepEqual(violations, []);
    await p.evaluate(() => document.dispatchEvent(new Event('linetab')));
    assert.equal(await p.locator('#review-content').innerText(), '');
    assert.deepEqual(errors, []);
    console.log('Validation reports passed at', width);
    await p.close();
  }
} finally {
  await browser.close();
}

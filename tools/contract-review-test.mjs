// Contract review on a phone with a simulated Admin bridge.
// Flow: exercise forms, refresh, permissions, long text and confirmation states.
// Works with: home.html and contract-review.js.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';
const browser = await chromium.launch();
try {
  const html = fs.readFileSync('web/public/home.html', 'utf8');
  const panel = html.match(/<section class="panel" id="contract-panel"[\s\S]*?<\/section>/)[0];
  for (const width of [320, 390, 1180]) {
    const page = await browser.newPage({ viewport: { width, height: 780 } });
    await page.setContent(
      '<!DOCTYPE html><html lang="en"><title>Review</title><main class="page"><section class="banner">' +
        panel +
        '</section></main></html>',
    );
    await page.addStyleTag({ path: 'web/public/admin.css' });
    await page.evaluate(() => {
      window.calls = [];
      window.Suite = {
        who: Promise.resolve({ role: 'owner' }),
        can: () => true,
        err: console.error,
        el: (tag, cls, text) => {
          const e = document.createElement(tag);
          if (cls) e.className = cls;
          if (text) e.textContent = text;
          return e;
        },
        invoke: async (name, args) => {
          window.calls.push({ name, action: args.action });
          return [
            {
              id: 'e'.repeat(64),
              revision: 'a'.repeat(64),
              name: 'Tower',
              state: args.action ? 'approved' : 'waiting',
              expires: new Date().toISOString(),
              work: args.action
                ? null
                : { title: 'Sample', mission: 'Demo', need: 'Keyboard', checks: 'a'.repeat(600), head: 'b'.repeat(40) },
            },
          ];
        },
      };
    });
    await page.addScriptTag({ path: 'web/public/contract-review.js' });
    await page.locator('summary').press('Enter');
    const submit = page.getByRole('button', { name: 'Approve and run one precheck' });
    await submit.press('Enter');
    assert.equal(await page.evaluate(() => window.calls.length), 1);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'INPUT');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width);
    await page.locator('input').fill(String(10 ** 5));
    await submit.press('Enter');
    await page.getByText(/Approved, waiting for PC/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), {
      action: 'approve-check',
      name: 'web_contracts',
    });
    await page.close();
    console.log('Passed phone review at ' + width);
  }
} finally {
  await browser.close();
}

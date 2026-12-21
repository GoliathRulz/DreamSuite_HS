// Exercise the tool inventory across narrow and desktop layouts with isolated fixtures.
// Flow: inject a paired device, inspect versions, switch to offline, and check keyboard and accessibility.
// Works with: web/public/tools.js, missions.html and the reviewed tool catalog.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
// Locate the local audit library without downloading scripts.
const require = createRequire(import.meta.url);
// Read a local Admin asset as UTF-8.
const read = (n) => fs.readFileSync('web/public/' + n, 'utf8');
const b = await chromium.launch();
try {
  for (const width of [320, 390, 1180]) {
    const p = await b.newPage({ viewport: { width, height: 800 } });
    await p.route('**/*', (r) => r.abort());
    await p.setContent(
      read('missions.html')
        .replace(/<script[^>]*><\/script>/g, '')
        .replace(/<link[^>]+>/g, ''),
    );
    for (const n of ['admin.css', 'portfolio.css']) await p.addStyleTag({ content: read(n) });
    const catalog = JSON.parse(fs.readFileSync('web/server/lib/toolsets.json', 'utf8'));
    await p.evaluate(
      (catalog) =>
        (window.Suite = {
          invoke: async () => ({
            catalog,
            devices: [
              {
                id: '1'.repeat(24),
                name: 'Test PC',
                gemini: '0.44.1',
                allowed: true,
                ready: true,
                checked: Date.now(),
                rows: [{ id: catalog[0].id, version: catalog[0].version, state: 'verified' }],
              },
              {
                id: 'test-offline',
                name: 'Offline',
                allowed: true,
                ready: false,
                rows: [],
                job: { id: 'a', state: 'queued', until: Date.now() + 60000, ids: [catalog[0].id] },
              },
            ],
          }),
          who: Promise.resolve({ role: 'admin' }),
          can: (_, perm) => perm === 'devices_all',
          el: (tag, c, t) => {
            const a = document.createElement(tag);
            a.className = c || '';
            a.textContent = t || '';
            return a;
          },
          err: (e) => {
            throw e;
          },
        }),
      catalog,
    );
    await p.addScriptTag({ content: read('tools.js') });
    await p.waitForSelector('#tool-rows label', { timeout: 3000 });
    assert.match(await p.innerText('#tool-summary'), /1 of 8/);
    assert.match(await p.innerText('#tool-summary'), /0\.44\.1/);
    await p.locator('#tool-rows input').first().press('Space');
    assert.ok(await p.locator('#tool-rows input').first().isChecked());
    await p.selectOption('#tool-device', 'test-offline');
    assert.equal(await p.locator('#tool-rows input:checked').count(), 0);
    assert.ok(await p.isDisabled('#tool-queue'));
    assert.ok(await p.isVisible('#tool-cancel'));
    assert.match(await p.innerText('#tool-note'), /Offline/);
    await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const v = await p.evaluate(async () => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      issues: (
        await window.axe.run('#tool-panel', {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })
      ).violations.map((x) => [x.id, x.nodes[0].target]),
    }));
    console.log(width, v);
    assert.deepEqual(v, { overflow: false, issues: [] });
    await p.close();
  }
} finally {
  await b.close();
}

// Regression checks for signed-in Admin at the smallest supported widths.
// Flow: render real pages with synthetic local responses and check layout and command access.
// Works with: web/public, Playwright and tools/test-queue.mjs.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const calls = [];
  const faults = [];
  page.on('pageerror', (e) => faults.push(e.stack));
  page.setDefaultTimeout(3500);
  const user = { role: 'viewer', name: 'Example', perms: ['desk_file'] };
  const roles = [{ id: 'admin', label: 'Admin' }];
  const data = {
    web_whoami: user,
    web_missions: { missions: [{ id: '1', name: 'Example', people: [], devices: [] }], my_devices: [] },
    web_desk: { may: { file: true }, kinds: { bug: 'Something is broken' }, areas: [], statuses: {} },
    web_honors: { crew: [] },
    web_brief: {
      mission: { id: '1', name: 'Example' },
      edit: true,
      current: { id: '41', body: 'Initial', by: 'Example', at: 0 },
      versions: [],
      suggestions: [],
    },
    web_people: { roles, people: [] },
    web_inventory: { people: [] },
    web_switches: {
      roles,
      perms: [{ id: 'devices_own', label: 'Link own devices' }],
      grid: [{ role: 'admin', perms: [{ perm: 'devices_own', mine: true }] }],
    },
  };
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url());
    const path = url.pathname;
    if (url.host !== 'admin.test') return r.abort();
    if (path === '/api/state') return r.fulfill({ json: { signedIn: true, csrf: 'fixture' } });
    if (path.startsWith('/api/invoke/')) {
      const cmd = path.split('/').pop();
      calls.push(cmd);
      if (cmd === 'web_brief_save') {
        const draft = r.request().postDataJSON();
        return r.fulfill({
          status: 409,
          json: { error: draft.base === '41' ? 'Newer brief saved' : 'Incorrect base' },
        });
      }
      return r.fulfill({ json: { value: data[cmd] ?? [] } });
    }
    if (!/^\/[\w./-]+\.(html|css|js)$/.test(path) || path.includes('..')) return r.abort();
    const file = path.startsWith('/web/') ? 'web/public/' + path.slice(5) : 'ui' + path;
    try {
      return r.fulfill({
        body: readFileSync(file),
        contentType: path.endsWith('.html') ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript',
      });
    } catch {
      return r.abort();
    }
  });
  for (const width of [320, 390, 1180]) {
    await page.setViewportSize({ width, height: 740 });
    for (const id of ['clients', 'portfolio', 'ai', 'missions', 'desk', 'team']) {
      user.role = id === 'team' ? 'owner' : 'viewer';
      user.perms = id === 'team' ? ['people_view'] : ['desk_file'];
      calls.length = 0;
      await page.goto('http://admin.test/web/' + id + '.html');
      if (['clients', 'portfolio', 'ai'].includes(id)) {
        await page.locator('#err').filter({ hasText: 'Your role' }).waitFor();
        assert.equal(await page.locator('main .panel:visible').count(), 0);
      }
      if (id === 'missions') await page.locator('#m-1').waitFor();
      if (id === 'desk') {
        await page.locator('#d-title').waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Desk width ' + width);
        if (width === 320) {
          await page.locator('.walkoffer').waitFor();
          assert.ok(
            await page.evaluate(
              () =>
                document.querySelector('.walkoffer').getBoundingClientRect().bottom <=
                document.querySelector('#d-kind').getBoundingClientRect().top,
            ),
          );
        }
      }
      if (id === 'team') {
        const box = await page.locator('#sw-rows input').boundingBox();
        assert.ok(box.width >= 24 && box.height >= 24);
      }
      assert.deepEqual(
        calls.filter((c) => ['web_clients', 'web_portfolio', 'web_ai', 'web_toolsets', 'web_prototypes'].includes(c)),
        [],
      );
      assert.deepEqual(faults, [], id + ' ' + width + ' ' + faults.join(','));
    }
  }
  await page.goto('http://admin.test/web/brief.html?m=1');
  await page.locator('#br-body').fill('My draft');
  await page.locator('#br-save').click();
  await page.locator('#err').filter({ hasText: 'Newer brief saved' }).waitFor();
  assert.equal(await page.locator('#br-body').inputValue(), 'My draft');
  assert.deepEqual(faults, []);
  console.log('Admin signed-in checks passed on 6 pages at 320, 390 and 1180.');
} finally {
  await browser.close();
}

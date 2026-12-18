// Test technician prompts without a live agent, account or device.
// Flow: exercise the signed-in role boundary, handoff, edit protection and clipboard.
// Works with: initiation.js and missions.html.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const browser = await chromium.launch(process.argv.includes('--edge') ? { channel: 'msedge' } : {});
try {
  for (const width of [320, 1180]) {
    const page = await browser.newPage({ viewport: { width, height: 890 } });
    page.setDefaultTimeout(3200);
    let role = 'power';
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) => {
      const url = new URL(r.request().url());
      if (url.origin !== 'http://localhost' || !url.pathname.startsWith('/web/')) return r.abort();
      const file = path.resolve('web/public', url.pathname.slice(5));
      if (
        !file.startsWith(path.resolve('web/public') + path.sep) ||
        !fs.existsSync(file) ||
        (file.endsWith('.js') && !file.endsWith('initiation.js') && !file.endsWith('home.js'))
      )
        return r.abort();
      return r.fulfill({ path: file });
    });
    // Keep the real module and markup while excluding unrelated Admin modules.
    await page.addInitScript(() => {
      const r = new URL(location.href).searchParams.get('role') || 'power';
      window.Suite = {
        who: Promise.resolve({ role: r }),
        can: (_, key) => key === 'missions_make' && ['admin', 'owner'].includes(r),
        el: (tag) => document.createElement(tag),
        err: (message) => {
          throw Error(message);
        },
      };
      window.countReads = 0;
      window.DS_WEB = {
        poll: async (cmd, args) => {
          if (cmd === 'web_my_work') return { mine: [], waiting: [] };
          if (cmd !== 'web_intake' || args.action !== 'count') throw Error('Unexpected poll');
          window.countReads++;
          return { waiting: 1 };
        },
      };
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (s) => {
            window.copied = s;
          },
        },
      });
    });
    // Exercise the actual page as the selected role.
    async function open() {
      await page.goto('http://localhost/web/missions.html?role=' + role + '#initiate');
      await page.evaluate(() => {
        const el = document.getElementById('initiate');
        if (!el) throw Error('Project initiation unavailable');
        document.body.replaceChildren(el);
      });
    }
    await open();
    const q = (s) => page.locator('#init-' + s);
    await page.locator('#initiate[open]').waitFor();
    assert.ok(await q('approve').isHidden());
    await q('agent').selectOption('Claude Code');
    await q('name').fill('Orbit Pairs');
    await q('purpose').fill('Find the matching pair by keyboard');
    await q('build').press('Enter');
    assert.match(await q('plan').inputValue(), /Orbit Pairs/);
    assert.match(await q('route').innerText(), /remote-control/);
    for (const step of ['proof', 'submit']) {
      assert.match(await q(step).inputValue(), /request_mission.*stage.*devHost.*prodHost/);
    }
    await q('plan').fill('Custom plan');
    await q('copy-plan').press('Enter');
    assert.equal(await page.evaluate(() => window.copied), 'Custom plan');
    assert.match(await page.locator('.copy-note').innerText(), /Copied/);
    await q('agent').selectOption('LM Studio');
    assert.equal(await page.locator('.copy-note').count(), 0);
    assert.ok(await q('copy-submit').isDisabled());
    assert.equal(await q('plan').inputValue(), 'Custom plan');
    await q('purpose').fill('Use my password=topsecret');
    await q('build').click();
    assert.ok(await q('copy-submit').isDisabled());
    await q('purpose').fill('Match six cards');
    await q('build').click();
    assert.match(await q('route').innerText(), /remote desktop/);
    await q('submit').fill('123456');
    await q('copy-submit').click();
    assert.equal(await page.evaluate(() => window.copied), 'Custom plan');
    await q('build').click();
    await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
    assert.deepEqual(
      await page.evaluate(async () =>
        (
          await window.axe.run(document.querySelector('#initiate'), {
            runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
          })
        ).violations.map((v) => [v.id, v.nodes[0].target]),
      ),
      [],
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.argv.includes('--shot'))
      await page.locator('#initiate').screenshot({ path: '../init-' + width + '.png' });
    for (role of ['viewer', 'client', 'lead', 'admin']) {
      await open();
      assert.equal(await page.locator('#initiate').isHidden(), ['client', 'viewer'].includes(role));
      assert.equal(await q('approve').isVisible(), role === 'admin');
    }
    for (role of ['power', 'viewer', 'client', 'lead', 'admin', 'owner']) {
      await page.goto('http://localhost/web/home.html?role=' + role);
      const manager = ['admin', 'owner'].includes(role);
      assert.equal(await page.locator('#initiate-link').isVisible(), !['viewer', 'client'].includes(role));
      assert.equal(await page.locator('#remote-watch').isVisible(), manager);
      assert.equal(await page.evaluate(() => window.countReads), Number(manager));
      if (manager) assert.match(await page.locator('#remote-pending').innerText(), /1 Mission creation request/);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('Project initiation prompts passed at mobile and desktop widths');
} finally {
  await browser.close();
}

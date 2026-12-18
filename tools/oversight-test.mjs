// Governance workflow, accessibility and export boundary with synthetic records.
// Flow: verify aggregate, step-up, filter, memory approval, protected print and timeout.
// Works with: home.html, oversight.js, admin.css and oversight.css.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
// Read only the bundled Admin assets and local test libraries.
const asset = (n) => readFileSync('web/public/' + n, 'utf8');
const require = createRequire(import.meta.url);
const b = await chromium.launch(process.argv.includes('--edge') ? { channel: 'msedge' } : {});
try {
  for (const width of [320, 390, 1180]) {
    const p = await b.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**/*', (r) => r.abort());
    await p.setContent(
      asset('home.html')
        .replace(/<script[^>]*><\/script>/g, '')
        .replace(/<link[^>]+>/g, ''),
    );
    for (const f of ['admin.css', 'oversight.css']) await p.addStyleTag({ content: asset(f) });
    await p.evaluate(() => {
      const counts = { decisions: 1, risk: 1, people: 1, devices: 1, missions: 1, sprints: 1, completed: 2 };
      window.Suite = {
        can: () => true,
        who: Promise.resolve({}),
        err: (e) => {
          throw e;
        },
        invoke: async (cmd, a) => {
          if (!a.action) return { counts };
          if (a.action === 'unlock' && a.code !== '123456') throw Error('Check code');
          const lines = [80, 85, 90, 95];
          return {
            counts,
            remaining: 200000,
            multi: true,
            me: 'two',
            fleet: true,
            people: [{ id: 'one', name: 'test-user' }],
            devices: [
              {
                id: 'secret-device-id',
                name: 'private-pc',
                account: 'one',
                current: 'private-mission',
                seen: Date.now(),
                guard: {
                  lines,
                  report: { lines, share: 87, at: Date.now() },
                  pending: { id: 'x', lines: [70, 80, 85, 90], by: 'one' },
                },
              },
            ],
            missions: [{ id: 'm', name: 'private-mission', people: ['one'], devices: ['secret-device-id'] }],
            rules: [],
            tech: [],
            sprints: [{ mission: 'm', state: 'active', owners: ['one'] }],
            work: [{ mission: 'm', device: 'secret-device-id', owner: 'one', state: 'done', count: 2, handoffs: 0 }],
          };
        },
      };
    });
    await p.addScriptTag({ content: asset('oversight.js') });
    await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    await p.waitForSelector('#gb-tiles button', { timeout: 3000 });
    assert.doesNotMatch(await p.innerText('#gov-board'), /private|test-user/);
    const check = async () => {
      const state = await p.evaluate(async () => ({
        wide: document.documentElement.scrollWidth > innerWidth,
        issues: (
          await window.axe.run('#gov-board', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target]),
      }));
      assert.deepEqual(state, { wide: false, issues: [] });
    };
    await check();
    await p.locator('#gb-tiles button').first().press('Enter');
    await p.fill('#gb-code', '123456');
    await p.locator('#gb-code').press('Enter');
    await p.waitForSelector('#gb-results button', { timeout: 3000 });
    await p.locator('#gb-results button').first().press('Enter');
    assert.match(await p.innerText('#gb-memory'), /test-user/);
    await check();
    await p.selectOption('#gb-subject', 'People');
    await p.selectOption('#gb-mission', 'm');
    await p.fill('#gb-search', 'no-match');
    assert.match(await p.innerText('#gb-found'), /^0 /);
    await p.fill('#gb-search', 'test-user');
    assert.match(await p.innerText('#gb-results'), /2 done/);
    const [out] = await Promise.all([p.waitForEvent('download'), p.click('#gb-download')]);
    const csv = readFileSync(await out.path(), 'utf8');
    assert.match(csv, /Completed work,2/);
    assert.doesNotMatch(csv, /test-user|private|secret-device|123456/);
    await p.emulateMedia({ media: 'print' });
    assert.equal(await p.evaluate(() => getComputedStyle(document.body).display), 'none');
    assert.doesNotMatch(await p.getAttribute('html', 'data-safe-print'), /test-user|private|secret-device|123456/);
    await p.emulateMedia({ media: 'screen' });
    await p.click('#gb-hide');
    assert.doesNotMatch(await p.textContent('#gov-board'), /test-user|private-pc|private-mission/);
    await p.evaluate(() => {
      window.Suite.invoke = async (name, args) => {
        if (name !== 'web_officer') throw new Error('Unexpected command');
        if (!args.action) return { owner: true, officer: true, packages: ['node'] };
        if (args.code !== '123456') throw new Error('Missing code');
        if (args.action === 'course')
          return { course: [['Practice', 'Sample lesson', 'Choose', ['A', 'B'], 0, 'Example']] };
        return { rows: [{ at: Date.now(), package: 'node', owner: 'test-user', deviceRef: 'abc', event: 'verified' }] };
      };
    });
    await p.addScriptTag({ content: asset('officer.js') });
    await p.locator('#officer-panel > summary').press('Enter');
    await p.fill('#of-code', '123456');
    await p.locator('#of-view').press('Enter');
    assert.match(await p.innerText('#of-results'), /test-user/);
    assert.equal(await p.inputValue('#of-code'), '');
    await p.emulateMedia({ media: 'print' });
    assert.equal(await p.locator('#of-results').isVisible(), false);
    await p.emulateMedia({ media: 'screen' });
    await p.fill('#of-code', '123456');
    await p.locator('#of-course').press('Enter');
    assert.doesNotMatch(await p.innerText('#of-results'), /test-user/);
    await p.locator('#of-results button').first().press('Enter');
    await p.locator('#of-results button').last().press('Enter');
    assert.match(await p.innerText('#of-results'), /1 of 1/);
    assert.deepEqual(
      await p.evaluate(async () =>
        (
          await window.axe.run('#officer-panel', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target]),
      ),
      [],
    );
    await p.locator('#officer-panel > summary').press('Enter');
    await p.waitForFunction(() => !document.getElementById('of-results').textContent);
    assert.deepEqual(errors, []);
    await p.close();
    console.log('Governance, 2FA and sanitized output passed at', width);
  }
} finally {
  await b.close();
}

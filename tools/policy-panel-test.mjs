// Keyboard and phone layout rehearsal using the actual Admin panels.
// Flow: load fixtures, submit a group proposal and remove protected data.
// Works with: policy.js and home.html.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const browser = await chromium.launch();
try {
  for (const width of [320, 390, 1180]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    page.setDefaultTimeout(3500);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const html = readFileSync('web/public/home.html', 'utf8');
    const section = html.slice(
      html.indexOf('<details class="panel gap" id="phone-panel"'),
      html.indexOf('<details class="panel gap" id="officer-panel"'),
    );
    await page.setContent(
      '<!doctype html><html lang="en"><title>Policies</title><body><main class="page"><h1>Team</h1>' +
        section +
        '</main></body></html>',
    );
    for (const file of ['admin', 'policy']) await page.addStyleTag({ path: 'web/public/' + file + '.css' });
    await page.evaluate(() => {
      window.Suite = {
        who: Promise.resolve({ role: 'admin' }),
        err: (e) => {
          throw e;
        },
        el: (tag, cls, text) => {
          const el = document.createElement(tag);
          el.textContent = text;
          return el;
        },
        invoke: async (_, a) => {
          if (_ === 'web_lost_phone') {
            window.recovery = a;
            return { sessions: 2, phones: 1, pairs: 0, orders: 0, jobs: 0, intake: 0, contracts: 0, claimed: 1 };
          }
          if (a.action === 'status') return { enabled: true, review: true };
          if (a.action === 'plan') window.proposal = a.plan;
          return {
            people: [{ id: 'user', name: 'demo' }],
            plan: { groups: [], rules: [] },
            requests: [],
            version: 0,
            catalog: { review: ['codex', 'lmstudio'] },
            help: [['Review', 'Two approvals are required.']],
          };
        },
      };
    });
    for (const file of ['phone', 'policy']) await page.addScriptTag({ path: 'web/public/' + file + '.js' });
    const pick = (text) => page.getByText(text, { exact: true }).press('Enter');
    await pick('Phone notifications and lost phone');
    await pick('Lost phone? Secure my account');
    await page.fill('#phone-fresh', '000000');
    await pick('Secure my account');
    assert.equal(await page.evaluate(() => window.recovery), undefined);
    await page.locator('#phone-recover input[type=checkbox]').check();
    await pick('Secure my account');
    await page.getByText(/Signed out 2 other sessions/).waitFor();
    assert.equal(await page.inputValue('#phone-fresh'), '');
    await pick('Phone notifications and lost phone');
    await pick('Team policies and exceptions');
    await page.fill('#policy-code', '000000');
    await pick('Review policies');
    await pick('Propose a change');
    await pick('Include inactivity policy in draft');
    await page.getByLabel('Group name').fill('Developers');
    await page.getByLabel('Members (select all who belong)').selectOption('user');
    await pick('Save group in draft');
    await page.getByLabel('Codex', { exact: true }).check();
    await pick('Apply template to draft');
    await page.getByLabel('Reason for the change').fill('Training the team');
    await page.fill('#policy-code', '000000');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow ' + width);
    await pick('Submit for EA and Security review');
    assert.deepEqual(await page.evaluate(() => window.proposal), {
      idle: { pause: 30, archive: 90 },
      groups: [{ name: 'Developers', members: ['user'] }],
      rules: [{ key: 'review', allow: ['codex'], group: 'Developers' }],
    });
    await pick('Ask Samantha · private training');
    await page.getByLabel('Search by topic or question').fill('review');
    await page.getByText('Two approvals are required.').waitFor();
    await pick('Clear private view');
    assert.equal(await page.innerText('#policy-work'), '');
    const mission = readFileSync('web/public/missions.html', 'utf8');
    await page.setContent(
      '<!doctype html><html lang="en"><title>Art</title><main class="page">' +
        mission.slice(
          mission.indexOf('<details id="art-panel"'),
          mission.indexOf('<section class="panel gap" id="lite-panel"'),
        ) +
        '</main></html>',
    );
    await page.addStyleTag({ path: 'web/public/admin.css' });
    await page.evaluate(() => {
      window.Suite = {
        who: Promise.resolve({ role: 'admin' }),
        invoke: async (_, a) => {
          if (a.action === 'spaces')
            return { spaces: [{ id: 'test', name: 'Star Flight', automatic: false }], admin: true, scanner: true };
          if (a.action === 'list')
            return [
              {
                id: 'mock',
                name: 'Blue shuttle',
                state: 'review',
                reason: 'Similar image',
                own: true,
                parts: { original: {} },
                rights: 'Original work',
              },
            ];
          throw Error('Unexpected operation');
        },
      };
    });
    await page.addScriptTag({ path: 'web/public/art.js' });
    await pick('Enterprise art library');
    await pick('Submit production artwork');
    await page.getByText('Blue shuttle').waitFor();
    await page.selectOption('#art-filter', 'review');
    await page
      .locator('#art-original')
      .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from('test GPSLatitude') });
    await page.check('#art-ready');
    await pick('Check for duplicates and submit');
    await page.getByText(/Embedded metadata found/).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'art overflow ' + width);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Policy workflow passed at', width);
  }
} finally {
  await browser.close();
}

// Exercise the Client Lobby only with local synthetic records and capture review candidates.
// Flow: block all network traffic, render each role, drive keyboard paths and check WCAG A/AA.
// Works with: lobby.js, shell.js, build.yml and package.json.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
// Synthetic example that never connects to a live client.
const demo = {
  id: 'demo',
  name: 'Orchard orders',
  client: 'Sample program',
  approved: true,
  total: 10,
  done: 7,
  passed: 4,
  waiting: 2,
  failed: 1,
  metrics: { team: 400, hours: 12, ai: 6, budget: 30, cloud: 10, tokens: 4000, users: 25, cloudHours: 18 },
  asOf: '2026-01-01',
};
const story = {
  id: 'entry',
  form: { title: 'Mobile order pickup', program: 'Sample program' },
  history: [],
  changed: '2026-01-01',
  state: 'review',
};
const update = {
  id: '42',
  mission: 'demo',
  title: 'Faster checkout',
  note: 'Scan one label to find an order.',
  made: '2026-01-02',
  published: '2026-01-02',
};
const shots = process.argv.includes('--shots');
const browser = await chromium.launch(process.argv.includes('--edge') ? { channel: 'msedge' } : {});
try {
  for (const width of [320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 880 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', (ex) => {
      console.log(ex.message);
      errors.push(ex.message);
    });
    let role = 'client';
    const calls = [];
    let saved;
    await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { value: undefined }));
    await page.addInitScript(() => localStorage.setItem('ds.web.walkoffer.off', '1'));
    await page.route('**/*', (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (u.origin !== 'http://localhost') return route.abort();
      if (u.pathname === '/api/state') return route.fulfill({ json: { signedIn: true, csrf: 'demo' } });
      if (u.pathname.startsWith('/api/invoke/')) {
        const cmd = u.pathname.split('/').pop(),
          args = req.postDataJSON();
        if (cmd === 'web_lobby') calls.push(args);
        if (cmd === 'web_lobby' && args.action === 'draft') saved = { ...story, ...args, state: 'draft', version: 1 };
        if (cmd === 'web_lobby' && args.action === 'submit') saved = undefined;
        const client = role === 'client' || !!args.as;
        const value =
          cmd === 'web_whoami'
            ? {
                role,
                name: 'Example',
                clients: true,
                perms: role === 'admin' ? ['clients_manage', 'missions_make'] : [],
              }
            : cmd === 'web_lobby'
              ? {
                  role: client ? 'client' : role,
                  viewer: args.as ? 'Sample client' : '',
                  missions: [client ? demo : { ...demo, policy: { mode: 'dual', id: '0' } }],
                  requests: [saved || story],
                  updates: client ? [update] : [{ ...update, published: null, author: 'Example', votes: [] }],
                  ...(!client ? { audit: [], people: [{ id: 'sample', name: 'Sample client' }], clients: [] } : {}),
                }
              : 0;
        return route.fulfill({ json: { value } });
      }
      const file = path.resolve(
        u.pathname.startsWith('/web/') ? 'web/public' : 'ui',
        u.pathname.replace(/^\/(web\/)?/, ''),
      );
      if (!file.startsWith(process.cwd() + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
        return route.abort();
      return route.fulfill({ path: file });
    });
    // Check the current view and reject any sideways scrolling or WCAG violations.
    async function scan(label) {
      await page.evaluate(() => document.fonts.ready);
      const bad = await page.evaluate(async () =>
        (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(
          (x) => [x.id, x.nodes.slice(0, 2).map((y) => y.target)],
        ),
      );
      assert.deepEqual(bad, [], label + ' ' + JSON.stringify(bad));
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        label + ' overflow ' + width,
      );
      if (shots && width === 320 && label === 'intake-1') {
        fs.mkdirSync('review-candidates', { recursive: true });
        await page.locator('.guided').screenshot({ path: 'review-candidates/mobile.png', animations: 'disabled' });
      }
      if (shots && width === 1280) {
        fs.mkdirSync('review-candidates', { recursive: true });
        await page.locator('#main').screenshot({
          path: 'review-candidates/' + label + '.png',
          animations: 'disabled',
          style: '.top,.ds-search,body > :not(main),#main > .quiet { visibility:hidden !important; }',
        });
      }
    }
    // Test the real shell and signed-in page, only replacing the server data.
    async function open() {
      await page.goto('http://localhost/web/lobby.html');
      await page.locator('#lobby').waitFor();
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
    }
    await open();
    await scan('dashboard');
    await page.getByRole('searchbox', { name: 'Ask Samantha' }).fill('orchard');
    await page.getByRole('searchbox', { name: 'Ask Samantha' }).press('Enter');
    await page.locator('.ds-results a[href="#mission-demo"]').waitFor();
    await page.getByRole('button', { name: 'Close results' }).click();
    await page.getByRole('button', { name: /Start a Mission/ }).press('Enter');
    assert.equal(await page.locator('#lobby [required]').count(), 1);
    await page.getByRole('button', { name: /Ask Samantha for a suggestion/ }).click();
    await page.getByText(/What would you call this in a meeting/).waitFor();
    assert.equal(await page.getByLabel(/short name/).inputValue(), '');
    await page.getByLabel(/short name/).fill('Test a sample order');
    await page.getByRole('button', { name: 'Full form' }).click();
    assert.equal(await page.locator('#lobby [required]').count(), 6);
    await page.getByLabel(/current tool/).selectOption('Maybe');
    await page.getByLabel(/tool could we improve/).fill('Order tracker');
    await scan('full-form');
    await page.getByRole('button', { name: 'Guided', exact: true }).click();
    assert.equal(await page.getByLabel(/short name/).inputValue(), 'Test a sample order');
    for (let i = 1; i <= 13; i++) {
      await scan('intake-' + i);
      if (i === 3) {
        await page.getByRole('button', { name: 'Save draft and exit' }).click();
        await page.getByRole('button', { name: 'Continue draft' }).click();
        assert.equal(await page.locator('.guided h2').textContent(), 'Question 3 of 13');
        assert.equal(
          await page.getByRole('button', { name: 'Guided', exact: true }).getAttribute('aria-pressed'),
          'true',
        );
      }
      for (const t of await page.locator('#lobby [required]').all()) await t.fill('Test a sample order');
      await page.getByRole('button', { name: i === 13 ? 'Review request' : 'Continue', exact: true }).press('Enter');
    }
    await page.getByText('Order tracker', { exact: false }).last().waitFor();
    await scan('review');
    await page.getByRole('button', { name: /Edit Could a current tool/ }).click();
    await page.getByLabel(/current tool/).selectOption('No');
    await page.getByRole('button', { name: 'Return to review' }).press('Enter');
    assert.equal(await page.getByText('Order tracker').count(), 0);
    assert.equal(
      calls.some((c) => c.action === 'submit'),
      false,
    );
    await page.getByRole('button', { name: 'Submit to EA' }).press('Enter');
    await page.getByRole('button', { name: /Start a Mission/ }).waitFor();
    assert.equal(calls.filter((c) => c.action === 'submit').length, 1);
    assert.equal('reuse' in calls.find((c) => c.action === 'submit').form, false);
    role = 'admin';
    await open();
    await page.locator('#update-42 summary').first().press('Enter');
    await scan('approval');
    await page.getByText("Prepare What's New", { exact: true }).click();
    const bundle = {
      format: 'ds-review-1',
      title: 'Guided intake',
      note: 'Save an idea and continue at the same question.',
      alt: 'Guided intake with a sample answer and a Continue button.',
      image:
        shots && width === 1280
          ? fs.readFileSync('review-candidates/intake-1.png').toString('base64')
          : 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    };
    const contents = JSON.stringify(bundle);
    await page
      .getByLabel('Import review draft')
      .last()
      .setInputFiles({ name: 'example.json', mimeType: 'application/json', buffer: Buffer.from(contents) });
    await page.getByText('Draft loaded. Check all text and the screenshot before sending.').waitFor();
    assert.equal(await page.getByLabel('Release title').last().inputValue(), bundle.title);
    assert.equal(
      calls.some((call) => call.action === 'release'),
      false,
    );
    await scan('prepared');
    if (shots && width === 1280) fs.writeFileSync('review-candidates/whats-new.json', contents);

    await page.getByLabel('Client account').selectOption('sample');
    await page.getByRole('button', { name: 'Client View', exact: true }).click();
    await page.getByText(/Viewing as Sample client/).waitFor();
    assert.equal(await page.locator('#lobby input,#lobby select, #lobby textarea').count(), 0);
    await scan('client-view');
    await page.getByRole('button', { name: 'Exit Client View' }).click();
    await page.getByLabel('Client account').waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Client Lobby keyboard, privacy, width and axe checks passed', width);
  }
} finally {
  await browser.close();
}

// Test the real settings markup with a synthetic local crew and no network.
// Flow: apply, reload, undo, reject invalid palettes and reset personal styles.
// Works with: ui/theme.js, ui/index.html and app-tours.css.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const browser = await chromium.launch(process.argv.includes('--edge') ? { channel: 'msedge' } : {});
try {
  const page = await browser.newPage({ viewport: { width: 860, height: 680 } });
  page.setDefaultTimeout(3200);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { value: undefined }));
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== 'http://localhost') return r.abort();
    const name = u.pathname.slice(1);
    if (name.endsWith('.js') && name !== 'theme.js') return r.abort();
    const file = path.resolve('ui', name);
    if (!file.startsWith(path.resolve('ui') + path.sep) || !fs.existsSync(file)) return r.abort();
    return r.fulfill({ path: file });
  });
  // Limit the fixture to the real settings component.
  async function open() {
    await page.goto('http://localhost/index.html');
    await page.evaluate(() => {
      const el = document.getElementById('personal-theme');
      if (!el) throw Error('Missing theme controls');
      document.body.replaceChildren(el);
      el.open = true;
    });
  }
  await open();
  const q = (id) => page.locator('#theme-' + id);
  assert.deepEqual(
    await q('role')
      .locator('option')
      .evaluateAll((options) => options.map((option) => option.value).sort()),
    [
      'accessibility',
      'art',
      'build',
      'captain',
      'coordinate',
      'help',
      'integrity',
      'interface',
      'performance',
      'review',
      'security',
      'sound',
      'test',
    ],
  );
  await q('role').selectOption('art');
  await q('nickname').fill('Samantha');
  assert.ok(await q('apply').isDisabled());
  await q('nickname').fill('Indigo');
  await q('heading').fill('#151321');
  assert.ok(await q('apply').isDisabled());
  await q('heading').fill('#cff9ff');
  await q('image').setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: Buffer.from('<svg/>') });
  await page.getByText(/Choose a valid PNG/).waitFor();
  await q('image').setInputFiles({
    name: 'face.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await page.locator('#theme-preview img').waitFor();
  await q('apply').click();
  await open();
  assert.equal(await page.evaluate(() => window.DSTheme.name('art', 'Chroma')), 'Indigo');
  assert.equal(await page.evaluate(() => window.DSTheme.name('sam', 'Samantha')), 'Samantha');
  await q('brief').locator(':scope > summary').click();
  await page.getByText('Use my assigned AI instead').click();
  await q('reply').fill('{"heading":"javascript:alert(1)","sam":"other"}');
  await q('import').click();
  assert.equal(await q('heading').inputValue(), '#cff9ff');
  await q('reply').fill('{"heading":"#ffddae"}');
  await q('import').click();
  assert.equal(await q('heading').inputValue(), '#ffddae');
  await q('apply').click();
  await q('undo').click();
  assert.equal(await q('heading').inputValue(), '#cff9ff');
  await q('idea').fill('Deep ocean with gold accents');
  await q('suggest').click();
  assert.equal(await q('accent').inputValue(), '#ffdb87');
  assert.equal(await q('bg').inputValue(), '#051d29');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--tb-heading')), '#cff9ff');
  await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
  for (const width of [320, 860, 1180]) {
    await page.setViewportSize({ width, height: 780 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const failures = await page.evaluate(async () =>
      (
        await window.axe.run(document.querySelector('#personal-theme'), {
          runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        })
      ).violations.map((v) => [v.id, v.nodes[0].target]),
    );
    assert.deepEqual(failures, []);
  }
  if (process.argv.includes('--shot')) {
    await page.getByText('Use my assigned AI instead').click();
    await page.setViewportSize({ width: 1180, height: 1360 });
    await page.locator('#personal-theme').screenshot({ path: '../theme.png' });
  }
  await q('reset').click();
  await open();
  assert.equal(await page.evaluate(() => window.DSTheme.name('art', 'Chroma')), 'Chroma');
  assert.deepEqual(errors, []);
  console.log('Theme Builder controls, safety, reload, undo, width and accessibility passed');
} finally {
  await browser.close();
}

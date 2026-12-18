// Verify that signing guidance cannot authorize a release or leak between Missions.
// Flow: simulate prototype, missing, connected and delayed Mission responses in Chromium.
// Works with: ui/signing.js and the Missions panel in ui/index.html.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const html = readFileSync('ui/index.html', 'utf8').match(/<details id="sign-guide"[\s\S]*?<\/details>/);
assert.ok(html, 'Signing guide missing');
const browser = await chromium.launch(process.argv.includes('--edge') ? { channel: 'msedge' } : {});
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  page.setDefaultTimeout(3500);
  await page.route('http://localhost/**', (route) => route.fulfill({ contentType: 'text/html', body: html[0] }));
  await page.goto('http://localhost/');
  await page.evaluate(() => {
    window.calls = [];
    window.__TAURI__ = {
      core: {
        invoke: async (cmd, args) => {
          window.calls.push([cmd, args]);
          if (cmd !== 'prototype_action') return;
          const id = args.request.mission;
          if (id === 'missing') throw Error('secret detail');
          if (id === 'slow')
            await new Promise((resolve) => {
              window.finish = resolve;
            });
          return { prototype: id === 'demo' };
        },
      },
    };
  });
  await page.addScriptTag({ path: 'ui/signing.js' });
  // Open the selected Mission guide using only the keyboard.
  async function choose(id, repo = 'owner/project') {
    await page.evaluate(([id, repo]) => window.SigningGuide.select({ id, name: id, repo }), [id, repo]);
    await page.locator('summary').press('Enter');
  }
  const status = page.locator('#sign-status');
  await choose('demo');
  await status.getByText(/local only/i).waitFor({ timeout: 2500 });
  assert.equal(await page.locator('button:visible').count(), 0);
  await choose('missing');
  await status.getByText(/could not check/i).waitFor({ timeout: 2500 });
  assert.doesNotMatch(await status.innerText(), /secret/);
  await choose('slow');
  await page.waitForFunction(() => window.finish);
  await choose('real');
  await page.getByRole('button', { name: 'Windows' }).click();
  await page.evaluate(() => window.finish());
  const step = page.locator('#sign-step');
  assert.match(await step.innerText(), /Microsoft.CodeSigning/);
  await page.getByRole('button', { name: 'Open Azure' }).click();
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), ['signing_site', { site: 'azure' }]);
  await page.locator('#sign-next').click();
  assert.match(await step.innerText(), /Identity Verifier/);
  await page.getByRole('button', { name: 'macOS' }).click();
  assert.match(await step.innerText(), /Developer ID Application/);
  await page.getByRole('button', { name: 'Open Apple Developer' }).click();
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), ['signing_site', { site: 'apple' }]);
  await page.locator('#sign-next').click();
  await page.locator('#sign-back').click();
  assert.match(await step.innerText(), /Developer ID Application/);
  await page.locator('#sign-next').click();
  await page.locator('#sign-next').click();
  await page.locator('#sign-open').click();
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), [
    'mission_repo_page',
    { id: 'real', page: 'environments' },
  ]);
  await page.locator('#sign-next').click();
  assert.match(await step.innerText(), /OpenSSL/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => (window.copied = text) },
    });
  });
  const copy = page.getByRole('button', { name: 'Copy Mac import script' });
  await copy.click();
  const script = await page.evaluate(() => window.copied);
  const release = readFileSync('tools/sign-mac.sh', 'utf8').replaceAll('\r', '');
  assert.ok(
    script.includes(release.slice(release.indexOf('[[ "$APPLE_TEAM_ID"'), release.indexOf('mkdir verified-mac'))),
  );
  assert.doesNotMatch(script, /DreamSuite Harness Studio|notarytool|gh release|APPLE_PASSWORD/);
  assert.match(script, /RUNNER_ENVIRONMENT/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: null }));
  await copy.click();
  await page.getByText(/Select and copy/).waitFor();
  assert.equal(
    await page
      .locator('#sign-source')
      .innerText()
      .then((v) => v.trim()),
    script.trim(),
  );
  await page.locator('#sign-next').click();
  assert.match(await step.innerText(), /Gatekeeper/);
  assert.equal(await page.locator('#sign-source').isVisible(), false);
  await page.locator('#sign-back').click();
  await page.getByRole('button', { name: 'Windows' }).click();
  assert.equal(await page.locator('#sign-copy').isVisible(), false);
  await choose('offline', '');
  await page.getByRole('button', { name: 'Windows' }).click();
  await page.locator('#sign-next').click();
  await page.locator('#sign-next').click();
  assert.equal(await page.locator('#sign-open').isVisible(), false);
  assert.match(await step.innerText(), /No repository/);
  await page.locator('#sign-next').click();
  assert.match(await step.innerText(), /Get-AuthenticodeSignature/);
  assert.equal(await page.locator('#sign-next').isDisabled(), true);
  assert.equal(await page.locator('input,textarea').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // A successful launch can restore the chosen platform once after reload.
  await page.evaluate(() => window.SigningGuide.plan('fresh', 'macOS'));
  await page.evaluate(() => window.SigningGuide.select({ id: 'fresh', name: 'Fresh' }));
  await step.getByText(/Developer ID Application/).waitFor({ timeout: 2500 });
  assert.equal(await page.locator('details').evaluate((d) => d.open), true);
  await page.evaluate(() => window.SigningGuide.plan('demo', 'Windows'));
  await page.evaluate(() => window.SigningGuide.select({ id: 'demo', name: 'Demo' }));
  await status.getByText(/local only/i).waitFor({ timeout: 2500 });
  assert.equal(await page.locator('button:visible').count(), 0);
  console.log('Mission signing guide passed');
} finally {
  await browser.close();
}

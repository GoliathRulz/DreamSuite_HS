// THE PHONE FIT TEST. Opens every web Admin page (web/public/*.html) in Chromium at every core touch device of the
// Harness Kit's device matrix (kit/adaptive/devices.json: the phones upright and sideways, the Galaxy S23 Ultra among
// them, and the tablets), dressed as that device (its size, touch and user agent), and checks that each page fits it:
//   - nothing scrolls sideways and no element reaches past the screen's right edge;
//   - the page fills the screen top to bottom (no strip of the browser's own colour under it);
//   - the matrix still holds the Galaxy S23 Ultra both ways, a standard device every build designs to.
// The pages load signed out (every /api/ call answers 401), which is what a phone sees before it signs in.
// Flow: read the matrix and the pages -> serve web/public and ui/ from a made-up address -> measure each page at each
// device -> print each fault in one plain sentence -> exit 1 on any. Run with npm test.
// Works with: kit/adaptive/devices.json (from the Harness Kit, npm run kit:sync), web/public/*.html, admin.css,
// start.css, web/server/lib/routes.mjs (the same /web/ and ui/ layout), tools/check-web-admin.mjs.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The repository, the two served folders, the made-up address and the file types served.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'web', 'public');
const UI = path.join(ROOT, 'ui');
const ORIGIN = 'http://admin.local';
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};
// The devices the build must fit: every core device with a touch screen, and the two that must stay in it.
const MATRIX = JSON.parse(fs.readFileSync(path.join(ROOT, 'kit', 'adaptive', 'devices.json'), 'utf8'));
const DEVICES = MATRIX.devices.filter((d) => d.touch && d.tiers.includes('core'));
const MUST = ['galaxy-s23ultra-up', 'galaxy-s23ultra-side'];
const faults = [];

// Answers one request from the made-up address: /api/ is signed out, /web/ is web/public, the rest is ui/.
function serve(route) {
  const p = decodeURIComponent(new URL(route.request().url()).pathname);
  if (p.startsWith('/api/'))
    return route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"sign in"}' });
  const file = p.startsWith('/web/') ? path.join(PUB, p.slice(5)) : path.join(UI, p.slice(1));
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ status: 200, contentType: type, body: fs.readFileSync(file) });
}

// Measures the page as it stands: its sideways scroll, the first things past the right edge, and its height.
function measure() {
  const de = document.documentElement;
  const past = [...document.querySelectorAll('body *')]
    .filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.right > de.clientWidth + 1 && getComputedStyle(e).position !== 'fixed';
    })
    .slice(0, 3)
    .map((e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className ? '.' + String(e.className) : ''));
  return { scroll: de.scrollWidth, width: de.clientWidth, tall: de.scrollHeight, high: innerHeight, past };
}

// Measures a page once it stays put: a signed-in page sent to the sign-in page by its 401 is measured where it lands.
async function settled(page) {
  for (let i = 0; ; i++) {
    try {
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);
      return await page.evaluate(measure);
    } catch (e) {
      if (i >= 3 || !/context was destroyed|navigat/i.test(e.message)) throw e;
    }
  }
}

// Opens every page at every device and records each fault.
async function checkChat(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let polls = 0;
  await page.route(ORIGIN + '/**', (route) => {
    const u = new URL(route.request().url()).pathname;
    if (u === '/api/state') return route.fulfill({ json: { signedIn: true, csrf: 'fixture' } });
    if (u.endsWith('/web_whoami'))
      return route.fulfill({ json: { value: { role: 'owner', name: 'Sample', perms: ['chat_use'] } } });
    if (u.endsWith('/web_chats'))
      return route.fulfill({ json: { value: [{ id: 1, kind: 'mission', name: 'Test', unread: ++polls }] } });
    if (u.startsWith('/api/')) return route.fulfill({ status: 503, json: { error: 'offline' } });
    return serve(route);
  });
  await page.goto(ORIGIN + '/web/chat.html');
  const item = page.locator('#c-list button').first();
  await item.focus();
  await page.waitForFunction(() => document.querySelector('#c-list .count')?.textContent === '2');
  if (!(await item.evaluate((b) => document.activeElement === b))) faults.push('Chat refresh lost focus');
  await page.click('button.menu');
  await page.click('.nav .out');
  await page.waitForTimeout(500);
  if (
    !page.url().endsWith('/chat.html') ||
    !(await page.locator('#err').isVisible()) ||
    !/sign out/i.test(await page.innerText('#err'))
  )
    faults.push('Sign out failure was hidden');
  await page.close();
}
// Check every profile in the matrix.
async function main() {
  for (const id of MUST)
    if (!DEVICES.some((d) => d.id === id)) faults.push('kit/adaptive/devices.json: ' + id + ' is not a core device');
  const pages = fs.readdirSync(PUB).filter((f) => f.endsWith('.html'));
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
  const browser = await chromium.launch();
  await checkChat(browser);
  console.log('Chat interaction faults', faults);
  try {
    for (const d of DEVICES) {
      const ctx = await browser.newContext({
        viewport: { width: d.w, height: d.h },
        isMobile: d.agent !== 'ipad-desktop',
        hasTouch: true,
        userAgent: MATRIX.agents[d.agent],
      });
      await ctx.route(ORIGIN + '/**', serve);
      for (const file of pages) {
        const page = await ctx.newPage();
        await page.goto(ORIGIN + '/web/' + file, { waitUntil: 'networkidle' });
        const m = await settled(page);
        const where = d.name + ' (' + d.w + ' x ' + d.h + '), web/public/' + file;
        if (m.scroll > m.width + 1)
          faults.push(where + ': scrolls sideways (' + m.scroll + ' wide on ' + m.width + '): ' + m.past.join(', '));
        if (m.tall < m.high - 1) faults.push(where + ': stops ' + (m.high - m.tall) + ' px short of the screen bottom');
        await page.close();
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  for (const f of faults) console.error('phone fit: ' + f);
  if (faults.length) process.exit(1);
  console.log('phone fit: ' + pages.length + ' pages fit ' + DEVICES.length + ' core touch devices, signed out');
}

await main();

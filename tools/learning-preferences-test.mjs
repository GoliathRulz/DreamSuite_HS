// Exercise caption selection, private links and clean panel closure with no account or network.
// Flow: sign in to a synthetic learner, choose a language, inspect links and forget the preference.
// Works with: home.html, learning.js and learning.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const browser = await chromium.launch();
try {
  const markup = readFileSync('web/public/home.html', 'utf8');
  const start = markup.indexOf('<details class="panel gap" id="learning">');
  assert.ok(start > 0);
  for (const width of [320, 1180]) {
    const page = await browser.newPage({ viewport: { width, height: 860 } });
    await page.setContent(
      '<!DOCTYPE html><html lang="en"><title>Student</title><main>' +
        markup.slice(start, markup.indexOf('</details>', start) + 10) +
        '</main></html>',
    );
    await page.addStyleTag({ path: 'web/public/admin.css' });
    await page.evaluate(() => {
      let captions = 'default';
      window.Suite = {
        who: Promise.resolve(),
        invoke: async (method, args) => {
          if (method !== 'web_learning') throw Error('Unknown method');
          if (args.action === 'captions') captions = args.value;
          return { captions, items: [{ course: 1, lesson: 0, step: 0, done: false }], next: 101 };
        },
      };
    });
    await page.addScriptTag({ path: 'web/public/learning.js' });
    const header = page.locator('summary');
    await header.press('Enter');
    await page.locator('#learning-next a').waitFor();
    for (const code of ['ja', 'off', 'default']) {
      await page.selectOption('#learning-language', code);
      await page.locator('#learning-pref button').press('Enter');
      const fragment = code === 'default' ? '' : '&cc=' + code;
      for (const [selector, target] of [
        ['#learning-campus', 'campus'],
        ['#learning-next a', 'course=101'],
        ['#learning-list a', 'course=1'],
      ])
        assert.equal(
          await page.locator(selector).getAttribute('href'),
          'https://dreamsuitehe.com/university/#' + target + fragment,
        );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await header.press('Enter');
      await page.waitForFunction(() => !document.querySelector('#learning-next').childElementCount);
      await header.press('Enter');
      await page.locator('#learning-next a').waitFor();
      assert.equal(await page.inputValue('#learning-language'), code);
    }
    console.log('Account caption controls passed at', width);
    await page.close();
  }
} finally {
  await browser.close();
}

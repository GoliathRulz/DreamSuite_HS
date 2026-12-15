// adaptive.config.mjs - the device review for {{NAME}} (the kit's size walk, harness/adaptive/README.md). The lesson of
// this mission: one game that works on every phone, tablet and computer. Every screen a player reaches is listed here,
// and `npm run check:devices` looks at each one on every device size. Add a screen when you add one to the game.
// Flow: the kit serves this folder on 127.0.0.1, opens each screen below on each device and reports what is wrong.
// Works with: index.html, vr.html (only with VR on), style.css, src/game.js, harness.config.json (suite check:devices).
import fs from 'node:fs';
const play = (scene) => async (page) => {
  await page.click(`input[name="scene"][value="${scene}"]`);
  await page.click('.go');
  await page.waitForSelector('#title', { state: 'hidden' });
};
export default {
  name: "{{NAME}}",
  build: process.env.GIT_COMMIT || '',
  serve: ".",
  allowHosts: [],
  screens: [
    { name: 'title', path: '/index.html' },
    { name: 'space-base', path: '/index.html', setup: play('space') },
    { name: 'night-street', path: '/index.html', setup: play('street') },
    { name: 'deep-sea', path: '/index.html', setup: play('sea') },
    // The VR page, when this mission has VR on (DreamSuite leaves vr.html out of a mission without it).
    ...(fs.existsSync(new URL('./vr.html', import.meta.url)) ? [{ name: 'vr', path: '/vr.html' }] : []),
  ],
  lessons: './adaptive-lessons.json',
};

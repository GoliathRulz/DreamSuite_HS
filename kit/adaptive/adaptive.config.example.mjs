// Flow: Supply test pages, readiness signals and allowed exceptions to the device walk.
// Works with: the device matrix and adaptive layout reports.
/**
 * adaptive.config.example.mjs - describe your game to the Adaptive Framework. Copy it to adaptive.config.mjs beside the
 * kit and fill it in; ADAPTIVE-FRAMEWORK.md section 6 explains every field. Produced by the Harness Kit.
 *
 * Run:  node adaptive-run.mjs --config adaptive.config.mjs                  (the core matrix)
 *       node adaptive-run.mjs --config adaptive.config.mjs --tier full      (every device)
 *       node adaptive-run.mjs --config adaptive.config.mjs --transitions    (the turns and folds as well)
 */
export default {
  name: 'My Game',                       // shown on the report
  build: process.env.GIT_COMMIT || '',   // the build under test: a commit, a version; the history compares by it

  // Where the game runs. Either an address you started yourself (a dev server, a staging site you own) ...
  baseUrl: 'http://localhost:8080',
  // ... or a folder of static files the kit serves itself (path relative to this file):
  // serve: '../dist',

  // Calls to any other host are blocked and listed, so a test never sends anything out (analytics, ads, payments).
  // List a host here only if the game cannot draw without it (a font host, your own CDN).
  allowHosts: [],
  // blockExternal: false,               // only if you must let everything through; the report then cannot list them

  // A function run in the page that is true when a screen is ready to measure (optional, but it makes runs faster and
  // steadier). Without it the kit waits for load, fonts, entrances and a layout that holds still.
  ready: () => !document.querySelector('.loading') && (window.GAME_READY !== false),

  // Every screen and every state a player can reach. Bring each one to its FULLEST state: the longest names, the most
  // items, the open menu, the result sheet, the error message. An empty screen passes rules a full one fails.
  screens: [
    { name: 'title', path: '/' },
    { name: 'menu', path: '/', setup: async (page) => { await page.click('#play'); } },
    { name: 'settings-open', path: '/', setup: async (page) => { await page.click('#settings'); } },
    {
      name: 'in-match', path: '/?seed=42',
      setup: async (page) => { await page.click('#play'); await page.waitForSelector('canvas'); },
      ready: () => window.game && window.game.state === 'playing',
    },
    { name: 'results', path: '/?demo=results' },
    { name: 'long-names', path: '/?demo=longest' },   // a test page with the longest text every box can show
  ],

  // Player states to run every screen in (each gets its own column on the report). Leave out for one 'guest' state.
  variants: [
    { name: 'guest' },
    { name: 'signed-in', setup: async (page, { base }) => {
      // sign in a TEST account only, never a real player's; read its password from the environment, never from a file
      await page.evaluate(() => localStorage.setItem('demo-signed-in', '1'));
      await page.reload();
    } },
    // the largest text size the game's own bigger-text choice offers (section 2.4); without one the run says NOT RUN
    { name: 'largest-text', bigText: true, setup: async (page) => {
      await page.evaluate(() => localStorage.setItem('demo-text-size', 'largest'));
      await page.reload();
    } },
  ],

  // The turn and the fold (with --transitions): the same page, no reload, the same game state, through N cycles.
  transitions: [
    { from: 'iphone-14-up', to: 'iphone-14-side-l', screen: 'in-match' },
    { from: 'fold-closed-up', to: 'fold-open-side', screen: 'in-match', cycles: 10 },
  ],
  // What "the same game state" means: a function returning something small that must not change through a turn.
  fingerprint: () => window.game ? { score: window.game.score, turn: window.game.turn, hand: window.game.hand.length } : null,

  // A game drawn on a canvas: tell the scan where its buttons and words are (page CSS px), so they are measured too.
  // canvas: () => window.game ? window.game.hitAreas() : null,   // { buttons: [{ name, l, t, r, b }], words: [{
  // name, size, l, t, r, b }] }

  // The scan's numbers. These are the framework's defaults: lower one only as a decision you write down.
  scan: {
    floor: 13, target: 44, touchTarget: 48, inputFloor: 16, slack: 1.5,   // floor at the normal text size; inputs 16 (iPhone zoom)
    passing: '.toast',                    // passing notes the scan ignores
    ignore: '#debug-overlay',             // layers that are not part of the game
    textExempt: '',                       // words allowed under the floor, each a decision written down
    targetExempt: '',                     // controls allowed under 44 px, each a decision written down
  },

  // Findings you have decided to keep, each with its reason and the date the decision runs out. They leave the count
  // and the verdict, appear on the report with the reason, and count again after the date.
  accept: [
    // { rule: 'AF-TEXT', key: 'small.legal', reason: 'the store requires this line; it is also on the About screen
    // at 18 px', until: 'YYYY-MM-DD' },
  ],

  // The report's work estimate (ESTIMATE ONLY: a planning rule of thumb). Leave out for the framework's defaults; once
  // a round of fixes has been timed (notes.json "actual"), the report says what to set scale to.
  // estimate: { scale: 1, hours: { 'AF-OVERLAP': 1.5, 'AF-STATE': 3 }, aiShare: 0.15, aiReview: 0.15 },

  // Where the lessons file lives (default: adaptive-lessons.json beside this file).
  lessons: './adaptive-lessons.json',
};

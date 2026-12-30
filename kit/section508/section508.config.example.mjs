// Flow: Supply the page targets and documented exceptions for accessibility checks.
// Works with: the accessibility runner and configured pages.
/**
 * section508.config.example.mjs - describe your pages to the Section 508 gate. Copy it to section508.config.mjs beside
 * the kit and fill it in, or add a `section508` block to your adaptive.config.mjs and use that file instead (the gate
 * reads the same baseUrl or serve, screens, ready and allowHosts). Produced by the Harness Kit.
 *
 * Run:  node s508-run.mjs --config section508.config.mjs
 */
export default {
  name: 'My Project',                    // shown on the report
  build: process.env.GIT_COMMIT || '',   // the build under test: a commit or a version

  // Where it runs: an address you started yourself, or a folder of static files the gate serves itself.
  baseUrl: 'http://localhost:8080',
  // serve: '../dist',

  // Calls to any other host are blocked and listed. List a host only if the page cannot draw without it.
  allowHosts: [],

  // Optional: true when a screen is ready to check.
  ready: () => !document.querySelector('.loading'),

  // Every screen and state a person can reach: open dialogs, menus, error messages and full lists included. A screen
  // not listed here is not tested, and the report says which were.
  screens: [
    { name: 'home', path: '/' },
    { name: 'settings-open', path: '/', setup: async (page) => { await page.click('#settings'); } },
    { name: 'form-errors', path: '/signup', setup: async (page) => { await page.click('button[type=submit]'); } },
  ],

  section508: {
    // Optional rules to require (RULES.md): 'S508-WCAG21', 'S508-REFLOW', 'S508-REDUCED'.
    optional: [],
    // The page's pause control for motion, when moving parts keep moving under reduced motion by design.
    // motion: { pause: '#pause-motion' },
    // Pre-check rules a person approved from s508-proposed.json: image-alt, input-image-alt, button-name, link-name,
    // label, html-has-lang. s508-lint.mjs checks them in changed files.
    precheck: [],
    // Helpful features this project offers, shown on the report (they never block).
    helpful: [],
    // Findings you decided to keep, each with its reason and the date the decision runs out.
    accept: [
      // { rule: 'S508-SCAN', screen: 'home', target: '#map', reason: 'the map has a text list right below it',
      // until: 'YYYY-MM-DD' },
    ],
  },
};

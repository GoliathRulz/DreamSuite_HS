// eslint.config.mjs - the JavaScript lint rules for the whole repository: ESLint's recommended rules, with the right
// globals for each part (the app's pages run in a browser window, the tools and the web server run in Node).
// Flow: npm run lint reads this file and checks every .js and .mjs file it does not ignore.
// Works with: package.json (lint), .prettierignore (the same generated and third-party files are left out).
import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'kit/**',
      'ui/vendor/**',
      'ui/avalon/**',
      'ui/voice/**',
      'ui/sam3d/**',
      'ui/help-pack.js',
      'ui/licenses.js',
      'ui/briefings.js',
      'ui/demo-data.js',
      'samples/**',
      'art/samantha/codex-prototype/**',
      '**/node_modules/**',
      'src-tauri/target/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['ui/**/*.js', 'web/public/**/*.js', 'src-tauri/desktop-part/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: { ...globals.browser } },
  },
  {
    // The app's 3D scenes load three.js as modules.
    files: ['ui/space.js', 'ui/chart3d.js', 'ui/sam3d.js', 'ui/character.js'],
    languageOptions: { sourceType: 'module' },
  },
  {
    // The starter Missions are small projects of their own: modules that run in a browser or Node.
    files: ['src-tauri/starters/**/*.js', 'src-tauri/starter/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['**/*.mjs', 'tools/**/*.js', 'web/server/**/*.js', 'src-tauri/engine/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
  },
  {
    // The page tests hand functions to the browser (page.evaluate), which run there with its globals.
    files: [
      'tools/*-test.mjs',
      'tools/help-shots.mjs',
      'tools/help-shape.mjs',
      'tools/samantha-voice.mjs',
      'web/test/**/*.mjs',
    ],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];

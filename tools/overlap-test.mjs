// Test parallel onboarding with synthetic evidence and a fake native picker.
// Flow: inspect, assign, compare, extend, decline and authorize at desktop and phone widths.
// Works with: ui/overlap.js, index.html, overlap.css and the guarded queue.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
// Use production markup including accessible labels.
const html = readFileSync('ui/index.html', 'utf8');
const modal = html.match(/<dialog id="parallel"[\s\S]+?<\/dialog>/)[0];
const browser = await chromium.launch();
try {
  for (const width of [320, 390, 1180]) {
    const p = await browser.newPage({ viewport: { width, height: 740 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.setContent(
      '<html lang="en"><title>Parallel flight</title><main><button id="parallel-open">Open</button><button id="parallel-start">Start</button>' +
        modal +
        '</main></html>',
    );
    for (const [, file] of html.matchAll(/<link rel="stylesheet" href="([^"]+\.css)"/g))
      await p.addStyleTag({ path: 'ui/' + file });
    await p.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
    await p.evaluate(() => {
      window.SamStage = { speak: (lines) => (window.lines = lines), hush: () => {} };
      window.calls = [];
      const state = {
        start: 0,
        streak: 0,
        version: 0,
        checks: [],
        roles: [{ id: 'build', bot: 'Bolt', title: 'Build', agents: [{ name: 'Codex', id: 'codex' }] }],
        picks: {},
        info: { repo: 'sample/demo', hints: { build: 'codex' }, processes: ['Makefile'], sources: ['AGENTS.md'] },
      };
      window.__TAURI__ = {
        core: {
          invoke: async (command, { request: r }) => {
            if (command !== 'mission_overlap' || (r.action !== 'view' && r.version !== state.version))
              throw Error('Stale request');
            window.calls.push(r.action);
            if (r.action === 'begin')
              Object.assign(state, { start: 1, name: r.name, outcome: '', until: 605000, checks: [], eligible: false });
            if (r.action === 'roles') state.picks = r.roles;
            if (r.action === 'compare') state.checks.push({ at: 1, matched: false });
            if (r.action === 'extend') state.until += 604800;
            if (r.action === 'decline') state.outcome = 'Declined';
            if (r.action === 'approve') state.outcome = 'orchard';
            if (window.ready) state.eligible = true;
            state.version++;
            return structuredClone(state);
          },
        },
      };
    });
    await p.addScriptTag({ path: 'ui/overlap.js' });
    const press = (name) => p.getByRole('button', { name, exact: true }).click({ timeout: 4000 });
    // Exercise WCAG A/AA rules on the open dialog and check narrow reflow.
    async function audit() {
      const issues = await p.evaluate(async () => {
        const report = await window.axe.run(document.getElementById('parallel'), {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
        });
        const dialog = document.getElementById('parallel');
        return [
          dialog.scrollWidth - dialog.clientWidth,
          ...report.violations.map((v) => v.id + ' ' + v.nodes[0].target),
        ];
      });
      assert.deepEqual(issues, [0]);
    }
    await press('Open');
    await audit();
    await p.getByLabel('New Mission name').fill('Orchard');
    await press('Choose existing project');
    await audit();
    await press('Fill suggested roles');
    assert.equal(await p.locator('select').inputValue(), 'codex');
    await press('Decision options');
    assert.match(await p.locator('#parallel-note').innerText(), /Save your role changes/);
    await press('Save roles and continue');
    await press('Create verified practice copy');
    assert.equal(await p.evaluate(() => window.calls.at(-1)), 'practice');
    await audit();
    assert.ok(await p.getByRole('button', { name: 'Compare two files' }).isDisabled());
    await p.getByRole('checkbox').check();
    await press('Compare two files');
    assert.match(await p.locator('#parallel-body').innerText(), /Mismatch/);
    await press('Review decisions');
    await audit();
    assert.equal(await p.getByText('Authorize cutover').count(), 0);
    await press('Extend seven days');
    await press('Review decisions');
    await press('Decline cutover');
    await press('Confirm decline and close trial');
    await p.keyboard.press('Escape');
    await press('Start');
    await p.getByLabel('New Mission name').fill('Orchard');
    await press('Choose existing project');
    await p.evaluate(() => (window.ready = true));
    await press('Save roles and continue');
    await press('Review decisions');
    await audit();
    await p.getByLabel('Fresh 2FA Auth Code').fill('123456');
    await press('Read with Samantha');
    assert.ok(!(await p.evaluate(() => window.lines.join(' '))).includes('123456'));
    await p.getByLabel('Confirm Mission name').fill('Orchard');
    await press('Authorize cutover');
    assert.equal(await p.evaluate(() => window.calls.at(-1)), 'approve');
    assert.deepEqual(errors, []);
    await p.close();
    console.log('Parallel onboarding passed at ' + width);
  }
} finally {
  await browser.close();
}

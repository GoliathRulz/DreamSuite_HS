// THE SETUP WIZARD WALK. Drives ui/wizard.js in Chromium the way a person would, pressing its buttons with the mouse,
// against a stand-in for the app's commands that keeps state like the real one: Set it all up, Your Admin, AI helpers
// (Connect, then Test), Put it on GitHub (repository, key, Send it up), GitHub settings (each one, Done, save all
// four), to You are all set. Then the ways a person gets stuck at Send it up: a key that cannot see the repository, one
// without the Workflows permission, one GitHub no longer takes; each must open the popup and the key part, and a new
// key must get the push through. And Send it up making the label versus the label step's own button.
// Flow: one fresh page per walk; every step asserts the page title and the buttons a person would see next.
// Works with: ui/wizard.js, ui/app.js (DS.check), lib.rs commands named in the stand-in. Run with npm test.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The repository and window folders, the made-up address the pages load from, and the file types served.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'ui');
const ORIGIN = 'http://app.local';
const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg',
};

// Serves a file from ui/ for the fake origin, refusing anything outside that folder.
async function serve(route) {
  const file = path.join(UI, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!file.startsWith(UI + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
    return route.fulfill({ status: 404, body: '' });
  return route.fulfill({
    body: fs.readFileSync(file),
    contentType: TYPES[path.extname(file)] || 'application/octet-stream',
  });
}

// The stand-in for the app's commands, with state: what the person did so far changes what the next answer is.
// opts.pushFails: the error Send it up gives until a new key is saved; opts.label: Send it up also makes the label.
function standIn(opts) {
  localStorage.setItem('ds.tour.done', '1');
  const ids = ['machine', 'install', 'project', 'tiles', 'runner', 'devices', 'proof', 'owner', 'github', 'ai'];
  window.__steps = ids.map((id) => ({
    id,
    state: (opts.done || []).includes(id) ? 'done' : 'todo',
    title: id,
    detail: (opts.detail || {})[id] || '',
  }));
  const project = opts.project || 'C:\\DreamSuite\\projects\\dream-street';
  if (opts.finished) localStorage.setItem('ds.setupDone.mission:' + (opts.finishedProject || project), '1');
  if (opts.oldMark) localStorage.setItem('ds.setupDone:C:\\DreamSuite', '1');
  const S = (window.__S = { repo: null, key: false, newKey: false, pushed: false, cc: 'off', calls: [] });
  const st = (id) => window.__steps.find((x) => x.id === id);
  window.__TAURI__ = {
    event: { listen: () => Promise.resolve(() => {}), emit: () => Promise.resolve() },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
    core: {
      invoke: async (c, a) => {
        S.calls.push(c);
        if (c === 'engine_status')
          return { running: true, workspace: 'C:\\DreamSuite', project, steps: window.__steps, kit: '2.17.1' };
        if (c === 'vault_status') return { exists: true, open: true, names: S.key ? ['GITHUB_TOKEN'] : [] };
        if (c === 'optional_view' || c === 'first_run') return { asked: true };
        if (c === 'link_status') return { linked: !!window.__opts.linked };
        if (c === 'setup_preflight') return [{ id: 'git', state: 'ok', say: 'Git is here.', fix: null }];
        if (c === 'setup_run' && a.job.github) {
          st('github').state = 'done';
          return { did: [{ id: 'github', ok: true, what: 'GitHub set' }], steps: window.__steps };
        }
        if (c === 'setup_run') {
          window.__lastSetup = a.job;
          if (window.__opts.retry) {
            window.__opts.retry = false;
            throw Error('Simulated interruption');
          }
          ['machine', 'install', 'project', 'tiles', 'runner', 'devices', 'proof'].forEach((i) => {
            st(i).state = 'done';
          });
          return { did: [{ id: 'proof', ok: true, what: 'proof passed' }], steps: window.__steps };
        }
        if (c === 'admin_owner_setup') {
          st('owner').state = 'done';
          return 'Your Admin owner is made and kept in your vault.';
        }
        if (c === 'missions_list')
          return {
            current: 'm1',
            missions: [{ id: 'm1', name: 'dream-street', repo: S.repo, repo_found: null, pushed: S.pushed }],
          };
        if (c === 'mission_repo_new' || c === 'mission_repo_page' || c === 'setup_fix_open') {
          S.opened = a && (a.which || a.page);
          return null;
        }
        if (c === 'mission_repo_set') {
          S.repo = 'GoliathRulz/dream-street';
          return null;
        }
        if (c === 'vault_set') {
          if (S.key) S.newKey = true;
          S.key = true;
          return null;
        }
        if (c === 'mission_first_push') {
          if (window.__opts.pushFails && !S.newKey) throw window.__opts.pushFails;
          S.pushed = true;
          return (
            'pushed your project to github.com/GoliathRulz/dream-street (main)' +
            (window.__opts.label ? '; made the ready-for-ci label on github.com/GoliathRulz/dream-street' : '')
          );
        }
        if (c === 'mission_label_make') return 'made the ready-for-ci label on github.com/GoliathRulz/dream-street';
        if (c === 'admin_runner_key') return 'k-abc';
        if (c === 'agent_connect_view')
          return [{ id: 'claude-code', title: 'Claude Code', installed: true, status: S.cc }];
        if (c === 'agent_connect') {
          S.cc = 'on';
          return 'Claude Code is connected.';
        }
        if (c === 'agent_test') return 'Test confirmed, operational.';
        throw 'not mocked ' + c;
      },
    },
  };
  window.__opts = opts;
}

// One walk through the wizard; returns its faults as sentences.
async function walk(browser, name, opts) {
  const faults = [];
  const p = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route(ORIGIN + '/**', serve);
  await p.addInitScript(standIn, opts);
  await p.goto(ORIGIN + '/index.html');
  await p.waitForTimeout(1500);
  await p.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach((d) => {
      if (d.id !== 'wiz-dlg') d.close();
    });
    window.Wizard.show();
  });
  await p.waitForTimeout(900);
  const title = () => p.evaluate(() => document.querySelector('#wiz-dlg h3')?.textContent || '');
  const buttons = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('#wiz-dlg button')]
        .filter((b) => b.offsetParent && !b.closest('[hidden]'))
        .map((b) => b.textContent),
    );
  // Types a code into the first code box a person can see (inside sel).
  const code = async (sel) => {
    for (const i of await p.$$(sel + ' .wiz__code input'))
      if (await i.isVisible()) {
        await i.fill('123456');
        return;
      }
    faults.push(name + ': no code box showing in ' + sel);
  };
  // Presses the button a person would see with this label, and waits for the page to answer.
  const press = async (label, where = '#wiz-dlg') => {
    const b = p.locator(where + ' button', { hasText: label });
    if (!(await b.count())) {
      faults.push(name + ': no "' + label + '" button on ' + (await title()));
      return false;
    }
    await b.first().click();
    await p.waitForTimeout(700);
    return true;
  };
  // Checks the page now showing.
  const expect = async (page, button) => {
    const t = await title();
    if (t !== page) faults.push(name + ': expected the ' + page + ' page, saw "' + t + '"');
    if (button && !(await buttons()).some((x) => x.startsWith(button)))
      faults.push(name + ': ' + page + ' shows no "' + button + '" button');
  };
  try {
    await expect('Set up your project', 'Set it all up for me');
    await code('#wiz-dlg');
    await press('Set it all up for me');
    await expect('Set up your project', 'Next: Your Admin');
    await press('Next: Your Admin');
    await expect('Your Admin', 'Next: Your AI helpers');
    await press('Next: Your AI helpers');
    await expect('Your AI helpers', 'Connect');
    await code('#wiz-dlg .wiz__agent');
    await press('Connect');
    await expect('Your AI helpers', 'Test');
    await press('Test');
    if (
      !(await p.evaluate(() =>
        /Claude Code: Test confirmed/.test(document.querySelector('.wiz__tests')?.textContent || ''),
      ))
    )
      faults.push(name + ': the Test result did not show');
    await press('Next: Put it on GitHub');
    await expect('Put it on GitHub', 'Open GitHub');
    await p.fill('#wiz-dlg .wiz__part.is-now input', 'github.com/GoliathRulz/dream-street');
    await press('Save');
    await expect('Put it on GitHub', "Open GitHub's new key page");
    const saveKey = async () => {
      await p.fill('#wiz-dlg .wiz__part.is-now input[type=password]', 'github_pat_x');
      await code('#wiz-dlg .wiz__part.is-now');
      await press('Keep it in my vault');
    };
    await saveKey();
    await expect('Put it on GitHub', 'Send it up');
    await code('#wiz-dlg .wiz__part.is-now');
    await press('Send it up');
    await p.waitForTimeout(400);
    if (opts.pushFails) {
      const pop = await p.evaluate(() => {
        const d = document.getElementById('wiz-key-dlg');
        return d && d.open ? d.querySelector('h2').textContent : null;
      });
      if (!pop) faults.push(name + ': no popup with directions after the refused push');
      else if (opts.popup && !pop.includes(opts.popup))
        faults.push(name + ': the popup says "' + pop + '", expected it to name ' + opts.popup);
      await press("Open GitHub's new key page", '#wiz-key-dlg');
      if ((await p.evaluate(() => window.__S.opened)) !== 'github-token')
        faults.push(name + ": the popup's button did not open GitHub's new key page");
      await press('Got it', '#wiz-key-dlg');
      await expect('Put it on GitHub', 'Keep it in my vault');
      if (!(await p.evaluate(() => !!document.querySelector('.wiz__part.is-now .warn-line'))))
        faults.push(name + ': the reopened key part has no warning');
      await saveKey();
      await expect('Put it on GitHub', 'Send it up');
      await code('#wiz-dlg .wiz__part.is-now');
      await press('Send it up');
      await p.waitForTimeout(400);
    }
    await p.waitForTimeout(1200);
    await expect('Put it on GitHub', 'Next: GitHub settings');
    await press('Next: GitHub settings');
    await expect('GitHub settings');
    if (!opts.label) {
      await expect('GitHub settings', 'Make it for me');
      await code('#wiz-dlg .wiz__part.is-now');
      await press('Make it for me');
    }
    await expect('GitHub settings', 'Make the key');
    await code('#wiz-dlg .wiz__part.is-now');
    await press('Make the key');
    await press('Done, next');
    await expect('GitHub settings', 'Done, save all three');
    if ((await p.evaluate(() => document.getElementById('wiz-dlg').textContent)).includes('HARNESS_URL'))
      faults.push(name + ': the wizard still asks for the Admin address');
    await code('#wiz-dlg .wiz__part.is-now');
    await press('Done, save all three');
    await expect('GitHub settings', 'Next: Finish');
    await press('Next: Finish');
    await expect('You are all set', 'Show me my Missions');
  } catch (e) {
    faults.push(name + ': ' + ((e && e.message) || e));
  }
  for (const e of errs) faults.push(name + ': script error: ' + e);
  await p.close();
  return faults;
}

// Opening the app on a workspace that has been set up before: the wizard must stay closed and the studio open. A
// control case (same steps, never finished) must still get the wizard, so the check cannot pass by never opening it.
async function comeBack(browser, name, opts, wantWizard) {
  const faults = [];
  const p = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route(ORIGIN + '/**', serve);
  await p.addInitScript(standIn, opts);
  await p.goto(ORIGIN + '/index.html');
  await p.waitForTimeout(2500);
  // An unfinished workspace first gets the update-before-setup box; skip it as a person would.
  const skip = p.locator('dialog.preup[open] button', { hasText: 'Skip for now' });
  if (await skip.count()) {
    await skip.first().click();
    await p.waitForTimeout(2500);
  }
  const seen = await p.evaluate(() => ({
    wizard: !!document.getElementById('wiz-dlg')?.open,
    pending: document.body.classList.contains('setup-pending'),
    update: [...document.querySelectorAll('#steps button')].some((b) => b.textContent === 'Update the kit'),
  }));
  if (seen.wizard !== wantWizard)
    faults.push(name + ': the setup wizard ' + (wantWizard ? 'did not open' : 'opened and covered the app'));
  if (!wantWizard && seen.pending) faults.push(name + ': the app still treats setup as unfinished');
  if (opts.wantUpdate && !seen.update) faults.push(name + ': the old kit step has no Update the kit button');
  for (const e of errs) faults.push(name + ': script error: ' + e);
  await p.close();
  return faults;
}

// Runs every walk and reports.
async function soloWalk(browser, linked) {
  const p = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  try {
    await p.route(ORIGIN + '/**', serve);
    await p.addInitScript(standIn, { label: true, linked, retry: true });
    await p.goto(ORIGIN + '/index.html');
    await p.waitForSelector('#wiz-dlg .wiz__code input', { timeout: 10000 });
    const solo = p.locator('#wiz-solo');
    if (linked) {
      if (await solo.isVisible()) throw Error('Linked device offered local bypass');
      return;
    }
    await solo.check({ timeout: 3500 });
    await p.fill('#wiz-dlg .wiz__code input', '123456');
    await p.getByRole('button', { name: 'Set it all up for me' }).click();
    await p.waitForSelector('#wiz-dlg .wiz__code input', { timeout: 5000 });
    if (!(await solo.isChecked()) || !(await solo.isVisible())) throw Error('Lost Solo on retry');
    await p.fill('#wiz-dlg .wiz__code input', '123456');
    await p.getByRole('button', { name: 'Set it all up for me' }).click();
    await p.getByRole('button', { name: 'Next: Your AI helpers' }).click({ timeout: 5000 });
    const job = await p.evaluate(() => window.__lastSetup);
    if (job.runner !== 'local' || job.github || !job.proof) throw Error('Invalid Solo checks');
    if (await p.locator('#wiz-dlg').getByText('Your Admin', { exact: true }).count()) throw Error('Solo queued Admin');
  } finally {
    await p.close();
  }
}
// Run all onboarding routes against the same browser.
async function main() {
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
  const browser = await chromium.launch();
  const started = Date.now();
  let faults = [];
  try {
    await soloWalk(browser, false);
    await soloWalk(browser, true);
    faults = faults.concat(await walk(browser, 'smooth walk', { label: true }));
    faults = faults.concat(await walk(browser, 'label by its own button', { label: false }));
    faults = faults.concat(
      await walk(browser, 'key cannot see the repository', {
        label: true,
        popup: 'cannot see',
        pushFails:
          'GitHub does not show GoliathRulz/dream-street to your GitHub key: give the key access to that repository',
      }),
    );
    faults = faults.concat(
      await walk(browser, 'key without Workflows', {
        label: true,
        popup: 'Workflows',
        pushFails:
          'git push failed (exit 1): ! [remote rejected] HEAD -> main (refusing to allow a Personal Access Token to create or update workflow `.github/workflows/desktop.yml` without `workflow` scope)',
      }),
    );
    faults = faults.concat(
      await walk(browser, 'key GitHub no longer takes', { label: true, pushFails: 'GitHub answered 401' }),
    );
    const allButOwner = ['machine', 'install', 'project', 'tiles', 'runner', 'devices', 'proof', 'github', 'ai'];
    faults = faults.concat(
      await comeBack(
        browser,
        'older kit after setup',
        {
          done: allButOwner.filter((x) => x !== 'install').concat('owner'),
          detail: { install: 'harness/ holds 2.16.0; this app carries 2.17.1' },
          wantUpdate: true,
        },
        false,
      ),
    );
    faults = faults.concat(
      await comeBack(browser, 'finished before, one step open now', { done: allButOwner, finished: true }, false),
    );
    faults = faults.concat(await comeBack(browser, 'never finished (control)', { done: allButOwner }, true));
    faults = faults.concat(
      await comeBack(
        browser,
        'a new Mission after another one finished',
        {
          done: allButOwner,
          finished: true,
          finishedProject: 'C:\\DreamSuite\\projects\\first-one',
          project: 'C:\\DreamSuite\\projects\\second-one',
        },
        true,
      ),
    );
    faults = faults.concat(
      await comeBack(browser, 'an old mark for the whole workspace', { done: allButOwner, oldMark: true }, true),
    );
  } finally {
    await browser.close();
  }
  const secs = Math.round((Date.now() - started) / 1000);
  if (faults.length) {
    console.error('wizard test: ' + faults.length + ' fault(s) in ' + secs + ' s');
    for (const f of faults) console.error('  ' + f);
    process.exit(1);
  }
  console.log(
    'wizard test: 5 walks from Set up your project to You are all set, including 3 refused keys, and 5 returns (old kit,' +
      ' finished before, control, a second Mission, an old workspace mark), all through (' +
      secs +
      ' s)',
  );
}

main().catch((e) => {
  console.error('wizard test: ' + ((e && e.stack) || e));
  process.exit(1);
});

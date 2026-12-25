// THE CONNECTION PROOF. Drives Keys and vault, Agent connections in Chromium against a stand-in for the app's commands
// and checks what a person sees when they prove an AI: the three Claude choices, each with its own steps and the
// hello line; the hello arriving with the AI's name and two proof words; They match turning the light green on the
// row of the AI that really answered (also when another row's button was pressed); They don't match changing
// nothing; and help after 30 seconds with no hello.
// Flow: one fresh page per case; the stand-in answers agent_connect_view and the proof commands, and the test decides
// when a hello arrives.
// Works with: ui/app-security.js (proveSteps, gotHello, rowOf), ui/index.html (ag-restart), keyhand.rs (say_hello).
// Run with npm test.
import './run-sync-test.mjs';
import { checkPreview } from './preview-test.mjs';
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

// The stand-in: three connected agents, and a proof that waits until the test puts a hello in window.__T.seen.
function standIn() {
  localStorage.setItem('ds.tour.done', '1');
  const row = (id, title) => ({ id, title, status: 'on', reason: 'Set up.', installed: true, chosen: false, file: '' });
  const T = (window.__T = { seen: null, waiting: true, calls: [] });
  window.__TAURI__ = {
    event: { listen: () => Promise.resolve(() => {}), emit: () => Promise.resolve() },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
    core: {
      invoke: async (c, a) => {
        T.calls.push(c);
        if (c === 'client_install') {
          T.install = a.agent;
          return 'Installed in test';
        }
        if (c === 'setup_fix_open') {
          T.site = a.which;
          return null;
        }
        if (c === 'ai_share_view')
          return { on: T.share !== false, next: { events: [], uses: [], missions: [], agents: {} } };
        if (c === 'ai_share_set') {
          if (T.failShare) throw 'Cannot save setting';
          return (T.share = a.on);
        }
        if (c === 'mission_routes')
          return {
            origin: 'sample/lunar',
            repo: 'sample/lunar',
            dev: 'local',
            prod: 'render',
            host: 'demo.onrender.com',
            runner: 'stopped',
          };
        if (c === 'mission_transactions') return { rows: ['Workflow #19 · success', 'Push · 123abc'], notes: [] };
        if (c === 'web_site_check')
          return [a.address, ['DNS', 'HTTPS', 'Server'].map((what) => ({ what, ok: true, say: 'OK' }))];
        if (c === 'link_status')
          return {
            linked: !T.detached,
            online: true,
            origin: 'https://admin.example.org',
            name: 'Example',
            recent: [],
          };
        if (c === 'link_forget') {
          T.detached = true;
          return { linked: false };
        }
        if (c === 'contract_list') return T.contracts || [];
        if (c === 'comms_view') return { items: T.reports || [] };
        if (c === 'contract_send') {
          T.sent = a.request;
          T.reports = [
            {
              id: 't000000000001',
              title: 'Contract c123456789abc · Build',
              from: 'You',
              to: 'codex',
              status: 'working',
              history: [{ who: 'codex', what: 'Checked keyboard navigation' }],
            },
          ];
          return 't000000000001';
        }
        if (c === 'carrier_pulls')
          return [
            { number: 42, title: 'Keyboard navigation' },
            { number: 47, title: 'Update checks' },
          ];
        if (c === 'carrier_run') {
          if (a.ask.what === 'plan') T.plan = a.ask;
          return {
            next: 'A',
            carriers: [
              { name: 'A', prs: [42] },
              { name: 'B', prs: [47], alone: true },
            ],
            prs: [],
            shared: [],
          };
        }
        if (c === 'missions_list' && T.project) return T.project;
        if (c === 'mission_review') {
          T.previewAction = a.request.action;
          if (T.preview && a.request.action === 'local' && T.offline)
            throw 'Start your project on this local port first.';
          return {
            port: 3000,
            host: 'example.org',
            bypass: false,
            rev: '123abc',
            ...T.preview,
            seen: a.request.action === 'local',
          };
        }
        if (c === 'team_post') {
          T.item = { ...a.post, id: 'm1', from: 'owner', history: [{ by: a.post.to, words: 'I checked the brief.' }] };
          return { item: T.item };
        }
        if (c === 'team_reply') {
          T.answer = a;
          return {};
        }
        if (c === 'console_view' && a.section === 'team') return { items: T.item ? [T.item] : [] };

        if (c === 'screens_list') return [];
        if (c === 'a3d_status')
          return {
            chosen: !!T.studio,
            desktop_library: !!T.library,
            version: '1.10.0',
            windows: [false, false, false, false],
            max: 4,
          };
        if (c === 'a3d_open') {
          T.opened = a;
          return;
        }
        if (c === 'crew_view')
          return {
            default: T.defaultAI || '',
            roles: [
              {
                id: 'build',
                title: 'Build',
                writes: true,
                minutes: 45,
                what: 'Build',
                agents: ['codex'],
                agent: T.picked || T.defaultAI || '',
                auto: !T.picked,
                bot: 'Bolt',
              },
              ...(T.studio
                ? [
                    {
                      id: 'art',
                      title: 'Art director',
                      agent: 'codex',
                      agents: ['codex'],
                      bot: 'Chroma',
                      what: 'Design',
                    },
                  ]
                : []),
              ...(T.contracts
                ? [
                    {
                      id: 'captain',
                      title: 'Captain',
                      agent: 'codex',
                      auto: false,
                      agents: ['codex'],
                      bot: 'Orion',
                      what: 'Plan',
                    },
                  ]
                : []),
            ],
            agents: [{ id: 'codex', title: 'Codex', found: true }],
            recent: [],
            totals: null,
          };
        if (c === 'crew_run') {
          T.crewJob = a;
          return;
        }
        if (c === 'crew_set') {
          if (a.role === 'default') T.defaultAI = a.agent;
          else T.picked = a.agent;
          return;
        }
        if (c === 'ollama_status') return 'empty';
        if (c === 'agent_test') {
          if (T.checkFails) throw 'Simulated connection loss';
          return 'Setup checked successfully';
        }
        if (c === 'agent_lights') {
          if (!T.lights) throw 'no lights yet';
          return T.lights;
        }
        if (c === 'mission_ais_set') {
          T.saved = a;
          return null;
        }
        if (c === 'vault_status') return T.vault || { open: true, exists: true };
        if (c === 'agent_connect' || c === 'agent_disconnect') return 'Settings saved';
        if (c === 'agent_connect_view' && T.other)
          return [
            row('claude', 'Claude desktop app chat'),
            row('codex', 'Codex'),
            { ...row(T.other.id, T.other.title), status: T.other.status },
          ];
        if (c === 'agent_connect_view')
          return [
            row('claude', 'Claude desktop app chat'),
            row('claudecode', 'Claude Code (desktop Code tab or terminal)'),
            row('codex', 'Codex'),
          ];
        if (c === 'agent_proof_start') {
          T.seen = null;
          T.waiting = true;
          return null;
        }
        if (c === 'agent_proof_status') return [T.waiting && !T.seen, T.seen];
        if (c === 'agent_claude_open') return null;
        if (c === 'key_view') return { actions: [], mcp_command: 'dreamsuite --mcp', audit: [], paused: [] };
        throw 'not mocked ' + c;
      },
    },
  };
}

// What the proof box shows now.
function look(p) {
  return p.evaluate(() => {
    const t = (id) => document.getElementById(id);
    const vis = (id) => !!t(id) && !t(id).hidden;
    return {
      open: t('ag-restart').open,
      ways: [...t('ag-ways').querySelectorAll('button')].map((b) => b.textContent),
      waysShown: vis('ag-ways'),
      steps: [...t('ag-restart-steps').querySelectorAll('li')].map((l) => l.textContent),
      match: vis('ag-match'),
      who: t('ag-match-who').textContent,
      words: t('ag-match-words').textContent,
      note: t('ag-match-note').textContent,
      end: vis('ag-flow-end') ? t('ag-flow-end').textContent : '',
      proofs: JSON.parse(localStorage.getItem('ds.agent.proof') || '{}'),
    };
  });
}

// Opens the proof: the big Say hello button (row null) or one row's Prove it.
async function open(p, row) {
  await p.evaluate((r) => {
    if (!r) return document.getElementById('sec-hello').click();
    const rows = [...document.querySelectorAll('#sec-agents .agent')];
    const it = rows.find((x) => x.querySelector('strong').textContent.startsWith(r));
    [...it.querySelectorAll('button')].find((b) => b.textContent === 'Prove it').click();
  }, row);
  await p.waitForFunction(() => !document.getElementById('ag-restart-box').hidden, null, { timeout: 5000 });
}

// Sends a hello from a client and waits for the match box.
async function hello(p, client) {
  await p.evaluate((c) => {
    window.__T.seen = { client: c, hello: 'Hello from your AI', words: 'BLUE COMET', at: 1 };
  }, client);
  await p.waitForFunction(() => !document.getElementById('ag-match').hidden, null, { timeout: 5000 });
  return look(p);
}

// One case on a fresh page; returns its faults as sentences.
async function run(browser, name, body, clock) {
  const faults = [];
  const p = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route(ORIGIN + '/**', serve);
  await p.addInitScript(standIn);
  if (clock) await p.clock.install();
  await p.goto(ORIGIN + '/index.html');
  await p.waitForFunction(() => !!document.querySelector('[data-go="keys"]'), null, { timeout: 15000 });
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('[data-go="keys"]').click());
  await p
    .waitForFunction(() => document.querySelectorAll('#sec-agents .agent').length === 3, null, { timeout: 15000 })
    .catch(async () => {
      throw new Error(
        'Agent connections did not draw: ' +
          (await p.evaluate(
            () =>
              (document.getElementById('sec-agents').textContent || '').slice(0, 200) +
              ' | calls ' +
              window.__T.calls.join(','),
          )) +
          ' | errors ' +
          errs.join('; '),
      );
    });
  const want = (ok, what) => {
    if (!ok) faults.push(name + ': ' + what);
  };
  try {
    await body(p, want);
  } catch (e) {
    faults.push(name + ': ' + (e.message || e));
  }
  for (const e of errs) faults.push(name + ': script error: ' + e);
  await p.close();
  return faults;
}

// The lights the stand-in answers: Claude Code live in Mission Alpha, Codex set up but closed, Claude chat set up.
const LIGHTS = {
  agents: [
    { id: 'claude', title: 'Claude desktop app chat', setup: 'on', live: 0, light: 'yellow', missions: [], seen: null },
    { id: 'claudecode', title: 'Claude Code', setup: 'on', live: 1, light: 'green', missions: ['Alpha'], seen: 20 },
    { id: 'codex', title: 'Codex', setup: 'on', live: 0, light: 'yellow', missions: [], seen: null },
  ],
  missions: [
    { id: 'alpha', name: 'Alpha', ais: null, lights: { claude: 'yellow', claudecode: 'green', codex: 'yellow' } },
  ],
  on_board: 'alpha',
  top: 'green',
  top_text: 'Connected: Claude Code in Alpha',
};

// Each case: its name and what it checks.
const CASES = [
  [
    'client installers require a code and show setup for each provider',
    async (p, want) => {
      await p.locator('#client-guide summary').click();
      const google = await p.locator('#client-choice option').allTextContents();
      want(
        google.findIndex((x) => x.includes('recommended')) >= 0 &&
          google.findIndex((x) => x.includes('recommended')) < google.findIndex((x) => x.includes('legacy')),
        'Google successor is first',
      );
      await p.selectOption('#client-choice', 'gemini');
      await p.fill('#client-code', '123456');
      await p.locator('#client-migrate').click({ timeout: 3000 });
      want((await p.inputValue('#client-choice')) === 'antigravity', 'switches the guide to Antigravity');
      want(!(await p.inputValue('#client-code')), 'authentication cleared after switching');
      want(
        !(await p.evaluate(() =>
          window.__T.calls.some((c) => ['client_install', 'agent_disconnect', 'agent_connect'].includes(c)),
        )),
        'no permission or configuration crosses over',
      );
      await p.click('#client-migration-site');
      want((await p.evaluate(() => window.__T.site)) === 'gemini-migration', 'official migration guide');

      for (const id of ['claude', 'claudecode', 'codex', 'gemini', 'antigravity', 'ollama', 'lmstudio']) {
        await p.selectOption('#client-choice', id);
        await p.click('#client-site');
        want((await p.evaluate(() => window.__T.site)) === id, 'site for ' + id);
        want((await p.innerText('#client-after')).length > 40, 'steps for ' + id);
        const allowed = ['claudecode', 'codex', 'gemini', 'antigravity'].includes(id);
        want((await p.isVisible('#client-install')) === allowed, 'installer visibility ' + id);
        if (!allowed) continue;
        await p.evaluate(() => (window.__T.install = null));
        await p.click('#client-install');
        want(!(await p.evaluate(() => window.__T.install)), 'empty code blocked');
        await p.fill('#client-code', '123456');
        await p.click('#client-install');
        want((await p.evaluate(() => window.__T.install)) === id, 'fixed id ' + id);
        want(!(await p.inputValue('#client-code')), 'code cleared');
      }
    },
  ],
  [
    'Vault banner offers a reading path and returns on protected screens',
    async (p, want) => {
      await p.evaluate(() => {
        window.__T.vault = { exists: true, open: false };
        window.dispatchEvent(new Event('focus'));
      });
      await p.locator('#vault-work').waitFor({ state: 'visible', timeout: 2500 });
      await p.click('#vault-read');
      await p.evaluate(() => document.querySelector('[data-go="missions"]').click());
      await p.click('#mi-t-contracts');
      want(
        (await p.isVisible('#vault-work')) && !(await p.isVisible('#vault-read')),
        'missing locked contract warning',
      );
      await p.evaluate(() => {
        window.__T.vault.open = true;
        window.dispatchEvent(new Event('focus'));
      });
      await p.locator('#vault-work').waitFor({ state: 'hidden', timeout: 2000 });
      await p.evaluate(() => {
        window.__T.vault.open = false;
        window.dispatchEvent(new Event('focus'));
      });
      await p.locator('#vault-work').waitFor({ state: 'visible', timeout: 2000 });
      want((await p.textContent('#sb-vault')) === 'Vault: locked', 'stale vault footer after expiry');
      for (const id of ['#vault-state', '#keys-vault-state']) {
        want((await p.textContent(id)) === 'Status: Locked', 'stale vault status on ' + id);
      }
      await p.click('#vault-work');
      want(await p.isVisible('#v-pass'), 'unlock form missing');
    },
  ],
  [
    'Admin linked state hides setup and a deliberate disconnect offers secure pairing',
    async (p, want) => {
      await p.evaluate(() => document.querySelector('[data-go="admin"]').click());
      await p.waitForSelector('#link-on', { timeout: 2500 });
      want(!(await p.isVisible('#webh-addr')), 'linked setup should be folded');
      await p.click('#verify-linked', { timeout: 2500 });
      await p.waitForSelector('#verify-result:has-text("Last successful sync")', { timeout: 2500 });
      want((await p.innerText('#verify-result')).includes('server health passed'), 'server check missing');
      await p.click('#link-disconnect', { timeout: 2500 });
      await p.fill('#link-fcode', '123456');
      await p.click('#link-forget button');
      await p.waitForSelector('#link-go:has-text("Reconnect")', { timeout: 2500 });
      want(
        (await p.inputValue('#link-addr')).startsWith('https://admin.example.org') &&
          !(await p.inputValue('#link-fcode')),
        'reconnect lost origin or retained code',
      );
    },
  ],
  [
    'Contracts and Carriers keep decisions scoped and use selected PRs',
    async (p, want) => {
      await p.evaluate(() => {
        window.__T.project = {
          current: 'demo',
          legacy_items: [],
          missions: [{ id: 'demo', name: 'Lunar', status: 'active', startup: [] }],
        };
        document.querySelector('[data-go="missions"]').click();
        document.dispatchEvent(new CustomEvent('missions-changed'));
      });
      await p.waitForFunction(() => document.getElementById('mission-pick').value === 'demo', null, { timeout: 3000 });
      await p.click('#mi-t-contracts');
      await p.waitForSelector('#ct-route:has-text("sample/lunar")', { timeout: 2500 });
      want((await p.innerText('#ct-route')).includes('Render'), 'host missing');
      await p.click('#ct-route summary');
      await p.waitForSelector('#ct-route:has-text("Workflow #19")', { timeout: 2500 });
      want((await p.innerText('#ct-route')).includes('Push · 123abc'), 'transactions missing');
      await p.click('#ct-route summary');
      await p.click('#ct-new-open');
      want(await p.isVisible('#ct-new .phase'), 'missing decision groups');
      const vrHidden = await p.evaluate(() => document.body.classList.contains('novr'));
      if (vrHidden) want(!(await p.isVisible('#ct-orbit')), 'VR shortcut visible while off');
      await p.evaluate(() => document.body.classList.remove('novr'));
      await p.evaluate(async () => {
        const draw = async () => {
          document.dispatchEvent(new CustomEvent('linetab', { detail: 'a3d' }));
          await new Promise((resolve) => setTimeout(resolve, 0));
        };
        window.__T.library = true;
        await draw();
        if (!document.getElementById('a3dc-local').hidden) throw Error('disabled library exposed');
        window.__T.studio = true;
        await draw();
        if (document.getElementById('a3dc-local').hidden) throw Error('desktop viewer missing');
        document.getElementById('a3dc-library').click();
        if (!window.__T.opened?.desktop) throw Error('library opened Mission models');
        window.__T.library = false;
        await draw();
        if (!document.getElementById('a3dc-local').hidden) throw Error('stale library exposed');
        window.__T.studio = false;
      });
      await p.fill('#ct-title', 'Keep my draft');
      await p.fill('#ct-code', '123456');
      await p.click('#ct-orbit');
      await p.waitForFunction(() => document.getElementById('ct-checks').value.includes('vr-lab/checks.json'));
      want(!(await p.inputValue('#ct-scope')).includes('Amazing3D'), 'disabled Studio in VR draft');
      await p.evaluate(() => {
        window.__T.studio = true;
        document.getElementById('ct-scope').value = '';
      });
      await p.click('#ct-orbit');
      await p.waitForFunction(() => document.getElementById('ct-scope').value.includes('Amazing3D'));
      want((await p.inputValue('#ct-scope')).includes('separate art order'), 'VR edit approval missing');
      await p.evaluate(() => {
        window.__T.studio = false;
      });
      want((await p.inputValue('#ct-title')) === 'Keep my draft', 'VR overwrote the draft');
      want((await p.inputValue('#ct-checks')).includes('vr-lab/checks.json'), 'missing VR checks');
      want(!(await p.inputValue('#ct-code')), 'VR draft retained a verification code');
      await p.evaluate((hidden) => {
        document.getElementById('ct-new').reset();
        document.body.classList.toggle('novr', hidden);
      }, vrHidden);
      await p.fill('#ct-code', '123456');
      await p.click('#ct-new-cancel');
      want(!(await p.inputValue('#ct-code')), 'cancel retained a verification code');
      await p.evaluate(() => {
        window.__T.picked = 'codex';
        window.__T.contracts = [
          { id: 'c123456789abc', status: 'agreed', title: 'New page', need: 'Design', history: [] },
        ];
      });
      await p.click('#mi-t-contracts');
      await p.click('[data-ct="agreed"]');
      await p.click('.ct-send-open', { timeout: 2500 });
      await p.selectOption('.ct-worker', 'build');
      await p.fill('.ct-send-code', '123456');
      await p.click('.ct-send-now');
      await p.waitForSelector('.ct-reports:has-text("Checked keyboard navigation")', { timeout: 2500 });
      want(
        await p.evaluate(
          () =>
            window.__T.sent.agent === 'codex' &&
            window.__T.sent.role === 'build' &&
            window.__T.sent.contract.need === 'Design' &&
            window.__T.sent.id === 'demo',
        ),
        'wrong contract routing',
      );
      want(await p.evaluate(() => Object.keys(window.__T.sent.helpers).length === 0), 'Unexpected helper order');
      await p.click('.ct-send-open');
      await p.selectOption('.ct-worker', 'captain');
      const allow = p.getByLabel('Allow Captain to assign helpers');
      want(!(await allow.isChecked()), 'Helper order must start off');
      await allow.check();
      await p.locator('fieldset:has-text("Optional order") div input').check();
      await p.fill('.ct-send-code', '123456');
      await p.click('.ct-send-now');
      await p.waitForFunction(
        () => window.__T.sent.role === 'captain' && window.__T.sent.helpers.build === 'codex',
        null,
        { timeout: 3000 },
      );
      await p.click('#mi-t-carriers');
      want(await p.isVisible('#cr-ai'), 'missing AI planning request');
      await p.click('#cr-manual summary', { timeout: 2500 });
      await p.click('#cr-refresh');
      await p.fill('#cr-search', 'keyboard');
      want((await p.locator('.cr-pr').count()) === 1, 'PR title filter failed');
      await p.locator('.cr-pr input').first().check();
      await p.fill('#cr-search', '#47');
      await p.locator('.cr-pr input').last().check();
      await p.locator('#cr-plan button[type=submit]').click();
      await p.waitForFunction(() => window.__T.plan, null, { timeout: 2500 });
      const ask = await p.evaluate(() => window.__T.plan);
      want(ask.prs.join(',') === '42,47' && ask.alone.join(',') === '47', 'wrong PR order or separate group');
      want((await p.innerText('#cr-list')).includes('Land separately'), 'missing separate group');
      await p.click('#cr-ai');
      want(
        /Carrier/i.test(await p.inputValue('#ask-title')) &&
          (await p.inputValue('#ask-body')).includes('Local trial only') &&
          !(await p.evaluate(() => window.__T.calls.includes('team_post'))),
        'AI request must be reviewed first',
      );
    },
  ],
  [
    'Bays pages, filters and preserves a new Mission draft',
    async (p, want) => {
      await p.evaluate(() => {
        window.__T.project = {
          current: 'orb12',
          legacy_items: [],
          missions: Array.from({ length: 13 }, (_, i) => ({
            id: 'orb' + i,
            name: 'Orbiter ' + i,
            status: 'active',
            purpose: 'Test orbit ' + i,
            startup: [],
          })),
        };
        document.dispatchEvent(new CustomEvent('missions-changed'));
      });
      await p.click('[data-go="bays"]', { timeout: 3500 });
      await p.waitForFunction(() => document.querySelectorAll('#mi-bays .bay__name').length > 1, null, {
        timeout: 3500,
      });
      const names = p.locator('#mi-bays .bay:not(.bay--open) .bay__name');
      want(
        (await names.count()) === 10 && (await names.first().innerText()) === 'Orbiter 12',
        'active first and ten per page',
      );
      want((await p.locator('#mi-list .nav__m').count()) <= 7, 'long sidebar');
      const welcome = p.getByRole('dialog', { name: 'Welcome to the hangar' });
      if (await welcome.isVisible()) await welcome.getByRole('button', { name: 'Got it' }).click();
      await p.locator('#mi-page-next').click({ timeout: 3000 });
      want((await names.first().innerText()) === 'Orbiter 9', 'wrong second page');
      await p.fill('#mi-find', 'Orbit 11');
      want((await names.count()) === 1 && (await names.first().innerText()) === 'Orbiter 11', 'search all purposes');
      await p.selectOption('#mi-progress', 'ready', { timeout: 2000 });
      want((await names.count()) === 0, 'setup filter ignored');
      await p.click('#mi-clear');
      want((await names.count()) === 10, 'clear all should restore page one');
      await p.locator('#mi-bays .bay-invite button').click({ timeout: 3000 });
      await p.fill('#mi-new-name', 'Safe draft');
      await p.fill('#mi-find', 'No result');
      want(
        (await names.count()) === 0 && (await p.inputValue('#mi-new-name')) === 'Safe draft',
        'lost draft on search',
      );
    },
  ],
  [
    'Bays first and a working preview from the active Mission',
    async (p, want) => {
      await p.evaluate(() => {
        window.__T.preview = { detected: true, staticSite: true };
        window.__T.project = {
          current: 'demo',
          legacy_items: [],
          missions: [
            {
              id: 'demo',
              name: 'Lunar',
              status: 'active',
              approved: true,
              purpose: 'Play',
              startup: [{ id: 'card', done: true }],
            },
          ],
        };
        document.querySelector('[data-go="missions"]').click();
        document.dispatchEvent(new CustomEvent('missions-changed'));
      });
      await p.waitForFunction(() => document.getElementById('mi-resume').textContent.includes('123abc'), null, {
        timeout: 4000,
      });
      want(
        await p.evaluate(() => document.getElementById('grp-msn').firstElementChild?.dataset.go === 'bays'),
        'Bays should come first',
      );
      want(!(await p.isVisible('#mi-bays')), 'active Mission contains Bays');
      await p.click('[data-go="bays"]', { timeout: 3000 });
      want(
        (await p.isVisible('#mi-bays progress')) && /Setup.*of/.test(await p.innerText('#mi-bays')),
        'setup chart and text missing',
      );
      want(await p.isVisible('#mi-bays .bay__next'), 'next step missing');
      want((await p.isVisible('#mi-bays')) && !(await p.isVisible('#mi-next')), 'Bays needs its own page');
      want(
        await p.evaluate(() => document.querySelector('[data-view="bays"] .hangar').firstElementChild.id === 'mi-bays'),
        'Bays must be first on the page',
      );
      await p.locator('#grp-msn .nav__m').first().click({ timeout: 3000 });
      want((await p.isVisible('#mi-next')) && !(await p.isVisible('#mi-bays')), 'Mission row must leave Bays');
      await p.click('#mi-next-go', { timeout: 3000 });
      await p.waitForTimeout(100);
      want(await p.evaluate(() => window.__T.previewAction === 'local'), 'preview button only moved focus');
      want(
        (await p.isVisible('#mrev-status')) && /browser/.test(await p.innerText('#mrev-status')),
        'missing visible feedback',
      );
      want(await p.isDisabled('#mrev-approve'), 'approval needs 2FA');
      await p.evaluate(() => (window.__T.offline = true));
      await p.click('#mrev-local', { timeout: 3000 });
      want(/3000/.test(await p.innerText('#mrev-status')), 'show how to recover on that port');
      await p.fill('#mrev-code', '123456');
      want(await p.isDisabled('#mrev-approve'), 'failed preview kept approval enabled');
      await p.setViewportSize({ width: 860, height: 760 });
      want(
        await p.locator('#mi-next').evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
        'active Mission exceeds minimum window width',
      );
      await p.fill('#mrev-port', '3222');
      want(await p.isDisabled('#mrev-local'), 'stale saved port still active');
    },
  ],
  [
    'boarded Mission next action',
    async (p, want) => {
      await p.evaluate(() => {
        window.__T.project = {
          current: 'demo',
          legacy_items: [],
          missions: [
            {
              id: 'demo',
              name: 'Lunar',
              status: 'active',
              purpose: '',
              startup: [{ id: 'card', done: false, title: 'Mission card', why: 'Add a purpose' }],
            },
          ],
        };
        document.querySelector('[data-go="missions"]').click();
        document.dispatchEvent(new CustomEvent('missions-changed'));
      });
      await p.waitForTimeout(300);
      want(await p.locator('#mi-next').isVisible(), 'next action missing');
      if (!(await p.locator('#mi-next').isVisible())) return;
      want((await p.innerText('#mi-next')).includes('Resume Mission'), 'missing resume card');
      want((await p.innerText('#mi-next')).includes('123abc'), 'missing current revision');
      want(await p.isVisible('#crew-intro'), 'missing first-visit switch');
      await p.locator('#crew-intro-dismiss').evaluate((b) => b.click());
      want(!(await p.isVisible('#crew-intro')), 'crew prompt did not dismiss');
      await p.locator('#mi-next-go').evaluate((b) => b.click());
      want(await p.evaluate(() => document.activeElement.id === 'mi-purpose-in'), 'purpose not focused');
      await p.locator('#mi-next-ask').evaluate((b) => b.click());
      want((await p.inputValue('#ask-title')).includes('Lunar'), 'wrong Mission draft');
      want((await p.inputValue('#ask-body')).includes('Mission card'), 'missing step');
      want(!(await p.evaluate(() => window.__T.calls.includes('team_post'))), 'sent without review');
      await p.evaluate(() => document.getElementById('ask-dlg').close());
      await p.selectOption('#mrev-mode', 'code');
      want(await p.evaluate(() => window.Crew.codeMode()), 'Crew should use the same mode');
      await p.fill('#mrev-body', 'What should I check first?');
      await p.press('#mrev-body', 'Control+Enter');
      await p.waitForFunction(
        () => document.getElementById('mrev-history').textContent.includes('checked the brief'),
        null,
        { timeout: 4000 },
      );
      await p.fill('#mrev-body', 'Show the evidence');
      await p.press('#mrev-body', 'Control+Enter');
      await p.waitForTimeout(150);
      want(await p.evaluate(() => window.__T.answer?.id === 'm1'), 'lost the thread');
      await p.selectOption('#mrev-mode', 'guided');
      want(!(await p.isVisible('#mrev-body')), 'editor should close in guided mode');
    },
  ],
  [
    'connect to crew to work',
    async (p, want) => {
      if (!(await p.locator('#ag-crew').count())) {
        want(false, 'missing Crew shortcut');
        return;
      }
      await p.evaluate(() => {
        const pick = document.getElementById('mission-pick');
        pick.add(new Option('Lunar', 'lunar', true, true));
        document.getElementById('ag-crew').click();
      });
      await p.locator('#crew-roles .crew-sprite').click({ timeout: 3000 });
      want(
        (await p.innerText('#crew-msg')).includes('/build') ||
          (await p.innerText('#crew-msg')).includes('Choose a default'),
        'robot did not explain the next step',
      );
      want(
        !(await p.evaluate(() => window.__T.picked || window.__T.crewJob)),
        'meeting a robot changed the assignment',
      );
      const choice = p.locator('#crew-roles button').first();
      await choice.waitFor({ state: 'visible', timeout: 3000 });
      await choice.evaluate((b) => b.click());
      await p.waitForFunction(() => window.__T.picked === 'codex');
      want((await p.locator('#crew-roles').innerText()).includes('Pinned'), 'manual pick missing');
      want((await p.locator('#crew-default').count()) === 1, 'Mission default missing');
      if (await p.locator('#crew-default').count()) {
        await p.locator('#crew-default').selectOption('codex');
        await p.waitForFunction(() => window.__T.defaultAI === 'codex');
        await p.getByRole('button', { name: 'Use default', exact: true }).click({ timeout: 3000 });
        await p.waitForFunction(() => !window.__T.picked);
        want((await p.locator('#crew-roles').innerText()).includes('Auto-assigned'), 'automatic label missing');
        want((await p.innerText('#crew-roles')).includes('Why this AI?'), 'missing assignment reason');
      }
      await p.evaluate(() => {
        const item = window.Crew.runBox({ id: 't0123456789ab', title: '/build fix search', status: 'new' });
        document.getElementById('crew-roles').before(item);
      });
      const job = p.locator('.crew__run');
      await job.locator('[aria-pressed="true"]').waitFor({ timeout: 3000 });
      want(!(await p.evaluate(() => window.__T.crewJob)), 'shortcut started without approval');
      await job.locator('input').fill('123456');
      await job.locator('.go').click();
      const started = await p.evaluate(() => window.__T.crewJob);
      want(
        started?.role === 'build' && started.expectedAgent === 'codex' && started.expectedMission === 'lunar',
        'job did not bind the agent and Mission',
      );
      want(await p.locator('#crew-work').isVisible(), 'no way to start work');
      want(!started?.studio, 'Build inherited art privileges');
      await p.evaluate(() => {
        window.__T.studio = true;
        const item = window.Crew.runBox({ id: 't1123456789ab', title: '/art fit goose', status: 'new' });
        item.id = 'art-fixture';
        document.getElementById('crew-roles').before(item);
      });
      const art = p.locator('#art-fixture');
      const allow = art.getByLabel(/Work in Amazing3D/);
      await allow.waitFor({ timeout: 3000 });
      want(!(await allow.isChecked()), 'art should start in advisory mode');
      await allow.check();
      await art.locator('input[inputmode=numeric]').fill('123456');
      await art.locator('.go').click();
      const work = await p.evaluate(() => window.__T.crewJob);
      want(
        work?.studio === true && work.role === 'art' && work.expectedAgent === 'codex',
        'missing explicit art authorization',
      );
      await p.locator('#crew-work').evaluate((b) => b.click());
      want(await p.locator('[data-view="team"]').isVisible(), 'board did not open');
    },
  ],
  [
    'sharing and a failed save',
    async (p, want) => {
      const c = p.locator('#ai-share');
      want((await c.count()) === 1, 'no sharing switch');
      if (!(await c.count())) return;
      want(await c.isChecked(), 'sharing state did not load');
      want((await p.textContent('#ai-share-details')).includes('waiting'), 'missing queue warning');
      await c.uncheck();
      want(await p.evaluate(() => window.__T.share === false), 'did not disable reporting');
      await p.evaluate(() => (window.__T.failShare = true));
      await c.click();
      want(
        !(await c.isChecked()) && (await p.textContent('#ai-share-status')).includes('Cannot save'),
        'failed save lost state',
      );
      await p.evaluate(() => (window.__T.failShare = false));
      await c.check();
      want(await p.evaluate(() => window.__T.share === true), 'did not resume reporting');
    },
  ],
  [
    'LM Studio shows the hammer and copies the exact tool call for this chat',
    async (p, want) => {
      await p.evaluate(() => {
        window.__T.other = { id: 'lmstudio', title: 'LM Studio', status: 'on' };
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (t) => {
              window.copied = t;
            },
          },
        });
        document.querySelector('[data-go="keys"]').click();
      });
      await p
        .locator('#sec-agents .agent')
        .filter({ hasText: 'LM Studio' })
        .getByRole('button', { name: 'Prove it' })
        .waitFor({ state: 'attached', timeout: 4000 });
      await open(p, 'LM Studio');
      const expected =
        'Call say_hello from dreamsuite-keys with hello set to Hello DreamSuite. Return only the two words the tool gives you. If you cannot call it, say tool unavailable.';
      want(/hammer.*dreamsuite-keys.*this chat/i.test(await p.innerText('#ag-restart')), 'missing hammer in proof');
      want((await p.textContent('#ag-restart-steps code')) === expected, 'wrong LM Studio command');
      await p.click('#ag-restart-steps button');
      want((await p.evaluate(() => window.copied)) === expected, 'copied a different command');
    },
  ],
  [
    'switching from Claude never leaks choices or a delayed hint to another service',
    async (p, want) => {
      for (const [id, title, status, action] of [
        ['lmstudio', 'LM Studio', 'off', 'Connect'],
        ['gemini', 'Gemini CLI', 'bad', 'Reconnect'],
        ['antigravity', 'Antigravity CLI', 'on', 'Disconnect'],
        ['codex', 'Codex', 'off', 'Connect'],
      ]) {
        await p.evaluate(
          (other) => {
            window.__T.other = other;
          },
          { id, title, status },
        );
        await open(p, 'Claude desktop');
        want((await look(p)).waysShown, 'expected Claude choices first');
        await p.click('#ag-restart-later');
        await p.evaluate(() => document.querySelector('[data-go="keys"]').click());
        const row = p.locator('#sec-agents .agent').filter({ hasText: title });
        await row.getByRole('button', { name: action, exact: true }).waitFor({ state: 'attached', timeout: 4000 });
        await p.evaluate(() => {
          document.getElementById('ag-code').value = '123456';
        });
        await row.getByRole('button', { name: action, exact: true }).evaluate((b) => b.click());
        await p.waitForFunction(() => !document.getElementById('ag-restart-ok').hidden, null, { timeout: 3500 });
        const v = await look(p);
        if (id === 'lmstudio')
          want(
            v.steps.some((t) => /hammer.*dreamsuite-keys/i.test(t)),
            'missing hammer on restart',
          );
        want(
          !v.waysShown && v.ways.length === 0 && !/Claude|Anthropic/.test(await p.innerText('#ag-restart')),
          title + ' inherited Claude instructions',
        );
        want((await p.innerText('#ag-restart-h')).includes(title), 'wrong title ' + title);
        await p.click('#ag-restart-later');
        await p.evaluate(() => {
          window.__T.other = null;
          document.querySelector('[data-go="keys"]').click();
        });
        await p.waitForFunction(
          () => document.getElementById('sec-agents').innerText.includes('Claude Code (desktop'),
          null,
          { timeout: 4000 },
        );
      }
      await open(p, 'Codex');
      await p.clock.runFor(32000);
      want((await look(p)).end.includes('Still waiting for Codex'), 'missing Codex reminder');
      await p.waitForTimeout(150);
      want(!/Claude|Anthropic/.test(await p.innerText('#ag-restart')), 'wrong delayed hint for Codex');
    },
    true,
  ],
  [
    'the three Claude choices each show their own steps and the hello line',
    async (p, want) => {
      await open(p, null);
      let v = await look(p);
      want(v.waysShown && v.ways.length === 3, 'the three choices are not shown: ' + v.ways.join(' | '));
      want(
        v.steps.some((s) => /^Tell DreamSuite hello, using the dreamsuite-keys tool/.test(s)),
        'no hello line',
      );
      want(
        v.steps.some((s) => /^Open Claude Code here/.test(s)),
        'the first choice has no Open Claude Code here',
      );
      await p.evaluate(() =>
        [...document.querySelectorAll('#ag-restart-steps button')]
          .find((b) => b.textContent === 'Open Claude Code here')
          .click(),
      );
      await p.waitForTimeout(150);
      want(
        await p.evaluate(() => window.__T.calls.includes('agent_claude_open')),
        'Open Claude Code here did not ask the app',
      );
      await p.evaluate(() => [...document.querySelectorAll('#ag-ways button')][1].click());
      v = await look(p);
      want(
        v.steps.some((s) => /Code tab/.test(s)) && v.steps.some((s) => /Local, not Cloud/.test(s)),
        'the Code tab steps are missing',
      );
      await p.evaluate(() => [...document.querySelectorAll('#ag-ways button')][2].click());
      v = await look(p);
      want(
        v.steps.some((s) => /Work locally/.test(s)),
        'the project choice does not say Work locally',
      );
      want(!v.steps.some((s) => /Code tab/.test(s)), 'the project choice still shows the Code tab steps');
    },
  ],
  [
    'the right AI says hello and its row turns green',
    async (p, want) => {
      await open(p, 'Claude Code');
      const v = await hello(p, 'claude-code');
      want(v.words === 'BLUE COMET', 'the proof words read "' + v.words + '"');
      want(/claude-code says: Hello from your AI/.test(v.who), 'the hello reads "' + v.who + '"');
      await p.click('#ag-match-yes');
      const w = await look(p);
      want(!!w.proofs.claudecode, 'Claude Code is not proven after They match');
      want(/Connected and proven/.test(w.end), 'the end reads "' + w.end + '"');
    },
  ],
  [
    'desktop chat proof explains the local Code tab separately',
    async (p, want) => {
      await open(p, 'Claude desktop app chat');
      await hello(p, 'claude-code');
      await p.click('#ag-match-yes');
      const w = await look(p);
      want(!!w.proofs.claudecode && !w.proofs.claude, 'proof crossed Claude rows');
      want(
        w.end.includes('Claude Code') && w.end.includes('desktop app chat') && w.end.includes('separate'),
        'missing row explanation',
      );
      want((await p.innerText('#sec-agents')).includes('Code tab is proven'), 'no persistent explanation');
    },
  ],
  [
    'an unknown sender never inherits the selected row',
    async (p, want) => {
      await open(p, 'Claude desktop app chat');
      await hello(p, 'unknown-program');
      await p.click('#ag-match-yes');
      const w = await look(p);
      want(!Object.keys(w.proofs).length, 'unknown sender credited as Claude');
    },
  ],
  [
    'a different AI answers: the light goes to the one that answered',
    async (p, want) => {
      await open(p, 'Claude desktop app chat');
      const v = await hello(p, 'codex-mcp-client');
      want(/answered, not Claude desktop app chat/.test(v.note), 'no wrong-AI note: "' + v.note + '"');
      await p.click('#ag-match-yes');
      const w = await look(p);
      want(!!w.proofs.codex && !w.proofs.claude, 'the green went to ' + Object.keys(w.proofs).join(', '));
    },
  ],
  [
    "the words don't match: nothing turns green",
    async (p, want) => {
      await open(p, null);
      await hello(p, 'some-program');
      await p.click('#ag-match-no');
      const w = await look(p);
      want(Object.keys(w.proofs).length === 0, 'a row turned green: ' + Object.keys(w.proofs).join(', '));
      want(/Not proven/.test(w.end), 'the end reads "' + w.end + '"');
    },
  ],
  [
    'no hello in 30 seconds: it says what to check',
    async (p, want) => {
      await open(p, null);
      await p.clock.runFor(32000);
      const w = await look(p);
      want(/Nothing yet\. Check three things/.test(w.end), 'no help after 30 seconds: "' + w.end + '"');
      want(/Local \(not Cloud\)/.test(w.end), 'the help does not name Local');
    },
    true,
  ],
  [
    "the lights: toolbar, rows, reconnect steps and a Mission's Works with bar",
    async (p, want) => {
      await p.evaluate((l) => {
        window.__T.lights = l;
        return window.Lights.refresh();
      }, LIGHTS);
      const top = await p.evaluate(() => {
        const b = document.getElementById('tb-link');
        return { shown: !b.hidden, light: b.dataset.light, word: b.textContent, label: b.getAttribute('aria-label') };
      });
      want(
        top.shown && top.light === 'green' && top.word === 'AI connected',
        'the toolbar light reads ' + JSON.stringify(top),
      );
      want(/Claude Code in Alpha/.test(top.label), 'the toolbar light does not say who: ' + top.label);
      await p.evaluate(() => document.querySelector('[data-go="keys"]').click());
      await p.waitForTimeout(300);
      const dots = await p.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('#sec-agents .agent')].map((r) => [
            r.querySelector('strong').textContent,
            r.querySelector('.agent__dot').dataset.s,
          ]),
        ),
      );
      want(
        dots['Claude Code (desktop Code tab or terminal)'] === 'on',
        'Claude Code is not green on its row: ' + JSON.stringify(dots),
      );
      const states = await p.evaluate(() =>
        [...document.querySelectorAll('#sec-agents .agent')].map((r) => [
          r.querySelector('strong').textContent,
          r.querySelector('button').previousElementSibling?.textContent,
        ]),
      );
      want(
        states.some(([id, s]) => id === 'Codex' && s === 'Connected (not active)'),
        'Missing idle status before Disconnect',
      );
      want(
        states.some(([id, s]) => id.startsWith('Claude Code') && s === 'Connected (active)'),
        'Missing active status before Disconnect',
      );
      want(
        (await p.locator('#ollama-state').textContent({ timeout: 1200 })) === 'Connected (not active)',
        'Ollama service with no model must be idle',
      );
      const idle = p.locator('#sec-agents [data-agent="codex"]');
      want((await idle.innerText()).includes('Fix connection'), 'no connection guidance');
      await p.evaluate(() => {
        window.__T.checkFails = true;
      });
      await idle.getByText('Test connection', { exact: true }).click();
      await idle.getByText('Check failed', { exact: true }).waitFor({ timeout: 2500 });
      want(await idle.locator('.agent-fix[open]').isVisible(), 'failed check hides recovery');
      want((await idle.innerText()).includes('before resending'), 'missing duplicate warning');
      await p.evaluate(() => {
        window.__T.checkFails = false;
      });
      await idle.getByText('Test connection', { exact: true }).click();
      await idle.getByText('Setup checked successfully', { exact: true }).waitFor({ timeout: 2500 });
      want(
        (await idle.locator('.agent-state').innerText()).includes('not active'),
        'settings mistaken for a live agent',
      );
      want(dots['Codex'] === 'wait', 'Codex (set up, closed) is not yellow: ' + JSON.stringify(dots));
      await p.evaluate(() => {
        window.__T.lights = Object.assign({}, window.__T.lights, {
          top: 'yellow',
          top_text: '! Connection lost in Alpha.',
        });
        return window.Lights.refresh();
      });
      await p.click('#tb-link');
      const dlg = await p.evaluate(() => ({
        open: document.getElementById('lk-dlg').open,
        state: document.getElementById('lk-dlg-state').textContent,
        rows: [...document.querySelectorAll('#lk-dlg-agents li')].map((l) => l.textContent),
        word: document.getElementById('tb-link').textContent,
      }));
      want(dlg.word === '! AI lost', 'the toolbar does not say AI lost: ' + dlg.word);
      want(dlg.open && /lost in Alpha/.test(dlg.state), 'the reconnect steps did not open: ' + JSON.stringify(dlg));
      want(
        dlg.rows.some((r) => /Claude Code.*Connected in Alpha/.test(r)),
        'the steps list no AI: ' + dlg.rows.join(' | '),
      );
      await p.click('#lk-dlg-claude');
      await p.waitForTimeout(150);
      want(
        await p.evaluate(() => window.__T.calls.includes('agent_claude_open')),
        'Open Claude Code here did not ask the app',
      );
      await p.click('#lk-dlg-close');
      const bar = await p.evaluate(() => {
        const li = document.createElement('li');
        document.body.append(li);
        const box = window.Lights.bay(li, { id: 'alpha' });
        return { text: box.textContent, lights: [...box.querySelectorAll('.lk')].map((x) => x.dataset.light) };
      });
      want(/Works with/.test(bar.text) && /Claude Code\s*Connected/.test(bar.text), 'the bar reads ' + bar.text);
      want(bar.lights.join() === 'yellow,green,yellow', 'the bar lights are ' + bar.lights.join());
      await p.evaluate(() => [...document.querySelectorAll('.lk-pickbtn')].pop().click());
      const boxes = await p.evaluate(() => [...document.querySelectorAll('#lk-pick-list input')].map((c) => c.checked));
      want(boxes.length === 3 && boxes.every(Boolean), 'the picker does not tick every AI to start: ' + boxes.join());
      await p.evaluate(() => [...document.querySelectorAll('#lk-pick-list input')][2].click());
      await p.click('#lk-pick-save');
      await p.waitForTimeout(150);
      want(await p.evaluate(() => !window.__T.saved), 'empty code sent a mission change');
      if (await p.locator('#lk-pick-save').isVisible()) {
        await p.fill('#lk-pick-code', '123456');
        await p.click('#lk-pick-save');
      }
      const saved = await p.evaluate(() => window.__T.saved);
      want(
        saved && saved.code === '123456' && saved.mission === 'alpha' && saved.agents.join() === 'claude,claudecode',
        'the picker saved ' + JSON.stringify(saved),
      );
    },
  ],
];

// The prompt is also used when opening a local CLI from the PC.
function checkPrompt() {
  const prompt = fs
    .readFileSync(path.join(UI, 'app-security.js'), 'utf8')
    .match(/const HELLO_LINE =\s*['"]([^'"]+)['"]/)?.[1];
  if (
    !prompt?.includes('say_hello') ||
    prompt.includes("isn't running") ||
    !fs.readFileSync(path.join(ROOT, 'src-tauri/src/keyhand.rs'), 'utf8').includes(prompt)
  )
    throw Error('Missing or inconsistent local tool guidance');
}

// Runs every case and reports.
async function main() {
  checkPrompt();
  await checkPreview();
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
  const browser = await chromium.launch();
  const started = Date.now();
  let faults = [];
  try {
    for (const [name, body, clock] of CASES) faults = faults.concat(await run(browser, name, body, clock));
  } finally {
    await browser.close();
  }
  const s = Math.round((Date.now() - started) / 1000);
  if (faults.length) {
    console.log('connection proof test: ' + faults.length + ' fault(s) in ' + s + ' s');
    for (const f of faults) console.log('  ' + f);
    process.exit(1);
  }
  console.log(
    'connection proof test: ' +
      CASES.length +
      ' cases, the Claude choices, right and wrong AI, no match, no hello, the lights (' +
      s +
      ' s)',
  );
}

main();

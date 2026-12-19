// help-shots.mjs - PICTURES OF THE REAL SCREENS FOR HELP. Opens
// the app's own page in Chromium with made-up data (the screen test's sample data, tools/screen-fixtures.mjs, and the
// demo's pretend Missions), shows each screen the way a person would, and saves a picture of it, or of one part of it,
// as ui/help/img/<name>.webp for the Help pages (tools/manual-pack.mjs puts them in the full manual).
//
//   node tools/help-shots.mjs            (every picture)
//   node tools/help-shots.mjs home gate  (only these)
//
// No real project, key or account is read: every answer comes from the sample data below, and any other command is
// refused, as the app does with no vault. Needs Playwright (npm ci) and ffmpeg (to write WebP).
// Flow: start one page with the mock bridge, then for each picture: open its screen, do its few presses, wait, take
// the picture as PNG and turn it into WebP with ffmpeg.
// Works with: ui/index.html (the screens), tools/screen-fixtures.mjs, tools/manual-pack.mjs, ui/help.html.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { fixtures } from './screen-fixtures.mjs';

// The repository and window folders, where the pictures go, the made-up address the pages load from, and the file types
// served.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'ui');
const OUT = path.join(UI, 'help', 'img');
const ORIGIN = 'http://app.local';
const TYPES = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg',
};

// Every picture: its name, the screen it shows, what to press first, and the part to keep (a CSS selector) if not all.
// Kept as taken from the real app, not made here: space-view (the Logic map in 3D), rules-studio (a loosen waiting),
// pc (This machine) and vr-yard (a failed Vision Pro run), which need a running machine or a headset.
const SHOTS = [
  { name: 'home', view: 'home' },
  { name: 'slim', view: 'home', run: () => document.getElementById('nav-fold').click() },
  {
    name: 'find',
    view: 'home',
    run: () => {
      document.getElementById('find-open').click();
      const f = document.getElementById('find-q');
      f.value = 'gate';
      f.dispatchEvent(new Event('input', { bubbles: true }));
    },
  },
  { name: 'setup', view: 'setup' },
  { name: 'gate', view: 'gate' },
  { name: 'rel', view: 'rel' },
  {
    name: 'rules-search',
    view: 'rules',
    run: () => {
      const q = document.getElementById('rule-q');
      q.value = 'secret';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      q.scrollIntoView({ block: 'start' });
    },
  },
  {
    name: 'lock',
    view: 'home',
    run: () => {
      document.getElementById('lockscreen').hidden = false;
    },
  },
  { name: 'settings', view: 'settings' },
  { name: 'missions', view: 'missions' },
  {
    name: 'bring-in',
    view: 'missions',
    part: '#bi-dlg',
    run: () => {
      document.getElementById('mi-bi-open').click();
      const f = document.getElementById('bi-from');
      f.value = 'github';
      f.dispatchEvent(new Event('change'));
      document.getElementById('bi-repo').value = 'sample-org/notes-app';
      document.getElementById('bi-form').requestSubmit();
    },
  },
  {
    name: 'bring-in-report',
    view: 'missions',
    part: '#bi-done',
    run: () => {
      document.getElementById('mi-bi-open').click();
      const f = document.getElementById('bi-from');
      f.value = 'github';
      f.dispatchEvent(new Event('change'));
      document.getElementById('bi-repo').value = 'sample-org/notes-app';
      document.getElementById('bi-form').requestSubmit();
      setTimeout(() => document.getElementById('bi-done').scrollIntoView(), 200);
    },
  },
  { name: 'runs', view: 'runs' },
  {
    name: 'badges',
    view: 'sec',
    part: '.badges-wrap',
    run: () => document.querySelector('.badges-wrap').scrollIntoView({ block: 'start' }),
  },
  { name: 'security', view: 'sec' },
  { name: 'tech', view: 'tech' },
  { name: 's508', view: 's508' },
  { name: 'suites', view: 'suites' },
  { name: 'line', view: 'line' },
  { name: 'team', view: 'team' },
  { name: 'reactor', view: 'reactor' },
  { name: 'keys', view: 'keys' },
  { name: 'data', view: 'data' },
  { name: 'admin', view: 'admin' },
  { name: 'briefing', view: 'brief' },
];

// The made-up answers a screen reads first, shaped like the Rust commands' answers (lib.rs AppInfo, engine::Status,
// vault::Status, lock::Status, machine::DriveSpace, missions::List).
function answers(now) {
  const ship = (id, name, purpose, n) => ({
    id,
    name,
    purpose,
    status: 'active',
    created: 0,
    repo: 'you/' + id,
    repo_found: 'you/' + id,
    stack: ['node', 'html'],
    shape: 'web',
    startup: ['card', 'rules', 'repo', 'docs', 'security', 'checks', 'briefing', 'approved'].map((s, i) => ({
      id: s,
      title: s,
      done: i < n,
      why: '',
    })),
  });
  return {
    app_info: {
      app_version: '1.4.1',
      app_commit: 'sample',
      kit_version: '2.19.1',
      kit_commit: 'sample',
      workspace: 'D:\\DreamSuite',
      workspace_chosen: true,
      optional_asked: true,
      optional: [],
      vr_asked: true,
    },
    engine_status: {
      kit_version: '2.19.1',
      node_version: '24.11.1',
      workspace: 'D:\\DreamSuite',
      steps: [
        { id: 'vault', state: 'done', title: 'Make your key vault', detail: '' },
        { id: 'project', state: 'done', title: 'Set up your project', detail: '' },
        { id: 'admin', state: 'done', title: 'Make your Admin owner', detail: '' },
        { id: 'agents', state: 'done', title: 'Connect your AI helpers', detail: '' },
        { id: 'github', state: 'done', title: 'Put it on GitHub', detail: '' },
        { id: 'settings', state: 'done', title: 'GitHub settings', detail: '' },
      ],
    },
    vault_status: { exists: true, open: true, names: ['GITHUB_TOKEN', 'RENDER_API_KEY'], wait_s: 0, recovery_left: 8 },
    vault_quick_status: {
      exists: true,
      open: true,
      names: ['GITHUB_TOKEN', 'RENDER_API_KEY'],
      wait_s: 0,
      recovery_left: 8,
    },
    lock_status: { on: true, kind: 'pin', locked: false, idle_min: 30, wait_s: 0 },
    drive_space: {
      workspace: 'D:\\DreamSuite',
      drive: {
        mount: 'D:\\',
        name: 'Data',
        file_system: 'NTFS',
        kind: 'SSD',
        removable: false,
        total: 2000e9,
        free: 1210e9,
        workspace: true,
      },
    },
    missions_list: {
      current: 'notes-app',
      legacy: false,
      legacy_items: [],
      bin: [],
      missions: [
        ship('notes-app', 'Notes app (sample)', 'A small notes web app.', 8),
        ship('dream-street', 'Dream Street (sample)', 'A hidden object game for every screen.', 6),
      ],
    },
    mission_bring_in: {
      id: 'notes-app',
      list: {
        current: 'notes-app',
        legacy: false,
        legacy_items: [],
        bin: [],
        missions: [ship('notes-app', 'Notes app (sample)', 'A small notes web app.', 8)],
      },
      report: {
        from: 'github',
        source: 'sample-org/notes-app',
        files: 0,
        bytes: 0,
        left_out: [],
        links_skipped: 0,
        uncommitted: false,
        added: ['SECURITY.md', 'GLOSSARY.md', 'docs/STARTUP.md', 'docs/ARCHITECTURE.md', 'docs/THREAT-MODEL.md'],
        aside: ['AGENTS.md', 'README.md', '.gitignore'],
        secret_files: ['.env'],
        secret_hits: [],
        agent_files: [],
        stack: ['Node.js 22', 'Express ^5', 'Flask 3.0 (not tested by DreamSuite yet)'],
        parts: ['api', 'web', 'tests'],
        had_architecture: false,
      },
    },
    mission_push_state: null,
    mission_releases: ['notes-app-v0.2.0', 'notes-app-v0.1.0'],
    rule_note_list: [],
    glossary_view: {
      mission: 'notes-app',
      words: [
        { term: 'Note', meaning: 'One saved page of text with a title and tags.' },
        { term: 'Tag', meaning: 'A word a note is filed under; a note can have several.' },
      ],
    },
    console_view: fixtures(now),
    updates_check: [],
    updates_installed: [],
    ...engineAnswers(now),
    ...kitAnswers(),
  };
}

// A pretend project with a made-up run book (.harness-console/console.json, the kit's own book shape), read by the
// app's real engine scripts (src-tauri/engine/home-view.mjs and gate-stats.mjs) for Home and Gate health, as the app
// does.
function engineAnswers(now) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-shot-book-'));
  try {
    const hex = (n) => (n.toString(16) + 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4').slice(0, 40);
    const subjects = [
      'Search notes by tag',
      'Faster note list',
      'Dark mode for the editor',
      'Export notes as Markdown',
      'Fix a crash on empty notes',
      'Share a note by link',
      'Sort by last change',
      'Offline drafts',
    ];
    const runs = [];
    for (let i = 0; i < 60; i++) {
      const gate = i % 3 === 0;
      const fail = i === 1 || i === 9 || i === 22 || i === 40;
      runs.push({
        place: gate ? 'own-runner' : 'local',
        kind: gate ? 'gate' : 'precheck',
        result: fail ? 'fail' : 'pass',
        started: new Date(now - i * 5.5 * 3600e3).toISOString(),
        seconds: gate ? 420 + ((i * 37) % 300) : 140 + ((i * 23) % 120),
        why: 'push',
        git: { branch: 'feature-' + (i % 8), commit: hex(1000 + i), subject: subjects[i % 8], pr: 60 + (i % 8) },
        github: gate
          ? { run: 9000 + i, attempt: 1, repo: 'you/notes-app', event: 'pull_request', runner: 'Tower' }
          : null,
        suites: [
          {
            s: 'check:unit',
            r: fail ? 'fail' : 'pass',
            sec: 40 + (i % 9),
            tail: fail ? ['AssertionError: expected 3 notes, got 2', '    at notes.test.js:18'] : [],
          },
          { s: 'check:lint', r: 'pass', sec: 12 },
          { s: 'check:e2e', r: i % 4 ? 'kept' : 'pass', sec: 160 + (i % 30) },
          { s: 'check:security', r: 'pass', sec: 25 },
        ],
      });
    }
    fs.mkdirSync(path.join(dir, '.harness-console'));
    fs.writeFileSync(
      path.join(dir, '.harness-console', 'console.json'),
      JSON.stringify({ runs, deploys: [], keys: [] }),
    );
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'notes-app', private: true }));
    const run = (f) => {
      const src =
        fs.readFileSync(path.join(ROOT, 'src-tauri', 'engine', 'shared-runs.mjs'), 'utf8') +
        '\n' +
        fs.readFileSync(path.join(ROOT, 'src-tauri', 'engine', f), 'utf8');
      const out = execFileSync(process.execPath, ['--input-type=module', '-e', src, path.join(ROOT, 'kit'), dir], {
        maxBuffer: 1 << 26,
      }).toString();
      return JSON.parse(
        out
          .split('\n')
          .reverse()
          .find((l) => l.startsWith('{')),
      );
    };
    return { home_view: run('home-view.mjs'), gate_stats: run('gate-stats.mjs') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// The kit's own rules and releases, read from the kit this app carries (kit/LESSONS.md, kit/CHANGELOG.md) in the shape
// of the app's rules.rs and releases.rs answers, so Rules and Kit releases show real words.
function kitAnswers() {
  const plain = (t) => t.replace(/`/g, '').trim();
  const areas = [];
  let rule = null;
  for (const l of fs.readFileSync(path.join(ROOT, 'kit', 'LESSONS.md'), 'utf8').split(/\r?\n/)) {
    let m;
    if ((m = /^## ([A-Z])\. (.*)$/.exec(l))) {
      areas.push({ letter: m[1], title: m[2].trim(), rules: [] });
      rule = null;
      continue;
    }
    if (/^## /.test(l)) {
      rule = null;
      continue;
    }
    if ((m = /^- \*\*([A-Z]+-\d+)\. ([^*]+?)\*\*\s*(.*)$/.exec(l)) && areas.length) {
      rule = { id: m[1], title: m[2].replace(/\.$/, ''), text: plain(m[3]) };
      areas[areas.length - 1].rules.push(rule);
      continue;
    }
    if (rule && /^ {2}\S/.test(l)) rule.text += ' ' + plain(l);
  }
  const rels = [];
  let part = '';
  for (const l of fs.readFileSync(path.join(ROOT, 'kit', 'CHANGELOG.md'), 'utf8').split(/\r?\n/)) {
    let m;
    if ((m = /^## ([0-9.]+), (\d{4}-\d{2}-\d{2})$/.exec(l))) {
      rels.push({
        version: m[1],
        date: m[2],
        summary: '',
        kind: 'minor',
        changes: [],
        by_hand: [],
        nothing_by_hand: false,
        rollback: false,
        rules: [],
        current: !rels.length,
      });
      part = '';
      continue;
    }
    if (!rels.length) continue;
    const r = rels[rels.length - 1];
    if (l.trim() === 'What changed:') {
      part = 'c';
      continue;
    }
    if (l.trim() === 'By hand:') {
      part = 'h';
      continue;
    }
    const list = part === 'c' ? r.changes : part === 'h' ? r.by_hand : null;
    if (!list) continue;
    if (l.startsWith('- ')) list.push(plain(l.slice(2)));
    else if (/^ {2}\S/.test(l) && list.length) list[list.length - 1] += ' ' + plain(l);
  }
  rels.forEach((r, i) => {
    r.summary = (r.changes[0] || '').split('. ')[0].slice(0, 160);
    r.nothing_by_hand = /^Nothing/.test(r.by_hand[0] || '');
    const n = rels[i + 1];
    r.kind = !n
      ? 'first'
      : r.version.split('.')[0] !== n.version.split('.')[0]
        ? 'major'
        : r.version.split('.')[1] !== n.version.split('.')[1]
          ? 'minor'
          : 'patch';
  });
  return { kit_rules: { areas, done_checklist: [] }, kit_releases: rels.slice(0, 60) };
}

// The mock Tauri bridge: answers from the sample data, refuses everything else (as the app does with no vault).
function bridge(data) {
  try {
    localStorage.setItem('ds.tour.done', '1');
    localStorage.setItem('ds.tour.voice', 'off');
    localStorage.setItem('ds.guide.hangar', '1');
  } catch {
    /* fresh page */
  }
  window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        if (cmd === 'console_view')
          return data.console_view[args && args.section]
            ? Promise.resolve(data.console_view[args.section])
            : Promise.reject('no sample');
        return cmd in data ? Promise.resolve(data[cmd]) : Promise.reject('This picture uses sample data only.');
      },
    },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ label: 'main', listen: () => Promise.resolve(() => {}) }) },
  };
}

// Serves a file from ui/ for the made-up origin, refusing anything outside that folder; audio answers empty.
async function serve(route) {
  const file = path.join(UI, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!file.startsWith(UI + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
    return route.fulfill({ status: 404, body: '' });
  if (file.endsWith('.ogg')) return route.fulfill({ status: 200, body: '', contentType: 'audio/ogg' });
  return route.fulfill({
    body: fs.readFileSync(file),
    contentType: TYPES[path.extname(file)] || 'application/octet-stream',
  });
}

// Takes every picture asked for (all when none is named) and writes them as WebP.
async function main() {
  const only = process.argv.slice(2);
  const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-shots-'));
  const browser = await chromium.launch();
  const made = [];
  try {
    for (const s of SHOTS.filter((x) => !only.length || only.includes(x.name))) {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
      });
      await page.route(ORIGIN + '/**', serve);
      await page.addInitScript(bridge, answers(Date.now()));
      await page.goto(ORIGIN + '/index.html');
      await page.waitForTimeout(900);
      await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
      await page.evaluate((v) => {
        if (window.DS) window.DS.go(v);
      }, s.view);
      await page.waitForTimeout(700);
      if (s.run) {
        await page.evaluate(s.run);
        await page.waitForTimeout(600);
      }
      await page.evaluate(() => {
        const g = document.getElementById('guide');
        if (g) g.classList.add('quiet');
        document.querySelectorAll('.botvisit, #walkoffer').forEach((b) => b.remove());
      });
      const png = path.join(tmp, s.name + '.png');
      const part = s.part && (await page.$(s.part));
      if (part) await part.screenshot({ path: png });
      else await page.screenshot({ path: png });
      execFileSync('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-i',
        png,
        '-c:v',
        'libwebp',
        '-quality',
        '78',
        path.join(OUT, s.name + '.webp'),
      ]);
      made.push(s.name);
      await page.close();
    }
  } finally {
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('help-shots: ' + made.length + ' pictures in ui/help/img (' + made.join(', ') + ')');
}
main().catch((e) => {
  console.error('help-shots: ' + ((e && e.stack) || e));
  process.exit(1);
});

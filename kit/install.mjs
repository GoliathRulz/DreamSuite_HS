// Flow: read installation options, plan owned changes and install them in the target project.
// Works with: bin/version.mjs, the project manifest and the setup wizard.
// install.mjs - puts the Harness Kit into a repository. Run it from the unzipped kit folder:
//
//   node harness-kit/install.mjs --target ../my-app                 install (or upgrade) into ../my-app
//   node harness-kit/install.mjs --target ../my-app --dry           say what it would do, change nothing
//   node harness-kit/install.mjs --target ../my-app --project "My App" --branch main
//   node harness-kit/install.mjs --target ../my-app --add-config-keys   also add settings new in this version
//   node harness-kit/install.mjs --target ../my-app --allow-downgrade   install an older kit over a newer one
//
// UPGRADES (UPGRADE.md, written so an AI agent can follow it): the installer says which version is there and which
// it brings, lists each version's changes and the steps they need by hand (CHANGELOG.md), refuses to put an older
// kit over a newer one unless told to, says whether the gate workflow differs from the new template, and names the
// settings this version has that harness.config.json does not.
//
// WHAT IT WRITES (README-FIRST.md has the list, the install guide the why):
// harness/                      the kit's own files: adaptive/ (the device size walk), section508/ (the Section 508
// gate), crypto/ (the encryption levels), admin/ (the Admin and its tiles), ai/ (the AI roles), amazing3d/
// (Amazing3D's
// rules desk, art audit and engine), bin/ (the Reactor among them), char-rig/ (the character rig), console/, manual/,
// playtest/ (the play tester), runner/ (a self-hosted runner's setup), selftest/, setup/ and start.mjs (the setup
// page), vr/ (the VR checks), speech/ (offline text to speech, optional), packs/ (the optional packs, such as
// dashboard-qc/), INSTALL.md,
//                                 HARNESS.md, AGENT-ROLES.md, LESSONS.md.
//                                 The kit owns this folder: an upgrade replaces it, so your changes go elsewhere.
//   harness.config.json           your settings: the suites, the always-run ones, the folders to empty. Made once,
//                                 never overwritten (the npm scripts that start with check: are its first list).
//   .github/workflows/harness.yml the gate. Made when absent; on an upgrade the new one is in harness/templates/ to
//                                 compare with yours.
//   .github/pull_request_template.md   the task contract, when the repository has none.
//   CLAUDE.md                     made when absent; else one section is added that sends agents to harness/HARNESS.md.
//   PROJECT-LESSONS.md            the project's own lessons, made when absent (the kit's own are harness/LESSONS.md).
//   harness.ask.json              what `npm run harness:ask` searches (W-20): the kit's lessons, your lessons, the
//                                 harness guide and CLAUDE.md. Made once, never overwritten; add your own docs to it.
//   package.json                  ten scripts added when missing: harness:check, harness:console, harness:selftest,
//                                 harness:admin, harness:setup, harness:ai, harness:3d (Amazing3D's rules desk),
//                                 harness:reactor (RHE's Reactor), harness:selfrun (Amazing3D's self-run loop),
//                                 harness:ask (Ask the harness: which lesson or rule covers this).
//   .gitignore                    .harness/ and .harness-console/ (the local log and the console's book).
// Nothing else in the repository is touched, and nothing is deleted outside harness/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readChangelog, compareVersions, kitVersion, changesBetween } from './bin/version.mjs';
import { checkConfig } from './bin/config.mjs';

// Locate the distribution independently of the caller directory.
const KIT = path.dirname(fileURLToPath(import.meta.url));
// Only these distribution paths can be replaced during an upgrade.
export const OWNED = ['AMAZING3D-LICENSE.txt', 'AMAZING3D-NOTICE.txt', 'adaptive', 'section508', 'crypto', 'validation', 'admin', 'ai', 'amazing3d', 'bin', 'char-rig', 'console', 'manual', 'playtest', 'runner', 'setup', 'start.mjs', 'selftest', 'templates', 'vr', 'speech', 'packs', 'install.mjs', 'INSTALL.md', 'HARNESS.md', 'AGENT-ROLES.md', 'LESSONS.md', 'REACTOR.md', 'CHANNELS.md', 'README-FIRST.md', 'CHANGELOG.md', 'UPGRADE.md', 'VERSION.json'];
// Map project commands to their installed entry points.
const SCRIPTS = {
  'harness:check': 'node harness/bin/precheck.mjs',
  'harness:console': 'node harness/console/server.mjs',
  'harness:selftest': 'node harness/selftest/run.mjs',
  'harness:admin': 'node harness/admin/server.mjs',
  'harness:setup': 'node harness/start.mjs --target .',
  'harness:ai': 'node harness/ai/ask.mjs',
  'harness:3d': 'node harness/amazing3d/desk.mjs',
  'harness:reactor': 'node harness/bin/reactor.mjs',
  'harness:selfrun': 'node harness/amazing3d/selfrun.mjs',
  'harness:ask': 'node harness/bin/harness-ask.mjs',
  'harness:speech': 'node harness/speech/cli.mjs',
  'harness:carrier': 'node harness/bin/carrier.mjs',
};
// What harness:ask searches in a new install (W-20). The project adds its own docs; a missing file is skipped.
export const ASK_SOURCES = {
  sources: [
    { path: 'harness/LESSONS.md', kind: 'lessons' },
    { path: 'PROJECT-LESSONS.md', kind: 'lessons' },
    { path: 'harness/HARNESS.md', kind: 'sections' },
    { path: 'CLAUDE.md', kind: 'sections' },
  ],
  synonyms: { pr: ['pull request'], ci: ['gate', 'check'], flaky: ['flake'] },
};
const SECURITY_WORDS = /(security|auth|login|signin|sign-in|password|account|admin|payment|billing|money|permission|role|secret|csrf|xss)/;

// Read the project location and explicit upgrade options.
function parseArgs(argv) {
  const o = { target: null, dry: false, project: null, branch: null, addConfigKeys: false, allowDowngrade: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--target') o.target = argv[++i];
    else if (a === '--dry') o.dry = true;
    else if (a === '--project') o.project = argv[++i];
    else if (a === '--branch') o.branch = argv[++i];
    else if (a === '--add-config-keys') o.addConfigKeys = true;
    else if (a === '--allow-downgrade') o.allowDowngrade = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error('unknown argument: ' + a);
  }
  return o;
}

/**
 * What an upgrade of `target` to this kit means: { from, to, date, downgrade, same, changes, workflowDiffers,
 * configMissing }. `from` is the installed harness/VERSION.json's version, or null (none installed, or a kit from
 * before versions, 1.0.0 or earlier).
 */
export function upgradeInfo(target) {
  const mine = kitVersion(KIT) || { version: '0.0.0', date: null };
  const installed = fs.existsSync(path.join(target, 'harness')) ? kitVersion(path.join(target, 'harness')) : null;
  const from = installed ? installed.version : null;
  let entries = [];
  try { entries = readChangelog(fs.readFileSync(path.join(KIT, 'CHANGELOG.md'), 'utf8')); } catch (err) { /* none */ }
  const changes = from ? changesBetween(entries, from, mine.version) : fs.existsSync(path.join(target, 'harness')) ? changesBetween(entries, '1.0.0', mine.version) : [];
  let workflowDiffers = false;
  try {
    const cfgWf = fs.existsSync(path.join(target, 'harness.config.json')) ? (JSON.parse(fs.readFileSync(path.join(target, 'harness.config.json'), 'utf8')).workflow || '.github/workflows/harness.yml') : '.github/workflows/harness.yml';
    const wf = path.join(target, cfgWf);
    if (fs.existsSync(wf)) workflowDiffers = fs.readFileSync(wf, 'utf8').replace(/\r\n/g, '\n') !== fs.readFileSync(path.join(KIT, 'templates', 'harness.yml'), 'utf8').replace(/\r\n/g, '\n');
  } catch (err) { workflowDiffers = true; }
  let configMissing = [];
  try {
    const have = JSON.parse(fs.readFileSync(path.join(target, 'harness.config.json'), 'utf8'));
    configMissing = Object.keys(checkConfig({}).config).filter((k) => !(k in have));
  } catch (err) { /* no config yet: the install makes one */ }
  return {
    from, to: mine.version, date: mine.date, changes, workflowDiffers, configMissing,
    downgrade: !!from && compareVersions(from, mine.version) > 0,
    same: !!from && compareVersions(from, mine.version) === 0,
  };
}

/** The plan: every write the install makes, as { what, file, write() } rows, so --dry and the real run say the same. */
export function plan(target, opts) {
  const o = opts || {};
  const rows = [];
  const add = (what, file, write) => rows.push({ what, file, write });
  const exists = (f) => fs.existsSync(path.join(target, f));
  const read = (f) => fs.readFileSync(path.join(target, f), 'utf8');
  const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(target, f)), { recursive: true }); fs.writeFileSync(path.join(target, f), text); };

  // harness/: the kit's own files, replaced whole
  add(exists('harness') ? 'replace the kit\'s own folder' : 'add the kit\'s own folder', 'harness/', () => {
    const dest = path.join(target, 'harness');
    for (const part of OWNED) fs.rmSync(path.join(dest, part), { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });
    for (const part of OWNED) {
      const from = path.join(KIT, part);
      if (fs.existsSync(from)) fs.cpSync(from, path.join(dest, part), { recursive: true });
    }
    // A kit run from its source folder has no VERSION.json yet: the installed one always names its version.
    if (!fs.existsSync(path.join(dest, 'VERSION.json'))) {
      const v = kitVersion(KIT);
      if (v) fs.writeFileSync(path.join(dest, 'VERSION.json'), JSON.stringify({ kit: 'The Harness Kit', version: v.version, released: v.date, commit: 'unreleased' }, null, 2) + '\n');
    }
  });

  // package.json scripts
  let pkg = null, indent = 2;
  if (exists('package.json')) {
    const text = read('package.json');
    pkg = JSON.parse(text);
    const m = /\n([ \t]+)"/.exec(text);
    if (m) indent = m[1];
  }
  const project = o.project || (pkg && pkg.name) || path.basename(path.resolve(target));
  const missing = Object.keys(SCRIPTS).filter((k) => !(pkg && pkg.scripts && pkg.scripts[k]));
  if (!pkg) {
    add('make package.json with the nine harness scripts', 'package.json', () => put('package.json', JSON.stringify({ name: project.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'app', private: true, scripts: SCRIPTS }, null, 2) + '\n'));
  } else if (missing.length) {
    add('add ' + missing.join(', ') + ' to package.json scripts', 'package.json', () => {
      const p = JSON.parse(read('package.json'));
      p.scripts = p.scripts || {};
      for (const k of missing) p.scripts[k] = SCRIPTS[k];
      put('package.json', JSON.stringify(p, null, indent) + '\n');
    });
  }

  // harness.config.json
  if (!exists('harness.config.json')) {
    const suites = Object.keys((pkg && pkg.scripts) || {}).filter((k) => /^check:[a-z0-9][a-z0-9-]{0,63}$/.test(k));
    const always = suites.filter((s) => SECURITY_WORDS.test(s));
    const config = {
      project,
      defaultBranch: o.branch || 'main',
      label: 'ready-for-ci',
      workflow: '.github/workflows/harness.yml',
      suites,
      alwaysRun: always,
      resetPaths: ['data'],
      freshHours: 24,
      refuseOnEnv: [],
    };
    add('make harness.config.json (' + suites.length + ' check: suites found; ' + always.length + ' picked by name to run on every push, a default to review)', 'harness.config.json', () => put('harness.config.json', JSON.stringify(config, null, 2) + '\n'));
  }

  // harness.ask.json (W-20)
  if (!exists('harness.ask.json')) add('make harness.ask.json (what npm run harness:ask searches; add your own docs)', 'harness.ask.json', () => put('harness.ask.json', JSON.stringify(ASK_SOURCES, null, 2) + '\n'));

  // the workflow and the pull request template
  if (!exists('.github/workflows/harness.yml')) {
    add('add the gate workflow', '.github/workflows/harness.yml', () => {
      let wf = fs.readFileSync(path.join(KIT, 'templates', 'harness.yml'), 'utf8');
      if (o.branch && o.branch !== 'main') wf = wf.replace(/branches: \[main\]/g, 'branches: [' + o.branch + ']');
      put('.github/workflows/harness.yml', wf);
    });
  }
  const prTemplates = ['.github/pull_request_template.md', '.github/PULL_REQUEST_TEMPLATE.md', 'PULL_REQUEST_TEMPLATE.md', 'docs/PULL_REQUEST_TEMPLATE.md'];
  if (!prTemplates.some(exists)) add('add the task contract as the pull request template', '.github/pull_request_template.md', () => put('.github/pull_request_template.md', fs.readFileSync(path.join(KIT, 'templates', 'pull_request_template.md'), 'utf8')));

  // CLAUDE.md
  const claude = fs.readFileSync(path.join(KIT, 'templates', 'CLAUDE.md'), 'utf8').replace(/\{\{PROJECT\}\}/g, project);
  if (!exists('CLAUDE.md')) add('make CLAUDE.md (the rules every agent reads first)', 'CLAUDE.md', () => put('CLAUDE.md', claude));
  else if (!read('CLAUDE.md').includes('harness/HARNESS.md')) {
    const section = claude.slice(claude.indexOf('## The harness'));
    add('add a "The harness" section to CLAUDE.md', 'CLAUDE.md', () => put('CLAUDE.md', read('CLAUDE.md').replace(/\s*$/, '\n\n') + section));
  }

  if (!exists('PROJECT-LESSONS.md')) add('make PROJECT-LESSONS.md (the project\'s own lessons)', 'PROJECT-LESSONS.md', () => put('PROJECT-LESSONS.md', fs.readFileSync(path.join(KIT, 'templates', 'PROJECT-LESSONS.md'), 'utf8').replace(/\{\{PROJECT\}\}/g, project)));

  // Settings new in this version, added with their defaults only when asked (--add-config-keys); yours are kept.
  if (o.addConfigKeys && exists('harness.config.json')) {
    const have = JSON.parse(read('harness.config.json'));
    const defaults = checkConfig({}).config;
    const lack = Object.keys(defaults).filter((k) => !(k in have));
    if (lack.length) add('add the settings new in this version with their defaults: ' + lack.join(', '), 'harness.config.json', () => {
      const now = JSON.parse(read('harness.config.json'));
      for (const k of lack) if (!(k in now)) now[k] = defaults[k];
      put('harness.config.json', JSON.stringify(now, null, 2) + '\n');
    });
  }

  // .gitignore
  const want = ['.harness/', '.harness-console/'];
  const have = exists('.gitignore') ? read('.gitignore').split(/\r?\n/).map((l) => l.trim()) : [];
  const lack = want.filter((w) => !have.includes(w) && !have.includes(w.replace(/\/$/, '')));
  if (lack.length) add('ignore ' + lack.join(' and ') + ' in git', '.gitignore', () => put('.gitignore', (exists('.gitignore') ? read('.gitignore').replace(/\s*$/, '\n') : '') + '# the Harness Kit: the local check log and the console\'s book\n' + lack.join('\n') + '\n'));
  return { rows, project };
}

// Show the next setup steps after installation.
const NEXT = `
The easy way: npm run harness:setup opens a page that walks every step below, checking each one.
Or by hand, in this order (the install guide, harness/manual/install.html, has each step with its screens):
  1. Review harness.config.json: "suites" in the order the gate runs them, "alwaysRun" for sign-in, account, money
     and security suites, "resetPaths" for the folders your checks write state into, "refuseOnEnv" for a variable only
     your production host sets.
  2. npm run harness:selftest           proves the kit works on this machine.
  3. npm run harness:check -- --dry --why   then npm run harness:check: your first local run.
  4. On your CI host: make the label "ready-for-ci", and protect the default branch so the "harness-gate" check is
     required.
  5. npm run harness:admin (or on your server, behind https): make the owner on its Console with the setup code it
     prints, then make a runner key there. Put it in the CI secret HARNESS_KEY, and the console's https address in the variable
     HARNESS_URL. Never paste a key in a chat.
  6. Your deploy step: node harness/bin/send-run.mjs --deploy <commit> lights the fourth light.
  7. A WebXR page (a headset game or view): harness/vr/README.md, starting with node harness/vr/selftest.mjs.
  8. An app that talks, or spoken walkthroughs: harness/speech/README.md (npm run harness:speech -- install, offline after).
  9. Any page people use on phones, tablets or computers: harness/adaptive/README.md (the device size walk).
 10. A game, or any page people play through: harness/playtest/README.md (the play tester, npm run playtest).
 11. Pages that must be usable by people with disabilities (Section 508, WCAG): harness/section508/README.md (off until you turn it on).
 12. Anything that talks over a network: harness/crypto/README.md (encryption levels; Post-quantum unless you pick another).
Read harness/HARNESS.md (how the line runs) and harness/LESSONS.md (the rules) before the first change.
`;

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (err) { console.error(err.message); process.exit(2); }
  if (o.help || !o.target) { console.log('usage: node harness-kit/install.mjs --target <repository> [--dry] [--project <name>] [--branch <default branch>] [--add-config-keys] [--allow-downgrade]'); process.exit(o.help ? 0 : 2); }
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 20) { console.error('The Harness Kit needs Node 20 or later (22.15 or later to keep passes: older Node runs every suite every time).'); process.exit(2); }
  const target = path.resolve(o.target);
  if (!fs.existsSync(path.join(target, '.git'))) { console.error(target + ' is not the top of a git repository (no .git there). The harness reads git to know what changed.'); process.exit(2); }
  if (path.resolve(KIT) === path.join(target, 'harness')) { console.error('Run the installer from the unzipped kit, not from a repository\'s harness/ folder.'); process.exit(2); }
  const up = upgradeInfo(target);
  if (up.downgrade && !o.allowDowngrade) { console.error('harness/ there is version ' + up.from + ', newer than this kit (' + up.to + '). Nothing changed. To put the older one in anyway: --allow-downgrade.'); process.exit(3); }
  const { rows, project } = plan(target, o);
  console.log('The Harness Kit ' + up.to + (up.date ? ' (' + up.date + ')' : '') + ': ' + (up.from ? (up.same ? 'the same version is installed, so this refreshes its files' : (up.downgrade ? 'DOWNGRADE from ' : 'upgrade from ') + up.from) : fs.existsSync(path.join(target, 'harness')) ? 'upgrade from a kit before versions (1.0.0 or earlier)' : 'a new install') + '.');
  for (const c of up.changes) {
    console.log('  ' + c.version + ', ' + c.date + ':');
    for (const x of c.changed) console.log('    - ' + x);
    for (const x of c.byHand) console.log('    BY HAND: ' + x);
  }
  if (up.from || fs.existsSync(path.join(target, 'harness'))) {
    if (up.workflowDiffers) console.log('  The gate workflow differs from this version\'s template (harness/templates/harness.yml): bring the template\'s changes into yours, keeping your own lines (UPGRADE.md step 4).');
    if (up.configMissing.length) console.log('  harness.config.json lacks settings this version has: ' + up.configMissing.join(', ') + (o.addConfigKeys ? ' (added with their defaults below).' : ' (their defaults apply; --add-config-keys writes them in).'));
  }
  console.log((o.dry ? 'Would install' : 'Installing') + ' the Harness Kit for "' + project + '" into ' + target + ':');
  for (const r of rows) {
    console.log('  ' + r.file.padEnd(36) + ' ' + r.what);
    if (!o.dry) r.write();
  }
  if (!rows.length) console.log('  nothing to do');
  if (!o.dry) console.log(NEXT);
}

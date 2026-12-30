// Flow: Read project settings and apply validated defaults for the suite runners.
// Works with: ../console/speed.mjs, ../admin/releases.mjs, ./carrier-settings.mjs.
// harness/bin/config.mjs - the one place the harness reads harness.config.json (the repository's root).
//
// Every tool in harness/bin reads the project's settings through this file, so a project changes one file to tune
// its line: the gate's suites in order, the ones that run on every push, the folders emptied before each suite, how
// long a kept pass stays fresh, the default branch, the label that lets a pull request run on the hosted CI, and the
// environment variables that mark a production host, where no check may ever run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { limitsOf } from '../console/speed.mjs';
import { settingsOf as releaseSettings } from '../admin/releases.mjs';
import { settingsOf as carrierSettings } from './carrier-settings.mjs';
import { settingsOf as valueSettings } from '../console/value-settings.mjs';

// Directory containing the installed harness.
export const HARNESS_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Project root containing the harness directory.
export const ROOT = path.dirname(HARNESS_DIR);
// Path to the project configuration file.
export const CONFIG_FILE = 'harness.config.json';
// Syntax required for registered suite names.
export const SUITE_NAME = /^check:[a-z0-9][a-z0-9-]{0,63}$/;

// Configuration values used when the project omits options.
const DEFAULTS = {
  project: '',
  defaultBranch: 'main',
  label: 'ready-for-ci',
  workflow: '.github/workflows/harness.yml',
  suites: [],
  offGate: {},
  alwaysRun: [],
  resetPaths: ['data'],
  freshHours: 24,
  refuseOnEnv: [],
  suiteEnv: [],
  needsIdle: [],
  speed: null,
  releases: null,
  carrier: null,
  value: null,
};

// The settings that change no suite's answer: a pass recorded before a change to one of them still holds.
export const NOT_AN_INPUT = ['project', 'defaultBranch', 'label', 'suites', 'offGate', 'alwaysRun', 'refuseOnEnv', 'console', 'needsIdle', 'speed', 'releases', 'carrier', 'value'];

/** The settings, checked whole. A setting of the wrong shape stops the tool: a guess here would run the wrong
 * suites. */
export function checkConfig(raw, pkgText) {
  const c = Object.assign({}, DEFAULTS, raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {});
  const problems = [];
  // "suites": "package.json" (LESSONS.md P-25): every check: script there, in its order, less "offGate" (name -> why
  // it is not on the gate). A new suite is then one line of package.json, never a second list two branches meet on.
  if (!c.offGate || typeof c.offGate !== 'object' || Array.isArray(c.offGate) || !Object.values(c.offGate).every((w) => typeof w === 'string' && w.length > 3)) problems.push('offGate: an object of check: script name -> why it is not on the gate');
  else if (c.suites === 'package.json') {
    let scripts = null;
    try { scripts = JSON.parse(pkgText).scripts || {}; } catch { problems.push('suites: "package.json", but package.json could not be read'); }
    if (scripts) {
      const names = Object.keys(scripts).filter((s) => SUITE_NAME.test(s));
      for (const k of Object.keys(c.offGate)) if (!names.includes(k)) problems.push('offGate: ' + k + ' is not a check script in package.json');
      c.suites = names.filter((s) => !Object.prototype.hasOwnProperty.call(c.offGate, s));
    }
  }
  if (!Array.isArray(c.suites) || !c.suites.every((s) => SUITE_NAME.test(s))) problems.push('suites: a list of npm script names that start with check:');
  else if (new Set(c.suites).size !== c.suites.length) problems.push('suites: a name is listed twice');
  if (!Array.isArray(c.alwaysRun) || !c.alwaysRun.every((s) => Array.isArray(c.suites) && c.suites.includes(s))) problems.push('alwaysRun: names from suites only');
  // "needsIdle" (rule T-37): suites that time their own work (frame time) and so wait for idle cores before they run
  if (!Array.isArray(c.needsIdle) || !c.needsIdle.every((s) => Array.isArray(c.suites) && c.suites.includes(s))) problems.push('needsIdle: names from suites only');
  if (!Array.isArray(c.resetPaths) || !c.resetPaths.every((p) => typeof p === 'string' && /^[A-Za-z0-9._-][A-Za-z0-9._/-]*$/.test(p) && !p.includes('..') && !p.startsWith('.git'))) problems.push('resetPaths: plain folder names inside the repository');
  if (!(Number.isFinite(c.freshHours) && c.freshHours > 0 && c.freshHours <= 168)) problems.push('freshHours: a number of hours from 1 to 168');
  if (typeof c.defaultBranch !== 'string' || !/^[A-Za-z0-9._/-]{1,100}$/.test(c.defaultBranch)) problems.push('defaultBranch: a branch name');
  if (typeof c.label !== 'string' || !/^[A-Za-z0-9._ -]{1,50}$/.test(c.label)) problems.push('label: a label name');
  if (typeof c.workflow !== 'string' || !/^\.github\/workflows\/[A-Za-z0-9._-]+\.ya?ml$/.test(c.workflow)) problems.push('workflow: a file in .github/workflows/');
  if (!Array.isArray(c.refuseOnEnv) || !c.refuseOnEnv.every((v) => typeof v === 'string' && /^[A-Z_][A-Z0-9_]{0,63}$/.test(v))) problems.push('refuseOnEnv: environment variable names');
  if (!Array.isArray(c.suiteEnv) || !c.suiteEnv.every((v) => typeof v === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(v))) problems.push('suiteEnv: environment variable names a suite may see');
  else if (c.suiteEnv.some((v) => /KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE|SESSION|PRIVATE/.test(v.toUpperCase()))) problems.push('suiteEnv: a name that says it holds a secret is never given to a suite (LESSONS.md R-11)');
  // "speed" (LESSONS.md P-40): the console's speed allowance and double green target; left out, the starting values
  if (c.speed != null) for (const p of limitsOf(c.speed).problems) problems.push(p);
  // "releases" (CHANNELS.md 2c): where the Admin's Releases tile reads the notes; left out, RELEASE_NOTES.md and
  // docs/changes
  if (c.releases != null) for (const p of releaseSettings(c.releases).problems) problems.push(p);
  // "carrier" (LESSONS.md P-43): how carriers are planned; "value" (P-44): the five measures' targets
  if (c.carrier != null) for (const p of carrierSettings(c.carrier).problems) problems.push(p);
  if (c.value != null) for (const p of valueSettings(c.value).problems) problems.push(p);
  return { config: c, problems };
}

/** harness.config.json from `root` (default: the repository this harness sits in). Throws with every problem named. */
export function loadConfig(root) {
  const file = path.join(root || ROOT, CONFIG_FILE);
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) {
    throw new Error(CONFIG_FILE + ' could not be read (' + (err.code === 'ENOENT' ? 'there is none: run the installer, or copy harness.config.example.json' : err.message) + ')');
  }
  let pkgText = null;
  try { pkgText = fs.readFileSync(path.join(root || ROOT, 'package.json'), 'utf8'); } catch { /* checkConfig says so if it needs it */ }
  const { config, problems } = checkConfig(raw, pkgText);
  if (problems.length) throw new Error(CONFIG_FILE + ' needs fixing:\n  ' + problems.join('\n  '));
  return config;
}

/** The files whose change makes every suite run again: how the suites are started and traced, not what they test. */
export function keyFiles(config) {
  // The lockfiles are here because installed packages are not in git: the trace sees a read of node_modules, never its
  // version, so a lockfile change reruns everything rather than keep a pass made with other packages.
  return [config.workflow, 'harness/bin/trace-reads.cjs', 'harness/bin/proven-suites.mjs', 'harness/bin/config.mjs', CONFIG_FILE, 'package.json', '.npmrc',
    'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml'];
}

/** The first production marker set in `env` (config.refuseOnEnv), or null. No check runs where one is set. */
export function productionMarker(config, env) {
  for (const name of config.refuseOnEnv || []) if (env[name]) return name;
  return null;
}

#!/usr/bin/env node
/**
 * s508-switch.mjs - turns the Section 508 gate on or off for a project and reads where it stands, for a desktop app or
 * a script. Produced by the Harness Kit.
 *
 *   node s508-switch.mjs <project> state            (is it on, and is it installed)
 *   node s508-switch.mjs <project> on               (config, check:508 script and suite, ignore line; never over yours)
 *   node s508-switch.mjs <project> off              (takes check:508 out of the suites; config and reports stay)
 *   node s508-switch.mjs <project> view             (the latest run, the fix loop, the manual list, the badges)
 *   node s508-switch.mjs <project> tick <1..7> <who>   (tick one manual item for the latest run's build)
 *   node s508-switch.mjs <project> badge <1..10>       (a badge from the latest run, refused with the reason)
 *
 * Each prints one line of JSON. On uses the device walk's adaptive.config.mjs when the project has one (same screens),
 * else writes section508.config.mjs for the project's static pages. Off hides the gate and keeps every file, so on
 * again picks up where it was. Nothing here loads the project's config or runs its code: it reads and writes files.
 * Flow: project -> package.json + harness.config.json + config -> state; s508-report/ -> view.
 * Works with: s508-run.mjs, s508-loop.mjs (MANUAL ticks), s508-badge.mjs (stale), ../start.mjs (pages folders).
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ticks, tick as tickOne } from './s508-loop.mjs';
import { stale, canBadge, svg, DESIGNS } from './s508-badge.mjs';
import { MANUAL } from './s508-report.mjs';

// The suite's name, and where the gate writes its reports.
const SUITE = 'check:508';
const OUT = 's508-report';
// Folders that may hold a project's pages, in the order the kit's setup looks (start.mjs PAGE_FOLDERS).
const PAGE_FOLDERS = ['public', 'static', 'www', 'dist', 'build', 'site', 'web', 'src', 'app', '.'];

// Reads a JSON file, or null.
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { return null; } };
// Writes a JSON file the way npm does (two spaces, a closing newline).
const writeJson = (f, v) => writeFileSync(f, JSON.stringify(v, null, 2) + '\n');

// The config file the gate uses for this project: its own, the device walk's, or none yet.
function configOf(target) {
  for (const f of ['section508.config.mjs', 'adaptive.config.mjs']) if (existsSync(join(target, f))) return f;
  return '';
}
// The first folder with an index.html, as the kit's setup finds pages.
function pagesOf(target) {
  for (const f of PAGE_FOLDERS) if (existsSync(join(target, f, 'index.html'))) return f;
  return '';
}

// Where the gate stands: installed (the kit's part is there), on (in the suites), config, script.
export function state(target) {
  const pkg = readJson(join(target, 'package.json')) || {};
  const scripts = pkg.scripts || {};
  const cfg = readJson(join(target, 'harness.config.json')) || {};
  const on = cfg.suites === 'package.json' ? !!scripts[SUITE] : Array.isArray(cfg.suites) && cfg.suites.includes(SUITE);
  return { installed: existsSync(join(target, 'harness', 'section508', 's508-run.mjs')), on, config: configOf(target), script: !!scripts[SUITE], pages: pagesOf(target) };
}

// Turns the gate on: a config only when there is none, the script and the suite; returns what it did.
export function on(target) {
  const s = state(target);
  if (!s.installed) return { ok: false, reason: 'install-first' };
  const cfgFile = join(target, 'harness.config.json');
  const cfg = readJson(cfgFile);
  if (!cfg) return { ok: false, reason: 'install-first' };
  const done = [];
  let conf = s.config;
  if (!conf) {
    if (!s.pages) return { ok: false, reason: 'no-pages' };
    const q = (v) => JSON.stringify(String(v));
    writeFileSync(join(target, 'section508.config.mjs'), ['// section508.config.mjs - the Section 508 gate (harness/section508/README.md). Written when it was turned on;',
      '// yours to change: list every screen and state people reach, dialogs and errors included.',
      'export default {',
      '  name: ' + q(cfg.project || basename(target)) + ',',
      '  build: process.env.GIT_COMMIT || \'\',',
      '  serve: ' + q(s.pages === '.' ? '.' : './' + s.pages) + ',',
      '  allowHosts: [],',
      '  screens: [{ name: \'start\', path: \'/\' }],',
      '  section508: { optional: [], precheck: [], helpful: [], accept: [] },',
      '};', ''].join('\n'));
    conf = 'section508.config.mjs';
    done.push(conf);
  }
  const pkgFile = join(target, 'package.json');
  const pkg = readJson(pkgFile) || {};
  pkg.scripts = pkg.scripts || {};
  if (!pkg.scripts[SUITE]) { pkg.scripts[SUITE] = 'node harness/section508/s508-run.mjs --config ' + conf; writeJson(pkgFile, pkg); done.push('package.json ' + SUITE); }
  if (Array.isArray(cfg.suites) && !cfg.suites.includes(SUITE)) { cfg.suites.push(SUITE); writeJson(cfgFile, cfg); done.push('harness.config.json suites'); }
  const ign = join(target, '.gitignore');
  const text = existsSync(ign) ? readFileSync(ign, 'utf8') : '';
  if (!/^\/?s508-report\/?$/m.test(text)) { writeFileSync(ign, text + (text && !text.endsWith('\n') ? '\n' : '') + OUT + '/\n'); done.push('.gitignore ' + OUT + '/'); }
  return { ok: true, done, needs: 'npm i -D playwright axe-core && npx playwright install chromium' };
}

// Turns the gate off: out of the suites only; the config, the script and every report stay.
export function off(target) {
  const cfgFile = join(target, 'harness.config.json');
  const cfg = readJson(cfgFile);
  if (!cfg) return { ok: false, reason: 'install-first' };
  const done = [];
  if (Array.isArray(cfg.suites) && cfg.suites.includes(SUITE)) { cfg.suites = cfg.suites.filter((x) => x !== SUITE); writeJson(cfgFile, cfg); done.push('harness.config.json suites'); }
  if (cfg.suites === 'package.json') {
    const pkgFile = join(target, 'package.json');
    const pkg = readJson(pkgFile) || {};
    if (pkg.scripts && pkg.scripts[SUITE]) { pkg.scripts['off:' + SUITE] = pkg.scripts[SUITE]; delete pkg.scripts[SUITE]; writeJson(pkgFile, pkg); done.push('package.json ' + SUITE + ' kept as off:' + SUITE); }
  }
  return { ok: true, done };
}

// The latest run as a screen shows it: verdict, counts by tier, the fix loop, the manual list for its build, badges.
export function view(target) {
  const s = state(target);
  const out = join(target, OUT);
  const r = readJson(join(out, 'results.json'));
  if (!r) return Object.assign({ run: null }, s);
  const open = r.findings.filter((f) => !f.accepted && f.tier !== 'note');
  const count = (tier) => open.filter((f) => f.tier === tier).length;
  const loop = readJson(join(out, 'loop.json'));
  const done = ticks(target, r.build || '');
  const badges = existsSync(out) ? readdirSync(out).filter((f) => /^s508-badge-\d+\.svg$/.test(f)).map((f) => {
    const m = /"runId":"([^"]+)"/.exec(readFileSync(join(out, f), 'utf8'));
    const run = m ? m[1] : '';
    return { file: f, design: Number(f.replace(/\D/g, '')), run, stale: stale(run, r) };
  }) : [];
  return Object.assign({}, s, {
    run: { runId: r.runId, sha256: r.sha256, verdict: r.verdict, build: r.build, started: r.started, screens: r.screens, sizes: r.sizes },
    counts: { required: count('required'), optional: count('optional'), helpful: count('helpful'), accepted: r.findings.filter((f) => f.accepted).length },
    findings: open.slice(0, 200).map((f) => ({ screen: f.screen, size: f.size, rule: f.rule, sc: f.sc, tier: f.tier, what: f.what, target: f.target || '', fix: f.fix || '' })),
    loop: loop && loop.runId === r.runId ? { forAi: loop.forAi, forPerson: loop.forPerson, fixed: loop.fixed, proposed: loop.proposed } : null,
    manual: MANUAL.map((text, i) => ({ n: i + 1, text, by: done[i + 1] ? done[i + 1].by : '', at: done[i + 1] ? done[i + 1].at : '' })),
    designs: DESIGNS.map((d, i) => ({ n: i + 1, name: d.name, shape: d.shape })),
    badges,
  });
}

// Ticks manual item n for the latest run's build, by who; returns how many are ticked.
export function tick(target, n, by) {
  const r = readJson(join(target, OUT, 'results.json'));
  if (!r) return { ok: false, reason: 'no-run' };
  if (!r.build) return { ok: false, reason: 'no-build' };
  try { return { ok: true, ticked: Object.keys(tickOne(target, r.build, n, by)).length }; } catch (e) { return { ok: false, reason: String(e.message || e) }; }
}

// Makes badge design n (1 to 10) from the latest run when it passed and its build is ticked; returns the SVG.
export function badge(target, n) {
  const i = Number(n) - 1;
  if (!(i >= 0 && i < DESIGNS.length)) return { ok: false, reason: 'design is 1 to ' + DESIGNS.length };
  const r = readJson(join(target, OUT, 'results.json'));
  if (!r) return { ok: false, reason: 'no-run' };
  const why = canBadge(r, ticks(target, r.build || ''));
  if (why) return { ok: false, reason: why };
  const text = svg(r, i);
  writeFileSync(join(target, OUT, 's508-badge-' + (i + 1) + '.svg'), text);
  return { ok: true, file: OUT + '/s508-badge-' + (i + 1) + '.svg', svg: text };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, what, a, b] = process.argv.slice(2);
  const target = resolve(dir || '.');
  const fn = { state, on, off, view, tick, badge }[what || 'state'];
  if (!fn) { console.error('usage: node s508-switch.mjs <project> state|on|off|view|tick <n> <who>|badge <n>'); process.exitCode = 2; }
  else console.log(JSON.stringify(fn(target, a, b)));
}

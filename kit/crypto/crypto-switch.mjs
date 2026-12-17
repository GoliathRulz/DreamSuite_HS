#!/usr/bin/env node
/**
 * crypto-switch.mjs - reads and sets a project's encryption level, for a desktop app or a script. Produced by the
 * Harness Kit.
 *
 *   node crypto-switch.mjs <project> state               (the level, its step-downs, and whether the check is on)
 *   node crypto-switch.mjs <project> level <pq|modern|compatible>
 *                                                        (writes crypto.config.json, keeps its step-downs, and adds
 *                                                         the check:crypto script and suite; never over yours)
 *   node crypto-switch.mjs <project> scan                (the scan's findings, waivers and platform notes)
 *
 * Each prints one line of JSON. Nothing here runs the project's code or connects anywhere: it reads and writes files.
 * Flow: project -> crypto.config.json + package.json + harness.config.json -> state; crypto-scan.mjs -> scan.
 * Works with: crypto-scan.mjs (the scan and the levels), LEVELS.md, README.md.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scan } from './crypto-scan.mjs';

/** The suite's name and the levels a project may pick, strongest first. */
const SUITE = 'check:crypto';
const LEVELS = ['pq', 'modern', 'compatible'];

/** Reads a JSON file, or null when it is missing or broken. */
function readJson(f) {
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}

/** Writes a JSON file the way npm does (two spaces, a closing newline). */
function writeJson(f, v) {
  writeFileSync(f, JSON.stringify(v, null, 2) + '\n');
}

/** Where the project stands: installed, level and where it came from, step-downs, and whether the check runs. */
export function state(target) {
  const pkg = readJson(join(target, 'package.json')) || {};
  const scripts = pkg.scripts || {};
  const cfg = readJson(join(target, 'harness.config.json')) || {};
  const on = cfg.suites === 'package.json' ? !!scripts[SUITE] : Array.isArray(cfg.suites) && cfg.suites.includes(SUITE);
  const file = join(target, 'crypto.config.json');
  const c = existsSync(file) ? readJson(file) : null;
  if (existsSync(file) && !c) return { ok: false, reason: 'config-broken' };
  // A level the kit does not know is an error, never quietly read as Post-quantum (the scan refuses it too).
  if (c && c.level !== undefined && !LEVELS.includes(c.level)) return { ok: false, reason: 'level-unknown' };
  return {
    ok: true,
    installed: existsSync(join(target, 'harness', 'crypto', 'crypto-scan.mjs')),
    level: c && LEVELS.includes(c.level) ? c.level : 'pq',
    from: c ? 'crypto.config.json' : 'default',
    stepDowns: c && Array.isArray(c.stepDowns) ? c.stepDowns : [],
    on,
    script: !!scripts[SUITE],
  };
}

/** Sets the level: the config file (step-downs kept), the script and the suite; returns what it did. */
export function setLevel(target, level) {
  if (!LEVELS.includes(level)) return { ok: false, reason: 'not-a-level' };
  const s = state(target);
  if (!s.ok) return s;
  if (!s.installed) return { ok: false, reason: 'install-first' };
  const cfgFile = join(target, 'harness.config.json');
  const cfg = readJson(cfgFile);
  if (!cfg) return { ok: false, reason: 'install-first' };
  const done = [];
  const file = join(target, 'crypto.config.json');
  const old = readJson(file) || {};
  if (old.level !== level) {
    writeJson(file, { ...old, level, stepDowns: Array.isArray(old.stepDowns) ? old.stepDowns : [] });
    done.push('crypto.config.json level ' + level);
  }
  const pkgFile = join(target, 'package.json');
  const pkg = readJson(pkgFile);
  if (pkg) {
    pkg.scripts = pkg.scripts || {};
    if (!pkg.scripts[SUITE]) {
      pkg.scripts[SUITE] = 'node harness/crypto/crypto-scan.mjs .';
      writeJson(pkgFile, pkg);
      done.push('package.json ' + SUITE);
    }
  }
  if (Array.isArray(cfg.suites) && !cfg.suites.includes(SUITE)) {
    cfg.suites.push(SUITE);
    writeJson(cfgFile, cfg);
    done.push('harness.config.json suites');
  }
  return { ok: true, done };
}

/** Command line: one line of JSON for each action. */
function main() {
  const [dir, what, arg] = process.argv.slice(2);
  if (!dir || !['state', 'level', 'scan'].includes(what)) {
    console.error('usage: node crypto-switch.mjs <project> state|level <pq|modern|compatible>|scan');
    process.exit(2);
  }
  const target = resolve(dir);
  let out;
  try {
    if (what === 'state') out = state(target);
    else if (what === 'level') out = setLevel(target, arg);
    else out = scan(target);
  } catch (e) {
    out = { ok: false, reason: 'error', message: String(e.message || e) };
  }
  console.log(JSON.stringify(out));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

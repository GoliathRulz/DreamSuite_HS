// Flow: Parse release entries and calculate the digest of the kit contents.
// Works with: the harness runner and its project configuration.
// harness/bin/version.mjs - which version of the kit this is, and what changed since another.
//
// The kit's version lives in one place: the newest entry of CHANGELOG.md ("## 1.1.0, 2026-11-08"). Every entry says
// what changed and what an upgrade needs by hand; the newest also records a hash of every other kit file ("Files:"),
// so a kit whose files changed without a new version is caught before it ships. VERSION.json (made when the kit is
// packed) repeats the version, so an installed harness/ says which one it is.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Release heading pattern for parsing version and date.
const HEAD = /^## (\d+)\.(\d+)\.(\d+), (\d{4}-\d{2}-\d{2})\s*$/;

/** The entries of a CHANGELOG.md, newest first: [{ version, date, files, changed: [], byHand: [] }]. */
export function readChangelog(text) {
  const out = [];
  let cur = null, part = null;
  for (const line of String(text).split(/\r?\n/)) {
    const m = HEAD.exec(line);
    if (m) {
      cur = { version: m[1] + '.' + m[2] + '.' + m[3], date: m[4], files: null, changed: [], byHand: [] };
      out.push(cur); part = null;
      continue;
    }
    if (!cur) continue;
    const f = /^Files: (sha256 [0-9a-f]{64}|not recorded)\s*$/.exec(line);
    if (f) { cur.files = f[1]; continue; }
    if (/^What changed:\s*$/.test(line)) { part = 'changed'; continue; }
    if (/^By hand:\s*$/.test(line)) { part = 'byHand'; continue; }
    const item = /^- (.*)$/.exec(line);
    if (item && part) cur[part].push(item[1]);
    else if (/^  \S/.test(line) && part && cur[part].length) cur[part][cur[part].length - 1] += ' ' + line.trim();
  }
  return out;
}

/** -1, 0 or 1, comparing two "major.minor.patch" versions. */
export function compareVersions(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return 0;
}

/** Every file of the kit folder but CHANGELOG.md and VERSION.json, as sorted relative paths. */
export function kitFiles(dir) {
  const out = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (r !== 'CHANGELOG.md' && r !== 'VERSION.json') out.push(r);
    }
  };
  walk(dir, '');
  return out.sort();
}

/** "sha256 <hex>" over every kit file's path and bytes (CHANGELOG.md and VERSION.json aside). */
export function filesHash(dir) {
  const h = crypto.createHash('sha256');
  for (const r of kitFiles(dir)) {
    h.update(r + '\0');
    h.update(fs.readFileSync(path.join(dir, r)));
    h.update('\0');
  }
  return 'sha256 ' + h.digest('hex');
}

/** The kit at `dir`: { version, date } from VERSION.json when packed, else from CHANGELOG.md; null when neither. */
export function kitVersion(dir) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(dir, 'VERSION.json'), 'utf8'));
    if (v && /^\d+\.\d+\.\d+$/.test(String(v.version || ''))) return { version: v.version, date: v.released || null };
  } catch (err) { /* not packed, or an older kit */ }
  try {
    const top = readChangelog(fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8'))[0];
    if (top) return { version: top.version, date: top.date };
  } catch (err) { /* none */ }
  return null;
}

/** The entries after `from` up to and including `to` (newest first): what an upgrade from `from` brings. */
export function changesBetween(entries, from, to) {
  return entries.filter((e) => (!from || compareVersions(e.version, from) > 0) && compareVersions(e.version, to) <= 0);
}

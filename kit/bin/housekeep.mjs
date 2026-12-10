// bin/housekeep.mjs - A MACHINE THAT RUNS CHECKS CLEANS UP AFTER ITSELF, ON ITS OWN, AND SAYS SO BEFORE A DISK FILLS
// (rule R-16). Suites clean what they make (T-3), but a runner machine still fills: temp folders a killed run left,
// caches, crash dumps, old checkouts of finished batches, and a virtual disk that never gives back what it freed. A
// full disk stops every run at once, so cleaning is a job of its own: after every run and on a schedule, never by hand.
//
// Pure planning plus two small actions. A sweep is { dir, names: ["prefix*", "*", "exact"], days, kind }: the entries
// directly in `dir` whose name matches and whose newest change (the entry and, for a folder, anything inside it) is
// older than `days`. A protected path (or anything under it) is never in a plan, whatever a sweep says, and neither is
// an entry that holds a lock file named in `locks` (a run that is still going). A floor is { path, minFreeGB,
// minFreePct }: below either, the drive is named, so the caller can alarm and refuse to start new work.
import fs from 'node:fs';
import path from 'node:path';

const DAY = 86400000;

/** Case-insensitive on Windows paths, exact elsewhere. */
const isWin = (p) => /^[A-Za-z]:([\\/]|$)/.test(String(p)) || process.platform === 'win32';
const norm = (p) => (isWin(p) ? path.win32.resolve(String(p)).toLowerCase() : path.posix.resolve(String(p)));
export const isUnder = (p, root) => { const a = norm(p), b = norm(root), sep = isWin(root) ? '\\' : '/'; return a === b || a.startsWith(b.endsWith(sep) ? b : b + sep); };
export const nameMatches = (name, pats) => pats.some((p) => (p === '*' ? true : p.endsWith('*') ? name.toLowerCase().startsWith(p.slice(0, -1).toLowerCase()) : name.toLowerCase() === p.toLowerCase()));

/** Newest mtime and total bytes of a path, walking at most `limit` entries (a huge tree counts as new: left alone). */
export function ageAndSize(p, limit = 200000) {
  let newest = 0, bytes = 0, seen = 0, complete = true;
  const stack = [p];
  while (stack.length) {
    const q = stack.pop();
    let st;
    try { st = fs.lstatSync(q); } catch { continue; }
    if (++seen > limit) { complete = false; break; }
    newest = Math.max(newest, st.mtimeMs);
    if (st.isDirectory() && !st.isSymbolicLink()) { try { for (const n of fs.readdirSync(q)) stack.push(path.join(q, n)); } catch { complete = false; } }
    else bytes += st.size;
  }
  return { newest: complete ? newest : Date.now(), bytes, complete };
}

/**
 * What a sweep would remove: [{ path, kind, bytes, ageDays }]. list(dir) returns entry names (fs by default);
 * stat(p) returns { newest, bytes, complete } (ageAndSize by default). Nothing protected, nothing locked.
 */
export function planSweeps(sweeps, { protect = [], locks = [], now = Date.now(), list = (d) => fs.readdirSync(d), stat = ageAndSize, exists = (p) => fs.existsSync(p) } = {}) {
  const out = [];
  for (const sw of sweeps) {
    let names = [];
    try { names = list(sw.dir); } catch { continue; }
    for (const n of names) {
      if (!nameMatches(n, sw.names || ['*'])) continue;
      const p = path.join(sw.dir, n);
      if (protect.some((r) => isUnder(p, r) || isUnder(r, p))) continue;
      if (locks.some((l) => exists(path.join(p, l)))) continue;
      const s = stat(p);
      if (!s.complete) continue;
      const ageDays = (now - s.newest) / DAY;
      if (ageDays < (sw.days ?? 1)) continue;
      out.push({ path: p, kind: sw.kind || sw.dir, bytes: s.bytes, ageDays: Math.floor(ageDays * 10) / 10 });
    }
  }
  return out;
}

/** Remove a plan's entries (protection checked again). Returns { removed, bytes, failed: [{ path, why }] }. */
export function applyPlan(plan, { protect = [], rm = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 2 }) } = {}) {
  let removed = 0, bytes = 0;
  const failed = [];
  for (const e of plan) {
    if (protect.some((r) => isUnder(e.path, r) || isUnder(r, e.path))) { failed.push({ path: e.path, why: 'protected' }); continue; }
    try { rm(e.path); removed++; bytes += e.bytes; } catch (err) { failed.push({ path: e.path, why: String(err.code || err.message) }); }
  }
  return { removed, bytes, failed };
}

/** Free space under each floor: [{ path, freeGB, totalGB, below, why }]. statfs(p) returns { bavail, blocks, bsize }. */
export function checkFloors(floors, statfs = (p) => fs.statfsSync(p)) {
  const out = [];
  for (const f of floors) {
    let s;
    try { s = statfs(f.path); } catch (err) { out.push({ path: f.path, freeGB: null, totalGB: null, below: false, why: 'not here: ' + String(err.code || err.message) }); continue; }
    const freeGB = (s.bavail * s.bsize) / 1e9, totalGB = (s.blocks * s.bsize) / 1e9;
    const pct = totalGB ? (100 * freeGB) / totalGB : 0;
    const why = [];
    if (f.minFreeGB != null && freeGB < f.minFreeGB) why.push(`${freeGB.toFixed(1)} GB free, under the floor of ${f.minFreeGB} GB`);
    if (f.minFreePct != null && pct < f.minFreePct) why.push(`${pct.toFixed(1)}% free, under the floor of ${f.minFreePct}%`);
    out.push({ path: f.path, freeGB: Math.round(freeGB * 10) / 10, totalGB: Math.round(totalGB * 10) / 10, below: why.length > 0, why: why.join('; ') });
  }
  return out;
}

/** A virtual disk worth compacting: its file is more than `slackGB` bigger than what is used inside it. */
export const compactDue = (fileGB, usedGB, slackGB = 20) => fileGB != null && usedGB != null && fileGB - usedGB > slackGB;

export const gb = (bytes) => (bytes / 1e9).toFixed(2) + ' GB';

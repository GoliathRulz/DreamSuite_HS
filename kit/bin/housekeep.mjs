// Flow: Identify expired run artifacts and clean up eligible files.
// Works with: the harness runner and its project configuration.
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

// Milliseconds per day for comparing timestamps.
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

/** Free space under each floor: [{ path, freeGB, totalGB, below, why }]. statfs(p) returns { bavail, blocks, bsize
 * }. */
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

/** A host path as a Linux guest sees it: "E:\\" is "/mnt/e" and "D:\\tmp\\x.json" is "/mnt/d/tmp/x.json" (WSL mounts
 * the
 * host's drives there). Not a drive path: null. */
export const guestMount = (p, mnt = '/mnt') => {
  const m = /^([A-Za-z]):[\\/]*(.*)$/.exec(String(p));
  if (!m) return null;
  const rest = m[2].replace(/\\/g, '/').replace(/\/+$/, '');
  return mnt + '/' + m[1].toLowerCase() + (rest ? '/' + rest : '');
};

/** The host's floors, checked from inside its Linux guest. The guest's whole disk is one file on a host drive, so the
 * guest's own free space says nothing about that drive filling. Only drives the guest can see are checked; each
 * result keeps the host's name for the drive. */
export function hostFloors(floors, { mnt = '/mnt', exists = (p) => fs.existsSync(p), statfs } = {}) {
  const seen = (floors || []).map((f) => ({ ...f, host: f.path, path: guestMount(f.path, mnt) })).filter((f) => f.path && exists(f.path));
  return checkFloors(seen, statfs).map((r, i) => ({ ...r, path: seen[i].host }));
}

/** The host drives that hold a guest's disks and its swap: from the text of `reg query
 * HKCU\\Software\\Microsoft\\Windows\\
 * CurrentVersion\\Lxss /s` (each distribution's BasePath) and of %USERPROFILE%\\.wslconfig (swapFile; unset, the
 * swap is
 * %Temp%\\swap.vhdx, per Microsoft's wsl-config page). Upper-case letters, sorted. */
export function guestDiskDrives(regText = '', wslconfig = '', temp = '') {
  const out = new Set();
  const letter = (p) => { const d = /^(?:\\\\\?\\)?["']?([A-Za-z]):/.exec(String(p).trim()); return d ? d[1].toUpperCase() : null; };
  for (const m of String(regText).matchAll(/^\s*BasePath\s+REG_\w+\s+(.+?)\s*$/gim)) { const d = letter(m[1]); if (d) out.add(d); }
  const sw = /^\s*swapfile\s*=\s*(.+?)\s*$/im.exec(String(wslconfig));
  const swap = sw ? letter(sw[1]) : letter(temp);
  if (swap) out.add(swap);
  return [...out].sort();
}

/** The drives in `drives` that no floor covers: a guest disk there could fill its drive unseen. */
export const uncoveredDrives = (drives, floors) => drives.filter((d) => !(floors || []).some((f) => String(f.path).toUpperCase().startsWith(d + ':')));

/** The host's memory as its watcher last wrote it ({ at, commitGB, limitGB, top: [{ name, pid, gb }] }), judged
 * before a
 * run starts. A guest that grows into a host near its commit limit can take every guest down at once, so a run never
 * starts with the host's commit charge at or above `ceiling` of its limit. No reading, or one older than `maxAgeMs`,
 * is not a refusal (the host may not watch), but it is said. */
export function commitVerdict(state, { ceiling = 0.85, now = Date.now(), maxAgeMs = 180000 } = {}) {
  if (!state || !state.limitGB) return { path: 'host memory', below: false, why: 'not watched (no host reading)' };
  const age = now - Date.parse(state.at);
  if (!(age <= maxAgeMs)) return { path: 'host memory', below: false, why: 'not watched (last reading ' + Math.round(age / 1000) + ' s old)' };
  const share = state.commitGB / state.limitGB;
  const top = (state.top || []).slice(0, 5).map((t) => t.name + ' ' + Number(t.gb).toFixed(1) + ' GB').join(', ');
  const line = state.commitGB.toFixed(1) + ' of ' + state.limitGB.toFixed(1) + ' GB committed (' + Math.round(100 * share) + '%)';
  return share >= ceiling
    ? { path: 'host memory', below: true, share, why: line + ', at or over the ceiling of ' + Math.round(100 * ceiling) + '%' + (top ? '; most: ' + top : '') }
    : { path: 'host memory', below: false, share, why: line };
}

/** A virtual disk worth compacting: its file is more than `slackGB` bigger than what is used inside it. */
export const compactDue = (fileGB, usedGB, slackGB = 20) => fileGB != null && usedGB != null && fileGB - usedGB > slackGB;

export const gb = (bytes) => (bytes / 1e9).toFixed(2) + ' GB';

/**
 * Console hosts left with no parent (Windows): conhost.exe rows, from bin/bounded-run.mjs readProcessTable, whose
 * parent is gone or is a newer process that took a reused id, and that are at least `minAgeMs` old. One or two are
 * ordinary; a pile is a job that kept starting console programs and ending them by force. Counted by the host's
 * watcher, which raises the alarm over its threshold and ends the old ones (bin/bounded-run.mjs keeps new ones from
 * forming).
 */
export function orphanConsoles(rows, { now = Date.now(), minAgeMs = 10 * 60000, name = 'conhost.exe' } = {}) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return rows.filter((r) => {
    if (String(r.name).toLowerCase() !== name || !(r.at > 0) || now - r.at < minAgeMs) return false;
    const p = byId.get(r.parent);
    return !p || p.at > r.at;
  });
}

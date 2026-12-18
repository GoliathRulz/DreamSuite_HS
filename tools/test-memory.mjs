// Release test admission uses the same memory lines as Admin and the PC.
// Flow: measure real memory and Windows commit, keep a hold until recovery.
// Works with: test-queue.mjs, test-memory.test.mjs and web/server/lib/health.mjs.
import { LINES, measure } from '../web/server/lib/health.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
// Never use a pending request, unrelated device or repository-controlled threshold.
export function applied(settings, paired) {
  const managed = settings?.managed_memory;
  const list = paired
    ? managed?.[0] === paired.origin && managed?.[1] === paired.device
      ? managed?.[2]
      : null
    : settings?.local_memory;
  if (
    !Array.isArray(list) ||
    list.length !== 4 ||
    list.some((n, i) => !Number.isInteger(n) || n < 30 || n > 97 || (i > 0 && n <= list[i - 1]))
  )
    return LINES;
  const [resume, alert, pause, stop] = list.map((n) => n / 100);
  return { resume, alert, pause, stop };
}
// The desktop application owns both settings files. Do not print their contents.
export function configured() {
  if (process.platform !== 'win32' || !path.isAbsolute(process.env.APPDATA || '')) return LINES;
  const base = path.join(process.env.APPDATA, 'io.github.goliathrulz.dreamsuite');
  try {
    const settings = JSON.parse(readFileSync(path.join(base, 'settings.json'), 'utf8'));
    const file = path.join(base, 'web-link.json');
    return applied(settings, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
  } catch {
    return LINES;
  }
}
// Reject missing counters and choose the more constrained resource.
export function sample(used, total, charge, limit) {
  if (![used, total, charge, limit].every(Number.isFinite) || total <= 0 || limit <= 0 || used < 0 || charge < 0)
    return NaN;
  return Math.max(used / total, charge / limit);
}
// A warning defers heavy starts. Red latches until memory recovers.
export function decide(value, held, lines = LINES) {
  if (!Number.isFinite(value) || value < 0) return { label: 'unavailable', start: false, hold: held, stop: false };
  const hold = value >= lines.pause || (held && value >= lines.resume);
  const stop = value >= lines.stop;
  const label = stop
    ? 'critical'
    : value >= lines.pause
      ? 'red'
      : value >= lines.alert
        ? 'yellow'
        : value >= lines.resume
          ? 'watch'
          : 'ready';
  return { label, start: !hold && value < lines.alert, hold, stop };
}
// Reuse Windows commit counters between adjacent short stages for at most one guard interval.
let counters;
const totals = { samples: 0, peakProcesses: 0, peakPrivate: 0, peakResident: 0, peakSingle: 0 };
// Retain numerical high water marks without collecting program names or identifiers.
export function summarize(target, values) {
  if (values.length !== 4 || !values.every((n) => Number.isSafeInteger(n) && n > 0))
    throw new Error('Process counters unavailable');
  const [count, privateBytes, resident, largest] = values;
  target.samples++;
  target.peakProcesses = Math.max(target.peakProcesses, count);
  target.peakPrivate = Math.max(target.peakPrivate, privateBytes);
  target.peakResident = Math.max(target.peakResident, resident);
  target.peakSingle = Math.max(target.peakSingle, largest);
}
// Never expose the process inventory in a release report.
export function processReport() {
  return { ...totals };
}
// Query the system counters directly without loading user profiles or running project scripts.
export async function readMemory() {
  if (process.platform !== 'win32') {
    const { used, limit } = measure();
    return sample(used, limit, used, limit);
  }
  if (counters && performance.now() - counters.at < 15000) {
    const { used, limit } = measure();
    return sample(used, limit, counters.charge, counters.cap);
  }
  const shell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const { stdout } = await promisify(execFile)(
    shell,
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$ErrorActionPreference="Stop"; $m=Get-CimInstance Win32_PerfRawData_PerfOS_Memory; ' +
        '$m.CommittedBytes; $m.CommitLimit; $p=Get-Process; $p.Count; ' +
        '($p | Measure-Object PrivateMemorySize64 -Sum).Sum; ' +
        '$w=$p | Measure-Object WorkingSet64 -Sum -Maximum; $w.Sum; $w.Maximum',
    ],
    { windowsHide: true, timeout: 15000 },
  );
  const [charge, cap, ...values] = stdout.trim().split(/\s+/).map(Number);
  summarize(totals, values);
  counters = { at: performance.now(), charge, cap };
  const { used, limit } = measure();
  return sample(used, limit, charge, cap);
}

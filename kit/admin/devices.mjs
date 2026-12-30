// Flow: Collect saved layout and headset results for the device review page.
// Works with: the administrative dashboard and project state.
// harness/admin/devices.mjs - DEVICE REVIEW: the pictures and findings of the last device size walk (harness/adaptive/,
// the check:devices suite the setup page adds for a project with pages), and of the VR checks' headset stand-ins when
// the project keeps their pictures, read by the Admin (/devices.html). The walk writes adaptive-report/results.json and
// adaptive-report/shots/*.png at every precheck and gate; `node harness/vr/run.mjs --shots vr-report` writes the
// headsets' pictures to vr-report/. This file only reads those two fixed folders of the project: a picture is asked
// for by its number in the list it gave, never by a name or a path from the page.
import fs from 'node:fs';
import path from 'node:path';

// Location of the adaptive test report.
export const REPORT = 'adaptive-report';
// Location of the headset test results.
export const VR = 'vr-report';
// Size ceiling for results read into memory.
const MAX_RESULTS = 8 * 1024 * 1024;
// Byte limit for a single screenshot.
const MAX_SHOT = 12 * 1024 * 1024;
// Maximum rows returned to the device view.
const MAX_ROWS = 400;
// Maximum headset entries included in a review.
const MAX_VR = 200;
// Text length limit for displayed findings.
const MAX_TEXT = 300;
// Accepted adaptive screenshot filenames.
const SHOT = /^shots\/[A-Za-z0-9._-]{1,160}\.png$/;
// Accepted headset screenshot filenames.
const VR_SHOT = /^[A-Za-z0-9._-]{1,160}\.png$/;

const clip = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);

// Read the saved results for the selected devices.
function readResults(root) {
  const f = path.join(root, REPORT, 'results.json');
  try {
    const st = fs.statSync(f);
    if (!st.isFile() || st.size > MAX_RESULTS) return { problem: 'the results file is missing or too big' };
    return { data: JSON.parse(fs.readFileSync(f, 'utf8')), mtime: st.mtimeMs };
  } catch (err) { return { problem: err && err.code === 'ENOENT' ? null : 'the results file could not be read' }; }
}

/** What the page shows: every device and screen, its counts and its worst findings, and the headset pictures. */
export function devicesView(root) {
  const r = readResults(root);
  const out = { found: !!r.data, problem: r.problem || null, rows: [], vr: [] };
  if (r.data) {
    const d = r.data;
    Object.assign(out, { name: clip(d.game), build: clip(d.build), started: clip(d.started), finished: clip(d.finished), tier: clip(d.tier) });
    const rows = Array.isArray(d.results) ? d.results.slice(0, MAX_ROWS) : [];
    out.rows = rows.map((x, i) => {
      const f = Array.isArray(x.findings) ? x.findings : [];
      const n = (s) => f.filter((y) => y && y.severity === s).length;
      return {
        i, device: clip(x.device), deviceName: clip(x.deviceName), group: clip(x.group), w: Number(x.w) || 0, h: Number(x.h) || 0,
        screen: clip(x.screen), variant: clip(x.variant), p1: n('P1'), p2: n('P2'), p3: n('P3'),
        findings: f.slice(0, 6).map((y) => ({ rule: clip(y && y.rule), severity: clip(y && y.severity), what: clip(y && y.what) })),
        shot: typeof x.shot === 'string' && SHOT.test(x.shot),
      };
    });
    out.counts = { p1: out.rows.reduce((a, x) => a + x.p1, 0), p2: out.rows.reduce((a, x) => a + x.p2, 0), p3: out.rows.reduce((a, x) => a + x.p3, 0) };
    out.verdict = out.counts.p1 ? 'blocked' : out.rows.length ? 'clear' : 'empty';
  }
  out.vr = vrShots(root).map((n, i) => ({ i, name: n.replace(/\.png$/, '') }));
  out.vrOn = fs.existsSync(path.join(root, 'harness.vr.json'));
  return out;
}

// Collect available screenshots from headset checks.
function vrShots(root) {
  try { return fs.readdirSync(path.join(root, VR)).filter((n) => VR_SHOT.test(n)).sort().slice(0, MAX_VR); } catch (err) { return []; }
}

/** A picture's bytes, by its kind ("walk" or "vr") and its number in the list devicesView gave; null when none. */
export function devicesShot(root, kind, i) {
  const n = Number(i);
  if (!Number.isInteger(n) || n < 0) return null;
  let rel;
  if (kind === 'walk') {
    const r = readResults(root);
    const x = r.data && Array.isArray(r.data.results) ? r.data.results[n] : null;
    if (!x || typeof x.shot !== 'string' || !SHOT.test(x.shot) || n >= MAX_ROWS) return null;
    rel = path.join(REPORT, x.shot);
  } else if (kind === 'vr') {
    const name = vrShots(root)[n];
    if (!name) return null;
    rel = path.join(VR, name);
  } else return null;
  const f = path.join(root, rel);
  try {
    // the real place, links followed, must still be inside the project's own folder for that kind
    const base = fs.realpathSync(path.join(root, kind === 'walk' ? REPORT : VR)) + path.sep;
    if (!fs.realpathSync(f).startsWith(base)) return null;
    const st = fs.lstatSync(f);
    if (!st.isFile() || st.size > MAX_SHOT) return null;
    const b = fs.readFileSync(f);
    return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? b : null;
  } catch (err) { return null; }
}

// s508.mjs - Section 508 reports on the Admin: each gate run a linked PC sends for its open Mission, kept exactly as
// sent and checked against the run's own SHA-256, with the manual list's ticks, for the Reports page and its print
// layout, and the badge gallery for a run that passed with every manual item ticked.
// A report is the kit's results.json text (section508/s508-run.mjs). The Admin recomputes the hash over the same
// fields the kit hashed; a report whose hash does not match is refused and audited. A kept report never changes (a
// database trigger refuses UPDATE); a tick is kept as first recorded. Each Mission keeps its newest REPORTS_KEPT runs.
// Who sees it: people on the Mission, and those who see every Mission (missions_make or people_view).
// Flow: link.mjs sync -> fromDevice(device, missionName, s508) -> s508_reports + s508_ticks;
//   routes.mjs web_s508_list / web_s508_report / web_s508_badge -> list, report, badge.
// Works with: lib/db.mjs (migration 11), lib/link.mjs, lib/roles.mjs, lib/guard.mjs, kit section508/
//   (s508-badge.mjs, s508-report.mjs), web/public/s508.html + s508.js, docs/WEB-EDITION.md, docs/SECTION-508.md.
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { q } from './db.mjs';
import { log } from './audit.mjs';
import { can } from './roles.mjs';
import { refuseSecrets } from './guard.mjs';

// An error with the HTTP status the route sends.
const fail = (status, msg) => Object.assign(new Error(msg), { status });
// The kit's section508 folder, shipped beside the web server in the image.
const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'kit', 'section508');
// The largest report text kept (the kit writes one per run; this is far above a normal run's size).
export const MAX_BYTES = 160 * 1024;
// How many runs each Mission keeps; older ones are deleted as new ones arrive.
export const REPORTS_KEPT = 100;
// The shape of a run id and a hash, as the kit makes them.
const RUN_ID = /^\d{14}-[0-9a-f]{6}$/;
const HEX64 = /^[0-9a-f]{64}$/;

// The kit's badge maker and manual list, once loaded.
let kitParts = null;
// Loads the kit's badge maker and manual list the first time, then hands back the same parts.
async function kit() {
  if (!kitParts) {
    const b = await import(pathToFileURL(path.join(KIT, 's508-badge.mjs')).href);
    kitParts = {
      canBadge: b.canBadge,
      svg: b.svg,
      DESIGNS: b.DESIGNS,
      MANUAL: (await import(pathToFileURL(path.join(KIT, 's508-report.mjs')).href)).MANUAL,
    };
  }
  return kitParts;
}

// The hash the kit wrote: SHA-256 of these fields of the run, in this order, as JSON.
export function hashOf(r) {
  const body = {
    name: r.name,
    build: r.build,
    started: r.started,
    screens: r.screens,
    sizes: r.sizes,
    optional: r.optional,
    helpful: r.helpful,
    findings: r.findings,
  };
  return crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

// Reads and checks a report's text: known shape, sizes in bounds, its hash matching and nothing shaped like a key.
// Returns the parsed run.
export function check(text) {
  if (typeof text !== 'string' || !text.length || Buffer.byteLength(text) > MAX_BYTES) throw fail(400, 'report size');
  let r;
  try {
    r = JSON.parse(text);
  } catch {
    throw fail(400, 'report is not JSON');
  }
  const str = (x, n) => typeof x === 'string' && x.length <= n;
  const list = (x, n, m) => Array.isArray(x) && x.length <= n && x.every((y) => str(y, m));
  if (
    !r ||
    typeof r !== 'object' ||
    !RUN_ID.test(String(r.runId)) ||
    !HEX64.test(String(r.sha256)) ||
    !['pass', 'fail'].includes(r.verdict) ||
    !str(r.name, 120) ||
    !str(r.build, 80) ||
    !str(r.started, 40) ||
    Number.isNaN(Date.parse(r.started)) ||
    !list(r.screens, 300, 80) ||
    !list(r.sizes, 10, 40) ||
    !list(r.optional, 20, 40) ||
    !Array.isArray(r.helpful) ||
    !Array.isArray(r.findings) ||
    r.findings.length > 2000
  )
    throw fail(400, 'not a Section 508 report');
  if (hashOf(r) !== r.sha256) throw fail(400, 'report hash');
  refuseSecrets(text, 'Section 508 report');
  return r;
}

// The manual ticks a device sent: item 1 to 7, who (up to 80 characters), when.
function cleanTicks(m) {
  const out = [];
  if (!m || typeof m !== 'object') return out;
  for (const [k, v] of Object.entries(m)) {
    const n = Number(k);
    if (!Number.isInteger(n) || n < 1 || n > 7 || !v || typeof v !== 'object') continue;
    const by = String(v.by == null ? '' : v.by).slice(0, 80);
    const at = Date.parse(v.at);
    if (by && ![...by].some((c) => c < ' ' || c === '<' || c === '>') && !Number.isNaN(at))
      out.push({ n, by, at: new Date(at).toISOString() });
  }
  return out;
}

// DEVICE SYNC: keeps the Section 508 run a linked PC sent for its open Mission, when the device's person is on that
// Mission. `s` is { text, manual }: the results.json text and the manual ticks for its build.
export async function fromDevice(device, missionName, s) {
  if (!s || typeof s !== 'object' || !missionName) return;
  const m = await q(
    `SELECT m.id FROM missions m JOIN mission_people p ON p.mission = m.id
      WHERE p.account = $1 AND lower(m.name) = lower($2) AND m.archived IS NULL`,
    [device.account, String(missionName)],
  );
  if (m.length !== 1) return;
  let r;
  try {
    r = check(s.text);
  } catch (e) {
    await log(device.account, 'section 508 report refused', false, device.name + ': ' + e.message);
    return;
  }
  const mission = m[0].id;
  const kept = await q(
    `INSERT INTO s508_reports (mission, run_id, sha256, verdict, build, started, body, device_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (mission, run_id) DO NOTHING RETURNING id`,
    [mission, r.runId, r.sha256, r.verdict, r.build, r.started, s.text, String(device.name || '').slice(0, 80)],
  );
  const id = kept.length
    ? kept[0].id
    : (
        await q('SELECT id FROM s508_reports WHERE mission = $1 AND run_id = $2 AND sha256 = $3', [
          mission,
          r.runId,
          r.sha256,
        ])
      )[0]?.id;
  if (!id) {
    await log(device.account, 'section 508 report refused', false, 'Report identity conflicts with stored evidence');
    return;
  }
  const ticks = cleanTicks(s.manual);
  if (ticks.length !== Object.keys(s.manual || {}).length) return;
  for (const t of ticks)
    await q('INSERT INTO s508_ticks (report, item, by_name, at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [
      id,
      t.n,
      t.by,
      t.at,
    ]);
  if (kept.length) {
    await log(device.account, 'section 508 report kept', true, device.name + ': ' + r.runId + ' ' + r.verdict);
    await q(
      `DELETE FROM s508_reports WHERE mission = $1 AND id NOT IN
        (SELECT id FROM s508_reports WHERE mission = $1 ORDER BY started DESC, id DESC LIMIT $2)`,
      [mission, REPORTS_KEPT],
    );
  }
  // A retry must match the retained report and every manual sign-off.
  const saved = await q(
    'SELECT r.id,t.item,t.by_name,t.at FROM s508_reports r LEFT JOIN s508_ticks t ON t.report=r.id WHERE r.id=$1',
    [id],
  );
  if (
    saved.length &&
    ticks.every((t) => saved.some((v) => v.item === t.n && v.by_name === t.by && new Date(v.at).toISOString() === t.at))
  )
    return r.sha256;
}

// True when this person sees every Mission's reports.
const seesAll = (s) => can(s, 'missions_make') || can(s, 'people_view');

// The reports this person may see, newest first, with each Mission's name: no findings, only counts.
export async function list(s) {
  const args = [];
  let where = 'm.archived IS NULL';
  if (!seesAll(s)) {
    args.push(s.id);
    where += ' AND EXISTS (SELECT 1 FROM mission_people p WHERE p.mission = m.id AND p.account = $1)';
  }
  const rows = await q(
    `SELECT r.id, r.run_id, r.verdict, r.build, r.started, r.received, m.id AS mission, m.name AS mission_name,
       (SELECT count(*) FROM s508_ticks t WHERE t.report = r.id)::int AS ticked
     FROM s508_reports r JOIN missions m ON m.id = r.mission WHERE ${where} ORDER BY r.started DESC LIMIT 300`,
    args,
  );
  return {
    reports: rows.map((x) => ({
      id: String(x.id),
      runId: x.run_id,
      verdict: x.verdict,
      build: x.build,
      started: x.started,
      received: x.received,
      mission: x.mission,
      missionName: x.mission_name,
      ticked: x.ticked,
    })),
  };
}

// One report this person may see, else a 404.
async function one(s, id) {
  if (!/^\d{1,18}$/.test(String(id || ''))) throw fail(404, 'No report by that id.');
  const r = await q(
    `SELECT r.*, m.name AS mission_name FROM s508_reports r JOIN missions m ON m.id = r.mission WHERE r.id = $1`,
    [String(id)],
  );
  if (!r.length) throw fail(404, 'No report by that id.');
  if (
    !seesAll(s) &&
    !(await q('SELECT 1 FROM mission_people WHERE mission = $1 AND account = $2', [r[0].mission, s.id])).length
  )
    throw fail(404, 'No report by that id.');
  return r[0];
}

// The ticks kept for a report, by item number.
async function ticksOf(id) {
  const t = {};
  for (const x of await q('SELECT item, by_name, at FROM s508_ticks WHERE report = $1', [id]))
    t[x.item] = { by: x.by_name, at: x.at };
  return t;
}

// Why a badge from this run is out of date: the Mission's newest run is a later one that failed; else ''.
async function laterFail(row) {
  const n = await q('SELECT id, verdict FROM s508_reports WHERE mission = $1 ORDER BY started DESC, id DESC LIMIT 1', [
    row.mission,
  ]);
  return n.length && String(n[0].id) !== String(row.id) && n[0].verdict === 'fail'
    ? 'a later run of this Mission failed, so a badge from this run would be out of date'
    : '';
}

// The full report for the page and its print layout: the run as sent, whether its hash still holds, the manual list
// with who ticked each item, and whether a badge may be made.
function verified(row, r) {
  return hashOf(r) === row.sha256 && r.sha256 === row.sha256;
}
// Shows the report and its verified badge status.
export async function report(s, a) {
  const row = await one(s, a && a.id);
  const r = JSON.parse(row.body);
  const k = await kit();
  const t = await ticksOf(row.id);
  const why = !verified(row, r) ? 'The report could not be verified' : (await laterFail(row)) || k.canBadge(r, t);
  return {
    id: String(row.id),
    mission: row.mission_name,
    received: row.received,
    device: row.device_name,
    verified: verified(row, r),
    run: {
      runId: r.runId,
      sha256: r.sha256,
      verdict: r.verdict,
      name: r.name,
      build: r.build,
      started: r.started,
      screens: r.screens,
      sizes: r.sizes,
      optional: r.optional,
      helpful: r.helpful.map((h) => String(h).slice(0, 80)).slice(0, 20),
    },
    findings: r.findings.slice(0, 2000).map((f) => ({
      screen: String(f.screen || '').slice(0, 80),
      size: String(f.size || '').slice(0, 40),
      rule: String(f.rule || '').slice(0, 40),
      sc: String(f.sc || '').slice(0, 20),
      tier: String(f.tier || '').slice(0, 20),
      what: String(f.what || '').slice(0, 300),
      target: String(f.target || '').slice(0, 300),
      fix: String(f.fix || '').slice(0, 300),
      accepted: f.accepted ? String(f.accepted).slice(0, 300) : '',
    })),
    manual: k.MANUAL.map((text, i) => ({
      n: i + 1,
      text,
      by: t[i + 1] ? t[i + 1].by : '',
      at: t[i + 1] ? t[i + 1].at : null,
    })),
    badge: why
      ? { ok: false, why }
      : { ok: true, designs: k.DESIGNS.map((d, i) => ({ n: i + 1, name: d.name, shape: d.shape })) },
  };
}

// One badge (design 1 to 10) for a report that may have one: the SVG text, made by the kit from the stored run.
export async function badge(s, a) {
  const row = await one(s, a && a.id);
  const n = Number(a && a.design);
  const k = await kit();
  if (!Number.isInteger(n) || n < 1 || n > k.DESIGNS.length)
    throw fail(400, 'Pick a design from 1 to ' + k.DESIGNS.length + '.');
  const r = JSON.parse(row.body);
  const why = !verified(row, r)
    ? 'The report could not be verified'
    : (await laterFail(row)) || k.canBadge(r, await ticksOf(row.id));
  if (why) throw fail(409, 'No badge: ' + why + '.');
  return {
    svg: k.svg(
      {
        name: 'Tested application',
        build: 'Verified build',
        started: new Date(r.started).toISOString(),
        runId: r.runId,
        sha256: r.sha256,
      },
      n - 1,
    ),
    file: 's508-badge-' + n + '.svg',
  };
}

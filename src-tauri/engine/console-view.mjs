// console-view.mjs - DreamSuite's own screens for what the kit's Console and Admin hold. Read only: it reads the
//   mission's run book (.harness-console/console.json), its Admin book (.harness-console/admin.json), its requirements
//   channels (.harness-console/channels/) and its reactor tables (harness/reactor.json), and counts them with the kit's
//   own code, so the app and the Admin always agree. Compiled into the app; run with the bundled Node after the kit
//   passes its manifest check:
//
//   node --input-type=module -e <this file> <kit folder> <project folder> <section>
//
// <section> is one of runs, suites, speed, line, team, chan, reactor, a3d, vr (checked in Rust first). Prints one line
// of JSON. No book yet is an honest empty answer, never made-up numbers. Key records are never read out.
// Flow: lib.rs console_view runs it in the mission folder; ui/console.js draws the section's screen.
// Works with: lib.rs (console_view), engine.rs, kit/console/{book,speed,flow}.mjs, kit/admin/{team,channels}.mjs,
//   kit/bin/reactor.mjs, kit/amazing3d/desk.mjs, kit/vr/checks.mjs, ui/console.js.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// The kit folder, the project and the section asked for (from the app), a loader for the kit's own modules, the one
// line written back, and one day in milliseconds.
const [kit, target, section] = process.argv.slice(1);
const kitMod = (p) => import(pathToFileURL(path.join(kit, ...p.split('/'))).href);
const out = (v) =>
  process.stdout.write(JSON.stringify(Object.assign({ section, at: new Date().toISOString() }, v)) + '\n');
const DAY = 86400000;
const now = Date.now();

// Reads a JSON file inside the mission, or null when it is missing, too big or not JSON.
function readJson(rel, max) {
  try {
    const f = path.join(target, ...rel.split('/'));
    const st = fs.lstatSync(f);
    if (!st.isFile() || st.size > (max || 32 * 1024 * 1024)) return null;
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}

// The mission's default branch and speed limits from its harness.config.json, when it has them.
function config() {
  const c = readJson('harness.config.json', 1024 * 1024) || {};
  return { branch: typeof c.defaultBranch === 'string' ? c.defaultBranch : 'main', speed: c.speed || null };
}

// Loads the run book's runs and deploys, each run cleaned by the kit and keeping its book id.
async function book() {
  const B = await kitMod('console/book.mjs');
  const raw = readJson('.harness-console/console.json');
  const runs = [];
  let dropped = 0;
  for (const r of raw && Array.isArray(raw.runs) ? raw.runs : []) {
    const c = B.cleanRun(r);
    if (c.ok)
      runs.push(Object.assign(c.run, { id: typeof r.id === 'string' ? r.id.slice(0, 40) : r.ref || c.run.started }));
    else dropped += 1;
  }
  // This machine's own log (.harness/runs.jsonl, every precheck writes a line even with no console): the newest
  // 2,000 lines of at most 8 MB, a run the book already holds counted once, as the Data page reads it.
  const seen = new Set((raw && Array.isArray(raw.runs) ? raw.runs : []).map((r) => r && r.ref).filter(Boolean));
  let local = 0;
  try {
    const lf = path.join(target, '.harness', 'runs.jsonl');
    const st = fs.lstatSync(lf);
    if (st.isFile() && st.size <= 8 * 1024 * 1024) {
      for (const line of fs.readFileSync(lf, 'utf8').split('\n').filter(Boolean).slice(-2000)) {
        let r = null;
        try {
          r = JSON.parse(line);
        } catch {
          dropped += 1;
          continue;
        }
        if (r && r.ref && seen.has(r.ref)) continue;
        const c = B.cleanRun(r);
        if (c.ok) {
          runs.push(Object.assign(c.run, { id: 'local-' + (r.ref || c.run.started) }));
          local += 1;
        } else dropped += 1;
      }
    }
  } catch {
    /* no local log yet */
  }
  return {
    B,
    found: !!raw || local > 0,
    runs,
    local,
    deploys: raw && Array.isArray(raw.deploys) ? raw.deploys : [],
    dropped,
  };
}

// Every run, newest first, each with its suites (the last lines only for the failed ones) for the detail drawer.
async function runsSection() {
  const { found, runs, dropped, local } = await book();
  const list = runs
    .slice()
    .sort((a, b) => String(b.started).localeCompare(String(a.started)))
    .slice(0, 400)
    .map((r) => ({
      id: r.id,
      started: r.started,
      kind: r.kind,
      place: r.place,
      result: r.result,
      seconds: r.seconds,
      why: r.why,
      branch: r.git.branch || '',
      subject: r.git.subject || '',
      pr: r.git.pr || null,
      commit: r.git.commit.slice(0, 7),
      machine: r.where.machine || '',
      os: r.where.os || '',
      github: r.github ? { run: r.github.run, attempt: r.github.attempt, repo: r.github.repo } : null,
      suites: r.suites.map((s) =>
        Object.assign(
          { s: s.s, r: s.r },
          s.sec != null ? { sec: s.sec } : {},
          s.r === 'fail' && s.tail ? { tail: s.tail.slice(-20) } : {},
          s.left ? { left: s.left } : {},
        ),
      ),
    }));
  return { found, total: runs.length, local, dropped, runs: list };
}

// Every suite over the last 30 days: how often it ran and failed, its usual and slowest time, flaky and let through.
async function suitesSection() {
  const { B, found, runs, deploys } = await book();
  const SP = await kitMod('console/speed.mjs');
  const { branch } = config();
  const month = runs.filter((r) => Date.parse(r.started) >= now - 30 * DAY);
  const by = new Map();
  for (const r of month)
    for (const s of r.suites) {
      const x = by.get(s.s) || {
        s: s.s,
        runs: 0,
        pass: 0,
        fail: 0,
        kept: 0,
        skip: 0,
        secs: [],
        last: null,
        lastResult: null,
      };
      x.runs += 1;
      x[s.r] = (x[s.r] || 0) + 1;
      if (typeof s.sec === 'number') x.secs.push(s.sec);
      if (!x.last || r.started > x.last) {
        x.last = r.started;
        x.lastResult = s.r;
      }
      by.set(s.s, x);
    }
  const med = (xs) => {
    if (!xs.length) return null;
    const a = xs.slice().sort((p, q) => p - q);
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
  };
  const st = B.stats(runs, now);
  const flaky = new Set((st.flaky || []).map((f) => f.s));
  const list = B.builds(runs, deploys, now, branch);
  const lt = SP.letThrough(runs, list, now, branch);
  const ltBy = new Map();
  for (const x of lt) ltBy.set(x.s, (ltBy.get(x.s) || 0) + 1);
  const suites = [...by.values()]
    .map((x) => ({
      s: x.s,
      runs: x.runs,
      pass: x.pass,
      fail: x.fail,
      kept: x.kept,
      skip: x.skip,
      usual: med(x.secs),
      slowest: x.secs.length ? Math.max(...x.secs) : null,
      last: x.last,
      lastResult: x.lastResult,
      flaky: flaky.has(x.s),
      letThrough: ltBy.get(x.s) || 0,
    }))
    .sort((a, b) => (b.usual || 0) - (a.usual || 0));
  return {
    found,
    suites,
    flaky: (st.flaky || []).slice(0, 30),
    letThrough: lt.slice(0, 40),
    slowest: (st.slowest || []).slice(0, 10),
  };
}

// The speed chart, the allowance and double green, exactly as the kit's Console counts them.
async function speedSection() {
  const { B, found, runs, deploys } = await book();
  const SP = await kitMod('console/speed.mjs');
  const { branch, speed } = config();
  const list = B.builds(runs, deploys, now, branch);
  const sp = SP.speed(runs, list, now, SP.limitsOf ? SP.limitsOf(speed) : speed, branch);
  return {
    found,
    limits: Object.assign({}, SP.LIMITS, speed || {}),
    points: sp.points,
    outside: sp.outside,
    double: sp.double,
    needs: sp.needs || [],
  };
}

// Each change and the station it has reached (ours, pull request, default branch, live), with what needs you.
async function lineSection() {
  const { B, found, runs, deploys } = await book();
  const { branch } = config();
  const list = B.builds(runs, deploys, now, branch).slice(0, 120);
  const st = B.stats(runs, now);
  const needs = B.insights(runs, list, st, [], now).filter((n) => !/runner key/i.test(n.title));
  return { found, branch, builds: list, needs };
}

// The Team board between the owner and the AI agents, with every item's history kept short.
async function teamSection() {
  const T = await kitMod('admin/team.mjs');
  const raw = readJson('.harness-console/admin.json');
  const items = raw && Array.isArray(raw.items) ? raw.items : [];
  const view = items
    .slice(-400)
    .map((x) => {
      try {
        return T.itemView(x);
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .map((x) => Object.assign({}, x, { history: Array.isArray(x.history) ? x.history.slice(-12) : [] }));
  return { found: !!raw, types: T.TYPES, statuses: T.STATUSES, items: view };
}

// The requirements channels: the owner's words in, the AI's contract, the owner's approval, and what came of it.
async function chanSection() {
  const C = await kitMod('admin/channels.mjs');
  const dir = path.join(target, '.harness-console', 'channels');
  const rows = [];
  try {
    for (const f of fs
      .readdirSync(dir)
      .filter((n) => /^ch-[0-9a-f]{8}\.json$/.test(n))
      .slice(0, 600)) {
      const v = readJson('.harness-console/channels/' + f, 2 * 1024 * 1024);
      if (v) {
        try {
          rows.push(C.channelView(v));
        } catch {
          /* a channel of the wrong shape is left out */
        }
      }
    }
  } catch {
    /* no channels yet */
  }
  rows.sort((a, b) => String(b.updatedAt || b.openedAt || '').localeCompare(String(a.updatedAt || a.openedAt || '')));
  return { found: rows.length > 0, statuses: C.STATUSES, open: C.OPEN, channels: rows };
}

// The reactor's decision tables, every row, its driving statements and the problems its linter finds in them.
// Draft rows (the kit's REACTOR.md phase 3c) are not built in the kit yet, so none are shown.
async function reactorSection() {
  const R = await kitMod('bin/reactor.mjs');
  const spec = readJson('harness/reactor.json', 4 * 1024 * 1024);
  let problems = [];
  if (spec) {
    try {
      problems = R.lint(spec);
    } catch (err) {
      problems = ['The tables could not be checked: ' + String(err.message || err).slice(0, 200)];
    }
  }
  const obj = spec && spec.tables && typeof spec.tables === 'object' && !Array.isArray(spec.tables) ? spec.tables : {};
  const tables = Object.entries(obj)
    .slice(0, 100)
    .map(([name, t]) => ({
      name,
      hit: (t && t.hit) || 'collect',
      otherwise: t && t.otherwise ? t.otherwise : null,
      rows: (t && Array.isArray(t.rows) ? t.rows : [])
        .slice(0, 400)
        .map((r) => ({ id: r && r.id, rule: (r && r.rule) || null, when: r && r.when, then: r && r.then })),
    }));
  const drive = spec && Array.isArray(spec.drive) ? spec.drive.slice(0, 20) : [];
  return {
    found: !!spec,
    problems: problems.slice(0, 40),
    start: spec && Array.isArray(spec.start) ? spec.start.map(String) : [],
    drive,
    tables,
  };
}

// AMAZING3D: every 3D rule the kit carries (from the public Amazing3D release the app pins), the build checklist and
// where they came from. Read from the app's own verified kit, so it shows even before a mission is boarded.
async function a3dSection() {
  const D = await kitMod('amazing3d/desk.mjs');
  const r = D.load();
  let src;
  try {
    src = D.source();
  } catch {
    src = null;
  }
  return {
    found: true,
    count: r.count,
    kinds: r.kinds,
    lists: D.lists(),
    rows: r.rows.map((x) => ({
      id: x.id,
      area: x.area,
      title: x.title,
      tags: x.tags,
      kinds: x.kinds,
      topics: x.topics,
      held: x.held,
    })),
    checklist: r.checklist,
    source: src
      ? {
          rigKit: src.rigKit,
          rules: src.rules,
          engine: src.engine && { name: src.engine.name, upstream: src.engine.upstream },
        }
      : null,
  };
}

// THE VR TEST YARD: every VR check the kit plays on its stand-in Quest 3 and Vision Pro (what it holds, must or should,
// the rule), the mission's VR pages from harness.vr.json (names, paths and headsets only), whether check:vr is wired,
// and the runs that played it. The checks themselves run in the precheck and the gate, never from this screen.
async function vrSection() {
  const C = await kitMod('vr/checks.mjs');
  const checks = C.CHECKS.map((c) => ({
    id: c.id,
    area: c.area,
    level: c.level,
    name: c.name,
    rule: c.rule,
    headsets: c.headsets || null,
    once: !!c.once,
  }));
  const cfg = readJson('harness.vr.json', 1024 * 1024);
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const pages =
    cfg && Array.isArray(cfg.pages)
      ? cfg.pages.slice(0, 50).map((pg) => ({
          name: str(pg && pg.name, 60),
          path: str(pg && pg.path, 200),
          headsets: Array.isArray(pg && pg.headsets)
            ? pg.headsets.filter((h) => C.HEADSETS[h])
            : Object.keys(C.HEADSETS),
          skips:
            pg && pg.skip && typeof pg.skip === 'object'
              ? Object.keys(pg.skip)
                  .filter((k) => C.BY_ID.has(k))
                  .slice(0, 60)
              : [],
        }))
      : [];
  const pkg = readJson('package.json', 1024 * 1024) || {};
  const hc = readJson('harness.config.json', 1024 * 1024) || {};
  const wired = {
    config: !!cfg,
    script: !!(pkg.scripts && typeof pkg.scripts['check:vr'] === 'string'),
    suite: Array.isArray(hc.suites) && hc.suites.some((x) => (typeof x === 'string' ? x : x && x.name) === 'check:vr'),
    runner: fs.existsSync(path.join(target, 'harness', 'vr', 'run.mjs')),
  };
  const { found, runs } = await book();
  const vr = runs
    .filter((r) => r.suites.some((x) => /(^|:)vr\b/.test(x.s)))
    .sort((a, b) => String(b.started).localeCompare(String(a.started)))
    .slice(0, 100)
    .map((r) => ({
      id: r.id,
      started: r.started,
      kind: r.kind,
      place: r.place,
      branch: r.git.branch || '',
      pr: r.git.pr || null,
      commit: r.git.commit.slice(0, 7),
      suites: r.suites
        .filter((x) => /(^|:)vr\b/.test(x.s))
        .map((x) =>
          Object.assign(
            { s: x.s, r: x.r },
            x.sec != null ? { sec: x.sec } : {},
            x.r === 'fail' && x.tail ? { tail: x.tail.slice(-20) } : {},
          ),
        ),
    }));
  return { found: true, booked: found, headsets: C.HEADSETS, checks, pages, wired, runs: vr };
}

// Each console section the app may ask for, and the function that reads it.
const SECTIONS = {
  a3d: a3dSection,
  runs: runsSection,
  suites: suitesSection,
  speed: speedSection,
  line: lineSection,
  team: teamSection,
  chan: chanSection,
  reactor: reactorSection,
  vr: vrSection,
};
if (!SECTIONS[section]) {
  out({ error: 'unknown section' });
  process.exit(0);
}
try {
  out(await SECTIONS[section]());
} catch (err) {
  out({ error: String((err && err.message) || err).slice(0, 300) });
}

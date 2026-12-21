// work.mjs - WHO'S ON WHAT and MISSION BRIEFS (and "a section for a full description that can be used as context for
// developing the product ... updated routinely ... auto-edited by AI if the user approves it").
// Work items: a title, an owner, a stage (Development, Pre-production, Production), the device and branch it lives on,
// a waiting handoff (to whom, why, the phase still owed) and a timeline. A linked PC reports only its open branch, how
// many commits are not pushed and whether the branch is on GitHub (lib/link.mjs cleanInfo); never code or file names.
// Briefs: every version kept, one current per Mission; a suggestion (from a person, or from an agent on a linked PC)
// changes nothing until someone with brief_edit says yes. Text that looks like a key is refused (lib/guard.mjs); no
// brief or work text goes to the audit log, only what happened and where.
// Flow: routes.mjs web_board, web_work_*, web_handoff_*, web_my_work, web_report, web_brief* call here; link.mjs sync
// calls briefFor and fromDevice.
// Works with: lib/db.mjs (work, work_events, mission_briefs), lib/roles.mjs, lib/guard.mjs, lib/audit.mjs,
// lib/bell.mjs (rings the person given work or offered a handoff), web/public/board.js, web/public/missions.js,
// web/public/home.js, web/public/flight.js, docs/WEB-EDITION.md.
import { hold } from './rhe.mjs';
import crypto from 'node:crypto';
import { q, tx } from './db.mjs';
import { log } from './audit.mjs';
import { ring } from './bell.mjs';
import { can } from './roles.mjs';
import { refuseSecrets } from './guard.mjs';

// The stages with the words people see.
export const STAGES = { dev: 'Development', preprod: 'Pre-production', prod: 'Production' };
const ONLINE_MS = 90 * 1000;
const OPEN_SUGGESTIONS = 5;

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// A title: 1 to 120 characters, no control characters or angle brackets, spaces tidied, no secrets.
function title(t) {
  const v = String(t || '')
    .trim()
    .replace(/\s+/g, ' ');
  // eslint-disable-next-line no-control-regex -- strips control characters from text people type, on purpose
  if (!v || v.length > 120 || /[\u0000-\u001f\u007f<>]/.test(v))
    throw fail(400, 'A work title is 1 to 120 characters, without < or >.');
  refuseSecrets(v, 'title');
  return v;
}
// A short reason or phase: up to 300 characters, one line, no secrets.
function words(t, n, what) {
  const v = String(t || '')
    .trim()
    .replace(/\s+/g, ' ');
  // eslint-disable-next-line no-control-regex -- strips control characters from text people type, on purpose
  if (v.length > n || /[\u0000-\u001f\u007f<>]/.test(v))
    throw fail(400, 'The ' + what + ' is up to ' + n + ' characters, without < or >.');
  refuseSecrets(v, what);
  return v;
}
// A git branch name as people type it: empty, or letters, digits and . _ / - (no "..", no leading dash), 1 to 120.
export function branchName(b) {
  const v = String(b || '').trim();
  if (!v) return '';
  if (
    v.length > 120 ||
    !/^[A-Za-z0-9._/-]+$/.test(v) ||
    v.includes('..') ||
    v.startsWith('-') ||
    v.startsWith('/') ||
    v.endsWith('/')
  )
    throw fail(400, 'A branch name is letters, digits and . _ / - only, like feature/sign-in.');
  return v;
}
// A brief body: up to 20,000 characters, no secrets. Line breaks are kept.
function body(t) {
  const v = String(t || '')
    .replace(/\r\n/g, '\n')
    // eslint-disable-next-line no-control-regex -- strips control characters from text people type, on purpose
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .trim();
  if (v.length > 20000) throw fail(400, 'A Mission brief is up to 20,000 characters.');
  refuseSecrets(v, 'brief');
  return v;
}

// True when this person sees every Mission (Owner, Admins and anyone who may make Missions).
const seesAll = (s) => can(s, 'missions_make') || can(s, 'people_view');
// The Mission by id when this person may see it (on it, or sees all), else a 404.
async function visible(s, id) {
  if (s.role === 'client') throw fail(403, 'Use the Mission progress report for client updates.');
  const m = await q('SELECT id, name, repo, archived FROM missions WHERE id = $1', [String(id || '')]);
  if (!m.length) throw fail(404, 'No Mission by that id.');
  if (
    !seesAll(s) &&
    !(await q('SELECT 1 FROM mission_people WHERE mission = $1 AND account = $2', [m[0].id, s.id])).length
  )
    throw fail(404, 'No Mission by that id.');
  return m[0];
}
// Work edits require membership except for the Owner. Archived Missions are read only.
async function mayOn(s, m, perm) {
  if (m.archived || !can(s, perm)) return false;
  if (s.role === 'owner' || (perm !== 'work_edit' && can(s, 'missions_make'))) return true;
  return (await q('SELECT 1 FROM mission_people WHERE mission = $1 AND account = $2', [m.id, s.id])).length > 0;
}
// Throws a 403 unless mayOn.
async function needOn(s, m, perm, words2) {
  if (!(await mayOn(s, m, perm))) throw fail(403, 'Your role does not allow ' + words2 + ' on this Mission.');
}

// Adds one line to an item's timeline.
async function event(run, work, who, kind, w) {
  await run('INSERT INTO work_events (work, who, kind, words) VALUES ($1, $2, $3, $4)', [
    work,
    who,
    kind,
    String(w || '').slice(0, 400),
  ]);
}

// What a linked PC says about the item's branch, as words and a level (ok, warn or info).
export function evidence(item, dev, now = Date.now()) {
  if (!item.device || !dev)
    return item.branch
      ? { words: 'Branch ' + item.branch + ', no device picked', level: 'info' }
      : { words: '', level: 'info' };
  const online = dev.seen && now - new Date(dev.seen).getTime() < ONLINE_MS;
  const w = (dev.info && dev.info.work) || null;
  if (!online)
    return {
      words:
        dev.name +
        ' is offline, last seen ' +
        (dev.seen ? new Date(dev.seen).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'never'),
      level: 'info',
    };
  if (!item.branch) return { words: dev.name + ' is online', level: 'info' };
  if (!w || !w.branch) return { words: dev.name + ' has no branch open right now', level: 'info' };
  if (w.branch !== item.branch)
    return { words: dev.name + ' has ' + w.branch + ' open now, not ' + item.branch, level: 'info' };
  if (!w.pushed) return { words: 'Only on ' + dev.name + ': not on GitHub yet', level: 'warn' };
  if (w.ahead > 0)
    return {
      words: w.ahead + ' commit' + (w.ahead === 1 ? '' : 's') + ' on ' + dev.name + ' not pushed yet',
      level: 'warn',
    };
  return { words: 'Pushed to GitHub, nothing waiting on ' + dev.name, level: 'ok' };
}

// The items of some Missions with names, evidence, handoffs and their last timeline lines.
async function items(ids, s, eventsEach = 8) {
  if (!ids.length) return [];
  const rows = await q(
    `SELECT w.*, o.name AS owner_name, h.name AS to_name, d.name AS dev_name, d.seen AS dev_seen, d.info AS dev_info, d.unlinked AS dev_gone
    FROM work w LEFT JOIN accounts o ON o.id = w.owner LEFT JOIN accounts h ON h.id = w.handoff_to LEFT JOIN devices d ON d.id = w.device
    WHERE w.mission = ANY($1) ORDER BY w.state, array_position(ARRAY['dev','preprod','prod'], w.stage), w.changed DESC`,
    [ids],
  );
  const wids = rows.map((r) => r.id);
  const ev = wids.length
    ? await q(
        `SELECT e.work, e.at, e.kind, e.words, a.name AS who FROM (
      SELECT *, row_number() OVER (PARTITION BY work ORDER BY id DESC) AS n FROM work_events WHERE work = ANY($1)) e
      LEFT JOIN accounts a ON a.id = e.who WHERE e.n <= $2 ORDER BY e.id DESC`,
        [wids, eventsEach],
      )
    : [];
  return rows.map((r) => {
    const dev = r.device && !r.dev_gone ? { name: r.dev_name, seen: r.dev_seen, info: r.dev_info } : null;
    return {
      id: r.id,
      mission: r.mission,
      title: r.title,
      stage: r.stage,
      stage_label: STAGES[r.stage],
      state: r.state,
      branch: r.branch,
      changed: r.changed,
      made: r.made,
      owner: r.owner ? { id: r.owner, name: r.owner_name, me: r.owner === s.id } : null,
      device: r.device && !r.dev_gone ? { id: r.device, name: r.dev_name } : null,
      handoff: r.handoff_to
        ? {
            to: { id: r.handoff_to, name: r.to_name, me: r.handoff_to === s.id },
            why: r.handoff_why,
            owed: r.handoff_owed,
          }
        : null,
      evidence: evidence(r, dev),
      events: ev
        .filter((e) => e.work === r.id)
        .map((e) => ({ at: e.at, who: e.who || 'a linked PC', kind: e.kind, words: e.words })),
    };
  });
}

// One Mission's board: its people and devices to pick from, every item, and what this person may do.
export async function board(s, { mission }) {
  const m = await visible(s, mission);
  const people = await q(
    'SELECT a.id, a.name FROM mission_people p JOIN accounts a ON a.id = p.account WHERE p.mission = $1 AND NOT a.disabled ORDER BY a.name',
    [m.id],
  );
  const devs = await q(
    'SELECT d.id, d.name, a.name AS who FROM mission_devices md JOIN devices d ON d.id = md.device JOIN accounts a ON a.id = d.account WHERE md.mission = $1 AND d.unlinked IS NULL ORDER BY d.name',
    [m.id],
  );
  const list = await items([m.id], s);
  const counts = { dev: 0, preprod: 0, prod: 0, done: 0 };
  for (const i of list) counts[i.state === 'done' ? 'done' : i.stage]++;
  return {
    mission: { id: m.id, name: m.name, repo: m.repo, archived: !!m.archived },
    review: await hold(m.id),
    edit: await mayOn(s, m, 'work_edit'),
    stages: STAGES,
    people,
    devices: devs,
    counts,
    items: list,
  };
}

// Makes a work item on a Mission (work_edit, on the Mission).
export async function make(s, a, ip) {
  const m = await visible(s, a.mission);
  await needOn(s, m, 'work_edit', 'adding work');
  const t = title(a.title);
  const br = branchName(a.branch);
  const owner = a.owner ? await person(m, a.owner) : null;
  const dev = a.device ? await device(m, a.device) : null;
  const stage = Object.hasOwn(STAGES, a.stage) ? a.stage : 'dev';
  if (stage === 'prod' && (await hold(m.id)).length)
    throw fail(409, 'Production held for technology review in Missions.');
  const id = crypto.randomBytes(12).toString('hex');
  await tx(async (run) => {
    await run(
      'INSERT INTO work (id, mission, title, owner, stage, device, branch, made_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [id, m.id, t, owner && owner.id, stage, dev && dev.id, br, s.id],
    );
    await event(
      run,
      id,
      s.id,
      'made',
      STAGES[stage] +
        (owner ? ', owner ' + owner.name : '') +
        (dev ? ', on ' + dev.name : '') +
        (br ? ', branch ' + br : ''),
    );
  });
  await log(s.id, 'work added', true, m.name, ip);
  if (owner && owner.id !== s.id)
    await ring(owner.id, 'work', s.name + ' gave you "' + t + '" on ' + m.name, '/web/board.html?m=' + m.id);
  return board(s, { mission: m.id });
}

// A person on this Mission by id, else a 400.
async function person(m, id) {
  const r = await q(
    'SELECT a.id, a.name FROM mission_people p JOIN accounts a ON a.id = p.account WHERE p.mission = $1 AND a.id = $2 AND NOT a.disabled',
    [m.id, String(id)],
  );
  if (!r.length) throw fail(400, 'That person is not on this Mission.');
  return r[0];
}
// A linked device on this Mission by id, else a 400.
async function device(m, id) {
  const r = await q(
    'SELECT d.id, d.name FROM mission_devices md JOIN devices d ON d.id = md.device WHERE md.mission = $1 AND d.id = $2 AND d.unlinked IS NULL',
    [m.id, String(id)],
  );
  if (!r.length) throw fail(400, 'That device is not on this Mission.');
  return r[0];
}
// The item by id with its Mission, when this person may see it.
async function item(s, id) {
  const w = await q('SELECT * FROM work WHERE id = $1', [String(id || '')]);
  if (!w.length) throw fail(404, 'No work item by that id.');
  return { w: w[0], m: await visible(s, w[0].mission) };
}

// Changes an item: title, owner, stage, device, branch, or done and back (work_edit, on the Mission). Each change is a
// timeline line; moving the owner straight here clears a waiting handoff.
export async function set(s, a, ip) {
  const { w, m } = await item(s, a.id);
  await needOn(s, m, 'work_edit', 'changing work');
  const next = { ...w };
  const lines = [];
  if (a.title !== undefined) {
    const t = title(a.title);
    if (t !== w.title) {
      next.title = t;
      lines.push(['renamed', t]);
    }
  }
  if (a.owner !== undefined) {
    const o = a.owner ? await person(m, a.owner) : null;
    if ((o && o.id) !== (w.owner || null)) {
      next.owner = o && o.id;
      next.handoff_to = null;
      next.handoff_why = '';
      next.handoff_owed = '';
      lines.push(['owner', o ? 'Owner now ' + o.name : 'No owner now']);
    }
  }
  if (a.stage !== undefined) {
    if (!Object.hasOwn(STAGES, a.stage)) throw fail(400, 'A stage is Development, Pre-production or Production.');
    if (a.stage !== w.stage) {
      if (a.stage === 'prod' && (await hold(m.id)).length)
        throw fail(409, 'Production held for technology review in Missions.');
      next.stage = a.stage;
      lines.push(['stage', 'Moved to ' + STAGES[a.stage]]);
    }
  }
  if (a.device !== undefined) {
    const d = a.device ? await device(m, a.device) : null;
    if ((d && d.id) !== (w.device || null)) {
      next.device = d && d.id;
      lines.push(['device', d ? 'On ' + d.name : 'No device']);
    }
  }
  if (a.branch !== undefined) {
    const b = branchName(a.branch);
    if (b !== w.branch) {
      next.branch = b;
      lines.push(['branch', b ? 'Branch ' + b : 'No branch']);
    }
  }
  if (a.done !== undefined) {
    const st = a.done ? 'done' : 'open';
    if (st !== w.state) {
      next.state = st;
      lines.push(['state', a.done ? 'Marked done' : 'Opened again']);
    }
  }
  if (!lines.length) return board(s, { mission: m.id });
  await tx(async (run) => {
    await run(
      `UPDATE work SET title = $2, owner = $3, stage = $4, device = $5, branch = $6, state = $7, handoff_to = $8, handoff_why = $9, handoff_owed = $10, changed = now() WHERE id = $1`,
      [
        w.id,
        next.title,
        next.owner || null,
        next.stage,
        next.device || null,
        next.branch,
        next.state,
        next.handoff_to || null,
        next.handoff_why || '',
        next.handoff_owed || '',
      ],
    );
    for (const [k, t] of lines) await event(run, w.id, s.id, k, t);
  });
  await log(s.id, 'work changed', true, m.name + ': ' + lines.map((l) => l[0]).join(', '), ip);
  if (next.owner && next.owner !== w.owner && next.owner !== s.id)
    await ring(next.owner, 'work', s.name + ' gave you "' + next.title + '" on ' + m.name, '/web/board.html?m=' + m.id);
  return board(s, { mission: m.id });
}

// Offers an item to someone else on the Mission, with why and the phase still owed (work_edit); "to" empty takes a
// waiting offer back. Nothing moves until they accept.
export async function handoff(s, a, ip) {
  const { w, m } = await item(s, a.id);
  await needOn(s, m, 'work_edit', 'handing off work');
  if (w.state === 'done') throw fail(400, 'This work is done. Open it again first.');
  if (!a.to) {
    if (!w.handoff_to) return board(s, { mission: m.id });
    await tx(async (run) => {
      await run(
        "UPDATE work SET handoff_to = NULL, handoff_why = '', handoff_owed = '', changed = now() WHERE id = $1",
        [w.id],
      );
      await event(run, w.id, s.id, 'handoff', 'Handoff taken back');
    });
    await log(s.id, 'handoff taken back', true, m.name, ip);
    return board(s, { mission: m.id });
  }
  const to = await person(m, a.to);
  if (to.id === w.owner) throw fail(400, to.name + ' already owns this work.');
  const why = words(a.why, 300, 'reason');
  const owed = words(a.owed, 300, 'phase still owed');
  if (!why) throw fail(400, 'Say why it is moving, so ' + to.name + ' knows.');
  await tx(async (run) => {
    await run('UPDATE work SET handoff_to = $2, handoff_why = $3, handoff_owed = $4, changed = now() WHERE id = $1', [
      w.id,
      to.id,
      why,
      owed,
    ]);
    await event(
      run,
      w.id,
      s.id,
      'handoff',
      'Offered to ' + to.name + ': ' + why + (owed ? '. Still owed: ' + owed : ''),
    );
  });
  await log(s.id, 'handoff offered', true, m.name + ': to ' + to.name, ip);
  if (to.id !== s.id)
    await ring(to.id, 'handoff', s.name + ' is handing you "' + w.title + '" on ' + m.name, '/web/flight.html');
  return board(s, { mission: m.id });
}

// The person a handoff waits on accepts it (they own the work now) or turns it down (it stays where it was).
export async function answer(s, { id, accept }, ip) {
  const { w, m } = await item(s, id);
  if (w.handoff_to !== s.id) throw fail(403, 'This handoff is not waiting on you.');
  if (m.archived) throw fail(400, 'This Mission is archived.');
  await tx(async (run) => {
    if (accept)
      await run(
        "UPDATE work SET owner = $2, handoff_to = NULL, handoff_why = '', handoff_owed = '', changed = now() WHERE id = $1",
        [w.id, s.id],
      );
    else
      await run(
        "UPDATE work SET handoff_to = NULL, handoff_why = '', handoff_owed = '', changed = now() WHERE id = $1",
        [w.id],
      );
    await event(
      run,
      w.id,
      s.id,
      'handoff',
      accept ? 'Accepted: ' + s.name + ' owns it now' : 'Turned down by ' + s.name,
    );
  });
  await log(s.id, accept ? 'handoff accepted' : 'handoff turned down', true, m.name, ip);
  if (w.owner && w.owner !== s.id)
    await ring(
      w.owner,
      'handoff',
      s.name + (accept ? ' took "' : ' turned down "') + w.title + '" on ' + m.name,
      '/web/board.html?m=' + m.id,
    );
  return mine(s);
}

// This person's open work and the handoffs waiting on them, for Home.
export async function mine(s) {
  if (s.role === 'client') return { mine: [], waiting: [] };
  const ids = (
    await q(
      `SELECT DISTINCT w.mission FROM work w JOIN missions m ON m.id = w.mission
    WHERE w.state = 'open' AND m.archived IS NULL AND (w.owner = $1 OR w.handoff_to = $1)`,
      [s.id],
    )
  ).map((r) => r.mission);
  const all = await items(ids, s, 3);
  const names = new Map(
    (ids.length ? await q('SELECT id, name FROM missions WHERE id = ANY($1)', [ids]) : []).map((r) => [r.id, r.name]),
  );
  const pick = (f) =>
    all.filter((i) => i.state === 'open' && f(i)).map((i) => ({ ...i, mission_name: names.get(i.mission) }));
  return { mine: pick((i) => i.owner && i.owner.me), waiting: pick((i) => i.handoff && i.handoff.to.me) };
}

// WHO'S ON WHAT, every Mission this person sees (open Missions): items by stage, for the screen and for print.
export async function report(s) {
  const ms =
    s.role !== 'client' && seesAll(s)
      ? await q('SELECT id, name, repo FROM missions WHERE archived IS NULL ORDER BY name')
      : await q(
          'SELECT m.id, m.name, m.repo FROM missions m JOIN mission_people p ON p.mission = m.id WHERE p.account = $1 AND m.archived IS NULL ORDER BY m.name',
          [s.id],
        );
  const all = await items(
    ms.map((m) => m.id),
    s,
    1,
  );
  return {
    at: new Date().toISOString(),
    stages: STAGES,
    missions: ms.map((m) => {
      const mine2 = all.filter((i) => i.mission === m.id);
      const counts = { dev: 0, preprod: 0, prod: 0, done: 0 };
      for (const i of mine2) counts[i.state === 'done' ? 'done' : i.stage]++;
      if (s.role === 'client') return { id: m.id, name: m.name, repo: '', counts, items: [], summary: true };
      return { id: m.id, name: m.name, repo: m.repo, counts, items: mine2.filter((i) => i.state === 'open') };
    }),
  };
}

// MISSION BRIEF: the current version, the waiting suggestions, the version list, and what this person may do.
export async function brief(s, { mission }) {
  const m = await visible(s, mission);
  const rows = await q(
    `SELECT b.id, b.body, b.note, b.source, b.state, b.made, b.decided, a.name AS by_name, d.name AS dev_name, x.name AS decided_name
    FROM mission_briefs b LEFT JOIN accounts a ON a.id = b.by_account LEFT JOIN devices d ON d.id = b.by_device LEFT JOIN accounts x ON x.id = b.decided_by
    WHERE b.mission = $1 ORDER BY (b.state = 'current') DESC, b.id DESC LIMIT 60`,
    [m.id],
  );
  const by = (r) =>
    r.source === 'agent'
      ? 'an agent on ' + (r.dev_name || 'a linked PC') + (r.by_name ? ' (' + r.by_name + ')' : '')
      : r.by_name || 'someone';
  const cur = rows.find((r) => r.state === 'current');
  return {
    mission: { id: m.id, name: m.name, archived: !!m.archived },
    edit: await mayOn(s, m, 'brief_edit'),
    suggest: await mayOn(s, m, 'work_edit'),
    current: cur
      ? { id: String(cur.id), body: cur.body, note: cur.note, by: by(cur), at: cur.decided || cur.made }
      : null,
    suggestions: rows
      .filter((r) => r.state === 'suggested')
      .map((r) => ({
        id: String(r.id),
        body: r.body,
        note: r.note,
        by: by(r),
        at: r.made,
        agent: r.source === 'agent',
      })),
    versions: rows
      .filter((r) => r.state === 'current' || r.state === 'old')
      .map((r) => ({
        id: String(r.id),
        note: r.note,
        by: by(r),
        at: r.decided || r.made,
        current: r.state === 'current',
      })),
  };
}

// One kept version's text (anyone who sees the Mission).
export async function briefVersion(s, { id }) {
  const r = await q(
    "SELECT id, mission, body, note, made FROM mission_briefs WHERE id = $1 AND state IN ('current', 'old')",
    [String(id || '').replace(/\D/g, '') || '0'],
  );
  if (!r.length) throw fail(404, 'No brief version by that id.');
  await visible(s, r[0].mission);
  return { id: String(r[0].id), body: r[0].body, note: r[0].note, at: r[0].made };
}

// Serialize decisions with saves, including first publication when no brief row exists yet.
async function lockBrief(run, mission, base) {
  await run('SELECT id FROM missions WHERE id=$1 FOR UPDATE', [mission]);
  const rows = await run("SELECT id::text AS id FROM mission_briefs WHERE mission=$1 AND state='current'", [mission]);
  if ((rows[0]?.id ?? null) !== (base ?? null))
    throw fail(409, 'Someone saved a newer brief. Copy your draft, reload, then compare before saving.');
}

// Makes a new current version written by a person (brief_edit). The old one is kept.
export async function briefSave(s, { mission, body: b, note, base }, ip) {
  const m = await visible(s, mission);
  await needOn(s, m, 'brief_edit', 'editing the brief');
  const text = body(b);
  const n = words(note, 200, 'note');
  await tx(async (run) => {
    await lockBrief(run, m.id, base);
    await run("UPDATE mission_briefs SET state = 'old' WHERE mission = $1 AND state = 'current'", [m.id]);
    await run(
      "INSERT INTO mission_briefs (mission, body, note, source, by_account, state, decided_by, decided) VALUES ($1, $2, $3, 'person', $4, 'current', $4, now())",
      [m.id, text, n, s.id],
    );
  });
  await log(s.id, 'brief saved', true, m.name, ip);
  return brief(s, { mission: m.id });
}

// A person suggests a new version (work_edit on the Mission); someone with brief_edit says yes or no.
export async function briefSuggest(s, { mission, body: b, note }, ip) {
  const m = await visible(s, mission);
  await needOn(s, m, 'work_edit', 'suggesting brief changes');
  const text = body(b);
  const n = words(note, 200, 'note');
  await room(m.id);
  await q(
    "INSERT INTO mission_briefs (mission, body, note, source, by_account, state) VALUES ($1, $2, $3, 'person', $4, 'suggested')",
    [m.id, text, n, s.id],
  );
  await log(s.id, 'brief suggested', true, m.name, ip);
  return brief(s, { mission: m.id });
}
// Refuses a new suggestion while five wait on a Mission.
async function room(mission) {
  const n = (
    await q("SELECT count(*)::int AS n FROM mission_briefs WHERE mission = $1 AND state = 'suggested'", [mission])
  )[0].n;
  if (n >= OPEN_SUGGESTIONS) throw fail(429, 'Five suggestions already wait on this brief. Answer them first.');
}

// Says yes (it becomes the current version, the old one kept) or no to a waiting suggestion (brief_edit).
export async function briefAnswer(s, { id, accept, base }, ip) {
  const r = await q("SELECT id, mission, source FROM mission_briefs WHERE id = $1 AND state = 'suggested'", [
    String(id || '').replace(/\D/g, '') || '0',
  ]);
  if (!r.length) throw fail(404, 'No waiting suggestion by that id.');
  const m = await visible(s, r[0].mission);
  await needOn(s, m, 'brief_edit', 'answering brief suggestions');
  await tx(async (run) => {
    if (accept) await lockBrief(run, m.id, base);
    const waiting = await run("SELECT id FROM mission_briefs WHERE id=$1 AND state='suggested' FOR UPDATE", [r[0].id]);
    if (!waiting.length) throw fail(409, 'This suggestion was already answered. Reload the brief.');
    if (accept) {
      await run("UPDATE mission_briefs SET state = 'old' WHERE mission = $1 AND state = 'current'", [m.id]);
      await run("UPDATE mission_briefs SET state = 'current', decided_by = $2, decided = now() WHERE id = $1", [
        r[0].id,
        s.id,
      ]);
    } else
      await run("UPDATE mission_briefs SET state = 'declined', decided_by = $2, decided = now() WHERE id = $1", [
        r[0].id,
        s.id,
      ]);
  });
  await log(
    s.id,
    accept ? 'brief suggestion accepted' : 'brief suggestion declined',
    true,
    m.name + (r[0].source === 'agent' ? ' (from an agent)' : ''),
    ip,
  );
  return brief(s, { mission: m.id });
}

// LINKED PC: the Mission on the web Admin that this device is on and has open (matched by name), or null.
async function deviceMission(dev, name) {
  if (!name) return null;
  const r = await q(
    'SELECT m.id, m.name FROM mission_devices md JOIN missions m ON m.id = md.mission WHERE md.device = $1 AND m.archived IS NULL AND lower(m.name) = lower($2)',
    [dev.id, String(name)],
  );
  return r[0] || null;
}

// LINKED PC: the current brief of the Mission it has open, so its agents read it as context; null when none.
export async function briefFor(dev, name) {
  const m = await deviceMission(dev, name);
  if (!m) return null;
  const r = await q(
    "SELECT id, body, coalesce(decided, made) AS at FROM mission_briefs WHERE mission = $1 AND state = 'current'",
    [m.id],
  );
  return r.length
    ? { mission: m.name, version: String(r[0].id), body: r[0].body, at: r[0].at }
    : { mission: m.name, version: '', body: '', at: null };
}

// LINKED PC: suggestions an agent made through DreamSuite's brief tool. Each waits for a person's yes; a refused one
// comes back as a sentence the PC shows. One a sync.
export async function fromDevice(dev, list, ip) {
  const out = [];
  for (const x of Array.isArray(list) ? list.slice(0, 1) : []) {
    try {
      const m = await deviceMission(dev, x && x.mission);
      if (!m)
        throw fail(
          400,
          'This device is not on a Mission named ' + String((x && x.mission) || '').slice(0, 60) + ' on the web Admin.',
        );
      const text = body(x.body);
      const n = words(x.note, 200, 'note');
      if (!text) throw fail(400, 'The suggestion was empty.');
      await room(m.id);
      await q(
        "INSERT INTO mission_briefs (mission, body, note, source, by_account, by_device, state) VALUES ($1, $2, $3, 'agent', $4, $5, 'suggested')",
        [m.id, text, n, dev.account, dev.id],
      );
      await log(dev.account, 'brief suggested', true, m.name + ' (from an agent on ' + dev.name + ')', ip);
      out.push({ ok: true, text: 'Brief suggestion for ' + m.name + ' is waiting for a yes on the web Admin.' });
    } catch (e) {
      out.push({ ok: false, text: String(e.message).slice(0, 300) });
    }
  }
  return out;
}

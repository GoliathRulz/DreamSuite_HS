// missions.mjs - Missions on the web Admin and the account inventory. A Mission here is the team's record of a project
// (name, repository address, its people and its devices); its files and keys stay on the PCs. The Owner and Admins
// make and archive Missions; a Mission lead adds and removes people and devices on the Missions they are on; everyone
// else sees only the Missions they are on, with their teammates' names and device names, never account data. The
// inventory (people_view only) lists every account with role, devices, Missions and last sign-in.
// Flow: routes.mjs COMMANDS web_missions, web_mission_make, web_mission_set, web_mission_delete, web_mission_person,
// web_mission_device, web_directory and web_inventory call here; lib/roles.mjs decides who may.
// Works with: lib/db.mjs (missions, mission_people, mission_devices), lib/roles.mjs, lib/link.mjs (allDevices),
// lib/clients.mjs (titleOf), lib/auth.mjs (onlineIds), lib/audit.mjs, web/public/missions.js, web/public/team.js.
import * as hosting from './hosting.mjs';
import crypto from 'node:crypto';
import { q, tx } from './db.mjs';
import { log } from './audit.mjs';
import { can, need, ROLES } from './roles.mjs';
import { allDevices } from './link.mjs';
import { onlineIds } from './auth.mjs';
import { titleOf } from './clients.mjs';

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// A Mission name as people see it: 1 to 60 characters, no control characters, spaces tidied.
export function missionName(n) {
  const t = String(n || '')
    .trim()
    .replace(/\s+/g, ' ');
  // eslint-disable-next-line no-control-regex -- strips control characters from text people type, on purpose
  if (!t || t.length > 60 || /[\u0000-\u001f\u007f<>]/.test(t))
    throw fail(400, 'A Mission name is 1 to 60 characters, without < or >.');
  return t;
}
// A repository address: empty, or an https address of at most 200 characters.
export function repoUrl(r) {
  const t = String(r || '').trim();
  if (!t) return '';
  let u;
  try {
    u = new URL(t);
  } catch {
    throw fail(400, 'The repository address must start with https://');
  }
  if (u.protocol !== 'https:' || u.username || u.password || t.length > 200)
    throw fail(400, 'The repository address must be a plain https:// address.');
  return u.href;
}

// True when this person sees every Mission (Owner, Admins and anyone who may make Missions).
const seesAll = (s) => can(s, 'missions_make') || can(s, 'people_view');
// True when the person is on that Mission.
async function onMission(s, id) {
  return (await q('SELECT 1 FROM mission_people WHERE mission = $1 AND account = $2', [id, s.id])).length > 0;
}

// The Missions this person may see, each with its people (name and role words) and its devices (name and whose).
export async function list(s) {
  const all = s.role !== 'client' && seesAll(s);
  const ms = all
    ? await q('SELECT id, name, repo, made, archived FROM missions ORDER BY archived IS NOT NULL, name')
    : await q(
        'SELECT m.id, m.name, m.repo, m.made, m.archived FROM missions m JOIN mission_people p ON p.mission = m.id WHERE p.account = $1 ORDER BY m.archived IS NOT NULL, m.name',
        [s.id],
      );
  if (s.role === 'client')
    return {
      summary: true,
      make: false,
      my_devices: [],
      missions: ms.map((m) => ({
        id: m.id,
        name: m.name,
        archived: !!m.archived,
        on: true,
        manage: false,
        client: '',
        repo: '',
        people: [],
        devices: [],
      })),
    };
  const ids = ms.map((m) => m.id);
  const people = ids.length
    ? await q(
        'SELECT p.mission, a.id, a.name, a.role FROM mission_people p JOIN accounts a ON a.id = p.account WHERE p.mission = ANY($1) AND NOT a.disabled ORDER BY a.name',
        [ids],
      )
    : [];
  const devs = ids.length
    ? await q(
        'SELECT md.mission, d.id, d.name, d.account, a.name AS who FROM mission_devices md JOIN devices d ON d.id = md.device JOIN accounts a ON a.id = d.account WHERE md.mission = ANY($1) AND d.unlinked IS NULL ORDER BY d.name',
        [ids],
      )
    : [];
  const mine = ids.length
    ? new Set(
        (await q('SELECT mission FROM mission_people WHERE account = $1 AND mission = ANY($2)', [s.id, ids])).map(
          (r) => r.mission,
        ),
      )
    : new Set();
  const myDevices = can(s, 'devices_own')
    ? await q('SELECT id, name FROM devices WHERE account = $1 AND unlinked IS NULL ORDER BY name', [s.id])
    : [];
  // The client of each Mission, as a title only, when Clients is on.
  const titles = await titleOf(ids);
  return {
    make: can(s, 'missions_make'),
    my_devices: myDevices,
    missions: ms.map((m) => ({
      id: m.id,
      name: m.name,
      client: titles[m.id] || '',
      repo: m.repo,
      made: m.made,
      archived: !!m.archived,
      on: mine.has(m.id),
      manage: !m.archived && (can(s, 'missions_make') || (can(s, 'missions_members') && mine.has(m.id))),
      people: people
        .filter((p) => p.mission === m.id)
        .map((p) => ({ id: p.id, name: p.name, role: ROLES[p.role] || p.role, me: p.id === s.id })),
      devices: devs
        .filter((d) => d.mission === m.id)
        .map((d) => ({ id: d.id, name: d.name, who: d.who, mine: d.account === s.id })),
    })),
  };
}

// OWNER AND ADMINS (missions_make): makes a Mission; its maker is on it.
export async function make(s, { name, repo, devHost, prodHost }, ip) {
  need(s, 'missions_make');
  const n = missionName(name);
  const r = repoUrl(repo);
  const id = crypto.randomBytes(12).toString('hex');
  try {
    await tx(async (run) => {
      await run('INSERT INTO missions (id, name, repo, made_by) VALUES ($1, $2, $3, $4)', [id, n, r, s.id]);
      await run('INSERT INTO mission_people (mission, account, added_by) VALUES ($1, $2, $2)', [id, s.id]);
      await hosting.request(run, id, s.id, hosting.choices({ devHost, prodHost }));
    });
  } catch (e) {
    throw fail(409, /duplicate key/.test(e.message) ? 'A Mission by that name already exists.' : e.message);
  }

  await log(s.id, 'mission made', true, n, ip);
  return list(s);
}

// OWNER AND ADMINS (missions_make): renames a Mission, changes its repository address, or archives it or brings it
// back.
export async function set(s, { id, name, repo, archived }, ip) {
  need(s, 'missions_make');
  const m = await q('SELECT id, name FROM missions WHERE id = $1', [String(id || '')]);
  if (!m.length) throw fail(404, 'No Mission by that id.');
  const n = name === undefined ? m[0].name : missionName(name);
  try {
    if (repo === undefined)
      await q(
        'UPDATE missions SET name = $2, archived = CASE WHEN $3::boolean IS NULL THEN archived WHEN $3 THEN coalesce(archived, now()) ELSE NULL END WHERE id = $1',
        [m[0].id, n, archived === undefined ? null : !!archived],
      );
    else
      await tx(async (run) => {
        const [previous] = await run('SELECT repo FROM missions WHERE id=$1 FOR UPDATE', [m[0].id]);
        if (previous.repo !== repoUrl(repo)) {
          await run('LOCK TABLE mission_tech IN SHARE ROW EXCLUSIVE MODE');
          await run(
            "INSERT INTO mission_tech(mission,name,component,author,reason) SELECT DISTINCT ON(name) mission,name,component,$2,'Repository changed. Confirm the target and workflow again.' FROM mission_tech WHERE mission=$1 AND name IN ('server dev/test','server prod') ORDER BY name,id DESC",
            [m[0].id, s.id],
          );
        }
        await run(
          'UPDATE missions SET name = $2, repo = $4, archived = CASE WHEN $3::boolean IS NULL THEN archived WHEN $3 THEN coalesce(archived, now()) ELSE NULL END WHERE id = $1',
          [m[0].id, n, archived === undefined ? null : !!archived, repoUrl(repo)],
        );
      });
  } catch (e) {
    if (e.status) throw e;
    throw fail(409, /duplicate key/.test(e.message) ? 'A Mission by that name already exists.' : e.message);
  }
  await log(
    s.id,
    archived === true ? 'mission archived' : archived === false ? 'mission brought back' : 'mission changed',
    true,
    n,
    ip,
  );
  return list(s);
}

// OWNER AND ADMINS (missions_make): deletes an ARCHIVED Mission for good, with a fresh 2FA Auth Code and its name typed
// exactly. Its people and devices lists, work items, timelines and briefs go with it in one transaction; the audit log
// keeps that it happened and its name. Files and keys on the PCs are not touched.
export async function remove(s, { id, name, code }, ip) {
  need(s, 'missions_make');
  const m = await q('SELECT id, name, archived FROM missions WHERE id = $1', [String(id || '')]);
  if (!m.length) throw fail(404, 'No Mission by that id.');
  if (!m[0].archived) throw fail(400, 'Archive the Mission first. Only an archived Mission can be deleted.');
  if (String(name || '').trim() !== m[0].name) throw fail(400, "Type the Mission's name exactly to delete it.");
  s.vault.stepUp(String(code || ''), 'web_mission_delete');
  await tx(async (run) => {
    await run('DELETE FROM work_events WHERE work IN (SELECT id FROM work WHERE mission = $1)', [m[0].id]);
    await run('DELETE FROM work WHERE mission = $1', [m[0].id]);
    await run('DELETE FROM mission_briefs WHERE mission = $1', [m[0].id]);
    await run('DELETE FROM mission_devices WHERE mission = $1', [m[0].id]);
    await run('DELETE FROM mission_people WHERE mission = $1', [m[0].id]);
    await run('DELETE FROM missions WHERE id = $1', [m[0].id]);
  });
  await log(s.id, 'mission deleted', true, m[0].name, ip);
  return list(s);
}

// The Mission by id that this person may manage (missions_make, or missions_members while on it), not archived.
async function managed(s, id) {
  const m = await q('SELECT id, name FROM missions WHERE id = $1 AND archived IS NULL', [String(id || '')]);
  if (!m.length) throw fail(404, 'No open Mission by that id.');
  if (!can(s, 'missions_make') && !(can(s, 'missions_members') && (await onMission(s, m[0].id))))
    throw fail(403, 'Your role does not allow changing who is on this Mission.');
  return m[0];
}

// Adds a person to a Mission or takes them off it (anyone who manages it). Taking someone off also takes their
// devices off that Mission.
export async function person(s, { mission, account, on }, ip) {
  const m = await managed(s, mission);
  const a = await q('SELECT id, name FROM accounts WHERE id = $1 AND NOT disabled', [String(account || '')]);
  if (!a.length) throw fail(404, 'No one by that id.');
  if (on)
    await q('INSERT INTO mission_people (mission, account, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [
      m.id,
      a[0].id,
      s.id,
    ]);
  else {
    await q('DELETE FROM mission_people WHERE mission = $1 AND account = $2', [m.id, a[0].id]);
    await q(
      'DELETE FROM mission_devices WHERE mission = $1 AND device IN (SELECT id FROM devices WHERE account = $2)',
      [m.id, a[0].id],
    );
  }
  await log(s.id, on ? 'mission person added' : 'mission person removed', true, m.name + ': ' + a[0].name, ip);
  return list(s);
}

// Adds a device to a Mission or takes it off: a manager for any device whose person is on the Mission; anyone on the
// Mission for their own device.
export async function device(s, { mission, device: id, on }, ip) {
  const m = await q('SELECT id, name FROM missions WHERE id = $1 AND archived IS NULL', [String(mission || '')]);
  if (!m.length) throw fail(404, 'No open Mission by that id.');
  const d = await q('SELECT id, name, account FROM devices WHERE id = $1 AND unlinked IS NULL', [String(id || '')]);
  if (!d.length) throw fail(404, 'No linked device by that id.');
  const own = d[0].account === s.id && can(s, 'devices_own') && (await onMission(s, m[0].id));
  if (!own) await managed(s, m[0].id);
  if (on) {
    const ok = await q('SELECT 1 FROM mission_people WHERE mission = $1 AND account = $2', [m[0].id, d[0].account]);
    if (!ok.length) throw fail(400, "Add the device's person to the Mission first.");
    await q('INSERT INTO mission_devices (mission, device, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [
      m[0].id,
      d[0].id,
      s.id,
    ]);
  } else await q('DELETE FROM mission_devices WHERE mission = $1 AND device = $2', [m[0].id, d[0].id]);
  await log(s.id, on ? 'mission device added' : 'mission device removed', true, m[0].name + ': ' + d[0].name, ip);
  return list(s);
}

// Names to pick from when adding someone to a Mission: active people's names and role words only (Owner, Admins and
// Mission leads). No sign-in times, devices or status.
export async function directory(s) {
  if (!can(s, 'missions_make') && !can(s, 'missions_members'))
    throw fail(403, 'Your role does not allow changing who is on a Mission.');
  const rows = await q('SELECT id, name, role FROM accounts WHERE NOT disabled ORDER BY name');
  return rows.map((r) => ({ id: r.id, name: r.name, role: ROLES[r.role] || r.role }));
}

// OWNER AND ADMINS (people_view): every account with role, status, signed in now, last sign-in, devices (with the
// Missions each device reports) and the Missions they are on.
export async function inventory(s) {
  need(s, 'people_view');
  const on = onlineIds();
  const accts = await q(
    "SELECT a.id, a.name, a.role, a.created, a.disabled, (SELECT max(created) FROM sessions WHERE account = a.id) AS last FROM accounts a ORDER BY array_position(ARRAY['owner','admin','lead','power','viewer','client'], a.role), a.name",
  );
  const devs = await allDevices();
  const mp = await q(
    'SELECT p.account, m.id, m.name FROM mission_people p JOIN missions m ON m.id = p.mission WHERE m.archived IS NULL ORDER BY m.name',
  );
  const md = await q(
    'SELECT md.device, m.id, m.name FROM mission_devices md JOIN missions m ON m.id = md.mission WHERE m.archived IS NULL',
  );
  return {
    devices_all: can(s, 'devices_all'),
    people: accts.map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      role_label: ROLES[a.role] || a.role,
      created: a.created,
      removed: a.disabled,
      last: a.last,
      on: on.has(a.id),
      missions: mp.filter((r) => r.account === a.id).map((r) => ({ id: r.id, name: r.name })),
      devices: devs
        .filter((d) => d.account === a.id)
        .map((d) => ({
          ...d,
          account: undefined,
          on_missions: md.filter((r) => r.device === d.id).map((r) => ({ id: r.id, name: r.name })),
        })),
    })),
  };
}

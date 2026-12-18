// clients.mjs - Clients, an optional package the Owner switches on for the whole Admin (off by default; off hides it
// and keeps every client). Each client has a title and up to 20 flex fields the Owner or an Admin defines once for
// every client: a name, a kind (text, dropdown with its choices, checkbox or toggle) and whether it is required. A
// Mission belongs to one client or to none. Only people with the clients_manage switch (an account switch, so never a
// Mission lead, Power user, Viewer or Client) see a client's fields; everyone else sees only the client's title, on
// the Missions they are on. Flex fields can end up holding personal data, so their values are kept sealed with
// AES-256-GCM under clients.key in the data folder (never in the database), and the audit log records only what
// happened and the client's title, never a value.
// Flow: server.mjs calls start(config); routes.mjs COMMANDS web_clients, web_clients_switch, web_client_field,
// web_client_save, web_client_archive and web_mission_client call here; missions.mjs and portfolio.mjs call
// titleOf() and on().
// Works with: lib/sealbox.mjs, lib/db.mjs (clients, client_fields, missions.client), lib/roles.mjs, lib/agile.mjs
// (text, newId), lib/audit.mjs, web/public/clients.js, docs/WEB-EDITION.md, docs/THREAT-MODEL.md.
import { q } from './db.mjs';
import { log } from './audit.mjs';
import { need } from './roles.mjs';
import { newId, text } from './agile.mjs';
import { box } from './sealbox.mjs';

// The kinds of flex field, with the words people see.
export const KINDS = { text: 'Text', dropdown: 'Dropdown', checkbox: 'Checkbox', toggle: 'Toggle' };
// The most flex fields, the most choices in one dropdown, and the longest text value.
const FIELDS = 20;
const CHOICES = 30;
const VALUE_MAX = 200;

let sealer = null; // seal and open under clients.key

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// Reads (or makes) clients.key in the data folder at server start.
export function start(config) {
  sealer = box(config.data, 'clients.key');
}

// Use a distinct authenticated namespace for Client Lobby data.
export function lobbyBox() {
  return sealer;
}

// True when the Owner has switched Clients on for this Admin.
export async function on() {
  const r = await q("SELECT value FROM admin_settings WHERE key = 'clients'");
  return !!(r.length && r[0].value === true);
}

// The client titles of some Missions, by Mission id, when Clients is on (titles only, for anyone who sees the Mission).
export async function titleOf(missionIds) {
  if (!missionIds.length || !(await on())) return {};
  const r = await q(
    'SELECT m.id, c.title FROM missions m JOIN clients c ON c.id = m.client WHERE m.id = ANY($1) AND c.archived IS NULL',
    [missionIds],
  );
  return Object.fromEntries(r.map((x) => [x.id, x.title]));
}

// The field definitions, in order.
async function fields() {
  const r = await q('SELECT n, name, kind, choices, required FROM client_fields ORDER BY n');
  return r.map((f) => ({ n: f.n, name: f.name, kind: f.kind, choices: f.choices, required: f.required }));
}

// One client's field values, opened from their seal ({} when none or when the seal does not open).
function values(c) {
  if (!c.fields) return {};
  const t = sealer.open(c.id, c.fields);
  try {
    return t ? JSON.parse(t) : {};
  } catch {
    return {};
  }
}

// Checks every value against its field (kind, choices, length, keys refused) and the required fields; returns the
// clean values by field number.
function clean(defs, v) {
  const out = {};
  const given = v && typeof v === 'object' ? v : {};
  for (const f of defs) {
    const x = given[f.n];
    if (f.kind === 'checkbox' || f.kind === 'toggle') {
      out[f.n] = !!x;
      continue;
    }
    const t = text(x, VALUE_MAX, f.name);
    if (f.kind === 'dropdown' && t && !f.choices.includes(t)) throw fail(400, f.name + ': pick one of its choices.');
    if (f.required && !t) throw fail(400, f.name + ' is required.');
    if (t) out[f.n] = t;
  }
  return out;
}

// A CLIENT MANAGER: the switch, the field definitions and every client with its values and Missions.
export async function view(s) {
  need(s, 'clients_manage');
  const isOn = await on();
  const defs = await fields();
  const cs = isOn
    ? await q('SELECT id, title, fields, archived FROM clients ORDER BY archived IS NOT NULL, title')
    : [];
  const ms = isOn ? await q('SELECT id, name, client FROM missions WHERE archived IS NULL ORDER BY name') : [];
  return {
    on: isOn,
    owner: s.role === 'owner',
    kinds: KINDS,
    fields: defs,
    clients: cs.map((c) => ({
      id: c.id,
      title: c.title,
      archived: !!c.archived,
      values: values(c),
      missions: ms.filter((m) => m.client === c.id).map((m) => m.name),
    })),
    missions: ms.map((m) => ({ id: m.id, name: m.name, client: m.client })),
  };
}

// THE OWNER: switches Clients on or off for the whole Admin (off hides it and keeps every client).
export async function setSwitch(s, { on: want }, ip) {
  if (s.role !== 'owner') throw fail(403, 'Only the Owner switches Clients on or off.');
  await q(
    `INSERT INTO admin_settings (key, value, set_by) VALUES ('clients', $1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, set_by = EXCLUDED.set_by, set_at = now()`,
    [JSON.stringify(!!want), s.id],
  );
  await log(s.id, want ? 'clients switched on' : 'clients switched off', true, 'whole Admin', ip);
  return view(s);
}

// Throws unless Clients is on.
async function live() {
  if (!(await on())) throw fail(404, 'Clients is switched off for this Admin.');
}

// A CLIENT MANAGER: adds, changes or removes one flex field (1 to 20). Removing a field hides its values; they come
// back if a field with that number is defined again.
export async function field(s, { n, name, kind, choices, required, remove }, ip) {
  need(s, 'clients_manage');
  await live();
  const k = Number(n);
  if (!Number.isInteger(k) || k < 1 || k > FIELDS) throw fail(400, 'A client has flex fields 1 to ' + FIELDS + '.');
  if (remove) {
    await q('DELETE FROM client_fields WHERE n = $1', [k]);
    await log(s.id, 'client field removed', true, 'field ' + k, ip);
    return view(s);
  }
  const nm = text(name, 40, 'field name');
  if (!nm) throw fail(400, 'Give the field a name.');
  const kd = String(kind);
  if (!Object.hasOwn(KINDS, kd)) throw fail(400, 'A field is text, a dropdown, a checkbox or a toggle.');
  const ch =
    kd === 'dropdown'
      ? [...new Set((Array.isArray(choices) ? choices : []).map((c) => text(c, 60, 'choice')).filter(Boolean))]
      : [];
  if (kd === 'dropdown' && (ch.length < 2 || ch.length > CHOICES))
    throw fail(400, 'A dropdown has 2 to ' + CHOICES + ' choices.');
  await q(
    `INSERT INTO client_fields (n, name, kind, choices, required) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (n) DO UPDATE SET name = EXCLUDED.name, kind = EXCLUDED.kind, choices = EXCLUDED.choices,
       required = EXCLUDED.required, changed = now()`,
    [k, nm, kd, ch, !!required && kd !== 'checkbox' && kd !== 'toggle'],
  );
  await log(s.id, 'client field set', true, 'field ' + k + ': ' + nm + ' (' + KINDS[kd] + ')', ip);
  return view(s);
}

// A CLIENT MANAGER: makes a client (no id) or saves one: its title and every field value, sealed.
export async function save(s, { id, title, values: v }, ip) {
  need(s, 'clients_manage');
  await live();
  const t = text(title, 80, 'client title');
  if (!t) throw fail(400, 'Give the client a title.');
  const vals = clean(await fields(), v);
  const cid = id ? String(id) : newId();
  if (id && !(await q('SELECT 1 FROM clients WHERE id = $1', [cid])).length) throw fail(404, 'No client by that id.');
  if ((await q('SELECT 1 FROM clients WHERE lower(title) = lower($1) AND id <> $2', [t, cid])).length)
    throw fail(409, 'A client already has that title.');
  const sealed = sealer.seal(cid, JSON.stringify(vals));
  if (id) await q('UPDATE clients SET title = $2, fields = $3, changed = now() WHERE id = $1', [cid, t, sealed]);
  else await q('INSERT INTO clients (id, title, fields, made_by) VALUES ($1, $2, $3, $4)', [cid, t, sealed, s.id]);
  await log(s.id, id ? 'client saved' : 'client made', true, t, ip);
  return view(s);
}

// A CLIENT MANAGER: archives a client (its title then shows on no Mission, and nothing is deleted) or brings it
// back.
export async function archive(s, { id, archived }, ip) {
  need(s, 'clients_manage');
  await live();
  const r = await q('UPDATE clients SET archived = $2, changed = now() WHERE id = $1 RETURNING title', [
    String(id || ''),
    archived ? new Date() : null,
  ]);
  if (!r.length) throw fail(404, 'No client by that id.');
  await log(s.id, archived ? 'client archived' : 'client brought back', true, r[0].title, ip);
  return view(s);
}

// A CLIENT MANAGER: gives a Mission to one client, or to none.
export async function missionClient(s, { mission, client }, ip) {
  need(s, 'clients_manage');
  await live();
  const c = client ? await q('SELECT id, title FROM clients WHERE id = $1 AND archived IS NULL', [String(client)]) : [];
  if (client && !c.length) throw fail(404, 'No client by that id.');
  const r = await q('UPDATE missions SET client = $2 WHERE id = $1 RETURNING name', [
    String(mission || ''),
    c.length ? c[0].id : null,
  ]);
  if (!r.length) throw fail(404, 'No Mission by that id.');
  await log(s.id, 'mission client set', true, r[0].name + ': ' + (c.length ? c[0].title : 'no client'), ip);
  return view(s);
}

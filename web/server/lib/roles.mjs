// roles.mjs - who may do what in the Admin suite. Six roles (Owner, Admin, Mission lead, Power user, Viewer, Client),
// each with a default set of switches (PERMS); the Owner, and an Admin for the four roles below Admin, can turn a
// switch on or off for a role. The account switches (LOCKED: people, invites and removals, roles, the audit log,
// everyone's devices) can never be turned on for a Mission lead, Power user, Viewer or Client. The Owner always has
// every switch. Every check runs here, on the server, for every request.
// Flow: server start -> load reads role_switches once; routes and libs call need(s, perm) or can(s, perm); switchSet
// writes one row and reloads.
// Works with: lib/db.mjs (role_switches), lib/auth.mjs, lib/link.mjs, lib/missions.mjs, lib/routes.mjs,
// docs/WEB-EDITION.md.
import { q } from './db.mjs';
import { log } from './audit.mjs';

// The roles, highest first, with the words people see.
export const ROLES = {
  owner: 'Owner',
  admin: 'Admin',
  lead: 'Mission lead',
  power: 'Power user',
  viewer: 'Viewer',
  client: 'Client',
};
// The roles an account can be given (there is exactly one Owner, made once at setup).
export const GIVEN = ['admin', 'lead', 'power', 'viewer', 'client'];
// Every switch, with the words people see. Switches for parts not built yet join as those parts ship.
export const PERMS = {
  people_view: 'See people and the inventory',
  people_manage: 'Invite and remove people',
  roles_manage: 'Change roles and switches',
  audit_view: 'Read the audit log',
  devices_all: "Manage everyone's devices",
  devices_own: 'Link own devices',
  jobs_own: 'Run and approve jobs on own devices',
  missions_make: 'Make and archive Missions',
  missions_members: 'Add or remove people and devices on own Missions',
  work_edit: "Add and move work on own Missions (who's on what)",
  brief_edit: 'Edit Mission briefs and answer suggestions',
  chat_use: 'Use team chat',
  chat_review: 'Review reported chat messages',
  story_edit: 'Write and edit stories (Requirements)',
  story_decide: 'Rank the backlog, plan sprints, park or rule out stories, release',
  uat_test: 'Test in UAT and leave feedback',
  desk_file: 'File Help desk tickets on own Missions',
  desk_triage: 'Triage Help desk tickets on own Missions (assign, status, turn into a story)',
  portfolio_view: 'See the Portfolio Dashboard (own Missions; every Mission for the Owner and Admins)',
  ai_view: 'See AI connections and use (own Missions and PCs; everything for the Owner and Admins)',
  clients_manage: 'See and manage clients and their flex fields',
};
// Account management: never on for these roles, whatever a switch says.
export const LOCKED = [
  'people_view',
  'people_manage',
  'roles_manage',
  'audit_view',
  'devices_all',
  'chat_review',
  'clients_manage',
];
const BELOW = ['lead', 'power', 'viewer', 'client'];
// Each role's switches before anyone changes them.
export const DEFAULTS = {
  admin: Object.keys(PERMS),
  lead: [
    'devices_own',
    'jobs_own',
    'missions_members',
    'work_edit',
    'brief_edit',
    'chat_use',
    'story_edit',
    'story_decide',
    'uat_test',
    'desk_file',
    'desk_triage',
    'ai_view',
  ],
  power: ['devices_own', 'jobs_own', 'work_edit', 'chat_use', 'story_edit', 'uat_test', 'desk_file'],
  viewer: ['chat_use', 'uat_test', 'desk_file'],
  client: ['chat_use', 'uat_test', 'desk_file'],
};

let changed = new Map(); // "role:perm" -> true or false, from role_switches

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// Reads the changed switches from the database (server start, and after every change).
export async function load() {
  const m = new Map();
  for (const r of await q('SELECT role, perm, on_ FROM role_switches')) m.set(r.role + ':' + r.perm, r.on_);
  changed = m;
}

// True when a role has a switch on: the Owner always; a locked switch never for the roles below Admin.
export function roleCan(role, perm) {
  if (!Object.hasOwn(PERMS, perm)) return false;
  if (role === 'owner') return true;
  if (!Object.hasOwn(DEFAULTS, role)) return false;
  if (BELOW.includes(role) && LOCKED.includes(perm)) return false;
  const k = role + ':' + perm;
  return changed.has(k) ? changed.get(k) : DEFAULTS[role].includes(perm);
}

// True when the signed-in person may do it.
export function can(s, perm) {
  return !!s && roleCan(s.role, perm);
}

// Throws a 403 with a plain sentence unless the signed-in person may do it.
export function need(s, perm) {
  if (!can(s, perm)) throw fail(403, 'Your role does not allow this: ' + PERMS[perm] + '.');
}

// Every role's switches, for the People page: on or off, locked or not, changeable by this person or not.
export function table(s) {
  return {
    roles: Object.entries(ROLES).map(([id, label]) => ({ id, label })),
    perms: Object.entries(PERMS).map(([id, label]) => ({ id, label, account: LOCKED.includes(id) })),
    grid: Object.keys(ROLES).map((role) => ({
      role,
      perms: Object.keys(PERMS).map((perm) => ({
        perm,
        on: roleCan(role, perm),
        locked: role === 'owner' || (BELOW.includes(role) && LOCKED.includes(perm)),
        mine: mayEdit(s, role),
      })),
    })),
  };
}

// True when this person may change switches for that role: the Owner for every role but Owner, an Admin for the four
// roles below Admin.
function mayEdit(s, role) {
  if (!can(s, 'roles_manage') || role === 'owner') return false;
  return s.role === 'owner' || BELOW.includes(role);
}

// True when this person may give that role, or change or remove someone who has it: the Owner for every role but
// Owner, an Admin for the four below Admin.
export function mayHandle(s, role) {
  return mayEdit(s, role);
}

// Turns one switch on or off for one role, with a fresh 2FA Auth Code; the role's people are signed out by the caller.
export async function switchSet(s, { role, perm, on, code }, ip) {
  need(s, 'roles_manage');
  if (!Object.hasOwn(ROLES, String(role)) || !Object.hasOwn(PERMS, String(perm)))
    throw fail(400, 'No such role or switch.');
  if (!mayEdit(s, role))
    throw fail(
      403,
      role === 'owner' ? 'The Owner always has every switch.' : 'Only the Owner changes switches for Admins.',
    );
  if (on && BELOW.includes(role) && LOCKED.includes(perm))
    throw fail(400, 'Account management stays off for ' + ROLES[role] + 's.');
  s.vault.stepUp(String(code || ''), 'web_switch_set');
  await q(
    'INSERT INTO role_switches (role, perm, on_, set_by) VALUES ($1, $2, $3, $4) ON CONFLICT (role, perm) DO UPDATE SET on_ = $3, set_by = $4, set_at = now()',
    [role, perm, !!on, s.id],
  );
  await load();
  await log(s.id, 'switch ' + (on ? 'on' : 'off'), true, ROLES[role] + ': ' + PERMS[perm], ip);
  return table(s);
}

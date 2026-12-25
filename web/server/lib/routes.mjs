// routes.mjs - every address the web edition answers. /api/... is the only door to the core: sign-in, setup and
// invites, and /api/invoke/<command>, which takes a command from a fixed list (COMMANDS) and a small JSON body, never
// a path, program or flag. Every change needs a session, its CSRF token in X-CSRF-Token and the site's own Origin.
// Everything else is a file from web/public/ or the app's ui/ folder, read only, no listing. ADMIN ONLY (the default,
// DREAMSUITE_MODE=admin): the site is the Admin suite: "/" opens its Home, only the Admin's commands (ADMIN) answer,
// and from ui/ only the pictures, fonts, voice clips and scripts its pages share with the app (SHARED); the desktop
// app's screens are not served at all. FULL (DREAMSUITE_MODE=full, early access) also serves those screens.
// Flow: server.mjs hands each request to handle(); API routes call auth.mjs and the core; files go through serveFile().
// Works with: lib/auth.mjs, lib/core.mjs, lib/http.mjs, lib/audit.mjs, lib/link.mjs (devices), lib/missions.mjs,
// lib/work.mjs (who is on what, Mission briefs), lib/roles.mjs, lib/agile.mjs and lib/stories.mjs (Requirements),
// lib/helpdesk.mjs and lib/bell.mjs (Help desk, the bell, Flight Deck), lib/honors.mjs (Crew Honors), lib/review.mjs
// (AI review), lib/portfolio.mjs (Portfolio Dashboard), lib/ai.mjs (AI connections), lib/clients.mjs (Clients),
// web/public/bridge.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as http from './http.mjs';
import * as auth from './auth.mjs';
import { get as core } from './core.mjs';
import { recent } from './audit.mjs';
import * as link from './link.mjs';
import * as roles from './roles.mjs';
import * as missions from './missions.mjs';
import * as work from './work.mjs';
import * as health from './health.mjs';
import * as securityOfficer from './security-officer.mjs';
import * as oversight from './oversight.mjs';
import * as toolsets from './toolsets.mjs';
import * as life from './lifecycle.mjs';
import * as recovery from './recovery.mjs';
import * as art from './art.mjs';
import * as phone from './phone.mjs';
import * as policy from './policy.mjs';
import * as remoteWork from './remote-work.mjs';
import * as contracts from './contracts.mjs';
import * as intake from './intake.mjs';
import { learning } from './learning.mjs';
import * as prototypes from './prototypes.mjs';
import * as rhe from './rhe.mjs';
import * as rules from './rules.mjs';
import * as chat from './chat.mjs';
import * as agile from './agile.mjs';
import { serveLab } from './lab.mjs';
import * as stories from './stories.mjs';
import * as helpdesk from './helpdesk.mjs';
import * as bell from './bell.mjs';
import * as validation from './validation.mjs';
import * as portfolio from './portfolio.mjs';
import * as ai from './ai.mjs';
import * as s508 from './s508.mjs';
import * as clients from './clients.mjs';
import { lobby } from './lobby.mjs';
import * as honors from './honors.mjs';
import * as review from './review.mjs';

// The folders files are served from, their types, and the largest file served.
const HERE = path.dirname(fileURLToPath(import.meta.url));
// The largest request body a screenshot upload may send: a 3 MB picture as base64 with room for the JSON around it.
const IMAGE_BODY = 4.5 * 1024 * 1024;
const ROOT = path.resolve(HERE, '..', '..', '..');
const UI = path.join(ROOT, 'ui');
const PUB = path.join(ROOT, 'web', 'public');
const KIT = path.join(ROOT, 'kit');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};
const MAX_FILE = 64 * 1024 * 1024;

// The commands a signed-in page may call, each with what it needs. The web edition grows this list phase by phase
// (docs/WEB-EDITION.md, "What works today"); a command not here answers "not in the web edition yet".
const COMMANDS = {
  // The app's version, the kit's, and where its Missions live (the server's own workspace folder).
  app_info: async () => {
    let kit;
    try {
      kit = core().kitSource(KIT);
    } catch {
      kit = null;
    }
    return {
      app_version: core().coreVersion(),
      app_commit: 'web',
      kit_version: kit && kit.version,
      kit_commit: kit && kit.commit,
      workspace: 'server',
      workspace_chosen: true,
      optional_asked: true,
      optional: [],
      vr_asked: true,
      edition: 'web',
    };
  },
  // The signed-in person's vault: open while signed in; key names only.
  vault_status: async (c, s) => s.vault.status(),
  // Closing the vault on the web is signing out.
  vault_close: async (c, s, a, ctx) => {
    await auth.signOut(ctx.sid);
    http.cookie(ctx.res, c, '');
    return null;
  },
  // Saves or replaces one key in the person's own vault, with a fresh code.
  vault_set: async (c, s, a) => {
    s.vault.set(String(a.name || ''), String(a.value || ''), String(a.code || ''));
    return s.vault.status();
  },
  // Removes one key from the person's own vault, with a fresh code.
  vault_remove: async (c, s, a) => {
    s.vault.remove(String(a.name || ''), String(a.code || ''));
    return s.vault.status();
  },
  // The Missions in the server's workspace.
  missions_list: async (c) => {
    fs.mkdirSync(c.workspace, { recursive: true, mode: 0o700 });
    return core().missionsList(c.workspace, null);
  },
  // The web screen lock is the session's own 30-minute limit, so there is no separate lock to set.
  lock_status: async () => ({ set: false, locked: false, kind: 'none' }),
  // Who is signed in, the server's edition, mode and version.
  // Who is signed in, their role and switches (the pages show only what the role allows; the server checks again).
  web_whoami: async (c, s) => ({
    id: s.id,
    name: s.name,
    role: s.role,
    role_label: roles.ROLES[s.role] || s.role,
    perms: Object.keys(roles.PERMS).filter((p) => roles.can(s, p)),
    edition: 'web',
    mode: c.mode,
    version: link.adminVersion(),
    agile: await agile.on(),
    clients: await clients.on(),
  }),
  // The Owner or an Admin makes an invite link for one role (fresh code).
  web_invite: async (c, s, a, ctx) => auth.inviteMake(c, s, a, ctx.ip),
  // Several devices, one Admin (lib/link.mjs): each person with devices_own pairs, lists, renames and unlinks their own
  // devices and (jobs_own) asks them for jobs from the fixed list, each approved with that device's own 2FA Auth Code.
  web_pair_make: async (c, s, a, ctx) => link.pairMake(c, s, a.code, ctx.ip),
  web_devices: async (c, s) => link.devices(s),
  web_device_rename: async (c, s, a, ctx) => link.rename(s, a, ctx.ip),
  web_device_renew: async (c, s, a) => {
    await life.renew(s, a);
    return link.devices(s);
  },
  web_device_unlink: async (c, s, a, ctx) => link.unlink(s, a, ctx.ip),
  web_job_ask: async (c, s, a, ctx) => link.ask(s, a, ctx.ip),
  web_job_approve: async (c, s, a, ctx) => link.approve(s, a, ctx.ip),
  web_job_cancel: async (c, s, a, ctx) => link.cancel(s, a, ctx.ip),
  // Each person reads every job of the last 30 days on their own devices (the Jobs and deploys page).
  web_jobs: async (c, s) => link.history(s),
  // Rules of Behavior (lib/rules.mjs): everyone reads and accepts the current version before anything else; the Owner
  // changes the text with a fresh code and sees who has accepted.
  web_rules: async (c, s) => rules.view(s),
  web_rules_accept: async (c, s, a, ctx) => rules.accept(s, a, ctx.ip),
  web_rules_set: async (c, s, a, ctx) => rules.set(s, a, ctx.ip),
  web_rules_accepts: async (c, s) => rules.accepts(s),
  // Team chat (lib/chat.mjs): direct, group and Mission chats, text only, guarded, sealed and gone after 7 days.
  web_chats: async (c, s) => chat.list(s),
  web_chat_unread: async (c, s) => chat.unread(s),
  web_chat_open: async (c, s, a) => chat.read(s, a),
  web_chat_send: async (c, s, a, ctx) => chat.send(s, a, ctx.ip),
  web_chat_people: async (c, s) => chat.people(s),
  web_chat_direct: async (c, s, a, ctx) => chat.direct(s, a, ctx.ip),
  web_chat_group: async (c, s, a, ctx) => chat.group(s, a, ctx.ip),
  web_chat_leave: async (c, s, a, ctx) => chat.leave(s, a, ctx.ip),
  web_chat_report: async (c, s, a, ctx) => chat.report(s, a, ctx.ip),
  web_chat_reports: async (c, s) => chat.reports(s),
  web_chat_review: async (c, s, a, ctx) => chat.review(s, a, ctx.ip),
  // Memory Guard's Server health chart (lib/health.mjs): the Owner and Admins only (audit_view), as it shows the
  // server's own memory.
  web_health: async (c, s) => {
    roles.need(s, 'audit_view');
    return health.view();
  },
  // The Owner and Admins unlink anyone's device (devices_all).
  web_rollout: async (c, s, a, ctx) => link.rollout(s, a, ctx.ip),
  web_device_unlink_any: async (c, s, a, ctx) => link.unlinkAny(s, a, ctx.ip),
  // People (lib/auth.mjs, lib/roles.mjs): the Owner and Admins list everyone, remove someone or let them back in,
  // change roles, cancel open invites, read and change the role switches, and read the inventory.
  web_people: async (c, s) => auth.people(s),
  web_person_set: async (c, s, a, ctx) => auth.personSet(s, a, ctx.ip),
  web_role_set: async (c, s, a, ctx) => auth.roleSet(s, a, ctx.ip),
  web_invites_cancel: async (c, s, a, ctx) => auth.invitesCancel(s, a, ctx.ip),
  web_switches: async (c, s) => {
    roles.need(s, 'people_view');
    return roles.table(s);
  },
  web_switch_set: async (c, s, a, ctx) => {
    const t = await roles.switchSet(s, a, ctx.ip);
    await auth.endRole(String(a.role), 'switches changed');
    return t;
  },
  web_inventory: async (c, s) => missions.inventory(s),
  // Missions (lib/missions.mjs): the team's record of each project, its people and its devices.
  web_technology: async (c, s, a, ctx) => rhe.technology(s, a, ctx.ip),
  web_officer: async (c, s, a) => securityOfficer.invoke(s, a, c.data),
  web_oversight: async (c, s, a, ctx) => oversight.overview(s, a, ctx.ip),
  web_toolsets: async (c, s, a, ctx) => toolsets.manage(s, a, ctx.ip, link.adminVersion()),
  web_learning: async (c, s, a) => learning(s, a),
  web_prototypes: async (c, s, a, ctx) => prototypes.manage(s, a, ctx.ip),
  web_lost_phone: async (c, s, a, ctx) => {
    const result = await recovery.contain(s, a);
    return { ...result, sessions: await auth.closeOthers(s, ctx.sid) };
  },
  web_lesson_receipt: async (c, s, a) => recovery.lessonStatus(s, a),
  web_art: async (c, s, a) => art.manage(s, a),
  web_phone: async (c, s, a) => phone.manage(s, a),
  web_policy: async (c, s, a) => policy.manage(s, a, c.data),
  web_remote_work: async (c, s, a, ctx) => {
    await remoteWork.decide(s, a, ctx.ip);
    return link.devices(s);
  },
  web_contracts: async (c, s, a, ctx) => contracts.manage(s, a, ctx.ip),
  web_intake: async (c, s, a, ctx) => intake.manage(s, a, ctx.ip),
  web_rhe_view: async (c, s, a) => rhe.view(s, a),
  web_rhe_propose: async (c, s, a, ctx) => rhe.propose(s, a, ctx.ip),
  web_rhe_decide: async (c, s, a, ctx) => rhe.decide(s, a, ctx.ip),
  web_missions: async (c, s) => missions.list(s),
  web_mission_make: async (c, s, a, ctx) => missions.make(s, a, ctx.ip),
  web_mission_set: async (c, s, a, ctx) => missions.set(s, a, ctx.ip),
  web_mission_delete: async (c, s, a, ctx) => missions.remove(s, a, ctx.ip),
  web_mission_person: async (c, s, a, ctx) => missions.person(s, a, ctx.ip),
  web_mission_device: async (c, s, a, ctx) => missions.device(s, a, ctx.ip),
  web_directory: async (c, s) => missions.directory(s),
  web_board: async (c, s, a) => work.board(s, a),
  web_work_make: async (c, s, a, ctx) => work.make(s, a, ctx.ip),
  web_work_set: async (c, s, a, ctx) => work.set(s, a, ctx.ip),
  web_handoff: async (c, s, a, ctx) => work.handoff(s, a, ctx.ip),
  web_handoff_answer: async (c, s, a, ctx) => work.answer(s, a, ctx.ip),
  web_my_work: async (c, s) => work.mine(s),
  web_report: async (c, s) => work.report(s),
  web_brief: async (c, s, a) => work.brief(s, a),
  web_brief_version: async (c, s, a) => work.briefVersion(s, a),
  web_brief_save: async (c, s, a, ctx) => work.briefSave(s, a, ctx.ip),
  web_brief_suggest: async (c, s, a, ctx) => work.briefSuggest(s, a, ctx.ip),
  web_brief_answer: async (c, s, a, ctx) => work.briefAnswer(s, a, ctx.ip),
  // Requirements (lib/agile.mjs, lib/stories.mjs): the Owner's system switch, each Mission's switch and team roles,
  // stories, sprints, UAT, release and export. Every command checks the Mission and the person's powers on it.
  web_agile: async (c, s) => agile.view(s),
  web_agile_set: async (c, s, a, ctx) => agile.set(s, a, ctx.ip),
  web_mission_agile: async (c, s, a, ctx) => agile.missionSet(s, a, ctx.ip),
  web_team_role: async (c, s, a, ctx) => agile.teamRole(s, a, ctx.ip),
  web_sprint_make: async (c, s, a, ctx) => agile.sprintMake(s, a, ctx.ip),
  web_sprint_set: async (c, s, a, ctx) => agile.sprintSet(s, a, ctx.ip),
  web_standup: async (c, s, a, ctx) => agile.standup(s, a, ctx.ip),
  web_reqs: async (c, s, a) => stories.view(s, a, c.lab),
  web_test_build: async (c, s, a, ctx) => stories.testBuild(c.lab, s, a, ctx.ip),
  web_story_make: async (c, s, a, ctx) => stories.make(s, a, ctx.ip),
  web_story_set: async (c, s, a, ctx) => stories.set(s, a, ctx.ip),
  web_story_move: async (c, s, a, ctx) => stories.move(s, a, ctx.ip),
  web_story_rank: async (c, s, a, ctx) => stories.rank(s, a, ctx.ip),
  web_story_get: async (c, s, a) => stories.get(s, a),
  web_story_note: async (c, s, a, ctx) => stories.note(s, a, ctx.ip),
  web_story_merge: async (c, s, a, ctx) => stories.merge(s, a, ctx.ip),
  web_uat_mark: async (c, s, a, ctx) => stories.uatMark(s, a, ctx.ip),
  web_reqs_release: async (c, s, a, ctx) => stories.release(s, a, ctx.ip),
  web_reqs_export: async (c, s, a, ctx) => stories.exportAll(s, a, ctx.ip),
  // Help desk (lib/helpdesk.mjs): tickets per Mission from its own team, triage, comments, screenshots (drawn again as
  // a fresh WebP), duplicates a person confirms, a ticket turned into a story by someone who decides; switchable.
  web_desk: async (c, s, a) => helpdesk.desk(s, a),
  web_desk_switch: async (c, s, a, ctx) => helpdesk.deskSwitch(s, a, ctx.ip),
  web_desk_area: async (c, s, a, ctx) => helpdesk.areaSet(s, a, ctx.ip),
  web_tickets: async (c, s, a) => helpdesk.list(s, a),
  web_ticket_file: async (c, s, a, ctx) => helpdesk.file(s, a, ctx.ip),
  web_ticket_get: async (c, s, a) => helpdesk.get(s, a),
  web_ticket_comment: async (c, s, a, ctx) => helpdesk.comment(s, a, ctx.ip),
  web_ticket_set: async (c, s, a, ctx) => helpdesk.set(s, a, ctx.ip),
  web_ticket_duplicate: async (c, s, a, ctx) => helpdesk.duplicate(s, a, ctx.ip),
  web_ticket_story: async (c, s, a, ctx) => helpdesk.toStory(s, a, ctx.ip),
  web_ticket_image: async (c, s, a, ctx) => {
    health.heavy();
    return helpdesk.image(s, a, ctx.ip);
  },
  // Crew Honors (lib/honors.mjs): each Mission's board, your own honors, the per-Mission switch.
  web_honors: async (c, s, a) => honors.board(s, a),
  web_honors_mine: async (c, s) => honors.mine(s),
  web_honors_switch: async (c, s, a, ctx) => honors.setSwitch(s, a, ctx.ip),
  // The AI review (lib/review.mjs): roll-up, asks for the team's agent on a linked PC, decisions, the switch.
  web_review: async (c, s, a) => review.view(s, a),
  web_review_ask: async (c, s, a, ctx) => review.ask(s, a, ctx.ip),
  web_review_decide: async (c, s, a, ctx) => review.decide(s, a, ctx.ip),
  web_review_switch: async (c, s, a, ctx) => review.setSwitch(s, a, ctx.ip),
  // The Portfolio Dashboard (lib/portfolio.mjs): every Mission this person may see, rolled up in plain words.
  web_portfolio_output: async (c, s, a, ctx) => validation.output(s, a, ctx.ip, portfolio.view),
  web_portfolio: async (c, s, a) => portfolio.view(s, a),
  // AI connections and use (lib/ai.mjs): what linked PCs report, rolled up for leaders.
  web_ai: async (c, s, a) => ai.view(s, a),
  // Section 508 reports (lib/s508.mjs): the runs linked PCs sent, each kept as sent and checked by its hash.
  web_s508_list: async (c, s) => s508.list(s),
  web_s508_report: async (c, s, a) => s508.report(s, a),
  web_s508_badge: async (c, s, a) => s508.badge(s, a),
  // Clients (lib/clients.mjs): the Owner's switch, flex fields, clients and each Mission's client.
  web_lobby: async (c, s, a, ctx) => lobby(s, a, ctx.ip),
  web_clients: async (c, s) => clients.view(s),
  web_clients_switch: async (c, s, a, ctx) => clients.setSwitch(s, a, ctx.ip),
  web_client_field: async (c, s, a, ctx) => clients.field(s, a, ctx.ip),
  web_client_save: async (c, s, a, ctx) => clients.save(s, a, ctx.ip),
  web_client_archive: async (c, s, a, ctx) => clients.archive(s, a, ctx.ip),
  web_mission_client: async (c, s, a, ctx) => clients.missionClient(s, a, ctx.ip),
  // The bell (lib/bell.mjs) and Flight Deck: each person's own notices and the counts that need them.
  web_bells: async (c, s) => bell.list(s),
  web_bell_unread: async (c, s) => bell.unread(s),
  web_bells_read: async (c, s, a) => bell.read(s, a),
  web_flight: async (c, s) => ({
    tickets: await helpdesk.counts(s),
    bell: await bell.unread(s),
    chat: await chat.unread(s),
    work: await work.mine(s),
    uat: await stories.toTest(s),
  }),
  // Each person's own account: recovery codes left, new recovery codes, a new passphrase, Sign out everywhere.
  web_account: async (c, s) => auth.account(s),
  web_recovery_new: async (c, s, a, ctx) => auth.recoveryNew(s, a, ctx.ip),
  web_pass_change: async (c, s, a, ctx) => auth.passChange(s, a, ctx.ip, ctx.sid),
  web_signout_all: async (c, s, a, ctx) => {
    await auth.signOutAll(s);
    http.cookie(ctx.res, c, '');
    return null;
  },
  // The Owner and Admins read the newest audit rows (audit_view).
  web_audit: async (c, s) => {
    roles.need(s, 'audit_view');
    return recent(200);
  },
};

// The commands the Admin suite answers in Admin only mode: devices, jobs, people and roles, Missions, the audit log.
// Nothing here reads or writes keys, files or Missions on the server.
export const ADMIN = [
  'web_whoami',
  'web_invite',
  'web_people',
  'web_person_set',
  'web_role_set',
  'web_invites_cancel',
  'web_switches',
  'web_switch_set',
  'web_inventory',
  'web_officer',
  'web_oversight',
  'web_toolsets',
  'web_lost_phone',
  'web_lesson_receipt',
  'web_art',
  'web_phone',
  'web_policy',
  'web_remote_work',
  'web_contracts',
  'web_intake',
  'web_prototypes',
  'web_learning',
  'web_rhe_view',
  'web_rhe_propose',
  'web_rhe_decide',
  'web_technology',
  'web_missions',
  'web_mission_make',
  'web_mission_set',
  'web_mission_delete',
  'web_mission_person',
  'web_mission_device',
  'web_directory',
  'web_board',
  'web_work_make',
  'web_work_set',
  'web_handoff',
  'web_handoff_answer',
  'web_my_work',
  'web_report',
  'web_brief',
  'web_brief_version',
  'web_brief_save',
  'web_brief_suggest',
  'web_brief_answer',
  'web_agile',
  'web_agile_set',
  'web_mission_agile',
  'web_team_role',
  'web_sprint_make',
  'web_sprint_set',
  'web_standup',
  'web_reqs',
  'web_story_make',
  'web_story_set',
  'web_story_move',
  'web_story_rank',
  'web_story_get',
  'web_story_note',
  'web_story_merge',
  'web_test_build',
  'web_uat_mark',
  'web_reqs_release',
  'web_reqs_export',
  'web_desk',
  'web_desk_switch',
  'web_desk_area',
  'web_tickets',
  'web_ticket_file',
  'web_ticket_get',
  'web_ticket_comment',
  'web_ticket_set',
  'web_ticket_duplicate',
  'web_ticket_story',
  'web_ticket_image',
  'web_honors',
  'web_honors_mine',
  'web_honors_switch',
  'web_review',
  'web_review_ask',
  'web_review_decide',
  'web_review_switch',
  'web_portfolio',
  'web_portfolio_output',
  'web_ai',
  'web_s508_list',
  'web_s508_report',
  'web_s508_badge',
  'web_lobby',
  'web_clients',
  'web_clients_switch',
  'web_client_field',
  'web_client_save',
  'web_client_archive',
  'web_mission_client',
  'web_bells',
  'web_bell_unread',
  'web_bells_read',
  'web_flight',
  'web_account',
  'web_recovery_new',
  'web_pass_change',
  'web_signout_all',
  'web_pair_make',
  'web_devices',
  'web_device_rename',
  'web_device_renew',
  'web_device_unlink',
  'web_rollout',
  'web_device_unlink_any',
  'web_job_ask',
  'web_job_approve',
  'web_job_cancel',
  'web_jobs',
  'web_audit',
  'web_health',
  'web_rules',
  'web_rules_accept',
  'web_rules_set',
  'web_rules_accepts',
  'web_chats',
  'web_chat_unread',
  'web_chat_open',
  'web_chat_send',
  'web_chat_people',
  'web_chat_direct',
  'web_chat_group',
  'web_chat_leave',
  'web_chat_report',
  'web_chat_reports',
  'web_chat_review',
];
for (const n of ADMIN) if (!Object.hasOwn(COMMANDS, n)) throw new Error('ADMIN names a missing command: ' + n);

// The names of the commands the site answers in a mode, for the page and the docs.
export function commandNames(mode) {
  return mode === 'full' ? Object.keys(COMMANDS) : ADMIN.slice();
}
export const COMMAND_NAMES = Object.keys(COMMANDS);

// What the Admin suite's pages share with the app from ui/ (Admin only mode serves nothing else from there): Samantha's
// pictures, voice clips and scripts, the robot, the fonts, the art, the help pack and Help's pictures of the screens
// (help/img/, made with sample data by tools/help-shots.mjs).
const SHARED_DIRS = ['sam/', 'bot/', 'voice/', 'avalon/', 'fonts/', 'help/img/'];
const SHARED_FILES = [
  'help-pack.js',
  'avatar.js',
  'robot.js',
  'narrate.js',
  'persona.js',
  'local-answers.js',
  'webtours.js',
  'samantha.css',
  'samantha.webp',
  'mark.svg',
  'admin-suite.svg',
  'art-night.webp',
  'art-aurora.webp',
  'art-dawn.webp',
];
// True when Admin only mode may serve this ui/ file (a path relative to ui/, forward slashes).
export function shared(sub) {
  return (
    SHARED_FILES.includes(sub) ||
    SHARED_DIRS.some((d) => sub.startsWith(d) && sub.length > d.length && !sub.slice(d.length).includes('/'))
  );
}

// Answers one request: the API first, then files.
export async function handle(req, res, config) {
  if (config.lab?.hosts.has(req.headers.host)) {
    try {
      return await serveLab(req, res, config.lab);
    } catch {
      res.writeHead(403);
      res.end();
      return;
    }
  }
  if (config.lab?.hosts.size && req.headers.host !== config.host) {
    res.writeHead(421);
    res.end();
    return;
  }
  http.headers(res, config);
  const url = new URL(req.url, config.origin);
  const p = url.pathname;
  const ip = http.addr(req, config);
  try {
    if (p.startsWith('/api/')) return await api(req, res, config, p, ip);
    if (req.method !== 'GET' && req.method !== 'HEAD') return http.json(res, 405, { error: 'not allowed' });
    if (p === '/healthz') return http.json(res, 200, { ok: true });
    if (config.mode !== 'full' && (p === '/' || p === '/index.html')) {
      // A visitor without a session goes straight to sign-in, so no page loads only to be sent away.
      const signedIn = await auth.session(config, http.readCookie(req, config), false);
      const to = signedIn ? '/web/home.html' : '/web/start.html';
      res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    return serveFile(req, res, p, config.mode);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error('[web] ' + (e.stack || e.message));
    return http.json(res, status, { error: status === 500 ? 'Something went wrong on the server.' : e.message });
  }
}

// The API: state, setup, invites, a lost authenticator, sign-in and -out, and the fixed command list.
async function api(req, res, config, p, ip) {
  // Linked devices are not browsers: no cookie, no Origin; pairing and the read-only update poll have separate checks.
  if (p.startsWith('/api/link/')) {
    if (req.method !== 'POST') return http.json(res, 405, { error: 'not allowed' });
    if (p === '/api/link/pair') {
      health.heavy();
      return http.json(res, 200, await link.pair(config, req, ip, auth.gate, auth.failed));
    }
    // Limited to the approved public version. Cannot run jobs or read the device record.
    if (p === '/api/link/tools') return http.json(res, 200, await link.exchangeTools(req));
    if (p === '/api/link/work-offer') return http.json(res, 200, await link.remoteOffer(req));
    if (p === '/api/link/work-contact')
      return http.json(res, 200, await remoteWork.contact(await http.body(req, 2048)));
    if (p === '/api/link/contracts') return http.json(res, 200, await link.contractRequest(req));
    if (p === '/api/link/intake') return http.json(res, 200, await link.intakeRequest(req));
    if (p === '/api/link/context') return http.json(res, 200, await link.context(req));
    if (p === '/api/link/policy') return http.json(res, 200, await link.policyCheck(req));
    if (p === '/api/link/away') return http.json(res, 200, await link.away(req));
    if (p === '/api/link/sync') return http.json(res, 200, await link.sync(req, ip));
    if (p === '/api/link/unlink') return http.json(res, 200, await link.unlinkSelf(req, ip));
    return http.json(res, 404, { error: 'not found' });
  }
  const sid = http.readCookie(req, config);
  // A page's background refresh (X-DS-Background: 1) does not count as the person being there, so an open tab never
  // keeps a quiet session, and its vault, open past 30 minutes.
  const s = await auth.session(config, sid, req.headers['x-ds-background'] !== '1');
  if (req.method === 'GET' && p === '/api/state') {
    return http.json(res, 200, {
      owner: !(await auth.needsOwner()),
      signedIn: !!s,
      name: s && s.name,
      role: s && s.role,
      csrf: s && s.csrf,
      mode: config.mode,
      version: link.adminVersion(),
      commands: commandNames(config.mode),
    });
  }
  // A Help desk screenshot: only ever the cleaned WebP, to someone signed in who has accepted the Rules and may see
  // that ticket; never cached.
  const img = /^\/api\/ticket-image\/(\d{1,18})$/.exec(p);
  if (img && req.method === 'GET') {
    if (!s) return http.json(res, 401, { error: 'Sign in first.' });
    try {
      await rules.gate(s, 'web_ticket_get');
      const bytes = await helpdesk.imageBytes(s, img[1]);
      res.writeHead(200, {
        'Content-Type': 'image/webp',
        'Content-Length': bytes.length,
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline',
      });
      res.end(bytes);
      return;
    } catch (e) {
      return http.json(res, e.rules ? 403 : 404, { error: 'not found' });
    }
  }
  if (req.method !== 'POST') return http.json(res, 405, { error: 'not allowed' });
  if (!http.sameOrigin(req, config))
    return http.json(res, 403, { error: 'This request did not come from the site itself.' });
  // Allow bounded media requests only for signed-in users.
  const b = await http.body(
    req,
    s && p === '/api/invoke/web_art'
      ? 280 * 1024
      : s &&
          (p === '/api/invoke/web_ticket_image' ||
            (p === '/api/invoke/web_lobby' && ['owner', 'admin', 'lead'].includes(s.role)))
        ? IMAGE_BODY
        : undefined,
  );
  const signedIn = (r) => {
    http.cookie(res, config, r.sid);
    return http.json(res, 200, { ok: true, name: r.s.name, role: r.s.role, csrf: r.s.csrf });
  };
  // Each of these opens an Argon2id vault (64 MiB): they wait while Memory Guard holds heavy work (lib/health.mjs).
  if (['/api/setup/start', '/api/invite/start', '/api/recover/start', '/api/enrol/confirm', '/api/signin'].includes(p))
    health.heavy();
  if (p === '/api/setup/start') return http.json(res, 200, await auth.setupStart(config, b, ip));
  if (p === '/api/invite/start') return http.json(res, 200, await auth.inviteStart(config, b, ip));
  if (p === '/api/recover/start') return http.json(res, 200, await auth.recoverStart(config, b, ip));
  if (p === '/api/enrol/confirm') return signedIn(await auth.confirm(config, b, ip));
  if (p === '/api/signin') return signedIn(await auth.signIn(config, b, ip));
  if (!s) return http.json(res, 401, { error: 'Sign in first.' });
  if (!sameToken(req.headers['x-csrf-token'], s.csrf))
    return http.json(res, 403, { error: 'This page is out of date. Reload it.' });
  if (p === '/api/signout') {
    await auth.signOut(sid);
    http.cookie(res, config, '');
    return http.json(res, 200, { ok: true });
  }
  const m = /^\/api\/invoke\/([a-z0-9_]{1,40})$/.exec(p);
  if (!m) return http.json(res, 404, { error: 'not found' });
  const fn = Object.hasOwn(COMMANDS, m[1]) ? COMMANDS[m[1]] : null;
  if (fn && config.mode !== 'full' && !ADMIN.includes(m[1]))
    return http.json(res, 404, { error: m[1] + ' runs on your PC, not in the web Admin.' });
  if (!fn)
    return http.json(res, config.mode === 'full' ? 501 : 404, {
      error:
        config.mode === 'full'
          ? m[1] + ' is not in the web edition yet.'
          : m[1] + ' runs on your PC, not in the web Admin.',
    });
  try {
    await rules.gate(s, m[1]);
    return http.json(res, 200, { value: (await fn(config, s, b, { req, res, sid, ip })) ?? null });
  } catch (e) {
    if (e.rules) return http.json(res, 403, { error: e.message, rules: true });
    // Validation messages from the native bridge are public. Driver diagnostics are private.
    if (e.status || e.code !== 'GenericFailure') throw e;
    return http.json(res, 400, { error: e.message });
  }
}

// Compares the CSRF header with the session's token in constant time.
function sameToken(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && cryptoEqual(x, y);
}
// Constant-time equality for two buffers of the same length.
function cryptoEqual(x, y) {
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

// Serves one file from web/public (under /web/) or ui/, refusing links, dot files and anything outside them; in Admin
// only mode, from ui/ only what the Admin's pages share with the app.
function serveFile(req, res, p, mode) {
  let rel;
  try {
    rel = decodeURIComponent(p);
  } catch {
    return http.json(res, 400, { error: 'bad address' });
  }
  if (rel.includes('\0') || rel.split('/').some((x) => x.startsWith('.')))
    return http.json(res, 404, { error: 'not found' });
  const base = rel.startsWith('/web/') ? PUB : UI;
  const sub = rel.startsWith('/web/') ? rel.slice(5) : rel === '/' ? 'index.html' : rel.slice(1);
  const file = path.resolve(base, sub);
  if (!file.startsWith(base + path.sep)) return http.json(res, 404, { error: 'not found' });
  if (base === UI && mode !== 'full' && !shared(path.relative(UI, file).split(path.sep).join('/')))
    return http.json(res, 404, { error: 'not found' });
  let st;
  try {
    st = fs.lstatSync(file);
  } catch {
    return http.json(res, 404, { error: 'not found' });
  }
  if (!st.isFile() || st.size > MAX_FILE) return http.json(res, 404, { error: 'not found' });
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type) return http.json(res, 404, { error: 'not found' });
  let bytes = fs.readFileSync(file);
  // The app's pages load the web bridge first, which stands in for the desktop window's command bridge.
  if (base === UI && /\.html$/.test(file))
    bytes = Buffer.from(bytes.toString('utf8').replace('<head>', '<head>\n  <script src="/web/bridge.js"></script>'));
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': bytes.length,
    'Cache-Control': /\.html$/.test(file) ? 'no-store' : 'no-cache',
  });
  res.end(req.method === 'HEAD' ? undefined : bytes);
}

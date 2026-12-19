// link.mjs - several devices, one Admin (docs/WEB-EDITION.md, "Several devices, one Admin"). A DreamSuite on a PC,
// laptop or Tower links to this web Admin by dialing OUT to it: nothing on the internet ever reaches into the PC. The
// person makes a one-use pairing code here (with a fresh 2FA Auth Code); the PC sends it back with its own public
// signing key, after its own 2FA Auth Code. From then on every call from that device is signed with its Ed25519 key,
// numbered (a number used once is refused) and time-limited (two minutes), so a copied call cannot be sent again.
// The web holds no keys and runs nothing: it can only ask a device for one job from a fixed list (push this branch,
// open a pull request, deploy to Render, send a test email). The person approves each job on their device with the 2FA
// Auth Code of THAT device's vault; the code is held in this process's memory only until the device collects it, never
// written to the database, and the device checks it against its own vault before it runs the job with its own key.
// Flow: routes.mjs sends /api/link/pair, /api/link/sync and /api/link/unlink here (no cookie, no Origin: devices are
// not browsers) and each person's commands (web_pair_make, web_devices, web_device_rename, web_device_unlink,
// web_job_ask, web_job_approve, web_job_cancel, web_jobs) through COMMANDS; a device's sync waits up to 20 seconds
// for a job. VERSIONS: each device says which DreamSuite it runs; the Admin compares it with its own version, shows
// same, behind or ahead, and hands no job to a device older than LINK_MIN (it is told to update first).
// Works with: lib/work.mjs (briefs and the branch a device reports), lib/db.mjs (devices, pairings, jobs),
// lib/audit.mjs, lib/routes.mjs, web/public/devices.js, src-tauri/src/link.rs (the device side; its test signs the same
// message this file checks).
import crypto from 'node:crypto';
import { q } from './db.mjs';
import { log } from './audit.mjs';
import { get as core } from './core.mjs';
import * as life from './lifecycle.mjs';
import { need } from './roles.mjs';
import * as toolsets from './toolsets.mjs';
import * as remoteWork from './remote-work.mjs';
import * as contracts from './contracts.mjs';
import * as intake from './intake.mjs';
import * as prototypes from './prototypes.mjs';
import * as oversight from './oversight.mjs';
import * as hosting from './hosting.mjs';
import * as rhe from './rhe.mjs';
import * as work from './work.mjs';
import { resolve as resolvePolicy, requireAllowed, decide } from './policy.mjs';
import { forAccount } from './waiting.mjs';
import * as review from './review.mjs';
import { fromAgent } from './stories.mjs';
import { gateFromDevice } from './portfolio.mjs';
import * as ai from './ai.mjs';
import * as s508 from './s508.mjs';

// The jobs a device may be asked for: the desktop app's own key actions (src-tauri/src/keyhand.rs), minus the ones
// only agents use. The device checks the name against its own list again.
export const ACTIONS = {
  push_branch: 'Push this branch to GitHub',
  open_pull_request: 'Open a pull request',
  deploy_render: 'Deploy to Render',
  send_test_email: 'Send a test email',
  deploy_azure: 'Deploy to Azure',
  deploy_aws: 'Deploy to AWS',
  pause_runner: 'Pause the idle runner',
  stop_runner: 'Stop runner now, interrupting active work',
  update_runner: 'Install the signed Runner Pack update',
  restart_runner: 'Start the stopped PC runner',
};
const PAIR_MS = 10 * 60 * 1000; // a pairing code lasts 10 minutes, one use
const SKEW_S = 120; // a signed call is good for two minutes either side
const WAIT_MS = 20 * 1000; // how long a sync may wait for a job
const ONLINE_MS = 45 * 1000; // a device that synced this recently shows as on
const CODE_MS = 90 * 1000; // an approval's 2FA Auth Code is held this long for the device
const JOB_HOURS = 24; // an asked job waits this long for approval
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// The oldest DreamSuite that may take jobs from this Admin: the first release with the link.
export const LINK_MIN = '1.1.0';

const codes = new Map(); // job id -> { code, until }: approvals waiting for their device, memory only
const waiters = new Map(); // device id -> Set of wake functions (a waiting sync)

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });
// SHA-256 as hex.
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// A version's three numbers (1.1.0 -> [1, 1, 0]), or null when it is not one.
export function vparts(v) {
  const m = /^(\d{1,4})\.(\d{1,4})\.(\d{1,6})$/.exec(String(v || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
// Compares two versions: -1, 0 or 1, or null when either is not a version.
export function vcmp(a, b) {
  const x = vparts(a);
  const y = vparts(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}
// This Admin's own version (the shared core's, which every release keeps equal to the app's).
export function adminVersion() {
  try {
    return String(core().coreVersion());
  } catch {
    return '';
  }
}
// How a device's version stands against this Admin: same, behind, ahead, old (too old for jobs) or unknown.
export function versionState(app, admin = adminVersion()) {
  if (!vparts(app)) return 'unknown';
  if (vcmp(app, LINK_MIN) < 0) return 'old';
  const c = vcmp(app, admin);
  return c === null ? 'unknown' : c === 0 ? 'same' : c < 0 ? 'behind' : 'ahead';
}

// A device's name as people see it: 1 to 40 letters, digits, spaces, dots, dashes or underscores.
export function deviceName(n) {
  const t = String(n || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/.test(t))
    throw fail(
      400,
      'A device name is 1 to 40 letters, digits, spaces, dots, dashes or underscores, like "Tower" or "Laptop".',
    );
  return t;
}

// A pairing code as typed: capitals and digits with the dash and spaces taken out.
const pairKey = (c) =>
  String(c || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

// The message a device signs for one call: fixed lines, so no field can run into the next.
export function signedText(method, path, device, seq, at, bodyHash) {
  return ['dreamsuite-link/1', method, path, device, String(seq), String(at), bodyHash].join('\n');
}
// The message a device signs when it pairs: the code, its name and this Admin's own address.
export function pairText(code, name, origin) {
  return ['dreamsuite-pair/1', pairKey(code), name, origin].join('\n');
}

// A public key from its 32 raw bytes (base64url), or an error.
function publicKey(b64) {
  const raw = Buffer.from(String(b64 || ''), 'base64url');
  if (raw.length !== 32) throw fail(400, 'That is not a device key.');
  return crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' });
}
// True when sig (base64url, 64 bytes) is the key's Ed25519 signature of text.
function verify(key, text, sig) {
  const s = Buffer.from(String(sig || ''), 'base64url');
  if (s.length !== 64) return false;
  try {
    return crypto.verify(null, Buffer.from(text, 'utf8'), key, s);
  } catch {
    return false;
  }
}

// Reads a request body of at most 64 KB as bytes and JSON together (the bytes are hashed for the signature).
function raw(req, cap = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > cap) {
        reject(fail(413, 'too large'));
        req.pause();
        req.removeAllListeners('data');
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const bytes = Buffer.concat(chunks);
      try {
        const v = JSON.parse(bytes.toString('utf8') || '{}');
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('x');
        resolve({ bytes, v });
      } catch {
        reject(fail(400, 'not JSON'));
      }
    });
    req.on('error', reject);
  });
}

// The ML-DSA-65 public key's size in raw bytes (FIPS 204), checked before the add-on is asked.
const PQ_KEY_BYTES = 1952;
// True when pq (base64url) is a well-formed ML-DSA-65 public key.
function pqKeyOk(pq) {
  return /^[A-Za-z0-9_-]+$/.test(String(pq || '')) && Buffer.from(String(pq), 'base64url').length === PQ_KEY_BYTES;
}
// True when sig is pq's ML-DSA-65 signature of text, checked by the core add-on (AWS-LC, the same code as the PC).
function pqVerify(pq, text, sig) {
  if (!pqKeyOk(pq) || !/^[A-Za-z0-9_-]+$/.test(String(sig || ''))) return false;
  try {
    return core().pqVerify(String(pq), text, String(sig));
  } catch {
    return false;
  }
}

// EACH PERSON (devices_own): makes a pairing code with a fresh 2FA Auth Code: 8 characters, 10 minutes, one use.
export async function pairMake(config, s, code, ip) {
  need(s, 'devices_own');
  await requireAllowed(q, s.id, 'pairing');
  s.vault.stepUp(String(code || ''), 'web_pair_make');
  // Each character drawn evenly from the 31 (randomInt has no modulo bias).
  const c = Array.from({ length: 8 }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('');
  await q('INSERT INTO pairings (code_hash, made_by, expires) VALUES ($1, $2, now() + make_interval(secs => $3))', [
    sha(c),
    s.id,
    PAIR_MS / 1000,
  ]);
  await log(s.id, 'pairing code made', true, '', ip);
  return { code: c.slice(0, 4) + '-' + c.slice(4), minutes: PAIR_MS / 60000, address: config.origin };
}

// DEVICE: pairs with a live code, its name and its public key, signed by that key (it proves it holds the secret half).
export async function pair(config, req, ip, gate, failed) {
  await gate('ip:' + ip);
  const { v } = await raw(req);
  const name = deviceName(v.name);
  const key = publicKey(v.pubkey);
  const text = pairText(v.code, name, config.origin);
  // Hybrid: a device that offers a post-quantum key must sign with it too; both signatures must hold.
  const pq = v.pqkey == null ? null : String(v.pqkey);
  if (!verify(key, text, v.sig) || (pq !== null && !pqVerify(pq, text, v.pqsig))) {
    await failed('ip:' + ip);
    throw fail(401, 'That pairing was not signed by the device.');
  }
  const used = await q(
    'UPDATE pairings SET used = now() WHERE code_hash = $1 AND used IS NULL AND expires > now() RETURNING made_by',
    [sha(pairKey(v.code))],
  );
  if (!used.length) {
    await failed('ip:' + ip);
    await log('', 'device pairing', false, 'bad or used code', ip);
    throw fail(410, 'That pairing code was already used or has run out. Make a new one on the Devices page.');
  }
  const id = crypto.randomBytes(12).toString('hex');
  try {
    await requireAllowed(q, used[0].made_by, 'pairing');
    await q('INSERT INTO devices (id, account, name, pubkey, pqkey) VALUES ($1, $2, $3, $4, $5)', [
      id,
      used[0].made_by,
      name,
      String(v.pubkey),
      pq,
    ]);
  } catch (e) {
    throw fail(
      409,
      /duplicate key/.test(e.message) ? 'This device is already linked. Unlink it first, then pair again.' : e.message,
    );
  }
  await q('UPDATE pairings SET device = $2 WHERE code_hash = $1', [sha(pairKey(v.code)), id]);
  await log(used[0].made_by, 'device linked', true, name, ip);
  return { device: id, name, address: config.origin };
}

// Checks a device's signed call: the device is linked, the time is within two minutes, the signature matches, and
// the number is higher than any before (taken in the same statement, so two copies cannot both pass).
async function signed(req, bytes) {
  const id = String(req.headers['x-ds-device'] || '');
  const seq = String(req.headers['x-ds-seq'] || '');
  const at = String(req.headers['x-ds-at'] || '');
  if (!/^[0-9a-f]{24}$/.test(id) || !/^[0-9]{1,18}$/.test(seq) || !/^[0-9]{1,12}$/.test(at))
    throw fail(401, 'not signed');
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(at)) > SKEW_S)
    throw fail(401, 'The device clock is more than two minutes off. Set its time automatically.');
  const r = await q('SELECT pubkey, pqkey, name, account FROM devices WHERE id = $1 AND unlinked IS NULL', [id]);
  if (!r.length) throw fail(401, 'This device is not linked to this Admin.');
  const path = new URL(req.url, 'http://x').pathname;
  const text = signedText(req.method, path, id, seq, at, sha(bytes));
  if (!verify(publicKey(r[0].pubkey), text, req.headers['x-ds-sig'])) throw fail(401, 'not signed');
  // The post-quantum half. A device with a key on file must sign with it, every call (no way back to Ed25519
  // alone). A device linked before 1.9 offers its key once, inside a call its Ed25519 key also signed; it is kept
  // only if its own signature on that call holds, and only while none is on file (one statement, so two cannot race).
  const offered = req.headers['x-ds-pq-key'] == null ? null : String(req.headers['x-ds-pq-key']);
  if (r[0].pqkey && offered !== null && offered !== r[0].pqkey) throw fail(401, 'not signed');
  const pq = r[0].pqkey || offered;
  if (r[0].pqkey || offered !== null) {
    if (!pqVerify(pq, text, req.headers['x-ds-sig-pq'])) throw fail(401, 'not signed');
  }
  const took = await q(
    `UPDATE devices SET seq = $2, pqkey = COALESCE(pqkey, $3) WHERE id = $1 AND unlinked IS NULL AND ${life.activeLink} AND seq < $2 AND (pqkey IS NULL OR pqkey = $4) RETURNING id`,
    [id, seq, r[0].pqkey ? null : offered, pq],
  );
  if (!took.length) throw fail(401, 'That call was already used. Check Devices for a paused link.');
  if (!r[0].pqkey && offered !== null) await log(r[0].account, 'device post-quantum key added', true, r[0].name, '');
  return { id, name: r[0].name, account: r[0].account, hybrid: !!pq };
}

// What a device may say about itself: known fields only, short text, at most 50 Mission names.
function cleanInfo(i) {
  const t = (x, n) => String(x == null ? '' : x).slice(0, n);
  const o = i && typeof i === 'object' ? i : {};
  return {
    app: t(o.app, 20),
    os: t(o.os, 20),
    mission: t(o.mission, 80),
    busy: t(o.busy, 120),
    missions: Array.isArray(o.missions) ? o.missions.slice(0, 50).map((m) => t(m, 80)) : [],
    vault: !!o.vault,
    locked: !!o.locked,
    work: cleanWork(o.work),
  };
}

// What a device says about the branch open in its current Mission (1.4.0, who's on what): the branch name, how many
// commits are not on GitHub, whether the branch is on GitHub. Never code, file names or commit text.
function cleanWork(w) {
  if (!w || typeof w !== 'object') return null;
  const b = String(w.branch == null ? '' : w.branch).slice(0, 120);
  return {
    branch: /^[A-Za-z0-9._/-]*$/.test(b) ? b : '',
    ahead: Math.max(0, Math.min(100000, Math.floor(Number(w.ahead) || 0))),
    pushed: !!w.pushed,
  };
}

// The approved jobs ready for a device, marked sent in the database as they leave; their codes leave memory here.
function restartReady(row) {
  return (
    row?.rollout?.runnerAllowed === true &&
    ['stopped', 'paused'].includes(row.info?.runner) &&
    row.info?.app === adminVersion() &&
    row.seen &&
    Date.now() - new Date(row.seen).getTime() < ONLINE_MS
  );
}

// Each runner operation has a distinct set of safe source states.
function runnerReady(row, action) {
  if (action === 'restart_runner') return restartReady(row);
  if (
    !row?.info?.pack ||
    !row.rollout?.runnerManage ||
    !row.seen ||
    Date.now() - new Date(row.seen).getTime() >= ONLINE_MS
  )
    return false;
  const state = row.info.runner;
  if (action === 'update_runner')
    return ['paused', 'stopped'].includes(state) && vcmp(row.info.app, adminVersion()) === -1;
  if (action === 'pause_runner') return state === 'running';
  return action === 'stop_runner' && ['running', 'busy', 'paused'].includes(state);
}

// Evaluate production eligibility on the server again at dispatch time.
async function production(id, info, action) {
  if (!(await rhe.team())) return true;
  if (info?.app !== adminVersion() || !info.mission) return false;
  const packet = await rhe.snapshot(id, info.mission);
  if (!packet || packet.digest !== info.digest) return false;
  const active = JSON.parse(packet.body);
  return (
    hosting.authorized(active.servers, action) &&
    !!active.mission &&
    !!active.repoKey &&
    info.repoKey === active.repoKey &&
    !active.review.length &&
    !!info.head &&
    info.head === info.tested &&
    info.result === 'pass' &&
    !info.failed?.length
  );
}

// Deliver approved work only while the device is still eligible.
async function collect(device, app) {
  const out = [];
  if (versionState(app) === 'old') return out;
  const [pc] = await q('SELECT rollout,info,seen,account FROM devices WHERE id=$1 AND unlinked IS NULL', [device]);
  if (!pc || !decide((await resolvePolicy(pc.account)).rules, 'remote-jobs')) return out;
  const hold =
    pc.rollout?.managed &&
    (pc.info?.applied !== pc.rollout.revision ||
      app !== adminVersion() ||
      !pc.rollout.baseline ||
      pc.rollout.baseline !== pc.info?.shared);
  for (const r of await q("SELECT id, action FROM jobs WHERE device = $1 AND state = 'approved' ORDER BY id", [
    device,
  ])) {
    if (hold && r.action === 'push_branch') continue;
    const held = codes.get(String(r.id));
    codes.delete(String(r.id));
    if (r.action.startsWith('deploy_') && !(await production(device, pc.info, r.action))) {
      await q("UPDATE jobs SET state='waiting' WHERE id=$1 AND state='approved'", [r.id]);
      continue;
    }
    if (r.action.endsWith('_runner') && (!runnerReady(pc, r.action) || held?.stamp !== pc.rollout?.stamp)) {
      await q("UPDATE jobs SET state = 'cancelled', ended = now() WHERE id = $1 AND state = 'approved'", [r.id]);
      continue;
    }
    if (!held || Date.now() > held.until) {
      await q("UPDATE jobs SET state = 'waiting' WHERE id = $1 AND state = 'approved'", [r.id]);
      continue;
    }
    const s = await q(
      "UPDATE jobs SET state = 'sent', sent = now() WHERE id = $1 AND state = 'approved' RETURNING id",
      [r.id],
    );
    if (s.length) out.push({ id: String(r.id), action: r.action, title: ACTIONS[r.action], code: held.code });
  }
  return out;
}

// Wakes a device's waiting sync (a job was approved, or it was unlinked).
function wake(device) {
  const set = waiters.get(device);
  if (set) for (const f of set) f();
}

// DEVICE: one signed sync. Saves what the device says about itself and the results of jobs it ran, then hands over
// the jobs approved for it, waiting up to 20 seconds for one when it asks to wait.
export async function sync(req, ip) {
  // 384 KiB: room for one brief suggestion of 20,000 characters, three AI review answers of 8,000, three suggested
  // stories and one Section 508 report (s508.MAX_BYTES, escaped as a string), with the device's own details.
  const { bytes, v } = await raw(req, 384 * 1024);
  const d = await signed(req, bytes);
  const info = cleanInfo(v.info);
  const hash = typeof v.awayHash === 'string' && /^[a-f0-9]{64}$/.test(v.awayHash || '') ? v.awayHash : null;
  info.away = !!hash;
  info.pack = v.pack === true;
  info.digest = typeof v.digest === 'string' && /^[a-f0-9]{64}$/.test(v.digest) ? v.digest : '';
  const report = info.pack ? v : v.revisionReport || {};
  const hashField = (x, n) => (typeof x === 'string' && x.length === n && /^[a-f0-9]+$/.test(x) ? x : '');
  info.repoKey = hashField(report.repoKey, 64);
  info.selected = hashField(report.selected, 24);
  info.head = hashField(report.head, 40);
  info.tested = hashField(report.tested, 40);
  info.result = ['pass', 'fail', 'running'].includes(report.result) ? report.result : 'unknown';
  info.failed = Array.isArray(report.failed)
    ? report.failed.filter((s) => typeof s === 'string' && /^[a-z0-9_:.-]{1,40}$/i.test(s)).slice(0, 30)
    : [];
  if (info.pack) {
    const assigned = await q(
      'SELECT m.name,m.repo FROM missions m JOIN mission_devices md ON md.mission=m.id WHERE md.device=$1 AND m.archived IS NULL',
      [d.id],
    );
    const matches = assigned.filter((m) => rhe.repositoryKey(m.repo) && rhe.repositoryKey(m.repo) === info.repoKey);
    info.mission = matches.length === 1 ? matches[0].name : '';
  }
  info.runner = ['running', 'paused', 'busy', 'stopped', 'unavailable'].includes(v.runner) ? v.runner : 'unknown';
  info.applied = typeof v.applied === 'string' && /^[a-f0-9]{24}$/.test(v.applied) ? v.applied : '';
  info.shared = componentSet(v.shared);
  await q(
    "UPDATE devices SET rollout=COALESCE(rollout,'{}'::jsonb) || jsonb_build_object('stamp', COALESCE(rollout->>'stamp',$3::text)),away_hash=$2,away_until=now()+interval '24 hours' WHERE id=$1 AND unlinked IS NULL",
    [d.id, hash, crypto.randomBytes(32).toString('hex')],
  );
  await q('UPDATE devices SET info = $2, seen = now(), ip = $3 WHERE id = $1', [
    d.id,
    JSON.stringify(info),
    String(ip).slice(0, 64),
  ]);
  for (const r of Array.isArray(v.results) ? v.results.slice(0, 20) : []) {
    const done = await q(
      "UPDATE jobs SET state = $3, result = $4, ended = now() WHERE id = $1 AND device = $2 AND state = 'sent' RETURNING action",
      [
        String(r.job || '0').replace(/\D/g, '') || '0',
        d.id,
        r.ok ? 'done' : 'failed',
        String(r.text || '').slice(0, 2000),
      ],
    );
    if (done.length)
      await log(d.account, 'device job ' + (r.ok ? 'done' : 'failed'), !!r.ok, d.name + ': ' + done[0].action, ip);
  }
  // The open Mission's gate results (counts only), for the Portfolio Dashboard.
  if (v.info && typeof v.info === 'object') await gateFromDevice(d, info.mission, v.info.gate);
  // The PC's AI connection lights, events and requests (lib/ai.mjs): fixed words only.
  if (v.hosting && d.hybrid && info.app === adminVersion() && (await rhe.team()))
    await hosting.fromDevice(d, info, v.hosting, rhe.repositoryKey);
  if (v.ai && typeof v.ai === 'object') await ai.fromDevice(d, info.app, v.ai);
  // The open Mission's latest Section 508 run, sent once per run and tick count (lib/s508.mjs keeps it as sent).
  const s508Receipt = v.s508 && typeof v.s508 === 'object' ? await s508.fromDevice(d, info.mission, v.s508) : undefined;
  const said = (await work.fromDevice(d, v.suggestions, ip)).map((x) => ({ title: 'Brief suggestion', ...x }));
  // An agent's answers to AI review asks and its suggested stories, each checked like a person's, at most 3 a sync.
  for (const a of Array.isArray(v.reviews) ? v.reviews.slice(0, 3) : [])
    said.push({ title: 'AI review answer', ...(await review.answer(d, info.mission, a, ip)) });
  for (const a of Array.isArray(v.stories) ? v.stories.slice(0, 3) : [])
    said.push({ title: 'Suggested story', ...(await fromAgent(d, info.mission, a, ip)) });
  let jobs = await collect(d.id, info.app);
  if (!jobs.length && v.wait && versionState(info.app) !== 'old') {
    await new Promise((resolve) => {
      const set = waiters.get(d.id) || new Set();
      waiters.set(d.id, set);
      const done = () => {
        clearTimeout(t);
        set.delete(done);
        if (!set.size) waiters.delete(d.id);
        resolve();
      };
      const t = setTimeout(done, WAIT_MS);
      t.unref();
      set.add(done);
    });
    jobs = await collect(d.id, info.app);
  }
  const linked = (await q('SELECT 1 FROM devices WHERE id = $1 AND unlinked IS NULL', [d.id])).length > 0;
  // The open Mission's brief, its text only when the device does not hold that version yet.
  const brief = linked ? await work.briefFor(d, info.mission) : null;
  if (brief && brief.version && brief.version === String(v.brief_have || '')) brief.body = null;
  // What waits on the device's own person (counts and titles only), for the PC's pop-up.
  const waiting = linked ? await forAccount(d.account) : null;
  // AI review asks waiting for an agent on the device's open Mission (ticket text with personal data removed).
  const reviews = linked ? await review.asksFor(d, info.mission) : [];
  const [record] = await q('SELECT rollout FROM devices WHERE id=$1 AND unlinked IS NULL', [d.id]);
  const policy = record?.rollout;
  const managed = policy?.managed === true;
  const packet = await rhe.snapshot(d.id, info.mission);
  const current = info.app === adminVersion() && !!policy?.baseline && policy.baseline === info.shared;
  return {
    managed,
    s508Receipt,
    missionLimit: linked ? await intake.missionLimit() : null,
    prototypeStatus: linked && v.prototypeReport ? await prototypes.receive(d.id, v.prototypeReport) : null,
    memory: linked && info.app === adminVersion() ? await oversight.sync(d, v.memory) : null,
    expected: packet?.digest || '',
    runnerManage: policy?.runnerManage === true,
    runnerAllowed: policy?.runnerAllowed === true,
    revision: policy?.revision || '',
    stamp: policy?.stamp || '',
    current,
    linked,
    jobs,
    name: d.name,
    admin: adminVersion(),
    minimum: LINK_MIN,
    brief,
    said,
    waiting,
    crewPolicy: linked ? await resolvePolicy(d.account) : null,
    reviews,
  };
}

// DEVICE: unlinks itself (its owner pressed Unlink on the PC).
export async function unlinkSelf(req, ip) {
  const { bytes } = await raw(req);
  const d = await signed(req, bytes);
  await unlinkRow(d.id);
  await log(d.account, 'device unlinked', true, d.name + ' (from the device)', ip);
  return { ok: true };
}

// Marks a device unlinked and drops its waiting jobs.
async function unlinkRow(id) {
  await q('UPDATE devices SET unlinked = now() WHERE id = $1 AND unlinked IS NULL', [id]);
  for (const r of await q(
    "UPDATE jobs SET state = 'cancelled', ended = now() WHERE device = $1 AND state IN ('waiting', 'approved') RETURNING id",
    [id],
  ))
    codes.delete(String(r.id));
  wake(id);
}

// EACH PERSON (devices_own): their own linked devices with their light, what it says it is doing, and its jobs of the
// last day.
function deviceReport(r, admin, now) {
  return {
    selected: r.info?.selected || '',
    head: r.info?.head || '',
    tested: r.info?.tested || '',
    result: r.info?.result || 'unknown',
    failed: r.info?.failed || [],
    pack: r.info?.pack === true,
    runnerActions: Object.keys(ACTIONS).filter((a) => a.endsWith('_runner') && runnerReady(r, a)),
    runnerShared: !!r.info?.repoKey && r.info?.pack === true && r.rollout?.runnerShare === r.info.repoKey,
    runnerManage: r.rollout?.runnerManage === true,
    digest: r.info?.digest || '',
    runner: r.info?.runner || 'unknown',
    runnerAllowed: r.rollout?.runnerAllowed === true,
    restartReady: !!restartReady(r),
    baseline: r.rollout?.baseline || '',
    adminVersion: admin,
    policy: r.rollout?.managed === true,
    away: !!r.info?.away && new Date(r.away_until).getTime() > now,
    changed: !!r.rollout?.revision,
    confirmed: !!r.rollout?.revision && r.rollout.revision === r.info?.applied,
    installed: !!r.rollout?.target && r.rollout.target === r.info?.app,
    target: r.rollout?.expires > Date.now() ? r.rollout.target : '',
    shared: r.info?.shared || '',
    aligned: !!r.rollout?.baseline && r.rollout.baseline === r.info?.shared && r.info?.app === admin,
  };
}

// Keep each person's device view consistent with Admin inventory.
export async function devices(s) {
  need(s, 'devices_own');
  const idle = await life.settings();
  const remote = await remoteWork.inventory(q, s.id);
  await q("UPDATE jobs SET state = 'expired', ended = now() WHERE state = 'waiting' AND expires < now()");
  const rows = await q(
    'SELECT id, name, created, seen, paused, renewed, info, rollout, away_until, pqkey IS NOT NULL AS pq FROM devices WHERE account = $1 AND unlinked IS NULL ORDER BY created',
    [s.id],
  );
  const jobs = await q(
    "SELECT j.id, j.device, j.action, j.state, j.made, j.ended, j.result FROM jobs j JOIN devices d ON d.id = j.device WHERE d.account = $1 AND d.unlinked IS NULL AND j.made > now() - interval '24 hours' ORDER BY j.id DESC LIMIT 100",
    [s.id],
  );
  const now = Date.now();
  const admin = adminVersion();
  return {
    actions: Object.entries(ACTIONS).map(([id, title]) => ({ id, title })),
    admin,
    minimum: LINK_MIN,
    archived: await q(
      'SELECT name,unlinked FROM devices WHERE account=$1 AND archived_idle ORDER BY unlinked DESC LIMIT 50',
      [s.id],
    ),
    devices: rows.map((r) => ({
      id: r.id,
      name: r.name,
      remote: remote.find((item) => item.device === r.id),
      inactivity: life.status(r, idle),
      linked: r.created,
      seen: r.seen,
      online: !!r.seen && now - new Date(r.seen).getTime() < ONLINE_MS,
      ...deviceReport(r, admin, now),
      info: { ...r.info, applied: undefined },
      pq: r.pq,
      version: (r.info && r.info.app) || '',
      vstate: versionState(r.info && r.info.app, admin),
      jobs: jobs
        .filter((j) => j.device === r.id)
        .map((j) => ({
          id: String(j.id),
          action: j.action,
          title: ACTIONS[j.action] || j.action,
          state: j.state,
          made: j.made,
          ended: j.ended,
          result: j.result,
        })),
    })),
  };
}

// The person's own linked device by id, or a 404.
async function mine(s, id) {
  const r = await q(
    'SELECT id, name, rollout, info, seen FROM devices WHERE id = $1 AND account = $2 AND unlinked IS NULL',
    [String(id || ''), s.id],
  );
  if (!r.length) throw fail(404, 'No linked device by that id.');
  return r[0];
}

// EACH PERSON (devices_own): renames one of their linked devices.
export async function rename(s, { id, name }, ip) {
  need(s, 'devices_own');
  const d = await mine(s, id);
  const n = deviceName(name);
  await q('UPDATE devices SET name = $2 WHERE id = $1', [d.id, n]);
  await log(s.id, 'device renamed', true, d.name + ' -> ' + n, ip);
  return devices(s);
}

// EACH PERSON (devices_own): unlinks one of their devices with a fresh 2FA Auth Code; it is refused from its next call
// on.
export async function unlink(s, { id, code }, ip) {
  need(s, 'devices_own');
  const d = await mine(s, id);
  s.vault.stepUp(String(code || ''), 'web_device_unlink');
  await unlinkRow(d.id);
  await log(s.id, 'device unlinked', true, d.name, ip);
  return devices(s);
}

// EACH PERSON (jobs_own): asks one of their devices for one job from the fixed list. It waits (24 hours at most) for
// their approval.
export async function ask(s, { id, action }, ip) {
  need(s, 'jobs_own');
  await requireAllowed(q, s.id, 'remote-jobs');
  const d = await mine(s, id);
  if (!(await q(`SELECT 1 FROM devices WHERE id=$1 AND unlinked IS NULL AND ${life.activeLink}`, [d.id])).length)
    throw fail(409, 'Renew this device first.');
  if (!Object.hasOwn(ACTIONS, String(action))) throw fail(400, 'That job is not on the list.');
  if (d.info?.pack && !action.endsWith('_runner')) throw fail(409, 'Runner Pack only accepts runner jobs.');
  if (action.startsWith('deploy_') && !(await production(d.id, d.info, action)))
    throw fail(409, 'Production held. Verify Mission assignment, rules and technology decisions.');
  if (action.endsWith('_runner') && !runnerReady(d, action))
    throw fail(409, 'Allow remote start in People and sync a stopped runner on this Admin version.');
  const open = await q(
    "SELECT count(*)::int AS n FROM jobs WHERE device = $1 AND state IN ('waiting', 'approved', 'sent')",
    [d.id],
  );
  if (open[0].n >= 10) throw fail(429, 'This device already has 10 jobs waiting. Finish or cancel some first.');
  await q(
    'INSERT INTO jobs (device, action, made_by, expires) VALUES ($1, $2, $3, now() + make_interval(hours => $4))',
    [d.id, action, s.id, JOB_HOURS],
  );
  await log(s.id, 'device job asked', true, d.name + ': ' + action, ip);
  return devices(s);
}

// EACH PERSON (jobs_own): approves a waiting job with the 2FA Auth Code of the DEVICE's vault. The device must be on:
// the code is short-lived, so it waits in memory only, for 90 seconds, and the device checks it against its own vault.
export async function approve(s, { job, code }, ip) {
  need(s, 'jobs_own');
  await requireAllowed(q, s.id, 'remote-jobs');
  const c = String(code || '').trim();
  if (!/^[0-9]{6}$/.test(c))
    throw fail(400, "Type the 6-digit 2FA Auth Code from that device's DreamSuite entry in your authenticator app.");
  const r = await q(
    "SELECT j.id, j.device, j.action, d.seen, d.name, d.info, d.rollout FROM jobs j JOIN devices d ON d.id = j.device WHERE j.id = $1 AND d.account = $2 AND d.unlinked IS NULL AND j.state = 'waiting' AND j.expires > now()",
    [String(job || '0').replace(/\D/g, '') || '0', s.id],
  );
  if (!r.length) throw fail(404, 'That job is not waiting any more.');
  if (r[0].action.endsWith('_runner') && !runnerReady(r[0], r[0].action))
    throw fail(409, 'Runner restart is unavailable. Refresh the device report.');
  const report = deviceReport(r[0], adminVersion(), Date.now());
  if (r[0].action === 'push_branch' && report.policy && (!report.confirmed || !report.aligned))
    throw fail(409, 'Update this PC and sync the required policy before approving a push.');
  if (versionState(r[0].info && r[0].info.app) === 'old')
    throw fail(
      426,
      r[0].name +
        ' runs DreamSuite ' +
        ((r[0].info && r[0].info.app) || '(unknown)') +
        ', older than ' +
        LINK_MIN +
        '. Update it with its Update button first.',
    );
  if (!r[0].seen || Date.now() - new Date(r[0].seen).getTime() > ONLINE_MS)
    throw fail(
      409,
      r[0].name + ' is off or not linked right now. The job waits; approve it when the device shows a green light.',
    );
  await q("UPDATE jobs SET state = 'approved' WHERE id = $1 AND state = 'waiting'", [r[0].id]);
  codes.set(String(r[0].id), { code: c, until: Date.now() + CODE_MS, stamp: r[0].rollout?.stamp });
  setTimeout(() => {
    if (codes.has(String(r[0].id))) {
      codes.delete(String(r[0].id));
      q("UPDATE jobs SET state = 'waiting' WHERE id = $1 AND state = 'approved'", [r[0].id]).catch(() => {});
    }
  }, CODE_MS + 1000).unref();
  await log(s.id, 'device job approved', true, r[0].name + ': ' + r[0].action, ip);
  wake(r[0].device);
  return devices(s);
}

// EACH PERSON (jobs_own): cancels a job on their own device that has not run yet.
export async function cancel(s, { job }, ip) {
  need(s, 'jobs_own');
  const r = await q(
    "UPDATE jobs SET state = 'cancelled', ended = now() WHERE id = $1 AND state IN ('waiting', 'approved') AND device IN (SELECT id FROM devices WHERE account = $2) RETURNING id",
    [String(job || '0').replace(/\D/g, '') || '0', s.id],
  );
  if (!r.length) throw fail(404, 'That job cannot be cancelled now.');
  codes.delete(String(r[0].id));
  await log(s.id, 'device job cancelled', true, String(r[0].id), ip);
  return devices(s);
}

// EACH PERSON (devices_own): every job of the last 30 days on their devices (linked or not), newest first: the Jobs and
// deploys page.
export async function history(s) {
  need(s, 'devices_own');
  await q("UPDATE jobs SET state = 'expired', ended = now() WHERE state = 'waiting' AND expires < now()");
  const rows = await q(
    "SELECT j.id, j.action, j.state, j.made, j.sent, j.ended, j.result, d.name, d.unlinked FROM jobs j JOIN devices d ON d.id = j.device WHERE d.account = $1 AND j.made > now() - interval '30 days' ORDER BY j.id DESC LIMIT 200",
    [s.id],
  );
  return {
    actions: Object.entries(ACTIONS).map(([id, title]) => ({ id, title })),
    jobs: rows.map((j) => ({
      id: String(j.id),
      action: j.action,
      title: ACTIONS[j.action] || j.action,
      state: j.state,
      device: j.name,
      unlinked: !!j.unlinked,
      made: j.made,
      sent: j.sent,
      ended: j.ended,
      result: j.result,
    })),
  };
}

// OWNER AND ADMINS (devices_all): unlinks anyone's device with a fresh 2FA Auth Code (a lost laptop, someone who left).
export async function unlinkAny(s, { id, code }, ip) {
  need(s, 'devices_all');
  const r = await q(
    'SELECT d.id, d.name, a.name AS who FROM devices d JOIN accounts a ON a.id = d.account WHERE d.id = $1 AND d.unlinked IS NULL',
    [String(id || '')],
  );
  if (!r.length) throw fail(404, 'No linked device by that id.');
  s.vault.stepUp(String(code || ''), 'web_device_unlink');
  await unlinkRow(r[0].id);
  await log(s.id, 'device unlinked', true, r[0].who + ': ' + r[0].name, ip);
  return { ok: true };
}

// Every linked device of every person, for the inventory (the caller checks people_view): name, version, light, last
// seen and the Missions it reports.
export async function allDevices() {
  const idle = await life.settings();
  const rows = await q(
    'SELECT id, account, name, created, seen, paused, renewed, info, rollout, away_until, pqkey IS NOT NULL AS pq FROM devices WHERE unlinked IS NULL ORDER BY created',
  );
  const now = Date.now();
  const admin = adminVersion();
  return rows.map((r) => ({
    id: r.id,
    account: r.account,
    inactivity: life.status(r, idle),
    name: r.name,
    linked: r.created,
    seen: r.seen,
    online: !!r.seen && now - new Date(r.seen).getTime() < ONLINE_MS,
    version: (r.info && r.info.app) || '',
    ...deviceReport(r, admin, now),
    vstate: versionState(r.info && r.info.app, admin),
    pq: r.pq,
    missions: (r.info && r.info.missions) || [],
  }));
}

// Lets every waiting sync go (the server is stopping, or Memory Guard frees memory at 95%).
export function stopAll() {
  for (const id of [...waiters.keys()]) wake(id);
}

// Only the versions of the bundled kit, rules and graphics pack. No local paths.
export function componentSet(s) {
  return typeof s === 'string' &&
    /^(?:[0-9]{1,6}\.){2}[0-9]{1,6}(?:\/(?:bundled|none|[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6})){2}$/.test(s)
    ? s
    : '';
}
// A manager may select a known current reference PC, or hold pushes until one is available.
export async function rollout(s, { id, code, operation, reference, target, baseline }, ip) {
  need(s, 'devices_all');
  if (
    ![
      'approve',
      'cancel',
      'enforce',
      'release',
      'share_runner',
      'private_runner',
      'manage_runner',
      'block_runner',
      'allow_runner',
      'deny_runner',
    ].includes(operation)
  )
    throw fail(400, 'Choose a device action.');
  const [device] = await q('SELECT id,name,info,away_until FROM devices WHERE id=$1 AND unlinked IS NULL', [
    String(id),
  ]);
  if (!device) throw fail(404, 'Refresh the device list.');
  const version = adminVersion();
  let change;
  if (operation === 'share_runner' || operation === 'private_runner') {
    if (device.info?.pack !== true || (operation === 'share_runner' && (!device.info.repoKey || !device.info.mission)))
      throw fail(409, 'Select a Runner Pack assigned to this Mission and repository.');
    change = {
      runnerShare: operation === 'share_runner' ? device.info.repoKey : '',
      stamp: crypto.randomBytes(32).toString('hex'),
    };
  } else if (operation === 'manage_runner' || operation === 'block_runner') {
    change = { runnerManage: operation === 'manage_runner', stamp: crypto.randomBytes(32).toString('hex') };
  } else if (operation === 'allow_runner' || operation === 'deny_runner') {
    change = { runnerAllowed: operation === 'allow_runner', stamp: crypto.randomBytes(32).toString('hex') };
  } else if (operation === 'approve') {
    if (
      !(new Date(device.away_until).getTime() > Date.now()) ||
      !device.info?.away ||
      !vparts(version) ||
      target !== version ||
      vcmp(device.info.app, version) !== -1
    )
      throw fail(409, 'Enable Admin updates on a linked PC with an older version and refresh.');
    change = { target: version, expires: Date.now() + 86400000 };
  } else if (operation === 'cancel') change = { target: '', expires: 0 };
  else if (operation === 'release') change = { managed: false, baseline: '' };
  else {
    const [ref] = await q(
      "SELECT info FROM devices WHERE id=$1 AND unlinked IS NULL AND seen>now()-interval '2 minutes'",
      [String(reference)],
    );
    if (!ref || !vparts(version) || ref.info?.app !== version || !componentSet(ref.info.shared))
      throw fail(409, 'Select a recently synced reference PC on this Admin version.');
    if (ref.info.shared !== baseline) throw fail(409, 'Reference components changed. Refresh first.');
    change = { managed: true, baseline: ref.info.shared };
  }
  if ('managed' in change) {
    change.revision = crypto.randomBytes(12).toString('hex');
    change.stamp = crypto.randomBytes(32).toString('hex');
  }
  s.vault.stepUp(String(code || ''), 'web_rollout');
  const updated = await q(
    "UPDATE devices SET rollout=COALESCE(rollout,'{}'::jsonb)||$2::jsonb WHERE id=$1 AND unlinked IS NULL RETURNING id",
    [device.id, JSON.stringify(change)],
  );
  if (!updated.length) throw fail(409, 'Device is no longer linked.');
  await log(
    s.id,
    'device rollout ' + operation,
    true,
    device.name + ' / ' + version + ' / ' + (change.baseline || ''),
    ip,
  );
  if (operation === 'deny_runner') {
    const removed = await q(
      "UPDATE jobs SET state='cancelled', ended=now() WHERE device=$1 AND action='restart_runner' AND state IN ('waiting','approved') RETURNING id",
      [device.id],
    );
    for (const job of removed) codes.delete(String(job.id));
  }
  wake(device.id);
  return { ok: true };
}
// Recheck a signed sync receipt before sending code. Policy edits invalidate older receipts.
export async function policyCheck(req) {
  const token = req.headers.authorization || '';
  if (!/^Bearer [a-f0-9]{64}$/.test(token)) return { valid: false };
  const [row] = await q(
    "SELECT devices.id,devices.info FROM devices JOIN accounts ON accounts.id=devices.account WHERE rollout->>'stamp'=$1 AND seen>now()-interval '90 seconds' AND unlinked IS NULL AND NOT accounts.disabled",
    [token.slice(7)],
  );
  const packet = row ? await rhe.snapshot(row.id, row.info?.mission) : null;
  const rulesCurrent = !!row && (packet ? packet.digest === row.info?.digest : !row.info?.pack && !row.info?.digest);
  return {
    valid: !!row,
    rulesCurrent,
    admin: adminVersion(),
    production: !!row && (await production(row.id, row.info, req.headers['x-ds-deploy'])),
  };
}

// Fetch the scoped policy with a signed device request over the strict hybrid client.
export async function exchangeTools(req) {
  const { bytes, v } = await raw(req, 16384);
  return toolsets.exchange(await signed(req, bytes), v, adminVersion());
}

// Authenticate the paired PC before it can offer one local precheck.
export async function remoteOffer(req) {
  const { bytes, v } = await raw(req, 4096);
  return remoteWork.register(await signed(req, bytes), v);
}
// Authenticate and check the sequence number before opening a review.
export async function contractRequest(req) {
  const { bytes, v } = await raw(req, 16384);
  return contracts.pickup(await signed(req, bytes), v);
}

// Verify the device signature before handling an intake request.
export async function intakeRequest(req) {
  const { bytes, v } = await raw(req, 16384);
  const d = await signed(req, bytes);
  return intake.pickup(d, v);
}

// Return only the linked device's current Mission packet.
export async function context(req) {
  const { bytes } = await raw(req, 1024);
  const d = await signed(req, bytes);
  const [row] = await q('SELECT info FROM devices WHERE id=$1 AND unlinked IS NULL', [d.id]);
  if (!row) throw fail(403, 'Device unlinked.');
  return (await rhe.snapshot(d.id, row.info?.mission)) || { body: '', digest: '' };
}

// The locked PC can learn only its approved version. The bearer cannot read or change anything else.
export async function away(req) {
  const token = req.headers.authorization || '';
  if (!/^Bearer [a-f0-9]{64}$/.test(token)) throw fail(403, 'Update poll unavailable.');
  const [row] = await q(
    'SELECT rollout FROM devices JOIN accounts ON accounts.id=devices.account WHERE away_hash=$1 AND away_until>now() AND unlinked IS NULL AND NOT accounts.disabled',
    [sha(token.slice(7))],
  );
  const p = row?.rollout;
  return { target: p?.expires > Date.now() && p.target === adminVersion() ? p.target : '' };
}

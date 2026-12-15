// routes.mjs - every address the web edition answers. /api/... is the only door to the core: sign-in, setup and
// invites, and /api/invoke/<command> for the app's screens, which takes a command from a fixed list (COMMANDS) and a
// small JSON body, never a path, program or flag. Every change needs a session, its CSRF token in X-CSRF-Token and the
// site's own Origin. Everything else is a file from the app's ui/ folder or web/public/, read only, no listing.
// Flow: server.mjs hands each request to handle(); API routes call auth.mjs and the core; files go through serveFile().
// Works with: lib/auth.mjs, lib/core.mjs, lib/http.mjs, lib/audit.mjs, lib/link.mjs (devices), web/public/bridge.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as http from './http.mjs';
import * as auth from './auth.mjs';
import { get as core } from './core.mjs';
import { recent } from './audit.mjs';
import * as link from './link.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const UI = path.join(ROOT, 'ui');
const PUB = path.join(ROOT, 'web', 'public');
const KIT = path.join(ROOT, 'kit');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.pdf': 'application/pdf', '.ico': 'image/x-icon' };
const MAX_FILE = 64 * 1024 * 1024;

// The commands a signed-in page may call, each with what it needs. The web edition grows this list phase by phase
// (docs/WEB-EDITION.md, "What works today"); a command not here answers "not in the web edition yet".
const COMMANDS = {
  // The app's version, the kit's, and where its Missions live (the server's own workspace folder).
  app_info: async (c) => {
    let kit = null; try { kit = core().kitSource(KIT); } catch (e) { kit = null; }
    return { app_version: core().coreVersion(), app_commit: 'web', kit_version: kit && kit.version, kit_commit: kit && kit.commit, workspace: 'server', workspace_chosen: true, optional_asked: true, optional: [], vr_asked: true, edition: 'web' };
  },
  // The signed-in person's vault: open while signed in; key names only.
  vault_status: async (c, s) => s.vault.status(),
  // Closing the vault on the web is signing out.
  vault_close: async (c, s, a, ctx) => { await auth.signOut(ctx.sid); http.cookie(ctx.res, c, ''); return null; },
  // Saves or replaces one key in the person's own vault, with a fresh code.
  vault_set: async (c, s, a) => { s.vault.set(String(a.name || ''), String(a.value || ''), String(a.code || '')); return s.vault.status(); },
  // Removes one key from the person's own vault, with a fresh code.
  vault_remove: async (c, s, a) => { s.vault.remove(String(a.name || ''), String(a.code || '')); return s.vault.status(); },
  // The Missions in the server's workspace.
  missions_list: async (c) => { fs.mkdirSync(c.workspace, { recursive: true, mode: 0o700 }); return core().missionsList(c.workspace, null); },
  // The web screen lock is the session's own 30-minute limit, so there is no separate lock to set.
  lock_status: async () => ({ set: false, locked: false, kind: 'none' }),
  // Who is signed in, and the server's edition.
  web_whoami: async (c, s) => ({ name: s.name, role: s.role, edition: 'web' }),
  // The owner makes an invite link (fresh code).
  web_invite: async (c, s, a, ctx) => auth.inviteMake(c, s, a.code, ctx.ip),
  // Several devices, one Admin (lib/link.mjs): the owner pairs, lists, renames and unlinks devices and asks them
  // for jobs from the fixed list, each approved with that device's own 2FA Auth Code.
  web_pair_make: async (c, s, a, ctx) => link.pairMake(c, s, a.code, ctx.ip),
  web_devices: async (c, s) => link.devices(s),
  web_device_rename: async (c, s, a, ctx) => link.rename(s, a, ctx.ip),
  web_device_unlink: async (c, s, a, ctx) => link.unlink(s, a, ctx.ip),
  web_job_ask: async (c, s, a, ctx) => link.ask(s, a, ctx.ip),
  web_job_approve: async (c, s, a, ctx) => link.approve(s, a, ctx.ip),
  web_job_cancel: async (c, s, a, ctx) => link.cancel(s, a, ctx.ip),
  // The owner reads the newest audit rows.
  web_audit: async (c, s) => { if (s.role !== 'owner') throw Object.assign(new Error('Only the owner can read the audit log.'), { status: 403 }); return recent(200); },
};

// The names of the commands the web edition answers, for the page and the docs.
export const COMMAND_NAMES = Object.keys(COMMANDS);

// Answers one request: the API first, then files.
export async function handle(req, res, config) {
  http.headers(res, config);
  const url = new URL(req.url, config.origin);
  const p = url.pathname;
  const ip = http.addr(req, config);
  try {
    if (p.startsWith('/api/')) return await api(req, res, config, p, ip);
    if (req.method !== 'GET' && req.method !== 'HEAD') return http.json(res, 405, { error: 'not allowed' });
    if (p === '/healthz') return http.json(res, 200, { ok: true });
    return serveFile(req, res, p);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error('[web] ' + (e.stack || e.message));
    return http.json(res, status, { error: status === 500 ? 'Something went wrong on the server.' : e.message });
  }
}

// The API: state, setup, invites, sign-in and -out, and the fixed command list.
async function api(req, res, config, p, ip) {
  // Linked devices are not browsers: no cookie, no Origin; every call but pairing is signed by the device's own key.
  if (p.startsWith('/api/link/')) {
    if (req.method !== 'POST') return http.json(res, 405, { error: 'not allowed' });
    if (p === '/api/link/pair') return http.json(res, 200, await link.pair(config, req, ip, auth.gate, auth.failed));
    if (p === '/api/link/sync') return http.json(res, 200, await link.sync(req, ip));
    if (p === '/api/link/unlink') return http.json(res, 200, await link.unlinkSelf(req, ip));
    return http.json(res, 404, { error: 'not found' });
  }
  const sid = http.readCookie(req, config);
  const s = await auth.session(config, sid);
  if (req.method === 'GET' && p === '/api/state') {
    return http.json(res, 200, { owner: !(await auth.needsOwner()), signedIn: !!s, name: s && s.name, role: s && s.role, csrf: s && s.csrf, commands: COMMAND_NAMES });
  }
  if (req.method !== 'POST') return http.json(res, 405, { error: 'not allowed' });
  if (!http.sameOrigin(req, config)) return http.json(res, 403, { error: 'This request did not come from the site itself.' });
  const b = await http.body(req);
  const signedIn = (r) => { http.cookie(res, config, r.sid); return http.json(res, 200, { ok: true, name: r.s.name, role: r.s.role, csrf: r.s.csrf }); };
  if (p === '/api/setup/start') return http.json(res, 200, await auth.setupStart(config, b, ip));
  if (p === '/api/invite/start') return http.json(res, 200, await auth.inviteStart(config, b, ip));
  if (p === '/api/enrol/confirm') return signedIn(await auth.confirm(config, b, ip));
  if (p === '/api/signin') return signedIn(await auth.signIn(config, b, ip));
  if (!s) return http.json(res, 401, { error: 'Sign in first.' });
  if (!sameToken(req.headers['x-csrf-token'], s.csrf)) return http.json(res, 403, { error: 'This page is out of date. Reload it.' });
  if (p === '/api/signout') { await auth.signOut(sid); http.cookie(res, config, ''); return http.json(res, 200, { ok: true }); }
  const m = /^\/api\/invoke\/([a-z0-9_]{1,40})$/.exec(p);
  if (!m) return http.json(res, 404, { error: 'not found' });
  const fn = Object.hasOwn(COMMANDS, m[1]) ? COMMANDS[m[1]] : null;
  if (!fn) return http.json(res, 501, { error: m[1] + ' is not in the web edition yet.' });
  try { return http.json(res, 200, { value: (await fn(config, s, b, { req, res, sid, ip })) ?? null }); }
  catch (e) { if (e.status) throw e; return http.json(res, 400, { error: e.message }); }
}

// Compares the CSRF header with the session's token in constant time.
function sameToken(a, b) {
  const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && cryptoEqual(x, y);
}
// Constant-time equality for two buffers of the same length.
function cryptoEqual(x, y) { let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]; return d === 0; }

// Serves one file from web/public (under /web/) or ui/, refusing links, dot files and anything outside them.
function serveFile(req, res, p) {
  let rel; try { rel = decodeURIComponent(p); } catch (e) { return http.json(res, 400, { error: 'bad address' }); }
  if (rel.includes('\0') || rel.split('/').some((x) => x.startsWith('.'))) return http.json(res, 404, { error: 'not found' });
  const base = rel.startsWith('/web/') ? PUB : UI;
  const sub = rel.startsWith('/web/') ? rel.slice(5) : (rel === '/' ? 'index.html' : rel.slice(1));
  const file = path.resolve(base, sub);
  if (!file.startsWith(base + path.sep)) return http.json(res, 404, { error: 'not found' });
  let st; try { st = fs.lstatSync(file); } catch (e) { return http.json(res, 404, { error: 'not found' }); }
  if (!st.isFile() || st.size > MAX_FILE) return http.json(res, 404, { error: 'not found' });
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type) return http.json(res, 404, { error: 'not found' });
  let bytes = fs.readFileSync(file);
  // The app's pages load the web bridge first, which stands in for the desktop window's command bridge.
  if (base === UI && /\.html$/.test(file)) bytes = Buffer.from(bytes.toString('utf8').replace('<head>', '<head>\n  <script src="/web/bridge.js"></script>'));
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': bytes.length, 'Cache-Control': /\.html$/.test(file) ? 'no-store' : 'no-cache' });
  res.end(req.method === 'HEAD' ? undefined : bytes);
}

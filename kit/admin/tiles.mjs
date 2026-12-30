// Flow: Resolve built-in and project tiles and validate their routes and settings.
// Works with: the administrative dashboard and project state.
// harness/admin/tiles.mjs - THE TILES: the kit's own and the project's. The Admin home shows a tile for each one that
// is switched on, built and allowed to the viewer's role.
//
// YOUR SETTINGS are admin.tiles.json at the top of the repository (made by the setup page, never overwritten by an
// upgrade):
//   { "off": ["feedback"],                                   kit tiles you switched off
// "capabilities": { "orders:read": ["admin", "staff"] }, capabilities your own tiles need (the owner always has them)
//     "tiles": ["orders"],                                   your own tiles, each a folder admin/tiles/<id>/
//     "site": { "url": "https://example.org",                your live site, for Security, Server health, Page errors
//               "health": "/health",                         the path Server health asks every minute ("/" if unset)
//               "errorsFrom": ["https://example.org"],       the sites that may send page errors (the url if unset)
// "formsFrom": ["https://example.org"],        the sites whose forms may send to the inboxes (the url if unset)
//               "mail": false,                               the domain takes no mail (Security skips its MX check)
//               "private": ["/backup.zip"] } }               more paths the Security audit makes sure are never served
//
// YOUR OWN TILE is a folder admin/tiles/<id>/ with a tile.json:
//   { "id": "orders", "name": "Orders", "line": "Every order and its state.", "capability": "orders:read",
//     "page": "index.html", "files": ["index.html", "orders.js", "orders.css"],
//     "routes": [{ "method": "GET", "path": "/api/tiles/orders/list", "capability": "orders:read" }],
//     "server": "server.mjs" }
// The Admin serves only the files the tile lists, from its own folder, at /tiles/<id>/<file>, behind its capability,
// with the same strict policy as every page (no inline script, nothing from another site). It answers only the routes
// the tile declares, each under /api/tiles/<id>/ and each behind its own capability, checked before the tile's code
// runs; any other path under /api/tiles/ is a 404. A tile's server module is the project's own code, loaded only from
// the tile's folder. The Admin's manual (harness/admin/README.md) has a whole worked tile.
import fs from 'node:fs';
import path from 'node:path';

/** The kit's tiles. `ready: false` is listed on the setup page as arriving in a later version, and is never served. */
export const KIT_TILES = Object.freeze([
  { id: 'console', name: 'Console', href: '/console/', capability: 'console:read', ready: true,
    line: 'Every change\'s four lights, from your checks to the hosted CI to live, every check run, the meters and the runner keys.' },
  { id: 'team', name: 'Team board', href: '/team.html', capability: 'team:read', ready: true,
    line: 'One board between you and your AI agents: handoffs, questions, decisions, reviews and queued work, with your go-ahead in the middle.' },
  { id: 'channels', name: 'Requirements channels', href: '/channels.html', capability: 'channels:read', ready: true,
    line: 'One place per goal, from your seed to live: the contract an AI drafts, your approval, its pull requests, merges and deploys.' },
  { id: 'devices', name: 'Device review', href: '/devices.html', capability: 'devices:read', ready: true,
    line: 'Your pages as phones, tablets, laptops and desktops (and headsets when VR is on): the last check\'s pictures and what it found.' },
  { id: 'logicmap', name: 'Logic map', href: '/logicmap.html', capability: 'logicmap:read', ready: true,
    line: 'A run\'s suites as a map, live: which is running, passed or failed, and which feed on or share files with which.' },
  { id: 'playtest', name: 'Play tests', href: '/playtest.html', capability: 'playtest:read', ready: true,
    line: 'The play tester plays your pages on this machine with no model: each run\'s screens, what went wrong and your game\'s numbers over time, live while it plays.' },
  { id: 'releases', name: 'Releases', href: '/releases.html', capability: 'releases:read', ready: true,
    line: 'The major releases, read from your release notes: what changed for users, what a returning user sees, and why each is major.' },
  { id: 'security', name: 'Security', href: '/security.html', capability: 'security:read', ready: true,
    line: 'The monthly security audit of the Admin, the repository and the live site, what to fix, and the running log.' },
  { id: 'health', name: 'Server health', href: '/health.html', capability: 'server:read', ready: true,
    line: 'Is the site up, how fast, its outages over 30 days, the smoke test after each deploy, and this machine\'s memory, CPU and disk.' },
  { id: 'errors', name: 'Page errors', href: '/errors.html', capability: 'errors:read', ready: true,
    line: 'What broke in your users\' browsers, grouped, before they tell you.' },
  { id: 'kit', name: 'Kit', href: '/kit.html', capability: 'kit:read', ready: true,
    line: 'The installed version, its release notes and the steps of the next upgrade.' },
  { id: 'accounts', name: 'Accounts', href: '/accounts.html', capability: 'accounts:read', ready: true,
    line: 'Your staff: each with a role, a password and an authenticator; join codes, resets, lockouts and sign-outs.' },
  { id: 'access', name: 'Access requests', href: '/access.html', capability: 'access:read', ready: true,
    line: 'People asking to join from your site: approve with a one-use invite code, deny, or keep them on the waitlist.' },
  { id: 'codes', name: 'Invite codes', href: '/codes.html', capability: 'codes:read', ready: true,
    line: 'Who may sign up while the doors are mostly shut, and the key your app\'s server checks them with.' },
  { id: 'contact', name: 'Contact', href: '/contact.html', capability: 'contact:read', ready: true,
    line: 'Messages from your contact form: New, Under review, Responded, Closed.' },
  { id: 'helpdesk', name: 'Help desk', href: '/helpdesk.html', capability: 'helpdesk:read', ready: true,
    line: 'Your users\' tickets, and your answers they read on your site.' },
  { id: 'feedback', name: 'Feedback', href: '/feedback.html', capability: 'feedback:read', ready: true,
    line: 'Feedback by page and build, with screenshots.' },
  { id: 'ai', name: 'AI roles', href: '/ai.html', capability: 'ai:read', ready: true,
    line: 'Which AI does art, code and QC, whether each key is set on this machine, and this month\'s tokens by role.' },
  { id: 'reactor', name: 'Reactor', href: '/reactor.html', capability: 'reactor:read', ready: true,
    line: 'Reactive Harness Engineering: your driving statements and every decision table row, checked for shape, with the people\'s decisions marked.' },
  { id: 'amazing3d', name: 'Amazing3D', href: '/amazing3d/', capability: 'amazing3d:read', ready: true,
    line: 'The 3D studio: your library in 3D, Author, moves, sound, the image set check and How to Use. Its rules desk is at /amazing3d.html.' },
]);

// Allowed identifier for a registered tile.
export const TILE_ID = /^[a-z][a-z0-9-]{1,30}$/;
// Allowed asset filenames within a tile.
const FILE_NAME = /^[a-z0-9][a-z0-9._-]{0,60}\.(html|js|css|png|jpe?g|webp|svg|json)$/;
// Pattern for the server component of a tile.
const SERVER_NAME = /^[a-z0-9][a-z0-9._-]{0,60}\.mjs$/;
// Request methods available to tile handlers.
const METHODS = ['GET', 'POST'];
// Media types for allowed tile assets.
export const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', json: 'application/json; charset=utf-8' };

// Fallback when a tile exposes no settings.
const NO_SETTINGS = () => ({ off: [], capabilities: {}, tiles: [], site: {} });

/** admin.tiles.json "site", cleaned: { url, health, errorsFrom, mail, private }; a bad value is left out with a
 * problem. */
export function cleanSite(v, problems) {
  const out = {};
  if (v == null) return out;
  if (typeof v !== 'object' || Array.isArray(v)) { problems.push('admin.tiles.json "site" is not an object'); return out; }
  const web = (x) => { try { const u = new URL(String(x)); return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password ? u.origin : null; } catch (err) { return null; } };
  if (v.url !== undefined) { const u = web(v.url); if (u) out.url = u; else problems.push('admin.tiles.json "site.url" is not an http or https address'); }
  if (v.health !== undefined) { if (typeof v.health === 'string' && /^\/[^\s?#]{0,200}$/.test(v.health)) out.health = v.health; else problems.push('admin.tiles.json "site.health" is not a path starting with /'); }
  if (v.errorsFrom !== undefined) {
    if (!Array.isArray(v.errorsFrom)) problems.push('admin.tiles.json "site.errorsFrom" is not a list');
    else { out.errorsFrom = v.errorsFrom.map(web).filter(Boolean).slice(0, 20); if (out.errorsFrom.length !== v.errorsFrom.length) problems.push('admin.tiles.json "site.errorsFrom" has an entry that is not an http or https address'); }
  }
  if (v.formsFrom !== undefined) {
    if (!Array.isArray(v.formsFrom)) problems.push('admin.tiles.json "site.formsFrom" is not a list');
    else { out.formsFrom = v.formsFrom.map(web).filter(Boolean).slice(0, 20); if (out.formsFrom.length !== v.formsFrom.length) problems.push('admin.tiles.json "site.formsFrom" has an entry that is not an http or https address'); }
  }
  if (v.mail === false) out.mail = false;
  if (Array.isArray(v.private)) out.private = v.private.filter((p) => typeof p === 'string' && /^\/[^\s]{1,200}$/.test(p)).slice(0, 40);
  return out;
}

/** Reads admin.tiles.json; a missing file is every kit tile on, no tile of the project's and no site. */
export function readSettings(root) {
  const file = path.join(root, 'admin.tiles.json');
  if (!fs.existsSync(file)) return { settings: NO_SETTINGS(), problems: [] };
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    const problems = [];
    const off = Array.isArray(v.off) ? v.off.filter((x) => typeof x === 'string') : [];
    for (const id of off) if (!KIT_TILES.some((t) => t.id === id)) problems.push('admin.tiles.json "off" names "' + id + '", which is not a kit tile');
    const tiles = Array.isArray(v.tiles) ? v.tiles.filter((x) => typeof x === 'string') : [];
    const site = cleanSite(v.site, problems);
    return { settings: { off, capabilities: v.capabilities && typeof v.capabilities === 'object' && !Array.isArray(v.capabilities) ? v.capabilities : {}, tiles, site }, problems };
  } catch (err) {
    return { settings: NO_SETTINGS(), problems: ['admin.tiles.json is not JSON: ' + err.message] };
  }
}

/**
 * One of the project's tiles, checked: { ok, tile } or { ok: false, problems }. `table` is the capability table with
 * the project's own capabilities in it.
 */
export function readProjectTile(root, id, table) {
  const problems = [];
  if (!TILE_ID.test(id)) return { ok: false, problems: ['tile "' + id + '" is not shaped like a tile id (lower case, digits and dashes, 2 to 31)'] };
  if (KIT_TILES.some((t) => t.id === id)) return { ok: false, problems: ['tile "' + id + '" has the name of a kit tile; pick another'] };
  const dir = path.join(root, 'admin', 'tiles', id);
  let v;
  try { v = JSON.parse(fs.readFileSync(path.join(dir, 'tile.json'), 'utf8')); } catch (err) { return { ok: false, problems: ['admin/tiles/' + id + '/tile.json could not be read: ' + err.message] }; }
  if (v.id !== id) problems.push('tile.json says id "' + v.id + '" in the folder "' + id + '"');
  const name = typeof v.name === 'string' ? v.name.trim().slice(0, 40) : '';
  if (!name) problems.push('tile "' + id + '" has no name');
  if (!table[v.capability]) problems.push('tile "' + id + '" needs capability "' + v.capability + '", which is in neither the kit\'s table nor admin.tiles.json "capabilities"');
  const files = Array.isArray(v.files) ? v.files : [];
  for (const f of files) if (typeof f !== 'string' || !FILE_NAME.test(f)) problems.push('tile "' + id + '" lists a file "' + f + '" that is not a plain file name of a page, script, style or picture');
  if (!files.includes(v.page)) problems.push('tile "' + id + '" has page "' + v.page + '", which is not in its "files"');
  for (const f of files) if (FILE_NAME.test(String(f)) && !fs.existsSync(path.join(dir, f))) problems.push('tile "' + id + '" lists ' + f + ', which is not in its folder');
  const routes = [];
  for (const r of Array.isArray(v.routes) ? v.routes : []) {
    const p = r && String(r.path || '');
    if (!r || !METHODS.includes(r.method)) { problems.push('tile "' + id + '" has a route with a method that is not GET or POST'); continue; }
    if (!p.startsWith('/api/tiles/' + id + '/') || !/^\/api\/tiles\/[a-z0-9-]+\/[a-z0-9-]{1,40}$/.test(p)) { problems.push('tile "' + id + '" route ' + p + ' is not /api/tiles/' + id + '/<name>'); continue; }
    if (!table[r.capability]) { problems.push('tile "' + id + '" route ' + p + ' needs "' + r.capability + '", which is not in the table'); continue; }
    routes.push({ method: r.method, path: p, capability: r.capability });
  }
  if (routes.length && !(typeof v.server === 'string' && SERVER_NAME.test(v.server) && fs.existsSync(path.join(dir, v.server)))) problems.push('tile "' + id + '" declares routes but no "server" module in its folder');
  if (problems.length) return { ok: false, problems };
  return { ok: true, tile: { id, name, line: typeof v.line === 'string' ? v.line.slice(0, 160) : '', capability: v.capability, href: '/tiles/' + id + '/' + v.page, page: v.page, files, routes, server: routes.length ? v.server : null, dir, own: true, ready: true } };
}

/** Every tile for this repository: the kit's switched-on ready ones and the project's that pass their checks. */
export function loadTiles(root, table) {
  const { settings, problems } = readSettings(root);
  const kit = KIT_TILES.filter((t) => t.ready && !settings.off.includes(t.id)).map((t) => Object.assign({ own: false }, t));
  const own = [];
  for (const id of settings.tiles) {
    const r = readProjectTile(root, id, table);
    if (r.ok) own.push(r.tile); else problems.push(...r.problems);
  }
  return { tiles: kit.concat(own), problems, settings };
}

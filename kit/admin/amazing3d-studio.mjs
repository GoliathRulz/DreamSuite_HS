// harness/admin/amazing3d-studio.mjs - serves the Amazing3D studio inside the Admin (Harness Kit 2.0.0).
// The project's own files: its library at assets/models/library.json (an empty one when there is none), its models
// under assets/models/, and walking surface pictures, if it has any, under assets/amazing3d/surfaces/.
//
// The studio's own code (harness/amazing3d/studio/, help/, engine/ and the carried modules beside them) is served to
// anyone, like every Admin page: it holds no data. The project's models are not: the library file and every file under
// /assets/models/ need a signed-in owner or staff member whose role has amazing3d:read. Read only: the studio's bin,
// the request queue and picture jobs are not in the kit, so nothing here writes. Pure path checks, no shell, no network.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const STUDIO_ROOT = path.join(HERE, '..', 'amazing3d');
// the studio's CSP: same-origin code only, as the Admin's, plus what a 3D studio needs: pictures and sounds made in the
// page (blob:) and decoded embedded pictures (data:)
export const STUDIO_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; " +
  "connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav',
};
const CODE = new Set(['html', 'js', 'mjs', 'css', 'json', 'txt', 'png', 'jpg', 'webp']);
const TOP = new Set(['project.mjs', 'sculpt.mjs', 'parts.mjs', 'artaudit.mjs', 'glb-bitmaps.js', 'cues.js', 'cues-data.js']);
const NAME = /^[a-z0-9][a-z0-9._-]{0,80}$/i;
// a model's files, as the studio's library check allows them: /assets/models/<folder>/(<folder>/)<file>
const MODEL = /^\/assets\/models\/([a-z0-9-]+)\/(?:([a-z0-9-]+)\/)?([a-z0-9][a-z0-9._-]{0,80})$/i;
export const LIBRARY_FILE = 'assets/models/library.json';
// the library a project starts with: no pieces, the categories the studio's doors open
export const EMPTY_LIBRARY = {
  version: 1,
  categories: [
    { id: 'characters', name: 'Characters', line: 'People, creatures, birds and beasts.' },
    { id: 'buildings', name: 'Buildings', line: 'Houses, shops, towers, walls and gates.' },
    { id: 'devices', name: 'Devices and machines', line: 'Machines, carts, tools and contraptions.' },
    { id: 'landscaping', name: 'Landscaping', line: 'Trees, bushes, rocks, grass and ground cover.' },
    { id: 'props', name: 'Props and gear', line: 'Weapons, armour, furniture, signs and barrels.' },
    { id: 'scenery', name: 'Scenery sets', line: 'Boards, rooms, paths and fence lines.' },
  ],
  items: [],
};

const ext = (f) => (/\.([a-z0-9]+)$/i.exec(f) || [])[1];

/** The file a studio code path names, or null (pure). */
export function codeFile(p) {
  if (p === '/amazing3d/') return path.join(STUDIO_ROOT, 'studio', 'index.html');
  const m = /^\/amazing3d\/(?:(studio|help|engine|ground)\/)?([^/]+)$/.exec(p);
  if (!m || !NAME.test(m[2]) || m[2].includes('..') || !CODE.has(String(ext(m[2])).toLowerCase())) return null;
  if (!m[1] && !TOP.has(m[2])) return null;
  return path.join(STUDIO_ROOT, m[1] || '', m[2]);
}

/** The project's walking surface picture a path names, or null (pure): <root>/assets/amazing3d/surfaces/<id>/<file>. */
export function surfaceFile(root, p) {
  const m = /^\/amazing3d\/surfaces\/([a-z0-9-]+)\/([a-z0-9][a-z0-9._-]{0,80}\.webp)$/.exec(p);
  if (!m || m[2].includes('..')) return null;
  return path.join(root, 'assets', 'amazing3d', 'surfaces', m[1], m[2]);
}

/** The project file a model path names, or null (pure): never outside <root>/assets/models/. */
export function modelFile(root, p) {
  const m = MODEL.exec(p);
  if (!m || m[3].includes('..') || !TYPES[String(ext(m[3])).toLowerCase()]) return null;
  return path.join(root, 'assets', 'models', m[1], m[2] || '', m[3]);
}

/**
 * Answers a studio request, or returns false when p is not the studio's. ctx: { root, headers(req, h), allowed(req)
 * => 'ok' | 'sign-in' | 'not-allowed' }.
 */
export async function studioRoute(req, res, p, ctx) {
  if (p !== '/amazing3d' && !p.startsWith('/amazing3d/') && !p.startsWith('/assets/models/')) return false;
  const send = (status, type, body, extra) => {
    res.writeHead(status, ctx.headers(req, Object.assign({ 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': STUDIO_CSP }, extra || {})));
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  const nope = (status, word) => send(status, TYPES.txt, Buffer.from(word));
  if (req.method !== 'GET' && req.method !== 'HEAD') { nope(405, 'Method not allowed'); return true; }
  if (p === '/amazing3d') { res.writeHead(302, ctx.headers(req, { Location: '/amazing3d/' })); res.end(); return true; }
  const gate = () => { const a = ctx.allowed(req); if (a === 'ok') return true; nope(a === 'sign-in' ? 401 : 403, a === 'sign-in' ? 'Sign in first' : 'Not allowed'); return false; };
  if (p === '/amazing3d/library.json') {
    if (!gate()) return true;
    let body;
    try { body = await fsp.readFile(path.join(ctx.root, LIBRARY_FILE)); } catch (err) { body = Buffer.from(JSON.stringify(EMPTY_LIBRARY)); }
    send(200, TYPES.json, body, { 'Cache-Control': 'no-store' });
    return true;
  }
  if (p.startsWith('/assets/models/') || p.startsWith('/amazing3d/surfaces/')) {
    const f = p.startsWith('/assets/') ? modelFile(ctx.root, p) : surfaceFile(ctx.root, p);
    if (!f) { nope(404, 'Not found'); return true; }
    if (!gate()) return true;
    let body;
    try { body = await fsp.readFile(f); } catch (err) { nope(404, 'Not found'); return true; }
    send(200, TYPES[String(ext(f)).toLowerCase()], body, { 'Cache-Control': 'no-store' });
    return true;
  }
  const f = codeFile(p);
  if (!f || !fs.existsSync(f)) { nope(404, 'Not found'); return true; }
  send(200, TYPES[String(ext(f)).toLowerCase()], await fsp.readFile(f));
  return true;
}

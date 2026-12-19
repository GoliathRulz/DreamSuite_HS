// Private static Test Lab for owner-installed browser builds.
// Flow: issue a one-use invitation, exchange it on the build host and recheck membership on every asset.
// Works with: routes.mjs, stories.mjs and the Requirements UAT list.
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { body } from './http.mjs';
import { extname } from 'node:path';

// Static file types available to a test build.
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};
// Compute the identity of the actual served bytes including their names.
function revision(assets) {
  const hash = createHash('sha256');
  for (const name of [...assets.keys()].sort()) {
    const data = assets.get(name);
    if (!/^\/(?:[\w-]+\/)*[\w.-]+$/.test(name) || !Object.hasOwn(types, extname(name)) || !Buffer.isBuffer(data))
      throw Error('Invalid Test Lab asset');
    hash.update(JSON.stringify([name, data.length])).update(data);
  }
  return hash.digest('hex');
}
// Keep authorizations only until sign-out, expiry or server restart.
export function createLab(config, plans, active) {
  const hosts = new Map(),
    stories = new Map(),
    keys = new Map();
  for (const plan of plans) {
    const url = new URL(plan.origin);
    if (
      !config.origin.startsWith('https://') ||
      url.protocol !== 'https:' ||
      url.origin !== plan.origin ||
      url.hostname === new URL(config.origin).hostname ||
      url.port ||
      url.hostname.endsWith('.') ||
      hosts.has(url.host) ||
      stories.has(plan.story) ||
      !plan.story ||
      !Array.isArray(plan.testers) ||
      !plan.testers.length ||
      !plan.assets.has('/index.html')
    )
      throw Error('Invalid Test Lab plan');
    const entry = { ...plan, build: revision(plan.assets), host: url.host };
    hosts.set(url.host, entry);
    stories.set(plan.story, entry);
  }
  // Match a specific invitation even when the person has broad Admin access.
  function invited(s, id) {
    const plan = stories.get(id);
    return plan?.testers.includes(s.id) ? plan : null;
  }
  // Never retain an Admin session object or vault after logout.
  function mint(kind, plan, who, ms) {
    for (const [key, row] of keys) if (row.until <= Date.now() || !row.who.deref()) keys.delete(key);
    if (keys.size >= 2048) throw Error('Test Lab is busy');
    const key = randomBytes(32).toString('hex');
    keys.set(key, { kind, plan, who, until: Date.now() + ms });
    return key;
  }
  // Consume launch tickets before asynchronous checks, including concurrent requests.
  async function check(host, key, kind) {
    const row = keys.get(key);
    if (!row || row.kind !== kind || row.plan.host !== host) return null;
    if (kind === 'launch') keys.delete(key);
    const s = row.who.deref();
    if (!s || row.until <= Date.now() || !(await active(s, row.plan.story).catch(() => false))) {
      keys.delete(key);
      return null;
    }
    return row;
  }
  return {
    hosts,
    describe(s, id) {
      return invited(s, id)?.build || null;
    },
    issue(s, id) {
      const plan = invited(s, id);
      if (!plan) throw Object.assign(Error('No invitation to this build.'), { status: 403 });
      return { url: plan.origin + '/__launch#' + mint('launch', plan, new WeakRef(s), 30000), build: plan.build };
    },
    async claim(host, ticket) {
      const row = await check(host, ticket, 'launch');
      return row ? mint('play', row.plan, row.who, 900000) : null;
    },
    async read(host, cookie, path) {
      const row = await check(host, cookie, 'play');
      return row?.plan.assets.get(path) || null;
    },
  };
}

// Decode only an operator-built JSON bundle, never read paths selected by a client.
export function loadPlans(file) {
  if (!file) return [];
  if (statSync(file).size > 32 * 1024 * 1024) throw Error('Test Lab exceeds the 32 MiB pack limit');
  return JSON.parse(readFileSync(file, 'utf8')).map(({ origin, story, testers, files }) => ({
    origin,
    story,
    testers,
    assets: new Map(Object.entries(files).map(([name, value]) => [name, Buffer.from(value, 'base64')])),
  }));
}
// The launch page contains no build code and clears the fragment before requesting the game.
const launch = `const ticket=location.hash.slice(1);
history.replaceState(null,'','/__launch');
fetch('/__claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket})})
.then(r=>{if(!r.ok)throw Error();location.replace('/')})
.catch(()=>{document.body.textContent='Invitation expired. Open Test Lab again from Admin.'});`;
// Serve only the intended host. Keep all Admin routes and cookies off test pages.
export async function serveLab(req, res, lab) {
  const host = req.headers.host;
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; object-src 'none'; worker-src 'none'; frame-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
  );
  const send = (status, type, data) => {
    res.writeHead(status, { 'Content-Type': type });
    res.end(data);
  };
  const denied = () => send(403, 'text/plain', 'Return to Admin and open Test Lab again.');
  if (req.method === 'POST' && req.url === '/__claim' && req.headers.origin === 'https://' + host) {
    const { ticket } = await body(req, 256);
    const cookie = await lab.claim(host, ticket);
    if (!cookie) return denied();
    res.setHeader('Set-Cookie', '__Host-lab=' + cookie + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=900');
    return send(204, 'text/plain', '');
  }
  if (req.method !== 'GET' || !req.url.startsWith('/') || req.url.startsWith('//')) return denied();
  if (req.url === '/__launch')
    return send(
      200,
      'text/html',
      '<!doctype html><html lang="en"><title>Test Lab</title><body>Opening test build…<script src="/__start"></script></body></html>',
    );
  if (req.url === '/__start') return send(200, 'text/javascript', launch);
  const token = /(?:^|;\s*)__Host-lab=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (!token) return denied();
  const path = req.url.split('?')[0] || '/';
  const name = path === '/' ? '/index.html' : path;
  const data = await lab.read(host, token, name);
  return data ? send(200, types[extname(name)], data) : denied();
}

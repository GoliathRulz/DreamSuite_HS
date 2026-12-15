// config.mjs - the web edition's settings, read once from the environment at start, checked, and frozen. The server
// refuses to start on a setting that would weaken it: plain HTTP to anything but this machine, a missing database, or
// a data folder that is a link, or a mode it does not know (docs/WEB-EDITION.md, "Settings").
// Flow: server.mjs calls load() first; every other part reads the frozen object it returns.
// Works with: server.mjs, lib/http.mjs (origin, cookies, HSTS), lib/db.mjs (DATABASE_URL), docs/WEB-EDITION.md.
import fs from 'node:fs';
import path from 'node:path';

// True for an address on this machine only, where plain HTTP never crosses a network.
function local(host) {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

// Reads, checks and freezes the settings; throws a plain sentence naming the setting to fix.
export function load(env = process.env) {
  const origin = String(env.DREAMSUITE_ORIGIN || '').replace(/\/+$/, '');
  let u;
  try {
    u = new URL(origin);
  } catch (e) {
    throw new Error('Set DREAMSUITE_ORIGIN to the address people open, for example https://dreamsuite.example.com');
  }
  if (u.pathname !== '/' || u.search || u.hash || u.username || u.password)
    throw new Error('DREAMSUITE_ORIGIN is the scheme and host only, for example https://dreamsuite.example.com');
  const https = u.protocol === 'https:';
  if (!https && !(u.protocol === 'http:' && local(u.hostname)))
    throw new Error('DREAMSUITE_ORIGIN must start with https:// (plain http is allowed only for localhost)');
  const tlsCert = env.TLS_CERT_FILE || '';
  const tlsKey = env.TLS_KEY_FILE || '';
  if (!!tlsCert !== !!tlsKey) throw new Error('Set both TLS_CERT_FILE and TLS_KEY_FILE, or neither');
  const proxy = env.DREAMSUITE_TRUST_PROXY === '1';
  // An https origin is served either by this server's own certificate or by a proxy in front that does HTTPS
  // (Caddy in the Docker Compose file, Render's own edge). Without either, people would reach plain HTTP.
  if (https && !tlsCert && !proxy)
    throw new Error(
      'DREAMSUITE_ORIGIN is https:// but there is no TLS_CERT_FILE and no proxy: set TLS_CERT_FILE and TLS_KEY_FILE, or DREAMSUITE_TRUST_PROXY=1 behind a proxy that does HTTPS',
    );
  const db = env.DATABASE_URL || '';
  if (!/^postgres(ql)?:\/\//.test(db))
    throw new Error(
      'Set DATABASE_URL to your PostgreSQL address, for example postgresql://dreamsuite:password@db:5432/dreamsuite',
    );
  const data = path.resolve(env.DREAMSUITE_DATA || '/var/lib/dreamsuite');
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(data).isSymbolicLink()) throw new Error('DREAMSUITE_DATA is a link: point it at a real folder');
  // What the site is (docs/WEB-EDITION.md, "Admin only or Full"): the Admin suite alone (the default: devices,
  // jobs, people, the audit log and help), or Full, which also serves the desktop app's own screens (early access).
  const mode = String(env.DREAMSUITE_MODE || 'admin')
    .trim()
    .toLowerCase();
  if (mode !== 'admin' && mode !== 'full') throw new Error('DREAMSUITE_MODE is admin (the default) or full');
  const port = Number(env.PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a number from 1 to 65535');
  return Object.freeze({
    origin,
    https,
    host: u.host,
    port,
    mode,
    listen: env.DREAMSUITE_LISTEN || (proxy ? '0.0.0.0' : '127.0.0.1'),
    proxy,
    tlsCert,
    tlsKey,
    db,
    dbSsl: env.DATABASE_SSL === 'require' ? 'require' : env.DATABASE_SSL === 'off' ? 'off' : 'auto',
    data,
    vaults: path.join(data, 'vaults'),
    workspace: path.join(data, 'workspace'),
    // How long a quiet session stays open, as the desktop screen lock: 30 minutes.
    idleMs: 30 * 60 * 1000,
    // The longest a session lasts, however busy: 12 hours.
    maxMs: 12 * 60 * 60 * 1000,
  });
}

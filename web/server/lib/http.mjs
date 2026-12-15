// http.mjs - the web edition's HTTP guards in one place: security headers on every answer, the session cookie, a
// capped JSON body, the Origin check every change needs, and a per-address limit on how often anyone may try.
// Flow: server.mjs sends every request through headers(); routes.mjs reads bodies with body() and checks changes
// with sameOrigin(); auth.mjs sets and clears the cookie with cookie().
// Works with: lib/config.mjs (origin, https), server.mjs, routes.mjs, docs/WEB-EDITION.md ("Security").

// The page's content policy: the desktop app's own policy, with the server itself as the one place to call.
export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

// Sets the headers every answer carries (and HSTS when the site is HTTPS).
export function headers(res, config) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (config.https) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

// The session cookie's name: the __Host- prefix on HTTPS ties it to this host, Secure and path /.
export function cookieName(config) {
  return config.https ? '__Host-ds' : 'ds';
}

// Sets (or, with an empty value, clears) the session cookie: HttpOnly, SameSite=Strict, Secure on HTTPS.
export function cookie(res, config, value) {
  const parts = [cookieName(config) + '=' + value, 'Path=/', 'HttpOnly', 'SameSite=Strict'];
  if (config.https) parts.push('Secure');
  if (!value) parts.push('Max-Age=0');
  res.setHeader('Set-Cookie', parts.join('; '));
}

// The session cookie's value from a request, or ''.
export function readCookie(req, config) {
  const name = cookieName(config) + '=';
  for (const part of String(req.headers.cookie || '').split(';')) {
    const p = part.trim();
    if (p.startsWith(name)) return p.slice(name.length);
  }
  return '';
}

// True when a change comes from the site's own pages: its Origin header is exactly the configured origin.
export function sameOrigin(req, config) {
  return req.headers.origin === config.origin;
}

// The caller's address: the proxy's X-Forwarded-For first hop only when a trusted proxy is in front.
export function addr(req, config) {
  if (config.proxy) {
    const f = String(req.headers['x-forwarded-for'] || '')
      .split(',')
      .pop()
      .trim();
    if (f) return f.slice(0, 64);
  }
  return String(req.socket.remoteAddress || '').slice(0, 64);
}

// Reads a JSON body of at most 64 KB; anything else is refused with a sentence.
export function body(req, cap = 64 * 1024) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/.test(String(req.headers['content-type'] || ''))) {
      reject(Object.assign(new Error('send JSON'), { status: 415 }));
      return;
    }
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > cap) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.pause();
        req.removeAllListeners('data');
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('x');
        resolve(v);
      } catch (e) {
        reject(Object.assign(new Error('not JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

// Sends a JSON answer with no caching (and closes the connection after a too-large body).
export function json(res, status, value) {
  const b = JSON.stringify(value);
  // A body that was too large is not read to its end: the answer closes the connection so nothing more is taken.
  res.writeHead(
    status,
    Object.assign(
      {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(b),
      },
      status === 413 ? { Connection: 'close' } : {},
    ),
  );
  res.end(b);
}

// A small in-memory limit per key (an address or a name): at most `max` tries per `windowMs`.
export function limiter(max, windowMs) {
  const seen = new Map();
  return (key) => {
    const now = Date.now();
    const k = String(key);
    const list = (seen.get(k) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      seen.set(k, list);
      return false;
    }
    list.push(now);
    seen.set(k, list);
    if (seen.size > 10000) for (const [x, v] of seen) if (!v.some((t) => now - t < windowMs)) seen.delete(x);
    return true;
  };
}

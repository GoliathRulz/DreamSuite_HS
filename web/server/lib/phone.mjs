// Optional browser alerts with no names, codes, project data or approval capability.
// Flow: seal browser subscriptions, batch unseen notices and drop expired subscriptions.
// Works with: server.mjs, policy.mjs, phone.js and alerts-worker.js.
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { box } from './sealbox.mjs';
import { q } from './db.mjs';
import { resolve, decide } from './policy.mjs';
const hash = (s) => createHash('sha256').update(s).digest('hex');
let timer,
  keys,
  sealer,
  origin,
  running = false;
const fail = () => Object.assign(Error('Check your phone notification settings or team policy.'), { status: 400 });
// Only send to supported browser infrastructure. Never follow an arbitrary callback.
export function check(sub) {
  if (
    typeof sub?.endpoint !== 'string' ||
    sub.endpoint.length > 2048 ||
    !/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[a-zA-Z0-9_:./-]+$/.test(
      sub.endpoint,
    ) ||
    !/^[A-Za-z0-9_-]{87}$/.test(sub.keys?.p256dh) ||
    !/^[A-Za-z0-9_-]{22}$/.test(sub.keys?.auth)
  )
    throw fail();
  return { endpoint: sub.endpoint, keys: { auth: sub.keys.auth, p256dh: sub.keys.p256dh } };
}
// Stable installation keys stay on this Admin. No registration with DreamSuite.
export function start(c) {
  if (!c.origin.startsWith('https://')) return;
  origin = c.origin;
  sealer = box(c.data, 'phones.key');
  const file = join(c.data, 'push-identity.json');
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(generateVAPIDKeys()), { mode: 0o600, flag: 'wx' });
  keys = JSON.parse(readFileSync(file, 'utf8'));
  timer = setInterval(() => void sweep().catch(() => {}), 30000);
  timer.unref();
}
// Cancel periodic work on shutdown.
export function stop() {
  clearInterval(timer);
  keys = null;
}
// Send one category. Notification actions never perform the requested work.
async function send(sub, category) {
  return sendNotification(sub, category, { TTL: 180, timeout: 6000, vapidDetails: { ...keys, subject: origin } });
}
// Per-account opt in, replace and remove. Always permit unsubscribe.
export async function manage(s, a) {
  if (!keys || s.role === 'client') return { available: false };
  if (a.action === 'remove') {
    await q('DELETE FROM phone_subscriptions WHERE account=$1 AND id=$2', [s.id, hash(String(a.endpoint))]);
    return { removed: true };
  }
  const allowed = decide((await resolve(s.id)).rules, 'phone-alerts');
  if (!a.action)
    return {
      available: allowed,
      key: allowed ? keys.publicKey : null,
      registered:
        !!a.endpoint &&
        (await q('SELECT id FROM phone_subscriptions WHERE account=$1 AND id=$2', [s.id, hash(String(a.endpoint))]))
          .length > 0,
    };
  if (!allowed || a.action !== 'enable') throw fail();
  const sub = check(a.sub);
  const id = hash(sub.endpoint);
  s.vault.stepUp(String(a.code || ''), 'web_phone');
  try {
    await send(sub, 'test');
  } catch {
    throw fail();
  }
  const added = await q(
    `INSERT INTO phone_subscriptions(id,account,secret) SELECT $1,$2,$3 WHERE (SELECT count(*) FROM phone_subscriptions WHERE account=$2)<5 ON CONFLICT(id) DO UPDATE SET secret=excluded.secret WHERE phone_subscriptions.account=excluded.account RETURNING id`,
    [id, s.id, sealer.seal(id + s.id, JSON.stringify(sub))],
  );
  if (!added.length) throw fail();
  return { registered: true };
}
// Include only open items owned by this account or pending its independent approval.
export async function pending(a) {
  const rows = await q(
    `SELECT 'contracts' AS kind,r.id AS item FROM contract_reviews r JOIN devices d ON d.id=r.device WHERE d.account=$1 AND d.unlinked IS NULL AND r.state='waiting' AND r.expires>now()
 UNION ALL SELECT 'devices',w.id FROM remote_work w JOIN devices d ON d.id=w.device WHERE d.account=$1 AND d.unlinked IS NULL AND w.state='ready' AND w.expires>now()
 UNION ALL SELECT 'jobs',j.id::text FROM jobs j JOIN devices d ON d.id=j.device WHERE d.account=$1 AND d.unlinked IS NULL AND j.state='waiting' AND j.expires>now()
 UNION ALL SELECT 'policy',r.id::text FROM ea_requests r JOIN ea_active p ON (p.version=r.version OR r.kind='lesson') WHERE r.author<>$1 AND state='pending' AND created>now()-interval '7 days' AND (($2 AND ea_by IS NULL AND security_by IS DISTINCT FROM $1) OR ($3 AND security_by IS NULL AND ea_by IS DISTINCT FROM $1))
 UNION ALL SELECT CASE WHEN kind='mission' THEN 'missions' WHEN kind='devices' THEN 'devices' ELSE 'bell' END,id::text FROM bells WHERE account=$1 AND NOT read ORDER BY 1,2 LIMIT 100`,
    [a.account, a.ea, a.officer],
  );
  return rows;
}
// Persist delivered identifiers only as hashes. Coalesce duplicates, retry transient errors.
async function sweep() {
  if (running) return;
  running = true;
  try {
    const rows = await q(
      "SELECT p.*,a.ea,a.officer FROM phone_subscriptions p JOIN accounts a ON a.id=p.account WHERE NOT a.disabled AND a.role<>'client' ORDER BY p.checked NULLS FIRST LIMIT 30",
    );
    for (const a of rows) {
      if (!keys) break;
      await q('UPDATE phone_subscriptions SET checked=now() WHERE id=$1', [a.id]);
      if (!decide((await resolve(a.account)).rules, 'phone-alerts')) continue;
      const items = await pending(a);
      const stamp = items.map((r) => hash(r.kind + r.item));
      const fresh = items.filter((_, i) => !a.stamp.includes(stamp[i]));
      try {
        for (const kind of new Set(fresh.map((item) => item.kind))) {
          if (
            !(
              await q('SELECT 1 FROM phone_subscriptions WHERE account=$1 AND id=$2 AND secret=$3', [
                a.account,
                a.id,
                a.secret,
              ])
            ).length
          )
            break;
          await send(check(JSON.parse(sealer.open(a.id + a.account, a.secret))), kind);
        }
        if (a.stamp !== stamp.join(','))
          await q('UPDATE phone_subscriptions SET stamp=$2 WHERE id=$1', [a.id, stamp.join(',')]);
      } catch (e) {
        if ([404, 410].includes(e.statusCode)) await q('DELETE FROM phone_subscriptions WHERE id=$1', [a.id]);
      }
    }
  } finally {
    running = false;
  }
}

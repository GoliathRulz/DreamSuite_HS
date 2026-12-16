// rules.mjs - the Rules of Behavior: before anyone uses the Admin suite they read and accept the current Rules, and
// again whenever the text changes. Every version is kept, with who accepted which and when; the Owner changes the
// text (with a fresh 2FA Auth Code) and sees who has accepted. Until a person accepts, every command but the few the
// Rules page needs answers 403 with rules: true, and the page moves them to the Rules.
// Flow: server start -> load() puts the first version in when there is none; routes.mjs asks gate(s, command) before
// each command; the Rules page calls web_rules, web_rules_accept and (Owner) web_rules_set and web_rules_accepts.
// Works with: lib/db.mjs (rules_texts, rules_accepts), lib/routes.mjs, lib/audit.mjs, web/public/rules.js,
// web/public/bridge.js (the move to the Rules page), docs/WEB-EDITION.md.
import { q } from './db.mjs';
import { log } from './audit.mjs';

// The first version, put in when the table is empty. The Owner can change it on the Rules page.
export const FIRST = `DreamSuite Rules of Behavior

By using this Admin suite I agree to these rules.

1. I will do the right thing and use it only for our team's work.
2. I will respect other people's privacy. I will not share anyone's personal data: no Social Security numbers, card or bank numbers, phone numbers, home addresses, email addresses or health details.
3. I will not share code, keys, passwords, tokens or other sensitive data in chat or anywhere here. Code belongs in GitHub; keys belong in each PC's own vault.
4. I will treat everyone with respect: no harassment, threats or hateful words.
5. I will report a message that breaks these rules with its Report button.
6. I will keep my passphrase, recovery codes and authenticator app to myself.

About team chat: messages are text only. The server refuses a message that looks like code, a key or personal data, but no filter catches everything, so these rules matter. A reported message is hidden at once until the Owner or an Admin looks at it. Every message is deleted for good 7 days after it is sent. The database host's own backups can keep a copy a little longer (on Render, point-in-time recovery keeps 3 days on Hobby workspaces and 7 days on Pro and up, and its logical backups are kept 7 days); in those backups every message stays sealed with a key the database never holds.

When these rules change, everyone reads and accepts the new version before going on.`;

// The commands a person may use before accepting: who they are, the Rules themselves, and leaving.
export const FREE = ['web_whoami', 'web_rules', 'web_rules_accept', 'web_signout_all'];

// An error with an HTTP status and a sentence for the person.
const fail = (status, msg) => Object.assign(new Error(msg), { status });

let current = null; // { version, body, made }

// Reads the newest version, putting the first one in when there is none (server start and after a change).
export async function load() {
  let r = await q('SELECT version, body, made FROM rules_texts ORDER BY version DESC LIMIT 1');
  if (!r.length) {
    await q('INSERT INTO rules_texts (body) VALUES ($1)', [FIRST]);
    r = await q('SELECT version, body, made FROM rules_texts ORDER BY version DESC LIMIT 1');
  }
  current = r[0];
  return current;
}

// True when this session's person has accepted the current version. The answer is kept on the session.
export async function accepted(s) {
  if (!current) await load();
  if (s.rulesOk === current.version) return true;
  const r = await q('SELECT 1 FROM rules_accepts WHERE account = $1 AND version = $2', [s.id, current.version]);
  if (r.length) s.rulesOk = current.version;
  return r.length > 0;
}

// Refuses a command until the person has accepted the current Rules (the Rules page's own commands pass).
export async function gate(s, command) {
  if (FREE.includes(command) || (await accepted(s))) return;
  throw Object.assign(fail(403, 'Read and accept the Rules of Behavior first.'), { rules: true });
}

// The current Rules, whether this person has accepted them, and whether they may change them (the Owner).
export async function view(s) {
  if (!current) await load();
  return {
    version: current.version,
    body: current.body,
    made: current.made,
    accepted: await accepted(s),
    owner: s.role === 'owner',
  };
}

// Records that this person accepted the version they read (an older version than the current one is refused).
export async function accept(s, { version }, ip) {
  if (!current) await load();
  if (Number(version) !== current.version)
    throw fail(409, 'The Rules changed while you were reading. Read the new version, then accept it.');
  await q('INSERT INTO rules_accepts (account, version) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
    s.id,
    current.version,
  ]);
  s.rulesOk = current.version;
  await log(s.id, 'rules accepted', true, 'version ' + current.version, ip);
  return view(s);
}

// THE OWNER ONLY, with a fresh 2FA Auth Code: a new version of the Rules. Everyone accepts it again.
export async function set(s, { body, code }, ip) {
  if (s.role !== 'owner') throw fail(403, 'Only the Owner changes the Rules of Behavior.');
  const t = String(body || '')
    .replace(/\r\n/g, '\n')
    // eslint-disable-next-line no-control-regex -- refuses control characters in the rules text, on purpose
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .trim();
  if (t.length < 50 || t.length > 20000) throw fail(400, 'The Rules need 50 to 20,000 characters.');
  s.vault.stepUp(String(code || ''), 'web_rules_set');
  await q('INSERT INTO rules_texts (body, made_by) VALUES ($1, $2)', [t, s.id]);
  await load();
  await log(s.id, 'rules changed', true, 'version ' + current.version, ip);
  return view(s);
}

// THE OWNER ONLY: every active person with the newest version they accepted and when.
export async function accepts(s) {
  if (s.role !== 'owner') throw fail(403, 'Only the Owner sees who accepted the Rules.');
  if (!current) await load();
  const rows = await q(
    `SELECT a.name, max(r.version) AS version, max(r.at) AS at
       FROM accounts a LEFT JOIN rules_accepts r ON r.account = a.id
      WHERE NOT a.disabled GROUP BY a.name ORDER BY a.name`,
  );
  return {
    version: current.version,
    people: rows.map((r) => ({ name: r.name, version: r.version, at: r.at, current: r.version === current.version })),
  };
}

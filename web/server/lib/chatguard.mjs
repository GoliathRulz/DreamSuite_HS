// chatguard.mjs - the guardrails every team chat message passes on the server before it is saved. A message is
// refused, with a plain reason and never an echo of what it found, when it looks like code, a key or password, or
// personal data (Social Security numbers, card numbers, bank and other long account numbers, phone numbers, email
// addresses). No filter catches everything; the Rules of Behavior and Report cover the rest.
// Flow: chat.mjs send() -> check(text, secretKinds) -> null (fine) or the reason; pure, so the tests feed it lines.
// Works with: lib/chat.mjs, lib/core.mjs (secretKinds: the desktop's own key scanner), web/test/chat.test.mjs.

// The longest message, in characters.
export const MAX = 2000;

// Lines that read like program text: a statement ending, a block brace, a tag, or a keyword at the start.
const CODE_LINE =
  /(;\s*$|[{}]\s*$|^\s*[{}]|^\s*<\/?[a-z][\w-]*(\s[^>]*)?>|=>|^\s*(function|const|let|var|import|export|return|def|class|public|private|static|fn|pub|use|package|#include|SELECT|INSERT|UPDATE|DELETE|CREATE)\b|^\s*(if|for|while|switch)\s*\(.*\)\s*\{?\s*$)/i;

// Key, token and password shapes the desktop scanner does not hold, as [name, pattern].
const SECRETS = [
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['an AI service key', /\bsk-(ant-)?[A-Za-z0-9_-]{20,}/],
  ['a payment service key', /\b[rs]k_(live|test)_[A-Za-z0-9]{16,}/],
  ['a sign-in token', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['a password or key', /\b(pass(word|wd|phrase)?|secret|api[_-]?key|token|client[_-]?secret)\s*[:=]\s*\S{6,}/i],
  ['a long key-like string', /\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Za-z])[A-Za-z0-9+/_-]{40,}\b/],
];

// True when a run of digits passes the Luhn check card numbers use.
function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

// The personal data shapes, as [name, test].
const PERSONAL = [
  ['a Social Security number', (t) => /\b\d{3}-\d{2}-\d{4}\b/.test(t)],
  [
    'a card number',
    (t) =>
      (t.match(/\b\d(?:[ -]?\d){12,18}\b/g) || []).some((m) => {
        const d = m.replace(/\D/g, '');
        return d.length >= 13 && d.length <= 19 && luhn(d);
      }),
  ],
  ['an email address', (t) => /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/.test(t)],
  ['a phone number', (t) => /(^|[^\d])(\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/.test(t)],
  ['a bank account number (IBAN)', (t) => /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/.test(t)],
  ['a long account or ID number', (t) => /(^|[^\d])\d{9,}(?!\d)/.test(t.replace(/[ -](?=\d)/g, ''))],
];

// Checks one message. Returns null when it may be saved, or the reason in plain words. `secretKinds` is the
// desktop's own key scanner (from the core add-on); without it only this file's shapes are checked.
export function check(text, secretKinds) {
  const t = String(text ?? '');
  if (!t.trim()) return 'Type a message first.';
  if (t.length > MAX) return 'Keep a message under ' + MAX + ' characters.';
  // eslint-disable-next-line no-control-regex -- refuses control characters in a message, on purpose
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(t))
    return 'That message has characters chat does not take.';
  if (/```|~~~/.test(t)) return 'Chat does not take code. Share code through GitHub instead.';
  const lines = t.split('\n').filter((l) => l.trim());
  const codeLines = lines.filter((l) => CODE_LINE.test(l)).length;
  if (codeLines >= 3 || (codeLines >= 2 && codeLines * 2 >= lines.length))
    return 'That looks like code. Chat does not take code: share it through GitHub instead.';
  const kinds = typeof secretKinds === 'function' ? secretKinds(t) : [];
  if (kinds.length)
    return 'That looks like a key (' + kinds[0] + '). Never share keys in chat; keep them in your vault.';
  for (const [name, re] of SECRETS)
    if (re.test(t)) return 'That looks like ' + name + '. Never share keys or passwords in chat.';
  for (const [name, test] of PERSONAL)
    if (test(t)) return 'That looks like ' + name + '. Chat does not take personal data (Rules of Behavior, rule 2).';
  return null;
}

// The personal data shapes as replaceable patterns, for redact().
const REDACT = [
  /\b\d{3}-\d{2}-\d{4}\b/g,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g,
  /(\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g,
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g,
  /\b\d(?:[ -]?\d){8,18}\b/g,
];

// A copy of a text with personal data shapes (Social Security, email, phone, IBAN, card and long numbers) and any
// key the scanner finds replaced by [removed], for text that leaves the server for an AI agent.
export function redact(text, secretKinds) {
  let t = String(text ?? '');
  for (const re of REDACT) t = t.replace(re, '[removed]');
  if (typeof secretKinds === 'function')
    t = t
      .split('\n')
      .map((l) => (secretKinds(l).length ? '[removed]' : l))
      .join('\n');
  return t;
}

// guard.mjs - keeps secrets out of the text people and agents write into the Admin suite (Mission briefs, work items,
// later team chat). The web Admin never holds keys (docs/THREAT-MODEL.md), so text that looks like a key, a token, a
// private key or a password line is refused with a plain sentence, before it is saved or logged. It is a net, not a
// proof: it catches the common shapes that leak by accident (the same families GitHub secret scanning names), and the
// person is told what to take out.
// Flow: lib/work.mjs (and later lib/chat.mjs) call secretsIn(text) or refuseSecrets(text, where) before any write.
// Works with: lib/work.mjs, docs/THREAT-MODEL.md, web/test/web.test.mjs.

// Each shape with the words the person sees. Kept narrow so ordinary writing never trips it.
const SHAPES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'a GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}\b/, 'a GitHub token'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/, 'an AWS access key'],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b/, 'an API key'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}\b/, 'a Slack token'],
  [/\brnd_[A-Za-z0-9]{20,}\b/, 'a Render API key'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'a Google API key'],
  [/\b(?:SG|re)\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/, 'an email service key'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'a sign-in token'],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@/]+@/i, 'an address with a password in it'],
  [/\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S{6,}/i, 'a password or key written out'],
];

// The words for the first secret-looking thing in the text, or '' when none.
export function secretsIn(text) {
  const t = String(text || '');
  for (const [re, words] of SHAPES) if (re.test(t)) return words;
  return '';
}

// Throws a 400 with a plain sentence when the text holds something that looks like a secret.
export function refuseSecrets(text, where) {
  const w = secretsIn(text);
  if (w)
    throw Object.assign(
      new Error(
        'This ' +
          where +
          ' looks like it holds ' +
          w +
          ". Take it out: keys stay in each PC's vault, never in the Admin.",
      ),
      { status: 400 },
    );
}

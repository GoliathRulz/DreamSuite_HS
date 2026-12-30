// Flow: Validate model assignments, resolve the requested provider and record usage.
// Works with: ./claude.mjs, ./gemini.mjs, ./openai.mjs.
// harness/ai/roles.mjs - WHICH AI DOES WHAT: one file, ai.roles.json at the top of the repository, names the provider
// for each job (art, code, QC) or one provider for all, and which environment variable holds each provider's key.
// The kit is AI agnostic: a tool, an agent or the runner asks for a ROLE ("qc"), never for a provider, so moving QC
// from
// one provider to another is one edit in that file.
//
// THE FILE (harness/ai/README.md has it whole):
//   { "v": 1,
//     "all": "claude",                          optional: one provider for every role; a role named below wins over it
//     "roles": { "art": "gemini", "code": "claude", "qc": "claude" },
//     "providers": {
//       "claude": { "model": "<a model name from the provider's docs>", "keyEnv": "ANTHROPIC_API_KEY" },
//       "gemini": { "model": "<a model name from the provider's docs>", "keyEnv": "GEMINI_API_KEY" } } }
//
// THE LOCKS: a key is never in this file, in a log, on a page or in an answer. The file names only the environment
// variable that holds it; a field that looks like a key ("key", "apiKey", "token", "secret") is refused, and so is a
// value shaped like one. The model is the owner's choice, typed from the provider's own docs: the kit names none, so it
// never goes stale. Every ask is logged as its tokens (never its text) to the Admin's folder, ai-usage-YYYY-MM.jsonl.
//
// THE PROVIDERS: claude, gemini, openai and local (harness/ai/claude.mjs, gemini.mjs, openai.mjs, local.mjs). An
// adapter
// is one file with request(config, ask) and answer(json); adding one is that file and one line in ADAPTERS. local is a
// model on the owner's own machine (LM Studio, Ollama): it also takes "url", which must be this machine or a private
// address (W-21), and its token's variable (LOCAL_AI_TOKEN by default).
import fs from 'node:fs';
import path from 'node:path';
import * as claude from './claude.mjs';
import * as gemini from './gemini.mjs';
import * as openai from './openai.mjs';
import * as local from './local.mjs';

// Role definitions exposed by the project.
export const AI_ROLES = Object.freeze([
  { id: 'art', name: 'Art', line: 'Pictures, icons, reference sheets and the look of things.' },
  { id: 'code', name: 'Code', line: 'Writing and changing the code.' },
  { id: 'qc', name: 'QC', line: 'Checking the work: reviews, tests to add, what could break.' },
]);
// Known role identifiers used during validation.
const ROLE_IDS = AI_ROLES.map((r) => r.id);
// Provider implementations available for requests.
export const ADAPTERS = Object.freeze({ claude, gemini, openai, local });
// Accepted provider names in role settings.
export const PROVIDERS = Object.freeze(Object.keys(ADAPTERS));
// Default credential variable for each provider.
export const DEFAULT_KEY_ENV = Object.freeze({ claude: 'ANTHROPIC_API_KEY', gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', local: 'LOCAL_AI_TOKEN' });
// Configuration file for project model assignments.
export const FILE = 'ai.roles.json';
// Required syntax for an environment variable name.
const ENV_NAME = /^[A-Z][A-Z0-9_]{2,63}$/;
// Accepted characters in a model identifier.
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,99}$/;
// Fields that could accidentally persist credentials.
const KEYISH_FIELD = /^(key|apikey|api_key|token|secret|password)$/i;
/** Shapes of real keys, so one pasted into the file by mistake is refused rather than kept. */
const KEYISH_VALUE = /^(sk-|sk_|AIza|ghp_|xox[abp]-)|^[A-Za-z0-9_-]{40,}$/;
export const MAX_PROMPT = 200000;
export const MAX_OUT = 64000;
const TIMEOUT_MS = 120000;

/** Checks the file as read: { config, problems }. A config with problems is still returned, with the bad parts left
 * out. */
export function cleanRoles(raw) {
  const problems = [];
  const config = { v: 1, all: null, roles: {}, providers: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { config, problems: ['the file is not a JSON object'] };
  (function walk(v, at) {
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (KEYISH_FIELD.test(k)) problems.push(at + k + ': a key never goes in this file; name its environment variable in keyEnv');
      else if (typeof x === 'string' && KEYISH_VALUE.test(x) && k !== 'model' && k !== 'keyEnv') problems.push(at + k + ': this looks like a key; put it in an environment variable and name that variable instead');
      else walk(x, at + k + '.');
    }
  }(raw, ''));
  for (const [name, p] of Object.entries(raw.providers || {})) {
    if (!PROVIDERS.includes(name)) { problems.push('providers.' + name + ': not a provider this kit has (' + PROVIDERS.join(', ') + ')'); continue; }
    const model = String((p && p.model) || '').trim();
    const keyEnv = String((p && p.keyEnv) || DEFAULT_KEY_ENV[name]).trim();
    if (!MODEL_NAME.test(model) || KEYISH_VALUE.test(model)) { problems.push('providers.' + name + '.model: type the model name from the provider\'s docs'); continue; }
    if (!ENV_NAME.test(keyEnv)) { problems.push('providers.' + name + '.keyEnv: an environment variable name in capitals, like ' + DEFAULT_KEY_ENV[name]); continue; }
    if (name === 'local') {
      const url = String((p && p.url) || '').trim();
      if (!local.localUrlOk(url)) { problems.push('providers.local.url: the address of the model on this machine or a private one, like http://127.0.0.1:1234 (never a public host)'); continue; }
      // auth "none": a server with no login (Ollama's local server ignores keys), only ever on this machine's loopback.
      const auth = p && p.auth != null ? String(p.auth) : 'token';
      if (auth !== 'token' && auth !== 'none') { problems.push('providers.local.auth: "token" (the default) or "none"'); continue; }
      if (auth === 'none' && !local.loopbackUrlOk(url)) { problems.push('providers.local.auth: "none" only for a server on this machine (127.0.0.1, localhost or ::1): one with no login on a network address lets anyone there use it'); continue; }
      config.providers[name] = auth === 'none' ? { model, keyEnv, url, auth } : { model, keyEnv, url };
      continue;
    }
    config.providers[name] = { model, keyEnv };
  }
  if (raw.all != null && raw.all !== '') {
    if (!config.providers[raw.all]) problems.push('all: "' + raw.all + '" has no entry under providers');
    else config.all = raw.all;
  }
  for (const [role, name] of Object.entries(raw.roles || {})) {
    if (!ROLE_IDS.includes(role)) { problems.push('roles.' + role + ': the roles are ' + ROLE_IDS.join(', ')); continue; }
    if (!config.providers[name]) { problems.push('roles.' + role + ': "' + name + '" has no entry under providers'); continue; }
    config.roles[role] = name;
  }
  return { config, problems };
}

/** Reads ai.roles.json from the repository: { found, config, problems }. */
export function readRoles(root) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.join(root, FILE), 'utf8')); } catch (err) {
    if (err.code === 'ENOENT') return { found: false, config: cleanRoles({}).config, problems: [] };
    return { found: true, config: cleanRoles({}).config, problems: [FILE + ' is not valid JSON'] };
  }
  return Object.assign({ found: true }, cleanRoles(raw));
}

/** The provider a role uses: its own line, else "all", else null. */
export function providerFor(config, role) {
  const name = config.roles[role] || config.all;
  return name && config.providers[name] ? Object.assign({ name }, config.providers[name]) : null;
}

/** What a page may see: each role's provider, model, key variable and whether that variable is set here. Never a
 * key. */
export function rolesView(config, env) {
  const e = env || process.env;
  return AI_ROLES.map((r) => {
    const p = providerFor(config, r.id);
    return { id: r.id, name: r.name, line: r.line, provider: p ? p.name : null, model: p ? p.model : null, keyEnv: p ? p.keyEnv : null, keySet: !!(p && (p.auth === 'none' || e[p.keyEnv])) };
  });
}

/** Takes any text the key could be in out of an error before it is shown or kept. */
export function scrub(text, key) {
  let t = String(text || '').slice(0, 300);
  if (key) t = t.split(key).join('[key]');
  return t.replace(/(sk-|AIza)[A-Za-z0-9_-]{8,}/g, '[key]');
}

/**
 * Asks the AI for a role: { ok, text, provider, model, usage: { in, out } } or { ok: false, reason, detail? }.
 * opts: { env, fetch, usageDir, now }. The prompt and answer are never logged; their token counts are, when usageDir is
 * given.
 */
export async function ask(config, role, q, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const doFetch = o.fetch || globalThis.fetch;
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  if (!ROLE_IDS.includes(role)) return { ok: false, reason: 'role' };
  const p = providerFor(config, role);
  if (!p) return { ok: false, reason: 'no-provider', detail: 'name a provider for ' + role + ' in ' + FILE };
  const key = p.auth === 'none' ? '' : env[p.keyEnv];
  if (!key && p.auth !== 'none') return { ok: false, reason: 'no-key', detail: p.keyEnv + ' is not set in this environment' };
  const prompt = String((q && q.prompt) || '');
  if (!prompt) return { ok: false, reason: 'empty' };
  if (prompt.length > MAX_PROMPT) return { ok: false, reason: 'too-long' };
  const maxTokens = Math.max(1, Math.min(MAX_OUT, Math.floor(Number(q.maxTokens) || 4096)));
  const adapter = ADAPTERS[p.name];
  let r;
  try { r = adapter.request({ model: p.model, key, url: p.url, auth: p.auth }, { system: q.system ? String(q.system) : '', prompt, maxTokens }); }
  catch (err) { return { ok: false, reason: 'bad-config', detail: scrub(err && err.message, key), provider: p.name }; }
  let res, body;
  try {
    res = await doFetch(r.url, { method: 'POST', headers: r.headers, body: JSON.stringify(r.body), signal: AbortSignal.timeout(TIMEOUT_MS) });
    body = await res.json().catch(() => null);
  } catch (err) { return { ok: false, reason: 'no-answer', detail: scrub(err && err.message, key), provider: p.name }; }
  if (!res.ok) return { ok: false, reason: 'provider-' + res.status, detail: scrub(body && (body.error && (body.error.message || body.error.status)) || '', key), provider: p.name };
  const a = adapter.answer(body);
  if (o.usageDir && a.usage) logUsage(o.usageDir, { at: new Date(now()).toISOString(), role, provider: p.name, model: p.model, in: a.usage.in, out: a.usage.out, ok: a.ok });
  if (!a.ok) return { ok: false, reason: a.reason, provider: p.name, model: p.model, usage: a.usage };
  return { ok: true, text: a.text, provider: p.name, model: p.model, usage: a.usage, stop: a.stop };
}

// Locate the usage ledger for this project.
function usageFile(dir, when) { return path.join(dir, 'ai-usage-' + when.slice(0, 7) + '.jsonl'); }
// Append the recorded model usage to the ledger.
function logUsage(dir, row) {
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.appendFileSync(usageFile(dir, row.at), JSON.stringify(row) + '\n', { mode: 0o600 }); } catch (err) { /* a usage line that cannot be written never fails the ask */ }
}

/** This month's tokens by role and provider, from the usage log: { month, rows: [{ role, provider, model, asks, in,
 * out }] }. */
export function usageView(dir, nowMs) {
  const month = new Date(nowMs || Date.now()).toISOString().slice(0, 7);
  const by = new Map();
  let text = '';
  try { text = fs.readFileSync(path.join(dir, 'ai-usage-' + month + '.jsonl'), 'utf8'); } catch (err) { text = ''; }
  for (const line of text.split('\n')) {
    if (!line) continue;
    let r; try { r = JSON.parse(line); } catch (err) { continue; }
    const k = r.role + '|' + r.provider + '|' + r.model;
    const x = by.get(k) || { role: r.role, provider: r.provider, model: r.model, asks: 0, in: 0, out: 0 };
    x.asks += 1; x.in += Number(r.in) || 0; x.out += Number(r.out) || 0;
    by.set(k, x);
  }
  return { month, rows: Array.from(by.values()) };
}

// Flow: Validate local service settings before submitting a model request.
// Works with: ./openai.mjs.
// harness/ai/local.mjs - the LOCAL adapter (rule W-21): a model on the owner's own machine, through the
// OpenAI-compatible Chat Completions route that LM Studio, Ollama and llama.cpp's server all offer. It costs no money
// a call, so routine roles can go to it; it is still a model, so rules decide first (W-20, "rules before models").
//
// THE LOCKS: the address must be this machine or a private one (127.x, ::1, localhost, 10.x, 172.16-31.x, 192.168.x, a
// WSL or LAN link), written as a literal, never a public host: a prompt never leaves the owner's network. A token is
// required (LM Studio's Require Authentication; name its variable in keyEnv, LOCAL_AI_TOKEN by default) and goes
// only in
// the Authorization header. A server with no login at all (Ollama's local server ignores any key) may set auth "none",
// and then only on this machine's loopback address, never a network one. No tools and no MCP fields are ever sent, so
// the model cannot call anything.
import { answer as openaiAnswer } from './openai.mjs';

// Private address ranges allowed for local model endpoints.
const PRIVATE_V4 = [/^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./];

/** True for an http(s) address on this machine or a private network, with no user, password, path tricks or query. */
export function localUrlOk(url) {
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (u.username || u.password || u.search || u.hash) return false;
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1') return true;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) && PRIVATE_V4.some((r) => r.test(h));
}

/** True only for this machine's own loopback address (127.x, localhost or ::1), with the same checks as localUrlOk. */
export function loopbackUrlOk(url) {
  if (!localUrlOk(url)) return false;
  const h = new URL(String(url)).hostname.replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || /^127\./.test(h);
}

/** The Chat Completions request for one ask: its url, headers (the token, unless auth is "none") and body. */
export function request(cfg, q) {
  if (!localUrlOk(cfg.url)) throw new Error('the local provider\'s url must be this machine or a private address');
  if (cfg.auth === 'none' && !loopbackUrlOk(cfg.url)) throw new Error('a local provider with no login is asked only on this machine');
  const messages = [];
  if (q.system) messages.push({ role: 'system', content: q.system });
  messages.push({ role: 'user', content: q.prompt });
  const base = String(cfg.url).replace(/\/+$/, '').replace(/\/v1$/, '');
  const headers = cfg.auth === 'none' ? { 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key };
  return { url: base + '/v1/chat/completions', headers, body: { model: cfg.model, messages, max_tokens: q.maxTokens, stream: false } };
}

export const answer = openaiAnswer;

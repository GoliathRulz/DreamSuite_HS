// harness/ai/local.mjs - the LOCAL adapter (rule W-21): a model on the owner's own machine, through the
// OpenAI-compatible Chat Completions route that LM Studio, Ollama and llama.cpp's server all offer. It costs no money
// a call, so routine roles can go to it; it is still a model, so rules decide first (W-20, "rules before models").
//
// THE LOCKS: the address must be this machine or a private one (127.x, ::1, localhost, 10.x, 172.16-31.x, 192.168.x, a
// WSL or LAN link), written as a literal, never a public host: a prompt never leaves the owner's network. A token is
// required (LM Studio's Require Authentication; name its variable in keyEnv, LOCAL_AI_TOKEN by default) and goes only in
// the Authorization header. No tools and no MCP fields are ever sent, so the model cannot call anything.
import { answer as openaiAnswer } from './openai.mjs';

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

export function request(cfg, q) {
  if (!localUrlOk(cfg.url)) throw new Error('the local provider\'s url must be this machine or a private address');
  const messages = [];
  if (q.system) messages.push({ role: 'system', content: q.system });
  messages.push({ role: 'user', content: q.prompt });
  const base = String(cfg.url).replace(/\/+$/, '').replace(/\/v1$/, '');
  return { url: base + '/v1/chat/completions', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key }, body: { model: cfg.model, messages, max_tokens: q.maxTokens, stream: false } };
}

export const answer = openaiAnswer;

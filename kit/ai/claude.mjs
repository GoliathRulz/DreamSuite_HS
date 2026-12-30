// Flow: Translate prompts into claude requests and return the generated answer.
// Works with: the project role configuration and provider adapters.
// harness/ai/claude.mjs - the Claude adapter: one request to the Messages API over plain https (the kit has no
// packages to install, so it calls the API directly). The key goes in the x-api-key header and nowhere else.
// A "refusal" stop is an answer the model declined to give: it comes back as { ok: false, reason: 'refused' }.
export const URL = 'https://api.anthropic.com/v1/messages';
export const API_VERSION = '2026-10-21';

// Build a provider request from the selected role and prompt.
export function request(cfg, q) {
  const body = { model: cfg.model, max_tokens: q.maxTokens, messages: [{ role: 'user', content: q.prompt }] };
  if (q.system) body.system = q.system;
  return { url: URL, headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': API_VERSION }, body };
}

// Extract the assistant response from the provider payload.
export function answer(j) {
  if (!j || !Array.isArray(j.content)) return { ok: false, reason: 'bad-answer' };
  const usage = j.usage ? { in: Number(j.usage.input_tokens) || 0, out: Number(j.usage.output_tokens) || 0 } : null;
  if (j.stop_reason === 'refusal') return { ok: false, reason: 'refused', usage };
  const text = j.content.filter((b) => b && b.type === 'text').map((b) => b.text).join('');
  return { ok: true, text, usage, stop: j.stop_reason === 'max_tokens' ? 'cut-short' : 'done' };
}

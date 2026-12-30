// Flow: Translate prompts into openai requests and return the generated answer.
// Works with: the project role configuration and provider adapters.
// harness/ai/openai.mjs - the OpenAI adapter: one Chat Completions request over plain https. The key goes in the
// Authorization header and nowhere else. A refusal (the message's refusal field) or a content_filter stop comes back as
// { ok: false, reason: 'refused' }.
export const URL = 'https://api.openai.com/v1/chat/completions';

// Build a provider request from the selected role and prompt.
export function request(cfg, q) {
  const messages = [];
  if (q.system) messages.push({ role: 'system', content: q.system });
  messages.push({ role: 'user', content: q.prompt });
  return { url: URL, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key }, body: { model: cfg.model, messages, max_completion_tokens: q.maxTokens } };
}

// Extract the assistant response from the provider payload.
export function answer(j) {
  if (!j || !Array.isArray(j.choices)) return { ok: false, reason: 'bad-answer' };
  const usage = j.usage ? { in: Number(j.usage.prompt_tokens) || 0, out: Number(j.usage.completion_tokens) || 0 } : null;
  const c = j.choices[0];
  if (!c || !c.message) return { ok: false, reason: 'bad-answer', usage };
  if (c.message.refusal || c.finish_reason === 'content_filter') return { ok: false, reason: 'refused', usage };
  return { ok: true, text: typeof c.message.content === 'string' ? c.message.content : '', usage, stop: c.finish_reason === 'length' ? 'cut-short' : 'done' };
}

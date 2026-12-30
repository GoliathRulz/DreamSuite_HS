// Flow: Translate prompts into gemini requests and return the generated answer.
// Works with: the project role configuration and provider adapters.
// harness/ai/gemini.mjs - the Gemini adapter: one generateContent request over plain https. The key goes in the
// x-goog-api-key header, never in the address (an address can end up in a log). A blocked prompt or a SAFETY stop comes
// back as { ok: false, reason: 'refused' }.
export const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

// Build a provider request from the selected role and prompt.
export function request(cfg, q) {
  const body = { contents: [{ role: 'user', parts: [{ text: q.prompt }] }], generationConfig: { maxOutputTokens: q.maxTokens } };
  if (q.system) body.systemInstruction = { parts: [{ text: q.system }] };
  return { url: BASE + encodeURIComponent(cfg.model) + ':generateContent', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key }, body };
}

// Extract the assistant response from the provider payload.
export function answer(j) {
  if (!j || typeof j !== 'object') return { ok: false, reason: 'bad-answer' };
  const u = j.usageMetadata;
  const usage = u ? { in: Number(u.promptTokenCount) || 0, out: Number(u.candidatesTokenCount) || 0 } : null;
  if (j.promptFeedback && j.promptFeedback.blockReason) return { ok: false, reason: 'refused', usage };
  const c = Array.isArray(j.candidates) ? j.candidates[0] : null;
  if (!c) return { ok: false, reason: 'bad-answer', usage };
  if (c.finishReason === 'SAFETY' || c.finishReason === 'PROHIBITED_CONTENT' || c.finishReason === 'BLOCKLIST') return { ok: false, reason: 'refused', usage };
  const parts = (c.content && Array.isArray(c.content.parts)) ? c.content.parts : [];
  const text = parts.filter((x) => x && typeof x.text === 'string' && !x.thought).map((x) => x.text).join('');
  return { ok: true, text, usage, stop: c.finishReason === 'MAX_TOKENS' ? 'cut-short' : 'done' };
}

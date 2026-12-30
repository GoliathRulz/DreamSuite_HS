// Flow: Exercise ai behavior with controlled cases and report each assertion.
// Works with: ../console/auth.mjs, ../ai/roles.mjs, ../admin/server.mjs.
// harness/selftest/ai.mjs - the AI roles: the file's locks, the Claude and Gemini adapters against stand-in answers (no
// real provider is called, no key is needed), the usage log and the Admin's AI roles tile. Called by run.mjs.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import * as A from '../console/auth.mjs';
import { cleanRoles, readRoles, providerFor, rolesView, ask, usageView, scrub } from '../ai/roles.mjs';
import { createAdmin } from '../admin/server.mjs';

// Synthetic provider credential for redaction checks.
const KEY = 'sk-test-' + 'k'.repeat(40);
// Synthetic credential for the generation adapter.
const GKEY = 'AIza' + 'g'.repeat(35);
// Valid role mapping used by configuration checks.
const GOOD = { v: 1, all: 'claude', roles: { art: 'gemini' }, providers: { claude: { model: 'model-c', keyEnv: 'ANTHROPIC_API_KEY' }, gemini: { model: 'model-g', keyEnv: 'GEMINI_API_KEY' } } };

/** A stand-in fetch: records each request and answers with the next reply. */
function fakeFetch(replies) {
  const seen = [];
  const f = async (url, init) => {
    seen.push({ url, init, body: JSON.parse(init.body) });
    const r = replies.shift();
    if (r instanceof Error) throw r;
    return { ok: r.status < 400, status: r.status, json: async () => r.json };
  };
  f.seen = seen;
  return f;
}

// Exercise ai behavior against controlled fixture data.
export async function aiSelftest(check, temp) {
  console.log('\nThe AI roles');
  let c = cleanRoles({ providers: { claude: { model: 'm', keyEnv: 'K_EY', apiKey: KEY } } });
  check('a key written into ai.roles.json is refused', c.problems.some((p) => /never goes in this file/.test(p)));
  c = cleanRoles({ providers: { claude: { model: 'm', keyEnv: 'ANTHROPIC_API_KEY', note: KEY } } });
  check('  and so is a value shaped like a key under any name', c.problems.some((p) => /looks like a key/.test(p)));
  c = cleanRoles({ providers: { claude: { model: KEY } } });
  check('  and a key pasted in place of the model name', c.problems.some((p) => /model/.test(p)) && !c.config.providers.claude);
  c = cleanRoles({ roles: { code: 'mystery', design: 'claude' }, providers: { mystery: { model: 'x' } } });
  check('  an unknown provider, an unknown role and a role with no provider are each named', c.problems.length === 3);
  c = cleanRoles(GOOD);
  check('one provider for all, a role naming its own wins', c.problems.length === 0 && providerFor(c.config, 'art').name === 'gemini' && providerFor(c.config, 'qc').name === 'claude' && providerFor(c.config, 'code').model === 'model-c');
  const view = rolesView(c.config, { ANTHROPIC_API_KEY: KEY });
  check('the view names the key variable and whether it is set, never the key', view.find((r) => r.id === 'qc').keySet === true && view.find((r) => r.id === 'art').keySet === false && !JSON.stringify(view).includes(KEY));
  check('an error is scrubbed of the key', !scrub('bad key ' + KEY + ' given', KEY).includes(KEY) && !scrub('AIzaSyAbcdefghijklmnop', null).includes('AIzaSy'));

  const usageDir = path.join(temp, 'ai-usage');
  const env = { ANTHROPIC_API_KEY: KEY, GEMINI_API_KEY: GKEY };
  const now = () => Date.parse('2026-05-02T10:00:00Z');
  let f = fakeFetch([{ status: 200, json: { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Looks ' }, { type: 'text', text: 'fine.' }], stop_reason: 'end_turn', usage: { input_tokens: 12, output_tokens: 3 } } }]);
  let a = await ask(c.config, 'qc', { system: 'You review.', prompt: 'Review this secret plan', maxTokens: 100 }, { env, fetch: f, usageDir, now });
  const q = f.seen[0];
  check('claude: one Messages request, the key only in its header, the version set, no sampling fields', q.url === 'https://api.anthropic.com/v1/messages' && q.init.headers['x-api-key'] === KEY && q.init.headers['anthropic-version'] === '2026-10-21' && q.body.model === 'model-c' && q.body.system === 'You review.' && q.body.max_tokens === 100 && !('temperature' in q.body) && !q.url.includes(KEY) && !q.init.body.includes(KEY));
  check('  the text blocks are joined and the tokens counted', a.ok && a.text === 'Looks fine.' && a.usage.in === 12 && a.usage.out === 3 && a.provider === 'claude');
  f = fakeFetch([{ status: 200, json: { content: [], stop_reason: 'refusal', usage: { input_tokens: 5, output_tokens: 0 } } }]);
  a = await ask(c.config, 'code', { prompt: 'x' }, { env, fetch: f, usageDir, now });
  check('  a refusal is an answer declined, not an empty pass', !a.ok && a.reason === 'refused');
  f = fakeFetch([{ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key ' + KEY } } }]);
  a = await ask(c.config, 'code', { prompt: 'x' }, { env, fetch: f, usageDir, now });
  check('  a provider error says its status, with the key taken out', !a.ok && a.reason === 'provider-401' && !JSON.stringify(a).includes(KEY));
  f = fakeFetch([new Error('connect ECONNREFUSED')]);
  a = await ask(c.config, 'code', { prompt: 'x' }, { env, fetch: f, usageDir, now });
  check('  no answer at all is a failure, not a crash', !a.ok && a.reason === 'no-answer');

  f = fakeFetch([{ status: 200, json: { candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'A red barn.' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 4 } } }]);
  a = await ask(c.config, 'art', { system: 'You draw.', prompt: 'Describe a barn', maxTokens: 50 }, { env, fetch: f, usageDir, now });
  const g = f.seen[0];
  check('gemini: generateContent for the model, the key in its header and never in the address', g.url === 'https://generativelanguage.googleapis.com/v1beta/models/model-g:generateContent' && g.init.headers['x-goog-api-key'] === GKEY && !g.url.includes(GKEY) && g.body.systemInstruction.parts[0].text === 'You draw.' && g.body.generationConfig.maxOutputTokens === 50);
  check('  thought parts are left out of the answer', a.ok && a.text === 'A red barn.' && a.usage.out === 4);
  f = fakeFetch([{ status: 200, json: { candidates: [{ finishReason: 'SAFETY' }] } }, { status: 200, json: { promptFeedback: { blockReason: 'OTHER' } } }]);
  const s1 = await ask(c.config, 'art', { prompt: 'x' }, { env, fetch: f, now });
  const s2 = await ask(c.config, 'art', { prompt: 'x' }, { env, fetch: f, now });
  check('  a safety stop and a blocked prompt are both refusals', s1.reason === 'refused' && s2.reason === 'refused');

  // Synthetic credential for the chat adapter.
  const OKEY = 'sk-proj-' + 'o'.repeat(40);
  const oc = cleanRoles({ all: 'openai', providers: { openai: { model: 'model-o' } } }).config;
  f = fakeFetch([{ status: 200, json: { choices: [{ message: { role: 'assistant', content: 'All good.', refusal: null }, finish_reason: 'stop' }], usage: { prompt_tokens: 9, completion_tokens: 2 } } }, { status: 200, json: { choices: [{ message: { content: null, refusal: 'I cannot help with that.' }, finish_reason: 'stop' }] } }]);
  a = await ask(oc, 'code', { system: 'You code.', prompt: 'Fix it', maxTokens: 30 }, { env: { OPENAI_API_KEY: OKEY }, fetch: f, now });
  const o = f.seen[0];
  check('openai: Chat Completions, the key only in its bearer header, the system line first', o.url === 'https://api.openai.com/v1/chat/completions' && o.init.headers.Authorization === 'Bearer ' + OKEY && o.body.messages[0].role === 'system' && o.body.messages[1].content === 'Fix it' && o.body.max_completion_tokens === 30 && !o.init.body.includes(OKEY) && oc.providers.openai.keyEnv === 'OPENAI_API_KEY');
  check('  the answer and its tokens are read', a.ok && a.text === 'All good.' && a.usage.in === 9);
  a = await ask(oc, 'code', { prompt: 'x' }, { env: { OPENAI_API_KEY: OKEY }, fetch: f, now });
  check('  a refusal is an answer declined', !a.ok && a.reason === 'refused');

  // the local provider (W-21): a model on the owner's machine, never a public host
  const LKEY = 'lm-' + 'l'.repeat(20);
  const pub = cleanRoles({ roles: { qc: 'local' }, providers: { local: { model: 'qwen/qwen3-vl-8b', url: 'https://api.example.com' } } });
  check('local: a public address is refused', pub.problems.some((p) => /providers\.local\.url/.test(p)) && !pub.config.providers.local);
  check('  and so are a host name, a user in the address and a query', ['http://my-box:1234', 'http://u:p@127.0.0.1:1234', 'http://127.0.0.1:1234?x=1', 'file:///etc/passwd'].every((u) => cleanRoles({ providers: { local: { model: 'm', url: u } } }).problems.length === 1));
  const lc = cleanRoles({ roles: { qc: 'local' }, providers: { local: { model: 'qwen/qwen3-vl-8b', url: 'http://172.29.144.1:1234/' } } }).config;
  check('  a private address is kept, its token variable LOCAL_AI_TOKEN by default', lc.providers.local && lc.providers.local.url === 'http://172.29.144.1:1234/' && lc.providers.local.keyEnv === 'LOCAL_AI_TOKEN');
  f = fakeFetch([{ status: 200, json: { choices: [{ message: { content: 'Timeout in check:x.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 40, completion_tokens: 5 } } }]);
  a = await ask(lc, 'qc', { system: 'Read the log.', prompt: 'lines', maxTokens: 64 }, { env: { LOCAL_AI_TOKEN: LKEY }, fetch: f, now });
  const lq = f.seen[0];
  check('  one Chat Completions request to that address, the token only in its header, no tools sent', lq.url === 'http://172.29.144.1:1234/v1/chat/completions' && lq.init.headers.Authorization === 'Bearer ' + LKEY && !lq.init.body.includes(LKEY) && !('tools' in lq.body) && !('integrations' in lq.body) && lq.body.max_tokens === 64 && a.ok && a.text === 'Timeout in check:x.');
  a = await ask(lc, 'qc', { prompt: 'x' }, { env: {}, fetch: fakeFetch([]), now });
  check('  and with no token set, nothing is sent', !a.ok && a.reason === 'no-key' && /LOCAL_AI_TOKEN/.test(a.detail));
  // auth "none" (a server with no login, such as Ollama): loopback only, and no Authorization header at all
  const on = cleanRoles({ roles: { qc: 'local' }, providers: { local: { model: 'qwen3:8b', url: 'http://127.0.0.1:11434', auth: 'none' } } });
  const offNet = cleanRoles({ providers: { local: { model: 'qwen3:8b', url: 'http://172.29.144.1:11434', auth: 'none' } } });
  check('local auth "none": kept on loopback, refused on a network address', on.problems.length === 0 && on.config.providers.local.auth === 'none' && offNet.problems.some((p) => /auth: "none" only/.test(p)) && !offNet.config.providers.local);
  f = fakeFetch([{ status: 200, json: { choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 1 } } }]);
  a = await ask(on.config, 'qc', { prompt: 'x', maxTokens: 8 }, { env: {}, fetch: f, now });
  check('  it asks with no key set and sends no Authorization header', a.ok && f.seen[0].url === 'http://127.0.0.1:11434/v1/chat/completions' && !('Authorization' in f.seen[0].init.headers));
  a = await ask(c.config, 'qc', { prompt: 'x' }, { env: {}, fetch: fakeFetch([]), now });
  check('a role whose key variable is not set says so before any request', !a.ok && a.reason === 'no-key' && /ANTHROPIC_API_KEY/.test(a.detail));
  a = await ask(cleanRoles({}).config, 'qc', { prompt: 'x' }, { env, fetch: fakeFetch([]), now });
  check('  and a role with no provider named', !a.ok && a.reason === 'no-provider');

  const logFile = path.join(usageDir, 'ai-usage-2026-05.jsonl');
  const log = fs.readFileSync(logFile, 'utf8');
  check('the usage log keeps token counts, never a prompt, an answer or a key', log.includes('"in":12') && !log.includes('secret plan') && !log.includes('Looks') && !log.includes('barn') && !log.includes(KEY) && !log.includes(GKEY));
  check('  kept 0600', process.platform === 'win32' || (fs.statSync(logFile).mode & 0o777) === 0o600);
  const u = usageView(usageDir, now());
  const qc = u.rows.find((r) => r.role === 'qc');
  check('  and summed by role for the month', u.month === '2026-05' && qc && qc.asks === 1 && qc.in === 12);

  // the Admin's AI roles tile
  const root = path.join(temp, 'ai-repo');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'ai.roles.json'), JSON.stringify(GOOD));
  check('readRoles reads the file from the repository', readRoles(root).found && readRoles(path.join(temp, 'nowhere')).found === false);
  const dir = path.join(temp, 'ai-book');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(logFile, path.join(dir, 'ai-usage-2026-05.jsonl'));
  let clock = Date.parse('2026-05-02T12:00:00Z');
  let setupCode = '';
  let app = null;
  const server = http.createServer((qq, rr) => app.handle(qq, rr));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  app = createAdmin({ dir, root, project: 'AI', now: () => clock, log: () => {}, onSetupCode: (x) => { setupCode = x; }, ticks: false, env: { ANTHROPIC_API_KEY: KEY } });
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: Object.assign({}, cookie ? { Cookie: cookie } : {}, body !== undefined ? { 'Content-Type': 'application/json', 'X-Harness-Console': '1' } : {}), body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const text = await res.text(); let json = {}; try { json = JSON.parse(text); } catch (err) { json = {}; }
    return { status: res.status, json, text };
  };
  try {
    check('the AI roles tile is shut to a stranger', (await call('GET', '/api/admin/ai')).status === 401);
    let r = await call('POST', '/api/setup/start', { setup: setupCode, name: 'owner', password: 'a good long passphrase' });
    await call('POST', '/api/setup/finish', { setup: setupCode, code: A.codeAt(r.json.secret, Math.floor(clock / 30000)) });
    r = await call('GET', '/api/admin/ai');
    check('  the owner sees each role, its provider and whether its key is set, never a key', r.status === 200 && r.json.found && r.json.roles.find((x) => x.id === 'art').provider === 'gemini' && r.json.roles.find((x) => x.id === 'qc').keySet === true && !r.text.includes(KEY));
    check('  and this month\'s tokens', r.json.usage.month === '2026-05' && r.json.usage.rows.some((x) => x.role === 'qc' && x.in === 12));
    const page = await fetch(base + '/ai.html');
    check('  the page is served', page.status === 200 && /data-tile="ai"/.test(await page.text()));
    clock += 30000;
  } finally {
    await app.flush();
    await new Promise((r) => server.close(r));
  }
}

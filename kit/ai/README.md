# The AI roles

The kit is AI agnostic. Your tools, your agents and the runner ask for a **role**, never for a provider:

| Role | What it does |
|---|---|
| `art` | Pictures, icons, reference sheets and the look of things. |
| `code` | Writing and changing the code. |
| `qc` | Checking the work: reviews, tests to add, what could break. |

One file at the top of your repository, `ai.roles.json`, says which provider does each role. You can use one provider
for all of them or a different one per role. To move QC from one provider to another, you edit one line.

## The file

```json
{
  "v": 1,
  "all": "claude",
  "roles": { "art": "gemini" },
  "providers": {
    "claude": { "model": "<the model name from the provider's docs>", "keyEnv": "ANTHROPIC_API_KEY" },
    "gemini": { "model": "<the model name from the provider's docs>", "keyEnv": "GEMINI_API_KEY" }
  }
}
```

- `all` (optional): the provider for every role that does not name its own. Here it is Claude.
- `roles`: the roles that use something else. Here art uses Gemini. Every role needs a provider: its own, or the one
  in `all`.
- `providers`: for each provider you use, the model name and the environment variable that holds its key.
  - Type the model name exactly as your provider's docs give it. The kit names no model, so a kit version never goes
    stale when a provider releases a new one.
  - `keyEnv` defaults to `ANTHROPIC_API_KEY` for Claude, `GEMINI_API_KEY` for Gemini and `OPENAI_API_KEY` for OpenAI.

The setup page writes this file for you (`npm run harness:setup`, the AI roles step). You can also write it by hand.
The file holds no secret, so it is committed with the code.

## Keys

A key is never in `ai.roles.json`, a page, a log or an answer.

- Put each key in its environment variable on every machine that asks: your runner, and wherever your agents run.
  Use your host's secret store, never a file in the repository, and never paste one into a chat.
- The file is refused if it holds a field named like a key (`key`, `apiKey`, `token`, `secret`, `password`) or a value
  shaped like one. So a key pasted into the wrong box is caught before it is saved.
- An error from a provider is cleaned of the key before it is shown.

## Asking

```
npm run harness:ai -- check                each role's provider, model and whether its key variable is set here
npm run harness:ai -- check --live         then one tiny ask per provider, to prove the key and the model work
npm run harness:ai -- qc "Review this"     the answer on stdout, the token counts on stderr
git diff | npm run harness:ai -- qc --system review.txt --max 4000
```

| Exit code | Meaning |
|---|---|
| 0 | It answered. |
| 1 | The provider refused, failed or did not answer. |
| 2 | The setup is missing something: the file, a provider for the role, or the key variable. |

From code, `import { readRoles, ask } from './harness/ai/roles.mjs'`, then:

```js
const { config } = readRoles(root);
const a = await ask(config, 'qc', { system, prompt, maxTokens });
```

`ask` returns `{ ok, text, provider, model, usage }`. A refusal is `{ ok: false, reason: 'refused' }`, never an empty
pass.

## Cost

Each ask writes its token counts (never the prompt or the answer) to the Admin's folder, in
`.harness-console/ai-usage-YYYY-MM.jsonl` (mode 0600). The Admin's **AI roles** tile shows this month's asks and
tokens by role, provider and model. Prices change, so the money figure is your provider's bill. Reuse a script or a
recipe before you ask again: an ask you do not need is the cheapest one.

## The providers

| Provider | File | How it calls |
|---|---|---|
| Claude | `harness/ai/claude.mjs` | The Messages API (`https://api.anthropic.com/v1/messages`). The key goes in the `x-api-key` header, and the request sets `anthropic-version: 2026-10-21`. A `refusal` stop is a refusal. |
| Gemini | `harness/ai/gemini.mjs` | `generateContent` (`https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`). The key goes in the `x-goog-api-key` header, never in the address. A blocked prompt or a safety stop is a refusal. Thought parts are left out of the answer. |
| OpenAI | `harness/ai/openai.mjs` | Chat Completions (`https://api.openai.com/v1/chat/completions`). The key goes in the `Authorization: Bearer` header. A message with a `refusal`, or a `content_filter` stop, is a refusal. `keyEnv` defaults to `OPENAI_API_KEY`. |
| A local model | `harness/ai/local.mjs` | A model server on your own machine or network that speaks Chat Completions (LM Studio, for one), at `providers.local.url` + `/v1/chat/completions`. The address must be `localhost`, `::1` or a private address written as a number (`127.x`, `10.x`, `192.168.x`, `172.16.x` to `172.31.x`) over http or https, with no name, password, query or fragment; any other address is refused and the role is not set. The token goes in the `Authorization: Bearer` header; `keyEnv` defaults to `LOCAL_AI_TOKEN`. A server with no login (Ollama's local server ignores any key) may set `"auth": "none"`, only at `127.x`, `localhost` or `::1`: then no key is needed and no header is sent; on any other address it is refused, since anyone on that network could use it. The request carries no tools and asks for no streaming. A server that does not answer is a `bad-config` result, never a crash (W-21). |

The kit has no packages to install, so the adapters call over plain https with Node's own `fetch`.
To add a provider, write one file with `request(cfg, q)` and `answer(json)` and add one line to `ADAPTERS` in
`roles.mjs`.

The selftest checks every adapter against stand-in answers, so no key is needed and no provider is called. The
first real call to each provider is your own `check --live`.

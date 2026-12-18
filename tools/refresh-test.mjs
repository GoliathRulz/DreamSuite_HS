// Exercise delayed chat responses without any external connections.
// Flow: switch chats, reorder responses, report and restore, and send during a poll.
// Works with: web/public/chat.js and chat.html.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const b = await chromium.launch(process.argv.includes('--edge') ? { channel: 'msedge' } : {});
try {
  const p = await b.newPage();
  p.setDefaultTimeout(3000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) => r.abort());
  await p.setContent(readFileSync('web/public/chat.html', 'utf8').replace(/<script[^>]*><\/script>/g, ''));
  await p.evaluate(() => {
    const timers = {};
    window.setInterval = (fn, ms) => {
      timers[ms] = fn;
    };
    window.tick = () => timers[5000]();
    window.pending = [];
    window.list = [
      { id: 'a', name: 'First', kind: 'direct' },
      { id: 'b', name: 'Second', kind: 'direct' },
    ];
    window.reply = (i, text) => {
      const { resolve, chat } = window.pending[i];
      resolve({ name: chat, kind: 'direct', keep_days: 7, messages: text.map((id) => ({ id, text: id, at: 1 })) });
    };
    const invoke = (cmd, args) =>
      cmd === 'web_chats'
        ? Promise.resolve(window.list)
        : new Promise((resolve) => window.pending.push({ resolve, chat: args.chat }));
    window.DS_WEB = { poll: invoke };
    window.Suite = {
      who: Promise.resolve({}),
      invoke,
      can: (_, c) => c === 'chat_use',
      err: (e) => {
        if (e) throw new Error(e);
      },
      el: (tag, c, t) => {
        const n = document.createElement(tag);
        n.className = c || '';
        n.textContent = t || '';
        return n;
      },
    };
  });
  await p.addScriptTag({ path: 'web/public/chat.js' });
  await p.click('[data-chat=a]');
  await p.click('[data-chat=b]');
  await p.evaluate(() => {
    window.reply(1, ['older', 'latest']);
    window.reply(0, ['wrong room']);
  });
  assert.equal(await p.innerText('#c-title'), 'b');
  await p.evaluate(() => {
    window.tick();
    window.tick();
  });
  assert.equal(await p.evaluate(() => window.pending.length), 3);
  await p.evaluate(() => {
    window.reply(2, ['latest']);
  });
  await p.evaluate(() => {
    window.tick();
    window.reply(3, ['older', 'latest']);
  });
  const ids = () => p.locator('#c-msgs li').evaluateAll((rows) => rows.map((n) => n.dataset.id));
  assert.deepEqual(await ids(), ['older', 'latest']);
  await p.evaluate(() => {
    window.tick();
  });
  await p.fill('#c-text', 'send once');
  await p.press('#c-text', 'Enter');
  await p.press('#c-text', 'Enter');
  await p.fill('#c-text', 'next draft');
  await p.evaluate(() => {
    window.pending[5].resolve({ id: 'sent', text: 'sent', mine: true, at: 2 });
  });
  await p.evaluate(() => window.reply(4, ['older', 'latest']));
  assert.equal(await p.evaluate(() => window.pending.length), 6);
  assert.deepEqual(await ids(), ['older', 'latest', 'sent']);
  assert.equal(await p.inputValue('#c-text'), 'next draft');
  await p.route('http://127.0.0.1/board.html', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: readFileSync('web/public/board.html', 'utf8').replace(/<script[^>]*><\/script>/g, ''),
    }),
  );
  await p.goto('http://127.0.0.1/board.html');
  await p.evaluate(() => {
    window.pending = [];
    window.setInterval = (fn) => {
      window.tick = fn;
    };
    const missions = [
      { id: 'a', name: 'First' },
      { id: 'b', name: 'Second' },
    ];
    const invoke = (cmd, args) =>
      cmd === 'web_missions'
        ? Promise.resolve({ missions })
        : new Promise((resolve) => window.pending.push({ resolve, mission: args.mission }));
    window.reply = (i) => {
      const { resolve, mission } = window.pending[i];
      resolve({
        mission: missions.find((m) => m.id === mission),
        items: [],
        people: [],
        devices: [],
        edit: true,
        counts: { dev: 0, preprod: 0, prod: 0, done: 0 },
        stages: { dev: 'Dev', preprod: 'Test', prod: 'Prod' },
      });
    };
    window.DS_WEB = { poll: invoke };
    window.Suite = {
      who: Promise.resolve({}),
      invoke,
      err: (e) => {
        if (e) throw new Error(e);
      },
      el: (tag, c, t) => {
        const n = document.createElement(tag);
        n.className = c || '';
        n.textContent = t || '';
        return n;
      },
    };
  });
  await p.addScriptTag({ path: 'web/public/board.js' });
  await p.evaluate(() => window.reply(0));
  await p.fill('#a-title', 'private draft');
  await p.evaluate(() => {
    window.tick();
    window.tick();
  });
  await p.selectOption('#b-pick', 'b');
  await p.evaluate(() => {
    window.reply(2);
    window.reply(1);
  });
  assert.match(await p.innerText('#b-sum'), /^Second/);
  assert.equal(await p.inputValue('#a-title'), '');
  await p.selectOption('#b-pick', 'a');
  await p.evaluate(() => window.reply(3));
  assert.equal(await p.inputValue('#a-title'), 'private draft');
  assert.deepEqual(errors, []);
  console.log('Chat refresh, ordering, restoration and duplicate send checks passed');
} finally {
  await b.close();
}

// Flow: Find a supported browser and manage its lifetime during headset checks.
// Works with: the headset simulator and configured scene checks.
// harness/vr/chrome.mjs - finds a Chrome, starts it with no window, and talks to it over its DevTools pipe.
//
// No package: Chrome's own --remote-debugging-pipe (messages end in a zero byte on file descriptors 3 and 4), so it
// works on Node 20 and later, opens no port and needs no WebSocket. Each visit gets its own browser context, so no
// cookie, storage or cache carries from one check to the next.
//
// WHERE IT LOOKS, in this order: CHROME_PATH when it is set (and nothing else, so a wrong one is said, not passed
// over);
// Chrome's usual places on Windows (then Edge), a Mac and Linux; then Playwright's Chromium (PLAYWRIGHT_BROWSERS_PATH,
// /opt/pw-browsers, ~/.cache/ms-playwright), its newest build.
import '../bin/browser-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Common locations searched for a browser installation.
const USUAL = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
// Candidates supplied by the build environment.
const IN_BUILD = ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-win64/chrome.exe', 'chrome-win/chrome.exe',
  'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'];
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (err) { return false; } };

// Look for the automation library in a candidate directory.
function playwrightIn(dir) {
  let builds = [];
  try { builds = fs.readdirSync(dir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9))); } catch (err) { return null; }
  for (const b of builds) for (const f of IN_BUILD) { const p = path.join(dir, b, f); if (isFile(p)) return p; }
  return null;
}

/** The Chrome to start: CHROME_PATH, the usual places, then Playwright's Chromium. Null: none on this machine. */
export function findChrome(env = process.env) {
  if (env.CHROME_PATH) return isFile(env.CHROME_PATH) ? env.CHROME_PATH : null;
  for (const p of USUAL) if (isFile(p)) return p;
  for (const d of [env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers', path.join(os.homedir(), '.cache', 'ms-playwright')].filter(Boolean)) { const p = playwrightIn(d); if (p) return p; }
  return null;
}
export const NO_CHROME = 'No Chrome found: set CHROME_PATH, or install Chrome (harness/vr/chrome.mjs looks in the usual places and at Playwright\'s Chromium).';

// The switches: no window; WebGL drawn in software, so a machine with no graphics card draws the same frames; sound
// held
// until a press by Chrome's own default rule, named here because headless Chrome plays Web Audio with no press
// otherwise
// (the older gesture setting still allowed playback). Keep timers active even for a page
// nobody is looking at. No component updates either (kit 2.19.2): Chrome otherwise calls Google's update servers from
// every test page's browser, which a locked-down network refuses and logs, and a check never needs.
export const SWITCHES = ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update', '--mute-audio',
  '--autoplay-policy=document-user-activation-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--window-size=1280,800'];

/** Starts Chrome and returns { send, on, newPage, close }. Chrome's sandbox stays on unless this runs as root on Linux,
 * where Chrome cannot start with it (or VR_NO_SANDBOX=1 says so): the pages it opens are the project's own, on
 * 127.0.0.1. */
export async function launch(opts = {}) {
  const exe = opts.chrome || findChrome();
  if (!exe) throw new Error(NO_CHROME);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-vr-chrome-'));
  const args = SWITCHES.slice();
  const root = typeof process.getuid === 'function' && process.getuid() === 0;
  if (root || process.env.VR_NO_SANDBOX === '1') args.push('--no-sandbox');
  args.push('--user-data-dir=' + dir, '--remote-debugging-pipe', 'about:blank');
  const child = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { if (stderr.length < 4000) stderr += d; });
  const out = child.stdio[3], inp = child.stdio[4];
  const pending = new Map(), handlers = new Set();
  let id = 0, buf = '', gone = null;
  inp.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let at;
    while ((at = buf.indexOf('\0')) >= 0) {
      const text = buf.slice(0, at); buf = buf.slice(at + 1);
      let msg; try { msg = JSON.parse(text); } catch (err) { continue; }
      if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.reject(new Error(p.method + ': ' + msg.error.message)); else p.resolve(msg.result); }
      else if (msg.method) for (const h of handlers) { try { h(msg); } catch (err) { /* a handler's own fault */ } }
    }
  });
  child.on('exit', (code) => { gone = 'Chrome stopped (exit ' + code + ')' + (stderr ? ': ' + stderr.split('\n').slice(-3).join(' ') : ''); for (const p of pending.values()) p.reject(new Error(gone)); pending.clear(); });
  // EVERY CALL HAS A DEADLINE (kit 1.14.1, LESSONS.md T-1): a Chrome that is hung or starved never answers, and a call
  // with no deadline waits for good with no CPU, so a suite sat for 45 minutes until the runner's wall limit. A call
  // past its deadline fails, naming the call; the close calls have short deadlines of their own and kill Chrome after.
  const callMs = Math.max(1000, Number(opts.callMs) || Number(process.env.HARNESS_CDP_CALL_MS) || 60000);
  const send = (method, params = {}, sessionId, ms = callMs) => new Promise((resolve, reject) => {
    if (gone) { reject(new Error(gone)); return; }
    const mid = ++id;
    const timer = setTimeout(() => {
      if (!pending.has(mid)) return;
      pending.delete(mid);
      reject(new Error(method + ': no answer from Chrome in ' + Math.round(ms / 1000) + ' s (hung or starved; ' + pending.size + ' other call(s) waiting)'));
    }, ms);
    if (timer.unref) timer.unref();
    pending.set(mid, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); }, method });
    const msg = { id: mid, method, params };
    if (sessionId) msg.sessionId = sessionId;
    out.write(JSON.stringify(msg) + '\0');
  });
  const on = (fn) => { handlers.add(fn); return () => handlers.delete(fn); };
  await send('Browser.getVersion');

  /** A fresh page in its own browser context, with what it says and throws collected. */
  async function newPage(viewport = { width: 1280, height: 800 }) {
    const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (method, params, ms) => send(method, params, sessionId, ms);
    const errors = [], logs = [];
    const off = on((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description) || d.text); }
      else if (m.method === 'Runtime.consoleAPICalled') { const line = m.params.args.map((a) => (a.value !== undefined ? String(a.value) : a.description || '')).join(' ').slice(0, 300); logs.push(m.params.type + ': ' + line); if (m.params.type === 'error') errors.push('console.error: ' + line); }
      else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/Failed to load resource/.test(m.params.entry.text)) errors.push('log: ' + m.params.entry.text.slice(0, 300));
    });
    await s('Runtime.enable'); await s('Page.enable'); await s('Log.enable');
    await s('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
    const page = {
      send: s, errors, logs,
      async eval(expression, timeout = 30000) {
        // Chrome's own timeout bounds the script's running time, not the wait for its promise: the call's deadline does
        // a call past its deadline names what it ran, so a stall says which step it was (CI-379)
        const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout, userGesture: false }, timeout + 15000)
          .catch((err) => { err.message = err.message.replace(/^Runtime\.evaluate/, 'Runtime.evaluate of ' + JSON.stringify(expression.replace(/\s+/g, ' ').slice(0, 80))); throw err; });
        if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
        return r.result.value;
      },
      async prepare(source, userAgent) {
        if (userAgent) await s('Emulation.setUserAgentOverride', { userAgent });
        await s('Page.addScriptToEvaluateOnNewDocument', { source });
      },
      async goto(url, timeout = 20000) {
        const loaded = new Promise((res) => { const stop = on((m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') { stop(); res(true); } }); setTimeout(() => { stop(); res(false); }, timeout); });
        const r = await s('Page.navigate', { url });
        if (r.errorText) throw new Error('could not open ' + url + ': ' + r.errorText);
        if (!(await loaded)) throw new Error(url + ' never finished loading');
      },
      /** A real press, as a person's finger or mouse gives it, so the page gets a user activation. */
      async click(x, y) {
        await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await s('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      },
      async close() { off(); try { await send('Target.disposeBrowserContext', { browserContextId }, undefined, 15000); } catch (err) { /* already gone, or hung: the browser's close stops it */ } },
    };
    return page;
  }

  // Close the browser and release temporary resources.
  async function close() {
    try { await send('Browser.close', {}, undefined, 10000); } catch (err) { /* already gone, or hung: killed below */ }
    // Chrome is waited for until it has really exited, a SIGKILL included, before its profile goes: a profile removed
    // while Chrome still writes it comes back half full and the suite fails for a leftover (kit 1.11.19)
    const exited = () => new Promise((r) => { if (gone || child.exitCode !== null || child.signalCode) r(true); else { child.once('exit', () => r(true)); } });
    const within = (ms) => Promise.race([exited(), new Promise((r) => setTimeout(() => r(false), ms))]);
    if (!(await within(3000))) { try { child.kill('SIGKILL'); } catch (err) { /* gone */ } await within(5000); }
    for (let i = 0; i < 5; i++) {
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch (err) { /* tried again below */ }
      if (!fs.existsSync(dir)) break;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  return { send, on, newPage, close, exe };
}

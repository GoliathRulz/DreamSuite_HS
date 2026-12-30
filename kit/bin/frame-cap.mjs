// Flow: Read the desired frame rate and limit the cadence of browser callbacks.
// Works with: the harness runner and its project configuration.
// A frame-rate cap for a browser check (rule P-26). Chrome has no switch for it (--limit-fps and --max-fps were
// tried: 60 frames a second either way), and a page drawing 3D in software at the screen's full rate keeps several
// threads busy, so checks run beside each other starve the machine. This wraps the page's
// requestAnimationFrame before any of its scripts run: a callback is held until 1000 / fps ms have passed since the
// last frame it let through, then gets the real timestamp. The page's clocks are untouched, so motion keeps real time;
// a page that steps its quality down when frames come slowly will step down, which a check that reads its tier knows.
//
//   import { capFrames } from './harness/bin/frame-cap.mjs';
//   await capFrames((method, params) => client.send(method, params));   // before the first Page.navigate
//
// SUITE_FPS sets the rate for every check that uses it (0 turns the cap off); a check may pass its own.

// Fallback frame rate for browser checks.
export const DEFAULT_FPS = 15;

// Resolve the requested frame rate or its fallback.
export function fpsFrom(env = process.env, fallback = DEFAULT_FPS) {
  const v = env.SUITE_FPS;
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

// The script the page gets. Kept free of anything but the page's own requestAnimationFrame, so it works on any page.
export function frameCapSource(fps) {
  const gap = 1000 / fps;
  return `(() => {
  if (window.__frameCap) return;
  const real = window.requestAnimationFrame.bind(window), drop = window.cancelAnimationFrame.bind(window);
  const gap = ${gap.toFixed(3)}, held = new Map();
  let next = 1, last = -Infinity, ask = 0;
  const tick = (t) => {
    ask = 0;
    if (t - last < gap - 1) { ask = real(tick); return; }
    last = t;
    const due = [...held.values()]; held.clear();
    for (const fn of due) { try { fn(t); } catch (err) { setTimeout(() => { throw err; }); } }
  };
  window.requestAnimationFrame = (fn) => { const id = next++; held.set(id, fn); if (!ask) ask = real(tick); return id; };
  window.cancelAnimationFrame = (id) => { held.delete(id); if (!held.size && ask) { drop(ask); ask = 0; } };
  window.__frameCap = ${fps};
})();`;
}

// send is (method, params) => Promise, a DevTools client's own. Returns the script's identifier, or null with no cap.
export async function capFrames(send, fps = fpsFrom()) {
  if (!(fps > 0)) return null;
  const out = await send('Page.addScriptToEvaluateOnNewDocument', { source: frameCapSource(fps) });
  return (out && (out.identifier || (out.result && out.result.identifier))) || null;
}

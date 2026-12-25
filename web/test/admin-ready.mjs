// Wait for actual Admin capacity before test setup or generating a fresh authenticator code.
// Flow: observe the live guard and current memory, wait with a deadline, then let the first request run.
// Works with: web.test.mjs, link-e2e.mjs and server/lib/health.mjs. Never reset the guard or retry a request.
import { setTimeout as delay } from 'node:timers/promises';
import { measure, view } from '../server/lib/health.mjs';

// Leave headroom for setup even between server samples. The guard owns its own recovery threshold.
function available() {
  const { used, limit } = measure();
  return limit > 0 && used >= 0 && used / limit < 0.85 && !view().held;
}

// Bound the wait so a stuck or exhausted server fails the release.
export async function adminReady(ready = available, sleep = delay, attempts = 180) {
  for (let i = 0; i < attempts; i++) {
    if (ready()) return;
    if (i % 12 === 0) console.log('Admin tests waiting for memory recovery before authentication.');
    await sleep(5000);
  }
  throw Error('Admin memory did not recover before authentication.');
}

// Wait for a new time step, checking capacity before generating any time-sensitive credentials.
export async function nextWindow() {
  await delay(30000 - (Date.now() % 30000) + 200);
  await adminReady();
}

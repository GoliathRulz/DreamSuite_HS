// Flow: Keep frames flowing during an assertion and stop requests when it settles.
// Works with: the harness runner and its project configuration.
// bin/rendered-operation.mjs - keep real compositor frames flowing during a
// bounded browser assertion (T-36). The caller owns the browser and assertion
// deadline. This changes no page clock, animation, geometry or acceptance rule.

/** Run operation while requesting real frames. Propagate either failure, stop
 * requesting frames at settlement, and retain no screenshot or page data. */
export async function withRenderedFrames(operation, capture, intervalMs = 100) {
  let done = false;
  const result = Promise.resolve().then(operation).finally(() => { done = true; });
  const settled = result.then(() => undefined, () => undefined);
  while (!done) {
    let timer;
    await Promise.race([settled, new Promise(resolve => { timer = setTimeout(resolve, intervalMs); })]);
    clearTimeout(timer);
    if (!done) await Promise.race([settled, Promise.resolve().then(capture)]);
  }
  return result;
}

/** Start a real headless output surface for document loading. on subscribes to
 * protocol events; the returned async stop function stops acknowledging frames.
 * Captured image data is discarded. The caller still owns browser cleanup. */
export async function startCompositorFrames(send, on) {
  let active = true;
  on(message => {
    if (active && message.method === 'Page.screencastFrame') {
      send('Page.screencastFrameAck', { sessionId: message.params.sessionId }).catch(() => {});
    }
  });
  await send('Page.enable');
  await send('Page.startScreencast', { format: 'jpeg', quality: 20, maxWidth: 320, maxHeight: 200, everyNthFrame: 1 });
  return async () => { active = false; await send('Page.stopScreencast'); };
}

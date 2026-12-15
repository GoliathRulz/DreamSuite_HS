// {{NAME}}'s desktop line (added by DreamSuite): the app's version and, when a signed update is ready, an Update bar.
// Nothing installs until the owner presses Install, and the app itself refuses an update its public key did not sign.
// In a browser there is no window.__TAURI__, so this file does nothing and the page works as always.
// Flow: desktop_info for the version, update_check once a start, Install calls update_install (the app restarts).
// Works with: src-tauri/src/lib.rs (the three commands), desktop/desktop.css, tools/pack-desktop.mjs (adds this file).
const T = window.__TAURI__;

// Calls one of the app's commands and turns its refusal into plain text.
async function call(cmd) {
  try {
    return { ok: true, value: await T.core.invoke(cmd) };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

// Makes one element with a class and text, without any HTML from outside.
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

// Shows the version, then checks once for a signed update and offers it.
async function start() {
  const info = await call('desktop_info');
  if (!info.ok) return;
  const bar = el('div', 'ds-desk');
  bar.setAttribute('role', 'status');
  const text = el('span', 'ds-desk__text', '{{NAME}} ' + info.value.version);
  bar.append(text);
  document.body.append(bar);
  const up = await call('update_check');
  if (!up.ok || !up.value) return;
  bar.classList.add('ds-desk--update');
  text.textContent =
    '{{NAME}} ' +
    up.value +
    ' is ready. It installs only when you press Install, and only if it carries your signature.';
  const go = el('button', 'ds-desk__go', 'Install');
  const later = el('button', 'ds-desk__later', 'Later');
  go.type = later.type = 'button';
  bar.append(go, later);
  later.addEventListener('click', () => {
    bar.classList.remove('ds-desk--update');
    text.textContent = '{{NAME}} ' + info.value.version;
    go.remove();
    later.remove();
  });
  go.addEventListener('click', async () => {
    go.disabled = later.disabled = true;
    text.textContent = 'Installing {{NAME}} ' + up.value + '...';
    const r = await call('update_install');
    if (!r.ok) {
      text.textContent = r.error;
      go.disabled = later.disabled = false;
    }
  });
}

if (T && T.core) start();

// The desktop app's parts of the game page: Continue my saved game (opened with Windows Hello), saving each cleared
// level, and the update line (a signed update, installed only after Windows Hello). In a browser there is no
// window.__TAURI__, so this file does nothing and the game plays as always.
// Flow: on load it asks desktop_info; a saved game shows Continue on the title card; Continue calls progress_open
// (Windows asks for a face, finger or PIN) and starts the saved level; each cleared level calls progress_save once the
// game is open; update_check runs once a start and shows the update line; Install calls update_install.
// Works with: src-tauri/src/lib.rs (the five commands), src/game.js (the dreamstreet:cleared and
// dreamstreet:continue events), index.html (#desk-save, #desk-update).
const T = window.__TAURI__;
const $ = (id) => document.getElementById(id);

// Calls one of the app's commands and turns its refusal into plain text.
async function call(cmd, args) {
  try {
    return { ok: true, value: await T.core.invoke(cmd, args) };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

// Shows a short line where the game shows its messages.
function say(text) {
  const s = $('say');
  if (s) s.textContent = text;
}

// Shows Continue on the title card when Windows Hello is here, and wires saving and the update line.
async function start() {
  const info = await call('desktop_info');
  if (!info.ok) return;
  document.title = 'Dream Street ' + info.value.version;
  let open = info.value.open;
  if (info.value.hello) {
    $('desk-save').hidden = false;
    const b = $('desk-continue');
    b.textContent = info.value.saved ? 'Continue my saved game' : 'Turn on saving with Windows Hello';
    $('desk-save-note').textContent = info.value.saved
      ? 'Your saved game opens with Windows Hello, so only you can open it.'
      : 'Each level you clear is saved, sealed so only your Windows Hello can open it.';
    b.addEventListener('click', async () => {
      b.disabled = true;
      const r = await call('progress_open');
      b.disabled = false;
      if (!r.ok) {
        $('desk-save-note').textContent = r.error;
        return;
      }
      open = true;
      if (r.value) document.dispatchEvent(new CustomEvent('dreamstreet:continue', { detail: r.value }));
      else {
        $('desk-save-note').textContent = 'Saving is on. Press Play: each level you clear is saved.';
        b.hidden = true;
      }
    });
  }
  document.addEventListener('dreamstreet:cleared', async (e) => {
    if (!open) return;
    const r = await call('progress_save', { level: e.detail.level, score: e.detail.score });
    if (!r.ok) say(r.error);
  });
  const up = await call('update_check');
  if (up.ok && up.value) {
    $('desk-update-text').textContent =
      'Dream Street ' + up.value + ' is ready. It installs after Windows Hello confirms it is you.';
    $('desk-update').hidden = false;
    $('desk-update-later').addEventListener('click', () => {
      $('desk-update').hidden = true;
    });
    $('desk-update-go').addEventListener('click', async () => {
      $('desk-update-go').disabled = true;
      $('desk-update-text').textContent = 'Installing Dream Street ' + up.value + '...';
      const r = await call('update_install');
      if (!r.ok) {
        $('desk-update-text').textContent = r.error;
        $('desk-update-go').disabled = false;
      }
    });
  }
}

if (T && T.core) start();

// Flow: Respond to test inputs with predictable state changes and sample failures.
// Works with: the playtest runtime and observation history.
// The selftest game: a counter, a second screen, and planted faults (see index.html).
window.coins = 0;
const $ = (id) => document.getElementById(id);
$('earn').addEventListener('click', () => { window.coins += 1; $('coins').textContent = String(window.coins); });
$('shop').addEventListener('click', () => { $('home').hidden = true; $('shopping').hidden = false; });
$('back').addEventListener('click', () => { $('shopping').hidden = true; $('home').hidden = false; });
$('buy').addEventListener('click', () => { if (window.coins >= 3) { window.coins -= 3; $('coins').textContent = String(window.coins); } });
$('boom').addEventListener('click', () => { throw new Error('planted script error'); });
fetch('https://example.invalid/track').catch(() => {});

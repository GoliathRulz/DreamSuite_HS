// The log's page: write an entry, search, filter by tag and delete, all through the local API.
// Flow: load() asks GET /api/entries with the search and tag, then draw() lists them newest first and the tags as
// buttons; the form posts a new entry; Delete removes one. Text is always drawn as text, never as HTML.
// Works with: src/server.js (the API), index.html, style.css.
const $ = (id) => document.getElementById(id);
let tag = '';

// Builds an element with a class and text.
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Fetches the entries that match the search box and the picked tag, then draws them.
async function load() {
  const p = new URLSearchParams({ q: $('q').value, tag });
  const res = await fetch('/api/entries?' + p);
  draw(await res.json());
}

// Draws the entries and the tag buttons.
function draw(list) {
  const ol = $('entries');
  ol.textContent = '';
  if (!list.length)
    ol.append(
      el('li', 'empty', tag || $('q').value ? 'No entries match.' : 'Your log is empty. Write your first entry above.'),
    );
  const tags = new Set();
  for (const e of list) {
    e.tags.forEach((t) => tags.add(t));
    const li = el('li', 'entry mood-' + e.mood);
    const head = el('div', 'entry__head');
    head.append(el('strong', '', 'Stardate ' + e.stardate), el('span', 'entry__mood', e.mood));
    const del = el('button', 'ghost', 'Delete');
    del.type = 'button';
    del.addEventListener('click', async () => {
      await fetch('/api/entries/' + e.id, { method: 'DELETE' });
      load();
    });
    head.append(del);
    li.append(head, el('p', '', e.text));
    ol.append(li);
  }
  const box = $('tags');
  box.textContent = '';
  for (const t of [...tags].sort()) {
    const b = el('button', 'tag' + (t === tag ? ' on' : ''), '#' + t);
    b.type = 'button';
    b.addEventListener('click', () => {
      tag = tag === t ? '' : t;
      load();
    });
    box.append(b);
  }
}

$('write').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/entries', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: $('text').value, mood: $('mood').value }),
  });
  const body = await res.json();
  $('msg').textContent = res.ok ? 'Logged at stardate ' + body.stardate + '.' : body.error;
  if (res.ok) {
    $('text').value = '';
    load();
  }
});
$('q').addEventListener('input', load);
$('today').textContent = 'Today: ' + new Date().toDateString();
load();

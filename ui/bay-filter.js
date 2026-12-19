// Search Mission cards without reloading the workspace or changing the active Mission.
// Flow: combine search, stage, type and link filters, then page the matching cards.
// Works with: missions.js and the Bays toolbar in index.html.
(() => {
  const $ = (key) => document.getElementById('mi-' + key);
  let page = 0;
  const size = 10;
  const fields = ['find', 'progress', 'kind', 'git'];
  // Report setup separately from build or deployment progress.
  function stage(m) {
    if (!m.startup?.length || m.startup.some((s) => !s.done && s.id !== 'approved')) return 'work';
    return m.approved ? 'ready' : 'approval';
  }
  window.bayFilter = (live, limit, redraw) => {
    $('page').hidden = false;
    const type = $('kind');
    const previous = type.value;
    const kinds = [...new Set(live.map((m) => m.shape || 'Unspecified'))].sort();
    type.replaceChildren(new Option('All types', ''), ...kinds.map((k) => new Option(k.replaceAll('-', ' '), k)));
    if (kinds.includes(previous)) type.value = previous;
    const [query, status, kind, git] = fields.map((key) => $(key).value);
    const matches = live.filter(
      (m) =>
        (!status || status === stage(m)) &&
        (!kind || kind === (m.shape || 'Unspecified')) &&
        (!git || git === (m.repo ? 'linked' : 'local')) &&
        [m.name, m.id, m.purpose, m.repo].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
    );
    page = Math.min(page, Math.max(0, Math.ceil(matches.length / size) - 1));
    const start = page * size;
    $('count').textContent =
      (matches.length
        ? start + 1 + ' to ' + Math.min(start + size, matches.length) + ' of ' + matches.length
        : 'No matches') +
      ' · ' +
      live.length +
      ' of ' +
      limit +
      ' slots in use';
    $('page-prev').hidden = $('page-next').hidden = matches.length <= size;
    $('page-prev').disabled = page === 0;
    $('page-next').disabled = start + size >= matches.length;
    for (const key of fields)
      $(key).oninput = () => {
        page = 0;
        redraw();
      };
    $('clear').onclick = () => {
      for (const key of fields) $(key).value = '';
      page = 0;
      redraw();
    };
    $('page-prev').onclick = () => {
      page = Math.max(0, page - 1);
      redraw();
    };
    $('page-next').onclick = () => {
      page++;
      redraw();
    };
    return matches.slice(start, start + size);
  };
})();

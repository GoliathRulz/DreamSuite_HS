// Improve local manual ranking only with explicit reader feedback.
// Flow: normalize common terms, search the current pack, optionally prefer a matching section.
// Works with: Avalon, Samantha, desktop Help and web Admin. No storage or model calls.
(() => {
  'use strict';
  const engine = window.Avalon;
  const sessions = new WeakMap();
  const aliases = new Map([
    ['accesibility', 'accessibility'],
    ['accessibilty', 'accessibility'],
    ['reconect', 'reconnect'],
    ['conection', 'connection'],
    ['instaler', 'installer'],
    ['autentication', 'authentication'],
    ['validaton', 'validation'],
  ]);
  // Correct known spelling errors only when the original search returned nothing.
  function find(pack, text) {
    if (!pack || !engine) return { found: [] };
    const learned = sessions.get(pack)?.learned();
    const search = (q) => engine.ask(pack, q, { limit: 3, learned });
    const found = search(text);
    if (found.length || text.length > 300) return { found };
    const fixed = text.replace(/[a-z]+/gi, (word) => aliases.get(word.toLowerCase()) ?? word);
    return fixed === text ? { found } : { found: search(fixed), corrected: true };
  }
  // Only manual words may affect a ranking. Never retain submitted text or unmatched terms.
  function prefer(pack, entry, text) {
    if (!pack.entries.includes(entry) || entry.fact || text.length > 300) return false;
    const vocabulary = new Set([...entry.words.title, ...entry.words.keyword, ...entry.words.text]);
    const terms = engine
      .words(text)
      .filter((w) => /^[a-z]{3,24}$/.test(w) && vocabulary.has(w))
      .slice(0, 8);
    if (!terms.length) return false;
    const learner = sessions.get(pack) || engine.Learner(pack);
    learner.helpful(entry.id, terms.join(' '), true);
    let changed = false;
    for (const p of learner.proposals()) {
      if (p.id === entry.id && p.kind === 'up' && learner.approve(p.key)) changed = true;
    }
    sessions.set(pack, learner);
    return changed;
  }
  // Let readers choose any returned source and undo all tuning on this page.
  function controls(pack, result, text) {
    if (result.corrected) text = text.replace(/[a-z]+/gi, (word) => aliases.get(word.toLowerCase()) ?? word);
    const box = document.createElement('details');
    const label = document.createElement('summary');
    label.textContent = (result.corrected ? 'Spelling adjusted. ' : '') + 'Improve local answers';
    const note = document.createElement('p');
    note.textContent =
      'Choose a useful section to favor for similar questions on this page. Reloading clears preferences.';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    box.append(label, note);
    // Use native controls and text nodes even when the title comes from the manual.
    function action(title, handler) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sam__chip';
      button.textContent = title;
      button.addEventListener('click', handler);
      box.append(button);
    }
    for (const { entry } of result.found)
      action('Prefer ' + entry.title, () => {
        status.textContent = prefer(pack, entry, text)
          ? 'Preference applied on this page.'
          : 'No new matching terms to adjust.';
      });
    action('Reset preferences', () => {
      sessions.delete(pack);
      status.textContent = 'Local preferences cleared.';
    });
    box.append(status);
    return box;
  }
  window.LocalAnswers = Object.freeze({ find, prefer, controls });
})();

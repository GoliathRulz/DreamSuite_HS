// THE SHARED GLOSSARY IN SAMANTHA'S WORDS (Goliath, 2026-12-14: "have this as part of Samantha's vocab and also part
// of the help. Expand it as things get built in the projects"). Finds the word a question asks about ("what is a
// carrier?", "what does Deep Space mean?", "define gate") and looks it up: the picked Mission's own GLOSSARY.md first
// (window.MISSION_WORDS, read by app.js with glossary_view), then the app's own glossary in help.html's Glossary
// section (window.HELP_PACK.glossary; on the help page itself, help.js reads that section into window.HELP_GLOSSARY). Read only; text in, text out, nothing leaves the page.
// Flow: samstage.js ask() and help.js ask() call Glossary.answer(question) before the manual search.
// Works with: app.js (glossary_view, MISSION_WORDS), tools/help-pack.mjs (HELP_PACK.glossary), ui/help.html (m-glossary).
(function () {
  'use strict';
  const ASK = [
    /^\s*what(?:'s| is| are| does)\s+(?:a |an |the |our |my )?(.{1,60}?)\s*(?:mean|stand for)?\s*\??\s*$/i,
    /^\s*(?:define|meaning of|explain the word)\s+(?:a |an |the )?(.{1,60}?)\s*\??\s*$/i,
    /^\s*what do (?:you|we) mean by\s+(?:a |an |the )?(.{1,60}?)\s*\??\s*$/i,
  ];
  // Folds a word for matching: lower case, quotes and a plural s taken off.
  const fold = (w) => String(w || '').toLowerCase().replace(/["'‘’“”]/g, '').trim().replace(/(?<=\w{3})s$/, '');
  // The word a question asks about, or null when it is not a "what is" question.
  function term(question) {
    for (const re of ASK) { const m = String(question || '').match(re); if (m && m[1].trim()) return m[1].trim(); }
    return null;
  }
  // Looks a word up: the Mission's words first, then the app's; null when neither has it.
  function find(word) {
    const k = fold(word);
    if (!k) return null;
    const lists = [['mission', window.MISSION_WORDS || []], ['app', (window.HELP_PACK && window.HELP_PACK.glossary) || window.HELP_GLOSSARY || []]];
    for (const [from, list] of lists) {
      const hit = list.find((w) => fold(w.term) === k);
      if (hit) return { from, term: hit.term, meaning: hit.meaning };
    }
    return null;
  }
  // The answer to a "what is" question from the glossaries, as the lines Samantha says; null to fall back to the manual.
  function answer(question) {
    const w = term(question);
    const hit = w ? find(w) : null;
    if (!hit) return null;
    const lead = hit.from === 'mission' ? 'In this Mission\'s glossary, ' + hit.term + ' means:' : 'In DreamSuite, ' + hit.term + ' means:';
    return { lead, meaning: hit.meaning, from: hit.from };
  }
  window.Glossary = { term, find, answer };
})();

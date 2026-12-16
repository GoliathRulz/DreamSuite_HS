// words.mjs - the offline word match behind every "this reads like that one" flag (stories, Help desk tickets): the
// words that tell two texts apart, and how alike two word sets are. No AI and no network: a person always confirms.
// Flow: stories.mjs and helpdesk.mjs call wordsOf() on each title, then alike() on two of them.
// Works with: lib/stories.mjs, lib/helpdesk.mjs.

// Short, common words that say nothing about what a text is about.
const STOP = new Set(
  'the and for with that this from into able want when then have has can will should would user users page '
    .concat('so as a an to of in on is it be by or we our my me i')
    .split(' '),
);

// The words that tell a text apart: lower case, letters and digits, three letters or more, common words left out.
export function wordsOf(t) {
  return new Set(
    String(t || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

// How alike two word sets are: shared words over all words (0 to 1).
export function alike(a, b) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / (a.size + b.size - n);
}

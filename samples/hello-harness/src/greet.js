// A tiny library for the first training lesson: small enough to read in a minute, with real tests to break and fix.

/** Says hello to a name, trimmed; an empty name gets a friendly default. */
export function greet(name) {
  const who = String(name ?? '').trim();
  return who ? `Hello, ${who}!` : 'Hello, dreamer!';
}

/** Counts the words in a sentence (runs of letters, digits or apostrophes). */
export function countWords(text) {
  const words = String(text ?? '').match(/[\p{L}\p{N}']+/gu);
  return words ? words.length : 0;
}

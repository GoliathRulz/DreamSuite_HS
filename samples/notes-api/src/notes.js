// The notes store: in memory, so the sample needs no database. Titles are 1 to 80 characters; text up to 2,000.

export function createStore() {
  const notes = new Map();
  let next = 1;
  return {
    add(title, text = '') {
      const t = String(title ?? '').trim();
      if (!t || t.length > 80) throw new Error('A title is 1 to 80 characters.');
      if (String(text).length > 2000) throw new Error('A note is up to 2,000 characters.');
      const note = { id: next++, title: t, text: String(text) };
      notes.set(note.id, note);
      return note;
    },
    list() { return [...notes.values()]; },
    get(id) { return notes.get(Number(id)) || null; },
    remove(id) { return notes.delete(Number(id)); },
  };
}

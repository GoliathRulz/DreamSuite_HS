// The captain's log itself: entries with a stardate, a mood, tags and text, kept in one JSON file.
// Flow: openLog(file) reads the file (or starts empty); add() checks and stores an entry and saves; list() returns
// entries newest first, filtered by search words and a tag; remove() deletes one. Saving writes a temporary file and
// renames it, so a crash never leaves half a log.
// Works with: src/server.js (the web API calls it), test/log.test.js.
import fs from 'node:fs';
import path from 'node:path';

// The moods an entry may have, and the longest entry text.
export const MOODS = ['calm', 'bold', 'curious', 'tired', 'triumphant'];
const MAX_TEXT = 4000;

// Turns a date into a stardate like 2026.347 (year, then the day of the year).
export function stardate(d = new Date()) {
  const start = Date.UTC(d.getUTCFullYear(), 0, 0);
  const day = Math.floor((d.getTime() - start) / 86400000);
  return `${d.getUTCFullYear()}.${String(day).padStart(3, '0')}`;
}

// Reads tags out of the text: every #word becomes a lower case tag, once each.
export function tagsOf(text) {
  return [...new Set((String(text).match(/#[\p{L}\p{N}_-]+/gu) || []).map((t) => t.slice(1).toLowerCase()))];
}

// Opens the log stored in file (made when missing) and returns its add, list, remove and get functions.
export function openLog(file) {
  let entries = [];
  try {
    entries = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    entries = [];
  }
  let next = entries.reduce((m, e) => Math.max(m, e.id), 0) + 1;

  // Saves every entry to the file, through a temporary file so the log is never half written.
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(entries, null, 1));
    fs.renameSync(tmp, file);
  }

  return {
    // Checks and stores one entry: text is required (up to 4000 characters), mood is one of MOODS.
    add(text, mood = 'calm', now = new Date()) {
      const t = String(text ?? '').trim();
      if (!t) throw new Error('Write something for the entry');
      if (t.length > MAX_TEXT) throw new Error(`Keep an entry under ${MAX_TEXT} characters`);
      if (!MOODS.includes(mood)) throw new Error(`Mood is one of: ${MOODS.join(', ')}`);
      const e = { id: next++, stardate: stardate(now), at: now.toISOString(), mood, text: t, tags: tagsOf(t) };
      entries.push(e);
      save();
      return e;
    },
    // Lists entries newest first; q keeps entries holding every word of it, tag keeps entries with that tag.
    list({ q = '', tag = '' } = {}) {
      const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
      return entries
        .filter(
          (e) =>
            words.every((w) => e.text.toLowerCase().includes(w)) &&
            (!tag || e.tags.includes(String(tag).toLowerCase())),
        )
        .slice()
        .sort((a, b) => b.id - a.id);
    },
    // Returns one entry by id, or undefined.
    get(id) {
      return entries.find((e) => e.id === Number(id));
    },
    // Deletes one entry by id and saves; true when it was there.
    remove(id) {
      const n = entries.length;
      entries = entries.filter((e) => e.id !== Number(id));
      if (entries.length === n) return false;
      save();
      return true;
    },
  };
}

// Flow: Load the saved state and serialize changes to persistent storage.
// Works with: the administrative dashboard and project state.
// harness/admin/store.mjs - one JSON book a tile keeps: read once at start, written whole and atomically (a temp file
// renamed over it, 0600), one change at a time (LESSONS.md S-13). A book that cannot be read is left alone and nothing
// is written to it until it is fixed or moved; a failed write puts the book back as it was.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Create the persistence layer for administrative data.
export function createStore(file, empty, log) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  let book = JSON.parse(JSON.stringify(empty));
  let damaged = false;
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v) || v.v !== empty.v) throw new Error('not this book');
    book = Object.assign(JSON.parse(JSON.stringify(empty)), v);
  } catch (err) {
    if (err && err.code !== 'ENOENT') { damaged = true; (log || console.log)('[admin] ' + file + ' could not be read (' + err.message + '); nothing is written to it until it is fixed or moved'); }
  }
  let queue = Promise.resolve();
  // Serialize the supplied update to stored records.
  function change(fn) {
    const job = queue.then(async () => {
      if (damaged) throw Object.assign(new Error('the book is damaged'), { reason: 'book-damaged' });
      const before = JSON.stringify(book);
      const out = fn(book);
      const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
      try { await fsp.writeFile(tmp, JSON.stringify(book), { mode: 0o600 }); await fsp.rename(tmp, file); }
      catch (err) { book = JSON.parse(before); try { await fsp.rm(tmp, { force: true }); } catch (e) { /* not there */ } throw Object.assign(err, { reason: 'not-saved' }); }
      return out;
    });
    queue = job.catch(() => {});
    return job;
  }
  return { get: () => book, change, damaged: () => damaged, flush: () => queue };
}

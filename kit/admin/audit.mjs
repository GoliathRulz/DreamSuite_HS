// Flow: Record each administrative change in the appropriate audit file.
// Works with: ../console/book.mjs.
// harness/admin/audit.mjs - THE AUDIT LOG: one line for every change made through the Admin (who, when, what, from
// which address), one file a month (audit-YYYY-MM.jsonl, 0600), appended, never trimmed or rewritten by the kit
// (LESSONS.md W-14: an audit record is never deleted automatically). A secret, a key or a code is never written here:
// callers pass only names and ids.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { text } from '../console/book.mjs';

// Filename pattern for identifying audit logs.
const FILE_SHAPE = /^audit-(\d{4}-\d{2})\.jsonl$/;

// Build the writer for administrative audit records.
export function createAudit(dir, now) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  let queue = Promise.resolve();
  const fileFor = (t) => path.join(dir, 'audit-' + new Date(t).toISOString().slice(0, 7) + '.jsonl');

  /** Appends one entry: { by, action, target, ip, detail }. Resolves when it is on disk; rejects when it is not. */
  function add(entry) {
    const t = now();
    const row = {
      at: new Date(t).toISOString(), by: text(entry.by, 40), action: text(entry.action, 60), target: text(entry.target, 120) || null,
      ip: text(entry.ip, 60) || null, detail: text(entry.detail, 300) || null,
    };
    const job = queue.then(() => fsp.appendFile(fileFor(t), JSON.stringify(row) + '\n', { mode: 0o600 }));
    queue = job.catch(() => {});
    return job;
  }

  /** The newest `limit` entries, newest first, from the newest months. */
  async function recent(limit) {
    const max = Math.min(Math.max(1, limit || 100), 500);
    let files = [];
    try { files = (await fsp.readdir(dir)).filter((f) => FILE_SHAPE.test(f)).sort().reverse(); } catch (err) { return []; }
    const out = [];
    for (const f of files) {
      const lines = (await fsp.readFile(path.join(dir, f), 'utf8')).split('\n').filter(Boolean).reverse();
      for (const l of lines) { try { out.push(JSON.parse(l)); } catch (err) { /* a torn line is skipped, never removed */ } if (out.length >= max) return out; }
    }
    return out;
  }

  return { add, recent, flush: () => queue };
}

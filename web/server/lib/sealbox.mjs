// sealbox.mjs - seals and opens short texts with AES-256-GCM under a key kept in the data folder, never in the
// database, so a copy of the database holds nothing readable. Each kind of data has its own key file (chat.key for
// team chat, clients.key for client fields), made once (32 random bytes, owner-only) and refused when it is a link
// or the wrong size. A sealed text is a 12-byte nonce, the 16-byte tag, then the text; an id bound in as extra data
// stops a sealed text from being moved to another record.
// Flow: box(dataDir, 'chat.key') at server start -> seal(id, text) when saving -> open(id, sealed) when reading.
// Works with: lib/chat.mjs, lib/clients.mjs, server.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Reads (or makes, on the first start) one key file in the data folder and returns its seal and open functions.
export function box(dataDir, file) {
  const f = path.join(dataDir, file);
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32), { mode: 0o600, flag: 'wx' });
  if (fs.lstatSync(f).isSymbolicLink()) throw new Error(file + ' in the data folder is a link: remove it');
  const key = fs.readFileSync(f);
  if (key.length !== 32) throw new Error(file + ' in the data folder is damaged: it must be 32 bytes');
  return {
    // Seals one text with its record id bound in.
    seal(id, text) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      c.setAAD(Buffer.from(id));
      const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), body]);
    },
    // Opens one sealed text, or null when it does not open (damaged, or moved to another record).
    open(id, sealed) {
      try {
        const d = crypto.createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12));
        d.setAAD(Buffer.from(id));
        d.setAuthTag(sealed.subarray(12, 28));
        return Buffer.concat([d.update(sealed.subarray(28)), d.final()]).toString('utf8');
      } catch {
        return null;
      }
    },
  };
}

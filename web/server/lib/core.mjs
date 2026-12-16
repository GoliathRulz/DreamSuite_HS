// core.mjs - loads the DreamSuite core add-on (src-tauri/napi, built as dreamsuite.node), the same Rust the desktop
// app runs, and names the one vault file each account owns under the server's data folder. A path here is always
// made from the server's own settings and an account id the server made, never from anything a browser sent.
// Flow: server.mjs calls load(); auth.mjs opens vaults through vaultFor(); routes call catalogue and missionsList.
// Works with: src-tauri/napi/src/lib.rs (the add-on), lib/auth.mjs, docs/WEB-EDITION.md ("The shared core").
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// This folder, and the native core once loaded.
const HERE = path.dirname(fileURLToPath(import.meta.url));
let core = null;

// Loads the add-on from DREAMSUITE_CORE or web/server/native/dreamsuite.node; throws a plain sentence when missing.
export function load(env = process.env) {
  const file = env.DREAMSUITE_CORE || path.join(HERE, '..', 'native', 'dreamsuite.node');
  if (!fs.existsSync(file))
    throw new Error(
      'The DreamSuite core add-on is missing at ' + file + ': run npm run build-core (docs/WEB-EDITION.md)',
    );
  core = createRequire(import.meta.url)(file);
  return core;
}

// Returns the loaded core add-on, or throws when missing.
export function get() {
  if (!core) throw new Error('the core is not loaded');
  return core;
}

// An account id the server made: 32 lower-case hex characters, so it is always safe as a file name.
export function validId(id) {
  return /^[0-9a-f]{32}$/.test(String(id));
}

// The vault handle for one account: a file named by its id in the server's vaults folder.
export function vaultFor(config, id) {
  if (!validId(id)) throw new Error('not an account');
  fs.mkdirSync(config.vaults, { recursive: true, mode: 0o700 });
  return new (get().Vault)(path.join(config.vaults, id + '.json'));
}

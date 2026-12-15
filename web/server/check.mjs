// check.mjs - the by-hand install checker (npm run check): says, line by line, whether this machine has what the web
// edition needs, and what to do about each thing that is missing, as the desktop setup preflight does. It changes
// nothing: it reads the settings, loads the core, asks PostgreSQL its version and tries the data folder.
// Flow: npm run check -> each check prints PASS or FIX with the step to take; exit 1 when anything needs fixing.
// Works with: lib/config.mjs, lib/core.mjs, docs/WEB-EDITION.md ("Install by hand").
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as config from './lib/config.mjs';
import * as core from './lib/core.mjs';

let bad = 0;
// Prints one result line; a fix line counts towards the exit code.
const say = (ok, what, fix) => {
  console.log((ok ? 'PASS ' : 'FIX  ') + what + (ok || !fix ? '' : '\n     ' + fix));
  if (!ok) bad++;
};

const [maj, min] = process.versions.node.split('.').map(Number);
say(
  maj > 26 || (maj === 26 && min >= 15),
  'Node.js ' + process.versions.node + ' (needs 26.15 or later, the LTS line)',
  'Install Node.js 26 LTS from https://nodejs.org/',
);
let git = '';
try {
  git = execFileSync('git', ['--version']).toString().trim();
} catch (e) {
  git = '';
}
say(!!git, git || 'Git', 'Install Git (Missions are Git folders): https://git-scm.com/downloads');
let c = null;
try {
  c = config.load();
  say(
    true,
    'Settings: ' +
      c.origin +
      (c.tlsCert ? ' with its own certificate' : c.proxy ? ' behind a proxy that does HTTPS' : ' (this machine only)'),
  );
} catch (e) {
  say(false, 'Settings', e.message);
}
try {
  const k = core.load();
  say(true, 'DreamSuite core ' + k.coreVersion());
} catch (e) {
  say(false, 'DreamSuite core add-on', e.message);
}
if (c) {
  try {
    const f = path.join(c.data, '.write-test');
    fs.writeFileSync(f, 'x');
    fs.rmSync(f);
    say(true, 'Data folder ' + c.data + ' is writable');
  } catch (e) {
    say(
      false,
      'Data folder ' + c.data,
      'Make it writable by the user that runs DreamSuite (and by no one else): ' + e.message,
    );
  }
  try {
    const pg = (await import('pg')).default;
    const cl = new pg.Client({
      connectionString: c.db,
      ssl: c.dbSsl === 'require' ? { rejectUnauthorized: true } : undefined,
      connectionTimeoutMillis: 8000,
    });
    await cl.connect();
    const v = (await cl.query('SHOW server_version_num')).rows[0].server_version_num;
    await cl.end();
    const n = Number(v);
    say(
      n >= 180000,
      'PostgreSQL ' + Math.floor(n / 10000) + '.' + (n % 10000) + ' (needs 18 or later)',
      'Upgrade to PostgreSQL 18: https://www.postgresql.org/download/',
    );
  } catch (e) {
    say(
      false,
      'PostgreSQL at DATABASE_URL',
      'Check the address, the password and that the database exists: ' + e.message,
    );
  }
}
console.log(bad ? '\n' + bad + ' thing(s) to fix before npm start.' : '\nReady: npm start');
process.exit(bad ? 1 : 0);

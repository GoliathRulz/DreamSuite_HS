// server.mjs - starts the DreamSuite web edition: reads and checks the settings, loads the shared Rust core, opens
// PostgreSQL and applies its migrations, prints the one-time owner setup code when there is no owner yet, then serves
// HTTPS itself (TLS_CERT_FILE/TLS_KEY_FILE) or plain HTTP to a trusted proxy that does HTTPS
// (DREAMSUITE_TRUST_PROXY=1), or plain HTTP on localhost only. Every quiet session is closed each minute, and Memory
// Guard (lib/health.mjs) reads the server's memory every 30 seconds.
// Flow: node server/server.mjs (npm start) -> config.load -> core.load -> db.open + migrate -> roles.load -> listen ->
// routes.handle.
// Works with: lib/config.mjs, lib/core.mjs, lib/db.mjs, lib/auth.mjs, lib/routes.mjs, docs/WEB-EDITION.md.
import { createLab, loadPlans } from './lib/lab.mjs';
import { testing } from './lib/stories.mjs';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import * as config from './lib/config.mjs';
import * as core from './lib/core.mjs';
import * as db from './lib/db.mjs';
import * as auth from './lib/auth.mjs';
import * as roles from './lib/roles.mjs';
import { handle } from './lib/routes.mjs';
import { stopAll } from './lib/link.mjs';
import * as health from './lib/health.mjs';
import * as rules from './lib/rules.mjs';
import * as chat from './lib/chat.mjs';
import * as life from './lib/lifecycle.mjs';
import { scan } from './lib/art-scan.mjs';
import * as art from './lib/art.mjs';
import * as phone from './lib/phone.mjs';
import * as remoteWork from './lib/remote-work.mjs';
import * as contracts from './lib/contracts.mjs';
import * as intake from './lib/intake.mjs';
import * as clients from './lib/clients.mjs';
import * as bell from './lib/bell.mjs';

// Starts everything and returns the listening server (tests stop it with close()).
export async function start(env = process.env) {
  const c = config.load(env);
  core.load(env);
  db.open(c);
  await db.migrate();
  await roles.load();
  await rules.load();
  chat.start(c);
  clients.start(c);
  intake.start(c);
  contracts.start(c);
  art.start(c, env.DREAMSUITE_ART_MODEL, env.DREAMSUITE_ART_CLAMD === 'local' ? scan : null);
  remoteWork.start(c);
  await life.sweep();
  phone.start(c);
  bell.start();
  if (await auth.needsOwner()) auth.newSetupCode();
  const lab = createLab(
    c,
    loadPlans(env.DREAMSUITE_TEST_LAB),
    async (s, id) => auth.present(c, s) && (await testing(s, id)),
  );
  const runtime = Object.freeze({ ...c, lab });
  const onReq = (req, res) => {
    handle(req, res, runtime).catch((e) => {
      console.error('[web] ' + e.message);
      try {
        res.statusCode = 500;
        res.end();
      } catch {
        /* closed */
      }
    });
  };
  const srv = c.tlsCert
    ? https.createServer(
        { cert: fs.readFileSync(c.tlsCert), key: fs.readFileSync(c.tlsKey), minVersion: 'TLSv1.2' },
        onReq,
      )
    : http.createServer(onReq);
  srv.headersTimeout = 20000;
  srv.requestTimeout = 30000;
  srv.keepAliveTimeout = 5000;
  health.start(stopAll);
  const timer = setInterval(
    () =>
      auth
        .sweep(c)
        .then(() => life.sweep())
        .then(() => art.sweep())
        .catch((e) => console.error('[web] sweep: ' + e.message)),
    60000,
  );
  timer.unref();
  await new Promise((resolve) => srv.listen(c.port, c.listen, resolve));
  console.log(
    '[web] DreamSuite web edition ' +
      core.get().coreVersion() +
      ' on ' +
      c.origin +
      ' (listening on ' +
      c.listen +
      ':' +
      srv.address().port +
      ')',
  );
  srv.on('close', () => {
    clearInterval(timer);
    health.stop();
    chat.stop();
    phone.stop();
    bell.stop();
    db.close().catch(() => {});
  });
  // Stopping lets every waiting device sync go first, so close() does not wait 20 seconds for them.
  const close = srv.close.bind(srv);
  srv.close = (cb) => {
    stopAll();
    return close(cb);
  };
  return srv;
}

if (import.meta.url === 'file://' + process.argv[1]) {
  start().catch((e) => {
    console.error('DreamSuite web edition did not start: ' + e.message);
    process.exit(1);
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
}

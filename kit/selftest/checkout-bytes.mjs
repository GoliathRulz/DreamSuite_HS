// Flow: Exercise checkout bytes behavior with controlled cases and report each assertion.
// Works with: ../bin/checkout-bytes.mjs.
// harness/selftest/checkout-bytes.mjs - real Git checkout fixtures for P-4 byte fidelity.
// Uses only the caller's disposable directory. Proves repair preserves source edits and staged content.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { inspectCheckout, requireCheckoutBytes } from '../bin/checkout-bytes.mjs';

/** Exercise real CRLF conversion, safe repair and refusal of modified files; caller owns cleanup. */
export function checkoutBytesSelftest(check, temp) {
  const root = path.join(temp, 'checkout with spaces and %');
  fs.mkdirSync(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(root, 'plain file.txt'), 'first\nsecond\n');
  fs.writeFileSync(path.join(root, 'edited.txt'), 'kept\n');
  git('add', '.');
  check('checkout bytes: original LF passes', inspectCheckout(root).ok);
  fs.writeFileSync(path.join(root, 'plain file.txt'), 'first\r\nsecond\r\n');
  let refused = false;
  try { requireCheckoutBytes(root); } catch { refused = true; }
  check('checkout bytes: conversion stops preflight before suites', refused && !inspectCheckout(root).ok);
  const repaired = inspectCheckout(root, { repair: true });
  check('checkout bytes: byte-equivalent repair restores exact source', repaired.ok && repaired.repaired.length === 1 && fs.readFileSync(path.join(root, 'plain file.txt'), 'utf8') === 'first\nsecond\n');
  fs.writeFileSync(path.join(root, 'edited.txt'), 'user changes\r\n');
  const before = fs.readFileSync(path.join(root, 'edited.txt'));
  const result = inspectCheckout(root, { repair: true });
  check('checkout bytes: real edits survive repair and fail closed', !result.ok && fs.readFileSync(path.join(root, 'edited.txt')).equals(before) && git('show', ':edited.txt').toString() === 'kept\n');
  fs.writeFileSync(path.join(root, 'edited.txt'), 'user changes\n');
  check('checkout bytes: real LF edits remain permitted', inspectCheckout(root).ok);
}

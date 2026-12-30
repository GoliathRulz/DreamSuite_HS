// Flow: Check for inherited desktop settings before headless browser work.
// Works with: the harness runner and its project configuration.
// harness/bin/headless-environment.mjs - reject WSL desktop bindings before headless validation (CI-359).
// The WSL bridge can attach headless Chrome to a stalled desktop graphics context. Inspect only;
// never change the host, browser flags, clocks, limits or environment. Callers unset variables in their child.
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Display settings checked before headless execution.
export const GRAPHICS_VARIABLES = ['DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR'];

/** Return inherited desktop variable names on WSL; no values or credentials are reported. */
export function headlessEnvironmentProblems(env = process.env, platform = process.platform, release = os.release()) {
  if (platform !== 'linux' || !/microsoft|wsl/i.test(release)) return [];
  return GRAPHICS_VARIABLES.filter(name => !!env[name]);
}

/** Fail before suites on the known WSL context fault. The operator retains control of the child environment. */
export function requireHeadlessEnvironment(env = process.env, platform = process.platform, release = os.release()) {
  const problems = headlessEnvironmentProblems(env, platform, release);
  if (problems.length) throw new Error('Headless WSL validation inherited desktop bindings: ' + problems.join(', ') +
    '. Run the validation command in a child with env -u DISPLAY -u WAYLAND_DISPLAY -u XDG_RUNTIME_DIR. Do not change the desktop or test limits.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  requireHeadlessEnvironment();
  console.log('[preflight] headless environment passed');
}

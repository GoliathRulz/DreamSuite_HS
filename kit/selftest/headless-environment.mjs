// Flow: Exercise headless environment behavior with controlled cases and report each assertion.
// Works with: ../bin/headless-environment.mjs.
// harness/selftest/headless-environment.mjs - WSL preflight fixtures, without changing the running environment.
// CI-359: check every inherited desktop binding, child cleanup, platform boundaries and fail-closed reporting.
import { headlessEnvironmentProblems, requireHeadlessEnvironment, GRAPHICS_VARIABLES } from '../bin/headless-environment.mjs';

/** Check WSL fixtures with an explicit platform/kernel; mutate no process or desktop settings. */
export function headlessEnvironmentSelftest(check) {
  const release = '5.15.167.4-microsoft-standard-WSL2';
  for (const name of GRAPHICS_VARIABLES) {
    const env = { [name]: 'private-desktop-value' };
    let message = '';
    try { requireHeadlessEnvironment(env, 'linux', release); } catch (error) { message = error.message; }
    check('headless environment: WSL rejects ' + name + ' without exposing or mutating its value',
      message.includes(name) && !message.includes(env[name]) && env[name] === 'private-desktop-value');
  }
  check('headless environment: clean WSL child passes', headlessEnvironmentProblems({}, 'linux', release).length === 0);
  check('headless environment: native desktop platforms retain their own contract',
    headlessEnvironmentProblems({ DISPLAY: ':0' }, 'linux', '6.8.0-generic').length === 0 &&
    headlessEnvironmentProblems({ DISPLAY: ':0' }, 'win32', release).length === 0);
}

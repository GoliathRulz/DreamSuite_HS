// Flow: Read pull request grouping options and validate the configured limits.
// Works with: the harness runner and its project configuration.
// harness/bin/carrier-settings.mjs - the "carrier" settings of harness.config.json, checked (LESSONS.md P-43). Kept
// apart from carrier.mjs so config.mjs can check them without loading the carrier tool (which reads config.mjs).
export const BATCH_MAX = 5;

/** The project's carrier settings, checked: a wrong one keeps its starting value and says so. */
export function settingsOf(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const s = { batchMax: BATCH_MAX, settledOnce: ['CHANGELOG.md', 'RELEASE_NOTES.md'], prRef: 'refs/pull/{n}/head', remote: 'origin' };
  const problems = [];
  if (r.batchMax != null) { if (Number.isInteger(r.batchMax) && r.batchMax >= 1 && r.batchMax <= 10) s.batchMax = r.batchMax; else problems.push('carrier.batchMax: a whole number from 1 to 10'); }
  if (r.settledOnce != null) {
    if (Array.isArray(r.settledOnce) && r.settledOnce.length <= 50 && r.settledOnce.every((g) => typeof g === 'string' && /^[A-Za-z0-9._/*-]{1,200}$/.test(g) && !g.includes('..'))) s.settledOnce = r.settledOnce;
    else problems.push('carrier.settledOnce: a list of file paths or globs in the repository');
  }
  if (r.prRef != null) { if (typeof r.prRef === 'string' && /^refs\/[A-Za-z0-9._/-]*\{n\}[A-Za-z0-9._/-]*$/.test(r.prRef)) s.prRef = r.prRef; else problems.push('carrier.prRef: a ref with {n} for the number, like refs/pull/{n}/head'); }
  if (r.remote != null) { if (typeof r.remote === 'string' && /^[A-Za-z0-9._-]{1,50}$/.test(r.remote)) s.remote = r.remote; else problems.push('carrier.remote: a remote name'); }
  return { settings: s, problems };
}


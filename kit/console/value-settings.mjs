// Flow: Validate configured targets for measuring the delivery process.
// Works with: the console dashboard and run ledger.
// harness/console/value-settings.mjs - the "value" settings of harness.config.json, checked (LESSONS.md P-44): the five
// measures' targets and the security suites. Kept apart from value.mjs so config.mjs checks them without the book.
export const MEASURES = ['efficiency', 'speed', 'accuracy', 'quality', 'security'];
export const TARGETS = { efficiency: 50, speed: 90, accuracy: 95, quality: 95, security: 100 };

/** The project's settings, checked: a target out of range keeps its starting value and says so. */
export function settingsOf(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const targets = Object.assign({}, TARGETS); const problems = [];
  const t = r.targets && typeof r.targets === 'object' && !Array.isArray(r.targets) ? r.targets : {};
  for (const k of Object.keys(t)) {
    if (!MEASURES.includes(k)) { problems.push('value.targets.' + k + ': not one of ' + MEASURES.join(', ')); continue; }
    if (Number.isFinite(t[k]) && t[k] >= 0 && t[k] <= 100) targets[k] = t[k]; else problems.push('value.targets.' + k + ': a number from 0 to 100');
  }
  let security = null;
  if (r.security != null) {
    if (Array.isArray(r.security) && r.security.length <= 100 && r.security.every((s) => typeof s === 'string' && s.length <= 200)) security = r.security;
    else problems.push('value.security: a list of suite names');
  }
  return { targets, security, problems };
}


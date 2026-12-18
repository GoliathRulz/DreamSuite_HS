// Local prototyping is an onboarding preference per Mission. It never changes device policy.
// Flow: verify this PC has no Admin pairing, skip only optional hosting steps and recheck on upgrade.
// Works with: wizard.js, app-rules.js, missions.js and the existing link_status command.
(() => {
  const $ = (id) => document.getElementById(id);
  const invoke = window.__TAURI__?.core?.invoke;
  let key = '',
    active = false,
    prototype = false,
    revision = 0;
  const optional = (id) => ['github', 'settings', 'owner'].includes(id);
  const localKey = (s) => 'ds.solo.mission:' + (s.project || s.workspace);
  // Offer this path only after the native link check succeeds.
  async function available() {
    try {
      return (await invoke('link_status'))?.linked === false;
    } catch {
      return false;
    }
  }
  // Store only a local UI preference. Keep proof, vault and device checks intact.
  async function remember() {
    const s = await invoke('engine_status');
    if (!s?.project || !(await available())) return false;
    localStorage.setItem(localKey(s), '1');
    return true;
  }
  // Recheck pairing after every Mission change and before hiding optional steps.
  async function apply(s) {
    const id = ++revision;
    const next = localKey(s);
    let enabled = false;
    try {
      enabled = localStorage.getItem(next) === '1' && (await available());
    } catch {
      // Keep normal setup when local storage is unavailable.
    }
    if (id !== revision) return false;
    const mission = (s.project || '').split(/[\\/]/).pop();
    const badge =
      mission && invoke
        ? await invoke('prototype_action', { request: { mission, action: 'badge' } }).catch(() => null)
        : null;
    if (id !== revision) return false;
    prototype = badge?.prototype === true;
    enabled ||= prototype;
    const changed = key !== next || active !== enabled;
    active = enabled;
    key = next;
    $('solo-panel').hidden = !active;
    $('solo-panel').querySelector('h3').textContent = prototype
      ? 'Prototype / non-production'
      : 'Solo / Localhost only';
    $('solo-panel').querySelector('p').textContent = prototype
      ? 'Build and review locally. Use GitLite in Missions for releases and conversion.'
      : 'Build, check and preview on this PC without a hosted Admin or GitHub. External tools may still connect or charge you.';
    $('solo-upgrade').closest('details').hidden = prototype;
    if (changed) $('mi-solo').checked = active && !prototype;
    fields();
    if (active) {
      $('a-runner').value = 'local';
      s.steps = s.steps.filter((x) => !optional(x.id));
    }
    return true;
  }
  // Preserve an unfinished server plan if the user changes their mind.
  function fields() {
    const draft = $('mi-prototype').checked || $('mi-stage').value === 'internal prototype';
    $('mi-lite-details').hidden = !draft;
    $('mi-awareness-preview').textContent =
      'Prototype / testing / ' + ($('mi-awareness').value || 'No description supplied.');
    const local = $('mi-solo').checked || draft;
    $('mi-hosting').hidden = local;
    $('mi-new-repo').closest('label').hidden = local;
  }
  $('mi-solo').onchange = fields;
  $('mi-prototype').onchange = () => {
    if (!$('mi-prototype').checked && $('mi-stage').value === 'internal prototype') $('mi-stage').value = 'undecided';
    fields();
  };
  $('mi-stage').addEventListener('change', () => {
    $('mi-prototype').checked = $('mi-stage').value === 'internal prototype';
    fields();
  });
  $('mi-awareness').oninput = fields;
  $('solo-upgrade').onclick = async () => {
    if (!key) return;
    // Leave local onboarding intact until pairing actually succeeds.
    window.DS.go('admin');
    $('link')?.scrollIntoView({ block: 'center' });
  };
  $('solo-mission').onclick = () => {
    window.DS.go('missions');
    $('mi-t-hangar').click();
    const preview = $('mrev-preview');
    preview.open = true;
    const target = preview.getClientRects().length ? preview.querySelector('summary') : $('mi-t-hangar');
    target.focus();
    target.scrollIntoView({ block: 'center' });
  };
  window.Solo = {
    apply,
    available,
    remember,
    optional,
    fields,
    get prototype() {
      return prototype;
    },
    get active() {
      return active;
    },
  };
})();

// Guide desktop publishers without collecting credentials or granting release authority.
// Flow: check the selected Mission on demand, then walk through one platform at a time.
// Works with: missions.js, prototype_action and the restricted mission_repo_page command.
(() => {
  'use strict';
  const get = (id) => document.getElementById('sign-' + id);
  const invoke = window.__TAURI__?.core?.invoke;
  const guide = get('guide');
  const paths = {
    Windows: [
      'Open portal.azure.com. Choose Subscriptions, your subscription, then Resource providers. Register Microsoft.CodeSigning. Create an Artifact Signing account. Check Basic pricing first. For an individual, match Azure billing to your ID. Removing the signing account later stops new signing. Existing valid timestamps survive cancellation.',
      'In Access control (IAM), assign yourself Artifact Signing Identity Verifier. Open Identity validations, select Organization or Individual, then New identity and Public. Complete the identity check with Microsoft. Once approved, create a Public Trust certificate profile. Check the publisher name.',
      'In Microsoft Entra, register a release app. Add a GitHub federated credential for this repository and the windows-publisher environment. Use OIDC to avoid saving a client password. Grant only Artifact Signing Certificate Profile Signer at the profile scope. Sign and timestamp the app, then package and sign the installer.',
      'Run Get-AuthenticodeSignature on each executable and installer in PowerShell. Require Valid, the expected publisher and a trusted timestamp. Generate checksums and update signatures last. Test a clean install, upgrade and rollback.',
    ],
    macOS: [
      'Open developer.apple.com/account. Check the paid membership and legal name. The Account Holder creates a Developer ID Application certificate for direct downloads. A hosted Mac can build from a Windows project.',
      'On Windows, use OpenSSL to generate an encrypted RSA key and a certificate signing request. Upload only the request to Apple. Pair the downloaded certificate with the private key in a password-protected P12. Back it up securely.',
      'Create a mac-release environment. Store the base64 P12 as APPLE_CERTIFICATE and its password as APPLE_CERTIFICATE_PASSWORD. Add APPLE_ID, APPLE_TEAM_ID and an app-specific APPLE_PASSWORD. Require approval and pass secrets only to the reviewed signing step.',
      'Save the script as tools/mac-import.sh. On a fresh GitHub-hosted Mac, run source tools/mac-import.sh in Bash before signing in the same step. OpenSSL checks the P12 first. If that fails, check the file and export password. If only Keychain fails, a temporary copy retries automatically. Wait for the final result.',
      'Use notarytool to submit the disk image and require Accepted. Staple and validate the ticket. Verify the app with codesign and Gatekeeper. Test a fresh download, upgrade and rollback on Intel and Apple silicon.',
    ],
  };
  let current,
    serial = 0,
    platform = '',
    index = 0;
  // Carry only a Mission identifier and platform across the existing post-launch reload.
  function plan(id, target) {
    try {
      if (id && Object.hasOwn(paths, target)) sessionStorage.setItem('ds-sign-next', JSON.stringify([id, target]));
    } catch {
      // Storage can be unavailable. The guide still opens manually.
    }
  }
  // Never carry a launch preference to another Mission.
  function resume(id) {
    try {
      const value = sessionStorage.getItem('ds-sign-next');
      if (!value) return '';
      sessionStorage.removeItem('ds-sign-next');
      const [mission, target] = JSON.parse(value);
      if (id === mission && Object.hasOwn(paths, target)) return target;
    } catch {
      // Discard malformed or unavailable session state.
    }
    return '';
  }
  let pending = '';
  // Cancel stale checks when another Mission becomes active.
  function select(mission) {
    if (current?.id === mission?.id && current?.repo === mission?.repo && current?.name === mission?.name) return;
    current = mission;
    serial++;
    guide.open = false;
    guide.hidden = !mission?.id || new URLSearchParams(location.search).has('pop');
    get('panel').hidden = true;
    get('status').textContent = '';
    pending = guide.hidden ? '' : resume(mission.id);
    if (pending && !document.querySelector('dialog[open]')) {
      window.DSApp?.go('missions');
      guide.open = true;
      guide.querySelector('summary').focus();
    }
  }
  // Render one action and keep manual steps separate from verified state.
  function show(target, position) {
    platform = target;
    index = position;
    const steps = paths[platform];
    get('provider').textContent = platform === 'Windows' ? 'Open Azure' : 'Open Apple Developer';
    get('steps').hidden = false;
    get('step').textContent = platform + ' ' + (index + 1) + ' of ' + steps.length + '. ' + steps[index];
    get('back').disabled = index === 0;
    get('next').disabled = index === steps.length - 1;
    get('open').hidden = index !== 2 || !current.repo;
    get('import').hidden = platform !== 'macOS' || index !== 3;
    preview(false);
    get('message').textContent = '';
    if (index === 2)
      get('step').textContent += current.repo
        ? ' Restrict ' + current.repo + ' to reviewed release branches and require approval.'
        : ' No repository linked. Use a secured release machine or link a repository first.';
  }
  // Check only local metadata when the user opens this guide.
  guide.ontoggle = async () => {
    const token = ++serial;
    get('panel').hidden = true;
    get('steps').hidden = true;
    if (!guide.open || !current?.id) return;
    get('status').textContent = 'Checking Mission type on this PC...';
    try {
      const badge = await invoke('prototype_action', { request: { mission: current.id, action: 'badge' } });
      if (token !== serial) return;
      if (typeof badge?.prototype !== 'boolean') throw Error();
      get('status').textContent = badge.prototype
        ? 'Local only. Use GitLite until this prototype completes conversion and any required approvals.'
        : current.name +
          ' | Choose a download platform. This guide does not verify credentials, grant approval or publish. Keep keys and passwords out of chat and project files.';
      get('panel').hidden = badge.prototype;
      if (pending && !badge.prototype) show(pending, 0);
      pending = '';
    } catch {
      if (token === serial)
        get('status').textContent = 'Could not check this Mission. Close and reopen the guide to retry.';
    }
  };
  get('win').onclick = () => show('Windows', 0);
  get('mac').onclick = () => show('macOS', 0);
  get('next').onclick = () => show(platform, index + 1);
  get('back').onclick = () => show(platform, index - 1);
  // Display only the bundled script. No Mission data or credentials enter the snippet.
  function preview(visible) {
    get('source').hidden = !visible;
    get('preview').setAttribute('aria-expanded', String(visible));
    get('preview').textContent = visible ? 'Hide script' : 'View script';
  }
  get('preview').onclick = () => preview(get('source').hidden);
  get('copy').onclick = async () => {
    const token = serial;
    try {
      await navigator.clipboard.writeText(get('source').textContent);
      if (token === serial && !get('import').hidden)
        get('message').textContent = 'Copied. Review the script before adding it to your signing job.';
    } catch {
      if (token !== serial || get('import').hidden) return;
      preview(true);
      get('message').textContent = 'Select and copy the script below the buttons.';
      get('source').focus();
    }
  };
  // Open only fixed official destinations through the native allowlist.
  async function openSite(site) {
    const token = serial;
    try {
      await invoke('signing_site', { site });
    } catch {
      if (token === serial)
        get('message').textContent = 'Check that the vault is unlocked and your browser is available.';
    }
  }
  get('provider').onclick = () => openSite(platform === 'Windows' ? 'azure' : 'apple');
  get('instructions').onclick = () => openSite('instructions');
  get('open').onclick = async () => {
    const token = serial;
    try {
      await invoke('mission_repo_page', { id: current.id, page: 'environments' });
    } catch {
      if (token === serial)
        get('message').textContent = 'Open Settings, then Environments in the linked GitHub repository.';
    }
  };
  window.SigningGuide = { select, plan };
})();

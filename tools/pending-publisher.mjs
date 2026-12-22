// Limit the temporary publisher exception to the reviewed 2.0.6 Windows release.
// Flow: reject mismatched versions, non-release jobs and configured publisher environments.
// Works with: build.yml, publisher-test.mjs and the protected windows-publisher environment.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Both source and dispatch must name the same approved patch.
export function pendingPublisher({ version, named, release, test, ref, configured }) {
  return (
    version === '2.0.6' &&
    named === version &&
    release === 'true' &&
    test === 'false' &&
    ref === 'refs/heads/main' &&
    configured === false
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const bundle = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).version;
  const configured = [
    'EXPECTED_PUBLISHER',
    'SIGN_ENDPOINT',
    'SIGN_ACCOUNT',
    'SIGN_PROFILE',
    'AZURE_CLIENT_ID',
    'AZURE_TENANT_ID',
    'AZURE_SUBSCRIPTION_ID',
  ].some((key) => !!env[key]);
  if (
    version !== bundle ||
    !pendingPublisher({
      version,
      named: env.NAMED,
      release: env.RELEASE,
      test: env.SIGN_TEST,
      ref: env.GITHUB_REF,
      configured,
    })
  ) {
    throw Error('Publisher exception refused. Use the regular signing process.');
  }
  console.log(
    '::warning::Windows publisher signing is pending for 2.0.6. Both independent release signatures remain mandatory.',
  );
}

#!/usr/bin/env bash
# Sign only the tested apps on an isolated GitHub Mac.
# Flow: import one identity, seal each app and disk image, notarize, staple and verify before upload.
# Works with: mac-verify.yml and the protected mac-release environment.
set -euo pipefail
umask 077
: "${APPLE_CERTIFICATE:?}" "${APPLE_CERTIFICATE_PASSWORD:?}" "${APPLE_ID:?}" "${APPLE_PASSWORD:?}" "${APPLE_TEAM_ID:?}"
[[ "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]
private=$(mktemp -d "$RUNNER_TEMP/ds-sign.XXXXXXXX")
chain="$private/publisher.keychain-db"
password=$(openssl rand -hex 32)
# Discard the temporary certificate and keychain even after a failed submission.
cleanup() {
  security delete-keychain "$chain" >/dev/null 2>&1 || true
  rm -f "$private/sign.p12" "$private/import.p12" "$private/public.pem"
}
trap cleanup EXIT
printf '%s' "$APPLE_CERTIFICATE" | base64 -D > "$private/sign.p12"
unset APPLE_CERTIFICATE
ssl="$(brew --prefix openssl@3)/bin/openssl"
if ! "$ssl" pkcs12 -in "$private/sign.p12" -noout -passin env:APPLE_CERTIFICATE_PASSWORD; then
  echo '::error::OpenSSL could not verify the P12. Check the Base64 file and its export password in mac-release. Apple account credentials have not been used.'
  exit 1
fi
security create-keychain -p "$password" "$chain"
security set-keychain-settings -lut 3600 "$chain"
security unlock-keychain -p "$password" "$chain"
if ! security import "$private/sign.p12" -k "$chain" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign; then
  echo 'P12 verified. Retrying Keychain with temporary compatibility packaging.'
  # Only the short-lived Keychain import copy uses 3DES. Plaintext travels through an anonymous pipe.
  export DS_IMPORT_PASSWORD
  DS_IMPORT_PASSWORD=$("$ssl" rand -hex 32)
  "$ssl" pkcs12 -in "$private/sign.p12" -passin env:APPLE_CERTIFICATE_PASSWORD -nokeys -out "$private/public.pem"
  "$ssl" pkcs12 -in "$private/sign.p12" -passin env:APPLE_CERTIFICATE_PASSWORD -nocerts -nodes |
    "$ssl" pkcs12 -export -in "$private/public.pem" -inkey /dev/stdin -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1 -iter 100000 \
      -passout env:DS_IMPORT_PASSWORD -out "$private/import.p12"
  security import "$private/import.p12" -k "$chain" -P "$DS_IMPORT_PASSWORD" -T /usr/bin/codesign
  unset DS_IMPORT_PASSWORD
fi
rm -f "$private/sign.p12" "$private/import.p12" "$private/public.pem"
unset APPLE_CERTIFICATE_PASSWORD
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$chain" >/dev/null
security list-keychains -d user -s "$chain"
identity=$(security find-identity -v -p codesigning "$chain" | awk -v team="($APPLE_TEAM_ID)\"" '/"Developer ID Application: / && $NF==team {print $2}')
[[ "$identity" =~ ^[0-9A-Fa-f]{40}$ ]]
mkdir verified-mac
for cpu in arm64 x86_64; do
  stage="$private/$cpu"
  mkdir "$stage"
  ditto -x -k "staging/mac-input-$cpu/app.zip" "$stage"
  app="$stage/DreamSuite Harness Studio.app"
  bin="$app/Contents/MacOS"
  version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
  lipo "$bin/dreamsuite-hs" -verify_arch "$cpu"
  lipo "$bin/node" -verify_arch "$cpu"
  # Preserve upstream Node's entitlements and publisher. Fail closed on a broken sidecar.
  codesign --verify --strict "$bin/node"
  codesign --force --options runtime --timestamp --sign "$identity" "$app"
  codesign --verify --deep --strict --verbose=2 "$app"
  ln -s /Applications "$stage/Applications"
  image="verified-mac/DreamSuite-$version-$cpu.dmg"
  hdiutil create -volname "DreamSuite" -srcfolder "$stage" -format UDZO "$image"
  codesign --timestamp --sign "$identity" "$image"
  xcrun notarytool submit "$image" --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" \
    --password "$APPLE_PASSWORD" --wait --timeout 20m --output-format json > "$private/result.json"
  test "$(plutil -extract status raw "$private/result.json")" = Accepted
  xcrun stapler staple "$image"
  xcrun stapler validate "$image"
  codesign --verify --strict "$image"
  hdiutil verify "$image"
  spctl --assess --type open --context context:primary-signature --verbose "$image"
  spctl --assess --type execute --verbose "$app"
done
cd verified-mac
shasum -a 256 ./*.dmg > SHA256SUMS

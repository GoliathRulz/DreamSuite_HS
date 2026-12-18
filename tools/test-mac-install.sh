#!/usr/bin/env bash
# Test a notarized app from the signed artifact on a fresh disposable Mac.
# Flow: check the native disk image, install, unmount, verify, launch twice and remove.
# Works with: mac-verify.yml and test-mac-launch.swift.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$RUNNER_OS" == macOS ]]
cpu=$(uname -m)
[[ "$cpu" == arm64 || "$cpu" == x86_64 ]]
version=$(plutil -extract version raw src-tauri/tauri.conf.json)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
cd verified-mac
name="DreamSuite-$version-$cpu.dmg"
test -f "$name"
expected=$(awk -v f="./$name" '$2==f {print $1}' SHA256SUMS)
[[ "$expected" =~ ^[0-9a-f]{64}$ ]]
printf '%s  %s\n' "$expected" "$name" | shasum -a 256 -c -
hdiutil verify "$name"
xcrun stapler validate "$name"
spctl --assess --type open --context context:primary-signature --verbose "$name"
mount=$(mktemp -d "$RUNNER_TEMP/ds-dmg.XXXXXXXX")
bundle="DreamSuite Harness Studio.app"
app="/Applications/$bundle"
test ! -e "$app"
test ! -L "$app"
test ! -e "$HOME/Library/Application Support/io.github.goliathrulz.dreamsuite"
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$name"
test -d "$mount/$bundle"
test ! -L "$mount/$bundle"
ditto "$mount/$bundle" "$app"
hdiutil detach "$mount"
rmdir "$mount"
codesign --verify --deep --strict --verbose=2 "$app"
spctl --assess --type execute --verbose "$app"
test "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist")" = io.github.goliathrulz.dreamsuite
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$version"
lipo "$app/Contents/MacOS/dreamsuite-hs" -verify_arch "$cpu"
"$app/Contents/MacOS/node" --version
test -d "$app/Contents/Resources/kit"
swift ../tools/test-mac-launch.swift "$app"
mv "$app" "$RUNNER_TEMP/removed-$cpu.app"
test ! -e "$app"
echo "Passed $version on $cpu: install, launch, quit, reopen and remove."

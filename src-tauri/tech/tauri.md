---
id: tauri
name: Tauri 2
area: Desktop shell
kind: library
licence: Apache-2.0 OR MIT
osi: yes
version: 2.13.0 (DreamSuite's own)
hosts: none
ports: none
keys: an updater signing key, kept only in GitHub secrets and on the owner's machine
sources: https://v2.tauri.app/release/, https://github.com/tauri-apps/tauri/releases
---
## What it is
A framework for desktop apps with a web page front and a Rust back. DreamSuite itself is built with it.

## In a mission
A desktop app mission has src-tauri/Cargo.toml naming the tauri crate; the Stack panel reads its version there.

## Security
Every command the page may call is listed in the app's capabilities; DreamSuite's rule is that commands take no paths, programs or flags from the page.

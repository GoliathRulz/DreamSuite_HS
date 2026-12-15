---
id: rust
name: Rust
area: Language
kind: language
licence: MIT OR Apache-2.0
osi: yes
version: 1.92 or later (DreamSuite's own minimum); the newest stable when installed from Settings
hosts: crates.io and static.rust-lang.org while building, none at run time
ports: none
keys: none
sources: https://www.rust-lang.org/policies/licenses, https://blog.rust-lang.org/releases/
---
## What it is
A programming language that builds fast native programs with memory safety checked by the compiler. DreamSuite's own back end is written in it, and so is every Tauri desktop app's.

## In a mission
DreamSuite can install it for you: Settings, Rust and Cargo (see Cargo in this catalogue).

A desktop app mission has src-tauri/Cargo.toml (or a Cargo.toml at its top); the Stack panel lists Rust from that file, beside Tauri.

## Security
Crates come from crates.io and are pinned in Cargo.lock; the open source scan checks them against OSV like the app's own.

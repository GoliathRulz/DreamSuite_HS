# The bundled Rust installer

`tools/fetch-rustup.mjs` puts the official rustup installer here before a Windows build (`rustup-init.exe`, pinned
by version and SHA-256, from static.rust-lang.org). The installer itself is not kept in git. The app checks the same
SHA-256 again before it runs it (src-tauri/src/rustup.rs).

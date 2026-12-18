# License texts of parts the build downloads

The Node.js runtime and the rustup installer are downloaded at build time (`tools/fetch-node.mjs`,
`tools/fetch-rustup.mjs`), so their license texts are kept here, one per pinned version:

- `node-v26.15.1-LICENSE`: https://raw.githubusercontent.com/nodejs/node/v26.15.1/LICENSE
- `rustup-1.29.3-LICENSE-MIT`, `rustup-1.29.3-LICENSE-APACHE`: https://github.com/rust-lang/rustup at tag 1.29.3

`tools/licenses-pack.mjs` reads them into the app's open source licenses file and fails when a pin moves and the file
for the new version is missing.

`upstream/` holds the license text of each package that ships none inside its own package, taken from its source
repository (`<name>-LICENSE`): alloc-stdlib (dropbox/rust-alloc-no-stdlib LICENSE), webview2-com (wravery/webview2-rs
LICENSE), wincode (anza-xyz/wincode LICENSE), napi (napi-rs/napi-rs LICENSE), pg-types and pgpass (the license section of
the README each ships), selectors (servo/stylo, MPL-2.0: the standard text, as cssparser 0.38.0 ships it).

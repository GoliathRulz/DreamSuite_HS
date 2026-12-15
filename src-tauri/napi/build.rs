//! Build script for the Node.js add-on: NAPI-RS sets the linker options a Node add-on needs on each platform.
//! Flow: cargo runs it before compiling src/lib.rs.
//! Works with: napi-build (NAPI-RS), web/server/lib/core.mjs (loads the built add-on).
/// Runs NAPI-RS's setup for the add-on build.
fn main() {
    napi_build::setup();
}

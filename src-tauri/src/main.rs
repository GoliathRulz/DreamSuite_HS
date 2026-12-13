// Prevents an extra console window on Windows in release builds.
//! The desktop entry point: it only hands over to the library.
//! Flow: Windows starts the exe, main() calls dreamsuite_lib::run(), which builds the window and the commands.
//! Works with: src/lib.rs (run).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// Starts the app by handing over to the library's run().
fn main() {
    dreamsuite_lib::run();
}

//! Flow: the program's entry point; it starts the app in lib.rs.
//! Works with: src/lib.rs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// Starts Dream Street's desktop app.
fn main() {
    dream_street_lib::run();
}

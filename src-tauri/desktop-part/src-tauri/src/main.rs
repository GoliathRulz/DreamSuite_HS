//! Flow: the program's entry point; it starts the app in lib.rs.
//! Works with: src/lib.rs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// Starts {{NAME}}'s desktop app and its window.
fn main() {
    {{CRATE}}_lib::run();
}

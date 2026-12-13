//! Flow: cargo runs this before compiling the app; it lists every command the window may call, and the Tauri app
//! manifest makes one permission per command, which capabilities/main.json then allows by name.
//! Works with: src/lib.rs (generate_handler lists the same commands), capabilities/main.json.

/// Lists the window's commands for the Tauri app manifest.
fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["desktop_info", "progress_open", "progress_save", "update_check", "update_install"])),
    )
    .expect("failed to run tauri-build");
}

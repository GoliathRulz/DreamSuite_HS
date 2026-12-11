// Only the two commands listed here can be called from the window, and only when a capability file allows them
// (Tauri 2 app manifest: https://v2.tauri.app/security/capabilities/).
fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["app_info", "engine_status", "open_game", "kit_releases", "kit_rules"])),
    )
    .expect("failed to run tauri-build");
}

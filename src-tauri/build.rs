// Only the commands listed here can be called from the window, and only when a capability file allows them
// (Tauri 2 app manifest: https://v2.tauri.app/security/capabilities/).
fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["app_info", "engine_status", "open_game", "kit_releases", "kit_rules",
                "vault_status", "vault_create", "vault_confirm", "vault_unlock", "vault_close", "vault_set", "vault_remove", "setup_run",
                "workspace_pick", "workspace_set", "workspace_reset", "gate_stats", "optional_set", "drive_space", "machine_health"])),
    )
    .expect("failed to run tauri-build");
}

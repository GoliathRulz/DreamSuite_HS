// Only the commands listed here can be called from the window, and only when a capability file allows them
// (Tauri 2 app manifest: https://v2.tauri.app/security/capabilities/).
//! Flow: cargo runs this before compiling the app; it lists every window command for the Tauri app manifest, which
//! generates one permission per command; capabilities/*.json then allow each by name.
//! Works with: src/lib.rs (generate_handler lists the same commands), capabilities/main.json and popout.json,
//! src/manifest.rs (its test checks every registered command is allowed).
fn main() {
    // Which commit this app was built from, shown beside its version so a person can tell builds apart.
    println!("cargo:rerun-if-env-changed=GITHUB_SHA");
    let sha = std::env::var("GITHUB_SHA").ok().filter(|s| s.len() >= 7 && s.chars().all(|c| c.is_ascii_hexdigit()));
    println!("cargo:rustc-env=DREAMSUITE_COMMIT={}", sha.map(|s| s[..7].to_string()).unwrap_or_else(|| "local".into()));
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["app_info", "engine_status", "open_game", "kit_releases", "kit_rules", "cleanup_run", "cleanup_view", "rollback_list", "rollback_start", "runner_status", "runner_setup", "runner_start", "runner_stop", "autostart_get", "autostart_set", "line_lock_set", "publish_status", "publish_check", "publish_public", "publish_open", "signing_key_status", "signing_key_make", "glossary_view", "glossary_save", "glossary_remove", "mission_rules", "mission_rule_save", "mission_rule_remove",
                "vault_status", "vault_create", "vault_confirm", "vault_unlock", "vault_close", "vault_set", "vault_remove", "vault_quick_status", "vault_hello_on", "vault_quick_off", "vault_open_hello", "vault_change_pass", "vault_forget", "vault_reenrol", "vault_recovery_new", "agent_connect_view", "agent_connect", "agent_disconnect", "agent_test", "agent_folder_pick", "agent_folder_reset", "uninstall_view", "uninstall_run", "setup_run",
                "workspace_pick", "workspace_set", "workspace_reset", "missions_list", "mission_pick", "mission_status_set", "mission_bin", "mission_bin_restore", "mission_create", "mission_adopt", "mission_repo_set", "mission_repo_open", "mission_repo_new", "mission_repo_page", "mission_starter", "mission_purpose_set", "mission_approve", "mission_stack_view", "mission_stack_save", "tech_view", "tech_request", "tech_check", "tech_approve", "tech_remove", "mission_releases", "mission_release_open", "data_view", "backup_make", "backup_test", "backup_restore", "backup_safety", "backup_sheet", "backup_restore_typed", "backup_mirror_pick", "backup_mirror_off", "watch_view", "mission_site_set", "mission_desktop_add", "watch_site_open", "web_site_check", "web_site_open", "link_status", "link_pair", "link_forget", "setup_preflight", "setup_fix_git", "setup_fix_open", "watch_start", "watch_stop", "code_record_export", "move_export", "move_import", "move_staged", "move_missions_in", "gate_stats", "console_view", "home_view", "local_server_view", "local_server_set", "weather_place_find", "weather_place_pick", "key_asks", "key_answer", "key_view", "key_resume", "key_mail_set", "relay_set", "weather_place_clear", "weather_now", "devices_view", "devices_shot", "playtest_view", "playtest_run", "playtest_shot", "logicmap_view", "popout_open", "popout_place", "popout_back", "a3d_status", "a3d_open", "a3d_place", "screens_list", "vr_spread", "health_view", "security_scan", "security_view", "app_update_install", "update_before_setup", "rust_status", "rust_install", "rust_update", "auto_patch_set", "updates_installed", "updates_roll_back", "optional_set", "vr_choose", "mission_vr_add", "first_test", "drive_space", "machine_health",
                "updates_check", "updates_later", "updates_open", "updates_install",
                "lock_status", "lock_now", "lock_open", "lock_set", "lock_off",
                "admin_status", "admin_open", "admin_owner_setup", "admin_runner_key", "mission_first_push", "mission_label_make", "mission_push_state", "mission_push_branch", "agent_proof_start", "agent_proof_status", "team_board", "team_post", "team_reply", "crew_view", "crew_set", "crew_run", "crew_stop", "admin_stop", "needs_view", "notify_set", "contract_list", "contract_add", "contract_act", "rule_note_list", "rule_note_add", "rule_note_act", "comms_view", "carrier_run",
                "speech_status", "speech_install", "speech_remove", "speech_say"])),
    )
    .expect("failed to run tauri-build");
}

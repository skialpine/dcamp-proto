fn main() {
    let os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let remote = std::env::var_os("CARGO_FEATURE_REMOTE_NOTIFICATIONS").is_some();
    if os == "ios" || (os == "macos" && !remote) {
        if os == "ios" {
            println!("cargo:rustc-link-lib=framework=BackgroundTasks");
            println!("cargo:rustc-link-lib=framework=UserNotifications");
        } else {
            println!("cargo:rustc-link-arg=-Wl,-weak_framework,UserNotifications");
            println!("cargo:rustc-link-lib=framework=AppKit");
            println!("cargo:rustc-link-lib=framework=WebKit");
        }
        let source = if remote {
            "src/ios_push.mm"
        } else {
            "src/apple_notification_poll.mm"
        };
        println!("cargo:rerun-if-changed={source}");
        cc::Build::new()
            .cpp(true)
            .flag("-fobjc-arc")
            .file(source)
            .compile("dcamp_apple_notifications");
    }
    if os == "ios" {
        println!("cargo:rerun-if-changed=src/ios_new_undo.mm");
        cc::Build::new()
            .cpp(true)
            .flag("-fobjc-arc")
            .file("src/ios_new_undo.mm")
            .compile("dcamp_ios_new_undo");
    }

    tauri_build::try_build(
        tauri_build::Attributes::new()
            .plugin(
                "dcamp-android-text-size",
                tauri_build::InlinedPlugin::new().commands(&["text_size"]),
            )
            .plugin(
                "dcamp-new-undo",
                tauri_build::InlinedPlugin::new().commands(&["set_available"]),
            )
            .plugin(
                "dcamp-share",
                tauri_build::InlinedPlugin::new().commands(&["share_link"]),
            )
            .plugin(
                "dcamp-share-inbox",
                tauri_build::InlinedPlugin::new().commands(&["peek", "ack"]),
            )
            .plugin(
                "dcamp-push",
                tauri_build::InlinedPlugin::new().commands(&[
                    "start",
                    "token",
                    "take_route",
                    "configure_poll",
                    "poll_status",
                    "poll_delivered",
                    "previous_poll_opt_in",
                ]),
            ),
    )
    .expect("couldn't configure dcamp native commands");
}

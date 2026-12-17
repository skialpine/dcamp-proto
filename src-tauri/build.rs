fn main() {
    let os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let remote = std::env::var_os("CARGO_FEATURE_REMOTE_NOTIFICATIONS").is_some();
    if os == "macos" || os == "ios" {
        println!("cargo:rustc-link-lib=framework=AuthenticationServices");
        println!("cargo:rustc-link-lib=framework=Security");
        compile_objcxx("src/apple_login.mm", "dcamp_apple_login");
    }
    if os == "android" {
        println!("cargo:rerun-if-env-changed=DCAMP_GRADLE_FCM");
        if let Ok(setting) = std::env::var("DCAMP_GRADLE_FCM") {
            assert_eq!(
                setting,
                remote.to_string(),
                "Android packaging requires dcampFcm and Cargo remote-notifications to be enabled together"
            );
        }
    }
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
        compile_objcxx(source, "dcamp_apple_notifications");
    }
    if os == "ios" {
        compile_objcxx("src/ios_new_undo.mm", "dcamp_ios_new_undo");
        compile_objcxx("src/ios_refresh.mm", "dcamp_ios_refresh");
    }

    tauri_build::try_build(
        tauri_build::Attributes::new()
            .plugin(
                "dcamp-diagnostics",
                tauri_build::InlinedPlugin::new().commands(&["diagnostics"]),
            )
            .plugin(
                "dcamp-startup",
                tauri_build::InlinedPlugin::new().commands(&["reachable"]),
            )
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

fn compile_objcxx(source: &str, archive: &str) {
    println!("cargo:rerun-if-changed={source}");
    cc::Build::new()
        .cpp(true)
        .flag("-fobjc-arc")
        .file(source)
        .compile(archive);
}

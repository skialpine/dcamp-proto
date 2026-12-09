fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("ios")
        && std::env::var_os("CARGO_FEATURE_REMOTE_NOTIFICATIONS").is_some()
    {
        println!("cargo:rerun-if-changed=src/ios_push.mm");
        println!("cargo:rustc-link-lib=framework=UserNotifications");
        cc::Build::new()
            .cpp(true)
            .flag("-fobjc-arc")
            .file("src/ios_push.mm")
            .compile("dcamp_ios_push");
    }

    tauri_build::try_build(
        tauri_build::Attributes::new()
            .plugin(
                "dcamp-android-text-size",
                tauri_build::InlinedPlugin::new().commands(&["text_size"]),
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
                tauri_build::InlinedPlugin::new().commands(&["start", "token", "take_route"]),
            ),
    )
    .expect("couldn't configure dcamp native commands");
}

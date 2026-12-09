fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().plugin(
        "dcamp-share",
        tauri_build::InlinedPlugin::new().commands(&["share_link"]),
    ))
    .expect("couldn't configure dcamp native commands");
}

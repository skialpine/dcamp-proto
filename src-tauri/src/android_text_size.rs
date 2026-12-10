use std::collections::BTreeMap;
use tauri::{
    plugin::{PluginHandle, TauriPlugin},
    Manager, Runtime, Webview,
};

#[tauri::command]
async fn text_size<R: Runtime>(
    webview: Webview<R>,
    choice: Option<String>,
) -> Result<String, String> {
    let current = webview.url().map_err(|error| error.to_string())?;
    if !(crate::is_dcamp_origin(&current) || crate::is_localized_dcamp_page(&current))
        || !matches!(current.path(), "/dcamp/settings" | "/dcamp/settings/")
    {
        return Err("Text size is only available in dcamp settings".into());
    }

    webview
        .state::<TextSizePlugin<R>>()
        .0
        .run_mobile_plugin_with_webview_async(
            &webview,
            "textSize",
            BTreeMap::from([("choice", choice)]),
        )
        .await
        .map_err(|error| error.to_string())
}

struct TextSizePlugin<R: Runtime>(PluginHandle<R>);

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::<R, ()>::new("dcamp-android-text-size")
        .invoke_handler(tauri::generate_handler![text_size])
        .setup(|app, api| {
            let handle = api.register_android_plugin(
                "com.decentespresso.dcamp.prototype",
                "DcampTextSizePlugin",
            )?;
            app.manage(TextSizePlugin(handle));
            Ok(())
        })
        .build()
}

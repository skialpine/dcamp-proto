use std::ffi::c_void;
use tauri::{plugin::TauriPlugin, Runtime, Webview};

extern "C" {
    fn dcamp_ios_new_undo(platform_view: *mut c_void, enabled: bool);
}

#[tauri::command]
fn set_available<R: Runtime>(webview: Webview<R>, available: bool) -> Result<(), String> {
    let url = webview.url().map_err(|error| error.to_string())?;
    if !crate::is_dcamp_command_page(&url) {
        return Err("New undo is available only in dcamp".into());
    }
    webview
        .with_webview(move |view| unsafe { dcamp_ios_new_undo(view.inner(), available) })
        .map_err(|error| error.to_string())
}

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::<R, ()>::new("dcamp-new-undo")
        .invoke_handler(tauri::generate_handler![set_available])
        .build()
}

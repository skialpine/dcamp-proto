use objc2::{
    rc::Retained,
    runtime::{AnyClass, Bool},
};
use objc2_foundation::{NSArray, NSString};
use tauri::{plugin::TauriPlugin, Runtime, Webview};

#[derive(serde::Serialize)]
struct SharedLink {
    id: String,
    url: String,
    title: Option<String>,
}

fn bridge() -> Option<&'static AnyClass> {
    AnyClass::get(c"DcampShareInboxBridge")
}

pub fn initialization_script() -> &'static str {
    if bridge().is_some() {
        include_str!("share-inbox.js")
    } else {
        ""
    }
}

fn bridge_for<R: Runtime>(webview: &Webview<R>) -> Result<Option<&'static AnyClass>, String> {
    let current = webview.url().map_err(|error| error.to_string())?;
    if !crate::is_dcamp_command_page(&current) {
        return Ok(None);
    }

    Ok(bridge())
}

#[tauri::command]
fn peek<R: Runtime>(webview: Webview<R>) -> Result<Option<SharedLink>, String> {
    let Some(bridge) = bridge_for(&webview)? else {
        return Ok(None);
    };
    // The opt-in Swift bridge gates access on active UIKit state.
    let fields: Option<Retained<NSArray<NSString>>> = unsafe { objc2::msg_send![bridge, peek] };
    let Some(fields) = fields.filter(|fields| fields.count() >= 2) else {
        return Ok(None);
    };
    let title = (fields.count() > 2).then(|| fields.objectAtIndex(2).to_string());
    Ok(Some(SharedLink {
        id: fields.objectAtIndex(0).to_string(),
        url: fields.objectAtIndex(1).to_string(),
        title,
    }))
}

#[tauri::command]
fn ack<R: Runtime>(webview: Webview<R>, id: String) -> Result<bool, String> {
    let Some(bridge) = bridge_for(&webview)? else {
        return Ok(false);
    };
    let id = NSString::from_str(&id);
    let acknowledged: Bool = unsafe { objc2::msg_send![bridge, ack: &*id] };
    Ok(acknowledged.as_bool())
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("dcamp-share-inbox")
        .invoke_handler(tauri::generate_handler![peek, ack])
        .build()
}

use std::collections::BTreeMap;

use objc2::{
    rc::Retained,
    runtime::{AnyClass, Bool},
};
use objc2_foundation::{NSArray, NSString};
use tauri::{plugin::TauriPlugin, Runtime, Webview};

type SharedLink = BTreeMap<&'static str, Option<String>>;

fn bridge_for<R: Runtime>(webview: &Webview<R>) -> Result<Option<&'static AnyClass>, String> {
    let current = webview.url().map_err(|error| error.to_string())?;
    let path = current.path();
    let is_dcamp_path = matches!(path, "/dcamp" | "/support/dcamp")
        || path.starts_with("/dcamp/")
        || path.starts_with("/support/dcamp/");
    if !is_dcamp_path
        || !(crate::is_dcamp_origin(&current) || crate::is_localized_dcamp_page(&current))
    {
        return Ok(None);
    }

    Ok(AnyClass::get(c"DcampShareInboxBridge"))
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
    Ok(Some(BTreeMap::from([
        ("id", Some(fields.objectAtIndex(0).to_string())),
        ("url", Some(fields.objectAtIndex(1).to_string())),
        ("title", title),
    ])))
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

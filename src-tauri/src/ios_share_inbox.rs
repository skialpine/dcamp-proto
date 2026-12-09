use std::collections::BTreeMap;

use objc2::{rc::Retained, runtime::AnyClass};
use objc2_foundation::{NSArray, NSString};
use tauri::{plugin::TauriPlugin, Runtime, Webview};

type SharedLink = BTreeMap<&'static str, Option<String>>;

#[tauri::command]
fn take<R: Runtime>(webview: Webview<R>) -> Result<Option<SharedLink>, String> {
    let current = webview.url().map_err(|error| error.to_string())?;
    let path = current.path();
    let is_dcamp_path = matches!(path, "/dcamp" | "/support/dcamp")
        || path.starts_with("/dcamp/")
        || path.starts_with("/support/dcamp/");
    if !crate::is_dcamp_origin(&current) || !is_dcamp_path {
        return Ok(None);
    }

    let Some(bridge) = AnyClass::get(c"DcampShareInboxBridge") else {
        return Ok(None);
    };
    // The opt-in app provides this selector. It runs on UIKit's main thread
    // and returns the URL followed by the title when the host supplied one.
    let fields: Option<Retained<NSArray<NSString>>> = unsafe { objc2::msg_send![bridge, take] };
    let Some(fields) = fields else {
        return Ok(None);
    };
    let Some(url) = fields.firstObject() else {
        return Ok(None);
    };
    let title = (fields.count() > 1).then(|| fields.objectAtIndex(1).to_string());
    Ok(Some(BTreeMap::from([
        ("url", Some(url.to_string())),
        ("title", title),
    ])))
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("dcamp-share-inbox")
        .invoke_handler(tauri::generate_handler![take])
        .build()
}

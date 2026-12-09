#[cfg(target_os = "ios")]
use objc2::MainThreadOnly;
use objc2::{runtime::AnyObject, MainThreadMarker};
use objc2_foundation::{NSArray, NSString, NSURL};
use tauri::{plugin::TauriPlugin, webview::PlatformWebview, Runtime, Url, Webview};

#[tauri::command]
fn share_link<R: Runtime>(webview: Webview<R>, url: String) -> Result<(), String> {
    let current = webview.url().map_err(|error| error.to_string())?;
    let url = Url::parse(&url).map_err(|_| "Invalid dcamp link")?;
    if !crate::is_dcamp_origin(&current)
        || !crate::is_dcamp_origin(&url)
        || !url.path().starts_with("/dcamp/")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Only dcamp links can be shared".into());
    }

    webview
        .with_webview(move |view| {
            let Some(marker) = MainThreadMarker::new() else {
                return;
            };
            let Some(url) = NSURL::URLWithString(&NSString::from_str(url.as_str())) else {
                return;
            };
            let item: &AnyObject = &url;
            show_picker(view, &NSArray::from_slice(&[item]), marker);
        })
        .map_err(|error| error.to_string())
}

#[cfg(target_os = "macos")]
fn show_picker(view: PlatformWebview, items: &NSArray, _marker: MainThreadMarker) {
    use objc2::AnyThread;
    use objc2_app_kit::{NSSharingServicePicker, NSView};
    use objc2_foundation::{NSPoint, NSRect, NSRectEdge, NSSize};

    // The Tauri handle for WKWebView is also an AppKit NSView.
    let Some(view) = (unsafe { view.inner().cast::<NSView>().as_ref() }) else {
        return;
    };
    let bounds = view.bounds();
    let anchor = NSRect::new(
        NSPoint::new(bounds.size.width - 24., bounds.size.height - 48.),
        NSSize::new(1., 1.),
    );
    let picker =
        unsafe { NSSharingServicePicker::initWithItems(NSSharingServicePicker::alloc(), items) };
    picker.showRelativeToRect_ofView_preferredEdge(anchor, view, NSRectEdge::MinY);
}

#[cfg(target_os = "ios")]
fn show_picker(view: PlatformWebview, items: &NSArray, marker: MainThreadMarker) {
    use objc2_ui_kit::{UIActivityViewController, UIViewController};

    // Tauri supplies the window's UIKit controller on the main thread.
    let Some(controller) = (unsafe { view.view_controller().cast::<UIViewController>().as_ref() })
    else {
        return;
    };
    let Some(source) = controller.view() else {
        return;
    };
    if controller.presentedViewController().is_some() {
        return;
    }

    let picker = unsafe {
        UIActivityViewController::initWithActivityItems_applicationActivities(
            UIActivityViewController::alloc(marker),
            items,
            None,
        )
    };
    if let Some(popover) = picker.popoverPresentationController() {
        popover.setSourceView(Some(&source));
        popover.setSourceRect(source.bounds());
    }
    controller.presentViewController_animated_completion(&picker, true, None);
}

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::<R, ()>::new("dcamp-share")
        .invoke_handler(tauri::generate_handler![share_link])
        .build()
}

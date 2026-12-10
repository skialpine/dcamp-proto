#[cfg(target_os = "ios")]
use objc2::MainThreadOnly;
#[cfg(not(target_os = "android"))]
use objc2::{runtime::AnyObject, MainThreadMarker};
#[cfg(not(target_os = "android"))]
use objc2_foundation::{NSArray, NSString, NSURL};
#[cfg(not(target_os = "android"))]
use tauri::webview::PlatformWebview;
#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager};
use tauri::{plugin::TauriPlugin, Runtime, Url, Webview};

fn is_shareable_link(current: &Url, url: &Url) -> bool {
    let current_path = current.path();
    (crate::is_dcamp_origin(current) || crate::is_localized_dcamp_page(current))
        && (matches!(current_path, "/dcamp" | "/support/dcamp")
            || current_path.starts_with("/dcamp/")
            || current_path.starts_with("/support/dcamp/"))
        && url.origin() == current.origin()
        && url.path().starts_with("/dcamp/")
        && url.username().is_empty()
        && url.password().is_none()
}

#[tauri::command]
async fn share_link<R: Runtime>(webview: Webview<R>, url: String) -> Result<(), String> {
    let current = webview.url().map_err(|error| error.to_string())?;
    let url = Url::parse(&url).map_err(|_| "Invalid dcamp link")?;
    if !is_shareable_link(&current, &url) {
        return Err("Only dcamp links can be shared".into());
    }

    #[cfg(target_os = "android")]
    return webview
        .state::<PluginHandle<R>>()
        .run_mobile_plugin_with_webview_async(
            &webview,
            "shareLink",
            std::collections::BTreeMap::from([("url", url.as_str())]),
        )
        .await
        .map_err(|error| error.to_string());

    #[cfg(not(target_os = "android"))]
    share_on_apple(webview, url).await
}

#[cfg(not(target_os = "android"))]
async fn share_on_apple<R: Runtime>(webview: Webview<R>, url: Url) -> Result<(), String> {
    let (sender, mut result) = tauri::async_runtime::channel(1);
    webview
        .with_webview(move |view| {
            let outcome = (|| {
                let marker =
                    MainThreadMarker::new().ok_or("Share picker requires the main thread")?;
                let url = NSURL::URLWithString(&NSString::from_str(url.as_str()))
                    .ok_or("Invalid native share URL")?;
                let item: &AnyObject = &url;
                let presented = sender.clone();
                show_picker(view, &NSArray::from_slice(&[item]), marker, move || {
                    let _ = presented.try_send(Ok(()));
                })
            })();
            if outcome.is_err() {
                let _ = sender.try_send(outcome);
            }
        })
        .map_err(|error| error.to_string())?;
    result
        .recv()
        .await
        .ok_or("Share picker was unavailable")??;
    Ok(())
}

#[cfg(target_os = "macos")]
fn show_picker(
    view: PlatformWebview,
    items: &NSArray,
    _marker: MainThreadMarker,
    on_presented: impl Fn() + 'static,
) -> Result<(), &'static str> {
    use objc2::AnyThread;
    use objc2_app_kit::{NSSharingServicePicker, NSView};
    use objc2_foundation::{NSPoint, NSRect, NSRectEdge, NSSize};

    // The Tauri handle for WKWebView is also an AppKit NSView.
    let view = unsafe { view.inner().cast::<NSView>().as_ref() }
        .ok_or("Share picker has no source view")?;
    if !view.window().is_some_and(|window| window.isVisible()) {
        return Err("Share picker has no visible window");
    }
    let bounds = view.bounds();
    let anchor = NSRect::new(
        NSPoint::new(bounds.size.width - 24., bounds.size.height - 48.),
        NSSize::new(1., 1.),
    );
    let picker =
        unsafe { NSSharingServicePicker::initWithItems(NSSharingServicePicker::alloc(), items) };
    picker.showRelativeToRect_ofView_preferredEdge(anchor, view, NSRectEdge::MinY);
    on_presented();
    Ok(())
}

#[cfg(target_os = "ios")]
fn show_picker(
    view: PlatformWebview,
    items: &NSArray,
    marker: MainThreadMarker,
    on_presented: impl Fn() + 'static,
) -> Result<(), &'static str> {
    use objc2_ui_kit::{UIActivityViewController, UIViewController};

    // Tauri supplies the window's UIKit controller on the main thread.
    let controller = unsafe { view.view_controller().cast::<UIViewController>().as_ref() }
        .ok_or("Share picker has no presenting controller")?;
    let source = controller
        .viewIfLoaded()
        .ok_or("Share picker has no source view")?;
    if source.window().is_none()
        || controller.isBeingDismissed()
        || controller.presentedViewController().is_some()
    {
        return Err("Share picker cannot be presented right now");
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
    // UIKit can attach the presenting controller after this method returns.
    // The completion block reports when the picker has actually appeared.
    let completion = block2::RcBlock::new(on_presented);
    controller.presentViewController_animated_completion(&picker, true, Some(&completion));
    Ok(())
}

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    let builder = tauri::plugin::Builder::<R, ()>::new("dcamp-share")
        .invoke_handler(tauri::generate_handler![share_link]);
    #[cfg(target_os = "android")]
    let builder = builder.setup(|app, api| {
        let handle =
            api.register_android_plugin("com.decentespresso.dcamp.prototype", "DcampSharePlugin")?;
        app.manage(handle);
        Ok(())
    });
    builder.build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn localized_sharing_is_scoped_to_the_current_dcamp_site() {
        let current = Url::parse("https://fr.decentespresso.com/dcamp/forum/topic/18").unwrap();
        for (destination, allowed) in [
            ("https://fr.decentespresso.com/dcamp/forum/topic/18", true),
            ("https://fr.decentespresso.com/downloads", false),
            ("https://de.decentespresso.com/dcamp/forum/topic/18", false),
            ("https://fr.decentespresso.com:8443/dcamp/forum/topic/18", false),
            ("https://user@fr.decentespresso.com/dcamp/forum/topic/18", false),
        ] {
            let url = Url::parse(destination).unwrap();
            assert_eq!(is_shareable_link(&current, &url), allowed, "{destination}");
        }
        let outside = Url::parse("https://fr.decentespresso.com/downloads").unwrap();
        assert!(!is_shareable_link(&outside, &current));
    }
}

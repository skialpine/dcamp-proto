use block2::RcBlock;
use objc2_foundation::{NSNotificationCenter, NSOperationQueue};
use objc2_ui_kit::{UIContentSizeCategoryDidChangeNotification, UIFont, UIFontTextStyleBody};
use tauri::{plugin::TauriPlugin, webview::PageLoadEvent, Manager, Runtime, Webview};

fn apply<R: Runtime>(webview: &Webview<R>) {
    let webview = webview.clone();
    let _ = webview.clone().run_on_main_thread(move || {
        // UIKit's preferred body style follows the effective app text size.
        let size = unsafe { UIFont::preferredFontForTextStyle(UIFontTextStyleBody).pointSize() };
        let scale = size / 17.0;
        let _ = webview.eval(format!(
            "if ({}) window.dispatchEvent(new CustomEvent('dcamp-native-text-size', {{detail: {scale}}}));",
            crate::dcamp_forum_page_guard()
        ));
    });
}

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::<R, ()>::new("dcamp-text-size")
        .setup(|app, _| {
            let handle = app.clone();
            let callback = RcBlock::new(move |_| {
                if let Some(window) = handle.get_webview_window("main") {
                    apply(window.as_ref());
                }
            });
            // The system center retains the app-lifetime observer and invokes
            // this callback on the main queue.
            unsafe {
                NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
                    Some(UIContentSizeCategoryDidChangeNotification),
                    None,
                    Some(&NSOperationQueue::mainQueue()),
                    &callback,
                );
            }
            Ok(())
        })
        .on_page_load(|webview, page| {
            if page.event() == PageLoadEvent::Finished
                && (crate::is_dcamp_origin(page.url())
                    || crate::is_localized_dcamp_page(page.url()))
            {
                apply(webview);
            }
        })
        .build()
}

use block2::RcBlock;
use objc2::{msg_send, rc::Weak, runtime::AnyObject, MainThreadMarker};
use objc2_foundation::NSString;
use objc2_ui_kit::{UIAction, UIControlEvents, UIRefreshControl, UIScrollView};

pub fn install(webview: &AnyObject) {
    let Some(main_thread) = MainThreadMarker::new() else {
        return;
    };
    // WKWebView owns its scroll view and the scroll view retains the control.
    let scroll_view: &UIScrollView = unsafe { msg_send![webview, scrollView] };
    let control = UIRefreshControl::new(main_thread);
    let weak_control = Weak::new(&*control);
    let weak_webview = Weak::new(webview);
    let script = NSString::from_str(&format!(
        "(() => {{ const dcampForumPage = {}; {} }})();",
        crate::dcamp_forum_page_guard(),
        include_str!("pull-to-refresh.js")
    ));
    let handler = RcBlock::new(move |_| {
        let Some(control) = weak_control.load() else {
            return;
        };
        let Some(webview) = weak_webview.load() else {
            control.endRefreshing();
            return;
        };
        let complete = RcBlock::new(move |_: *mut AnyObject, _: *mut AnyObject| {
            control.endRefreshing();
        });
        unsafe {
            let _: () = msg_send![
                &*webview,
                evaluateJavaScript: &*script,
                completionHandler: &*complete
            ];
        }
    });
    let action = unsafe { UIAction::actionWithHandler(RcBlock::as_ptr(&handler), main_thread) };
    control.addAction_forControlEvents(&action, UIControlEvents::ValueChanged);
    // Wry disables bouncing on iOS. UIKit needs overscroll to trigger refresh.
    scroll_view.setBounces(true);
    scroll_view.setAlwaysBounceVertical(true);
    scroll_view.setRefreshControl(Some(&control));
}

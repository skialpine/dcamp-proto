use objc2::runtime::AnyObject;
use objc2_foundation::NSString;

extern "C" {
    fn dcamp_install_refresh(webview: *const AnyObject, script: *const NSString);
}

pub fn install(webview: &AnyObject) {
    let script = NSString::from_str(&format!(
        "(() => {{ const dcampForumPage = {}; {} }})();",
        crate::dcamp_forum_page_guard(),
        include_str!("pull-to-refresh.js")
    ));
    // Tauri supplies the WKWebView on the main thread. UIKit retains the control.
    unsafe { dcamp_install_refresh(webview, &*script) };
}

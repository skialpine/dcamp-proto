#[cfg(any(target_os = "ios", target_os = "macos"))]
use tauri::Manager;
use tauri::Url;
use tauri_plugin_opener::OpenerExt;

#[cfg(target_os = "android")]
mod android_text_size;
#[cfg(desktop)]
mod desktop_text_size;
#[cfg(target_os = "ios")]
mod ios_share_inbox;
#[cfg(all(feature = "remote-notifications", target_os = "macos"))]
mod macos_push;
#[cfg(target_os = "ios")]
mod pull_to_refresh;
#[cfg(all(
    feature = "remote-notifications",
    any(target_os = "ios", target_os = "macos", target_os = "android")
))]
mod push;
#[cfg(any(target_os = "ios", target_os = "macos", target_os = "android"))]
mod share;
#[cfg(target_os = "ios")]
mod text_size;

fn is_dcamp_origin(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("decentespresso.com")
        && url.port_or_known_default() == Some(443)
}

fn is_startup_page(url: &Url) -> bool {
    let bundled_origin = matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http", Some("tauri.localhost"))
    );
    bundled_origin
        && url.port().is_none()
        && matches!(url.path(), "/" | "/index.html")
        && url.query().is_none()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(all(feature = "remote-notifications", target_os = "ios"))]
    push::prepare();
    #[cfg(all(feature = "remote-notifications", target_os = "macos"))]
    macos_push::prepare();

    let script = concat!(
        include_str!("popup-links.js"),
        "\n",
        include_str!("compact-home.js"),
        "\n",
        include_str!("offline-status.js"),
        "\n",
        include_str!("../../frontend/dcamp-back-navigation.js"),
        "\n",
        include_str!("../../frontend/dcamp-comment-edit-drafts.js"),
        "\n",
        include_str!("../../frontend/dcamp-new-undo.js"),
        "\n",
        include_str!("../../frontend/dcamp-reply-anchor.js"),
        "\n",
        include_str!("../../frontend/dcamp-search-history.js"),
        "\n",
        include_str!("../../frontend/dcamp-share-to-dm.js"),
        "\n",
        include_str!("../../frontend/dcamp-login-autofill.js")
    );

    #[cfg(target_os = "ios")]
    let script = format!(
        "{script}\n(() => {{\n{}\n{}\n}})();",
        include_str!("text-scaler.js"),
        concat!(
            include_str!("ios-text-size.js"),
            "\n",
            include_str!("share-inbox.js")
        )
    );
    #[cfg(target_os = "android")]
    let script = format!(
        "{script}\n(() => {{ const refreshDcamp = () => {{ {} }};\n{}\n}})();\n{}",
        include_str!("pull-to-refresh.js"),
        include_str!("android-gestures.js"),
        include_str!("android-text-size.js")
    );
    #[cfg(desktop)]
    let script = format!(
        "{script}\n(() => {{\n{}\n{}\n}})();",
        include_str!("text-scaler.js"),
        include_str!("desktop-text-size.js")
    );

    let script = format!(
        "{script}\n(() => {{ const dcampNativeShare = {};\n{}\n}})();",
        cfg!(any(
            target_os = "ios",
            target_os = "macos",
            target_os = "android"
        )),
        include_str!("../../frontend/dcamp-share-link.js")
    );
    let navigation = tauri::plugin::Builder::<_, ()>::new("dcamp-navigation")
        .js_init_script(script)
        .on_navigation(|webview, url| {
            if is_dcamp_origin(url) || is_startup_page(url) {
                return true;
            }
            if matches!(url.scheme(), "https" | "http" | "mailto" | "tel") {
                if let Err(error) = webview.opener().open_url(url.as_str(), None::<&str>) {
                    eprintln!("Couldn't open external link: {error}");
                }
            }
            false
        })
        .build();

    let builder = tauri::Builder::default();
    #[cfg(target_os = "android")]
    let builder = builder.plugin(android_text_size::plugin());
    #[cfg(any(target_os = "ios", target_os = "macos", target_os = "android"))]
    let builder = builder.plugin(share::plugin());
    #[cfg(target_os = "ios")]
    let builder = builder
        .plugin(text_size::plugin())
        .plugin(ios_share_inbox::init());
    #[cfg(all(
        feature = "remote-notifications",
        any(target_os = "ios", target_os = "macos", target_os = "android")
    ))]
    let builder = builder.plugin(push::plugin());
    #[cfg(any(target_os = "ios", target_os = "macos"))]
    let builder = builder.setup(|app| {
        if let Some(window) = app.get_webview_window("main") {
            window.with_webview(|webview| {
                // Tauri provides its WKWebView on the main thread.
                let webview = webview.inner().cast::<objc2::runtime::AnyObject>();
                unsafe {
                    let _: () = objc2::msg_send![
                        webview,
                        setAllowsBackForwardNavigationGestures: objc2::runtime::Bool::YES
                    ];
                }
                #[cfg(target_os = "ios")]
                if let Some(webview) = unsafe { webview.as_ref() } {
                    pull_to_refresh::install(webview);
                }
            })?;
        }
        Ok(())
    });
    #[cfg(desktop)]
    let builder = builder
        .menu(desktop_text_size::menu)
        .on_menu_event(desktop_text_size::handle);

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(navigation)
        .run(tauri::generate_context!())
        .expect("couldn't run dcamp prototype");
}

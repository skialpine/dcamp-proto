#[cfg(any(target_os = "ios", target_os = "macos"))]
use tauri::Manager;
use tauri::Url;

#[cfg(target_os = "android")]
mod android_text_size;
#[cfg(desktop)]
mod desktop_text_size;
mod diagnostics;
#[cfg(target_os = "ios")]
mod ios_new_undo;
#[cfg(target_os = "ios")]
mod ios_share_inbox;
#[cfg(all(feature = "remote-notifications", target_os = "macos"))]
mod macos_push;
#[cfg(target_os = "ios")]
mod pull_to_refresh;
#[cfg(any(target_os = "ios", target_os = "macos", target_os = "android"))]
mod push;
#[cfg(any(target_os = "ios", target_os = "macos", target_os = "android"))]
mod share;
mod startup;
#[cfg(target_os = "ios")]
mod text_size;

fn is_dcamp_origin(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("decentespresso.com")
        && url.port_or_known_default() == Some(443)
}

// The hosted Language menu switches through /langswitch. Permit the localized
// forum routes. Each native command applies its own origin and path rules.
const DCAMP_LANGUAGE_HOSTS: &[&str] = &[
    "ar.decentespresso.com",
    "de.decentespresso.com",
    "es.decentespresso.com",
    "fr.decentespresso.com",
    "kr.decentespresso.com",
    "zh-hans.decentespresso.com",
    "zh-hant.decentespresso.com",
];

fn is_dcamp_path(path: &str) -> bool {
    matches!(path, "/dcamp" | "/support/dcamp")
        || path.starts_with("/dcamp/")
        || path.starts_with("/support/dcamp/")
}

fn is_localized_dcamp_page(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port_or_known_default() == Some(443)
        && url
            .host_str()
            .is_some_and(|host| DCAMP_LANGUAGE_HOSTS.contains(&host))
        && (is_dcamp_path(url.path()) || matches!(url.path(), "/langswitch" | "/langaccept"))
}

fn is_dcamp_command_page(url: &Url) -> bool {
    (is_dcamp_origin(url) || is_localized_dcamp_page(url)) && is_dcamp_path(url.path())
}

fn dcamp_forum_page_guard() -> String {
    format!(
        r"(location.origin === 'https://decentespresso.com' ||
           (location.protocol === 'https:' && !location.port &&
            {:?}.includes(location.hostname) &&
            /^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)))",
        DCAMP_LANGUAGE_HOSTS
    )
}

fn is_startup_page(url: &Url) -> bool {
    let bundled_origin = matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http", Some("tauri.localhost"))
    );
    bundled_origin
        && url.port().is_none()
        && (matches!(url.path(), "/" | "/index.html")
            || (url.scheme() == "tauri" && url.path().is_empty()))
        && url.query().is_none()
}

fn is_youtube_player(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port_or_known_default() == Some(443)
        && matches!(
            url.host_str(),
            Some("www.youtube.com" | "www.youtube-nocookie.com")
        )
        && url.path().starts_with("/embed/")
}

fn navigation_script() -> String {
    let shared = concat!(
        include_str!("diagnostics.js"),
        "\n",
        include_str!("compact-home.js"),
        "\n",
        include_str!("compact-conversations.js"),
        "\n",
        include_str!("dm-history.js"),
        "\n",
        include_str!("composer-caret.js"),
        "\n",
        include_str!("offline-status.js"),
        "\n",
        include_str!("spa-update.js"),
        "\n",
        include_str!("forum-membership.js"),
        "\n",
        include_str!("thread-load-retry.js"),
        "\n",
        include_str!("settings-accessibility.js"),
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
    #[cfg(mobile)]
    let mobile_gestures = include_str!("mobile-new-gestures.js");
    #[cfg(not(mobile))]
    let mobile_gestures = "";

    #[cfg(target_os = "ios")]
    let platform = concat!(
        include_str!("text-scaler.js"),
        "\n",
        include_str!("ios-text-size.js"),
        "\n",
        include_str!("ios-compact-dm.js"),
        "\n",
        include_str!("ios-composer-controls.js")
    );
    #[cfg(target_os = "ios")]
    let share_inbox = ios_share_inbox::initialization_script();
    #[cfg(not(target_os = "ios"))]
    let share_inbox = "";

    #[cfg(target_os = "android")]
    let platform = concat!(
        "(() => { const refreshDcamp = () => {\n",
        include_str!("pull-to-refresh.js"),
        "\n};\n",
        include_str!("android-gestures.js"),
        "\n})();\n",
        include_str!("android-text-size.js")
    );
    #[cfg(desktop)]
    let platform = concat!(
        include_str!("text-scaler.js"),
        "\n",
        include_str!("desktop-text-size.js")
    );

    format!(
        "(() => {{
const dcampForumPage = {forum_page};
const dcampMobileBrowser = {mobile};
const dcampNewIos = {ios};
const dcampSystemNewUndo = {ios};
const dcampNativeShare = {native_share};
const dcampReleasePlatform = {os:?};
const dcampInstalledVersion = {version:?};
{popup_links}
{shared}
{mobile_gestures}
{release_check}
{text_size_setting}
{platform}
{share_inbox}
{share_link}
}})();",
        forum_page = dcamp_forum_page_guard(),
        mobile = cfg!(mobile),
        ios = cfg!(target_os = "ios"),
        native_share = cfg!(any(
            target_os = "ios",
            target_os = "macos",
            target_os = "android"
        )),
        os = std::env::consts::OS,
        version = env!("CARGO_PKG_VERSION"),
        popup_links = include_str!("popup-links.js"),
        release_check = include_str!("release-check.js"),
        text_size_setting = include_str!("text-size-setting.js"),
        share_link = include_str!("../../frontend/dcamp-share-link.js")
    )
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(any(
        target_os = "ios",
        all(target_os = "macos", not(feature = "remote-notifications"))
    ))]
    push::prepare();
    #[cfg(all(feature = "remote-notifications", target_os = "macos"))]
    macos_push::prepare();

    let navigation = tauri::plugin::Builder::<_, ()>::new("dcamp-navigation")
        .js_init_script(navigation_script())
        .on_navigation(|_, url| {
            // WebKit reports frame loads here too. Only the frontend's trusted
            // link activation handler should ask the OS to open a browser.
            is_dcamp_origin(url)
                || is_localized_dcamp_page(url)
                || is_startup_page(url)
                || is_youtube_player(url)
        })
        .build();

    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
    let builder = builder.plugin(
        tauri::plugin::Builder::<_, ()>::new("dcamp-browser-login")
            .js_init_script(format!(
                "if ({}) {{ {} }}",
                dcamp_forum_page_guard(),
                include_str!("browser-login.js")
            ))
            .build(),
    );
    #[cfg(target_os = "android")]
    let builder = builder.plugin(android_text_size::plugin());
    #[cfg(any(target_os = "ios", target_os = "macos", target_os = "android"))]
    let builder = builder.plugin(share::plugin());
    #[cfg(target_os = "ios")]
    let builder = builder
        .plugin(text_size::plugin())
        .plugin(ios_new_undo::plugin())
        .plugin(ios_share_inbox::init());
    #[cfg(any(target_os = "ios", target_os = "macos", target_os = "android"))]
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
                unsafe {
                    extern "C" {
                        fn dcamp_apple_login(
                            ptr: *mut std::ffi::c_void,
                            languages: *const std::ffi::c_char,
                        );
                    }
                    let languages = std::ffi::CString::new(DCAMP_LANGUAGE_HOSTS.join(",")).unwrap();
                    dcamp_apple_login(webview.cast(), languages.as_ptr());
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
        .plugin(startup::plugin())
        .plugin(diagnostics::plugin())
        .plugin(navigation)
        .run(tauri::generate_context!())
        .expect("couldn't run dcamp prototype");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permits_language_switch_destinations_without_granting_native_origin_access() {
        let reply =
            Url::parse("https://fr.decentespresso.com/dcamp/general-forum/topic/12").unwrap();
        let switch_back = Url::parse("https://fr.decentespresso.com/langswitch?lang=en").unwrap();
        let handoff = Url::parse("https://fr.decentespresso.com/langaccept?token=fixture").unwrap();
        assert!(is_localized_dcamp_page(&reply));
        assert!(is_localized_dcamp_page(&switch_back));
        assert!(is_localized_dcamp_page(&handoff));
        assert!(!is_dcamp_origin(&handoff));
        assert!(!is_dcamp_origin(&reply));
        for unrelated in [
            "https://fr.decentespresso.com/products/",
            "https://fr.decentespresso.com/langaccept/extra",
            "https://fr.decentespresso.com/dcamper/",
            "https://fr.decentespresso.com.example.org/dcamp/",
            "https://fr.decentespresso.com:8443/dcamp/",
        ] {
            assert!(!is_localized_dcamp_page(&Url::parse(unrelated).unwrap()));
        }
    }

    #[test]
    fn accepts_only_bundled_startup_urls() {
        for (input, allowed) in [
            ("tauri://localhost", true),
            ("tauri://localhost/", true),
            ("tauri://localhost/index.html", true),
            ("http://tauri.localhost/", true),
            ("tauri://localhost/other", false),
            ("tauri://localhost/?q=1", false),
            ("tauri://localhost:5000/", false),
            ("http://localhost/", false),
        ] {
            assert_eq!(
                is_startup_page(&Url::parse(input).unwrap()),
                allowed,
                "{input}"
            );
        }
    }

    #[test]
    fn allows_youtube_player_navigation_without_allowing_other_pages() {
        for (input, allowed) in [
            ("https://www.youtube.com/embed/Video123", true),
            (
                "https://www.youtube-nocookie.com/embed/Video123?autoplay=1",
                true,
            ),
            ("https://www.youtube.com/watch?v=Video123", false),
            ("https://www.youtube.com.example.org/embed/Video123", false),
            ("https://www.youtube.com:8443/embed/Video123", false),
            ("http://www.youtube.com/embed/Video123", false),
        ] {
            assert_eq!(
                is_youtube_player(&Url::parse(input).unwrap()),
                allowed,
                "{input}"
            );
        }
    }
}

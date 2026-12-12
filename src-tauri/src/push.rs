#[cfg(any(
    target_os = "ios",
    all(target_os = "macos", not(feature = "remote-notifications"))
))]
use std::ffi::{c_char, CStr};
use std::sync::Mutex;
#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager};
use tauri::{plugin::TauriPlugin, Runtime, Webview};

#[cfg(target_os = "android")]
struct AndroidPollBridge<R: Runtime>(PluginHandle<R>);

const USE_POLLING: bool = !cfg!(feature = "remote-notifications");

#[cfg(all(
    any(target_os = "ios", target_os = "macos"),
    not(feature = "remote-notifications")
))]
extern "C" {
    fn dcamp_apple_prepare_poll(route: unsafe extern "C" fn(*const c_char));
    fn dcamp_apple_configure_poll(member: *const c_char, origin: *const c_char, ask: bool);
    fn dcamp_apple_poll_status() -> i32;
}

#[cfg(feature = "remote-notifications")]
enum Registration {
    Idle,
    Pending,
    Ready(String),
    Failed(&'static str),
}

#[cfg(feature = "remote-notifications")]
static REGISTRATION: Mutex<Registration> = Mutex::new(Registration::Idle);
static PENDING_ROUTE: Mutex<Option<String>> = Mutex::new(None);

#[cfg(all(target_os = "ios", feature = "remote-notifications"))]
extern "C" {
    fn dcamp_ios_start_push(failure: unsafe extern "C" fn(bool));
    fn dcamp_ios_prepare_push(
        token: unsafe extern "C" fn(*const c_char),
        route: unsafe extern "C" fn(*const c_char),
    );
}

#[cfg(all(target_os = "ios", feature = "remote-notifications"))]
unsafe extern "C" fn dcamp_push_token(value: *const c_char) {
    if !value.is_null() {
        if let Ok(token) = unsafe { CStr::from_ptr(value) }.to_str() {
            receive_token(token);
        }
    }
}

#[cfg(all(target_os = "ios", feature = "remote-notifications"))]
unsafe extern "C" fn dcamp_push_failure(denied: bool) {
    receive_failure(if denied {
        "permission_denied"
    } else {
        "registration_failed"
    });
}

#[cfg(any(
    target_os = "ios",
    all(target_os = "macos", not(feature = "remote-notifications"))
))]
unsafe extern "C" fn dcamp_push_open(value: *const c_char) {
    if !value.is_null() {
        if let Ok(route) = unsafe { CStr::from_ptr(value) }.to_str() {
            receive_route(route);
        }
    }
}

#[cfg(any(
    target_os = "ios",
    all(target_os = "macos", not(feature = "remote-notifications"))
))]
pub fn prepare() {
    // Called from the mobile entry point on the main thread, before launch.
    #[cfg(feature = "remote-notifications")]
    unsafe {
        dcamp_ios_prepare_push(dcamp_push_token, dcamp_push_open)
    };
    #[cfg(not(feature = "remote-notifications"))]
    unsafe {
        dcamp_apple_prepare_poll(dcamp_push_open)
    };
}

#[cfg(feature = "remote-notifications")]
pub fn receive_token(token: &str) {
    if !token.is_empty()
        && token.len() <= 1024
        && token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_-:".contains(&b))
    {
        *REGISTRATION.lock().unwrap() = Registration::Ready(token.into());
    } else {
        receive_failure("registration_failed");
    }
}

#[cfg(feature = "remote-notifications")]
pub fn receive_failure(reason: &'static str) {
    *REGISTRATION.lock().unwrap() = Registration::Failed(reason);
}

pub fn receive_route(route: &str) {
    if route.len() <= 2048 && !route.is_empty() {
        *PENDING_ROUTE.lock().unwrap() = Some(route.into());
    }
}

#[cfg(all(target_os = "android", feature = "remote-notifications"))]
#[no_mangle]
pub extern "system" fn Java_com_decentespresso_dcamp_prototype_MainActivity_nativeOnFcmToken(
    mut env: jni::JNIEnv,
    _class: jni::objects::JClass,
    token: jni::objects::JString,
    error: jni::objects::JString,
) {
    if !token.is_null() {
        if let Ok(token) = env.get_string(&token) {
            receive_token(&token.to_string_lossy());
            return;
        }
    }
    let denied = !error.is_null()
        && env
            .get_string(&error)
            .is_ok_and(|error| error.to_string_lossy() == "notification_permission_denied");
    receive_failure(if denied {
        "permission_denied"
    } else {
        "registration_failed"
    });
}

#[cfg(target_os = "android")]
#[no_mangle]
pub extern "system" fn Java_com_decentespresso_dcamp_prototype_MainActivity_nativeOnFcmRoute(
    mut env: jni::JNIEnv,
    _class: jni::objects::JClass,
    route: jni::objects::JString,
) {
    if !route.is_null() {
        if let Ok(route) = env.get_string(&route) {
            receive_route(&route.to_string_lossy());
        }
    }
}

fn checked_url<R: Runtime>(webview: &Webview<R>) -> Result<tauri::Url, String> {
    let url = webview.url().map_err(|error| error.to_string())?;
    let allowed_origin =
        crate::is_dcamp_origin(&url) || (USE_POLLING && crate::is_localized_dcamp_page(&url));
    if allowed_origin && (url.path() == "/dcamp" || url.path().starts_with("/dcamp/")) {
        Ok(url)
    } else {
        Err("Notifications are available only in dcamp".into())
    }
}

fn check_origin<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    checked_url(webview).map(|_| ())
}

#[cfg(feature = "remote-notifications")]
#[tauri::command]
fn start<R: Runtime>(webview: Webview<R>) -> Result<(), String> {
    check_origin(&webview)?;
    {
        let mut registration = REGISTRATION.lock().unwrap();
        if matches!(*registration, Registration::Pending) {
            return Ok(());
        }
        *registration = Registration::Pending;
    }
    #[cfg(all(target_os = "ios", feature = "remote-notifications"))]
    let result = webview.run_on_main_thread(|| unsafe { dcamp_ios_start_push(dcamp_push_failure) });
    #[cfg(target_os = "macos")]
    let result = webview.run_on_main_thread(crate::macos_push::start);
    #[cfg(target_os = "android")]
    let result = webview.with_webview(|platform| {
        platform.jni_handle().exec(|env, activity, _| {
            match env
                .call_method(activity, "startPush", "()Z", &[])
                .and_then(|value| value.z())
            {
                Ok(true) => {}
                Ok(false) => receive_failure("registration_failed"),
                Err(error) => {
                    if matches!(error, jni::errors::Error::JavaException) {
                        let _ = env.exception_clear();
                    }
                    eprintln!("Couldn't start Android notifications: {error}");
                    receive_failure("registration_failed");
                }
            }
        });
    });
    result.map_err(|error| {
        receive_failure("registration_failed");
        error.to_string()
    })
}

#[cfg(feature = "remote-notifications")]
#[tauri::command]
fn token<R: Runtime>(webview: Webview<R>) -> Result<Option<String>, String> {
    check_origin(&webview)?;
    match &*REGISTRATION.lock().unwrap() {
        Registration::Idle | Registration::Pending => Ok(None),
        Registration::Ready(token) => Ok(Some(token.clone())),
        Registration::Failed(reason) => Err((*reason).into()),
    }
}

#[tauri::command]
fn take_route<R: Runtime>(webview: Webview<R>) -> Result<Option<String>, String> {
    check_origin(&webview)?;
    Ok(PENDING_ROUTE.lock().unwrap().take())
}

#[cfg(all(
    any(target_os = "ios", target_os = "macos"),
    not(feature = "remote-notifications")
))]
#[tauri::command]
fn configure_poll<R: Runtime>(
    webview: Webview<R>,
    member: Option<String>,
    ask: bool,
) -> Result<(), String> {
    let url = checked_url(&webview)?;
    let origin = std::ffi::CString::new(url.origin().ascii_serialization())
        .map_err(|error| error.to_string())?;
    let member = member
        .map(|id| {
            if id.is_empty() || id.len() > 20 || !id.bytes().all(|b| b.is_ascii_digit()) {
                return Err("Invalid notification account".to_owned());
            }
            std::ffi::CString::new(id).map_err(|error| error.to_string())
        })
        .transpose()?;
    webview
        .run_on_main_thread(move || unsafe {
            dcamp_apple_configure_poll(
                member.as_ref().map_or(std::ptr::null(), |id| id.as_ptr()),
                origin.as_ptr(),
                ask,
            );
        })
        .map_err(|error| error.to_string())
}

#[cfg(all(
    any(target_os = "ios", target_os = "macos"),
    not(feature = "remote-notifications")
))]
#[tauri::command]
async fn poll_status<R: Runtime>(webview: Webview<R>) -> Result<i32, String> {
    check_origin(&webview)?;
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    webview
        .run_on_main_thread(move || {
            let _ = sender.try_send(unsafe { dcamp_apple_poll_status() });
        })
        .map_err(|error| error.to_string())?;
    receiver
        .recv()
        .await
        .ok_or_else(|| "Notification status unavailable".into())
}

#[cfg(all(
    feature = "remote-notifications",
    any(target_os = "ios", target_os = "macos")
))]
#[tauri::command]
fn previous_poll_opt_in<R: Runtime>(
    webview: Webview<R>,
    member: String,
) -> Result<Option<bool>, String> {
    use objc2_foundation::{NSString, NSUserDefaults};

    check_origin(&webview)?;
    let defaults = NSUserDefaults::standardUserDefaults();
    let enabled_member = defaults.stringForKey(&NSString::from_str("DcampNotificationPollMember"));
    let configured = defaults.boolForKey(&NSString::from_str("DcampNotificationPollConfigured"));
    Ok((configured || enabled_member.is_some()).then(|| {
        enabled_member.is_some_and(|enabled_member| enabled_member == NSString::from_str(&member))
    }))
}

#[cfg(all(target_os = "android", not(feature = "remote-notifications")))]
#[tauri::command]
async fn configure_poll<R: Runtime>(
    webview: Webview<R>,
    member: Option<String>,
    ask: bool,
) -> Result<(), String> {
    #[derive(serde::Serialize)]
    struct Configuration {
        member: Option<String>,
        origin: String,
        ask: bool,
    }
    let url = checked_url(&webview)?;
    webview
        .state::<AndroidPollBridge<R>>()
        .0
        .run_mobile_plugin_with_webview_async(
            &webview,
            "configurePoll",
            Configuration {
                member,
                origin: url.origin().ascii_serialization(),
                ask,
            },
        )
        .await
        .map(|_: bool| ())
        .map_err(|error| error.to_string())
}

#[cfg(all(target_os = "android", not(feature = "remote-notifications")))]
#[tauri::command]
async fn poll_status<R: Runtime>(webview: Webview<R>) -> Result<i32, String> {
    check_origin(&webview)?;
    webview
        .state::<AndroidPollBridge<R>>()
        .0
        .run_mobile_plugin_with_webview_async(&webview, "pollStatus", ())
        .await
        .map_err(|error| error.to_string())
}

#[cfg(all(target_os = "android", not(feature = "remote-notifications")))]
#[tauri::command]
async fn poll_delivered<R: Runtime>(
    webview: Webview<R>,
    member: String,
) -> Result<Vec<String>, String> {
    check_origin(&webview)?;
    webview
        .state::<AndroidPollBridge<R>>()
        .0
        .run_mobile_plugin_with_webview_async(
            &webview,
            "pollDelivered",
            std::collections::BTreeMap::from([("member", member)]),
        )
        .await
        .map_err(|error| error.to_string())
}

#[cfg(all(target_os = "android", feature = "remote-notifications"))]
#[tauri::command]
async fn previous_poll_opt_in<R: Runtime>(
    webview: Webview<R>,
    member: String,
) -> Result<Option<bool>, String> {
    check_origin(&webview)?;
    webview
        .state::<AndroidPollBridge<R>>()
        .0
        .run_mobile_plugin_with_webview_async(
            &webview,
            "previousPollOptIn",
            std::collections::BTreeMap::from([("member", member)]),
        )
        .await
        .map_err(|error| error.to_string())
}

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    let builder = tauri::plugin::Builder::new("dcamp-push").js_init_script(format!(
        "(() => {{ const dcampPushPlatform = '{}'; const dcampForumPage = {};\n{}\n}})();",
        if USE_POLLING {
            if cfg!(target_os = "macos") {
                "mac-poll"
            } else if cfg!(target_os = "android") {
                "android-poll"
            } else {
                "poll"
            }
        } else if cfg!(target_os = "android") {
            "fcm"
        } else {
            "apns"
        },
        crate::dcamp_forum_page_guard(),
        include_str!("push.js")
    ));
    #[cfg(all(target_os = "android", not(feature = "remote-notifications")))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        configure_poll,
        poll_status,
        poll_delivered,
        take_route
    ]);
    #[cfg(all(not(target_os = "android"), not(feature = "remote-notifications")))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        configure_poll,
        poll_status,
        take_route
    ]);
    #[cfg(feature = "remote-notifications")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        start,
        token,
        take_route,
        previous_poll_opt_in
    ]);
    #[cfg(target_os = "android")]
    let builder = builder.setup(|app, api| {
        let handle = api.register_android_plugin(
            "com.decentespresso.dcamp.prototype",
            "DcampNotificationPollPlugin",
        )?;
        app.manage(AndroidPollBridge(handle));
        Ok(())
    });
    builder.build()
}

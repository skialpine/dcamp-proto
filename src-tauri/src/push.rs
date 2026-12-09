#[cfg(target_os = "ios")]
use std::ffi::{c_char, CStr};
use std::sync::Mutex;
use tauri::{plugin::TauriPlugin, Runtime, Webview};

static DEVICE_TOKEN: Mutex<Option<String>> = Mutex::new(None);
static PENDING_ROUTE: Mutex<Option<String>> = Mutex::new(None);

#[cfg(target_os = "ios")]
extern "C" {
    fn dcamp_ios_start_push();
    fn dcamp_ios_prepare_push(
        token: unsafe extern "C" fn(*const c_char),
        route: unsafe extern "C" fn(*const c_char),
    );
}

#[cfg(target_os = "ios")]
unsafe extern "C" fn dcamp_push_token(value: *const c_char) {
    if !value.is_null() {
        if let Ok(token) = unsafe { CStr::from_ptr(value) }.to_str() {
            receive_token(token);
        }
    }
}

#[cfg(target_os = "ios")]
unsafe extern "C" fn dcamp_push_open(value: *const c_char) {
    if !value.is_null() {
        if let Ok(route) = unsafe { CStr::from_ptr(value) }.to_str() {
            receive_route(route);
        }
    }
}

#[cfg(target_os = "ios")]
pub fn prepare() {
    // Called from the mobile entry point on the main thread, before launch.
    unsafe { dcamp_ios_prepare_push(dcamp_push_token, dcamp_push_open) };
}

pub fn receive_token(token: &str) {
    if !token.is_empty()
        && token.len() <= 1024
        && token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_-:".contains(&b))
    {
        *DEVICE_TOKEN.lock().unwrap() = Some(token.into());
    }
}

pub fn receive_route(route: &str) {
    if route.len() <= 2048 && !route.is_empty() {
        *PENDING_ROUTE.lock().unwrap() = Some(route.into());
    }
}

#[cfg(target_os = "android")]
#[no_mangle]
pub extern "system" fn Java_com_decentespresso_dcamp_prototype_MainActivity_nativeOnFcmToken(
    mut env: jni::JNIEnv,
    _class: jni::objects::JClass,
    token: jni::objects::JString,
    _error: jni::objects::JString,
) {
    if !token.is_null() {
        if let Ok(token) = env.get_string(&token) {
            receive_token(&token.to_string_lossy());
        }
    }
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

fn check_origin<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    let url = webview.url().map_err(|error| error.to_string())?;
    if crate::is_dcamp_origin(&url) && (url.path() == "/dcamp" || url.path().starts_with("/dcamp/"))
    {
        Ok(())
    } else {
        Err("Notifications are available only in dcamp".into())
    }
}

#[tauri::command]
fn start<R: Runtime>(webview: Webview<R>) -> Result<(), String> {
    check_origin(&webview)?;
    #[cfg(target_os = "ios")]
    let result = webview.run_on_main_thread(|| unsafe { dcamp_ios_start_push() });
    #[cfg(target_os = "macos")]
    let result = webview.run_on_main_thread(crate::macos_push::start);
    #[cfg(target_os = "android")]
    let result = webview.with_webview(|platform| {
        platform.jni_handle().exec(|env, activity, _| {
            if let Err(error) = env.call_method(activity, "startPush", "()Z", &[]) {
                eprintln!("Couldn't start Android notifications: {error}");
            }
        });
    });
    result.map_err(|error| error.to_string())
}

#[tauri::command]
fn token<R: Runtime>(webview: Webview<R>) -> Result<Option<String>, String> {
    check_origin(&webview)?;
    Ok(DEVICE_TOKEN.lock().unwrap().clone())
}

#[tauri::command]
fn take_route<R: Runtime>(webview: Webview<R>) -> Result<Option<String>, String> {
    check_origin(&webview)?;
    Ok(PENDING_ROUTE.lock().unwrap().take())
}

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("dcamp-push")
        .js_init_script(format!(
            "(() => {{ const dcampPushPlatform = '{}';\n{}\n}})();",
            if cfg!(target_os = "android") {
                "fcm"
            } else {
                "apns"
            },
            include_str!("push.js")
        ))
        .invoke_handler(tauri::generate_handler![start, token, take_route])
        .build()
}

use std::cell::OnceCell;
use std::ffi::CStr;
use std::fmt::Write;
use std::ptr;

use block2::{DynBlock, RcBlock};
use dispatch2::DispatchQueue;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Imp, NSObject, NSObjectProtocol, ProtocolObject, Sel};
use objc2::{define_class, ffi, sel, ClassType, MainThreadMarker};
use objc2_app_kit::NSApplication;
use objc2_foundation::{NSBundle, NSData, NSDictionary, NSError, NSString, NSUTF8StringEncoding};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNNotification, UNNotificationDefaultActionIdentifier,
    UNNotificationPresentationOptions, UNNotificationResponse, UNPushNotificationTrigger,
    UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};

thread_local! {
    // The notification center holds its delegate weakly.
    static RESPONSE_DELEGATE: OnceCell<Retained<ResponseDelegate>> = const { OnceCell::new() };
}

define_class!(
    #[unsafe(super(NSObject))]
    struct ResponseDelegate;

    unsafe impl NSObjectProtocol for ResponseDelegate {}

    unsafe impl UNUserNotificationCenterDelegate for ResponseDelegate {
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(
            &self,
            _center: &UNUserNotificationCenter,
            notification: &UNNotification,
            completion: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
        ) {
            let is_remote = notification
                .request()
                .trigger()
                .is_some_and(|trigger| trigger.downcast::<UNPushNotificationTrigger>().is_ok());
            completion.call((if is_remote {
                UNNotificationPresentationOptions::Banner | UNNotificationPresentationOptions::Sound
            } else {
                UNNotificationPresentationOptions::empty()
            },));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn did_receive_response(
            &self,
            _center: &UNUserNotificationCenter,
            response: &UNNotificationResponse,
            completion: &DynBlock<dyn Fn()>,
        ) {
            let payload = notification_route_payload(response);
            completion.call(());
            if let Some(payload) = payload {
                DispatchQueue::main().exec_async(move || crate::push::receive_route(&payload));
            }
        }
    }
);

fn notification_route_payload(response: &UNNotificationResponse) -> Option<String> {
    if &*response.actionIdentifier() != unsafe { UNNotificationDefaultActionIdentifier } {
        return None;
    }

    let request = response.notification().request();
    request
        .trigger()?
        .downcast::<UNPushNotificationTrigger>()
        .ok()?;
    let user_info = request.content().userInfo();
    let person_id = string_field(&user_info, "person_id")?;
    let route = string_field(&user_info, "route")?;
    Some(serde_json::json!({ "person_id": person_id, "route": route }).to_string())
}

fn string_field(user_info: &NSDictionary, key: &str) -> Option<String> {
    let value = user_info
        .objectForKey(&NSString::from_str(key))?
        .downcast::<NSString>()
        .ok()?;
    let utf8 = value.UTF8String();
    if utf8.is_null() {
        return None;
    }
    // Foundation keeps this NUL-terminated buffer alive while the string is in use.
    let route = unsafe { CStr::from_ptr(utf8) }.to_str().ok()?;
    if route.is_empty() || route.len() != value.lengthOfBytesUsingEncoding(NSUTF8StringEncoding) {
        return None;
    }
    Some(route.to_owned())
}

extern "C" fn did_register(_: &AnyObject, _: Sel, _: &NSApplication, token: &NSData) {
    let bytes = token.to_vec();
    let mut hex = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        let _ = write!(&mut hex, "{byte:02x}");
    }
    crate::push::receive_token(&hex);
}

extern "C" fn did_fail_to_register(_: &AnyObject, _: Sel, _: &NSApplication, error: &NSError) {
    crate::push::receive_failure("registration_failed");
    eprintln!(
        "dcamp APNs registration failed ({} {})",
        error.domain(),
        error.code()
    );
}

fn install_registration_callbacks(app: &NSApplication) -> bool {
    let Some(delegate) = app.delegate() else {
        return false;
    };
    let object: &AnyObject = delegate.as_ref();
    let class = object.class();
    // Both selectors use the Objective-C ABI void(id, SEL, id, id).
    let success: Imp = unsafe {
        std::mem::transmute(did_register as extern "C" fn(&AnyObject, Sel, &NSApplication, &NSData))
    };
    let failure: Imp = unsafe {
        std::mem::transmute(
            did_fail_to_register as extern "C" fn(&AnyObject, Sel, &NSApplication, &NSError),
        )
    };
    let callbacks = [
        (
            sel!(application:didRegisterForRemoteNotificationsWithDeviceToken:),
            success,
        ),
        (
            sel!(application:didFailToRegisterForRemoteNotificationsWithError:),
            failure,
        ),
    ];
    // Preserve Tao's delegate instance and any existing implementations, including inherited ones.
    if callbacks.iter().any(|&(selector, implementation)| {
        class
            .instance_method(selector)
            .is_some_and(|method| !ptr::fn_addr_eq(method.implementation(), implementation))
    }) {
        return false;
    }
    callbacks.into_iter().all(|(selector, implementation)| {
        class.instance_method(selector).is_some()
            || unsafe {
                ffi::class_addMethod(
                    ptr::from_ref::<AnyClass>(class).cast_mut(),
                    selector,
                    implementation,
                    c"v@:@@".as_ptr(),
                )
                .as_bool()
            }
    })
}

/// Call on the main thread during launch so a notification can open a cold app.
pub fn prepare() {
    let Some(_) = MainThreadMarker::new() else {
        eprintln!("dcamp push preparation requires the main thread");
        return;
    };
    // UserNotifications needs an application bundle identity.
    if NSBundle::mainBundle().bundleIdentifier().is_none() {
        return;
    }

    let center = UNUserNotificationCenter::currentNotificationCenter();
    if center.delegate().is_none() {
        RESPONSE_DELEGATE.with(|delegate| {
            let delegate = delegate
                .get_or_init(|| unsafe { objc2::msg_send![ResponseDelegate::class(), new] });
            center.setDelegate(Some(ProtocolObject::from_ref(&**delegate)));
        });
    }

    // Let Tao create its NSApplication subclass before start() attaches callbacks.
}

/// Call on the main thread after the user explicitly enables notifications.
pub fn start() {
    let Some(main) = MainThreadMarker::new() else {
        eprintln!("dcamp push start requires the main thread");
        crate::push::receive_failure("registration_failed");
        return;
    };
    if NSBundle::mainBundle().bundleIdentifier().is_none() {
        crate::push::receive_failure("registration_failed");
        return;
    }

    let center = UNUserNotificationCenter::currentNotificationCenter();
    let owns_delegate = RESPONSE_DELEGATE.with(|delegate| {
        delegate
            .get()
            .zip(center.delegate())
            .is_some_and(|(ours, current)| ptr::eq(ProtocolObject::from_ref(&**ours), &*current))
    });
    if !owns_delegate || !install_registration_callbacks(&NSApplication::sharedApplication(main)) {
        eprintln!("dcamp push could not attach notification callbacks");
        crate::push::receive_failure("registration_failed");
        return;
    }

    let completion = RcBlock::new(|granted: objc2::runtime::Bool, error: *mut NSError| {
        let denied = !granted.as_bool() && error.is_null();
        let authorized = granted.as_bool() && error.is_null();
        if let Some(error) = unsafe { error.as_ref() } {
            eprintln!(
                "dcamp notification authorization failed ({} {})",
                error.domain(),
                error.code()
            );
        }
        DispatchQueue::main().exec_async(move || {
            if authorized {
                if let Some(main) = MainThreadMarker::new() {
                    NSApplication::sharedApplication(main).registerForRemoteNotifications();
                    return;
                }
            }
            crate::push::receive_failure(if denied {
                "permission_denied"
            } else {
                "registration_failed"
            });
        });
    });
    center.requestAuthorizationWithOptions_completionHandler(
        UNAuthorizationOptions::Alert
            | UNAuthorizationOptions::Badge
            | UNAuthorizationOptions::Sound,
        &completion,
    );
}

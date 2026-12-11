# Android FCM bridge

Default builds use a stub that returns false and requires no Firebase
dependencies or configuration. To build the FCM implementation, set the Gradle
property `dcampFcm=true` and supply a local, ignored `app/google-services.json`
for `com.decentespresso.dcamp.prototype`. Enable the Rust Cargo feature
`remote-notifications` and provide both JNI handlers below. The Gradle packaging task passes its
setting to Cargo, where the build script checks for a match. Standalone Cargo
checks can still compile either configuration.

The opt-in manifest disables Firebase Messaging auto-init and Analytics
collection. After the app's registration opt-in, call `startPush()`. On Android
13 and later, this requests notification permission if needed. The bridge fetches
an FCM token only when app notifications are enabled.

## JNI contract

Both callbacks are static native methods on
`com.decentespresso.dcamp.prototype.MainActivity`, with the JNI system ABI and
the usual `JNIEnv*` and `jclass` parameters before the listed arguments.

| Method | JVM descriptor | JNI export |
| --- | --- | --- |
| `nativeOnFcmToken(token, error)` | `(Ljava/lang/String;Ljava/lang/String;)V` | `Java_com_decentespresso_dcamp_prototype_MainActivity_nativeOnFcmToken` |
| `nativeOnFcmRoute(route)` | `(Ljava/lang/String;)V` | `Java_com_decentespresso_dcamp_prototype_MainActivity_nativeOnFcmRoute` |

The instance method `startPush()Z` returns true when the request is queued.
Token results arrive on the main thread while the requesting activity and process
remain available. The callback supplies a token on success. On failure it supplies
a null token and one of `notification_permission_denied`, `fcm_unavailable`, or
`fcm_token_failed`. A false return means no callback follows.

## Message and tap handling

Send data-only FCM messages with `data.person_id` and `data.route` as strings.
`person_id` contains 1–128 ASCII digits and is preserved as an opaque identifier.
The route must match a supported SPA notification destination. A leading
`#` is accepted and stripped. The JSON envelope is limited to 2048 characters.
Android renders the app name and generic activity text.

The notification's immutable, one-shot pending intent opens a nonexported tap
activity. That activity queues the validated envelope in memory and opens
`MainActivity`, which consumes it on resume. The exported activity never reads
a route from its launch intent. The JNI route callback receives one JSON string
with the shape `{"person_id":"00123","route":"/message/456?c=789"}`. The SPA
checks the envelope against the current account before navigating.

# Remote notifications

Ordinary iPhone, iPad, Mac, and Android builds offer opt-in background checks using the existing dcamp session and notification queue. Remote push remains deployment-gated. After a decision to deploy, use the `remote-notifications` Cargo feature for a separately signed deployment build. In that build, a signed-in member can enable device notifications under **My settings**. Live registration and delivery require backend and provider configuration.

| Platform | Client implementation | Deployment dependency |
| --- | --- | --- |
| iPhone and iPad | APNs permission, device token, and notification tap handoff | APNs-enabled profile and entitlement for the prototype bundle ID. See [Apple build notes](src-tauri/gen/apple/APNs.md). |
| macOS | APNs permission, device token, and notification tap handoff | Signed app with `com.apple.developer.aps-environment` and an APNs-enabled identity. Run the app as a bundle. |
| Android | FCM permission, device token, and data-only message and tap handling | Set `dcampFcm=true` and use a matching Firebase app configuration. See [Android build notes](src-tauri/gen/android/FCM-BRIDGE.md). |
| Windows | Provider adapter pending | Confirm Windows Push Notification Services and package identity requirements with the deployment owner. |
| Linux | Provider adapter pending | Confirm a delivery transport and how a closed app is activated on supported distributions. UnifiedPush is one candidate. |

## Background checks

In the native app, open **My settings → Enable device notifications** and allow system notifications. Your device choice follows your account across supported dcamp languages. On iPhone and iPad, leave Background App Refresh enabled. On iPhone and iPad, the app requests its next check after 15 minutes. On Mac, it requests a repeating check about every 15 minutes while dcamp is running and in the background. The operating system schedules the checks. After quitting the Mac app, delivery requires the APNs build. Android schedules a connected WorkManager check about every 15 minutes in the background and provides separate system channels for direct messages, mentions, replies, and other activity. New alerts use generic text and can open the matching conversation or reply. The check reads the existing notification queue and suppresses repeats on the device. It leaves the shared queue available to other clients.

On Apple polling builds, revoke and restore notification permission in system settings without relaunching. Return to dcamp after each change, including by refocusing a visible Mac window. My settings should update without another permission prompt. The device opt-in stays in place.

When APNs or FCM is available, use the `remote-notifications` build and the provider configuration for that platform. The provider build retires background polling and imports the device’s prior opt-in once from the hosted English dcamp site. Android also suppresses foreground toasts for alerts that the device already delivered.

## Backend contract

- Confirm that `push_register` accepts the prototype Apple topic and Android tokens, and that the sender selects the correct provider and environment. The prior backend documentation describes one APNs topic for the original bundle.
- Treat the existing hosted dcamp session as the authority for `push_register` and `push_unregister`. Include top-level string fields `person_id` and `route` in an Apple payload and in the data fields of an Android data-only message. The app opens an allowed dcamp route only when the notification account matches the signed-in account.
- Confirm the sender supplies the polling category in FCM `data.kind` before deployment. The client maps `dm` to Direct messages, `mention` to Mentions, and `comment_own` and `comment_followed` to Replies. Missing and unknown values use Other activity. Mute Other activity before migrating and verify that a DM still arrives. Then mute Direct messages and verify that DMs stay silent.
- Use generic operating-system notification text. The client tries to unregister before logout and allows logout to proceed during network failure. Deployment needs server-side cleanup on logout or session expiry so stale registrations stop receiving alerts even when the client cannot unregister. An old tap cannot override the current account.

## Deployment acceptance

My settings shows registration progress, permission denial, native errors, and backend errors. After a reported error, use **Retry device notification registration**. If permission was denied, allow notifications in the operating system settings first. A backend registration error can also retry on the next foreground poll after the 30-second delay.

The client waits for the native completion callback while registration is pending. If the system is still waiting for an answer to its permission prompt or APNs is waiting for connectivity, the setting continues to show progress until the system responds. The client only offers native retry after the system reports a failure.

On Android, FCM token changes update the in-memory token after a permission-checked start. Only the opted-in foreground session sends registration requests. Verify that a rotation within 30 seconds of confirmation unregisters the old token before registering the replacement. A failed update retains the retry delay. A cold launch fetches the current token at the next opted-in start.

After the decision to deploy, verify a real dcamp notification on each enabled platform from foreground, background, and cold launch. Cover permission denial, token refresh, sign-out while offline, account switching, and a tap on a notification from a previous account. Confirm cleanup and routing on a controlled backend before enabling delivery for production accounts.

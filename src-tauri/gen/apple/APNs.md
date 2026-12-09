# iOS APNs opt-in

## Rust integration

Build the iOS app with `--features remote-notifications`. Cargo compiles and links the bridge only when the feature is enabled.

- The feature-gated Rust entry point passes the token and route callbacks to `dcamp_ios_prepare_push` on the main thread before starting the Tauri event loop. This attaches the response delegate for cold-start taps.
- Call `dcamp_ios_start_push()` when the app explicitly opts in. It dispatches to the main queue, requests alert, badge, and sound authorization, and registers with APNs after permission is granted. Call it again on a later launch when the app's saved opt-in permits refreshing the token.
- Both Rust callbacks copy the NUL-terminated UTF-8 string before returning. The token is lowercase hex. On a default notification tap, the bridge forwards the top-level `person_id` and `route` as a JSON envelope. The shell queues early routes until the matching account is ready.

## Deployment and signing

Use a deployment-only entitlements file selected through `CODE_SIGN_ENTITLEMENTS`. Set its `aps-environment` to match the APNs-enabled provisioning profile (`development` or `production`). The profile and APNs topic must match the signed bundle identifier. Keep the checked-in default entitlements empty. Deployment builds use the same native sources and require no push-specific preprocessor flag or provider credentials in the app.

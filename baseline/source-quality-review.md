# Source quality and simplification review

For the current findings, see the [December 12 maintainability and bug review](maintainability-review-2026-12-12.md).

Reviewed commit `822e76faaa4e43fd3b253b4bd14489223798286c` with both repository skills. The largest opportunities are sharing Android and iOS share acceptance, consolidating equivalent native command checks, and centralizing the pinned asset setup used by the offline tests.

## Reviewed files

| Tree | Tracked files reviewed |
| --- | ---: |
| `frontend/`, `src-tauri/src/*.js`, and `src-tauri/startup/` | 33 |
| Rust and Objective-C++ shell, `build.rs`, and capability manifests | 24 |
| Tracked text in `src-tauri/gen/android/` and `src-tauri/gen/apple/`, including generated build glue | 58 |
| `.github/`, `scripts/`, application and package configuration, and dependency lockfiles | 18 |
| `tests/`, including fixture helpers | 33 |
| **Total** | **166** |

The inventory comes from `git ls-files` at the reviewed commit. The other 112 paths comprise 84 binary assets and the Gradle wrapper JAR, nine frozen SPA and vendor snapshot files, and 19 documentation, skill, or root ignore files. The review checked the nine snapshot files against their recorded digests and inspected the implementation seams that the prototype calls. The snapshots and binary assets were excluded from the file-by-file refactoring pass.

The existing offline suite passed all 51 tests in 31 seconds. We also checked build-script syntax, parsed native manifests, and matched the declared capability permissions to registered commands. Native delivery, platform builds, and Actions execution were outside this review.

## 1. Architecture and modularity

| Severity | Recommendation | Evidence |
| --- | --- | --- |
| Low · simplify | Give sharing, the iOS inbox, and New Undo one native sender-page predicate. Keep the tighter notification and Android Settings checks in their existing callers. | [Outgoing share](../src-tauri/src/share.rs#L13), [iOS inbox](../src-tauri/src/ios_share_inbox.rs#L12), [Undo](../src-tauri/src/ios_new_undo.rs#L9) |
| Medium | Use the release build's verified commit for desktop smoke fixtures. The smoke workflow currently checks out its dispatch ref while downloading artifacts from a separately selected run. | [Native smoke checkout](../.github/workflows/native-smoke.yml#L29) |
| Medium | Match the rendered DM composer by conversation ID when sharing. Today the picker matches a page token and display names, while a late SPA response can mount an older thread. Runtime reproduction is pending. | [Share picker](../frontend/dcamp-share-to-dm.js#L78), [SPA thread loader](spa/dcamp.js#L6120) |
| Medium | Guard the pairing of the Gradle and Cargo notification switches at the supported FCM deployment entry point. A mismatched build selects polling on one side and remote registration on the other. | [FCM bridge configuration](../src-tauri/gen/android/FCM-BRIDGE.md#L3) |

## 2. Correctness and error handling

| Severity | Finding | Evidence |
| --- | --- | --- |
| High | Startup navigates after any fulfilled opaque HTTP probe. A rendered HTTP error can replace the retry screen. An offline probe confirmed the navigation decision for an opaque response. | [Startup connection](../src-tauri/startup/startup.js#L28) |
| High | Android removes a shared link after seeing that the event listener exists. The recipient picker can still be unavailable, so reloading in that interval can lose the link. Use the same explicit acceptance contract as iOS. | [Android delivery](../src-tauri/gen/android/app/src/main/java/com/decentespresso/dcamp/prototype/SharedLinkInbox.kt#L99), [Picker acceptance](../frontend/dcamp-share-to-dm.js#L242) |
| High | iOS polling reports success even when notification submission fails. Rescheduling failure is also ignored during the background task, so Settings can continue to report a schedule that has no pending replacement. | [Submission completion](../src-tauri/src/apple_notification_poll.mm#L229), [Task rescheduling](../src-tauri/src/apple_notification_poll.mm#L256) |
| High | Release assembly can pass with one platform missing if another platform supplies an extra file. It validates only the total number of packages. | [Draft assembly](../.github/workflows/release-build.yml#L197) |
| High | The DM fixture removes request interception before stopping the native app. A poll can escape interception during teardown. | [Fixture teardown](../tests/dm-parity.mjs#L488), [Android close contract](../tests/helpers/android-webview.mjs#L38) |
| Medium | Unreadable remote-notification binding data throws before settings can render. Keep registration blocked while the previous binding is unknown and show a recoverable state. | [Binding parser](../src-tauri/src/push.js#L19) |
| Medium | Docked Recent Activity bulk-read uses the same selector as New and can discard an unrelated staged New topic action. Scope the cancellation to a sidebar showing New. | [Bulk Undo handler](../frontend/dcamp-new-undo.js#L57) |
| Medium | Apple polling labels a system authorization error as a permission denial. Distinguish an operational error from an explicit denial in the existing completion path. | [Authorization completion](../src-tauri/src/apple_notification_poll.mm#L294) |
| Medium | The Android root Gradle clean task calls delete during configuration. A reused configuration-cache entry can skip that deletion. Use a typed `Delete` task with the existing root output scope. | [Root Gradle build](../src-tauri/gen/android/build.gradle.kts#L22) |

## 3. Performance and determinism

- Back captures its rows twice and repeatedly scans newly rendered rows for saved anchors. Reuse the initial lookup and index the first rendered row per link while preserving anchor order. [Back restoration](../frontend/dcamp-back-navigation.js#L100)
- The Back fixture waits for a transient CSS class during hard-coded simulated delays. A promise gate is simpler to synchronize with and avoids a race with a busy runner. The Chat and attachment fixtures already use gates. [Back fixture](../tests/spa-parity.mjs#L105)
- The compiler cache diagnostic loads and splits its whole log before processing each line. Stream the lines and keep the existing counters. [Cache diagnostic](../.github/workflows/cache-diagnostic.yml#L76)
- The iOS share inbox scans and sorts the queue on the main actor. Measure a large queued inbox before changing threading or ordering. [Share inbox](../src-tauri/gen/apple/ShareInbox/ShareInbox.swift#L44)

## 4. Readability and maintainability

- Remove the unused bulk commit parameter from New Undo and the duplicate recipient-search result clearing. The per-topic timer still commits its own action. [Bulk helper](../frontend/dcamp-new-undo.js#L53), [Share dialog setup](../frontend/dcamp-share-to-dm.js#L226)
- Share the notification route grammar between Android polling and FCM. Retain each caller's current length limit, normalization, and fallback. [Polling routes](../src-tauri/gen/android/app/src/main/java/com/decentespresso/dcamp/prototype/AndroidNotificationPoll.kt#L49), [FCM routes](../src-tauri/gen/android/app/src/fcm/java/com/decentespresso/dcamp/prototype/FcmNotifications.kt#L25)
- Use a struct for the iOS inbox reply. The payload always has an ID and URL, with a nullable title. Preserve that wire shape. [Inbox result](../src-tauri/src/ios_share_inbox.rs#L10)
- Remove the duplicated Android night-theme resource after confirming it matches the existing DayNight theme. [Default theme](../src-tauri/gen/android/app/src/main/res/values/themes.xml), [Night override](../src-tauri/gen/android/app/src/main/res/values-night/themes.xml)
- Use one npm command for the identical Windows and Linux smoke fixture selections. Keep each platform's configuration and installed-app checks. [Desktop smoke fixtures](../.github/workflows/native-smoke.yml#L61)
- Reuse the incoming-message bottom threshold across Chat and DMs in the upstream implementation. The proposed change and verification are in the [SPA backlog](../SPA-improvements.md#share-the-live-message-scroll-rule-between-chat-and-dms).

## 5. Test simplification

- Centralize fixture preparation for the pinned SPA HTML and assets. More than 20 test files patch the same sign-in marker. Keep each test's API rules and origin handling local. Share the existing duplicate PNG fixture bytes separately. [Attachment fixture](../tests/attachment-parity.mjs#L12), [Linux fixture](../scripts/smoke-linux-member-fixture.mjs#L8)
- At the attachment wait and failure checkpoints, assert against the actual submit and subject-check counters. Recognized submissions bypass the unexpected-request list. [Upload checks](../tests/attachment-parity.mjs#L194)
- Reject unrecognized writes in the broad SPA fixture instead of acknowledging them with an empty successful response. [Broad API fallback](../tests/spa-parity.mjs#L201)
- Tighten Linux Search smoke so an empty primary name cannot match an unrelated input. Check reply placement in the viewport when validating deep links, since the fixture also renders nearby replies. [Linux accessibility lookup](../scripts/smoke-linux-member.py#L39), [Reply smoke](../scripts/smoke-linux-member.py#L124)

## 6. Prioritized action plan

| Order | Batch | Smallest verification |
| --- | --- | --- |
| 1 | Android share acceptance and DM fixture isolation | One Android handoff check with the picker initially unavailable, then one intercepted DM teardown check. |
| 2 | Apple notification error propagation | Simulate a failed submission and failed replacement schedule. Check that successful submissions still persist independently. |
| 3 | Release completeness and smoke provenance | Reject a package set with one missing platform and one duplicate. Check that smoke uses the build run's SHA. |
| 4 | Startup HTTP status and New bulk-read scoping | Use one intercepted HTTP failure and check the two sidebar modes in the existing New fixture. |
| 5 | Shared predicates, Android route grammar, and fixture data | Verify each distinct caller contract once using the existing tests. Keep platform-specific checks for the affected bridge and smoke runtime. |

Minimal implementation shapes for the high findings:

- **Startup:** Keep Retry available unless a status-bearing probe succeeds. Use a CORS-readable endpoint if supported, or a narrow native probe for this destination. Preserve the request deadline and offline handling. A status check on the current opaque response cannot distinguish HTTP success from failure.
- **Android sharing:** Replace the listener-readiness round trip with `return !window.dispatchEvent(new CustomEvent("dcamp:shared-link", { detail, cancelable: true }))`. Keep permanently invalid payloads discardable. Remove the readiness listener once the Android caller has migrated.
- **Apple notification polling:** Record submission errors on the existing main-queue callback and pass the aggregate outcome to `finish`. Within the iOS launch handler, capture `schedule()` in a local result, expose unavailable status on failure, and combine it with the refresh outcome for `setTaskCompletedWithSuccess:`.
- **Release assembly:** Before editing the draft, require one matched file from each group. For example, after enabling `nullglob` and `globstar`, use `windows=(artifacts/dcamp-windows-x64/**/*.exe)` then `test "${#windows[@]}" -eq 1`.
- **DM fixture isolation:** Keep the route registered until native shutdown. For Windows, use one handler lifetime or the existing single-width native fixture pattern. Close isolated offline contexts as before.

## Follow-up audit of the simplification commits

The audit covered the eleven commits in `708f503..bc8e942`, including all changed frontend, native shell, capability, platform build, test, and workflow code. Reviewers traced the unchanged callers where needed. This is a cumulative review of the committed range. The follow-up diff received a separate pre-commit audit.

- **Startup and smoke isolation.** The public-roots-only probe could not trust the private Linux smoke CA. The revised probe uses platform verification on Apple and desktop, preserving the cookie-free, fixed-destination check. It recognizes both bundled Tauri URL spellings. The Windows fixture now blocks the native probe as well as WebView traffic and accepts the bundled Retry screen. Installed Windows and Linux verification remains open.
- **Notifications.** Empty or malformed saved binding data remains distinct from a missing binding. A malformed confirmation value cannot be mistaken for a confirmed registration. The offline fixture covers these cases.
- **Fixture simplification.** Compose resolves paths with spaces. Shared asset responses carry their own MIME type. Cleanup reports secondary failures alongside the primary failure and removes Linux fixture files after printing diagnostics. Wide Windows DM switching uses the same assertions as the regular desktop fixture within its intercepted session.
- **Remaining findings.** The pinned New flow produces an existing WebKit ResizeObserver warning. This was reproduced at both ends of the audited range. The native Linux reply smoke still needs a viewport-placement assertion. Minor candidates include coalescing composer animation-frame measurements, consolidating strict script route guards, and preserving the first Cargo diagnostic in Gradle’s Windows launcher fallback.

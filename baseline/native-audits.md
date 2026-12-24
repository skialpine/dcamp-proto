# Native iOS and Android parity audits

## 2026-12-10 source audit

| Client | Exact reference |
| --- | --- |
| Cross-platform prototype | `af451cd7163f3f1432bbe1db61a08de4182a8dfb` |
| Shipped iOS and iPadOS v1.41 | `e0091bad5b2a2be46f6aa26b1e8316009bde29b2` |
| Shipped Android v0.5.5, version code 21 | `e83e9590bbc67010d966dd7be8de9364f947aa89` |
| Shipped Android APK SHA-256 | `352e65b1e5f4fe5b4c6f12c540a3e11b2503c5f21d5f41dbcd02cb32e62314c7` |

Compared the shipped native sources with the prototype shell and reviewed existing device results in the [parity matrix](parity-matrix.md). This pass covered native interaction and integration. Existing coverage applies to ordinary shared SPA behavior. The list is for discussion and has no implementation decisions attached.

### Candidates to discuss

| Candidate | What the audit found | Choice |
| --- | --- | --- |
| **New row gestures** | iOS `NewForYouView` has trailing swipe to mark a row read, including in the docked view. Android `NewForYouViews` uses long-press → Mark read. The prototype exposes the hosted row button and stages topic reads for on-screen Undo. | Bring over the familiar gesture on each platform and route it through the existing read action. Keep the visible button for discovery and accessibility. |
| **iOS system Undo** | `UndoResponder` exposes New's undo manager to Shake to Undo and system Undo commands. The prototype provides an on-screen Undo button and an app shortcut. | Decide whether the system gesture is worth adding. Protect the editor's own undo history. |
| **Android phone notifications** | `PhoneNotifications` and `NotifPollWorker` provide opt-in background checks on the shipped app. The prototype has polling on iPhone, iPad, and running Mac, and a deployment-gated FCM adapter on Android. | Add an Android polling fallback with account-scoped tap routing, or wait for FCM deployment. |
| **Sharing into dcamp** | Shipped iOS can receive a link from another app. The prototype's iOS share extension works in the iPhone simulator and needs App Group provisioning for a signed device build. The prototype also has Android incoming share. Both prototype inbox bridges currently gate delivery to the English host. | Choose signed iOS share intake and language-site support. The Android locale fix also benefits the prototype's existing share target. |
| **Android About and Check for update** | The shipped account menu and About dialog expose the installed version and update check. The prototype publishes release artifacts through GitHub. | Start with About and a check that opens a matching prototype release. Decide separately on a sideload installer flow. |
| **iOS system-browser sign-in** | The shipped app uses `ASWebAuthenticationSession` and its OAuth callback. The prototype uses the hosted sign-in inside its WebView and has verified session persistence. | Keep the working flow or investigate the native OAuth flow for Safari session reuse. Confirm backend client and callback support before implementation. |

### Mobile verification candidates

- **Composer and photos.** The shipped apps expose multi-photo pickers. On physical iPhone and the Android emulator, verify selecting and cancelling multiple photos, draft retention, and a reachable Send button with the keyboard open. Verify a real photo reply during normal member use and check image display on Android 11. Existing fixtures cover in-app upload and submission.
- **iPad and native navigation.** Verify docked pull-to-refresh, cold session restore, live text sizing during a draft, and hardware-keyboard navigation on regular-width iPad. Compare the iOS native refresh behavior in Bookmarks, Activity, Reactions, and DM lists where the shell may reload a page or leave a protected editor alone.
- **Notifications and handoff.** Verify real delivery and a tap on the opt-in polling build on iPhone. Check the iOS and Android localized share pickers, Android Custom Tab dismissal with a provider installed, and incoming shares on a signed iPhone when provisioning is available.

### Next audit checkpoint

Diff each client from the exact commit above to the revision under review. Reopen rows touched by native source, capabilities, manifests, platform dependencies, or packaging changes. Record the new three commit IDs and any device or emulator evidence. Keep each entry so the prior audit can be reproduced.

### Implementation outcome

- **New gestures and Undo.** The native shell adds iPhone and iPad swipe, Android long-press, and an iOS system Undo responder while a topic mark-read is queued. Existing editor undo and the visible Undo button remain available. The installed Android emulator verified long-press, mark-read and Undo with fixtures. Physical iOS swipe and Shake to Undo remain open.
- **iPhone New swipe feedback.** The first iPhone build gave no visual feedback while the row was being dragged. The prototype now moves the row with the finger, returns it after a short swipe, and slides it away before marking it read after a completed swipe. The user confirmed the swipe works on a physical iPhone. The revealed area now shows the localized Mark read label. An offline touch fixture verified its text, placement and removal, along with movement, short-swipe reset, vertical drag and Undo.
- **Phone notifications.** Ordinary Android builds add opt-in WorkManager polling and system channels. The installed Android API 36 emulator scheduled work after opt-in from French Settings, then turned it off. The API 30 emulator checked the same controls. A native fixture verified one scheduled job, foreground suppression and account-scoped opt-out. The installed API 36 emulator also verified the four notification channels and the delivery-history bridge. Live delivery and notification taps remain open.
- **Incoming sharing.** The French Android emulator fixture opened the recipient picker from an incoming share intent. The iOS bridge passed the localized fixture and compiled. A signed iOS share build still requires an App Group development provisioning profile for `com.decentespresso.dcamp.prototype.share`. Xcode automatic signing could not create it because the team reached Apple’s App ID creation limit.
- **About and release checks.** Both mobile apps show the installed version and check the prototype's published GitHub releases. The Android emulator verified selection of a newer APK release. iOS apps cannot install their own updates, so the iOS check announces a new release and points members to SideStep or the tool they installed with. A fixture verified that notice.
- **Desktop release check parity.** The account menu exposes About and Check for update on macOS, Windows and Linux. The shared release checker selects releases with a DMG, NSIS executable or Debian package for the respective platform. Offline fixtures verified package selection for all five native platforms. Windows and Linux native runtime verification remains open.
- **Installer downloads.** Check for update links directly to the matching desktop installer or an Android APK whose asset name does not identify it as unsigned. Members open the downloaded file with their platform installer. Published unsigned Android packages keep the release link and signing notice. The fixture checks desktop and Android download URLs. iOS shows no download. In-app installation still needs a signed update channel.
- **System-browser sign-in.** The [OAuth handoff review](ios-oauth-session-handoff.md) records the needed server exchange and client registration. The hosted session still uses the working WebView sign-in.

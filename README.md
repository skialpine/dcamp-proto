# dcamp prototype

The first Tauri shell loads the existing dcamp SPA from `https://decentespresso.com/dcamp/`. It uses a distinct bundle identifier and keeps same-origin navigation in the webview. The [baseline](baseline/README.md) contains a readable snapshot and references for the member-facing parity audit.

## Hosted app updates

The native apps check for changes when Home opens and when the app returns to the foreground. Desktop apps also check when the window regains focus. The check compares the hosted page’s main dcamp script and stylesheet URLs and revalidates those files by content, even if their version numbers stay the same.

A detected update reloads Home automatically. If you’re reading a topic, viewing New or a summary, or editing a message, it waits until a later check on an idle Home screen. A failed check leaves the current page open. **Check for update** in the account menu still checks for a new native app release.

## Signing in on Mac, iPhone, iPad and Android

Choose **Sign in with Decent** to use Decent’s sign-in page in the system browser. If you cancel or your Android browser lacks Auth Tab support, you can use email in the app. Existing website sessions still work.

Browser sign-in saves the session in Apple Keychain or encrypts it with Android Keystore. You can reopen the app without signing in again until the session expires or you log out. Logging out of dcamp leaves your browser session alone.

If your session expires while writing, sign back in with the same account to keep editing. Retry the failed send or upload yourself. On iPhone, iPad, Mac and Android, browser sign-in carries over when you switch supported languages. Use email sign-in if you need website modules.

## Using dcamp on iOS and Android

### Read New one topic at a time

1. Open **Home → New** and tap a topic in the inline list.
2. Swipe left across the reading area, starting inside the screen edge. The next topic slides in under your finger. Drag back or release early to cancel without marking it read.
3. Complete the swipe to open the next loaded topic at the unread reply supplied by New. The gesture follows the order you saw in New and skips direct messages and reaction summaries. At the end of the loaded topics, return to New to load more.
4. Use **Back** to revisit the previous topic. On a phone, opening **Direct Messages** also starts with the conversation list, and Back returns to that list. Wider layouts can show the list beside the conversation.

The topic swipe works across posts, replies, the unread divider and the space below the last reply. Editors, media controls and horizontally scrolling content keep their own gestures. With Reduce Motion enabled, the topic opens without the slide.

### Shared mobile controls

- **Mark read** — Swipe left on a row in **New** to mark it read. Tap **Undo** to restore it. Inside a topic the same swipe advances to the next topic.
- **Refresh** — Pull down at the top of the page. The app uses the current view’s refresh action where available and avoids reloading over an active editor or unsent draft.
- **Text size** — Open **My settings → Text size** to follow the system or choose a size for this device. Changes apply without reopening the page.
- **Sharing** — Use a topic or reply’s Share action to open the system share sheet. When sharing a link into dcamp, choose a conversation and review the draft before tapping **Send**.
- **Notifications** — Turn on **My settings → Enable device notifications** and grant system permission. Standard builds request background checks about every 15 minutes. The OS controls delivery timing. See [notification setup](REMOTE-NOTIFICATIONS.md) for push deployment requirements.
- **Updates** — Open the account menu and choose **Check for update**. iPhone and iPad apps can’t update themselves, so the check only tells you about a new version. Install it through [SideStep](https://github.com/johnbuckman/SideStep) or the tool you installed dcamp with. GitHub’s unsigned Android packages need signing before installation.

### iPhone and iPad

- Swipe from the left edge for Back or the right edge for Forward when history is available. Pull down to refresh with the iOS refresh control.
- **Follow iOS** tracks Dynamic Type. A compact iPhone hides the docked sidebar. A wide iPad can keep New beside the current topic.
- Leave Background App Refresh enabled for notification checks. Incoming shares require the [iOS Share extension](#ios-share-sheet-intake).
- If the page is blank or stops responding when you return or pull down, choose **Keep waiting** or **Reopen**. Reopening can discard unsaved changes.

### Android

- Use system Back or an edge gesture to close the keyboard or a dialog before navigating back. Android 14 and later can show predictive Back progress. Start a next-topic swipe inside the right edge to avoid system Back.
- You can also long-press a **New** row and choose **Mark read**.
- **Follow Android** tracks system font size. Share a link from another app by choosing dcamp in the Android share sheet.
- WorkManager checks for notifications when connected. Android notification channels let you manage direct messages, mentions, replies and other activity separately.

## iOS simulator build

Install Node, Rust and its Apple targets, Xcode with an iOS simulator runtime, XcodeGen, and CocoaPods. Ensure `cargo`, `rustc`, and `npm` are on the build environment’s PATH.

```sh
npm ci
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
npm run tauri -- ios init
npm run tauri -- ios dev --no-watch
```

If the Tauri CLI opens Xcode instead of building the installed simulator runtime, keep that command running and use a second terminal:

```sh
xcodebuild -project src-tauri/gen/apple/dcamp-prototype.xcodeproj \
  -scheme dcamp-prototype_iOS -configuration debug \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/dcamp-tauri-simulator CODE_SIGNING_ALLOWED=NO build
xcrun simctl install booted '/tmp/dcamp-tauri-simulator/Build/Products/debug-iphonesimulator/dcamp Prototype.app'
xcrun simctl launch booted com.decentespresso.dcamp.prototype
```

The native project and simulator build were verified with Xcode 27.2 and an iOS 26.4 iPad simulator. The simulator displayed the live dcamp sign-in screen.

## Signed iPhone build

With an Apple Development team configured in Xcode, set `APPLE_DEVELOPMENT_TEAM` to its team ID and run:

```sh
npm run tauri -- ios build --debug --ci --export-method debugging
```

The signed IPA passed signature verification and launched on the paired iPhone after replacing the old sideloaded dcamp build. The user verified that a signed-in session survived a cold relaunch. A Trix reply with an attachment is still pending live verification.

### iOS share-sheet intake

The Xcode scheme `dcamp-prototype_iOS_Share` embeds the dcamp Share extension. Sign both the app (`com.decentespresso.dcamp.prototype`) and extension (`com.decentespresso.dcamp.prototype.share`) with provisioning profiles that include the App Group `group.com.decentespresso.dcamp.prototype`. The ordinary `dcamp-prototype_iOS` scheme uses the existing signing setup.

In Safari, choose dcamp Prototype Share from the Share sheet, then return to dcamp. The app opens the recipient picker after sign-in. Picking a conversation adds the link to its local draft for review and leaves Send to the member.

## Browser SPA build

Run `npm run build:spa` to produce `dist/dcamp/index.html` and the shared frontend scripts. Serve the document for `/dcamp/` and nested dcamp routes, with the scripts served as static assets under `/dcamp/`. The deployed dcamp template can also load the shared scripts immediately before its main SPA script.

The local build uses the downloaded signed-out HTML. An authenticated deployment needs the shared script in the server-rendered SPA template, which supplies the signed-in boot state and existing same-origin API. The prototype continues to load the current deployed SPA.

## macOS and Android

The native builds load the deployed SPA. For a local macOS app bundle:

```sh
npm run tauri -- build --debug --bundles app --config '{"bundle":{"active":true,"icon":["icons/icon.icns"]}}'
```

The bundle is in `src-tauri/target/debug/bundle/macos/`. The verified local build uses ad hoc signing.

For Android, configure the Android SDK, NDK, JDK, and the Rust Android target, then build a debug APK:

```sh
npm run tauri -- android build --debug --apk --target aarch64
```

## Android emulator checks

The Search, New, Bookmarks, forum filter, Settings, attachment, chat, and DM fixtures can also run in an installed debug APK on a dedicated Android emulator. Start dcamp and wait for the hosted sign-in screen. Forward the app's WebView debug socket and run one fixture at a time.

```sh
export DCAMP_TEST_ANDROID_SERIAL=emulator-5554
export DCAMP_TEST_ADB="$ANDROID_HOME/platform-tools/adb"
pid="$("$DCAMP_TEST_ADB" -s "$DCAMP_TEST_ANDROID_SERIAL" shell pidof com.decentespresso.dcamp.prototype)"
"$DCAMP_TEST_ADB" -s "$DCAMP_TEST_ANDROID_SERIAL" forward tcp:9228 "localabstract:webview_devtools_remote_$pid"
DCAMP_TEST_ANDROID_CDP=http://127.0.0.1:9228 node --test tests/new-feed-parity.mjs
"$DCAMP_TEST_ADB" -s "$DCAMP_TEST_ANDROID_SERIAL" forward --remove tcp:9228
```

The fixture terminates the app before removing request interception. Relaunch it and forward the new process's debug socket for each run. Use the corresponding fixture filename for the other checks.

## Offline SPA regression

Run `npx playwright install chromium` once, then `npm run test:spa`. The command runs the intercepted fixtures in parallel and reports each file separately. The fixtures exercise the pinned SPA and the shell’s shared controls, including navigation, search, unread feeds, posting permissions, drafts, and upload recovery. Every browser request is fulfilled locally or blocked.

Run `npx playwright install webkit` and set `DCAMP_TEST_WEBKIT=1` when running the Search, Bookmarks, New, attachment, messaging, and Settings fixtures with Playwright. The Linux smoke workflow runs those fixtures in WebKitGTK alongside the installed app's sign-in and text-size checks. The attachment fixture receives WebKit's upload bytes over loopback.

Remote notifications are disabled in normal builds. See the [deployment requirements](REMOTE-NOTIFICATIONS.md) for opt-in Apple and Android builds and provider verification.

On macOS, Windows, and Linux, use **My settings → Text size** to preview and select a size. The **View** menu and its shortcuts change the same device-local setting.

## GitHub release builds

Continue building iOS and macOS locally for development using the commands above. The **Release build** GitHub Actions workflow also builds both on hosted macOS runners, alongside Android, Windows, Linux, and the browser SPA on hosted runners.

Before tagging a release, update the app versions and add the matching version to [CHANGELOG.md](CHANGELOG.md), with **Major changes** and **Bug fixes** since the previous release. Pushing a `v*` version tag runs the full matrix. A manual run builds every target for the selected ref and uses the package version for the notes when the ref is a branch.

Run **Native desktop smoke** with the run ID of a completed **Release build** to install its Windows and Linux packages on fresh GitHub runners. The workflow checks the hosted sign-in screen and text-size shortcuts, then exercises member flows in isolated fixtures. The installed Linux app uses a loopback HTTPS server inside a network namespace. The installed Windows WebView2 intercepts requests against a temporary browser profile.

Native jobs use disk-backed sccache for Rust compilation, with one GitHub Actions cache archive per platform. Android also caches Gradle dependencies. The first run populates the archives, and later runs can reuse compatible outputs. Review the sccache post-job statistics for hits and misses. The separate Compiler cache diagnostic workflow checks the per-object backend without affecting releases.

The workflow uploads a universal Mac DMG, unsigned iPhone/iPad IPA, Android APK and AAB, Windows x64 installer, Linux x64 Debian package, browser SPA output, and release notes. It also puts the notes in the run summary. A successful version-tag run attaches all packages and a zipped SPA to a draft GitHub Release with the changelog notes. Review the draft to publish it. Manual runs upload Actions artifacts. The iOS IPA must be re-signed by a sideloading tool before installation. [SideStep](https://github.com/johnbuckman/SideStep) can install it from the GitHub project `skialpine/dcamp-proto` and keep it updated. Android release packages require distribution signing. The Mac prototype in the DMG uses an ad hoc signature and is unnotarized.

## Diagnose a topic jump

Turn on **Diagnostic logging** in dcamp Settings before opening New. After a jump, open Settings and choose **View log**. Logging persists across launches and keeps up to 1 MiB locally. Use **Clear log** to erase it. The log includes numeric topic and reply IDs, so review it before sharing.

Within a session, use `sequence` for order and `elapsedMs` for timing. Compare the requested `new_topic` reply with `landing.reply` and `unreadReply`. A true `redirected` means the app aligned the matching divider. Compare `dividerTop` or `replyTop` with `toolbarBottom`. When available, `visibleReply` identifies the comment just under the toolbar.

- `topic_swipe` records an attempted mobile advance, a short or canceled gesture, a changed destination, or an unavailable next topic. Compare an advance with the following thread request to verify navigation.
- `scroll_call` captures the offset before and immediately after a scripted scroll. `source` identifies a recognized SPA script or named app correction for images, scaling or refresh. Unrecognized callers remain unknown. Smooth scrolling may continue after the call.
- `scroll_start`, `scroll_jump` (at least half a viewport between events, rate limited) and `scroll_idle` capture movement even without a recognized call. `inputAgeMs` shows how recently the last trusted input occurred. A pointer press alone does not establish that the reader scrolled.
- Compare `scrollY + dividerTop` on either side of a jump. A stable sum means the divider stayed in place in the document. A changing sum indicates layout movement or a replaced divider. Check image, resize and thread events nearby. A missing call alone cannot prove a WebView bug. History restoration, focus, direct scroll position assignments and browser anchoring can move the viewport without a traced call.

For a missing or misplaced **Since your last visit** line, compare events for the same topic in sequence.

1. `new_topic` compares the latest observed feed row (`feedReply`, `unreadCount`, `newTopic`) with the clicked link (`reply`). If `newTopic` is absent, the feed row was unavailable to diagnostics. A new topic can have no unread reply.
2. `thread_request` records the actual requested IDs. `thread_response` records the time through JSON parsing, whether the requested reply was present, whether a prior visit exists, the returned and available comment counts, and whether the thread was collapsed. Its `unreadReply` is the first returned comment after that visit. A collapsed response can omit older unread comments.
3. `divider` records the rendered divider and following reply when the thread mounts or the boundary changes. Check `scroll_call.toDivider` for direct positioning and `spa_restore` for a recognized saved-position restore. At idle compare `dividerTop` with `toolbarBottom`. When `scrollY` is already at `documentHeight - viewportHeight`, the page has no further room to scroll.

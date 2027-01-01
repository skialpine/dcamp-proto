# dcamp Prototype changelog

## [0.1.4]

### Major changes

- When a button or menu in dcamp leads to another website or Decent page, native apps now open it in the browser and keep dcamp open.
- The browser download now references dcamp v449, which adds the For Sale forum.

### Bug fixes

- Choosing Edit on your own machine in the For Sale forum no longer replaces dcamp with the Decent Bazaar page.

### Installation

The iOS IPA is unsigned, so your sideloading tool must sign it with your Apple account before installation. Android packages require distribution signing. The universal Mac app is ad hoc signed and unnotarized.

## [0.1.3]

### Major changes

- The iPhone and iPad download is now an unsigned IPA for sideloading tools. It replaces the Xcode archive.
- SideStep can install dcamp from the GitHub project `skialpine/dcamp-proto` and install later releases for you.
- On iPhone and iPad, Check for update tells you when a new version is out and points you to SideStep to install it.

### Bug fixes

- None.

### Installation

The iOS IPA is unsigned, so your sideloading tool must sign it with your Apple account before installation. Android packages require distribution signing. The universal Mac app is ad hoc signed and unnotarized.

## [0.1.2]

### Major changes

- Native apps check for hosted dcamp updates when you open Home or return to the app. Desktop apps also check when the window regains focus.
- Updates wait for an idle Home screen so you can keep reading or writing without interruption.
- The browser download now references dcamp v436.

### Bug fixes

- Detect script and stylesheet changes even when their URLs stay the same.
- Retry failed startup checks so a temporary connection problem does not leave the app missing later updates.

### Installation

The iOS archive and Android packages require distribution signing. The universal Mac app is ad hoc signed and unnotarized.

## [0.1.1]

### Major changes

- Sign in with Decent through your system browser on Mac, iPhone, iPad and supported Android browsers. Email sign-in remains available.
- Stay signed in across restarts and language changes. The app protects your session with Apple Keychain or Android Keystore.
- See upload progress for attachments when signed in through the browser.
- Update the browser download to reference dcamp v434 and the hosted passkey helper.

### Bug fixes

- Keep unsent text when a session expires. Sign back in with the same account and retry the send or upload when ready.
- Warn if the server cannot revoke a session during sign-out.
- Keep notification polling enabled when switching languages, and open Sign-in methods without leaving the forum.
- Keep browser sign-in available after an email error.
- Prevent Android from automatically resending a message or upload after a temporary server error.

### Installation

The iOS archive and Android packages require distribution signing. The universal Mac app is ad hoc signed and unnotarized.

## [0.1.0]

### Major changes

- Swipe left inside a topic opened from New on iPhone, iPad and Android to preview the next loaded topic and open its unread reply. Release early to cancel.
- Swipe left on a New list row to mark it read and tap Undo to restore it. Android also supports long-press.
- Enable a device-local diagnostic log in Settings to investigate navigation, unread dividers, scroll jumps and swipe outcomes.
- Refresh the browser export and offline fixtures to the hosted v431 script and v257 stylesheet.

### Bug fixes

- Keep New and linked replies in view while images and scaled text settle.
- Restore Back to the conversation list on compact screens and improve account navigation and notification refresh.
- Offer a recovery prompt on iPhone and iPad when the page is empty or stops responding on return or pull-to-refresh.
- Keep Android notification callbacks compatible with Tauri’s JNI bridge.

## [0.1.0-beta.5]

### Major changes

- Refresh the SPA bundled for offline checks and browser export to JavaScript v430 and CSS v257. The deployment opens Commons to regular members and adds topic retry controls.

### Bug fixes

- Keep the cursor visible when Return creates a blank line at the end of a full DM draft. The shared correction also applies to other scrollable editors in the native apps.
- Open a linked Commons reply at its beginning below the toolbar.
- Mark an unread Activity mention once when it opens.

## [0.1.0-beta.4]

### Major changes

- Share the editor scrolling, direct message history, and Text size controls across native apps. iPhone and Android use the same text size options with their platform’s scaling.
- Verify every platform package before assembling the GitHub release. Desktop smoke checks now use the exact source revision that built the installers.

### Bug fixes

- Keep the active line visible when pressing Return in a long DM draft. Restore keyboard access after reopening a saved draft on iPhone and keep message history steady while older messages load.
- Make the message Actions menu reachable on compact iPhones and keep pasted tables readable at narrow widths.
- Keep **Try again** available when dcamp returns an HTTP error during startup.
- Keep shared links queued on Android until the recipient picker accepts them.
- Preserve pending New undo actions when marking all Recent Activity as read. Keep the restored Search result focused on Back.
- Report Apple notification scheduling and delivery failures accurately. Reject Android packages that mix polling and FCM build settings.

## [0.1.0-beta.3]

### Major changes

- Add **Check for update** to the account menu on all native platforms. Open a matching release or download its installer when available.
- Swipe a New row on iPhone or iPad to reveal **Mark read**. Press and hold a New row on Android for the same action. Undo a staged topic read from the app, including with iOS system Undo.
- Offer opt-in notification checks on iPhone, iPad and Android, and while dcamp is running on Mac. Background checks use system scheduling.
- Use the original dcamp icon across the native apps and SPA export.
- Bring native text sizing, sharing and forum controls to localized dcamp pages.

### Bug fixes

- Open the conversation list first on compact phones so members can choose a direct message.
- Align linked and unread replies below the toolbar so long messages open at the beginning.
- Keep external sites dismissible and return to the same place in dcamp.
- Restore search position and focus after opening a result. Keep docked New topics on one Back history entry.
- Keep the thread visible after failed refreshes and offer retry for failed linked threads or startup.
- Preserve unsent replies and edits through text resizing, a session lapse or a delayed editor load.

## [0.1.0-beta.2]

### Major changes

- Add repeatable Windows and Linux installer checks that confirm native launch and text-size shortcuts.
- Run offline Search, Bookmarks, and New scenarios inside the installed Windows app using a simulated member session.
- Reuse cached Rust compiler output across GitHub release builds for each platform.

### Bug fixes

- Keep embedded YouTube videos inside native dcamp when opening a topic. Confirmed playback on macOS and the iPhone 17 simulator.
- Make Windows text-size shortcuts work when focus is inside the page.
- Wrap the native toolbar on narrow screens so Back, Search, and the account menu remain reachable.

## [0.1.0-beta.1]

### Major changes

- Introduce the Tauri prototype for iPhone, iPad, macOS, Android, Windows, and Linux, using the existing dcamp SPA and backend. The release workflow also builds the browser SPA preview.
- Add an in-app Back control for navigating conversations without browser chrome and a Share link action for topics and replies.
- Add a Share link in a direct message action that appends to the recipient’s existing draft. Support incoming system shares on Android and an opt-in iOS build.
- Enable WebKit history swipes on iOS and macOS.
- Restore iOS pull-to-refresh on browsing screens while protecting active forms and drafts.
- Show when the native app loses its connection and clear the notice on reconnect.
- Show a bundled retry screen when the native app starts offline and open dcamp when it reconnects.
- Add iOS system and manual text sizing, plus desktop View menu commands for increasing, decreasing, and resetting text size.
- Add deployment-gated notification client support for Apple and Android. Ordinary prototype builds keep it disabled.

- Add Android system Back, pull-to-refresh, share sheets, and device-local text sizing with Follow Android.
- Add tagged GitHub builds and draft releases with packages for every target and a readable SPA archive.

### Bug fixes

- Keep the New list inline on compact iPhones and preserve its docked sidebar preference for wider screens.
- Hide docked Bookmarks, Activity, and summaries on compact phones while retaining the saved pin for wider layouts.
- Let Escape return to Home from a directly opened page, matching the in-app Back button.
- Refresh docked feeds in place when pulling to refresh on iPad.
- Allow pull-to-refresh on a topic with an empty reply editor and preserve unsent drafts and attachments.
- Keep the inline New list open when pulling to refresh on iPhone.
- Give individual topic reads in New a short Undo window.
- Restore the reading row when going Back to New, forum lists, and Bookmarks. Restore the selected Problems status.
- Keep the current reply visible when changing text size and restore unsaved comment edits when reopened.
- Restore Search filters and sort when returning from a topic or reply.
- Keep a linked reply in view when images above it load late, until the reader interacts.
- Keep dcamp links opened from summaries inside the native app and hand external links to the system opener.
- Keep unread badges readable and give forum cards and the docked sidebar room to reflow at large text sizes.
- Recalculate the selected text scale when the viewport crosses a responsive breakpoint.
- Accept the literal Plus key with Command or Ctrl for increasing desktop text size.
- Wait for New to reopen before revealing the screen on Back and restore the previous scroll position.
- Stop Home controls such as Show summary from shrinking beyond the minimum font size when the SPA re-renders them.
- Label login fields and identify the email step as a username for password managers. Mac 1Password Autofill compatibility is still under investigation.
- Keep the Android toolbar and content clear of system bars and recover automatically after an offline launch.
- Open saved reply links through the native shell's SPA router.
- Restore keyboard focus on Back from New and Bookmarks, and support keyboard Undo for pending topic reads.
- Keep keyboard focus in New when a background refresh redraws the unread list after Back.

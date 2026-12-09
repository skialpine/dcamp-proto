# dcamp parity matrix

This is a source-backed starting matrix. Each row remains open until its applicable targets have evidence. “All” covers iOS, macOS, Android, Windows, Linux, and the browser SPA. The pinned iOS unit suite and a member-session SPA smoke check provide initial runtime baseline evidence. See the pinned [baseline and assets](README.md) and the [source index](source-index.md) for the complete set of source leads, including API action call sites and the SPA's browser agent tools. Expand grouped rows during screen and action walkthroughs.

| ID | Baseline evidence | Reproduce and verify | Preconditions | Prototype targets |
| --- | --- | --- | --- | --- |
| AUTH-01 | SPA `showLoggedOut`; Swift `LoginView`, `OAuthService`, `SessionStore` | Sign in, relaunch or reload, then sign out. Verify the same account and session persist until logout and private routes require authentication afterward. | Account | All |
| READ-01 | SPA `route`, `viewMessage`; Swift `ThreadReadingUITests` | Open first-visit, unread, and fully read topics. Verify the starting position and subsequent server read state. | Account with controlled read state | All |
| READ-02 | SPA `route`; Swift `ReplyLinkUITests` | Open a reply permalink with images above the reply. Verify the target stays anchored as images load and normal scrolling releases the anchor. | Visible thread and reply | All |
| READ-03 | SPA `slugMiss` | Enter a stale topic slug. Verify an all-time search for the slug's words. | Stale or missing slug | All |
| READ-04 | SPA `openFilterPopup`, `viewProject`; Swift `FilterSheet`, `ForumFilterStore` | Apply, save, reload, and delete board filters. Verify filtered results and persistence appropriate to the baseline. | Board and account | All |
| READ-05 | SPA `viewBookmarks`; Swift `BookmarkUITests` | Save a topic and one of its replies independently. Remove the reply bookmark and open the topic bookmark. Verify the topic bookmark persists across clients. | Account, including read-only posting role | All |
| READ-06 | SPA `mountNew`; Swift `NewForYouUITests` | Verify unread counts, pagination, mark and undo, mark-all, and error/retry. Verify server read effects and any pending changes on exit. | Account with unread topics, mentions, and DMs | All, with platform-appropriate undo |
| READ-06A | SPA `mountNew`, `sbRender`, and compact CSS; Swift `MainView`, `NewForYouView` | Start with a saved New pin. On compact iPhone Home, verify there is no panel above Home and tapping New opens the inline list. On regular-width iPad, Mac, and web, verify New can dock, persist, and close without changing the active route or marking items read. | Signed-in account with a saved pin; test each viewport | iPhone compact, iPad regular, macOS, SPA |
| READ-06B | Swift `MainView`, `BookmarksView`, `Summaries`; SPA `viewBookmarks`, `summarizeBar`, and compact CSS | Compare pinned bookmarks and summaries on compact iPhone with their regular-width sidebar behavior. Verify the corresponding page or inline view stays accessible. | Saved bookmark and summary; test each viewport | iPhone compact, iPad regular, macOS, SPA |
| TALK-03 | Swift `MessagingViews.twoPane`; SPA `viewPings` | Open a DM from the list. Verify compact navigation and back behavior. Verify regularly sized windows preserve the conversation list alongside the thread. | Account with more than one test DM | iPhone compact, iPad regular, macOS, Android, SPA |
| READ-07 | Swift `MuteThreadUITests`; SPA thread actions | Mute, unmute, follow, and unfollow. Verify menu and server state, including failure recovery. | Account with visible thread | All |
| FIND-01 | SPA `viewSearch`; Swift `SearchButtonUITests`, `DMHistoryUITests` | Search by content type and age, then open a result. Verify query controls and the exact message anchor. | Account and searchable test content | All |
| FIND-02 | SPA `viewFind`; Swift `FindForumsView` | Discover a regional or roaster forum; join and leave it. Verify list and membership state after reload. | Relevant flags and account | All |
| TALK-01 | SPA `viewChat`, `viewChatRoom`; Swift `ChatDMParityUITests` | Read grouped chat, quote a line, and observe a streamed bot reply. Verify room routing and composer state. | Chat access and bot-enabled fixture | All |
| TALK-02 | SPA `viewPings`; Swift `DMHistoryUITests`, `DMPeopleUITests` | Page older DMs, navigate to a message, and manage participants. Verify scroll position, membership permissions, and updated history. | Test conversation and eligible participants | All |
| WRITE-01 | SPA `openTableEditor` and Trix assets; Swift `ComposerWebView`, `ComposerMentionUITests` | Draft, format, insert a table and mention, attach an image, submit, and reopen. Verify draft state during editing and persisted content after posting. | Posting role and test thread | All |
| META-01 | SPA `mountRecentActivity`, `viewReactions`, `viewSummaries`; Swift `BellActivityUITests`, `ReactionsUITests`, `Summaries` | Open activity, reactions and summary surfaces. Change windows and clear applicable unread items. Compare returned content and resulting read state. | Account with fixture activity | All |
| META-02 | SPA `showPersonCard`, `viewSettings`; Swift `PersonCardUITests`, `SettingsView` | Open profile and activity, change preferences, reload, and verify visibility and persistence for permitted roles. | Two test accounts | All |
| WEB-01 | SPA `viewCommons`, `viewCommonsKind`, `viewCommonsItem` | Open Commons, a category, a detail link and summary. Verify route, content, and permitted actions. | Commons enabled and sample entries | All |
| WEB-02 | SPA `viewExperts`, `viewBcNotices` | Reach each screen using the baseline menu and direct link. Verify visibility and available operations by role and flags. | Eligible accounts, flags and fixtures | All |
| WEB-03 (excluded) | SPA `dispatch`, `viewAdminland` and admin routes in source index | Check every listed admin screen with authorized and ordinary sessions. In an approved test environment, verify actions, role enforcement, and recorded data effects. | Admin verification and approved test environment | All |
| WEB-04 | SPA `agent_tools.js` | Enumerate reachable browser agent tools with the applicable browser capability enabled. Verify availability, route behavior, and the same account permissions as the corresponding UI. | Supported browser and test accounts | SPA; native applicability requires capability check |
| NATIVE-01 | Swift `DcampTheme`, `DynamicTypeTests`, `TextSizeSettingsTests` | Change system size while drafting and switch manual sizes. Verify live reflow, draft and cursor preservation, and subsequent settings persistence. | iPhone and iPad | iOS |
| NATIVE-01B | Swift `MacTextSize` View menu | Invoke Bigger, Smaller, and Default Font Size from the menu and shortcuts. Verify only text reflows, an unsent draft stays intact, and the chosen step persists on relaunch. | Mac, member account for draft case | macOS |
| NATIVE-02 | Swift `MainView`, `UndoResponder`, `ArrowKeyRepeatTests` | Verify split panes and keyboard navigation, context menus, and undo on relevant form factors. | iPad, Mac, keyboard and trackpad | iOS, macOS; Android equivalents to verify |
| NATIVE-03 | Swift `PushManager`, `AppDelegate` | Receive a DM while closed, tap, then repeat after sign-out. Verify exact routing without private-content disclosure and account-scoped registration. | Signed devices, provider and controlled account | iOS, macOS, Android, Windows, Linux |
| NATIVE-04 | Swift `ShareToDMView`, `OfflineView`, `Reachability` and share target | Share into and out of dcamp where supported; interrupt and restore the network during navigation. Verify return route and draft preservation. | Installed build, local share provider and network control | iOS, macOS, Android |

### iOS control audit

Use the [SwiftUI source control inventory](ios-controls.md) to verify member-facing controls one by one and connect each to a behavior row. The inventory includes buttons, menus, gestures, keyboard actions, accessibility actions, and view presentation.

| ID | Baseline evidence | Reproduce and verify | Preconditions | Prototype targets |
| --- | --- | --- | --- | --- |
| NAV-01 | Swift `MainView` navigation stack; hosted SPA `go`, `route`, and browser history | From Home open a forum, then a topic. Back returns to the forum, then Home without leaving dcamp. Repeat after an in-place URL change and after an iOS back gesture. | Signed-in member | iOS, macOS, Android, SPA |
| NAV-02 | Swift `MainView` deep-link destinations | Launch directly into a topic or DM with no prior in-app entry. Back provides an in-app path to Home. | Signed-in member and a visible destination | iOS, macOS, Android, SPA |

## Runtime baseline evidence

- Built the pinned SwiftUI revision from a clean archive with XcodeGen and ran `DcampUnitTests` on the iPad Pro iOS 26.4 simulator. The test command exited successfully with baseline compiler warnings.
- Safari loaded the deployed SPA with a signed-in member session. The home view exposed the pinned New list with unread count, refresh, mark-read controls, notifications, and bookmarks. The account menu exposed My settings and Log out.
- Direct navigation to Adminland with the same member session returned to Home. This provides a denied-access observation for WEB-03. Administrator-only workflows are excluded from prototype acceptance.

## Prototype evidence

- AUTH-01 (iOS simulator, partial): the installed Tauri shell launched and displayed the hosted dcamp email sign-in screen. The authenticated session and write flows still need a test account in the shell.
- AUTH-01 (iPhone, partial): the development-signed IPA passed strict signature verification, installed, and launched on the paired iPhone after the old sideloaded dcamp was removed. The user confirmed sign-in succeeded and the signed-in home reopened after a cold relaunch. Posting a photo reply remains open until a normal posting opportunity on production or an approved test environment is available.
- NATIVE-03 (push prerequisites): the existing client registers `platform=apns` through `push_register`. Its backend documentation specifies a single APNs topic of `com.decentespresso.dcamp` and lists APNs, Web Push, and inbox delivery. The prototype uses `com.decentespresso.dcamp.prototype`. Confirm a matching APNs topic and FCM sender support with the backend owner before attempting end-to-end push.

- READ-06 (compact iPhone): a saved SPA dock showed New above Home, and the user reported that closing it opened General Forum. The same SPA has a separate inline New list. The SwiftUI dock is regular-width only. The updated prototype hides the docked New panel and its pin action on iPhone at the SPA’s compact breakpoint without clearing the saved preference. The dock remains available on iPad, Mac, and web. A signed update installed on the iPhone. The device was locked at launch, so visible behavior still needs verification.

- NATIVE-01 (partial): the UIKit bridge updated visible sign-in text in the running iOS Simulator after a system content-size change. An offline Chromium fixture using the pinned Trix library verified text reflow, draft text and selection retention, manual override persistence, and switching back to Follow iOS. The signed build was installed on iPhone without launching it. Control Center and authenticated compose behavior on a physical device remain open.
- macOS packaging (partial): built an Apple Silicon app bundle, applied ad hoc signing, and passed strict code-signature verification. The hosted sign-in screen opened and the user confirmed successful Mac sign-in. The signed-in Home page returned after a cold relaunch. Other native interactions remain open. The macOS 1Password compatibility issue is tracked separately after prototype evaluation.

- Android packaging (partial): built and verified the ARM64 debug APK signature, installed it on the API 36 emulator, and observed the hosted dcamp sign-in screen. Member session and native interaction checks remain open.
- WRITE-01 and READ-06 (offline): the real pinned SPA and Trix passed an intercepted-browser flow from New to topic, attaching a PNG, submitting a fixture reply, displaying the posted attachment, and going back to New with deliberately delayed Home and summary responses. No production data changed. The signed iPhone production attachment check remains open.

- NATIVE-01B (partial): the native View menu commands build in the Mac app. An offline browser fixture passed size increase, decrease, reset, persistence, and draft text retention. Verified the rebuilt Mac View menu exposes all three commands. A follow-up offline production-CSS fixture reproduced and then prevented cumulative shrinking of Home’s Show summary button at the minimum, including while the label rerenders. The user confirmed the cumulative shrinking issue was fixed on the relaunched Mac build. Other accelerator and draft checks remain open.

## Desktop build targets

| Target | First package | Verification |
| --- | --- | --- |
| Windows x64 | NSIS installer | Install and launch with WebView2, then verify member-facing and native desktop parity with macOS. |
| Linux x64 | Debian or Ubuntu package | Install and launch with WebKitGTK 4.1, then verify member-facing and native desktop parity with macOS. |

- Native link sharing (partial): the Mac prototype opened the system share sheet from a topic’s Actions menu. AirDrop, Mail, and Messages were available, and the sheet was dismissed without sending. The offline SPA test verified that Share link uses the canonical topic permalink. The Apple-native path compiled on iOS. Runtime iPhone/iPad validation and Android, Windows, Linux, and browser sharing checks remain open.
- NAV-01 (partial): enabled native WKWebView history swipes, matching the prior Apple web wrapper. The pinned SPA fixture verified both the toolbar Back button and a history traversal restore inline New without revealing Home first. Rebuilt macOS and iOS. Physical swipe and trackpad verification remain open.
- iOS refresh: restored the prior wrapper’s pull-to-refresh with a UIKit control. The offline fixture verified that Home can reload and a topic editor retains unsent text when the refresh action runs.
- Installed the gesture build on the physical iPhone and launched it to the hosted sign-in screen on iPhone 17 and iPad Pro simulators. The simulator sessions are signed out.
- After the user signed in on the iPhone 17 simulator, verified that toolbar Back from a real topic restores inline New. The content area was briefly blank while loading. Automated Device Hub drags did not trigger observable edge swipe or pull-to-refresh behavior.
- The user confirmed that Back works from the very left edge. After the prototype re-enabled the scroll bounce UIKit needs, the user also confirmed pull-to-refresh on Home works. The updated build was installed on the physical iPhone and the iPhone simulator.
- Offline recovery (partial): the shell shows an offline notice over an already-loaded page and clears it on reconnect. The pinned SPA fixture verified an unsent Trix draft survived both transitions. Cold-start recovery and native network transitions remain open.
- Offline startup (partial): the user verified on the physical iPhone that launching in Airplane Mode shows the bundled offline page. They verified both Try again and automatic reconnection after restoring the network. The intercepted browser test verified that the startup page is replaced in browser history. The iPhone 17 simulator verified that online startup opens the existing signed-in Home. Launch failure when an active network cannot reach dcamp remains open.
- Navigation and sidebar batch (offline): checked that a saved Bookmarks pin is suppressed on a compact phone while the full Bookmarks page remains available, the pin is visible at regular width, and Escape from the directly opened Bookmarks page returns to Home. The fixture also exercised the existing docked New refresh action and verified New is still available inline at compact width.
- Navigation and sidebar batch (native): the signed-in iPhone 17 simulator opened Home, the Bookmarks popover, and the full Bookmarks page. The full page showed its saved entries without a desktop pin control, and Escape returned to Home. On the signed-in iPad simulator, New appeared alongside Home in portrait and landscape. The Refresh button ran in place. Closing the sidebar kept Home visible, and Show in sidebar restored the panel. Device Hub did not confirm the pull gesture itself.
- Share and bookmarks: the signed-in iPad simulator opened the Apple share sheet for a saved topic’s reply, and UIKit received the exact reply permalink. The sheet was dismissed without sending. The intercepted fixtures independently verified the exact topic and reply share URLs and distinct bookmark entries for both.
- Popup routing (offline): verified that a summary popup or new-tab link to a dcamp topic stays inside the shell and Back returns to the summary. External web and mail links still use the system opener.
- Large text (partial): changing the iPad simulator from Large to the largest accessibility size updated an authenticated topic live. The updated shell kept the sticky sidebar below the taller header and enlarged unread badges to fit their text. The offline fixture checks the badge height, wrapping, and sidebar offset. The iPad was restored to its original text-size setting.
- iPadOS 17 eligibility: the signed archive’s Info.plist and executable both declare a minimum of iOS 15.0. The available simulators use iOS 26.4, so iPadOS 17 runtime verification remains open.

## Evidence still needed

- An authenticated member walkthrough of each reference client and applicable member feature-flagged walkthroughs of the SPA. Read-only source review cannot establish that every path is reachable under the deployed configuration.
- Controlled test data for write flows, with fixture or approved test environment coverage for member-facing account changes.
- Native device evidence and provider-backed push verification. Keep per-target results open until those checks run.

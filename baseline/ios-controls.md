# SwiftUI control audit

Source candidates from pinned revision `ef647bd0`. Verify each reachable control against the existing app and prototype. Role, feature-flag, and size-class conditions can affect whether controls appear. This source list also includes legacy wrapper code and helper controls. Resolve reachability and duplicates during the walkthrough.

## Verification priorities

- Navigation: back across nested views, Home, thread arrows, search from pushed screens, dismissal of sheets and popovers, and explicit navigation from deep links.
- Thread and composer: read/unread anchors, follow and mute, bookmark actions, quote and reply, formatting, mentions, attachments, send and retry, and keyboard and draft preservation.
- Lists and panels: refresh, paging, mark read and undo, compact and sidebar behavior, and touch versus keyboard actions.
- Messaging and account: conversation list and back, older history, member lookup and participant controls, notifications, text size, settings, sign-out, and offline recovery.

## Current iOS v1.41 coverage

The shipped reference is commit `e0091bad5b2a2be46f6aa26b1e8316009bde29b2`. The line-level list below retains the previous pinned revision so it can be reproduced. Comparing the two source trees showed changes to Search, Reactions, text-size settings, localization strings, and fixtures. The view groups map to the common [parity matrix](parity-matrix.md).

| SwiftUI source and native branches | Parity matrix | Regression evidence and runtime conditions |
| --- | --- | --- |
| LoginView, AccountBanners, SettingsView | AUTH-01, META-02, WEB-02, WEB-05 | Session restores across launch. Basecamp-linked, expired and unlinked states affect the prompt. Account banners and sign-in require distinct fixtures. |
| HomeView, MainView, RootSheet, Components | NAV-01, NAV-02, READ-06A, READ-06B, NATIVE-02 | Compact iPhone navigation and regular-width sidebar behavior. Home bar, stack, sheets, gestures, key commands, and accessibility actions are covered by their respective rows. |
| NewForYouView, BookmarksView, UndoResponder | READ-05, READ-06, READ-06A, READ-06B, NATIVE-02 | New and bookmarks use saved member state. Exercise row actions, refresh, clear, Undo, pinned panes, and keyboard equivalents on Mac and iPad. |
| ThreadListView, FilterSheet, FindForumsView | READ-04, FIND-02 | Filter presets are testable independently of the regional and roaster feature flags. Joining and leaving opt-in forums changes the account’s Home list. |
| ThreadDetailView, TrixContentView, TrixInline, TrixParser | READ-01, READ-02, READ-02A, READ-03, READ-07, WRITE-01 | Reading and reply-link suites cover landing position, history, media, error recovery, and allowed thread actions. Posting and editing require an eligible test member. |
| ComposeView, ComposerWebView, ShareToDMView, share extension | WRITE-01, NATIVE-04 | Cover formatting, mentions, files, drafts, keyboard, and dismissible share surfaces. Use a fixture or approved test account for submissions. |
| MessagingViews | TALK-01, TALK-02, TALK-03 | Main and regional chat, compact and regular DM navigation, older history, message links and participant actions. |
| NotificationsView, Reactions, ReactionsView, Summaries | META-01, NATIVE-03 | Bell and activity suites cover scoped read actions. Reactions uses an announced count and selected trait. Push requires the deployment checks. |
| PersonCardView, PersonActivityViews, HelpView | META-02, WEB-06 | Verify profile, report/mute, linked activity, Help, and external link return behavior with the applicable account and device. |
| SearchView | FIND-01 | The v1.41 suite verifies no-result filters, multiple forums, author facets, toolbar Search from Home and from a pushed screen, and the time window. |
| DcampTheme, AppDelegate, text-size section in SettingsView | NATIVE-01, NATIVE-01B, NATIVE-02 | Follow iOS and manual sizing require a composer and runtime content-size changes. Catalyst Settings and menu shortcuts use the same device-local preference. |
| SessionStore, Reachability, PushManager and OAuthService | AUTH-01, NATIVE-03, NATIVE-04 | Verify interrupted launch, reconnect, session expiry and account-scoped notifications from the installed app. |

The v1.41 simulator run passed 150 unit tests and seven selected Search and Reactions UI tests. A source mapping establishes what to verify. The matrix retains the cases that need device, flag, account or deployment evidence.

## Source candidates

### AccountBanners.swift

- [Sources/Views/AccountBanners.swift:50](../../dcamp-ios/Sources/Views/AccountBanners.swift#L50) — `Button {`
- [Sources/Views/AccountBanners.swift:54](../../dcamp-ios/Sources/Views/AccountBanners.swift#L54) — `Button(T("Not now")) { withAnimation { session.bcBannerDismissed = true } }`

### BookmarksView.swift

- [Sources/Views/BookmarksView.swift:34](../../dcamp-ios/Sources/Views/BookmarksView.swift#L34) — `.refreshable { await store.load(store.all) }`
- [Sources/Views/BookmarksView.swift:47](../../dcamp-ios/Sources/Views/BookmarksView.swift#L47) — `Button {`
- [Sources/Views/BookmarksView.swift:74](../../dcamp-ios/Sources/Views/BookmarksView.swift#L74) — `.refreshable { await store.load(store.recent) }`
- [Sources/Views/BookmarksView.swift:76](../../dcamp-ios/Sources/Views/BookmarksView.swift#L76) — `Button {`
- [Sources/Views/BookmarksView.swift:87](../../dcamp-ios/Sources/Views/BookmarksView.swift#L87) — `.toolbar { ToolbarItem(placement: .topBarTrailing) { Button(T("Done")) { dismiss() } } }`
- [Sources/Views/BookmarksView.swift:105](../../dcamp-ios/Sources/Views/BookmarksView.swift#L105) — `Button { pin.clear() } label: { Image(systemName: "xmark.circle.fill") }`
- [Sources/Views/BookmarksView.swift:111](../../dcamp-ios/Sources/Views/BookmarksView.swift#L111) — `.refreshable { await store.load(store.all) }`
- [Sources/Views/BookmarksView.swift:142](../../dcamp-ios/Sources/Views/BookmarksView.swift#L142) — `Button { onOpen(item) } label: { BookmarkRow(item: item) }`
- [Sources/Views/BookmarksView.swift:145](../../dcamp-ios/Sources/Views/BookmarksView.swift#L145) — `Button {`
- [Sources/Views/BookmarksView.swift:165](../../dcamp-ios/Sources/Views/BookmarksView.swift#L165) — `Button(T("Try again")) { Task { await store.load(list) } }`
- [Sources/Views/BookmarksView.swift:171](../../dcamp-ios/Sources/Views/BookmarksView.swift#L171) — `.alert(T("Couldn’t update bookmark"), isPresented: Binding(`
- [Sources/Views/BookmarksView.swift:173](../../dcamp-ios/Sources/Views/BookmarksView.swift#L173) — `)) { Button(T("OK")) { mutationError = nil } } message: { Text(mutationError ?? "") }`

### Components.swift

- [Sources/Views/Components.swift:86](../../dcamp-ios/Sources/Views/Components.swift#L86) — `content.onTapGesture { if let id = personID, id > 0 { router?.personID = id } }`
- [Sources/Views/Components.swift:154](../../dcamp-ios/Sources/Views/Components.swift#L154) — `Menu { content(anchor) } label: { label() }`
- [Sources/Views/Components.swift:181](../../dcamp-ios/Sources/Views/Components.swift#L181) — `Button(T("OK")) { message.wrappedValue = nil }`

### ComposeView.swift

- [Sources/Views/ComposeView.swift:50](../../dcamp-ios/Sources/Views/ComposeView.swift#L50) — `TextField(T("Subject"), text: $subject)`
- [Sources/Views/ComposeView.swift:56](../../dcamp-ios/Sources/Views/ComposeView.swift#L56) — `Picker(T("Category"), selection: $categoryID) {`
- [Sources/Views/ComposeView.swift:71](../../dcamp-ios/Sources/Views/ComposeView.swift#L71) — `ToolbarItem(placement: .cancellationAction) {`
- [Sources/Views/ComposeView.swift:72](../../dcamp-ios/Sources/Views/ComposeView.swift#L72) — `Button(T("Cancel")) { dismiss() }.tint(Color.dcInkSoft)`
- [Sources/Views/ComposeView.swift:74](../../dcamp-ios/Sources/Views/ComposeView.swift#L74) — `ToolbarItem(placement: .principal) { EmptyView() }`
- [Sources/Views/ComposeView.swift:75](../../dcamp-ios/Sources/Views/ComposeView.swift#L75) — `ToolbarItem(placement: .primaryAction) {`
- [Sources/Views/ComposeView.swift:78](../../dcamp-ios/Sources/Views/ComposeView.swift#L78) — `else { Button(T("Post"), action: post).buttonStyle(.borderedProminent).tint(Color.dcAccent).disabled(!canPost) }`
- [Sources/Views/ComposeView.swift:80](../../dcamp-ios/Sources/Views/ComposeView.swift#L80) — `ToolbarItemGroup(placement: .keyboard) {`
- [Sources/Views/ComposeView.swift:81](../../dcamp-ios/Sources/Views/ComposeView.swift#L81) — `PhotosPicker(selection: $photoItems, maxSelectionCount: 8, matching: .images) {`
- [Sources/Views/ComposeView.swift:87](../../dcamp-ios/Sources/Views/ComposeView.swift#L87) — `.alert(T("Couldn’t post"), isPresented: .constant(error != nil)) {`
- [Sources/Views/ComposeView.swift:88](../../dcamp-ios/Sources/Views/ComposeView.swift#L88) — `Button(T("OK")) { error = nil }`
- [Sources/Views/ComposeView.swift:90](../../dcamp-ios/Sources/Views/ComposeView.swift#L90) — `.alert(T("Upload failed"), isPresented: Binding(get: { model.uploadError != nil }, set: { if !$0 { model.uploadError = nil } })) {`
- [Sources/Views/ComposeView.swift:91](../../dcamp-ios/Sources/Views/ComposeView.swift#L91) — `Button(T("OK")) { model.uploadError = nil }`
- [Sources/Views/ComposeView.swift:287](../../dcamp-ios/Sources/Views/ComposeView.swift#L287) — `Button(T("Use suggested subject")) { onDecision(true) }`
- [Sources/Views/ComposeView.swift:289](../../dcamp-ios/Sources/Views/ComposeView.swift#L289) — `Button(T("Keep mine")) { onDecision(false) }.frame(maxWidth: .infinity)`
- [Sources/Views/ComposeView.swift:318](../../dcamp-ios/Sources/Views/ComposeView.swift#L318) — `Button(T("Let me reconsider")) { onDecision(false) }.frame(maxWidth: .infinity)`
- [Sources/Views/ComposeView.swift:319](../../dcamp-ios/Sources/Views/ComposeView.swift#L319) — `Button(T("Post anyway")) { onDecision(true) }`

### ComposerWebView.swift

- [Sources/Views/ComposerWebView.swift:245](../../dcamp-ios/Sources/Views/ComposerWebView.swift#L245) — `Button(T("Send")) { send() }`
- [Sources/Views/ComposerWebView.swift:258](../../dcamp-ios/Sources/Views/ComposerWebView.swift#L258) — `.alert(T("Upload failed"), isPresented: Binding(get: { model.uploadError != nil }, set: { if !$0 { model.uploadError = nil } })) {`
- [Sources/Views/ComposerWebView.swift:259](../../dcamp-ios/Sources/Views/ComposerWebView.swift#L259) — `Button(T("OK")) { model.uploadError = nil }`
- [Sources/Views/ComposerWebView.swift:311](../../dcamp-ios/Sources/Views/ComposerWebView.swift#L311) — `Button { model.insertMention(id: p.id, name: p.name) } label: {`

### DcampTheme.swift

- [Sources/Views/DcampTheme.swift:86](../../dcamp-ios/Sources/Views/DcampTheme.swift#L86) — `Button(T("Default Font Size")) { scale = 1 }`
- [Sources/Views/DcampTheme.swift:87](../../dcamp-ios/Sources/Views/DcampTheme.swift#L87) — `.keyboardShortcut("0", modifiers: .command)`
- [Sources/Views/DcampTheme.swift:89](../../dcamp-ios/Sources/Views/DcampTheme.swift#L89) — `Button(T("Bigger")) { if let s = MacTextSize.bigger(scale) { scale = s } }`
- [Sources/Views/DcampTheme.swift:90](../../dcamp-ios/Sources/Views/DcampTheme.swift#L90) — `.keyboardShortcut("+", modifiers: .command)`
- [Sources/Views/DcampTheme.swift:92](../../dcamp-ios/Sources/Views/DcampTheme.swift#L92) — `Button(T("Smaller")) { if let s = MacTextSize.smaller(scale) { scale = s } }`
- [Sources/Views/DcampTheme.swift:93](../../dcamp-ios/Sources/Views/DcampTheme.swift#L93) — `.keyboardShortcut("-", modifiers: .command)`
- [Sources/Views/DcampTheme.swift:370](../../dcamp-ios/Sources/Views/DcampTheme.swift#L370) — `.onTapGesture { if tappable, let id = person?.id { router.personID = id } }`
- [Sources/Views/DcampTheme.swift:420](../../dcamp-ios/Sources/Views/DcampTheme.swift#L420) — `Button(action: action) {`

### FilterSheet.swift

- [Sources/Views/FilterSheet.swift:34](../../dcamp-ios/Sources/Views/FilterSheet.swift#L34) — `Button { filter.clear(); onApply(); dismiss() } label: {`
- [Sources/Views/FilterSheet.swift:46](../../dcamp-ios/Sources/Views/FilterSheet.swift#L46) — `.toolbar { ToolbarItem(placement: .confirmationAction) { Button(T("Done")) { dismiss() } } }`
- [Sources/Views/FilterSheet.swift:55](../../dcamp-ios/Sources/Views/FilterSheet.swift#L55) — `Toggle("", isOn: Binding(`
- [Sources/Views/FilterSheet.swift:87](../../dcamp-ios/Sources/Views/FilterSheet.swift#L87) — `TextField(T("Search countries…"), text: $query)`
- [Sources/Views/FilterSheet.swift:93](../../dcamp-ios/Sources/Views/FilterSheet.swift#L93) — `Button {`
- [Sources/Views/FilterSheet.swift:132](../../dcamp-ios/Sources/Views/FilterSheet.swift#L132) — `Button {`
- [Sources/Views/FilterSheet.swift:138](../../dcamp-ios/Sources/Views/FilterSheet.swift#L138) — `Button {`
- [Sources/Views/FilterSheet.swift:145](../../dcamp-ios/Sources/Views/FilterSheet.swift#L145) — `TextField(T("Name this filter…"), text: $saveName).textFieldStyle(.roundedBorder)`
- [Sources/Views/FilterSheet.swift:146](../../dcamp-ios/Sources/Views/FilterSheet.swift#L146) — `Button(T("Save")) {`

### FindForumsView.swift

- [Sources/Views/FindForumsView.swift:46](../../dcamp-ios/Sources/Views/FindForumsView.swift#L46) — `Button(b.isJoined ? T("Leave") : T("Join")) { toggle(b, kind: kind) }`

### HelpView.swift

- [Sources/Views/HelpView.swift:35](../../dcamp-ios/Sources/Views/HelpView.swift#L35) — `.toolbar { ToolbarItem(placement: .topBarTrailing) { Button(T("Done")) { dismiss() } } }`

### HomeView.swift

- [Sources/Views/HomeView.swift:118](../../dcamp-ios/Sources/Views/HomeView.swift#L118) — `Button(T("Done")) { withAnimation { editing = false; dragging = nil } }`
- [Sources/Views/HomeView.swift:128](../../dcamp-ios/Sources/Views/HomeView.swift#L128) — `Button { showEmailSummaries = true } label: {`
- [Sources/Views/HomeView.swift:152](../../dcamp-ios/Sources/Views/HomeView.swift#L152) — `Button { withAnimation { showHidden.toggle() } } label: {`
- [Sources/Views/HomeView.swift:164](../../dcamp-ios/Sources/Views/HomeView.swift#L164) — `Button(T("Reset home layout")) { confirmReset = true }`
- [Sources/Views/HomeView.swift:178](../../dcamp-ios/Sources/Views/HomeView.swift#L178) — `.confirmationDialog(T("Reset home layout"), isPresented: $confirmReset, titleVisibility: .visible) {`
- [Sources/Views/HomeView.swift:179](../../dcamp-ios/Sources/Views/HomeView.swift#L179) — `Button(T("Reset home layout"), role: .destructive) { withAnimation { layout.reset(); editing = false } }`
- [Sources/Views/HomeView.swift:180](../../dcamp-ios/Sources/Views/HomeView.swift#L180) — `Button(T("Cancel"), role: .cancel) {}`
- [Sources/Views/HomeView.swift:194](../../dcamp-ios/Sources/Views/HomeView.swift#L194) — `.refreshable { dmUnread = await api.dmUnread(); await loadChatStat(); await session.refresh(); await refreshNew() }`
- [Sources/Views/HomeView.swift:201](../../dcamp-ios/Sources/Views/HomeView.swift#L201) — `.toolbar { ToolbarItem(placement: .confirmationAction) { Button(T("Done")) { showEmailSummaries = false } } }`
- [Sources/Views/HomeView.swift:210](../../dcamp-ios/Sources/Views/HomeView.swift#L210) — `Button { withAnimation { newExpanded.toggle() } } label: {`
- [Sources/Views/HomeView.swift:313](../../dcamp-ios/Sources/Views/HomeView.swift#L313) — `.onTapGesture { if !editing { onOpen() } }`
- [Sources/Views/HomeView.swift:314](../../dcamp-ios/Sources/Views/HomeView.swift#L314) — `.onLongPressGesture(minimumDuration: 0.45) { if !editing { onBeginEditing() } }`
- [Sources/Views/HomeView.swift:316](../../dcamp-ios/Sources/Views/HomeView.swift#L316) — `.accessibilityAction(named: T("Edit home")) { onBeginEditing() }`
- [Sources/Views/HomeView.swift:320](../../dcamp-ios/Sources/Views/HomeView.swift#L320) — `Button { if isHidden { onUnhide() } else { askRemove = true } } label: {`
- [Sources/Views/HomeView.swift:333](../../dcamp-ios/Sources/Views/HomeView.swift#L333) — `.confirmationDialog(T("Remove this card from your home page?"), isPresented: $askRemove, titleVisibility: .visible) {`
- [Sources/Views/HomeView.swift:334](../../dcamp-ios/Sources/Views/HomeView.swift#L334) — `Button(T("Hide")) { onHide() }`
- [Sources/Views/HomeView.swift:335](../../dcamp-ios/Sources/Views/HomeView.swift#L335) — `Button(T("Remove permanently"), role: .destructive) { onRemove() }`
- [Sources/Views/HomeView.swift:336](../../dcamp-ios/Sources/Views/HomeView.swift#L336) — `Button(T("Cancel"), role: .cancel) {}`
- [Sources/Views/HomeView.swift:406](../../dcamp-ios/Sources/Views/HomeView.swift#L406) — `Menu {`
- [Sources/Views/HomeView.swift:407](../../dcamp-ios/Sources/Views/HomeView.swift#L407) — `Button { onMarkRead() } label: { Label(T("Mark all read"), systemImage: "checkmark.circle") }`

### LoginView.swift

- [Sources/Views/LoginView.swift:34](../../dcamp-ios/Sources/Views/LoginView.swift#L34) — `Button {`

### MainView.swift

- [Sources/Views/MainView.swift:93](../../dcamp-ios/Sources/Views/MainView.swift#L93) — `.alert(T("Couldn't mark as read"), isPresented: Binding(get: { newStore.actionError != nil },`
- [Sources/Views/MainView.swift:95](../../dcamp-ios/Sources/Views/MainView.swift#L95) — `Button(T("OK"), role: .cancel) {}`
- [Sources/Views/MainView.swift:100](../../dcamp-ios/Sources/Views/MainView.swift#L100) — `.sheet(item: rootPresenter.binding(fullScreen: false), onDismiss: { rootPresenter.didDismiss() }) { $0.content }`
- [Sources/Views/MainView.swift:101](../../dcamp-ios/Sources/Views/MainView.swift#L101) — `.fullScreenCover(item: rootPresenter.binding(fullScreen: true), onDismiss: { rootPresenter.didDismiss() }) { $0.content }`
- [Sources/Views/MainView.swift:140](../../dcamp-ios/Sources/Views/MainView.swift#L140) — `if dest != .search { ToolbarItem(placement: .topBarTrailing) { searchButton } }`
- [Sources/Views/MainView.swift:141](../../dcamp-ios/Sources/Views/MainView.swift#L141) — `ToolbarItem(placement: .topBarTrailing) { bookmarksButton }`
- [Sources/Views/MainView.swift:187](../../dcamp-ios/Sources/Views/MainView.swift#L187) — `Button(action: openSearch) {`
- [Sources/Views/MainView.swift:195](../../dcamp-ios/Sources/Views/MainView.swift#L195) — `Button { showBookmarks = true } label: {`
- [Sources/Views/MainView.swift:345](../../dcamp-ios/Sources/Views/MainView.swift#L345) — `.confirmationDialog(T("Mark everything as read?"), isPresented: $confirmMarkAll, titleVisibility: .visible) {`
- [Sources/Views/MainView.swift:346](../../dcamp-ios/Sources/Views/MainView.swift#L346) — `Button(T("Mark all read")) {`
- [Sources/Views/MainView.swift:364](../../dcamp-ios/Sources/Views/MainView.swift#L364) — `Button(T("Cancel"), role: .cancel) {}`
- [Sources/Views/MainView.swift:368](../../dcamp-ios/Sources/Views/MainView.swift#L368) — `.alert(T("Couldn't mark New as read"), isPresented: Binding(get: { markAllError != nil },`
- [Sources/Views/MainView.swift:370](../../dcamp-ios/Sources/Views/MainView.swift#L370) — `Button(T("OK"), role: .cancel) {}`
- [Sources/Views/MainView.swift:393](../../dcamp-ios/Sources/Views/MainView.swift#L393) — `Button(action: openSearch) {`
- [Sources/Views/MainView.swift:401](../../dcamp-ios/Sources/Views/MainView.swift#L401) — `Button { showHelp = true } label: {`
- [Sources/Views/MainView.swift:409](../../dcamp-ios/Sources/Views/MainView.swift#L409) — `Button { showBookmarks = true } label: {`
- [Sources/Views/MainView.swift:418](../../dcamp-ios/Sources/Views/MainView.swift#L418) — `Menu {`
- [Sources/Views/MainView.swift:419](../../dcamp-ios/Sources/Views/MainView.swift#L419) — `Button { showAccount = true } label: { Label(T("My settings"), systemImage: "gearshape") }`
- [Sources/Views/MainView.swift:421](../../dcamp-ios/Sources/Views/MainView.swift#L421) — `Button { confirmMarkAll = true } label: { Label(T("Mark all read"), systemImage: "checkmark") }`
- [Sources/Views/MainView.swift:458](../../dcamp-ios/Sources/Views/MainView.swift#L458) — `Button { home.goHome() } label: {`
- [Sources/Views/MainView.swift:476](../../dcamp-ios/Sources/Views/MainView.swift#L476) — `Button { dismiss() } label: {`
- [Sources/Views/MainView.swift:490](../../dcamp-ios/Sources/Views/MainView.swift#L490) — `ToolbarItem(placement: .topBarLeading) { DCHomeButton() }`
- [Sources/Views/MainView.swift:491](../../dcamp-ios/Sources/Views/MainView.swift#L491) — `ToolbarItem(placement: .topBarLeading) { DCBackButton() }`
- [Sources/Views/MainView.swift:595](../../dcamp-ios/Sources/Views/MainView.swift#L595) — `Button(action: onTap) {`
- [Sources/Views/MainView.swift:635](../../dcamp-ios/Sources/Views/MainView.swift#L635) — `Button(role: .destructive) { Task { await session.logout(); dismiss() } } label: {`
- [Sources/Views/MainView.swift:641](../../dcamp-ios/Sources/Views/MainView.swift#L641) — `.toolbar { ToolbarItem(placement: .topBarTrailing) { Button(T("Done")) { dismiss() } } }`

### MessagingViews.swift

- [Sources/Views/MessagingViews.swift:25](../../dcamp-ios/Sources/Views/MessagingViews.swift#L25) — `TextField(placeholder, text: $text, axis: .vertical)`
- [Sources/Views/MessagingViews.swift:31](../../dcamp-ios/Sources/Views/MessagingViews.swift#L31) — `Button(action: onSend) {`
- [Sources/Views/MessagingViews.swift:257](../../dcamp-ios/Sources/Views/MessagingViews.swift#L257) — `Menu {`
- [Sources/Views/MessagingViews.swift:258](../../dcamp-ios/Sources/Views/MessagingViews.swift#L258) — `Button { editingLine = line } label: { Label(T("Edit"), systemImage: "pencil") }`
- [Sources/Views/MessagingViews.swift:259](../../dcamp-ios/Sources/Views/MessagingViews.swift#L259) — `Button(role: .destructive) { deleteLine(line.id) } label: { Label(T("Delete"), systemImage: "trash") }`
- [Sources/Views/MessagingViews.swift:271](../../dcamp-ios/Sources/Views/MessagingViews.swift#L271) — `.contextMenu {`
- [Sources/Views/MessagingViews.swift:273](../../dcamp-ios/Sources/Views/MessagingViews.swift#L273) — `Button { quote(line) } label: { Label(T("Quote & reply"), systemImage: "quote.opening") }`
- [Sources/Views/MessagingViews.swift:275](../../dcamp-ios/Sources/Views/MessagingViews.swift#L275) — `Button { copyChatLink(line.id) } label: { Label(T("Link to this"), systemImage: "link") }`
- [Sources/Views/MessagingViews.swift:322](../../dcamp-ios/Sources/Views/MessagingViews.swift#L322) — `.alert(T("Couldn’t send"), isPresented: Binding(get: { store.sendError != nil }, set: { if !$0 { store.sendError = nil } })) {`
- [Sources/Views/MessagingViews.swift:323](../../dcamp-ios/Sources/Views/MessagingViews.swift#L323) — `Button(T("OK")) { store.sendError = nil }`
- [Sources/Views/MessagingViews.swift:429](../../dcamp-ios/Sources/Views/MessagingViews.swift#L429) — `Button { confirmMarkAll = true } label: {`
- [Sources/Views/MessagingViews.swift:435](../../dcamp-ios/Sources/Views/MessagingViews.swift#L435) — `Button { composing = true } label: { Image(systemName: "square.and.pencil") }`
- [Sources/Views/MessagingViews.swift:449](../../dcamp-ios/Sources/Views/MessagingViews.swift#L449) — `.confirmationDialog(T("Mark all your direct messages as read?"), isPresented: $confirmMarkAll, titleVisibility: .visible) {`
- [Sources/Views/MessagingViews.swift:450](../../dcamp-ios/Sources/Views/MessagingViews.swift#L450) — `Button(T("Mark all read")) {`
- [Sources/Views/MessagingViews.swift:454](../../dcamp-ios/Sources/Views/MessagingViews.swift#L454) — `Button(T("Cancel"), role: .cancel) {}`
- [Sources/Views/MessagingViews.swift:471](../../dcamp-ios/Sources/Views/MessagingViews.swift#L471) — `Button { open(c.id) } label: {`
- [Sources/Views/MessagingViews.swift:476](../../dcamp-ios/Sources/Views/MessagingViews.swift#L476) — `.contextMenu {`
- [Sources/Views/MessagingViews.swift:477](../../dcamp-ios/Sources/Views/MessagingViews.swift#L477) — `Button(role: .destructive) {`
- [Sources/Views/MessagingViews.swift:499](../../dcamp-ios/Sources/Views/MessagingViews.swift#L499) — `.refreshable { await reload() }`
- [Sources/Views/MessagingViews.swift:506](../../dcamp-ios/Sources/Views/MessagingViews.swift#L506) — `TextField(T("Filter by name"), text: $query)`
- [Sources/Views/MessagingViews.swift:512](../../dcamp-ios/Sources/Views/MessagingViews.swift#L512) — `Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.dcMuted) }`
- [Sources/Views/MessagingViews.swift:784](../../dcamp-ios/Sources/Views/MessagingViews.swift#L784) — `Button { Task { await store.loadOlder() } } label: {`
- [Sources/Views/MessagingViews.swift:792](../../dcamp-ios/Sources/Views/MessagingViews.swift#L792) — `.contextMenu {`
- [Sources/Views/MessagingViews.swift:794](../../dcamp-ios/Sources/Views/MessagingViews.swift#L794) — `Button { quote(m) } label: { Label(T("Quote & reply"), systemImage: "quote.opening") }`
- [Sources/Views/MessagingViews.swift:904](../../dcamp-ios/Sources/Views/MessagingViews.swift#L904) — `.alert(T("Couldn’t load conversation"), isPresented: Binding(get: { store.loadError != nil }, set: { if !$0 { store.loadError = nil } })) {`
- [Sources/Views/MessagingViews.swift:905](../../dcamp-ios/Sources/Views/MessagingViews.swift#L905) — `Button(T("Try again")) { store.loadError = nil; Task { await store.start(convoID: convoID) } }`
- [Sources/Views/MessagingViews.swift:906](../../dcamp-ios/Sources/Views/MessagingViews.swift#L906) — `Button(T("OK"), role: .cancel) { store.loadError = nil }`
- [Sources/Views/MessagingViews.swift:924](../../dcamp-ios/Sources/Views/MessagingViews.swift#L924) — `.alert(T("Couldn’t send"), isPresented: Binding(get: { store.sendError != nil }, set: { if !$0 { store.sendError = nil } })) {`
- [Sources/Views/MessagingViews.swift:925](../../dcamp-ios/Sources/Views/MessagingViews.swift#L925) — `Button(T("OK")) { store.sendError = nil }`
- [Sources/Views/MessagingViews.swift:928](../../dcamp-ios/Sources/Views/MessagingViews.swift#L928) — `if session.canPost { ToolbarItem(placement: .topBarTrailing) {`
- [Sources/Views/MessagingViews.swift:929](../../dcamp-ios/Sources/Views/MessagingViews.swift#L929) — `Menu {`
- [Sources/Views/MessagingViews.swift:932](../../dcamp-ios/Sources/Views/MessagingViews.swift#L932) — `Button { showInvite = true } label: { Label(T("Invite"), systemImage: "person.badge.plus") }`
- [Sources/Views/MessagingViews.swift:935](../../dcamp-ios/Sources/Views/MessagingViews.swift#L935) — `Menu(T("Remove")) {`
- [Sources/Views/MessagingViews.swift:937](../../dcamp-ios/Sources/Views/MessagingViews.swift#L937) — `Button(p.name) { removing = p }`
- [Sources/Views/MessagingViews.swift:948](../../dcamp-ios/Sources/Views/MessagingViews.swift#L948) — `.confirmationDialog(removing.map { T("Remove") + " " + $0.name + "?" } ?? "",`
- [Sources/Views/MessagingViews.swift:951](../../dcamp-ios/Sources/Views/MessagingViews.swift#L951) — `Button(T("Remove"), role: .destructive) {`
- [Sources/Views/MessagingViews.swift:957](../../dcamp-ios/Sources/Views/MessagingViews.swift#L957) — `Button(T("Cancel"), role: .cancel) {}`
- [Sources/Views/MessagingViews.swift:1110](../../dcamp-ios/Sources/Views/MessagingViews.swift#L1110) — `.onTapGesture { selected.removeAll { $0.id == r.id } }`
- [Sources/Views/MessagingViews.swift:1117](../../dcamp-ios/Sources/Views/MessagingViews.swift#L1117) — `Button { toggle(r) } label: {`
- [Sources/Views/MessagingViews.swift:1143](../../dcamp-ios/Sources/Views/MessagingViews.swift#L1143) — `Stepper(value: $days, in: 0...3650) {`
- [Sources/Views/MessagingViews.swift:1156](../../dcamp-ios/Sources/Views/MessagingViews.swift#L1156) — `Button { start() } label: {`
- [Sources/Views/MessagingViews.swift:1165](../../dcamp-ios/Sources/Views/MessagingViews.swift#L1165) — `.searchable(text: $query, prompt: Text(T("Search owners or people by name / email…")))`
- [Sources/Views/MessagingViews.swift:1170](../../dcamp-ios/Sources/Views/MessagingViews.swift#L1170) — `ToolbarItem(placement: .cancellationAction) { Button(T("Cancel")) { dismiss() } }`
- [Sources/Views/MessagingViews.swift:1172](../../dcamp-ios/Sources/Views/MessagingViews.swift#L1172) — `.alert(T("Something went wrong"), isPresented: .constant(error != nil)) {`
- [Sources/Views/MessagingViews.swift:1173](../../dcamp-ios/Sources/Views/MessagingViews.swift#L1173) — `Button(T("OK")) { error = nil }`

### NewForYouView.swift

- [Sources/Views/NewForYouView.swift:74](../../dcamp-ios/Sources/Views/NewForYouView.swift#L74) — `ToolbarItem(placement: .topBarTrailing) {`
- [Sources/Views/NewForYouView.swift:75](../../dcamp-ios/Sources/Views/NewForYouView.swift#L75) — `Button("Undo") { UIApplication.shared.sendAction(#selector(UndoResponderView.undo(_:)), to: nil, from: nil, for: nil) }`
- [Sources/Views/NewForYouView.swift:110](../../dcamp-ios/Sources/Views/NewForYouView.swift#L110) — `Button { Task { await store.markAll() } } label: {`
- [Sources/Views/NewForYouView.swift:131](../../dcamp-ios/Sources/Views/NewForYouView.swift#L131) — `Button(T("Try again")) { Task { await store.load() } }`
- [Sources/Views/NewForYouView.swift:159](../../dcamp-ios/Sources/Views/NewForYouView.swift#L159) — `Button { Task { await store.load() } } label: {`
- [Sources/Views/NewForYouView.swift:169](../../dcamp-ios/Sources/Views/NewForYouView.swift#L169) — `Button { open(item) } label: { NewForYouRow(entry: item) }`
- [Sources/Views/NewForYouView.swift:173](../../dcamp-ios/Sources/Views/NewForYouView.swift#L173) — `.swipeActions(edge: .trailing, allowsFullSwipe: true) {`
- [Sources/Views/NewForYouView.swift:174](../../dcamp-ios/Sources/Views/NewForYouView.swift#L174) — `Button { mark(item) } label: { Label(T("Mark read"), systemImage: "checkmark") }`
- [Sources/Views/NewForYouView.swift:177](../../dcamp-ios/Sources/Views/NewForYouView.swift#L177) — `.contextMenu {`
- [Sources/Views/NewForYouView.swift:178](../../dcamp-ios/Sources/Views/NewForYouView.swift#L178) — `Button { mark(item) } label: { Label(T("Mark read"), systemImage: "checkmark") }`
- [Sources/Views/NewForYouView.swift:182](../../dcamp-ios/Sources/Views/NewForYouView.swift#L182) — `Button { Task { await store.loadMore() } } label: {`
- [Sources/Views/NewForYouView.swift:192](../../dcamp-ios/Sources/Views/NewForYouView.swift#L192) — `.refreshable { await store.load() }`
- [Sources/Views/NewForYouView.swift:207](../../dcamp-ios/Sources/Views/NewForYouView.swift#L207) — `Button {`
- [Sources/Views/NewForYouView.swift:371](../../dcamp-ios/Sources/Views/NewForYouView.swift#L371) — `Button { Task { await store.markAll() } } label: {`
- [Sources/Views/NewForYouView.swift:383](../../dcamp-ios/Sources/Views/NewForYouView.swift#L383) — `Button { pin.clear() } label: {`
- [Sources/Views/NewForYouView.swift:425](../../dcamp-ios/Sources/Views/NewForYouView.swift#L425) — `Button(T("Try again")) { Task { await store.load() } }`
- [Sources/Views/NewForYouView.swift:437](../../dcamp-ios/Sources/Views/NewForYouView.swift#L437) — `Button { Task { await store.load() } } label: {`
- [Sources/Views/NewForYouView.swift:446](../../dcamp-ios/Sources/Views/NewForYouView.swift#L446) — `Button { store.keep(item); onOpen(item) } label: { NewForYouRow(entry: item) }`
- [Sources/Views/NewForYouView.swift:454](../../dcamp-ios/Sources/Views/NewForYouView.swift#L454) — `.swipeActions(edge: .trailing, allowsFullSwipe: true) {`
- [Sources/Views/NewForYouView.swift:455](../../dcamp-ios/Sources/Views/NewForYouView.swift#L455) — `Button { markNow(item) } label: { Label(T("Mark read"), systemImage: "checkmark") }`
- [Sources/Views/NewForYouView.swift:458](../../dcamp-ios/Sources/Views/NewForYouView.swift#L458) — `.contextMenu {`
- [Sources/Views/NewForYouView.swift:459](../../dcamp-ios/Sources/Views/NewForYouView.swift#L459) — `Button { markNow(item) } label: { Label(T("Mark read"), systemImage: "checkmark") }`
- [Sources/Views/NewForYouView.swift:463](../../dcamp-ios/Sources/Views/NewForYouView.swift#L463) — `Button { Task { await store.loadMore() } } label: {`
- [Sources/Views/NewForYouView.swift:472](../../dcamp-ios/Sources/Views/NewForYouView.swift#L472) — `.refreshable { await store.load() }`
- [Sources/Views/NewForYouView.swift:491](../../dcamp-ios/Sources/Views/NewForYouView.swift#L491) — `Button(action: action) {`
- [Sources/Views/NewForYouView.swift:526](../../dcamp-ios/Sources/Views/NewForYouView.swift#L526) — `Button(action: onDock) { Label(T("Show in sidebar"), systemImage: "sidebar.left") }`
- [Sources/Views/NewForYouView.swift:531](../../dcamp-ios/Sources/Views/NewForYouView.swift#L531) — `Button { Task { await store.markAll() } } label: { Label(T("Mark all read"), systemImage: "checkmark") }`
- [Sources/Views/NewForYouView.swift:555](../../dcamp-ios/Sources/Views/NewForYouView.swift#L555) — `Button(T("Try again")) { Task { await store.load() } }`
- [Sources/Views/NewForYouView.swift:567](../../dcamp-ios/Sources/Views/NewForYouView.swift#L567) — `Button { Task { await store.load() } } label: {`
- [Sources/Views/NewForYouView.swift:577](../../dcamp-ios/Sources/Views/NewForYouView.swift#L577) — `Button { onOpen(item) } label: {`
- [Sources/Views/NewForYouView.swift:584](../../dcamp-ios/Sources/Views/NewForYouView.swift#L584) — `.contextMenu {`
- [Sources/Views/NewForYouView.swift:585](../../dcamp-ios/Sources/Views/NewForYouView.swift#L585) — `Button { markNow(item) } label: { Label(T("Mark read"), systemImage: "checkmark") }`
- [Sources/Views/NewForYouView.swift:590](../../dcamp-ios/Sources/Views/NewForYouView.swift#L590) — `Button { Task { await store.loadMore() } } label: {`

### NotificationsView.swift

- [Sources/Views/NotificationsView.swift:56](../../dcamp-ios/Sources/Views/NotificationsView.swift#L56) — `Button(T("Try again")) { Task { await store.loadFeed() } }.disabled(store.loadingFeed)`
- [Sources/Views/NotificationsView.swift:74](../../dcamp-ios/Sources/Views/NotificationsView.swift#L74) — `Button { Task { await store.loadFeed() } } label: {`
- [Sources/Views/NotificationsView.swift:91](../../dcamp-ios/Sources/Views/NotificationsView.swift#L91) — `Button { open(item) } label: { ActivityRow(item: item) }`
- [Sources/Views/NotificationsView.swift:95](../../dcamp-ios/Sources/Views/NotificationsView.swift#L95) — `Button {`
- [Sources/Views/NotificationsView.swift:104](../../dcamp-ios/Sources/Views/NotificationsView.swift#L104) — `.refreshable { await store.loadFeed() }`
- [Sources/Views/NotificationsView.swift:112](../../dcamp-ios/Sources/Views/NotificationsView.swift#L112) — `Button { withAnimation { showAll = true } } label: {`
- [Sources/Views/NotificationsView.swift:127](../../dcamp-ios/Sources/Views/NotificationsView.swift#L127) — `ToolbarItem(placement: .topBarLeading) {`
- [Sources/Views/NotificationsView.swift:129](../../dcamp-ios/Sources/Views/NotificationsView.swift#L129) — `Button(T("Mark all read")) { Task { await store.markAllRead() } }`
- [Sources/Views/NotificationsView.swift:132](../../dcamp-ios/Sources/Views/NotificationsView.swift#L132) — `ToolbarItem(placement: .topBarTrailing) {`
- [Sources/Views/NotificationsView.swift:134](../../dcamp-ios/Sources/Views/NotificationsView.swift#L134) — `Button { dismiss() } label: {`
- [Sources/Views/NotificationsView.swift:273](../../dcamp-ios/Sources/Views/NotificationsView.swift#L273) — `Button(action: action) {`

### PersonActivityViews.swift

- [Sources/Views/PersonActivityViews.swift:73](../../dcamp-ios/Sources/Views/PersonActivityViews.swift#L73) — `Button { onOpen(r) } label: { PersonActivityRowView(row: r) }.buttonStyle(.plain)`

### PersonCardView.swift

- [Sources/Views/PersonCardView.swift:26](../../dcamp-ios/Sources/Views/PersonCardView.swift#L26) — `Button { open(r) } label: { PersonActivityRowView(row: r) }`
- [Sources/Views/PersonCardView.swift:30](../../dcamp-ios/Sources/Views/PersonCardView.swift#L30) — `NavigationLink(T("See all activity")) {`
- [Sources/Views/PersonCardView.swift:40](../../dcamp-ios/Sources/Views/PersonCardView.swift#L40) — `Button { openWeb(shot.url) } label: { ShotRow(shot: shot) }`
- [Sources/Views/PersonCardView.swift:48](../../dcamp-ios/Sources/Views/PersonCardView.swift#L48) — `Button { openWeb(c.url) } label: { CocktailRow(cocktail: c) }`
- [Sources/Views/PersonCardView.swift:52](../../dcamp-ios/Sources/Views/PersonCardView.swift#L52) — `Button(T("More") + " →") { openWeb(more) }`
- [Sources/Views/PersonCardView.swift:78](../../dcamp-ios/Sources/Views/PersonCardView.swift#L78) — `.toolbar { ToolbarItem(placement: .topBarTrailing) { Button(T("Done")) { dismiss() } } }`
- [Sources/Views/PersonCardView.swift:103](../../dcamp-ios/Sources/Views/PersonCardView.swift#L103) — `Button {`
- [Sources/Views/PersonCardView.swift:117](../../dcamp-ios/Sources/Views/PersonCardView.swift#L117) — `Button { toggleMute(card) } label: {`
- [Sources/Views/PersonCardView.swift:122](../../dcamp-ios/Sources/Views/PersonCardView.swift#L122) — `Button(role: .destructive) { reporting = true } label: { Label(T("Report"), systemImage: "flag") }`
- [Sources/Views/PersonCardView.swift:123](../../dcamp-ios/Sources/Views/PersonCardView.swift#L123) — `.alert(T("Report this person"), isPresented: $reporting) {`
- [Sources/Views/PersonCardView.swift:124](../../dcamp-ios/Sources/Views/PersonCardView.swift#L124) — `TextField(T("Why are you reporting this person?"), text: $reportReason)`
- [Sources/Views/PersonCardView.swift:125](../../dcamp-ios/Sources/Views/PersonCardView.swift#L125) — `Button(T("Submit report"), role: .destructive) { report(card) }`
- [Sources/Views/PersonCardView.swift:127](../../dcamp-ios/Sources/Views/PersonCardView.swift#L127) — `Button(T("Cancel"), role: .cancel) { reportReason = "" }`

### Reactions.swift

- [Sources/Views/Reactions.swift:20](../../dcamp-ios/Sources/Views/Reactions.swift#L20) — `Button { toggle(b.content) } label: {`
- [Sources/Views/Reactions.swift:37](../../dcamp-ios/Sources/Views/Reactions.swift#L37) — `Button { picking = true } label: {`
- [Sources/Views/Reactions.swift:61](../../dcamp-ios/Sources/Views/Reactions.swift#L61) — `content.popover(isPresented: $isPresented, arrowEdge: nil) { picker }`
- [Sources/Views/Reactions.swift:63](../../dcamp-ios/Sources/Views/Reactions.swift#L63) — `content.popover(isPresented: $isPresented) { picker }`
- [Sources/Views/Reactions.swift:120](../../dcamp-ios/Sources/Views/Reactions.swift#L120) — `TextField(T("Search emoji"), text: $query).textFieldStyle(.plain).dcFont(size: 15)`
- [Sources/Views/Reactions.swift:150](../../dcamp-ios/Sources/Views/Reactions.swift#L150) — `Button { onPick(e) } label: {`

### ReactionsView.swift

- [Sources/Views/ReactionsView.swift:30](../../dcamp-ios/Sources/Views/ReactionsView.swift#L30) — `Button(T("Try again")) { Task { await load() } }`
- [Sources/Views/ReactionsView.swift:37](../../dcamp-ios/Sources/Views/ReactionsView.swift#L37) — `Button { if let r = g.route, !r.isEmpty { onOpen(r) } } label: { card(g) }`
- [Sources/Views/ReactionsView.swift:49](../../dcamp-ios/Sources/Views/ReactionsView.swift#L49) — `.refreshable { await load() }`

### RootSheet.swift

- [Sources/Views/RootSheet.swift:116](../../dcamp-ios/Sources/Views/RootSheet.swift#L116) — `view.fullScreenCover(isPresented: $isPresented, onDismiss: onDismiss) { content() }`
- [Sources/Views/RootSheet.swift:118](../../dcamp-ios/Sources/Views/RootSheet.swift#L118) — `view.sheet(isPresented: $isPresented, onDismiss: onDismiss) { content() }`
- [Sources/Views/RootSheet.swift:143](../../dcamp-ios/Sources/Views/RootSheet.swift#L143) — `view.sheet(item: $item, onDismiss: onDismiss) { content($0) }`

### SearchView.swift

- [Sources/Views/SearchView.swift:80](../../dcamp-ios/Sources/Views/SearchView.swift#L80) — `Button { router.personID = person.id } label: {`
- [Sources/Views/SearchView.swift:95](../../dcamp-ios/Sources/Views/SearchView.swift#L95) — `Button { showAllPeople = true } label: {`
- [Sources/Views/SearchView.swift:105](../../dcamp-ios/Sources/Views/SearchView.swift#L105) — `Button { open(hit) } label: { SearchHitRow(hit: hit, terms: queryTerms) }`
- [Sources/Views/SearchView.swift:112](../../dcamp-ios/Sources/Views/SearchView.swift#L112) — `.searchable(text: $query, isPresented: $searchActive, prompt: Text(T("Search dcamp")))`
- [Sources/Views/SearchView.swift:126](../../dcamp-ios/Sources/Views/SearchView.swift#L126) — `ToolbarItem(placement: .topBarTrailing) {`
- [Sources/Views/SearchView.swift:127](../../dcamp-ios/Sources/Views/SearchView.swift#L127) — `Button { showHelp = true } label: { Image(systemName: "info.circle") }`
- [Sources/Views/SearchView.swift:131](../../dcamp-ios/Sources/Views/SearchView.swift#L131) — `.alert(T("Couldn’t open"), isPresented: Binding(get: { openError != nil }, set: { if !$0 { openError = nil } })) {`
- [Sources/Views/SearchView.swift:132](../../dcamp-ios/Sources/Views/SearchView.swift#L132) — `Button(T("OK")) { openError = nil }`
- [Sources/Views/SearchView.swift:157](../../dcamp-ios/Sources/Views/SearchView.swift#L157) — `Button { askDerek() } label: {`
- [Sources/Views/SearchView.swift:215](../../dcamp-ios/Sources/Views/SearchView.swift#L215) — `Menu {`
- [Sources/Views/SearchView.swift:216](../../dcamp-ios/Sources/Views/SearchView.swift#L216) — `Picker(T("Within"), selection: $years) {`
- [Sources/Views/SearchView.swift:222](../../dcamp-ios/Sources/Views/SearchView.swift#L222) — `Menu {`
- [Sources/Views/SearchView.swift:223](../../dcamp-ios/Sources/Views/SearchView.swift#L223) — `Picker(T("Sort"), selection: $sortNewest) {`
- [Sources/Views/SearchView.swift:242](../../dcamp-ios/Sources/Views/SearchView.swift#L242) — `Toggle(isOn: $expertsOnly) { Text(T("Experts only")).dcFont(size: 13, weight: .semibold) }`
- [Sources/Views/SearchView.swift:435](../../dcamp-ios/Sources/Views/SearchView.swift#L435) — `.toolbar { ToolbarItem(placement: .topBarTrailing) { Button(T("Done")) { dismiss() } } }`

### SettingsView.swift

- [Sources/Views/SettingsView.swift:64](../../dcamp-ios/Sources/Views/SettingsView.swift#L64) — `.toolbar { ToolbarItem(placement: .topBarTrailing) { Button(T("Done")) { dismiss() } } }`
- [Sources/Views/SettingsView.swift:66](../../dcamp-ios/Sources/Views/SettingsView.swift#L66) — `.confirmationDialog(T("Close your account?"), isPresented: $showClose, titleVisibility: .visible) {`
- [Sources/Views/SettingsView.swift:67](../../dcamp-ios/Sources/Views/SettingsView.swift#L67) — `Button(T("Close account"), role: .destructive) { Task { await api.accountClose(); await session.logout(); dismiss() } }`
- [Sources/Views/SettingsView.swift:68](../../dcamp-ios/Sources/Views/SettingsView.swift#L68) — `Button(T("Cancel"), role: .cancel) {}`
- [Sources/Views/SettingsView.swift:70](../../dcamp-ios/Sources/Views/SettingsView.swift#L70) — `.alert(T("Couldn’t update your photo"), isPresented: Binding(get: { avatarError != nil }, set: { if !$0 { avatarError = nil } })) {`
- [Sources/Views/SettingsView.swift:71](../../dcamp-ios/Sources/Views/SettingsView.swift#L71) — `Button(T("OK")) { avatarError = nil }`
- [Sources/Views/SettingsView.swift:73](../../dcamp-ios/Sources/Views/SettingsView.swift#L73) — `.alert(T("Couldn’t unmute"), isPresented: Binding(get: { unmuteError != nil }, set: { if !$0 { unmuteError = nil } })) {`
- [Sources/Views/SettingsView.swift:74](../../dcamp-ios/Sources/Views/SettingsView.swift#L74) — `Button(T("OK")) { unmuteError = nil }`
- [Sources/Views/SettingsView.swift:88](../../dcamp-ios/Sources/Views/SettingsView.swift#L88) — `Picker(T("Server"), selection: Binding(`
- [Sources/Views/SettingsView.swift:101](../../dcamp-ios/Sources/Views/SettingsView.swift#L101) — `.confirmationDialog(T("Switch server?"),`
- [Sources/Views/SettingsView.swift:105](../../dcamp-ios/Sources/Views/SettingsView.swift#L105) — `Button(want ? T("Switch to Test (localhost:8000)") : T("Switch to Live (decentespresso.com)")) {`
- [Sources/Views/SettingsView.swift:108](../../dcamp-ios/Sources/Views/SettingsView.swift#L108) — `Button(T("Cancel"), role: .cancel) { pendingServerLocal = nil }`
- [Sources/Views/SettingsView.swift:119](../../dcamp-ios/Sources/Views/SettingsView.swift#L119) — `PhotosPicker(selection: $avatarItem, matching: .images) {`
- [Sources/Views/SettingsView.swift:127](../../dcamp-ios/Sources/Views/SettingsView.swift#L127) — `TextField(T("Display name"), text: $name)`
- [Sources/Views/SettingsView.swift:128](../../dcamp-ios/Sources/Views/SettingsView.swift#L128) — `TextField(T("About you"), text: $about, axis: .vertical).lineLimit(2...4)`
- [Sources/Views/SettingsView.swift:129](../../dcamp-ios/Sources/Views/SettingsView.swift#L129) — `Button {`
- [Sources/Views/SettingsView.swift:174](../../dcamp-ios/Sources/Views/SettingsView.swift#L174) — `Picker(T("Theme"), selection: $themeRaw) {`
- [Sources/Views/SettingsView.swift:187](../../dcamp-ios/Sources/Views/SettingsView.swift#L187) — `Picker(T("Language"), selection: $langPref) {`
- [Sources/Views/SettingsView.swift:205](../../dcamp-ios/Sources/Views/SettingsView.swift#L205) — `HStack { Text(T("City")); Spacer(); TextField(T("City"), text: $city).multilineTextAlignment(.trailing) }`
- [Sources/Views/SettingsView.swift:206](../../dcamp-ios/Sources/Views/SettingsView.swift#L206) — `HStack { Text(T("Country")); Spacer(); TextField(T("US"), text: $country).multilineTextAlignment(.trailing).frame(width: 80) }`
- [Sources/Views/SettingsView.swift:207](../../dcamp-ios/Sources/Views/SettingsView.swift#L207) — `Toggle(T("Show my city & country on my profile"), isOn: $showLocation)`
- [Sources/Views/SettingsView.swift:208](../../dcamp-ios/Sources/Views/SettingsView.swift#L208) — `Button(T("Save location")) { Task { await api.locationSave(country: country, city: city); await api.settingsSave(name: name, about: about, avatarImg: avatarImg, showLocation: showLocation) } }`
- [Sources/Views/SettingsView.swift:218](../../dcamp-ios/Sources/Views/SettingsView.swift#L218) — `Toggle(T("Popup"), isOn: popupBinding(key)).toggleStyle(.button).tint(.dcAccent)`
- [Sources/Views/SettingsView.swift:219](../../dcamp-ios/Sources/Views/SettingsView.swift#L219) — `Toggle(T("Email"), isOn: emailBinding(key)).toggleStyle(.button).tint(.dcAccent)`
- [Sources/Views/SettingsView.swift:240](../../dcamp-ios/Sources/Views/SettingsView.swift#L240) — `Picker(T("Frequency"), selection: $summaryPeriod) {`
- [Sources/Views/SettingsView.swift:243](../../dcamp-ios/Sources/Views/SettingsView.swift#L243) — `Toggle(T("Email me summaries"), isOn: $summaryEmail)`
- [Sources/Views/SettingsView.swift:244](../../dcamp-ios/Sources/Views/SettingsView.swift#L244) — `Button(T("Save summary settings")) {`
- [Sources/Views/SettingsView.swift:247](../../dcamp-ios/Sources/Views/SettingsView.swift#L247) — `NavigationLink { EmailSummariesView().environment(session) } label: {`
- [Sources/Views/SettingsView.swift:259](../../dcamp-ios/Sources/Views/SettingsView.swift#L259) — `Button(T("Unmute")) {`
- [Sources/Views/SettingsView.swift:284](../../dcamp-ios/Sources/Views/SettingsView.swift#L284) — `Button { showHelp = true } label: { Label(T("Help"), systemImage: "questionmark.circle") }`
- [Sources/Views/SettingsView.swift:286](../../dcamp-ios/Sources/Views/SettingsView.swift#L286) — `Button(role: .destructive) { showClose = true } label: { Text(T("Close account")) }`
- [Sources/Views/SettingsView.swift:287](../../dcamp-ios/Sources/Views/SettingsView.swift#L287) — `Button(role: .destructive) { Task { await session.logout(); dismiss() } } label: {`
- [Sources/Views/SettingsView.swift:324](../../dcamp-ios/Sources/Views/SettingsView.swift#L324) — `Picker(T("Text size"), selection: $preferenceRaw) {`

### ShareToDMView.swift

- [Sources/Views/ShareToDMView.swift:54](../../dcamp-ios/Sources/Views/ShareToDMView.swift#L54) — `Button { composingNew = true } label: {`
- [Sources/Views/ShareToDMView.swift:73](../../dcamp-ios/Sources/Views/ShareToDMView.swift#L73) — `ToolbarItem(placement: .cancellationAction) { Button(T("Cancel")) { dismiss() } }`
- [Sources/Views/ShareToDMView.swift:98](../../dcamp-ios/Sources/Views/ShareToDMView.swift#L98) — `Button {`
- [Sources/Views/ShareToDMView.swift:136](../../dcamp-ios/Sources/Views/ShareToDMView.swift#L136) — `TextField(T("Filter by name"), text: $query)`
- [Sources/Views/ShareToDMView.swift:142](../../dcamp-ios/Sources/Views/ShareToDMView.swift#L142) — `Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.dcMuted) }`
- [Sources/Views/ShareToDMView.swift:172](../../dcamp-ios/Sources/Views/ShareToDMView.swift#L172) — `Button { pick(c.id) } label: { DMConversationRow(convo: c) }`

### Summaries.swift

- [Sources/Views/Summaries.swift:114](../../dcamp-ios/Sources/Views/Summaries.swift#L114) — `Menu {`
- [Sources/Views/Summaries.swift:116](../../dcamp-ios/Sources/Views/Summaries.swift#L116) — `Button(Self.visitLabel(n)) { pick(.visit) }`
- [Sources/Views/Summaries.swift:119](../../dcamp-ios/Sources/Views/Summaries.swift#L119) — `Button(Self.daysLabel(d)) { pick(.days(d)) }`
- [Sources/Views/Summaries.swift:133](../../dcamp-ios/Sources/Views/Summaries.swift#L133) — `Button(expanded ? T("Hide summary") : haveSummary ? T("Show summary") : T("Summarize")) { toggle() }`
- [Sources/Views/Summaries.swift:137](../../dcamp-ios/Sources/Views/Summaries.swift#L137) — `Button { pinToSidebar() } label: { Label(T("Show in sidebar"), systemImage: "sidebar.left") }`
- [Sources/Views/Summaries.swift:294](../../dcamp-ios/Sources/Views/Summaries.swift#L294) — `Button { pin.clear() } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.dcMuted) }`
- [Sources/Views/Summaries.swift:346](../../dcamp-ios/Sources/Views/Summaries.swift#L346) — `Button(T("Try again"), action: retry)`
- [Sources/Views/Summaries.swift:378](../../dcamp-ios/Sources/Views/Summaries.swift#L378) — `Picker(T("Send me a summary"), selection: $period) {`
- [Sources/Views/Summaries.swift:381](../../dcamp-ios/Sources/Views/Summaries.swift#L381) — `Toggle(T("Email me summaries"), isOn: $emailEnabled)`
- [Sources/Views/Summaries.swift:386](../../dcamp-ios/Sources/Views/Summaries.swift#L386) — `Toggle(name, isOn: Binding(`
- [Sources/Views/Summaries.swift:393](../../dcamp-ios/Sources/Views/Summaries.swift#L393) — `Button { Task { await save() } } label: { Text(T("Save summary settings")) }`
- [Sources/Views/Summaries.swift:394](../../dcamp-ios/Sources/Views/Summaries.swift#L394) — `Button { Task { await sendSample() } } label: {`
- [Sources/Views/Summaries.swift:401](../../dcamp-ios/Sources/Views/Summaries.swift#L401) — `else { Button(T("Preview my digest")) { Task { await preview() } } }`

### ThreadDetailView.swift

- [Sources/Views/ThreadDetailView.swift:177](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L177) — `Button {`
- [Sources/Views/ThreadDetailView.swift:216](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L216) — `ToolbarItemGroup(placement: .topBarTrailing) {`
- [Sources/Views/ThreadDetailView.swift:219](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L219) — `Button { if let p = prevSibling { goto(p) } } label: {`
- [Sources/Views/ThreadDetailView.swift:223](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L223) — `Button { if let n = nextSibling { goto(n) } } label: {`
- [Sources/Views/ThreadDetailView.swift:267](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L267) — `.confirmationDialog(T("Delete this post?"), isPresented: Binding(get: { pendingDeleteMessage != nil }, set: { if !$0 { pendingDeleteMessage = nil } }), titleVisibility: .visible) {`
- [Sources/Views/ThreadDetailView.swift:268](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L268) — `Button(T("Delete"), role: .destructive) { if let m = pendingDeleteMessage { pendingDeleteMessage = nil; deleteMessage(m) } }`
- [Sources/Views/ThreadDetailView.swift:269](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L269) — `Button(T("Cancel"), role: .cancel) { pendingDeleteMessage = nil }`
- [Sources/Views/ThreadDetailView.swift:271](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L271) — `.confirmationDialog(T("Delete this comment?"), isPresented: Binding(get: { pendingDeleteComment != nil }, set: { if !$0 { pendingDeleteComment = nil } }), titleVisibility: .visible) {`
- [Sources/Views/ThreadDetailView.swift:272](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L272) — `Button(T("Delete"), role: .destructive) { if let c = pendingDeleteComment { pendingDeleteComment = nil; deleteComment(c) } }`
- [Sources/Views/ThreadDetailView.swift:273](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L273) — `Button(T("Cancel"), role: .cancel) { pendingDeleteComment = nil }`
- [Sources/Views/ThreadDetailView.swift:275](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L275) — `.alert(T("Couldn’t move the comment"), isPresented: Binding(get: { moveError != nil }, set: { if !$0 { moveError = nil } })) {`
- [Sources/Views/ThreadDetailView.swift:276](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L276) — `Button(T("OK")) { moveError = nil }`
- [Sources/Views/ThreadDetailView.swift:278](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L278) — `.confirmationDialog(T("Move to its own thread?"), isPresented: $showOfftopic, titleVisibility: .visible) {`
- [Sources/Views/ThreadDetailView.swift:279](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L279) — `Button(T("Move it")) { if let o = offtopic { moveOfftopic(o.commentID, subject: o.subject) } }`
- [Sources/Views/ThreadDetailView.swift:280](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L280) — `Button(T("Keep it here"), role: .cancel) {}`
- [Sources/Views/ThreadDetailView.swift:409](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L409) — `Button { setStatus(opt.token, for: m) } label: {`
- [Sources/Views/ThreadDetailView.swift:428](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L428) — `Button { toggleFollow() } label: {`
- [Sources/Views/ThreadDetailView.swift:444](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L444) — `Button { copyLink() } label: { Label(T("Copy link"), systemImage: "link") }`
- [Sources/Views/ThreadDetailView.swift:445](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L445) — `Button { anchor.share(url: permalink(), title: m.displaySubject) } label: {`
- [Sources/Views/ThreadDetailView.swift:451](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L451) — `Button { toggleMute(isMuted) } label: {`
- [Sources/Views/ThreadDetailView.swift:458](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L458) — `Button { quote(m.html, aid: m.author?.id, aname: m.author?.name, src: "#/message/\(currentID)") } label: { Label(T("Quote & reply"), systemImage: "quote.opening") }`
- [Sources/Views/ThreadDetailView.swift:461](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L461) — `Button { editingMessage = m } label: { Label(T("Edit"), systemImage: "pencil") }`
- [Sources/Views/ThreadDetailView.swift:463](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L463) — `Button { pin(m) } label: { Label(m.pinned == 1 ? T("Unpin") : T("Pin"), systemImage: "pin") }`
- [Sources/Views/ThreadDetailView.swift:465](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L465) — `Button(role: .destructive) { pendingDeleteMessage = m } label: { Label(T("Delete"), systemImage: "trash") }`
- [Sources/Views/ThreadDetailView.swift:493](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L493) — `Button { copyLink(commentID: c.id) } label: { Label(T("Copy link"), systemImage: "link") }`
- [Sources/Views/ThreadDetailView.swift:494](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L494) — `Button { anchor.share(url: permalink(commentID: c.id), title: commentShareTitle(c)) } label: {`
- [Sources/Views/ThreadDetailView.swift:499](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L499) — `Button { quote(c.html, aid: c.author?.id, aname: c.author?.name, src: "#/message/\(currentID)?c=\(c.id)") } label: { Label(T("Quote & reply"), systemImage: "quote.opening") }`
- [Sources/Views/ThreadDetailView.swift:502](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L502) — `Button { editingComment = c } label: { Label(T("Edit"), systemImage: "pencil") }`
- [Sources/Views/ThreadDetailView.swift:503](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L503) — `Button(role: .destructive) { pendingDeleteComment = c } label: { Label(T("Delete"), systemImage: "trash") }`
- [Sources/Views/ThreadDetailView.swift:548](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L548) — `return Button {`
- [Sources/Views/ThreadDetailView.swift:855](../../dcamp-ios/Sources/Views/ThreadDetailView.swift#L855) — `Button { loadAll() } label: {`

### ThreadListView.swift

- [Sources/Views/ThreadListView.swift:64](../../dcamp-ios/Sources/Views/ThreadListView.swift#L64) — `.refreshable { await load(reset: true) }`
- [Sources/Views/ThreadListView.swift:79](../../dcamp-ios/Sources/Views/ThreadListView.swift#L79) — `Button { composing = true } label: { Label(T("New message"), systemImage: "plus") }`
- [Sources/Views/ThreadListView.swift:135](../../dcamp-ios/Sources/Views/ThreadListView.swift#L135) — `Button { router.threadSiblings = rows.map(\.id); path.append(.thread(row.id)) } label: { ThreadRowView(row: row) }`

### TrixContentView.swift

- [Sources/Views/TrixContentView.swift:96](../../dcamp-ios/Sources/Views/TrixContentView.swift#L96) — `Button(showOriginal ? T("Show translation") : T("Translated · Show original")) {`
- [Sources/Views/TrixContentView.swift:237](../../dcamp-ios/Sources/Views/TrixContentView.swift#L237) — `Button {`
- [Sources/Views/TrixContentView.swift:277](../../dcamp-ios/Sources/Views/TrixContentView.swift#L277) — `Button { playing = true } label: {`
- [Sources/Views/TrixContentView.swift:311](../../dcamp-ios/Sources/Views/TrixContentView.swift#L311) — `Button { dismiss() } label: {`
- [Sources/Views/TrixContentView.swift:369](../../dcamp-ios/Sources/Views/TrixContentView.swift#L369) — `.onTapGesture { showFull = true }`
- [Sources/Views/TrixContentView.swift:442](../../dcamp-ios/Sources/Views/TrixContentView.swift#L442) — `.gesture(`
- [Sources/Views/TrixContentView.swift:455](../../dcamp-ios/Sources/Views/TrixContentView.swift#L455) — `.onTapGesture(count: 2) {`
- [Sources/Views/TrixContentView.swift:470](../../dcamp-ios/Sources/Views/TrixContentView.swift#L470) — `Button { dismiss() } label: {`

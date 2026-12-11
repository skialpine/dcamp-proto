# dcamp SPA improvements

The proposed code changes describe work for the shared SPA. The backlog was reviewed against JavaScript v430, CSS v257 and the corresponding entry document. All nine published assets were compared by content. The HTML and the two dcamp assets changed. Source-confirmed fixes are called out below, and existing verification steps still apply to the remaining entries. See the [pinned SPA snapshot](baseline/README.md#spa-source-snapshot).

The version notes distinguish the first confirmed bad snapshot from the introduction version. Where earlier snapshots were skipped, the notes give the known range. Items with no verified introduction version omit it.

## SPA bugs

### Keep striped tables readable in sent direct messages

A pasted table in a sent direct message inherits white text from the sender's blue bubble. The table stylesheet gives every second body row a light background while leaving that text white. The header and odd rows stay readable, and the even-row text is still present.

#### Proposed code change

Fixed in CSS v255. The new `.dm-row.me .dm-bub` and `.dm-row.them .dm-bub` table rules tint headers and stripes over the bubble color and inherit its text color. A signed-in visual check of sent and received tables in both themes remains open.

### Keep the reading position and toolbar steady in compact DMs

In `viewPings` → `loadOlder`, the SPA saves the scroll position before requesting earlier messages. If the reader scrolls down while the request is pending, the response places them near the old request position. On iPhone, the delayed DM composer autofocus can also move the page, and the toolbar can appear below the top of the visible area.

#### Proposed code change

Capture a message offset immediately before prepending the response in `loadOlder` and restore that offset after insertion. For compact threads, keep the conversation header, history and composer in normal document flow. Give the thread a viewport-derived minimum height, and let the history pane flex without expanding to its full content height. Test the toolbar position, scrolling across both ends of the history, and the composer tap and keyboard on iPhone. The fixed-height prototype layout and its focus interception were removed after the physical test still showed a jump at the end and an absent keyboard.

For a wide pasted table, give cells a readable minimum width and let the table scroll sideways. Anchor the sender's `.dm-row .am-list` toward the center of the history pane. Verify that Link, Edit and Delete fit on compact screens, including at the bottom of a conversation. A compact WebKit fixture verified the horizontal menu bounds, Edit and Cancel, and composer focus. Physical keyboard and bottom-of-history behavior remain open.

On the physical iPhone, restoring a draft after a restart exposed a feedback loop in the prototype text scaler. It wrote font styles into Trix’s editable HTML, and Trix repeatedly restored its document and selection. Remotely excluding the editor's descendants stopped the jump with the draft and text-size setting intact. The prototype now scales the editor as a whole and lets formatted text inherit its size. The user verified that scrolling and the software keyboard both work after a cold restart with a saved draft. The shared scaler fix covers all Trix composers on iOS and desktop.

The iOS 27.3 WebKit trace showed that Bold and Italic received touch events without their corresponding mouse events. In the compact toolbar wiring in `setupTrix` and `trixAddScroll`, handle a completed tap on the same button, cancel native synthesis for that tap, and keep horizontal drags available for scrolling the row. The iPhone prototype routes those taps to the existing controls. Verify formatting, link and attachment actions on a phone alongside horizontal toolbar scrolling.

### Keep the active line visible in a long DM draft

On iPhone, after entering enough lines to reach the height cap, the active line can be clipped at the bottom of the composer. The clipping is visible with the keyboard open or closed. The active line also clipped on Mac, including after pressing Return in the middle of existing text. The prototype now loads the same editor-local correction in every native shell. The v430 fixture also reproduced a distinct case after Return at the end of a full composer. On the empty final line, WebKit reports a zero-height collapsed range even though Trix’s placeholder line break has a measurable rectangle. The next typed character makes the range measurable again. The first affected SPA version is unknown.

#### Proposed code change

In `setupTrix`, after native input and Trix-rendered edits such as Return, compare the focused editor’s collapsed selection rectangle with the inner viewport of the scrolling editor. When the collapsed range has zero height and the selection sits immediately before a placeholder line break, measure the break. Scroll the editor itself just enough to reveal the active line. Apply this to capped editors such as `.ping-compose .dc-trix` and `.chat-compose .dc-trix`. Verify Return at the end of a full draft before entering another character, Return within existing text, and keyboard dismissal. Check that neither the page nor message history jumps.

### Keep the forum available when leaving through the account menu

Delivered in v430. Both entries are real links, and the prototype’s general link handler accepts both destinations. Verify return to the same thread in an installed shell.

The account menu's **Go back to /support** and **Decent Website** actions replace the current page through `location.href`. In a native shell this can remove the forum toolbar that a member needs to return. Use links for these destinations so browsers can offer their standard link controls and native shells can present a dismissible browser. Verify both actions and return to the same topic and scroll position. The native prototype hands off these two account menu destinations without navigating away from the forum.

#### Proposed code change

In `paintMeMenu`, let a menu item carry either a callback or a fixed `href`. Render the Support and Decent Website entries as `<a class="me-item" href="/support/">…</a>` and `<a class="me-item" href="/">…</a>`. Close the menu on activation and leave the anchor's default action intact so modifier clicks and native navigation handlers work. Keep commands such as Log out as buttons.

### Bind the rendered DM composer to the selected conversation

v430 adds the per-open guard and stamps `.ping-thread[data-convo]`. The current share fixture passed. The prototype share picker still matches visible names and can adopt the new attribute.

In `viewPings.openThread`, the SPA checks which conversation is opening before fetching `dm_thread`, then renders the response without rechecking. A late response can render an older conversation. The prototype share picker also matches the rendered names, which are not unique. The insertion is into a local draft and no message is sent automatically. This was identified in the pinned source and has not been reproduced on a device.

#### Proposed code change

Use a per-open token to discard superseded `dm_thread` responses before they replace the thread. Stamp the successfully rendered conversation with its ID so share-to-DM can wait for the selected ID before inserting into its composer. Verify with two intercepted conversations that display the same participant names, holding the first response until after the second selection. Check that the visible thread and drafted link both belong to the second conversation.

### Open New directly when returning from a topic

When a member opens a topic from New and taps Back, the current SPA renders Home, loads its summary controls, and then restores the inline New list. This delays the destination and can briefly show Home.

Give New its own history destination and render the unread list directly on return. Reuse the existing list, refresh, pagination, and read actions. Restore the user's list position once the relevant rows are available.

Verify that New → topic → Back returns to the list without rendering Home or requesting its summary, and that the viewed topic's read state and unread count update as expected. Check both the in-app Back control and browser Back. For keyboard navigation, place focus on the restored list or its New control so the user can continue without tabbing from the top of the page.

The prototype waits for the inline list before revealing it and restores keyboard focus when a late New refresh replaces the focused row. The shared SPA can preserve focus directly when it redraws the list.

#### Proposed code change

Add a dedicated `/dcamp/new` route and dispatch it directly to a view that mounts `nfyAttach(out, "inline")`. Point Home's New control at this route. Before opening a row, store its topic link and offset relative to the viewport in the New history entry. After the list renders on Back, restore that row and offset, falling back to a nearby row if the topic is now read. After a refresh, restore focus to the equivalent row with `focus({ preventScroll: true })` when the replaced row held focus.

### Let the sidebar and counters follow text size

v430 observes toolbar height, and v257 scales the Activity pill. Confirm dock placement and remaining unread counters with large text on iPad.

At the largest iPad accessibility text size, unread counts can outgrow their fixed-height badges, and the taller header can overlap the top of a docked panel. Let badges grow with their text and update the sidebar offset whenever the header height changes. Verify at standard and accessibility sizes with New docked and unread counts visible.

#### Proposed code change

In `dcamp.css`, give `.ra-pip` an `em`-based minimum block size, scalable padding and line height, and remove its fixed block height. Observe the sticky header with `ResizeObserver` and call the existing `measureTopbar` when it changes. Keep the sidebar offset tied to `--topbar-h`.

### Preserve reading position during text reflow

Changing the system text size while reading a long topic shifted the iPad simulator to an earlier reply. Reuse the SPA’s reading-position logic to capture the visible reply or paragraph before fonts reflow and restore it after layout settles. Verify both an increase and a decrease near a reply containing images, with the sidebar docked. A prototype scroll adjustment passed Chromium fixtures but still jumped in the iPad simulator, so it was removed.

The current prototype captures the visible paragraph relative to the sticky header before applying a new native text size. The fixture verifies both scaling directions with browser scroll anchoring disabled. Native verification remains separate.

When the reply editor is focused, keep it visible through reflow while retaining its selection. At the largest iPhone text size, let the composer heading and Add comment button wrap within the panel. The native prototype verified both behaviors on the iPhone simulator.

#### Proposed code change

Wrap SPA-controlled text-size changes in a capture-and-restore helper. Save a stable visible reply or paragraph and its offset below the sticky toolbar, then correct by the offset difference after reflow. Apply the same strategy to externally triggered size changes using the last visible anchor. Cancel pending correction on intentional scrolling or route changes. With a focused `trix-editor`, keep the editor instance and focus, preserve its selected range, and bring the active line into view. Let the composer heading and action row wrap with `flex-wrap: wrap` and allow their text children to shrink with `min-width: 0`.

### Start linked replies below the toolbar

The new Commons URL exposed a prototype compatibility gap after v425 and by v430. The older centering issue was already present in v425.

A large thread opened from New was reported to land more than ten replies before **Since your last visit** in the prototype. The same live thread has yet to be compared in the browser. In an intercepted v430 fixture, `nfyHref` linked to reply 230 while `viewMessage` placed the divider before reply 241 using the returned `last_visit`. The stock SPA and the prototype both opened reply 230. The prototype only changed where that reply sat in the viewport. For New, compare the feed’s `first_unread_cid` with the thread’s first comment after `last_visit` and use the same read snapshot for both. Verify this on a long thread and keep exact reply links from Search and Bookmarks independent of the unread divider.

v430 adds the direct Commons item route `/dcamp/commons/<kind>/<slug>?c=<id>`. The prototype reply anchor does not recognize it. An intercepted narrow-screen test reached the intended reply but missed the required top alignment by 181 pixels. The prototype now recognizes that path and the Commons fixture verifies top alignment on both route forms.

New opens a topic at its first unread reply. The hosted SPA centers direct replies, so the beginning of a long reply can be above the iPhone viewport. Align all direct replies just below the toolbar and allow enough page scroll for a short final reply to reach that position. Verify a long reply from New, a short reply from Bookmarks, and a late-loading image above the target. The prototype applies this behavior to direct reply links.

A follow-up WebKit comparison used the same exact reply in the stock v430 SPA and the prototype. Both omitted the divider when the thread response had no prior-visit timestamp or no comment newer than that timestamp. Both rendered it when the response described unread comments. This can happen even when New has an exact reply ID. For entry from New, preserve the unread snapshot through the thread request and render the divider from that boundary. Verify the first open, a reopen after marking read, and a thread whose unread boundary would otherwise be outside a collapsed window.

The same WebKit fixture released images above the target both during and after the SPA's correction window. The stock SPA shifted by 450 pixels per image. Its timed corrections recovered the early shift, but images released after the final correction left the target displaced. The prototype recovered the late shift until pointer input disabled its correction. A plain click without scrolling was enough to leave the prototype 450 pixels off target. The logged 18,500-pixel drop in scroll offset is a separate, larger movement that the fixture did not reproduce.

#### Proposed code change

In `viewMessage` → `landOnComment`, use `scrollIntoView({ behavior: "auto", block: "start" })` with `scroll-margin-block-start` set from the toolbar height. Size a trailing spacer only when a final target cannot scroll up to that inset. During late layout shifts, compare the reply's top with the inset and correct the offset while the route still matches and the reader has not scrolled. Apply the path to both reply URL forms and Commons discussion links.

### Offer retry when a thread fails to load

v430 adds Try again on the original topic and re-enables Load all after failure. The existing retry suite passed with the prototype overlay active. Pull-to-refresh with retained content and expired-session recovery remain separate work.

In an offline fixture, a failed first request for a reply permalink showed a brief warning and left the page on “Loading the page…”. Reloading reached the intended reply. The original iOS client offers **Try again** and retains the linked reply after recovery. Replace the loading state with an error and a retry action that keeps the original reply destination. Verify that retry reaches the exact reply and that Back still returns to the previous screen.

A failed **Load all messages** request leaves the collapsed thread visible and shows a warning. The SPA disables the button when the request begins and leaves it disabled on failure. Re-enable it after a rejected request. Verify that the same thread and replies remain visible, retry requests the full thread, and successful retry reveals the previously hidden replies. The native overlay now supports this recovery.

The native pull-to-refresh handler reloads the document. If the thread request fails after that reload, the previous thread disappears. Provide a thread refresh action that keeps the visible thread and reading position until replacement data arrives. Verify a rejected refresh followed by a successful retry on the same reply. The native overlay now keeps the thread visible and retries in place for the canonical thread route.

If a reply request returns an expired-session response, the SPA displays the warning and reaches sign-in after a document reload. Verify that the shared page can enter sign-in when it receives the expiry response, keep the reply URL as the return destination, and avoid continuing member requests under the expired session.

#### Proposed code change

Handle failures in `viewMessage` with its original `id`, `commentId`, and `showAll` options. For the initial load, replace the loading state with a retry button that invokes the same request without pushing a route. For Load all messages, keep the existing thread and restore the button's enabled state in the rejection path. Add a same-thread refresh path that retains the current DOM while fetching and restores the visible reply anchor after success. Route a confirmed session-expiry response through the sign-in handler using the current same-origin reply URL as the return destination, and stop member polling while signed out.

### Restore search filters when returning from a result

Opening a search result and going Back restores the query but resets content types, age, and sort. Store the selected filters with the history entry and apply them before making the search request on return. Verify that using Enter to search, changing filters, opening a reply, and going Back restores the same narrowed results and ordering.

Implemented in the prototype shell and local SPA. The offline check verifies one search request with the saved types and age per return, plus the selected sort and forum facet. The prototype also restores scroll position and keyboard focus after the results render. The hosted SPA still needs its own implementation.

The SPA schedules Search input autofocus 30 ms after mounting the view. When results return first, that delayed focus can move the page to the top after the previous result and scroll position have been restored. A controlled offline run reproduced the CI failure by running autofocus after the response. The prototype now skips that autofocus when returning to a saved result or scroll position.

The shipped Android client's `SearchView` also retains the current results, list position, and any completed Derek answer when returning from a result. Verify whether the shared page can restore those in-session values on Back while refreshing results when the user changes the query or filters.

#### Proposed code change

In `viewSearch`, merge query, types, age, sort, forum and person into the current `history.state` when they change. Restore them before the first request or facet render on Back. Keep results, scroll position, and the completed Derek answer in memory for that entry, keyed by the full filter state. Invalidate the cached view when the query or filters change, and ignore responses from a search that was superseded. Schedule input autofocus only when opening a fresh Search view. Verify Back with both a fast and a slow search response, and confirm a fresh Search still focuses the input.

### Keep compact Search and toolbar controls within the viewport

On the iPhone 17 simulator, Search showed a partially clipped submit button and account control. The pinned SPA with the prototype Back button also placed the account control beyond the edge at 320 CSS pixels. Let the toolbar wrap when its controls need more room, and check that the Search input row can shrink with its container.

Verify the full Search button, account control and menu, and Back control at 320 and 390 CSS pixels. Repeat with large text, a translated interface, and a topic open. The prototype shell now wraps the toolbar at compact widths.

#### Proposed code change

In `dcamp.css`, allow the compact `.topbar-inner` and `.topbar-right` flex rows to wrap. Preserve usable hit areas for icon buttons. Give the Search field's flex item `min-width: 0` and let the submit button wrap as a whole onto the next row. Keep DOM and keyboard order unchanged when rows wrap.

### Restore the Problems status when returning from a topic

Opening a topic from the Solved tab and going Back to Problems resets the status to Unsolved. The Popular filter and selected countries survive, so the returned list can look filtered while showing a different set of topics.

Store the Problems status with the list's history entry and apply it before requesting topics on return. Verify that Solved combined with Popular and Canada and Australia returns with Solved active and the same results after opening a topic and going Back, without requesting the default Unsolved list first.

The prototype restores the saved status after the pinned view renders. Applying it before the first request remains a shared SPA improvement.

#### Proposed code change

In `viewProject`, seed the Problems `st.status` from history state scoped to that project, accepting only a status represented by the existing tabs and defaulting to Unsolved. When a member selects a status, merge it into the current history entry and reset pagination. Use the restored status alongside `forumFilterParams()` on the first request.

### Preserve unsaved comment edits when leaving a thread

In the compact compose fixture, a rejected edit kept the revised text in the inline editor for retry. Using Back with an unsaved edit discarded the revision. Reopening Edit showed the last saved reply.

Keep a separate draft for each signed-in member and edited comment. Restore it when Edit is reopened. Clear it on explicit Cancel or when the server confirms the submitted revision. Verify Back and re-entry, rejection and retry, account and comment isolation, and typing a newer revision while Save is in flight.

The prototype overlay passed these checks in the intercepted compose fixture. The shared deployed SPA still needs the behavior.

#### Proposed code change

In `editComment`, reuse `draftLoad`, `draftWire`, and `draftClear` with a key scoped to the signed-in member and comment ID. Flush a pending snapshot before leaving. On save, capture the submitted draft revision and clear storage only if that revision still matches when the request succeeds. Explicit Cancel clears the draft immediately.

### Preserve mention formatting when restoring a draft

Restoring a reply via Back retained the mention and quote attribution links, but Trix added bold formatting to both profile links on reload. Keep the serialized formatting stable when loading draft HTML, including when the author explicitly bolds a mention. Verify a reply with a quote attribution, a regular mention, and a bold mention across Back and reopen, then compare the submitted formatting to the draft.

#### Proposed code change

Trace mention and quote attribution HTML through `draftWire`, the `richEditor` draft load, and `getHTML()` on submit. Add a round-trip test that compares link text, target and bold state at each point. If Trix changes weight during import, preserve the link's original inline emphasis in the draft representation and restore that emphasis after editor initialization. Keep intentional bold mentions and normal quote links distinct.

### Name settings fields and notification controls for assistive technology

v430 uses label associations and `aria-labelledby`. The controls expose the expected event and channel, but the fixture still assumes punctuation from the prototype fallback. The fixture now accepts either punctuation form and intercepts the optional-features request.

In My settings, Display name and About me have visible labels that are separate from their inputs. The notification checkboxes also lack accessible names identifying the event and channel. Associate the profile labels with their controls and give each notification checkbox a name that includes its row and column.

Verify that the profile fields can be located by their visible labels and that a screen reader announces both the event and channel while tabbing through the notification matrix. Check both posting and read-only member settings. The native prototype adds these names and verifies them in both settings roles. Repeat the check after switching languages so accessible names follow the visible translations.

#### Proposed code change

In `viewSettings`, use `for="set-name"` and `for="set-about"` on the existing profile labels. Assign IDs to each notification event heading and channel heading, then set each checkbox's `aria-labelledby` to the matching pair. Keep the visible labels and use their translated text for the accessible name.

### Verify saved Basecamp notice templates reopen in the editor

In the offline Basecamp notices fixture, a saved template returned by the mocked `bc_notice_get` sometimes left the Trix editor blank. The fixture enters text directly to verify preview and apply. Reproduce against an approved admin test environment after prototype evaluation. If confirmed, load the saved template after the active editor initializes and surface any load failure. Verify both menu entry and direct-link entry, then check that preview uses the saved text on the first attempt.

#### Proposed code change

If the approved admin test reproduces the issue, update `viewBcNotices` to apply `bc_notice_get` to the connected editor after both the request and Trix initialization complete. Guard against an old view's callback writing into a replacement editor. Let failures reach the existing error UI instead of swallowing them. Keep Preview and Save disabled until the saved template has loaded, then read the current editor value through `tmpl.getHTML()`.

### Clear an unread mention when opened from See all activity

v430 wires its own scoped read handler into the full feed. An intercepted test recorded two identical read writes with the prototype overlay active. The prototype now relies on the SPA handler. All supported language sites served the same script, and the localized Activity fixture verifies one scoped write. The same upstream handler also clears reaction roundups before their destination loads. See the roundup entry below.

Opening a mention from the bell marks that notification read. Opening the same unread row from the full Activity feed navigates to the destination without sending the row’s read IDs. The shipped iOS app marks the row read from either view. Reuse the bell’s read handler when activating a full-feed row. Verify that only that mention clears, unrelated rows stay unread, and Back restores the updated list. The native overlay now clears a mention when its feed entry can be uniquely identified. Verify the same behavior on a language subdomain after switching languages.

#### Proposed code change

In `loadActivityInto`, wire unread row activation to the same scoped read operation as the bell. Reuse the ID and reaction-roundup handling in `bellRead` and allow the shared read operation to reject so the caller can tell whether it succeeded. Refresh unread counts and update the affected row after the write succeeds. Keep the anchor's normal behavior for opening its destination and preserve unread state if the request fails.

### Announce reaction counts and selection

v430 sets the count label and pressed state in `boostsHtml`. Verify the spoken label and reaction rerender in a localized screen-reader session.

The shipped iOS app announces each reaction once with its total count and whether the member selected it. Add the equivalent accessible name and pressed state when the SPA renders reaction buttons. Verify a selected reaction, a repeated text note, and an emoji with an overflow count. The native prototype adds these attributes to the hosted page on the English and supported language sites. Repeat the selection and rerender check after switching languages.

#### Proposed code change

Add the attributes in `boostsHtml`, where it renders grouped reaction buttons, so a rerender after `sendBoost` updates them too. Use the translated emoji or note label and the exact total for `aria-label`. Set `aria-pressed` from the current member's reaction, and keep visible counts and overflow presentation independent of the accessible total.

### Trace the ResizeObserver warning when opening a topic from New

The offline New fixture reliably reports `ResizeObserver loop completed with undelivered notifications` in desktop WebKit at both ends of the native simplification audit. The workflow completes, and no visible failure was confirmed.

#### Proposed code change

Trace which observer in the pinned `dcamp.js` schedules another layout change during its callback. If it is the topic action cluster's `fit` callback, skip writes that leave its measured state unchanged and defer layout-changing writes to the next animation frame. Verify New → topic → Back in WebKit with both default and larger text, preserving action placement, reply alignment, and list restoration. The fixture should continue reporting unexpected page errors.

### Keep new reaction markers when opening a roundup from Activity

First confirmed in JavaScript v430. JavaScript v425 let the destination clear the roundup after loading it. The regression was introduced after v425 and was present by v430.

Against v430, the Activity fixture lost the new reaction markers on the first visit. The read in `loadActivityInto` can reach the server before the new Reactions page requests `reactions_feed`.

Leave the roundup read in `viewReactions` after it renders the fetched groups. Keep scoped mention reads in `loadActivityInto`. Verify that opening an unread roundup displays new markers on the first visit, clears the bell count, and removes the markers on reload.

### Preserve the reading position when returning to Bookmarks

The prototype's `frontend/dcamp-back-navigation.js` saves visible bookmark links and their offsets before opening a topic or reply. It restores the list position and keyboard focus after the SPA redraws the list. This is covered by the Bookmarks and Back fixtures.

Store the visible bookmark and offset in the Bookmarks history entry. In `viewBookmarks`, restore it after the list renders and focus the matching row with `preventScroll`. Verify browser and in-app Back from a reply opened several screens down. Repeat after removing the saved row and verify that a nearby bookmark is visible.

## SPA issues

### Share the live-message scroll rule between Chat and DMs

Delivered in v430. Both views use `nearBottom` for incoming updates. The current Chat and DM fixtures passed against v430.

In snapshot v425, `viewChat` uses its local `atBottom()` helper before appending incoming lines. `viewPings` repeats the same 80-pixel calculation in its stream timer and normal update handler. A change to the threshold would currently require three edits to keep readers anchored consistently.

#### Proposed code change

Move the existing distance-to-bottom calculation from `viewChat.atBottom` into a helper that takes the scroll element. Call it before appending incoming Chat lines or DMs. Preserve the DM stream handler's current render order, older-history prepend anchoring, and the behavior for a post the member sends. Verify that incoming messages stay in view when reading at the bottom and preserve the current position after scrolling up, in both Chat and a DM.

### Make the conversation list easy to reach on phones

Opening Direct Messages on a phone can restore the last conversation. The compact picker then shows the selected person's name, which gives little indication that it switches conversations. The original iPhone app opens the searchable list first.

Show the list on entry at phone widths and let the existing Back control return to it from a thread. Keep the two-pane layout at regular widths. Verify entry from Home with a saved last conversation, switching and searching, and returning to the list with an unsent draft. The native prototype uses the SPA's existing list and suppresses last-conversation auto-open at compact widths.

#### Proposed code change

In `viewPings`, decide whether to restore the last conversation using the same compact breakpoint as the layout. At phone widths, an entry without `convoId` renders the existing searchable conversation list. An explicit conversation or message permalink still opens its thread. Give compact threads a Back to conversations action and preserve the filter and list scroll position in the conversation list's history entry.

### Improve sign-in form semantics for password managers

v430 implements the label and autocomplete changes. Actual password autofill in Safari and 1Password on the Mac prototype remains unverified.

1Password Universal Autofill failed in the macOS prototype while the same setup worked in other apps. The hosted sign-in form exposes an unnamed email field in macOS accessibility and marks it as `autocomplete="email"`, although the value is the account username. Associate each visible label with its input and use `autocomplete="username"` for the email step. Preserve `autocomplete="current-password"` on the password step.

Test both steps with 1Password Universal Autofill in the macOS shell and with browser autofill in Safari. This markup correction is worth verifying independently of the reported 1Password field-detection issue in another macOS WKWebView app.

The label and autocomplete changes are implemented in the prototype shell and the local SPA build. Both steps passed the pinned-SPA fixture check. Actual 1Password filling and production deployment remain open.

The corrected fields still did not autofill in the Mac prototype. The Mac-specific 1Password investigation is tracked in the OpenSpec post-evaluation follow-ups.

#### Proposed code change

In `renderLogin`, pair each form label with an input ID. On the email step use `<label for="login-email">…</label><input id="login-email" type="email" name="email" autocomplete="username" …>`. On the password step use an explicit password label and keep `autocomplete="current-password"`. Make sure the second step still submits the account identifier with the password and preserves the existing sign-in and recovery responses.

### Show the exact three-digit count in New

The New badge shows `99+` for every count above 99, although a count such as `999` uses the same number of characters. Show the exact number of topics with unread posts through 999. Verify the Home button and docked New badge at 99, 100, 999, and 1,000, including compact iPhone widths and large text sizes.

#### Proposed code change

Update `nfySetPip` to use `n > 999 ? "999+" : String(n)`. Keep the exact count in the accessible label. Apply the policy to Home New and docked New for You, including their refresh updates.

### Start at the oldest unread message across threads

The live `dcamp.js` v430 sends forum topics from New to `first_unread_cid` through `nfyHref`. On a normal topic open, `viewMessage` can also use the first reply after the last-visit divider. Ordinary opens in `viewPings.openThread` and `viewChat` scroll to the newest message. With several unread messages, the reader has to scroll back to find where to start.

#### Proposed code change

Have `dm_thread` and `chat` return the ID of the oldest unread message or line for the selected conversation or room, captured before opening clears its unread state. Use `viewMessage`'s order of precedence for explicit links and unread targets. Reuse the existing anchor loading paths to fetch older history when needed, and share the final top-alignment logic between forum replies, DMs, and Chat. Align just below the toolbar in topics and at the top of the message pane in DMs and Chat. With no unread target, keep each screen's existing landing behavior.

Verify on the hosted SPA and in the native apps with a long first unread message, an outgoing DM between unread messages, unread history older than the initial page, and a short first unread message near the bottom. Check entry from New, the conversation list, and Chat, plus an explicit link to a different message and a reopen after the thread is read.

### Let members leave regional and roaster forums

The pinned SPA lets members join from discovery. Joined forums disappear from discovery and appear on Home, where the forum chooser offers Open forum and Open chatroom. The opt-in flow provides no Leave control.

Add a Leave action for joined regional and roaster forums. After the service confirms removal, update the member's Home list and make the forum available in discovery again.

Verify that a member can join and then leave each forum type on English and localized sites, that Home and discovery reflect the new state immediately, and that both lists still agree after reload. The native prototype exposes Leave forum on a joined forum’s page. Its fixture verifies removal, retry after failure, and discovery after Home reload.

#### Proposed code change

In `viewProject`, show Leave forum only for a joined opt-in regional or roaster board. Confirm the action, then call `api("project_leave", { id: pid }, "POST")`. On success invalidate the cached Home and discovery membership lists and return to an available route if access changed. On failure keep the board visible and re-enable Leave.

### Keep saved desktop panels from covering Home on phones

The deployed SPA stacks a saved desktop dock above Home at phone widths. The prototype's `src-tauri/src/compact-home.js` hides the dock and pin controls on phones while preserving the preference for wider views. The Android member fixture verified this with a saved dock.

Keep the dock preference but suspend `sbPin` rendering when the layout is compact. Use the existing standalone views for New, Activity, Bookmarks and summaries. Verify Home with a saved dock on iPhone and Android, then reopen at tablet width and verify the saved panel returns.

### Offer Undo after marking an individual New topic read

The SPA's `nfyMarkNow` commits the individual read immediately. The prototype's `frontend/dcamp-new-undo.js` holds that action briefly, offers Undo and then uses the existing read request for the original snapshot. The fixture verifies zero writes on Undo and one write on expiration.

Use the same pending state in the inline and docked lists. Keep Mark all read and non-topic notifications on their existing paths. Verify Undo after a redraw, focus restoration and the single write when the Undo window expires.

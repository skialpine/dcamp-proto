# dcamp SPA improvements

On January 1, 2027, all 32 existing entries were reviewed against the [pinned snapshot](baseline/README.md#spa-source-snapshot). SHA-256 comparison with December 30 found changes to the entry HTML and dcamp.js (v438 to v449). The other eight scripts and styles matched, including dcamp.css v259. The update adds a For Sale forum for used machines listed in the Decent Bazaar, private messages between buyer and seller, and public questions from members who cannot post elsewhere. It also removes the dcamp admin button from person cards. Adminland still manages dcamp admins.

No existing entry was resolved. [Isolate saved drafts by member](#isolate-saved-drafts-by-member) now also covers the draft started by Message the seller privately. The review added one entry, [Quote & reply for For Sale questions](#offer-quote--reply-to-everyone-who-can-comment-in-for-sale). The changed code does not touch the other tracked behaviors, so earlier proposals and pending live checks still apply.

The version notes distinguish the first confirmed bad snapshot from the introduction version. Where earlier snapshots were skipped, the notes give the known range. Items with no verified introduction version omit it.

## SPA bugs

### Isolate saved drafts by member

In v434 through v449, the new-topic, reply, chat and DM draft keys include a destination but no member ID. In v449, Message the seller privately also saves a draft under the same kind of DM key. Signing out leaves them in the same browser storage. Two people using the same browser profile and forum can therefore address the same draft. The introduction version is unknown.

In `dcamp.js`, include the authenticated member ID in each key passed to `draftLoad`, `draftSet`, `draftWire` and `draftClear`. Avoid assigning existing unowned drafts to the next person who signs in. Verify with two fixture accounts in one browser profile. A draft in a shared forum should reappear only for its author.

### Clear stale topic choices when a moderator changes the search

The existing-topic picker was absent in v431 and present by v434. In the pinned v449 source, changing the search leaves old destinations clickable during the 250 ms delay and until the next request finishes. A previous response can also arrive during that delay and repopulate the list.

In `dcamp.js`, increment `qSeq` and clear `results` immediately in the `.hoist-q` input handler. Pass the captured sequence to `searchTopics` and ignore obsolete successes and errors. Verify offline by delaying the first search, entering another query and then clearing the field. Only results for the current query should be selectable. No comment needs to be moved.

### Hide passkey sign-in when the browser cannot use it

First observed in v434 with passkeys.js v2. The December 15 v431 snapshot did not include the passkey button. In an offline Chromium fixture with `PublicKeyCredential` present but `navigator.credentials` unavailable, the button appeared and immediately reported “This browser does not support passkeys.” This simulated partial support has not been confirmed on a physical device.

In `passkeys.js`, expose a shared sign-in capability check for `PublicKeyCredential` and a callable `navigator.credentials?.get`. Use it in both `dcamp.js` → `renderLogin()` and `decent_passkey_login()`. Check `create` separately for registration. Verify that unsupported browsers show only email sign-in, that capable browsers still offer both methods and that canceling leaves email usable.

### Clear the selected DM count after a successful read

In an intercepted WebKit session with the pinned v430 SPA, opening a conversation with three unread messages briefly cleared the badge. When the conversation list returned before the thread read completed, the selected row displayed 3 even after the messages rendered and the aggregate unread count reflected the read. Reversing that order cleared the badge. The other conversation retained its 2 in both cases. The prototype produced the same results. The earliest available snapshot (v406) already has this request ordering in source. The introduction version is unknown.

#### Proposed code change

In `dcamp.js` → `viewPings.select`, keep `markActive(id)` for immediate selection. Move the parallel `loadConversations()` into the successful `openThread` path after `dm_thread` has advanced the read marker and the `openSeq` and connected-thread checks pass. Reuse `convSeq` to discard older list responses. On failure, restore the unread display for the still-current selection. Avoid a second list refresh at other `openThread` call sites. Do not suppress every active-row badge, since new messages may arrive after a read.

Verify the wide conversation list and compact picker with three unread messages in A and two in B. Delay the thread read, then delay the list instead. After A opens, only B should show 2. Also check failed reads, switching quickly from A to B, and a newer arrival after the read. Preserve the search filter, loaded pages and list position.

### Keep the reading position and toolbar steady in compact DMs

In `viewPings` → `loadOlder`, the SPA saves the scroll position before requesting earlier messages. If the reader scrolls down while the request is pending, the response places them near the old request position. On iPhone, the delayed DM composer autofocus can also move the page, and the toolbar can appear below the top of the visible area.

#### Proposed code change

Capture a message offset immediately before prepending the response in `loadOlder` and restore that offset after insertion. For compact threads, keep the conversation header, history and composer in normal document flow. Give the thread a viewport-derived minimum height, and let the history pane flex without expanding to its full content height. Test the toolbar position, scrolling across both ends of the history, and the composer tap and keyboard on iPhone. The fixed-height prototype layout and its focus interception were removed after the physical test still showed a jump at the end and an absent keyboard.

The new `menuFit` in v436 (absent in v434) sets `up` on a dropdown near the bottom of its scroll pane. The v259 stylesheet still positions it below the button. In an isolated 390px WebKit fixture using the deployed function and styles, the menu ended at 456px in a pane ending at 360px. Adding `.am-list.up { top: auto; bottom: calc(100% + 2px); }` to `dcamp.css` moved the bottom to 313px. Verify both opening directions in the last DM and on comments. Check that all actions remain reachable with the keyboard open.

For a wide pasted table, give cells a readable minimum width and let the table scroll sideways. Anchor the sender's `.dm-row .am-list` toward the center of the history pane. Verify that Link, Edit and Delete fit on compact screens, including at the bottom of a conversation. A compact WebKit fixture verified the horizontal menu bounds, Edit and Cancel, and composer focus. Physical keyboard and bottom-of-history behavior remain open.

On the physical iPhone, restoring a draft after a restart exposed a feedback loop in the prototype text scaler. It wrote font styles into Trix’s editable HTML, and Trix repeatedly restored its document and selection. Remotely excluding the editor's descendants stopped the jump with the draft and text-size setting intact. The prototype now scales the editor as a whole and lets formatted text inherit its size. The user verified that scrolling and the software keyboard both work after a cold restart with a saved draft. The shared scaler fix covers all Trix composers on iOS and desktop.

The iOS 27.3 WebKit trace showed that Bold and Italic received touch events without their corresponding mouse events. In the compact toolbar wiring in `setupTrix` and `trixAddScroll`, handle a completed tap on the same button, cancel native synthesis for that tap, and keep horizontal drags available for scrolling the row. The iPhone prototype routes those taps to the existing controls. Verify formatting, link and attachment actions on a phone alongside horizontal toolbar scrolling.

### Keep the active line visible in a long DM draft

On iPhone, after entering enough lines to reach the height cap, the active line can be clipped at the bottom of the composer. The clipping is visible with the keyboard open or closed. The active line also clipped on Mac, including after pressing Return in the middle of existing text. The prototype now loads the same editor-local correction in every native shell. The v430 fixture also reproduced a distinct case after Return at the end of a full composer. On the empty final line, WebKit reports a zero-height collapsed range even though Trix’s placeholder line break has a measurable rectangle. The next typed character makes the range measurable again. The first affected SPA version is unknown.

#### Proposed code change

In `setupTrix`, after native input and Trix-rendered edits such as Return, compare the focused editor’s collapsed selection rectangle with the inner viewport of the scrolling editor. When the collapsed range has zero height and the selection sits immediately before a placeholder line break, measure the break. Scroll the editor itself just enough to reveal the active line. Apply this to capped editors such as `.ping-compose .dc-trix` and `.chat-compose .dc-trix`. Verify Return at the end of a full draft before entering another character, Return within existing text, and keyboard dismissal. Check that neither the page nor message history jumps.

### Open New directly when returning from a topic

When a member opens a topic from New and taps Back, the current SPA renders Home, loads its summary controls, and then restores the inline New list. This delays the destination and can briefly show Home.

Give New its own history destination and render the unread list directly on return. Reuse the existing list, refresh, pagination, and read actions. Restore the user's list position once the relevant rows are available.

Verify that New → topic → Back returns to the list without rendering Home or requesting its summary, and that the viewed topic's read state and unread count update as expected. Check both the in-app Back control and browser Back. For keyboard navigation, place focus on the restored list or its New control so the user can continue without tabbing from the top of the page.

The prototype waits for the inline list before revealing it and restores keyboard focus when a late New refresh replaces the focused row. The shared SPA can preserve focus directly when it redraws the list.

#### Proposed code change

Add a dedicated `/dcamp/new` route and dispatch it directly to a view that mounts `nfyAttach(out, "inline")`. Point Home's New control at this route. Before opening a row, store its topic link and offset relative to the viewport in the New history entry. After the list renders on Back, restore that row and offset, falling back to a nearby row if the topic is now read. After a refresh, restore focus to the equivalent row with `focus({ preventScroll: true })` when the replaced row held focus.

### Check remaining unread counters at large text sizes

CSS v257 made the Activity pill scale and JavaScript v430 added toolbar height observation. Check the remaining unread counters and dock placement at the largest iPad accessibility text size. If another counter clips, give it a font-relative minimum height and padding like `.ra-pip`. Verify with New docked and counts visible.

### Preserve reading position during text reflow

Changing the system text size while reading a long topic shifted the iPad simulator to an earlier reply. Reuse the SPA’s reading-position logic to capture the visible reply or paragraph before fonts reflow and restore it after layout settles. Verify both an increase and a decrease near a reply containing images, with the sidebar docked. A prototype scroll adjustment passed Chromium fixtures but still jumped in the iPad simulator, so it was removed.

The current prototype captures the visible paragraph relative to the sticky header before applying a new native text size. The fixture verifies both scaling directions with browser scroll anchoring disabled. Native verification remains separate.

When the reply editor is focused, keep it visible through reflow while retaining its selection. At the largest iPhone text size, let the composer heading and Add comment button wrap within the panel. The native prototype verified both behaviors on the iPhone simulator.

#### Proposed code change

Wrap SPA-controlled text-size changes in a capture-and-restore helper. Save a stable visible reply or paragraph and its offset below the sticky toolbar, then correct by the offset difference after reflow. Apply the same strategy to externally triggered size changes using the last visible anchor. Cancel pending correction on intentional scrolling or route changes. With a focused `trix-editor`, keep the editor instance and focus, preserve its selected range, and bring the active line into view. Let the composer heading and action row wrap with `flex-wrap: wrap` and allow their text children to shrink with `min-width: 0`.

### Start linked replies below the toolbar

The new Commons URL exposed a prototype compatibility gap after v425 and by v430. The older centering issue was already present in v425.

A large thread opened from New was reported to land more than ten replies before **Since your last visit** in the prototype. The same live thread has yet to be compared in the browser. In an intercepted v430 fixture, `nfyHref` linked to reply 230 while `viewMessage` placed the divider before reply 241 using the returned `last_visit`. The stock SPA and the prototype both opened reply 230. The prototype only changed where that reply sat in the viewport. For New, compare the feed’s `first_unread_cid` with the thread’s first comment after `last_visit` and use the same read snapshot for both. Verify this on a long thread and keep exact reply links from Search and Bookmarks independent of the unread divider.

New opens a topic at its first unread reply. The hosted SPA centers direct replies, so the beginning of a long reply can be above the iPhone viewport. Align all direct replies just below the toolbar and allow enough page scroll for a short final reply to reach that position. Verify a long reply from New, a short reply from Bookmarks, and a late-loading image above the target. The prototype applies this behavior to direct reply links.

A follow-up WebKit comparison used the same exact reply in the stock v430 SPA and the prototype. Both omitted the divider when the thread response had no prior-visit timestamp or no comment newer than that timestamp. Both rendered it when the response described unread comments. This can happen even when New has an exact reply ID. For entry from New, preserve the unread snapshot through the thread request and render the divider from that boundary. Verify the first open, a reopen after marking read, and a thread whose unread boundary would otherwise be outside a collapsed window.

Live Mac diagnostics on December 12 distinguished two cases without a divider. Four first-time topics had no prior visit or target reply and their unread counts included the opening post. Starting at the top was consistent with the feed. For topic 4593, New reported an existing thread with one unread reply (180493). The full response contained that reply but no positive prior visit. The reply landed correctly at 74 pixels and the SPA rendered no divider. When testing a feed-based fallback, preserve the first-time topic behavior and verify the existing thread separately. Both threads with positive prior visits in this sample rendered the expected divider and settled at 74 pixels.

The same WebKit fixture released images above the target both during and after the SPA's correction window. The stock SPA shifted by 450 pixels per image. Its timed corrections recovered the early shift, but images released after the final correction left the target displaced. The prototype recovered the late shift until pointer input disabled its correction. A plain click without scrolling was enough to leave the prototype 450 pixels off target. The logged 18,500-pixel drop in scroll offset is a separate, larger movement that the fixture did not reproduce.

A December 11 Mac diagnostic trace confirmed a separate prototype display issue. In all four recent New opens with a reply ID, the divider pointed to the correct reply but started at 43–44 CSS pixels, behind the toolbar ending at 65 pixels. The reply started at 74 pixels. Five other opens supplied no reply ID and produced no usable boundary sample. In topic 11977, the reply also moved from 74 to 369 pixels after a correct landing, matching a 295-pixel drop in scroll offset. The trace shows no reader-scroll event for that topic and does not identify what moved the viewport.

On December 12 at 08:59 MST, the updated Mac prototype opened topic 11899 from New. Reply 181345 matched the divider, which landed at 74 pixels below the viewport top with the toolbar ending at 65. During initial loading, two image samples showed the scroll offset back at 8,846 from about 10,301 with the divider's document position unchanged. Each was immediately corrected. From the last alignment to the first logged wheel input 1.24 seconds later, the offset fell from 11,111 to 9,654 while the divider moved from 74 to 1,531. Its document position stayed at 11,185 through the remaining samples. No further alignment was logged. The trace cannot distinguish scroll input from a programmatic reset between samples. Compare stock WebKit and the prototype with delayed images and a pause before the first wheel input. Record scroll offsets before and after each correction and at idle, including whether input preceded the movement, before attributing this to the SPA.

#### Proposed code change

In `viewMessage` → `landOnComment`, use `scrollIntoView({ behavior: "auto", block: "start" })` with `scroll-margin-block-start` set from the toolbar height. Size a trailing spacer only when a final target cannot scroll up to that inset. During late layout shifts, compare the reply's top with the inset and correct the offset while the route still matches and the reader has not scrolled. Apply the path to both reply URL forms and Commons discussion links. For entry from New, use the visible divider as the alignment target when it immediately precedes the requested reply. In the prototype, apply the same rule in `frontend/dcamp-reply-anchor.js` and keep correction active after a plain click. Verify that the entire divider and the start of the reply are below the sticky toolbar, that a late scroll reset recovers, and that deliberate scrolling cancels correction.

### Avoid showing the top of the previous topic during navigation

On December 12, selecting a second topic from docked New moved the first topic from 759 pixels to zero. Its divider remained in the document during the transition. The next thread mounted about 1.47 seconds after the scroll call. This is separate from the repeated jumps after landing, which were reproduced in the prototype's font measurement code. The trace does not establish whether the old topic was visible throughout the wait.

A later December 12 Mac trace showed a 12.34-second wait from choosing topic 7335 until its comments mounted. The SPA reset the previous topic to zero 6 ms after selection. Wheel input during the wait still moved the previous divider. The requested reply 181336 then landed with its matching divider 74 pixels from the top. Show a loading indicator during the wait and keep navigation responsive. Separately, topic 15116 opened at zero without a requested reply. The old samples recorded no divider, but the reader saw a divider in a topic that opened at the top. The samples cannot establish which topic showed it or whether it appeared later. A fixture confirmed that a link without a reply ID can still receive a prior visit and display the divider. Compare the feed, response boundary, mounted divider and scroll destination on the next occurrence.

#### Proposed code change

In v449 `dcamp.js`, `dispatch` calls `window.scrollTo(0, 0)` before `viewMessage` receives the next thread. For thread transitions defer the reset until replacement content is mounted, before applying the new thread's saved position, unread divider or exact reply. Verify with a delayed second topic request and a failed request. The previous thread should stay in place while pending and on failure, and successful navigation should still reach the requested reply.

### Recover thread refresh and session expiry in place

A failed refresh can replace the current thread with an error screen and lose the reader’s position. An expired-session reply request can leave the reader on a warning until they reload. The native overlay provides in-place retry and preserves the reply URL on sign-in.

#### Proposed code change

In `viewMessage`, retain the current thread until a refresh succeeds, then restore the visible reply anchor. Route a confirmed session-expiry response through the sign-in handler using the exact same-origin reply URL as the return destination, and stop member polling while signed out. Verify a failed refresh followed by a successful retry, and sign-in from an expired reply link.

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

### Verify saved Basecamp notice templates reopen in the editor

In the offline Basecamp notices fixture, a saved template returned by the mocked `bc_notice_get` sometimes left the Trix editor blank. The fixture enters text directly to verify preview and apply. Reproduce against an approved admin test environment after prototype evaluation. If confirmed, load the saved template after the active editor initializes and surface any load failure. Verify both menu entry and direct-link entry, then check that preview uses the saved text on the first attempt.

#### Proposed code change

If the approved admin test reproduces the issue, update `viewBcNotices` to apply `bc_notice_get` to the connected editor after both the request and Trix initialization complete. Guard against an old view's callback writing into a replacement editor. Let failures reach the existing error UI instead of swallowing them. Keep Preview and Save disabled until the saved template has loaded, then read the current editor value through `tmpl.getHTML()`.

### Trace the ResizeObserver warning when opening a topic from New

The offline New fixture reliably reports `ResizeObserver loop completed with undelivered notifications` in desktop WebKit at both ends of the native simplification audit. The workflow completes, and no visible failure was confirmed.

#### Proposed code change

On December 12, a WebKit fixture recorded the warning intermittently on the docked New → Commons discussion route. The last observer callback before the warning was `fit` in `fitHeadToCluster`, observing both `.react-cluster` and `.head`. This narrows the investigation but does not establish that the warning caused a reading jump.

In `dcamp.js` check whether resetting the header margin and padding inside `fit` resizes an observed element. If confirmed, skip writes that leave its measured state unchanged and defer layout-changing writes to the next animation frame. Verify New → topic → Back in WebKit with both default and larger text, preserving action placement, reply alignment, and list restoration. The fixture should continue reporting unexpected page errors.

### Keep new reaction markers when opening a roundup from Activity

First confirmed in JavaScript v430. JavaScript v425 let the destination clear the roundup after loading it. The regression was introduced after v425 and was present by v430.

Against v430, the Activity fixture lost the new reaction markers on the first visit. The read in `loadActivityInto` can reach the server before the new Reactions page requests `reactions_feed`.

Leave the roundup read in `viewReactions` after it renders the fetched groups. Keep scoped mention reads in `loadActivityInto`. Verify that opening an unread roundup displays new markers on the first visit, clears the bell count, and removes the markers on reload.

### Preserve the reading position when returning to Bookmarks

The prototype's `frontend/dcamp-back-navigation.js` saves visible bookmark links and their offsets before opening a topic or reply. It restores the list position and keyboard focus after the SPA redraws the list. This is covered by the Bookmarks and Back fixtures.

Store the visible bookmark and offset in the Bookmarks history entry. In `viewBookmarks`, restore it after the list renders and focus the matching row with `preventScroll`. Verify browser and in-app Back from a reply opened several screens down. Repeat after removing the saved row and verify that a nearby bookmark is visible.

### Associate the email label with its input

In My settings the visible Email address label does not name the text field. The pinned Settings fixture without the shell fallback found zero textboxes named “Email address” in all three account scenarios. The markup is present in every saved snapshot from v406 through v430. The introduction version is unknown.

In `dcamp.js`, change the Email address label in `viewSettings()` to `<label for="set-email">`. Keep the Change email button separate. Verify that clicking the label focuses the input and that the textbox has the translated accessible name without the prototype overlay, including after reload. No email change is needed.

### Handle Quote & reply on a post without text

v437 adds Quote & reply to the ⋯ menu on posts and replies. On a reply containing only an image, choosing it does nothing: no quote is inserted and the composer does not get focus. Offline Chromium and WebKit fixtures with the pinned snapshot reproduced this. The same item worked on a text post and a text reply. The touch-only quote chip calls the same function and was already present in v436.

In `dcamp.js`, `quoteBlock` returns early when the content has no text. When the text is empty but the block has an author and source, insert only the linked attribution line through `insertQuote` and focus the composer. Otherwise omit the menu item and chip for content without text. Verify with an image-only reply, an attachment-only reply and a text reply. Each visible Quote & reply action should place the caret in the composer.

### Offer Quote & reply to everyone who can comment in For Sale

First observed in v449. Members who cannot post elsewhere can comment on a machine for sale, but the ⋯ menus on the listing and its comments omit Quote & reply. Offline Chromium and WebKit fixtures with `can_post: 0` showed the comment box without the menu item. In source, the touch-only quote chip has the same restriction.

In `dcamp.js`, `viewMessage` shows the comment box when `CAN_POST || projectIsSale(m.project_id)`. Use that same condition for both Quote & reply menu items and for `addQuoteChip` on For Sale topics. Verify as a member with `can_post: 0` that quoting works on a listing and a comment in For Sale, and that the item stays hidden in other forums.

## SPA issues

### Avoid repeated scans when trimming a pasted URL

First observed in v434. In `dcamp.js`, `bareUrlTrim` splits the whole remaining address twice for each unmatched trailing bracket. A long string of closing brackets can stall rendering.

Count each type of opening and closing bracket once, then decrement the closing count as unmatched brackets are trimmed. Verify that a balanced Wikipedia link stays intact, trailing punctuation is excluded, and doubling a long suffix of unmatched brackets takes roughly twice as long.

### Match the de1app installation instructions to the skin count

First observed in the December 15 JavaScript v431 snapshot. The December 13 v431 snapshot lacked these controls. With `de1app_skins: 2`, the button offers multiple skins but the pending note promises to install “this skin” and switch to “it”.

Pass `d.de1app_skins` from `commonsItemParts` to `commonsDe1appNote` in `dcamp.js`. Use localized plural instructions for multiple skins and describe switching only when supported. Verify the note after queuing and reloading single and multiple skins, and confirm that removing the item clears it.

### Reduce the cost of opening a single unread reply in a long topic

On December 12, New reported one unread reply in topic 5796. The Mac trace showed that v430 requested a specific comment and received all 1,348 replies. Fetching and parsing took 3,413 ms, followed by 614 ms until the first landing. The other six requests took 332–441 ms through parsing. This sample does not separate server time from transfer or parsing.

#### Proposed code change

In `viewMessage`, let focused `api("message", { id, c })` requests opt into a bounded range around the target when the backend supports it. Return the unread boundary and earlier/later cursors. Preserve exact links, the divider, and access to the full history. Compare request-to-parse and click-to-landing times on the same long thread with one unread reply, then verify navigation to older and newer replies.

### Make the conversation list easy to reach on phones

Opening Direct Messages on a phone can restore the last conversation. The compact picker then shows the selected person's name, which gives little indication that it switches conversations. The original iPhone app opens the searchable list first.

Show the list on entry at phone widths and let the existing Back control return to it from a thread. Keep the two-pane layout at regular widths. Verify entry from Home with a saved last conversation, switching and searching, and returning to the list with an unsent draft. The native prototype uses the SPA's existing list and suppresses last-conversation auto-open at compact widths.

#### Proposed code change

In `viewPings`, decide whether to restore the last conversation using the same compact breakpoint as the layout. At phone widths, an entry without `convoId` renders the existing searchable conversation list. An explicit conversation or message permalink still opens its thread. Give compact threads a Back to conversations action and preserve the filter and list scroll position in the conversation list's history entry.

### Show the exact three-digit count in New

The New badge shows `99+` for every count above 99, although a count such as `999` uses the same number of characters. Show the exact number of topics with unread posts through 999. Verify the Home button and docked New badge at 99, 100, 999, and 1,000, including compact iPhone widths and large text sizes.

#### Proposed code change

Update `nfySetPip` to use `n > 999 ? "999+" : String(n)`. Keep the exact count in the accessible label. Apply the policy to Home New and docked New for You, including their refresh updates.

### Start at the oldest unread message across threads

The pinned `dcamp.js` v449 sends forum topics from New to `first_unread_cid` through `nfyHref`. On a normal topic open, `viewMessage` can also use the first reply after the last-visit divider. Ordinary opens in `viewPings.openThread` and `viewChat` scroll to the newest message. With several unread messages, the reader has to scroll back to find where to start.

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

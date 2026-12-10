# dcamp SPA improvements

## Keep the forum available when leaving through the account menu

The account menu's **Go back to /support** and **Decent Website** actions replace the current page through `location.href`. In a native shell this can remove the forum toolbar that a member needs to return. Use links for these destinations so browsers can offer their standard link controls and native shells can present a dismissible browser. Verify both actions and return to the same topic and scroll position. The native prototype hands off these two account menu destinations without navigating away from the forum.

## Make the conversation list easy to reach on phones

Opening Direct Messages on a phone can restore the last conversation. The compact picker then shows the selected person's name, which gives little indication that it switches conversations. The original iPhone app opens the searchable list first.

Show the list on entry at phone widths and let the existing Back control return to it from a thread. Keep the two-pane layout at regular widths. Verify entry from Home with a saved last conversation, switching and searching, and returning to the list with an unsent draft. The native prototype uses the SPA's existing list and suppresses last-conversation auto-open at compact widths.

## Open New directly when returning from a topic

When a member opens a topic from New and taps Back, the current SPA renders Home, loads its summary controls, and then restores the inline New list. This delays the destination and can briefly show Home.

Give New its own history destination and render the unread list directly on return. Reuse the existing list, refresh, pagination, and read actions. Restore the user's list position once the relevant rows are available.

Verify that New → topic → Back returns to the list without rendering Home or requesting its summary, and that the viewed topic's read state and unread count update as expected. Check both the in-app Back control and browser Back. For keyboard navigation, place focus on the restored list or its New control so the user can continue without tabbing from the top of the page.

The prototype waits for the inline list before revealing it and restores keyboard focus when a late New refresh replaces the focused row. The shared SPA can preserve focus directly when it redraws the list.

## Improve sign-in form semantics for password managers

1Password Universal Autofill failed in the macOS prototype while the same setup worked in other apps. The hosted sign-in form exposes an unnamed email field in macOS accessibility and marks it as `autocomplete="email"`, although the value is the account username. Associate each visible label with its input and use `autocomplete="username"` for the email step. Preserve `autocomplete="current-password"` on the password step.

Test both steps with 1Password Universal Autofill in the macOS shell and with browser autofill in Safari. This markup correction is worth verifying independently of the reported 1Password field-detection issue in another macOS WKWebView app.

The label and autocomplete changes are implemented in the prototype shell and the local SPA build. Both steps passed the pinned-SPA fixture check. Actual 1Password filling and production deployment remain open.

The corrected fields still did not autofill in the Mac prototype. The Mac-specific 1Password investigation is tracked in the OpenSpec post-evaluation follow-ups.

## Let the sidebar and counters follow text size

At the largest iPad accessibility text size, unread counts can outgrow their fixed-height badges, and the taller header can overlap the top of a docked panel. Let badges grow with their text and update the sidebar offset whenever the header height changes. Verify at standard and accessibility sizes with New docked and unread counts visible.

## Show the exact three-digit count in New

The New badge shows `99+` for every count above 99, although a count such as `999` uses the same number of characters. Show the exact number of topics with unread posts through 999. Verify the Home button and docked New badge at 99, 100, 999, and 1,000, including compact iPhone widths and large text sizes.

## Preserve reading position during text reflow

Changing the system text size while reading a long topic shifted the iPad simulator to an earlier reply. Reuse the SPA’s reading-position logic to capture the visible reply or paragraph before fonts reflow and restore it after layout settles. Verify both an increase and a decrease near a reply containing images, with the sidebar docked. A prototype scroll adjustment passed Chromium fixtures but still jumped in the iPad simulator, so it was removed.

The current prototype captures the visible paragraph relative to the sticky header before applying a new native text size. The fixture verifies both scaling directions with browser scroll anchoring disabled. Native verification remains separate.

When the reply editor is focused, keep it visible through reflow while retaining its selection. At the largest iPhone text size, let the composer heading and Add comment button wrap within the panel. The native prototype verified both behaviors on the iPhone simulator.

## Start linked replies below the toolbar

New opens a topic at its first unread reply. The hosted SPA centers direct replies, so the beginning of a long reply can be above the iPhone viewport. Align all direct replies just below the toolbar and allow enough page scroll for a short final reply to reach that position. Verify a long reply from New, a short reply from Bookmarks, and a late-loading image above the target. The prototype applies this behavior to direct reply links.

## Offer retry when a thread fails to load

In an offline fixture, a failed first request for a reply permalink showed a brief warning and left the page on “Loading the page…”. Reloading reached the intended reply. The original iOS client offers **Try again** and retains the linked reply after recovery. Replace the loading state with an error and a retry action that keeps the original reply destination. Verify that retry reaches the exact reply and that Back still returns to the previous screen.

A failed **Load all messages** request leaves the collapsed thread visible and shows a warning. The SPA disables the button when the request begins and leaves it disabled on failure. Re-enable it after a rejected request. Verify that the same thread and replies remain visible, retry requests the full thread, and successful retry reveals the previously hidden replies.

The native pull-to-refresh handler reloads the document. If the thread request fails after that reload, the previous thread disappears. Provide a thread refresh action that keeps the visible thread and reading position until replacement data arrives. Verify a rejected refresh followed by a successful retry on the same reply.

If a reply request returns an expired-session response, the SPA displays the warning and reaches sign-in after a document reload. Verify that the shared page can enter sign-in when it receives the expiry response, keep the reply URL as the return destination, and avoid continuing member requests under the expired session.

## Restore search filters when returning from a result

Opening a search result and going Back restores the query but resets content types, age, and sort. Store the selected filters with the history entry and apply them before making the search request on return. Verify that using Enter to search, changing filters, opening a reply, and going Back restores the same narrowed results and ordering.

Implemented in the prototype shell and local SPA. The offline check verifies one search request with the saved types and age per return, plus the selected sort and forum facet. The hosted SPA still needs its own implementation.

The shipped Android client's `SearchView` also retains the current results, list position, and any completed Derek answer when returning from a result. Verify whether the shared page can restore those in-session values on Back while refreshing results when the user changes the query or filters.

## Keep compact Search and toolbar controls within the viewport

On the iPhone 17 simulator, Search showed a partially clipped submit button and account control. The pinned SPA with the prototype Back button also placed the account control beyond the edge at 320 CSS pixels. Let the toolbar wrap when its controls need more room, and check that the Search input row can shrink with its container.

Verify the full Search button, account control and menu, and Back control at 320 and 390 CSS pixels. Repeat with large text, a translated interface, and a topic open. The prototype shell now wraps the toolbar at compact widths.

## Restore the Problems status when returning from a topic

Opening a topic from the Solved tab and going Back to Problems resets the status to Unsolved. The Popular filter and selected countries survive, so the returned list can look filtered while showing a different set of topics.

Store the Problems status with the list's history entry and apply it before requesting topics on return. Verify that Solved combined with Popular and Canada and Australia returns with Solved active and the same results after opening a topic and going Back, without requesting the default Unsolved list first.

The prototype restores the saved status after the pinned view renders. Applying it before the first request remains a shared SPA improvement.

## Preserve unsaved comment edits when leaving a thread

In the compact compose fixture, a rejected edit kept the revised text in the inline editor for retry. Using Back with an unsaved edit discarded the revision. Reopening Edit showed the last saved reply.

Keep a separate draft for each signed-in member and edited comment. Restore it when Edit is reopened. Clear it on explicit Cancel or when the server confirms the submitted revision. Verify Back and re-entry, rejection and retry, account and comment isolation, and typing a newer revision while Save is in flight.

The prototype overlay passed these checks in the intercepted compose fixture. The shared deployed SPA still needs the behavior.

## Preserve mention formatting when restoring a draft

Restoring a reply via Back retained the mention and quote attribution links, but Trix added bold formatting to both profile links on reload. Keep the serialized formatting stable when loading draft HTML, including when the author explicitly bolds a mention. Verify a reply with a quote attribution, a regular mention, and a bold mention across Back and reopen, then compare the submitted formatting to the draft.

## Let members leave regional and roaster forums

The pinned SPA lets members join from discovery. Joined forums disappear from discovery and appear on Home, where the forum chooser offers Open forum and Open chatroom. The opt-in flow provides no Leave control.

Add a Leave action for joined regional and roaster forums. After the service confirms removal, update the member's Home list and make the forum available in discovery again.

Verify that a member can join and then leave each forum type, that Home and discovery reflect the new state immediately, and that both lists still agree after reload. The native prototype exposes Leave forum on a joined forum’s page. Its fixture verifies removal, retry after failure, and discovery after Home reload.

## Name settings fields and notification controls for assistive technology

In My settings, Display name and About me have visible labels that are separate from their inputs. The notification checkboxes also lack accessible names identifying the event and channel. Associate the profile labels with their controls and give each notification checkbox a name that includes its row and column.

Verify that the profile fields can be located by their visible labels and that a screen reader announces both the event and channel while tabbing through the notification matrix. Check both posting and read-only member settings. The native prototype adds these names and verifies them in both settings roles.

## Verify saved Basecamp notice templates reopen in the editor

In the offline Basecamp notices fixture, a saved template returned by the mocked `bc_notice_get` sometimes left the Trix editor blank. The fixture enters text directly to verify preview and apply. Reproduce against an approved admin test environment after prototype evaluation. If confirmed, load the saved template after the active editor initializes and surface any load failure. Verify both menu entry and direct-link entry, then check that preview uses the saved text on the first attempt.


## Clear an unread mention when opened from See all activity

Opening a mention from the bell marks that notification read. Opening the same unread row from the full Activity feed navigates to the destination without sending the row’s read IDs. The shipped iOS app marks the row read from either view. Reuse the bell’s read handler when activating a full-feed row. Verify that only that mention clears, unrelated rows stay unread, and Back restores the updated list.

## Announce reaction counts and selection

The shipped iOS app announces each reaction once with its total count and whether the member selected it. Add the equivalent accessible name and pressed state when the SPA renders reaction buttons. Verify a selected reaction, a repeated text note, and an emoji with an overflow count. The native prototype adds these attributes to the hosted page.

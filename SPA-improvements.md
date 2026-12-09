# dcamp SPA improvements

## Open New directly when returning from a topic

When a member opens a topic from New and taps Back, the current SPA renders Home, loads its summary controls, and then restores the inline New list. This delays the destination and can briefly show Home.

Give New its own history destination and render the unread list directly on return. Reuse the existing list, refresh, pagination, and read actions. Restore the user's list position once the relevant rows are available.

Verify that New → topic → Back returns to the list without rendering Home or requesting its summary, and that the viewed topic's read state and unread count update as expected. Check both the in-app Back control and browser Back. For keyboard navigation, place focus on the restored list or its New control so the user can continue without tabbing from the top of the page.

The prototype currently waits for the inline list before showing the view again. The direct route is a follow-up improvement to the shared SPA.

## Improve sign-in form semantics for password managers

1Password Universal Autofill failed in the macOS prototype while the same setup worked in other apps. The hosted sign-in form exposes an unnamed email field in macOS accessibility and marks it as `autocomplete="email"`, although the value is the account username. Associate each visible label with its input and use `autocomplete="username"` for the email step. Preserve `autocomplete="current-password"` on the password step.

Test both steps with 1Password Universal Autofill in the macOS shell and with browser autofill in Safari. This markup correction is worth verifying independently of the reported 1Password field-detection issue in another macOS WKWebView app.

The label and autocomplete changes are implemented in the prototype shell and the local SPA build. Both steps passed the pinned-SPA fixture check. Actual 1Password filling and production deployment remain open.

The corrected fields still did not autofill in the Mac prototype. The Mac-specific 1Password investigation is tracked in the OpenSpec post-evaluation follow-ups.

## Let the sidebar and counters follow text size

At the largest iPad accessibility text size, unread counts can outgrow their fixed-height badges, and the taller header can overlap the top of a docked panel. Let badges grow with their text and update the sidebar offset whenever the header height changes. Verify at standard and accessibility sizes with New docked and unread counts visible.

## Preserve reading position during text reflow

Changing the system text size while reading a long topic shifted the iPad simulator to an earlier reply. Reuse the SPA’s reading-position logic to capture the visible reply or paragraph before fonts reflow and restore it after layout settles. Verify both an increase and a decrease near a reply containing images, with the sidebar docked. A prototype scroll adjustment passed Chromium fixtures but still jumped in the iPad simulator, so it was removed.

## Restore search filters when returning from a result

Opening a search result and going Back restores the query but resets content types, age, and sort. Store the selected filters with the history entry and apply them before making the search request on return. Verify that using Enter to search, changing filters, opening a reply, and going Back restores the same narrowed results and ordering.

Implemented in the prototype shell and local SPA. The offline check verifies one search request with the saved types and age per return, plus the selected sort and forum facet. The hosted SPA still needs its own implementation.

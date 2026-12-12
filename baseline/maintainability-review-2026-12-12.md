# dcamp maintainability and bug review · 2026-12-12 · ea9e827

All 15 findings have been addressed in code. See the [verification record and remaining device checks](parity-matrix.md#december-12-maintainability-review-follow-up). The findings below describe the original revision.

**3 High, 7 Medium, 5 Low.** Fix wide DM Back and account navigation first. The biggest simplification is deleting work the current SPA already does, followed by sharing the few navigation rules that have actually drifted.

Reviewed tracked application sources, native bridges, platform project text, scripts, workflows and all 36 test and helper files. Checked package and lock metadata. Treated binary assets, dependency internals and the nine pinned SPA files as inputs. Traced relevant SPA callers against v430. This supersedes the recommendations in the [earlier review](source-quality-review.md) for current planning.

The offline suite passed 52/52 in 24.9 seconds. Locked offline Rust tests passed 6/6 on Mac. Temporary intercepted Chromium probes used copies of existing fixtures. No production writes, device builds, live notification delivery or CI runs. Paths below use JS and native filenames from `frontend/`, `src-tauri/src/` or the Android app source sets. All line numbers refer to the reviewed commit.

## 1. Architecture & modularity

| ID | Finding | Evidence |
|---|---|---|
| A | **High** · Toolbar Back hides a wide DM conversation for ten seconds. | `dcamp-back-navigation.js:69–77,141,279–282,300` waits for removal of the previous first child. SPA `viewPings` at `dcamp.js:6013–6021` reuses the layout. At 1280 px, A → B → Back loaded A but visibility was hidden at 0.5 and 1.5 s and visible at 10.4 s. Bypassing the wait for a mounted DM layout made A visible by 0.5 s. |
| B | **High** · The account menu can take the member out of dcamp. | `popup-links.js:61–75,90–100` matches buttons by translated text. SPA `paintMeMenu` at `dcamp.js:8811–8824` now renders anchors and stops propagation. An intercepted Support click navigated the same window to /support/ with zero opener calls. The website link uses the same code. Localized navigation can instead be denied by `lib.rs:206–212`. |
| C | **High** · New obscures the matching unread divider. | `dcamp-reply-anchor.js:47–58` aligns the comment. The 32-topic fixture reported reply 230 and unread reply 230, reply top 74, divider top 47 and toolbar bottom 65. The assertion at `tests/new-feed-parity.mjs:227` passes with 18 px obscured. Matches [Mac evidence](../SPA-improvements.md#start-linked-replies-below-the-toolbar). This explains clipping only. Missing server boundaries and later scroll resets remain separate. |
| D | **Medium** · New saves the list after row removal. | `dcamp-back-navigation.js:51–63,216` clears the snapshot between capture and the SPA click handler. A real Playwright click saved 31 of 32 rows. Matching the adjacent dock cleanup saved 32. The neighboring row stayed visible in both runs, so the lost snapshot alone does not prove a jump. |

Keep the SPA's existing conversation renderer, Trix editor and app history entries. Three modules wrap history writes (`compact-conversations.js:35`, `dcamp-back-navigation.js:205`, `dcamp-search-history.js:69`). Share the DM route predicate first. Search writes state before navigation and compact layout updates afterward, so moving all three into a new router would add risk.

## 2. Security & error handling

| ID | Finding | Evidence |
|---|---|---|
| E | **Medium** · French pages lose the offline notice. | `offline-status.js:2–3` hardcodes the English origin despite `lib.rs:60–69`. An offline toggle showed the notice on the default host and no notice on the French host. |
| F | **Medium** · Apple Settings can claim notifications are enabled after permission is revoked. | `push.js:90–96,363` configures once per member. `apple_notification_poll.mm:186–188,278,354–355` skips denied refreshes but returns cached status. Static finding. Verify revoke and restore without a relaunch on a signed build. |
| G | **Medium** · Android remote token refresh has no active-session handoff. | Deployment only. `FcmNotifications.kt:30–32` handles messages, `FcmBridge.kt:57–65` fetches at registration, `push.rs:214–218` returns a cached token. `push.js:137–175` also retains failure backoff after success. Simulate rotation without posting to production. |
| H | **Medium** · A muted Other activity channel can silence all FCM categories after migration. | Deployment only. `AndroidNotificationPoll.kt:36–39,142–146` separates DMs, mentions and replies. `FcmNotifications.kt:21,48–62` uses dcamp_activity for every notification. Verify channel preferences before enabling FCM. |

Preserve native sender checks, the narrow navigation allowlist and account checks on notification delivery. Avoid broadening allowed origins to repair B or E.

## 3. Performance & scalability

| ID | Finding | Recommendation |
|---|---|---|
| I | **Low · simplify** · Default iOS builds poll an absent share extension every two seconds while eligible. | `lib.rs:146`, `share-inbox.js:16,37`, `ios_share_inbox.rs:21–27`. Check bridge class availability once when assembling the script. Preserve per-request origin and foreground checks and acknowledgment for Share builds. |
| J | **Low · simplify** · Undo queries the document once per staged read on every child mutation. | `dcamp-new-undo.js:9,146–152`. When pending is nonempty, read the member once, cancel mismatches, then scan unmarked rows once with pending.has(row.dataset.id). Keep system Undo synchronization outside that condition. No measured latency claim. |

## 4. Readability & maintainability

| ID | Finding | Recommendation |
|---|---|---|
| K | **Medium** · Diagnostics double-count Back and label Forward as Back. | `diagnostics.js:183–186`. One toolbar activation produced landing → back → back → route. Keep the button event for intent. Give popstate a distinct history event in `diagnostics.rs:29–38` and JS. Do not infer direction from popstate alone. |
| L | **Medium** · Share announces an empty result beside a valid recipient. | `dcamp-share-to-dm.js:168–194`. At both 390 and 1280 px, the live status still said “No matching conversations.” beside an enabled Start conversation button. Announce the empty result only after both lookups finish. |
| M | **Low · simplify** · Two accessibility overlays repeat SPA work. | Removing `reaction-accessibility.js:7–32` passed the reaction name, pressed state and redraw checks in `tests/thread-actions-parity.mjs:132–141`. Reducing `settings-accessibility.js:6–35` to the email label passed all three Settings cases. Without the overlay the email field had no accessible name. Keep [the email fallback](../SPA-improvements.md#associate-the-email-label-with-its-input) until fixed upstream. |
| N | **Low · simplify** · Two Kotlin modules list the same eight trusted hosts. | `SharedLinkInbox.kt:128–137` and `AndroidNotificationPoll.kt:47–48`. Derive HTTPS origins from one Kotlin host set. Keep caller-specific ports and paths. |

## 5. Test simplification

| ID | Finding | Recommendation |
|---|---|---|
| O | **Low · simplify** · The popup fixture can miss a new window's first request if interception regresses. | `tests/popup-links.mjs:15,35–38` routes one page and mocks obsolete buttons. Route the context and reject unexpected popups. Use the pinned menu for B. No escaped request observed. |

The wide DM check at `tests/dm-parity.mjs:233–251` runs before injection at line 290 in the offline case. Exercise Back in the existing wide scenario with the overlay installed. In New, check the target's visible edge and the saved list state in the same journey. Keep shared coverage in one fixture per behavior. The slowest file was DM at 8.9 s. Avoid another full platform matrix for these shared behaviors.

## 6. Prioritised action plan

| # | Severity | Item | Effort | Impact/effort |
|---|---|---|---|---|
| 1 | High | A · wide DM Back | S | High |
| 2 | High | B · account links | S | High |
| 3 | High | C · visible unread boundary | M | High |
| 4 | Medium | E · localized offline notice | S | High |
| 5 | Medium | D · pre-click New snapshot | S | High |
| 6 | Medium | L · recipient status | S | High |
| 7 | Medium | K · history diagnostics | S | High |
| 8 | Medium | F · permission status | M | Medium |
| 9 | Medium | G · FCM rotation | M | Deployment |
| 10 | Medium | H · channel migration | M | Deployment |
| 11 | Low | M · delete redundant accessibility work | S | High |
| 12 | Low | O · fixture isolation | S | High |
| 13 | Low | I · skip unavailable inbox | S | Medium |
| 14 | Low | N · shared hosts | S | Medium |
| 15 | Low | J · pending row scan | S | Low |

### Proposed edits for the cited functions

**A and D** · In the toolbar click handler skip the replacement wait for mounted conversations. Preserve the compact exception. Check DM → Home as well as A → B → A. In the New capture handler use the same task boundary as docked New.

```js
if (!document.documentElement.hasAttribute("data-dcamp-compact-dm-thread") &&
    !document.querySelector("#app .pings-layout")) {
  waitForDestination(event.detail === 0);
}
// Replace the openingNew microtask in the capture handler.
setTimeout(() => { openingNew = undefined; }, 0);
```

**B and E** · Replace the account button and translation lookup in the capture listener. Preserve the trusted-event check and Basecamp branch. The temporary probe called the opener once and stayed on A. Reuse the injected forum guard for the offline installer.

```js
const accountItem = event.target.closest?.('#me-dropdown a[href="/support/"], #me-dropdown a[href="/"]');
const url = systemBrowser ? "/dcamp/settings" : accountItem?.href;

// offline-status.js, in the native initialization script
const forum = typeof dcampForumPage === "boolean" ? dcampForumPage
  : location.origin === "https://decentespresso.com";
if (!forum || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;
```

**C** · In the history writer at `dcamp-back-navigation.js:224`, keep New provenance on the destination history entry for both inline and docked clicks, preserving it during same-entry replacement. In the linked-comment branch, use the same target on each correction. Preserve the original reply for highlighting and diagnostics. Search, Bookmarks and conflicting IDs still target the exact comment.

```js
const divider = this.previousElementSibling;
const target = history.state?.dcampFromNew && divider?.id === "since-last-visit"
  ? divider : this;
allowTopAlignment(target);
const result = scrollIntoView.call(target, { ...options, block: "start" });
```

**K and L** · Add History to the Rust EventKind enum before changing the JS popstate record. In findConversations, defer the negative message until eligible recipients have been filtered.

```js
window.addEventListener("popstate", () => record("history"));
// After filtering people, before adding their buttons
status.textContent = eligible.length ? "" : t("No matching conversations.");
```

**F–H** · Refresh Apple authorization without requesting permission on foreground return, including Mac focus changes. Reuse the existing status values. For FCM, route token changes through the existing registration flow when opted in, reset retryAfter on confirmation and preserve failure backoff. Reuse the polling category mapping when the remote payload identifies the category. Respect existing mute preferences and leave unknown categories on Other. Confirm the provider payload before enabling delivery.

Land A/C/D/K together, B/E/O in a separate link and connectivity batch, and L/I in sharing. Group F/G/H/N with notification work. Fold M and J into related UI changes. For each code batch demonstrate the affected behavior, audit the exact staged diff, commit, then verify the appropriate native integrations.

# iOS browser sign-in and the hosted dcamp session

## Prototype status · December 16, 2026

Browser sign-in works without a website cookie exchange. In `98a95b2`, `browser-login.js` selects the signed-in SPA startup path and routes API requests through `apple_login.mm` or `DcampLogin.kt`. Native code holds the bearer token and handles HTTP 401. Existing website sessions and email sign-in remain available. Android uses Auth Tab to keep the callback in the prototype when the original app is installed.

The member confirmed sign-in and persistence across restart on Mac and physical iPhone. The Android emulator showed an existing website session and email fallback. Browser sign-in and restart on a supported Android browser remain unverified. See [AUTH-01](parity-matrix.md#december-16--browser-sign-in-experiment) for fixture coverage and pending checks.

### Language and module checks

The SPA uses website cookies for `/langswitch`. Without cookies the French redirect reaches a signed-out page. On December 16, read-only bootstrap requests with the same native token and no cookies returned HTTP 200 for the same member on the English and French APIs. The French response reported `fr`.

The app checks for a native session on first arrival and reloads once to start the signed-in SPA on that origin. The bridge sends credentials only to the current trusted dcamp host’s `/support/dcamp/api.adp`. Sign-in and revocation stay on the main domain. Language redirects receive no bearer token.

Module discovery at `/support/api/page_modules` returned HTTP 401 without website cookies. Bearer support there remains untested. Use email sign-in for website modules.

## Reference contracts

The initial review compared iOS v1.41 with prototype `17fc4c1`. The [December 16 source pins](README.md#native-source-references--december-16-2026) cover the follow-up on both mobile apps.

- Shipped iOS uses a non-ephemeral `ASWebAuthenticationSession` for Safari-backed sign-in. `Sources/API/OAuthService.swift` sends an authorization-code request with state and S256 PKCE to `/support/oauth2/authorize`. The existing `dcamp-ios` registration uses `dcamp://auth`. The callback supplies the authorization code and state.
- `Sources/API/DcampAPI.swift` exchanges the code and verifier at `POST /support/oauth2/token`, stores the returned access token in Keychain, and sends it as an Authorization bearer header on native API requests. Its URL session disables cookies. The documented bearer adapter in `NATIVE_PLAN.md` supplies identity within a native API request.
- The prototype at `17fc4c1` started at `https://decentespresso.com/dcamp/` from `src-tauri/startup/startup.js`. In the pinned SPA, the server-rendered `DCAMP_AUTHED` flag selects the startup flow, normal API calls send same-origin credentials, and `auth_login` reloads the page after the server sets login cookies. The iOS authentication session returns a callback URL to the app. The callback does not set WKWebView cookies. [Apple authentication session documentation](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession)
- Android opens a Custom Tab in `OAuthManager.kt`, then `DcampApi.kt` exchanges the code and sends bearer-authenticated API requests. Both native apps use the same client and callback.

## Website session and passkeys

A browser callback alone leaves the hosted page signed out. A cookie-only flow would still need a supported handoff, such as a single-use grant redeemed by the WebView over HTTPS. The installed bridge authenticates API requests independently. Neither browser sign-in nor the probes below establish that passkey entry works.

- A signed-out GET of the authorize page with the shipped PKCE parameters returned an email/password form. The public support login reached from [Sign-in methods](https://decentespresso.com/support/signin/) instead included a passkey button. An existing browser session may allow single sign-on. No form, credential or token exchange was submitted.
- SPA v434 calls `decent_passkey_login("/dcamp/")` from `renderLogin`. In `passkeys.js` v2 the browser requests the credential and submits it to the website, then navigates in that browser. The standalone browser's login does not establish the prototype's webview cookies. The public [authorization server metadata](https://decentespresso.com/.well-known/oauth-authorization-server) describes MCP endpoints, not a dcamp handoff. An undocumented server capability remains possible.
- For direct webview passkeys, [Apple](https://developer.apple.com/documentation/authenticationservices/supporting-passkeys/) requires associated domains and [Android](https://developer.android.com/identity/sign-in/credential-manager-webview) requires Digital Asset Links and WebView support. Both Apple association file locations and `/.well-known/assetlinks.json` on decentespresso.com returned HTTP 404. Confirm the actual passkey relying party ID before deployment. For that domain, ask Decent to associate the signed apps. This approach can reuse the existing web login without adding a token exchange.
- Separately, the new `/support/signin/` menu anchor stops event propagation. A local click fixture confirmed that it bypasses the prototype’s account link handler. Include it in the capture-phase account links in `popup-links.js` and verify dismissal returns to dcamp. This navigation change can be done independently of passkey authentication.

## Live OAuth experiment · December 16, 2026

The standalone Mac probe used the same OAuth client, callback and PKCE flow as both native apps. The browser sheet closed without prompting for credentials, consistent with existing Safari sign-in. Callback validation and token exchange succeeded. Native bootstrap returned a member with the bearer token. The exchange left no cookies in the ephemeral HTTP session. A fresh GET of `/dcamp/` in that session without the bearer returned `window.DCAMP_AUTHED = 0;`.

This confirms the existing exchange alone does not sign the prototype into the website in this flow. It does not exclude another server-supported exchange. The test did not enroll or exercise a passkey, copy Safari cookies, or change the installed apps.

### Reproduce on macOS

Run `scripts/oauth-session-probe.sh` with Swift 6 for offline callback checks. Only add `--live` when ready to authenticate against production. The system browser may sign in immediately. The test issues a real API token with a fresh device identifier. It discards the token on exit without persisting it or revoking it on the server. No credential or callback is printed. The probe registers no global URL handler.

The live process exits with 0 for a matching cookie-only website bootstrap, 2 for confirmed signed-out HTML after native success, or 1 for an inconclusive check. This standalone test checks the server response before any webview integration. A positive result would still require testing cookie transfer and relaunch in each platform webview.

## December 16 follow-up · Native bearer bridge to the SPA

The standalone Mac WebKit experiment succeeded without a server change. It used the existing browser OAuth exchange, loaded the pinned v434 document in an isolated nonpersistent WKWebView and selected the signed-in startup path **only in the in-memory copy**. A native handler supplied JSON for a fixed set of read requests. Only native code held the bearer token. No website cookies or global authorization headers were used.

- `scripts/oauth-session-probe.sh --fixture-spa` rendered Home and a populated New list using local data.
- `scripts/oauth-session-probe.sh --live-spa` issues a real token as described above. The live run rendered Home and opened New. The server accepted the SPA's ordinary GET parameters for bootstrap, unread count, activity, conversation summaries and New with the native authorization header and no additional client flag. No unread topics were returned. The inline panel finished without a load error and its topic count matched. The first run omitted the two supplementary requests and required a nonempty list, so it could not confirm the empty state.
- Both modes use the local snapshot with external resources blocked and a one-use allowlist. Only a successful Home render followed by a matching New panel returns 0. The helper never opens an individual topic or conversation. It does not exercise passkey entry or install a login option.

The probe covered reads only. The installed prototype results above are separate. Use intercepted fixtures for writes and check cookie-dependent features separately. Keep privileged requests scoped to trusted top-level dcamp pages and explicit endpoints. Never pass a token to page scripts or forward it through redirects.

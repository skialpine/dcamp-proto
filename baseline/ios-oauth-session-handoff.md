# iOS browser sign-in and the hosted dcamp session

Reviewed shipped iOS commit `e0091ba` and prototype commit `17fc4c1`. The OAuth service, API exchange, and configuration files were also unchanged at the local iOS checkout `ef647bd`.

## Existing contracts

- Shipped iOS uses a non-ephemeral `ASWebAuthenticationSession` for Safari-backed sign-in. `Sources/API/OAuthService.swift` sends an authorization-code request with state and S256 PKCE to `/support/oauth2/authorize`. The existing `dcamp-ios` registration uses `dcamp://auth`. The callback supplies the authorization code and state.
- `Sources/API/DcampAPI.swift` exchanges the code and verifier at `POST /support/oauth2/token`, stores the returned access token in Keychain, and sends it as an Authorization bearer header on native API requests. Its URL session disables cookies. The documented bearer adapter in `NATIVE_PLAN.md` supplies identity within a native API request.
- The prototype starts at `https://decentespresso.com/dcamp/` from `src-tauri/startup/startup.js`. In the pinned SPA, the server-rendered `DCAMP_AUTHED` flag selects the startup flow, normal API calls send same-origin credentials, and `auth_login` reloads the page after the server sets login cookies. The iOS authentication session returns a callback URL to the app. The prototype's WKWebView requires its own authenticated website session. [Apple authentication session documentation](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession)

## Dependency before adding a sign-in control

The reviewed contracts provide no supported exchange that establishes the hosted website session in the prototype's WKWebView. The native API bearer alone leaves the hosted page booting as signed out. A prototype callback registration alone would leave the same gap.

Confirm an existing server-supported handoff or add a contract that authorizes the prototype's client and callback and issues a short-lived, single-use grant for its hosted website session. The app must be able to redeem that grant through an HTTPS request from its WKWebView so the server sets its normal login cookies in that WebView and returns the user to an allowed dcamp route. Bind the grant to the login transaction and intended client and origin. Keep authorization codes, bearer tokens, and session cookies out of SPA JavaScript. Test that normal hosted bootstrap, API calls, relaunch, language switching, and sign-out work, and that a canceled or invalid handoff leaves the current session intact.

This review used source and the pinned SPA snapshot. No authenticated production requests, client registrations, or server modifications were performed.

## December 16, 2026 · Passkey follow-up on both mobile apps

Reviewed [iOS 1.42](https://github.com/johnbuckman/dcamp-ios/tree/a39db273a8666aff348e634687168d935a765d0b) and [Android 0.5.6](https://github.com/johnbuckman/dcamp-android/tree/9f46a8f4b833adc72d98ab6385d6a5d706350c0b). Both use the same client and callback above. Android opens a Custom Tab in `OAuthManager.kt`, then `DcampApi.kt` exchanges the code and sends bearer-authenticated API requests. Neither app demonstrates an authenticated SPA in an embedded browser.

- A signed-out GET of the authorize page with the shipped PKCE parameters returned an email/password form. The public support login reached from [Sign-in methods](https://decentespresso.com/support/signin/) instead included a passkey button. An existing browser session may allow single sign-on. No form, credential or token exchange was submitted.
- SPA v434 calls `decent_passkey_login("/dcamp/")` from `renderLogin`. In `passkeys.js` v2 the browser requests the credential and submits it to the website, then navigates in that browser. The standalone browser's login does not establish the prototype's webview cookies. The public [authorization server metadata](https://decentespresso.com/.well-known/oauth-authorization-server) describes MCP endpoints, not a dcamp handoff. An undocumented server capability remains possible.
- For direct webview passkeys, [Apple](https://developer.apple.com/documentation/authenticationservices/supporting-passkeys/) requires associated domains and [Android](https://developer.android.com/identity/sign-in/credential-manager-webview) requires Digital Asset Links and WebView support. Both Apple association file locations and `/.well-known/assetlinks.json` on decentespresso.com returned HTTP 404. Confirm the actual passkey relying party ID before deployment. For that domain, ask Decent to associate the signed apps. This approach can reuse the existing web login without adding a token exchange.
- Separately, the new `/support/signin/` menu anchor stops event propagation. A local click fixture confirmed that it bypasses the prototype’s account link handler. Include it in the capture-phase account links in `popup-links.js` and verify dismissal returns to dcamp. This navigation change can be done independently of passkey authentication.

## Live OAuth experiment · December 16, 2026

The standalone Mac probe used the same OAuth client, callback and PKCE flow as both native apps. The browser sheet closed without prompting for credentials, consistent with existing Safari sign-in. Callback validation and token exchange succeeded. Native bootstrap returned a member with the bearer token. The exchange left no cookies in the ephemeral HTTP session. A fresh GET of `/dcamp/` in that session without the bearer returned `window.DCAMP_AUTHED = 0;`.

This confirms the existing exchange alone does not sign the prototype into the website in this flow. It does not exclude another server-supported exchange. The test did not enroll or exercise a passkey, copy Safari cookies, or change the installed apps. Keep the current login until a cookie-only web bootstrap confirms the same member. Ask Decent whether the native client can already redeem a one-time login grant for a website session.

### Reproduce on macOS

Run `scripts/oauth-session-probe.sh` with Swift 6 for offline callback checks. Only add `--live` when ready to authenticate against production. The system browser may sign in immediately. The test issues a real API token with a fresh device identifier. It discards the token on exit without persisting it or revoking it on the server. No credential or callback is printed. The probe registers no global URL handler.

The live process exits with 0 for a matching cookie-only website bootstrap, 2 for confirmed signed-out HTML after native success, or 1 for an inconclusive check. This standalone test checks the server response before any webview integration. A positive result would still require testing cookie transfer and relaunch in each platform webview.

## December 16 follow-up · Native bearer bridge to the SPA

The standalone Mac WebKit experiment succeeded without a server change. It used the existing browser OAuth exchange, loaded the pinned v434 document in an isolated nonpersistent WKWebView and selected the signed-in startup path **only in the in-memory copy**. A native handler supplied JSON for a fixed set of read requests. Only native code held the bearer token. No website cookies or global authorization headers were used.

- `scripts/oauth-session-probe.sh --fixture-spa` rendered Home and a populated New list using local data.
- `scripts/oauth-session-probe.sh --live-spa` issues a real token as described above. The live run rendered Home and opened New. The server accepted the SPA's ordinary GET parameters for bootstrap, unread count, activity, conversation summaries and New with the native authorization header and no additional client flag. No unread topics were returned. The inline panel finished without a load error and its topic count matched. The first run omitted the two supplementary requests and required a nonempty list, so it could not confirm the empty state.
- Both modes use the local snapshot with external resources blocked and a one-use allowlist. Only a successful Home render followed by a matching New panel returns 0. The helper never opens an individual topic or conversation. It does not exercise passkey entry or install a login option.

The direct cookie exchange remains unsupported in the tested path. A bearer bridge is a separate viable option for these reads. Before enabling it in the app, verify a production callback that coexists with the original apps, token storage and revocation, fallback on expiry, and the full request inventory including uploads, private media, streams and cookie-only features. Use intercepted fixtures for writes. Restrict privileged requests to trusted top-level dcamp pages and explicit endpoints. Never pass a token to page scripts or forward it through redirects.

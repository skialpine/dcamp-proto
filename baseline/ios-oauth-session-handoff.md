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

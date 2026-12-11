# Startup HTTP status

The startup page uses a cross-origin HEAD request with `mode: "no-cors"`.
Chromium gives the page an opaque response even when the server returns 503.
An offline Playwright route returning 503 for both HEAD and GET reproduced the
startup page being replaced by the intercepted HTTP error page.

The locked Tauri 2.13.0 `PageLoadPayload` exposes only the URL and a
`Started` or `Finished` event from Wry 0.58.2. The navigation filter runs
before the response. These hooks cannot distinguish an HTTP error from a
successful document load across all supported webviews.

A signed-out header check with the bundled origin returned HTTP 404 for HEAD
and HTTP 200 for GET, with no Access-Control-Allow-Origin header. A CORS HEAD
check would therefore fail during normal startup. A self-contained option is a native command
restricted to the bundled startup page in the main webview. Give it no URL
argument and probe only the fixed HTTPS startup destination using GET with no cookies,
an eight-second total deadline, and a 2xx success requirement. Reject redirects
unless a verified canonical redirect is required and constrained to the
same destination origin. Return a boolean to the startup script and keep
its Retry and reconnect behavior on failure.

Verify with intercepted or loopback 503, transport failure, timeout, and 200
responses. Only the successful response should replace the startup history entry in that fixture.

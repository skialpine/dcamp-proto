# Startup HTTP status

The previous startup page used a cross-origin HEAD request with `mode: "no-cors"`.
The fulfilled response was opaque, so an HTTP 503 could replace the retry screen.
The deployed endpoint also returned 404 for a signed-out HEAD and 200 for GET,
with no Access-Control-Allow-Origin header on either response.

The bundled startup screen now asks the main native WebView to check the fixed
dcamp URL with GET and an eight-second deadline. The probe uses system certificate trust on Apple and desktop platforms and
public TLS roots on Android. It omits cookies and rejects redirects. The command accepts no destination argument
and is available only on the bundled startup page. The WebView opens dcamp through
its existing navigation after a successful status.

A loopback test exercises 200, 503, and redirect responses. The intercepted UI
fixture also checks that a negative probe leaves Retry available, and that a later
successful probe replaces the startup history entry. Repeat the airplane mode
reconnect check on a physical device when testing the installed build.

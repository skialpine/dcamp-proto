(() => {
  const status = document.getElementById("connection");
  const retry = document.getElementById("retry");
  const destination = "https://decentespresso.com/dcamp/";
  let reconnectTimer;
  let navigating = false;

  async function connect() {
    if (navigating) return;
    if (!navigator.onLine) {
      if (reconnectTimer !== undefined) return;
      status.textContent = "You’re offline. dcamp will open when you reconnect.";
      retry.hidden = false;
      // The webview can miss the online event while Control Center is open.
      reconnectTimer = window.setInterval(connect, 1500);
      return;
    }

    navigating = true;
    window.clearInterval(reconnectTimer);
    reconnectTimer = undefined;
    status.textContent = "Connecting…";
    retry.hidden = true;
    const probe = new AbortController();
    const timeout = window.setTimeout(() => probe.abort(), 8000);
    try {
      // Link status alone can't tell whether the app server is reachable.
      await fetch(destination, { method: "HEAD", mode: "no-cors", credentials: "omit",
        cache: "no-store", signal: probe.signal });
      location.replace(destination);
    } catch {
      navigating = false;
      status.textContent = "Couldn’t connect to dcamp.";
      retry.hidden = false;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  retry.addEventListener("click", connect);
  window.addEventListener("online", connect);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") connect();
  });
  connect();
})();

(() => {
  const status = document.getElementById("connection");
  const retry = document.getElementById("retry");
  let reconnectTimer;
  let navigating = false;

  function connect() {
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
    status.textContent = "Connecting…";
    retry.hidden = true;
    location.replace("https://decentespresso.com/dcamp/");
  }

  retry.addEventListener("click", connect);
  window.addEventListener("online", connect);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") connect();
  });
  connect();
})();

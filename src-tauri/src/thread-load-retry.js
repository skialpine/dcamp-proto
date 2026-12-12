(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  // Let the hosted page run its normal sign-in flow when the thread reports an expired session.
  const signInReloadKey = "dcampThreadSignInReload";
  const fetchPage = window.fetch;
  window.fetch = async function (input, options) {
    const href = location.href;
    const diagnostics = typeof dcampDiagnostics !== "undefined" && dcampDiagnostics;
    const inspect = diagnostics && diagnostics.observeApi(input, options);
    const response = await fetchPage.call(this, input, options);
    if (inspect) diagnostics.observeJson(response, inspect);
    if (response.status !== 401 || href !== location.href ||
        typeof input !== "string" || (options?.method ?? "GET") !== "GET" ||
        document.querySelector("#app .msg-detail")) return response;

    const request = new URL(input, href);
    const thread = window.dcampApp?.state().msg_id;
    if (request.origin !== location.origin || request.pathname !== "/support/dcamp/api.adp" ||
        request.searchParams.get("action") !== "message" ||
        !thread || request.searchParams.get("id") !== String(thread)) return response;

    // Carry the guard through reload so a stale signed-in page can still offer manual retry.
    try {
      if (sessionStorage.getItem(signInReloadKey) !== href) {
        sessionStorage.setItem(signInReloadKey, href);
        location.reload();
      }
    } catch {
      // If session storage is unavailable, leave the normal recovery button available.
    }
    return response;
  };

  document.addEventListener("DOMContentLoaded", () => {
    if (window.DCAMP_AUTHED === 0) {
      try { sessionStorage.removeItem(signInReloadKey); } catch {}
    }
    const content = document.getElementById("app");
    if (!content) return;

    new MutationObserver((records) => {
      const app = window.dcampApp;
      if (!/^\/message\/\d+(?:\?|$)/.test(app?.state().token ?? "")) return;
      const warned = records.some(record => Array.from(record.addedNodes).some(node =>
        node.nodeType === Node.ELEMENT_NODE && node.matches("body > .toast-warn")
      ));
      if (!warned) return;

      // The SPA keeps the collapsed thread on failure but leaves its button disabled.
      const loadAll = content.querySelector(".comments .load-all-msgs:disabled");
      if (loadAll) {
        loadAll.disabled = false;
        return;
      }
      if (content.querySelector(".msg-detail, .dcamp-thread-retry")) return;

      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn primary dcamp-thread-retry";
      retry.textContent = app.t("Try again");
      retry.addEventListener("click", () => {
        retry.disabled = true;
        location.reload();
      });
      const notice = document.createElement("div");
      notice.className = "empty";
      const status = document.createElement("p");
      status.setAttribute("role", "status");
      status.textContent = app.t("Couldn’t load this thread.");
      notice.append(status, retry);
      content.replaceChildren(notice);
    }).observe(document.body, { childList: true });
  }, { once: true });
})();

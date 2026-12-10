(() => {
  if (location.origin !== "https://decentespresso.com") return;

  document.addEventListener("DOMContentLoaded", () => {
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

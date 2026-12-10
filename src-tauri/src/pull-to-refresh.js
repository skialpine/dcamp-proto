(() => {
  if ((typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") ||
      !/^\/dcamp(?:\/|$)/.test(location.pathname)) return;
  const app = document.getElementById("app");
  if (!app || app.getAttribute("aria-busy") === "true" ||
      document.querySelector("#modal-overlay:not(.hidden), #lightbox:not(.hidden), dialog[open]")) return;

  // A docked feed keeps its own refresh button while the main pane shows a topic.
  const selector = /^\/dcamp\/?$/.test(location.pathname)
    ? "#dc-sidebar .dc-sb-refresh, #app .nfy-out .nfy-retry"
    : "#app .nfy-out .nfy-retry";
  const refresh = [...document.querySelectorAll(selector)]
    .find((button) => button.getClientRects().length);
  if (refresh) {
    refresh.click();
    return;
  }

  const inlineNew = app.querySelector(".home-summary .nfy-go[aria-expanded=true]");
  if (inlineNew) {
    // Reopening New uses the SPA's own refresh and keeps Home in place.
    const offset = window.scrollY;
    inlineNew.click();
    inlineNew.click();
    window.scrollTo({ top: offset, behavior: "instant" });
    return;
  }

  // The hosted composer saves drafts on a timer and may be uploading a file.
  // Leave focused editors, unsent content, and visible account fields intact.
  const editing = [...app.querySelectorAll("trix-editor")].some((editor) =>
    editor.contains(document.activeElement) ||
    editor.textContent.trim() ||
    editor.querySelector("figure, [data-trix-attachment]"),
  );
  const form = [...app.querySelectorAll("form, input:not([type=file]), textarea, [contenteditable=true]:not(trix-editor)")]
    .some((field) => field.getClientRects().length);
  if (editing || form) return;

  if (!window.dispatchEvent(new Event("dcamp-refresh-thread", { cancelable: true }))) return;
  setTimeout(() => location.reload(), 0);
})();

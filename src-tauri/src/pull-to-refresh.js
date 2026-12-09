(() => {
  if (location.origin !== "https://decentespresso.com" ||
      !/^\/dcamp(?:\/|$)/.test(location.pathname)) return;
  const app = document.getElementById("app");
  if (!app || app.getAttribute("aria-busy") === "true") return;

  // The hosted composer saves drafts on a timer and may be uploading a file.
  // Leave editors, account forms, and dialogs intact.
  if (app.querySelector("trix-editor, form, input, textarea, [contenteditable=true]") ||
      document.querySelector("#modal-overlay:not(.hidden)")) return;

  const refresh = [...document.querySelectorAll("#dc-sidebar .dc-sb-refresh, .nfy-out .nfy-retry")]
    .find((button) => button.getClientRects().length);
  if (refresh) refresh.click();
  else setTimeout(() => location.reload(), 0);
})();

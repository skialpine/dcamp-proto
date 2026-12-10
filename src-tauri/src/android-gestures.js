if ((typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") ||
    !/^\/dcamp(?:\/|$)/.test(location.pathname)) return;

window.addEventListener("dcamp-android-back", (event) => {
  const overlay = document.querySelector(
    "dialog[open], #modal-overlay:not(.hidden), #lightbox:not(.hidden), .dc-pop",
  );
  if (overlay) {
    event.preventDefault();
    if (overlay instanceof HTMLDialogElement && overlay.id !== "dcamp-share-to-dm") {
      if (typeof overlay.requestClose === "function") overlay.requestClose();
      else if (overlay.dispatchEvent(new Event("cancel", { cancelable: true }))) overlay.close();
    } else {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    }
    return;
  }

  const actions = document.querySelector(".am-list:not(.hidden)");
  if (actions) {
    event.preventDefault();
    actions.classList.add("hidden");
    return;
  }

  const back = document.querySelector(".dcamp-prototype-back:not([hidden])");
  if (window.DCAMP_AUTHED && back) {
    event.preventDefault();
    back.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  }
});

let start;
window.addEventListener("touchstart", (event) => {
  start = undefined;
  if (event.touches.length !== 1 || window.scrollY > 0 || event.target.closest?.(
    "dialog, input, textarea, select, trix-editor, [contenteditable]",
  )) return;

  // Pulls inside independently scrolling panels belong to those panels.
  if (event.composedPath().some((node) =>
    node instanceof HTMLElement && node !== document.scrollingElement &&
    node.scrollHeight > node.clientHeight &&
    /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)
  )) return;

  const touch = event.touches[0];
  start = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
}, { passive: true });

window.addEventListener("touchcancel", () => { start = undefined; }, { passive: true });

window.addEventListener("touchend", (event) => {
  const origin = start;
  start = undefined;
  if (!origin || event.touches.length || window.scrollY > 0) return;
  const touch = [...event.changedTouches].find((item) => item.identifier === origin.id);
  if (!touch) return;
  const down = touch.clientY - origin.y;
  if (down >= 72 && down >= 2 * Math.abs(touch.clientX - origin.x)) refreshDcamp();
}, { passive: true });

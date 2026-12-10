(() => {
  if (!dcampForumPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  let gesture;
  let hold;
  let completed;
  let menu;

  function cancelGesture() {
    clearTimeout(hold);
    gesture = undefined;
  }

  function markRead(row) {
    row.querySelector(".nfy-mark:not(:disabled)")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
    );
  }

  function openAction(row) {
    if (!row.isConnected || !row.querySelector(".nfy-mark:not(:disabled)")) return;
    menu?.close();
    const dialog = document.createElement("dialog");
    menu = dialog;
    dialog.id = "dcamp-new-row-actions";
    const title = document.createElement("strong");
    title.id = "dcamp-new-row-action-title";
    title.textContent = row.querySelector(".nfy-a")?.textContent.trim() || window.dcampApp.t("New");
    dialog.setAttribute("aria-labelledby", title.id);
    const action = document.createElement("button");
    action.type = "button";
    action.className = "btn";
    action.textContent = window.dcampApp.t("Mark read");
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn";
    cancel.textContent = window.dcampApp.t("Cancel");
    action.addEventListener("click", () => {
      dialog.close();
      markRead(row);
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    dialog.append(title, document.createElement("br"), action, cancel);
    document.body.append(dialog);
    dialog.showModal();
  }

  document.addEventListener("touchstart", event => {
    cancelGesture();
    completed = undefined;
    if (event.touches.length !== 1 || event.target.closest?.("button, input, textarea, [contenteditable]")) return;
    const row = event.target.closest?.(".nfy-out .nfy-row");
    if (!row?.querySelector(".nfy-mark:not(:disabled)")) return;
    const touch = event.touches[0];
    if (dcampNewIos && (touch.clientX < 25 || touch.clientX > innerWidth - 25)) return;
    gesture = { row, x: touch.clientX, y: touch.clientY };
    if (!dcampNewIos) {
      hold = setTimeout(() => {
        completed = row;
        openAction(row);
        cancelGesture();
      }, 500);
    }
  }, { passive: true });

  document.addEventListener("touchmove", event => {
    if (!gesture) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || Math.abs(touch.clientY - gesture.y) > 20 ||
        (!dcampNewIos && Math.abs(touch.clientX - gesture.x) > 12)) cancelGesture();
  }, { passive: true });

  document.addEventListener("touchcancel", cancelGesture, { passive: true });
  document.addEventListener("touchend", event => {
    const start = gesture;
    cancelGesture();
    if (!start || !dcampNewIos || event.touches.length || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const trailing = getComputedStyle(start.row).direction === "rtl" ? 1 : -1;
    if ((touch.clientX - start.x) * trailing < 65 || Math.abs(touch.clientY - start.y) > 20) return;
    event.preventDefault();
    markRead(start.row);
  }, { passive: false });

  document.addEventListener("contextmenu", event => {
    if (!dcampNewIos && (gesture?.row || completed)?.contains(event.target)) event.preventDefault();
  });
  document.addEventListener("click", event => {
    if (event.detail === 0 || !completed?.contains(event.target)) return;
    completed = undefined;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
})();

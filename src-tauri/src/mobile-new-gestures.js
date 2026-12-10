(() => {
  if (!dcampForumPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  let gesture;
  let hold;
  let completed;
  let menu;
  const finishing = new WeakSet();

  if (dcampNewIos) {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = `
        .nfy-out .nfy-list { overflow-x: clip; }
        .nfy-out .nfy-row { position: relative; touch-action: pan-y pinch-zoom; }
        .dcamp-new-swipe-label {
          position: absolute;
          inset-block: 0;
          inset-inline-start: 100%;
          inline-size: 100%;
          display: flex;
          align-items: center;
          padding-inline-start: .5rem;
          color: white;
          background: #2e713f;
          font-weight: 600;
          pointer-events: none;
        }
      `;
      document.head.append(style);
    }, { once: true });
  }

  function cancelGesture(event) {
    clearTimeout(hold);
    if (gesture?.dragging) gesture.row.style.removeProperty("translate");
    if (event?.type !== "touchend") gesture?.label?.remove();
    gesture = undefined;
  }

  function settleSwipe(start, mark) {
    const { row, direction, offset, label } = start;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishing.add(row);
      const destination = mark ? direction * row.getBoundingClientRect().width : 0;
      const animation = row.animate(
        [{ translate: `${offset}px` }, { translate: `${destination}px` }],
        { duration: 160, easing: "ease-out" },
      );
      animation.addEventListener("finish", () => {
        finishing.delete(row);
        label.remove();
        if (mark && row.isConnected) markRead(row);
      }, { once: true });
      animation.addEventListener("cancel", () => {
        finishing.delete(row);
        label.remove();
      }, { once: true });
    } else {
      label.remove();
      if (mark) markRead(row);
    }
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
    if (event.touches.length !== 1) return;
    const row = event.target.closest?.(".nfy-out .nfy-row");
    if (!row?.querySelector(".nfy-mark:not(:disabled)") || finishing.has(row)) return;
    const control = event.target.closest("button, input, textarea, [contenteditable]");
    if (control && !(dcampNewIos && control.matches(".nfy-mark"))) return;
    const touch = event.touches[0];
    const direction = dcampNewIos && getComputedStyle(row).direction === "rtl" ? 1 : -1;
    const leadingEdge = direction === 1 ? innerWidth - touch.clientX : touch.clientX;
    if (dcampNewIos && leadingEdge < 25) return;
    gesture = { row, direction, x: touch.clientX, y: touch.clientY };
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
    if (event.touches.length !== 1) {
      cancelGesture();
      return;
    }
    const touch = event.touches[0];
    const dx = touch.clientX - gesture.x;
    const dy = Math.abs(touch.clientY - gesture.y);
    if (!dcampNewIos) {
      if (dy > 20 || Math.abs(dx) > 12) cancelGesture();
      return;
    }
    const distance = dx * gesture.direction;
    if (!gesture.dragging) {
      if ((dy > 10 && dy >= Math.abs(dx)) || distance < -10) {
        cancelGesture();
        return;
      }
      if (distance <= Math.max(10, dy)) return;
      gesture.dragging = true;
      const label = document.createElement("span");
      label.className = "dcamp-new-swipe-label";
      label.setAttribute("aria-hidden", "true");
      label.textContent = window.dcampApp.t("Mark read");
      gesture.label = label;
      gesture.row.append(label);
    }
    event.preventDefault();
    gesture.offset = gesture.direction * Math.max(distance, 0);
    gesture.row.style.translate = `${gesture.offset}px`;
  }, { passive: !dcampNewIos });

  document.addEventListener("touchcancel", cancelGesture, { passive: true });
  document.addEventListener("touchend", event => {
    const start = gesture;
    if (!start?.dragging || event.touches.length || event.changedTouches.length !== 1) {
      cancelGesture();
      return;
    }
    cancelGesture(event);
    const touch = event.changedTouches[0];
    event.preventDefault();
    settleSwipe(start, (touch.clientX - start.x) * start.direction >= 65);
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

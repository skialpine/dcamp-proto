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

// Keep the SPA's own row actions. They update New and clear linked mentions
// before routing to the unread reply, even after Home replaces the list.
function dcampInstallTopicSwipe(prepareNew) {
  if (!dcampForumPage) return null;
  const threshold = 75;
  let topics = [];
  let swipe;
  const controls = "input, textarea, select, button, trix-editor, [contenteditable], video, audio, iframe";
  function nextTopic() {
    const current = history.state?.dcampPrototypeNewTopic;
    if (!current || !window.getSelection()?.isCollapsed ||
        document.activeElement?.matches(controls) ||
        document.querySelector("dialog[open], #modal-overlay:not(.hidden), #lightbox:not(.hidden), .dc-pop, .am-list:not(.hidden)")) return;
    const index = topics.findIndex(link => link.hash === current);
    return index < 0 ? null : topics[index + 1];
  }

  function reset() {
    swipe?.hint?.remove();
    swipe = null;
  }

  document.addEventListener("touchstart", event => {
    reset();
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.clientX < 25 || touch.clientX > innerWidth - 25 ||
        !event.target.closest?.("#app .msg-detail, #app .comment") ||
        event.target.closest(controls)) return;
    const next = nextTopic();
    if (!next || event.composedPath().some(node => node instanceof HTMLElement &&
        node.scrollWidth > node.clientWidth && /^(auto|scroll)$/.test(getComputedStyle(node).overflowX))) return;
    swipe = { next, x: touch.clientX, y: touch.clientY };
  }, { passive: true });

  document.addEventListener("touchmove", event => {
    if (!swipe) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1) return reset();
    const dx = swipe.x - touch.clientX;
    const dy = Math.abs(touch.clientY - swipe.y);
    if (dx < -10 || dy > 40 || (dy > 10 && dy >= dx)) return reset();
    if (dx < 10 || dx <= dy) return;
    if (event.cancelable) event.preventDefault();
    if (!swipe.hint) {
      const hint = document.createElement("div");
      const title = swipe.next.querySelector(".act-title")?.textContent || "";
      hint.textContent = window.dcampApp.t("Next") + " › " + title;
      hint.style.cssText = "position:fixed;right:1rem;top:45%;z-index:10000;max-width:75vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:.6rem 1rem;background:#245831;color:white;border-radius:1rem;pointer-events:none";
      document.body.append(hint);
      swipe.hint = hint;
    }
    swipe.hint.style.opacity = dx >= threshold ? "1" : ".65";
  }, { passive: false });
  document.addEventListener("touchcancel", reset, { passive: true });
  document.addEventListener("touchend", event => {
    const start = swipe;
    reset();
    if (!start || event.touches.length || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    if (start.x - touch.clientX < threshold || Math.abs(touch.clientY - start.y) > 40 ||
        start.next !== nextTopic()) return;
    event.preventDefault();
    prepareNew(start.next);
    start.next.click();
  }, { passive: false });

  return link => {
    if (link.isConnected) {
      const list = link.closest(".nfy-list");
      const selector = '.nfy-row[data-id^="t"]:not([data-dcamp-read-pending]) .nfy-a[href^="#/message/"]';
      topics = list ? [...list.querySelectorAll(selector)] : [];
    }
    return topics.includes(link) ? link.hash : null;
  };
}

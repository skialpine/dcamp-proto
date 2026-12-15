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
  const editors = "input, textarea, select, trix-editor, [contenteditable]";
  const controls = editors + ", button, video, audio, iframe, .composer, .gutter-handle";
  function trace(outcome) {
    if (typeof dcampDiagnostics !== "undefined") dcampDiagnostics?.topicSwipe(outcome);
  }
  function nextTopic() {
    const current = history.state?.dcampPrototypeNewTopic;
    if (!current || !window.getSelection()?.isCollapsed ||
        document.activeElement?.matches(editors) ||
        document.querySelector("dialog[open], #modal-overlay:not(.hidden), #lightbox:not(.hidden), .dc-pop, .am-list:not(.hidden)")) return;
    const index = topics.findIndex(link => link.hash === current);
    return index < 0 ? null : topics[index + 1];
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let settling = false;

  // Use only the row snapshot during the drag. Loading a thread would mark
  // it read even if the reader reversed the gesture.
  function preview(next) {
    const pane = document.createElement("div");
    pane.className = "dcamp-next-topic";
    pane.setAttribute("aria-hidden", "true");
    const top = document.getElementById("topbar")?.getBoundingClientRect().bottom ?? 0;
    pane.style.cssText = `position:fixed;inset:${top}px 0 0;z-index:29;background:var(--bg);
      padding:1rem;box-shadow:-6px 0 24px #0003;pointer-events:none;overflow:hidden`;
    const card = document.createElement("div");
    card.style.cssText = `background:var(--panel);border:1px solid var(--line);
      border-radius:var(--radius);padding:1rem;overflow-wrap:anywhere`;
    const title = document.createElement("strong");
    title.style.fontSize = "1.2em";
    title.textContent = window.dcampApp.t("Next") + " › " + (next.querySelector(".act-title")?.textContent || "");
    card.append(title);
    for (const selector of [".act-sub", ".act-prev"]) {
      const text = next.querySelector(selector)?.textContent;
      if (!text) continue;
      const line = document.createElement("p");
      line.style.color = "var(--ink-soft)";
      line.textContent = text;
      card.append(line);
    }
    pane.append(card);
    document.body.append(pane);
    return pane;
  }

  function settle(advance = false) {
    const start = swipe;
    swipe = null;
    if (!start) return;
    const { pane, app, next } = start;
    function finish() {
      settling = false;
      pane?.remove();
      if (!advance) return;
      if (next !== nextTopic()) return trace("changed");
      trace("advance");
      prepareNew(next);
      next.click();
      // Keep the preview in place while the SPA fetches the new thread.
      if (pane && history.state?.dcampPrototypeNewTopic === next.hash) {
        const card = pane.firstElementChild;
        const status = document.createElement("p");
        status.textContent = window.dcampApp.t("Loading…");
        card.append(status);
        app.replaceChildren(card);
      }
    }
    if (!pane) return finish();
    const options = { duration: 190, easing: "ease-out" };
    settling = true;
    app.animate([{ translate: app.style.translate }, { translate: advance ? "-25%" : "0px" }], options);
    app.style.removeProperty("translate");
    const slide = pane.animate(
      [{ translate: pane.style.translate }, { translate: advance ? "0px" : "100%" }],
      { ...options, fill: "forwards" },
    );
    slide.addEventListener("finish", finish, { once: true });
    slide.addEventListener("cancel", () => { settling = false; pane.remove(); }, { once: true });
  }

  document.addEventListener("touchstart", event => {
    settle();
    if (settling) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.clientX < 25 || !history.state?.dcampPrototypeNewTopic) return;
    // The divider, margins and alignment spacer below a short last reply
    // are all part of the reading surface. Leave editors and carousels alone.
    const app = event.target.closest?.("#app");
    if (!app?.querySelector(".msg-detail") || event.target.closest(controls)) return;
    if (event.composedPath().some(node => node instanceof HTMLElement &&
        node.scrollWidth > node.clientWidth && /^(auto|scroll)$/.test(getComputedStyle(node).overflowX))) return;
    swipe = { next: nextTopic(), app, x: touch.clientX, y: touch.clientY };
  }, { passive: true });

  document.addEventListener("touchmove", event => {
    if (!swipe) return;
    if (event.touches.length !== 1) return settle();
    const touch = event.touches[0];
    const dx = swipe.x - touch.clientX;
    const dy = Math.abs(touch.clientY - swipe.y);
    // Lock the axis early, before WebKit takes the gesture for scrolling.
    // Once horizontal, a thumb can travel in an arc without cancelling.
    if (!swipe.horizontal) {
      if (Math.max(Math.abs(dx), dy) < 5) return;
      if (dx <= dy) return settle();
      if (!swipe.next) {
        trace("unavailable");
        return settle();
      }
      swipe.horizontal = true;
    }
    if (event.cancelable) event.preventDefault();
    if (reduced.matches) return;
    swipe.pane ??= preview(swipe.next);
    const distance = Math.max(0, dx);
    swipe.pane.style.translate = `${innerWidth - distance}px`;
    swipe.app.style.translate = `${-distance / 4}px`;
  }, { passive: false });
  document.addEventListener("touchcancel", () => {
    if (swipe) trace("cancelled");
    settle();
  }, { passive: true });
  document.addEventListener("touchend", event => {
    if (!swipe) return;
    if (event.touches.length || event.changedTouches.length !== 1) return settle();
    const touch = event.changedTouches[0];
    const dx = swipe.x - touch.clientX;
    const dy = Math.abs(touch.clientY - swipe.y);
    const advance = !!swipe.next && dx >= threshold && dx > dy * 1.5;
    if (advance) event.preventDefault();
    else if (swipe.horizontal) trace("short");
    settle(advance);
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

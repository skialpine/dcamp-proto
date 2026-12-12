(() => {
  if (!/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  const pending = new Map();
  const member = () => window.DCAMP_AUTHED && window.dcampApp?.state()?.me?.id;
  let notice;
  let message;
  let undo;
  const rowsFor = (id) => document.querySelectorAll(`.nfy-row[data-id="${id}"]`);

  const editing = element => element?.closest?.("input, textarea, select, [contenteditable], trix-editor");
  const modalOpen = () => document.querySelector("dialog[open], #modal-overlay:not(.hidden), #lightbox:not(.hidden)");
  const canUseSystemUndo = typeof dcampSystemNewUndo !== "undefined" && dcampSystemNewUndo;
  let systemAvailable = false;

  function syncSystemUndo() {
    if (!canUseSystemUndo) return;
    const available = pending.size > 0 && !document.hidden && !editing(document.activeElement) && !modalOpen();
    if (systemAvailable === available) return;
    systemAvailable = available;
    window.__TAURI_INTERNALS__.invoke("plugin:dcamp-new-undo|set_available", { available })
      .catch(() => {
        if (systemAvailable === available) systemAvailable = !available;
      });
  }

  function updateNotice() {
    if (!notice) return;
    syncSystemUndo();
    notice.hidden = pending.size === 0;
    if (notice.hidden) return;
    const label = pending.size === 1 ? "Marking item read…" : "Marking items read…";
    message.textContent = window.dcampApp?.t(label) ?? label;
    undo.textContent = window.dcampApp?.t("Undo") ?? "Undo";
  }

  function clear(id, commit) {
    const item = pending.get(id);
    if (!item) return;
    clearTimeout(item.timeout);
    pending.delete(id);
    for (const row of rowsFor(id)) row.removeAttribute("data-dcamp-read-pending");
    if (commit && member() === item.member) {
      // The original button still owns the SPA action and unread snapshot
      // after a feed redraw. A replacement may represent newer unread posts.
      item.button.dataset.dcampCommitRead = "";
      item.button.click();
      delete item.button.dataset.dcampCommitRead;
    }
    updateNotice();
  }

  function cancelAll() {
    for (const id of pending.keys()) clear(id, false);
  }

  document.addEventListener("click", (event) => {
    const sidebarBulk = event.target.closest?.("#dc-sidebar .act-markall");
    if (event.target.closest?.(".nfy-markall") ||
        sidebarBulk?.closest("#dc-sidebar").querySelector(".nfy-docked")) {
      cancelAll();
      return;
    }
    const button = event.target.closest?.(".nfy-out .nfy-mark");
    const row = button?.closest(".nfy-row[data-id]");
    const id = row?.dataset.id;
    const currentMember = member();
    if (!id || !currentMember || !notice || "dcampCommitRead" in button.dataset) return;
    // The original iOS undo stages topic reads. Leave mentions, reactions,
    // and DMs to the SPA so their distinct read behavior stays intact.
    if (!/^t\d+$/.test(id)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (pending.has(id)) return;
    for (const row of rowsFor(id)) row.setAttribute("data-dcamp-read-pending", "");
    pending.set(id, {
      button,
      member: currentMember,
      timeout: setTimeout(() => clear(id, true), 4500),
    });
    updateNotice();
    if (event.detail === 0) undo.focus({ preventScroll: true });
  }, true);

  document.addEventListener("keydown", (event) => {
    if (!pending.size || event.defaultPrevented || event.isComposing || event.repeat ||
        event.key.toLowerCase() !== "z" || event.metaKey === event.ctrlKey ||
        event.altKey || event.shiftKey) return;
    if (editing(event.target) || modalOpen()) return;
    event.preventDefault();
    undo.click();
  });

  if (canUseSystemUndo) {
    window.addEventListener("dcamp-native-new-undo", () => {
      if (systemAvailable && !editing(document.activeElement) && !modalOpen()) undo.click();
    });
    document.addEventListener("visibilitychange", syncSystemUndo);
    document.addEventListener("focusin", syncSystemUndo);
  }
  window.addEventListener("pagehide", cancelAll);
  document.addEventListener("DOMContentLoaded", () => {
    notice = document.createElement("div");
    notice.id = "dcamp-new-undo";
    notice.hidden = true;
    message = document.createElement("span");
    message.setAttribute("role", "status");
    undo = document.createElement("button");
    undo.className = "btn small";
    undo.type = "button";
    undo.setAttribute("aria-keyshortcuts", "Meta+Z Control+Z");
    undo.addEventListener("click", () => {
      const id = [...pending.keys()].pop();
      cancelAll();
      if (id) {
        const buttons = [...rowsFor(id)].map(row => row.querySelector(".nfy-mark"));
        buttons.find(button => button?.getClientRects().length)?.focus({ preventScroll: true });
      }
    });
    notice.append(message, undo);
    const css = document.createElement("style");
    css.textContent = `
      .nfy-row[data-dcamp-read-pending] { display: none; }
      #dcamp-new-undo:not([hidden]) {
        position: fixed;
        z-index: 100;
        inset-inline: 1rem;
        bottom: calc(1rem + env(safe-area-inset-bottom));
        margin-inline: auto;
        width: fit-content;
        max-width: calc(100% - 2rem);
        display: flex;
        align-items: center;
        gap: .75rem;
        padding: .5rem .75rem;
        border: 1px solid var(--line-strong, #777);
        border-radius: .6rem;
        background: var(--panel, #fff);
        color: var(--ink, #222);
        box-shadow: 0 3px 12px #0003;
      }
      #dcamp-new-undo button { min-height: 44px; }
    `;
    document.head.appendChild(css);
    document.body.appendChild(notice);
    new MutationObserver(() => {
      if (pending.size) {
        const currentMember = member();
        for (const [id, item] of pending) {
          if (currentMember !== item.member) clear(id, false);
        }
        for (const row of document.querySelectorAll(".nfy-row[data-id]:not([data-dcamp-read-pending])")) {
          if (pending.has(row.dataset.id)) row.setAttribute("data-dcamp-read-pending", "");
        }
      }
      syncSystemUndo();
    }).observe(document.body, { childList: true, subtree: true });
  }, { once: true });
})();

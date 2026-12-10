(() => {
  if (location.origin !== "https://decentespresso.com") return;

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    if (!app) return;

    const style = document.createElement("style");
    style.textContent = `
      .dcamp-conversations-toggle { display: none; }
      @media (max-width: 640px) {
        .pings-layout.dcamp-compact-conversations { flex-direction: column; gap: 10px; }
        .dcamp-compact-conversations > .dcamp-conversations-toggle {
          display: block;
          align-self: stretch;
          position: sticky;
          top: var(--topbar-h, 56px);
          z-index: 2;
          background: var(--panel);
        }
        .dcamp-compact-conversations > .ping-main,
        .dcamp-compact-conversations.dcamp-show-conversations > .ping-list { width: 100%; }
        .dcamp-compact-conversations .conv-dropdown,
        .dcamp-compact-conversations.dcamp-show-conversations > .ping-main { display: none; }
        .dcamp-compact-conversations.dcamp-show-conversations > .ping-list { display: block; }
      }
    `;
    document.head.appendChild(style);

    function addToggle() {
      const layout = app.querySelector(".pings-layout");
      if (!layout || layout.classList.contains("dcamp-compact-conversations")) return;
      const list = layout.querySelector(".ping-list");
      const picker = layout.querySelector(".conv-dropdown");
      if (!list || !picker) return;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn dcamp-conversations-toggle";
      button.textContent = picker.getAttribute("aria-label") || "Conversations";
      list.id = "dcamp-compact-conversation-list";
      button.setAttribute("aria-controls", list.id);

      function showList(show) {
        layout.classList.toggle("dcamp-show-conversations", show);
        button.setAttribute("aria-expanded", String(show));
      }
      showList(false);
      button.addEventListener("click", () => showList(!layout.classList.contains("dcamp-show-conversations")));
      list.addEventListener("click", event => {
        if (event.target.closest?.("a.conv") && layout.classList.contains("dcamp-show-conversations")) {
          showList(false);
        }
      });
      layout.prepend(button);
      layout.classList.add("dcamp-compact-conversations");
    }

    new MutationObserver(addToggle).observe(app, { childList: true });
    addToggle();
  }, { once: true });
})();

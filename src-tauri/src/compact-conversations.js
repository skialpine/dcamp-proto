function dcampConversationRoute() {
  const match = /^\/(?:support\/)?dcamp\/(?:dm|pings)(?:\/(\d+)(?:\/\d+)?)?\/?$/.exec(location.pathname);
  if (!match) return null;
  return match[1] ? "thread" : "list";
}

(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  const compact = matchMedia("(max-width: 640px)");
  const showingList = () => dcampConversationRoute() === "list" &&
    (!location.hash.startsWith("#/") || /^#\/pings\/?$/.test(location.hash));

  // The SPA reads this preference when it opens the list. On compact screens
  // keep the saved preference available to wider layouts without auto-opening
  // the thread (which replaces the list's history entry and can mark it read).
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  if (cookie?.get && cookie.set) {
    Object.defineProperty(document, "cookie", {
      configurable: true,
      get() {
        const value = cookie.get.call(this);
        return compact.matches && showingList()
          ? value.split(/;\s*/).filter(entry => !entry.startsWith("dcamp_last_dm=")).join("; ")
          : value;
      },
      set(value) { cookie.set.call(this, value); },
    });
  }

  function updateLayout() {
    const root = document.documentElement;
    if (!root) return;
    root.toggleAttribute("data-dcamp-compact-dm-list", compact.matches && showingList());
    root.toggleAttribute("data-dcamp-compact-dm-thread", compact.matches && dcampConversationRoute() === "thread");
  }

  for (const method of ["pushState", "replaceState"]) {
    const write = history[method].bind(history);
    history[method] = (...args) => {
      write(...args);
      updateLayout();
    };
  }
  window.addEventListener("popstate", updateLayout);
  compact.addEventListener("change", updateLayout);

  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = `
      [data-dcamp-compact-dm-list] .pings-layout > .ping-list {
        display: block;
        width: 100%;
      }
      [data-dcamp-compact-dm-list] .pings-layout > .ping-main,
      [data-dcamp-compact-dm-thread] .pings-layout .conv-dropdown {
        display: none;
      }
    `;
    document.head.appendChild(style);
    updateLayout();
  }, { once: true });
})();

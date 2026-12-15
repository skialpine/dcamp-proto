(() => {
  const origin = location.origin;
  const isDcamp = (url) => url.origin === origin && /^\/(?:support\/)?dcamp(?:\/|$)/.test(url.pathname);
  if (!isDcamp(location)) return;
  const installed = Symbol.for("dcamp.backNavigation");
  if (window[installed]) return;
  window[installed] = true;

  const depthKey = "dcampPrototypeNavigationDepth";
  const listKey = "dcampPrototypeListPosition";
  const dockKey = "dcampPrototypeDockedNewEntry";
  const isHome = () => /^\/(?:support\/)?dcamp\/?$/.test(location.pathname);
  const depth = () => history.state?.[depthKey] ?? 0;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  let button;
  let backPending = false;
  let receivedBackEntry = false;
  let previousDepth = depth();
  let openingNew;
  let refreshingThread = false;

  function listPosition() {
    const homeNew = isHome() &&
      document.querySelector("#app .home-summary .nfy-go[aria-expanded='true']");
    const bookmarks = document.querySelector("#app .bm-page");
    const forum = document.querySelector("#app .msg-list .list-sentinel");
    if (!homeNew && !bookmarks && !forum) return;
    const selector = homeNew ? ".home-summary .nfy-a" :
      bookmarks ? ".bm-page .bm-row a" : ".msg-list .msg-row";
    const topbar = document.getElementById("topbar")?.getBoundingClientRect().bottom ?? 0;
    const rows = document.querySelectorAll("#app " + selector);
    const anchors = [];
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      const href = row.getAttribute("href");
      if (href && rect.bottom > topbar && rect.top < innerHeight) anchors.push({ href, top: rect.top });
    }
    const tabs = [...document.querySelectorAll("#app .seg-filter .seg-btn")];
    return {
      kind: homeNew ? "new" : bookmarks ? "bookmarks" : "forum",
      selector,
      anchors,
      scroll: window.scrollY,
      rows: rows.length,
      status: tabs.findIndex(tab => tab.classList.contains("active")),
    };
  }

  document.addEventListener("click", event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.("#dc-sidebar .nfy-docked .nfy-a, #app .home-summary .nfy-a");
    if (link) prepareNew(link);
  }, true);

  // Only the native mobile bundle supplies this gesture.
  const captureTopic = typeof dcampInstallTopicSwipe === "function"
    ? dcampInstallTopicSwipe(prepareNew) : null;

  function prepareNew(link) {
    const href = link.getAttribute("href");
    if (!href) return;
    const docked = !!link.closest("#dc-sidebar");
    // Capture before New removes the row. Trusted clicks can drain microtasks
    // between capture and the SPA's own click handler.
    openingNew = {
      path: window.dcampApp?.path?.(href),
      docked,
      topic: !docked && captureTopic?.(link),
      position: docked ? null : listPosition(),
      reply: href.match(/^#\/message\/\d+\?c=(\d+)$/)?.[1],
    };
    setTimeout(() => { openingNew = undefined; }, 0);
  }

  function waitForDestination(restoreFocus = false) {
    const app = document.getElementById("app");
    if (!app) return;
    const previousPage = app.firstChild;
    backPending = true;
    receivedBackEntry = false;
    let requestedMore = -1;
    app.classList.add("dcamp-prototype-back-pending");
    app.setAttribute("aria-busy", "true");

    const observer = new MutationObserver(() => {
      if (!receivedBackEntry || !app.firstChild || previousPage?.parentNode === app) return;

      const saved = history.state?.[listKey];
      if (saved?.kind === "new") {
        const newButton = app.querySelector(".home-summary .nfy-go");
        if (!newButton) return;
        if (newButton.getAttribute("aria-expanded") !== "true") {
          newButton.click();
        }
        if (!app.querySelector(".home-summary .nfy-out :is(.nfy-list, .act-empty, .nfy-retry)")) return;
      } else if (saved?.kind === "bookmarks") {
        const list = app.querySelector(".bm-page");
        if (!list?.firstChild ||
            list.querySelector(".act-empty")?.textContent === window.dcampApp?.t("Loading…")) return;
      } else if (saved?.kind === "forum") {
        if (!app.querySelector(".msg-list .list-sentinel")) return;
        const status = app.querySelectorAll(".seg-filter .seg-btn")[saved.status];
        if (status && !status.classList.contains("active")) {
          status.click();
          return;
        }
        const empty = app.querySelector(".msg-list .empty");
        if (!app.querySelector(".msg-list .msg-row") && !empty?.getClientRects().length) return;
      }

      let anchorHref;
      if (saved) {
        const rows = app.querySelectorAll(saved.selector);
        const rowsByHref = new Map();
        for (const row of rows) {
          const href = row.getAttribute("href");
          if (href && !rowsByHref.has(href)) rowsByHref.set(href, row);
        }
        const anchor = saved.anchors.find(({ href }) => rowsByHref.has(href));
        if (anchor) {
          anchorHref = anchor.href;
          const target = rowsByHref.get(anchorHref);
          window.scrollTo({ top: window.scrollY + target.getBoundingClientRect().top - anchor.top,
            behavior: "instant" });
        } else {
          // The opened unread row can disappear. Try the rest of the visible
          // rows first, then page up to the depth the reader had already loaded.
          if (rows.length < saved.rows) {
            const more = app.querySelector(".home-summary .nfy-more");
            if (more && requestedMore !== rows.length) {
              if (more.disabled) return;
              requestedMore = rows.length;
              more.click();
              return;
            }
            const sentinel = app.querySelector(".msg-list .list-sentinel");
            if (sentinel?.getClientRects().length) {
              sentinel.scrollIntoView({ block: "end", behavior: "instant" });
              return;
            }
          }
          window.scrollTo({ top: saved.scroll, behavior: "instant" });
        }
      }
      finish();
      if (restoreFocus && saved) {
        restoreListFocus(app, saved, anchorHref);
      }
    });
    const timeout = setTimeout(finish, 10000);

    function finish() {
      clearTimeout(timeout);
      observer.disconnect();
      app.classList.remove("dcamp-prototype-back-pending");
      app.removeAttribute("aria-busy");
      backPending = false;
    }

    observer.observe(app, { childList: true, subtree: true });
  }

  function restoreListFocus(app, saved, anchorHref) {
    const destination = location.href;
    const panel = saved.kind === "new" ? app.querySelector(".home-summary .nfy-out") : null;
    const interaction = new AbortController();
    let focused;
    const refresh = panel && new MutationObserver(focus);
    interaction.signal.addEventListener("abort", () => refresh?.disconnect(), { once: true });
    const options = { capture: true, once: true, signal: interaction.signal };
    for (const event of ["keydown", "pointerdown", "popstate"]) {
      window.addEventListener(event, () => interaction.abort(), options);
    }

    function focus() {
      if (interaction.signal.aborted) return;
      const active = document.activeElement;
      if (location.href !== destination || (panel && !panel.isConnected) ||
          (active !== document.body && active !== button && active !== focused)) {
        interaction.abort();
        return;
      }
      const row = anchorHref ? [...app.querySelectorAll(saved.selector)]
        .find((link) => link.getAttribute("href") === anchorHref) : null;
      const fallback = panel ? app.querySelector(".home-summary .nfy-go") : null;
      const next = row ?? fallback;
      if (next && next !== active) {
        focused = next;
        next.focus({ preventScroll: true });
      }
    }

    requestAnimationFrame(() => {
      focus();
      // Quiet refreshes replace New rows wholesale. Keep the keyboard's
      // place until the next interaction, even if the response lands later.
      if (!interaction.signal.aborted && refresh) refresh.observe(panel, { childList: true });
      else interaction.abort();
    });
  }

  function update() {
    if (button) {
      button.hidden = !isDcamp(location) || isHome();
      const label = depth() > 0 ? "Go back" : "Back to Home";
      const translated = window.dcampApp?.t(label) ?? label;
      button.setAttribute("aria-label", translated);
      button.title = translated;
    }
  }

  // Keep the in-app depth on each history entry, including after reloads
  // and swipes. A deep link opened without a parent returns to Home.
  for (const [method, write, step] of [["pushState", push, 1], ["replaceState", replace, 0]]) {
    history[method] = (state, title, url) => {
      const destination = new URL(url ?? location.href, location.href);
      const fromNew = step && isDcamp(destination) &&
        openingNew?.path === destination.pathname + destination.search;
      const fromDock = fromNew && openingNew.docked;
      const replaceDock = fromDock && history.state?.[dockKey] === location.href;
      if (step && refreshingThread && destination.href === location.href) {
        replace(history.state, title, url);
        return;
      }
      if (step && isDcamp(destination) && !replaceDock) {
        const saved = openingNew?.position ?? listPosition();
        if (saved || history.state?.[listKey]) {
          const previousState = { ...history.state };
          if (saved) previousState[listKey] = saved;
          else delete previousState[listKey];
          replace(previousState, "", location.href);
        }
      }
      const nextState = { ...state, [depthKey]: depth() + (replaceDock ? 0 : step) };
      // The SPA canonicalizes a Commons reply with replaceState and ?c=.
      // Keep both its unread target and its place in the dock's history.
      const previousReply = history.state?.dcampPrototypeNewReply;
      const sameEntry = !step && (destination.href === location.href ||
        (previousReply && destination.pathname.startsWith("/dcamp/commons/") &&
          destination.searchParams.get("c") === previousReply));
      const topic = fromNew ? openingNew.topic : sameEntry && history.state?.dcampPrototypeNewTopic;
      if (topic) nextState.dcampPrototypeNewTopic = topic;
      else delete nextState.dcampPrototypeNewTopic;
      const reply = fromNew ? openingNew.reply : sameEntry && previousReply;
      if (reply) nextState.dcampPrototypeNewReply = reply;
      else delete nextState.dcampPrototypeNewReply;
      if (fromDock || (sameEntry && history.state?.[dockKey] === location.href)) {
        nextState[dockKey] = destination.href;
      }
      if (!step && destination.pathname === location.pathname && history.state?.[listKey]) {
        nextState[listKey] = history.state[listKey];
      }
      (replaceDock ? replace : write)(isDcamp(destination) ? nextState : state, title, url);
      previousDepth = depth();
      update();
    };
  }
  addEventListener("dcamp-refresh-thread", function dcampThreadRefresh(event) {
    const app = window.dcampApp;
    const token = app?.state().token;
    if (!/^\/message\/\d+(?:\?|$)/.test(token ?? "") ||
        !document.querySelector("#app .msg-detail") ||
        location.hash || app.path(token) !== location.pathname + location.search) return;

    const top = window.scrollY;
    event.preventDefault();
    refreshingThread = true;
    try {
      // The SPA keeps the mounted thread until the replacement request succeeds.
      app.go(token);
      window.scrollTo({ top, behavior: "instant" });
    } finally {
      refreshingThread = false;
    }
  });
  addEventListener("popstate", () => {
    // Native swipes and browser history shortcuts bypass the toolbar click.
    if (!backPending && depth() < previousDepth && history.state?.[listKey]) {
      waitForDestination(button?.matches(":focus-visible"));
    }
    previousDepth = depth();
    receivedBackEntry = true;
    update();
  });

  document.addEventListener("DOMContentLoaded", () => {
    const bar = document.querySelector("#topbar .topbar-inner");
    if (!bar) return;

    button = document.createElement("button");
    button.type = "button";
    button.className = "ghost-link dcamp-prototype-back";
    const icon = document.createElement("i");
    icon.className = "fas fa-chevron-left";
    icon.setAttribute("aria-hidden", "true");
    button.appendChild(icon);
    button.style.cssText = "flex:none;width:44px;height:44px;padding:0;margin-inline-start:-8px;";
    button.addEventListener("click", (event) => {
      if (backPending) return;
      // Switching DM threads and returning to their list both reuse the layout.
      if (!document.querySelector("#app .pings-layout")) {
        waitForDestination(event.detail === 0);
      }
      if (depth() > 0) history.back();
      else location.replace("/dcamp/");
    });
    // The SPA already handles Escape for routes with a history entry.
    // A direct entry needs the same Home fallback as the toolbar button.
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented ||
          event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
          button.hidden || depth() > 0) return;
      if (event.target.closest?.("input, textarea, select, [contenteditable], trix-editor") ||
          document.querySelector(".dc-pop, #modal-overlay:not(.hidden), #lightbox:not(.hidden), .am-list:not(.hidden), #dcamp-share-to-dm[open]")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      button.click();
    }, true);
    const style = document.createElement("style");
    style.textContent = `
      .dcamp-prototype-back[hidden] { display: none; }
      #app.dcamp-prototype-back-pending { visibility: hidden; }
    `;
    document.head.appendChild(style);
    bar.prepend(button);
    update();
  }, { once: true });
})();

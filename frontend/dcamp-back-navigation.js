(() => {
  const origin = location.origin;
  const isDcamp = (url) => url.origin === origin && /^\/(?:support\/)?dcamp(?:\/|$)/.test(url.pathname);
  if (!isDcamp(location)) return;
  const installed = Symbol.for("dcamp.backNavigation");
  if (window[installed]) return;
  window[installed] = true;

  const depthKey = "dcampPrototypeNavigationDepth";
  const newScrollKey = "dcampPrototypeNewScroll";
  const isHome = () => /^\/(?:support\/)?dcamp\/?$/.test(location.pathname);
  const depth = () => history.state?.[depthKey] ?? 0;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  let button;
  let backPending = false;
  let receivedBackEntry = false;
  let previousDepth = depth();

  function waitForDestination() {
    const app = document.getElementById("app");
    if (!app) return;
    const previousPage = app.firstChild;
    backPending = true;
    receivedBackEntry = false;
    app.classList.add("dcamp-prototype-back-pending");
    app.setAttribute("aria-busy", "true");

    const observer = new MutationObserver(() => {
      if (!receivedBackEntry || !app.firstChild || previousPage?.parentNode === app) return;

      const newScroll = isHome() ? history.state?.[newScrollKey] : undefined;
      if (typeof newScroll === "number") {
        const newButton = app.querySelector(".home-summary .nfy-go");
        if (!newButton) return;
        if (newButton.getAttribute("aria-expanded") !== "true") {
          newButton.click();
        }
        if (!app.querySelector(".home-summary .nfy-out :is(.nfy-list, .act-empty, .nfy-retry)")) return;
        window.scrollTo({ top: newScroll, behavior: "instant" });
      }
      finish();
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
      if (step && isHome() && isDcamp(destination)) {
        const homeState = { ...history.state };
        delete homeState[newScrollKey];
        if (document.querySelector("#app .home-summary .nfy-go[aria-expanded='true']")) {
          homeState[newScrollKey] = window.scrollY;
        }
        replace(homeState, "", location.href);
      }
      const nextState = { ...state, [depthKey]: depth() + step };
      if (!step && isHome() && typeof history.state?.[newScrollKey] === "number") {
        nextState[newScrollKey] = history.state[newScrollKey];
      }
      write(isDcamp(destination) ? nextState : state, title, url);
      previousDepth = depth();
      update();
    };
  }
  addEventListener("popstate", () => {
    // Native swipes and browser history shortcuts bypass the toolbar click.
    if (!backPending && depth() < previousDepth && isHome() &&
        typeof history.state?.[newScrollKey] === "number") {
      waitForDestination();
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
    button.addEventListener("click", () => {
      if (backPending) return;
      waitForDestination();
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
          document.querySelector(".dc-pop, #modal-overlay:not(.hidden), #lightbox:not(.hidden), .am-list:not(.hidden)")) return;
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

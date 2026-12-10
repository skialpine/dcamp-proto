(() => {
  if (location.origin !== "https://decentespresso.com") return;

  function openLink(href, { popup, trusted }) {
    let url;
    try {
      url = new URL(href, document.baseURI);
    } catch {
      return false;
    }
    if (!["https:", "http:", "mailto:", "tel:"].includes(url.protocol)) return false;

    if (url.origin === location.origin) {
      if (!popup) return false;
      if (url.pathname === "/dcamp" || url.pathname.startsWith("/dcamp/")) {
        // Internal tokens need the SPA router, even when a link asked for a
        // new tab. A same-document hash change does not render the destination.
        if (url.hash.startsWith("#/") && window.dcampApp?.go) {
          window.dcampApp.go(url.hash);
        } else {
          location.assign(url.href);
        }
        return true;
      }
    }

    if (trusted) {
      window.__TAURI_INTERNALS__.invoke("plugin:opener|open_url", { url: url.href })
        .catch((error) => console.error("Could not open dcamp link", error));
    }
    return true;
  }

  // iOS WebKit has no Tauri new-window callback. Route the SPA's explicit
  // popups and new-tab links through the shell's navigation policy.
  const originalOpen = window.open;
  window.open = function (url, target, features) {
    const event = window.event;
    const trusted = event?.isTrusted && ["click", "auxclick", "dblclick", "keydown"].includes(event.type);
    if (url && (!target || target.toLowerCase() === "_blank") &&
        openLink(url, { popup: true, trusted })) {
      return null;
    }
    return originalOpen.call(this, url, target, features);
  };

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link = event.target.closest?.("a[href]");
    if (link && openLink(link.href, {
      popup: link.target.toLowerCase() === "_blank",
      trusted: event.isTrusted,
    })) {
      event.preventDefault();
    }
  });
})();

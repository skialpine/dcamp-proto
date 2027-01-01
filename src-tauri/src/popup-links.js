(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  function openLink(href, { popup, trusted, download = false, systemBrowser = false }) {
    let url;
    try {
      url = new URL(href, document.baseURI);
    } catch {
      return false;
    }
    if (!["https:", "http:", "mailto:", "tel:"].includes(url.protocol)) return false;

    if (!systemBrowser && url.origin === location.origin) {
      if (url.pathname === "/dcamp" || url.pathname.startsWith("/dcamp/")) {
        if (!popup) return false;
        // Internal tokens need the SPA router, even when a link asked for a
        // new tab. A same-document hash change does not render the destination.
        if (url.hash.startsWith("#/") && window.dcampApp?.go) {
          window.dcampApp.go(url.hash);
        } else {
          location.assign(url.href);
        }
        return true;
      }
      if (!popup && /^\/support\/dcamp(?:\/|$)/.test(url.pathname)) return false;
    }

    if (trusted) {
      const args = { url: url.href };
      if (dcampMobileBrowser && !systemBrowser && !download && ["https:", "http:"].includes(url.protocol)) {
        args.with = "inAppBrowser";
      }
      window.__TAURI_INTERNALS__.invoke("plugin:opener|open_url", args)
        .catch((error) => console.error("Could not open dcamp link", error));
    }
    return true;
  }

  // Basecamp linking in the reference native app starts from dcamp Settings
  // in the system browser, where the OAuth session can finish.
  const basecampControls = "#bc-expired-banner .bcx-renew, .set-bc-row .bc-link-btn, .bc-note .bc-warn-link";
  function labelBasecampControls() {
    const controls = document.querySelectorAll(basecampControls);
    if (!controls.length) return;
    const label = "Open settings on the web";
    const translated = window.dcampApp?.t?.(label) ?? label;
    for (const control of controls) {
      if (control.textContent !== translated) control.textContent = translated;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    labelBasecampControls();
    new MutationObserver(labelBasecampControls).observe(document.body, { childList: true, subtree: true });
  }, { once: true });

  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0) return;
    const systemBrowser = Boolean(event.target.closest?.(basecampControls));
    const accountItem = event.target.closest?.('#me-dropdown a:is([href="/support/"], [href="/support/signin/"], [href="/"])');
    const url = systemBrowser ? "/dcamp/settings" : accountItem?.href;
    if (!url) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.isTrusted) return;
    accountItem?.closest("#me-dropdown").classList.add("hidden");
    openLink(url, { trusted: true, systemBrowser });
  }, { capture: true });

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
      download: link.hasAttribute("download"),
    })) {
      event.preventDefault();
    }
  });

  // The SPA can also leave dcamp by setting location, with no link to click.
  // Apply the same policy to every page a member's action navigates to. This
  // event covers only the top page, so embedded players and files still load.
  window.navigation?.addEventListener("navigate", (event) => {
    if (!event.cancelable || event.destination.sameDocument || event.formData ||
        !["push", "replace"].includes(event.navigationType) ||
        !navigator.userActivation?.isActive) return;
    const url = new URL(event.destination.url);
    // Switching language passes through this page on its way back to dcamp.
    if (url.origin === location.origin && url.pathname === "/langswitch") return;
    if (openLink(url.href, { popup: false, trusted: true })) event.preventDefault();
  });
})();

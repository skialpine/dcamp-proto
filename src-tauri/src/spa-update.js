(() => {
  if (!dcampForumPage || window !== top || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  const home = () => /^\/(?:support\/)?dcamp\/?$/.test(location.pathname);
  function assets(root) {
    function find(selector, attribute, path) {
      for (const tag of root.querySelectorAll(selector)) {
        const url = new URL(tag.getAttribute(attribute), location.origin);
        if (url.origin === "https://fast.decentespresso.com" && url.pathname === path) return url.href;
      }
    }
    return [
      find("script[src]", "src", "/support/dcamp/dcamp.js"),
      find('link[rel="stylesheet"][href]', "href", "/support/dcamp/dcamp.css"),
    ];
  }

  async function read(url, cache) {
    const response = await fetch(url, {
      cache, credentials: "omit", redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error("SPA check unavailable");
    return response;
  }

  // A deployment can replace a file without changing its version string.
  // Revalidate cached responses so unchanged files can use HTTP 304.
  async function digest(url, cache) {
    const response = await read(url, cache);
    const bytes = await crypto.subtle.digest("SHA-256", await response.arrayBuffer());
    return new Uint8Array(bytes).join(",");
  }

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    const loaded = assets(document);
    if (!app || !loaded.every(Boolean)) return;
    const fingerprint = url => digest(url, "force-cache").catch(() => null);
    const original = loaded.map(fingerprint);
    let checking = false;
    let pending = false;

    function safeHome() {
      return home() && !document.hidden && navigator.onLine &&
        app.querySelector(":scope > .home-summary .nfy-go[aria-expanded=false]") &&
        !document.querySelector([
          ".home-summary .summary-out:not(:empty)", "#app[aria-busy=true]", "dialog[open]",
          "#modal-overlay:not(.hidden)", "#lightbox:not(.hidden)", "#topbar [id$=-dropdown]:not(.hidden)",
          "trix-editor", "[data-trix-attachment]", "textarea:focus", "input:focus", "[contenteditable=true]:focus",
        ].join(","));
    }

    async function check() {
      if (checking || document.hidden || !navigator.onLine) return;
      checking = true;
      try {
        const page = await read("/dcamp/", "no-store");
        const template = document.createElement("template");
        template.innerHTML = await page.text();
        const latest = assets(template.content);
        if (!latest.every(Boolean)) return;
        if (!pending || latest.some((url, i) => url !== loaded[i])) {
          const changed = await Promise.all(latest.map(async (url, i) => {
            if (url !== loaded[i]) {
              // A partial deployment should not replace a working page.
              await digest(url, "no-cache");
              return true;
            }
            // Retry only missing fingerprints. Keep successful ones tied to the running page.
            if (!await original[i]) original[i] = fingerprint(url);
            const before = await original[i];
            return before && before !== await digest(url, "no-cache");
          }));
          pending = changed.some(Boolean);
        }
        // Never interrupt another screen. Recheck after navigation or foregrounding.
        if (pending && safeHome()) location.reload();
      } catch {
        // Keep the running page on network errors and retry on the next visit.
      } finally {
        checking = false;
      }
    }

    // Home installs its controls asynchronously, including on Back. Wait until
    // New has restored its expanded state before deciding whether to reload.
    new MutationObserver(records => {
      if (!home()) return;
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.matches?.(".home-summary .nfy-go")) return check();
        }
      }
    }).observe(app, { childList: true, subtree: true });
    document.addEventListener("visibilitychange", check);
    if (!dcampMobileBrowser) window.addEventListener("focus", check);
  }, { once: true });
})();

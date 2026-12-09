(() => {
  if (location.origin !== "https://decentespresso.com" ||
      !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  let taking = false;
  async function takeSharedLink() {
    // Keep a cold-start share in native storage during sign-in and SPA startup.
    if (taking || document.hidden || !window.dcampApp?.state().me ||
        document.querySelector("#dcamp-share-to-dm[open]")) return;
    taking = true;
    try {
      const link = await window.__TAURI_INTERNALS__.invoke("plugin:dcamp-share-inbox|take");
      if (link) window.dispatchEvent(new CustomEvent("dcamp:shared-link", { detail: link }));
    } catch (error) {
      console.warn("Couldn’t read the dcamp share inbox", error);
    } finally {
      taking = false;
    }
  }

  document.addEventListener("visibilitychange", takeSharedLink);
  window.addEventListener("focus", takeSharedLink);
  window.setInterval(takeSharedLink, 2000);
})();

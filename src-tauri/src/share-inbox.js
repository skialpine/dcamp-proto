(() => {
  if (location.origin !== "https://decentespresso.com" ||
      !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  let polling = false;
  let pendingAck;
  const canDeliver = () => !document.hidden && window.DCAMP_AUTHED &&
    window.dcampApp?.state().me && !document.querySelector("#dcamp-share-to-dm[open]");

  async function pollSharedLink() {
    if (polling || document.hidden || (!pendingAck && !canDeliver())) return;
    polling = true;
    try {
      const invoke = window.__TAURI_INTERNALS__.invoke;
      if (!pendingAck) {
        const link = await invoke("plugin:dcamp-share-inbox|peek");
        // Sign-in, visibility and dialog state may change while peek is in flight.
        if (!link || !canDeliver()) return;
        const accepted = !window.dispatchEvent(new CustomEvent("dcamp:shared-link", {
          detail: link, cancelable: true,
        }));
        if (!accepted) return;
        pendingAck = link.id;
      }
      if (await invoke("plugin:dcamp-share-inbox|ack", { id: pendingAck })) {
        pendingAck = undefined;
      }
    } catch (error) {
      console.warn("Couldn’t process the dcamp share inbox", error);
    } finally {
      polling = false;
    }
  }

  document.addEventListener("visibilitychange", pollSharedLink);
  window.addEventListener("focus", pollSharedLink);
  window.setInterval(pollSharedLink, 2000);
})();

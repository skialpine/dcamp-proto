(() => {
  let path;
  let readerTookControl = false;

  function currentReply() {
    if (path !== location.pathname) {
      path = location.pathname;
      readerTookControl = false;
    }
    return path.match(/^\/dcamp\/[^/]+\/[^/]+\/(\d+)\/?$/)?.[1];
  }

  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(type, () => {
      if (currentReply()) readerTookControl = true;
    }, { passive: true, capture: true });
  }

  document.addEventListener("load", ({ target: image }) => {
    if (!(image instanceof HTMLImageElement) || !image.closest("#app")) return;
    const id = currentReply();
    if (!id || readerTookControl) return;
    const reply = document.getElementById("c-" + id);
    if (!reply?.matches(".comment.flash") ||
        !(image.compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING)) return;

    // The SPA already centers the initial target. Correct for a late image
    // above it only while the reader has left that initial anchor in charge.
    requestAnimationFrame(() => {
      if (reply.isConnected && currentReply() === id && !readerTookControl) {
        reply.scrollIntoView({ block: "center", behavior: "instant" });
      }
    });
  }, true);
})();

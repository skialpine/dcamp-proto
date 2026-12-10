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

  const scrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (options) {
    if (options?.block === "center" && this.matches(".comment") &&
        this.id === "c-" + currentReply()) {
      const topMargin = parseFloat(getComputedStyle(this).scrollMarginTop) || 0;
      const height = window.visualViewport?.height ?? window.innerHeight;
      if (this.getBoundingClientRect().height + topMargin > height) {
        options = { ...options, block: "start" };
      }
    }
    return scrollIntoView.call(this, options);
  };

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

    // Correct for a late image above the target until the reader takes over.
    requestAnimationFrame(() => {
      if (reply.isConnected && currentReply() === id && !readerTookControl) {
        reply.scrollIntoView({ block: "center", behavior: "instant" });
      }
    });
  }, true);
})();

(() => {
  let route;
  let replyId;
  let readerTookControl = false;

  function currentReply() {
    const address = location.pathname + location.search;
    if (route !== address) {
      route = address;
      readerTookControl = false;
      replyId = location.pathname.match(/^\/dcamp\/[^/]+\/[^/]+\/(\d+)\/?$/)?.[1];
      if (!replyId && /^\/dcamp\/(?:commons\/)?[^/]+\/[^/]+\/?$/.test(location.pathname)) {
        const comment = new URLSearchParams(location.search).get("c");
        if (/^\d+$/.test(comment ?? "")) replyId = comment;
      }
    }
    return replyId;
  }

  let endSpace;
  function allowTopAlignment(reply) {
    const app = reply.closest("#app");
    const root = document.scrollingElement;
    if (!app || !root) return;

    let margin = parseFloat(getComputedStyle(reply).scrollMarginTop) || 0;
    const toolbarBottom = Math.ceil(document.getElementById("topbar")?.getBoundingClientRect().bottom ?? 0);
    if (toolbarBottom > margin) {
      margin = toolbarBottom;
      reply.style.scrollMarginTop = margin + "px";
    }
    const target = root.scrollTop + reply.getBoundingClientRect().top - margin;
    const extra = Math.ceil(target - Math.max(0, root.scrollHeight - root.clientHeight));
    if (extra <= 0) return;

    // Short final replies need extra room below the thread to reach the toolbar.
    // The SPA clears this spacer with the rest of the thread on navigation.
    if (endSpace?.parentNode !== app) {
      endSpace = document.createElement("div");
      endSpace.setAttribute("aria-hidden", "true");
      app.appendChild(endSpace);
    }
    endSpace.style.height = (endSpace.offsetHeight + extra) + "px";
  }

  const scrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (options) {
    let target = this;
    const linked = this.matches(".comment") && this.id === "c-" + currentReply();
    if (options?.block === "center" && linked) {
      // New may have an unread boundary. Exact links and mismatched boundaries
      // still land on the requested comment, including after late image loads.
      if (history.state?.dcampPrototypeNewReply === replyId &&
          this.previousElementSibling?.id === "since-last-visit") {
        target = this.previousElementSibling;
      }
      allowTopAlignment(target);
      options = { ...options, block: "start" };
    }
    const result = scrollIntoView.call(target, options);
    if (options?.block === "start" && (this.id === "since-last-visit" || linked) &&
        typeof dcampDiagnostics !== "undefined") {
      dcampDiagnostics?.landing(linked ? this : this.nextElementSibling, target !== this);
    }
    return result;
  };

  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(type, () => {
      if (currentReply()) readerTookControl = true;
    }, { passive: true, capture: true });
  }

  let pendingReply;
  document.addEventListener("load", ({ target: image }) => {
    if (!(image instanceof HTMLImageElement) || !image.closest("#app")) return;
    const id = currentReply();
    if (!id || readerTookControl) return;
    const reply = document.getElementById("c-" + id);
    if (reply === pendingReply || !reply?.matches(".comment.flash") ||
        !(image.compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING)) return;

    // Correct for a late image above the target until the reader takes over.
    pendingReply = reply;
    requestAnimationFrame(function dcampImageCorrection() {
      if (pendingReply !== reply) return;
      pendingReply = undefined;
      if (reply.isConnected && currentReply() === id && !readerTookControl) {
        reply.scrollIntoView({ block: "center", behavior: "instant" });
      }
    });
  }, true);
})();

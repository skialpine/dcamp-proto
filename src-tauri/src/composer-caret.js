(() => {
  if (!dcampForumPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    if (!app) return;

    function revealCaret(event) {
      const editor = event.target.closest?.("trix-editor");
      if (!editor || document.activeElement !== editor) return;

      // WebKit can leave the active line under the edge of a capped editor.
      // Move the editor's own viewport without scrolling the page or history.
      requestAnimationFrame(() => {
        if (document.activeElement !== editor || editor.scrollHeight <= editor.clientHeight) return;
        const selection = document.getSelection();
        if (!selection?.isCollapsed || !editor.contains(selection.anchorNode)) return;
        let caret = selection.getRangeAt(0).getBoundingClientRect();
        if (!caret.height) {
          // After Return, Trix can leave the caret before a placeholder
          // break. WebKit reports an empty rectangle until the line has text.
          const lineBreak = selection.anchorNode.childNodes[selection.anchorOffset];
          if (lineBreak?.nodeName !== "BR") return;
          caret = lineBreak.getBoundingClientRect();
          if (!caret.height) return;
        }
        const top = editor.getBoundingClientRect().top + editor.clientTop;
        const bottom = top + editor.clientHeight;
        if (caret.bottom > bottom) editor.scrollTop += Math.ceil(caret.bottom - bottom);
        else if (caret.top < top) editor.scrollTop -= Math.ceil(top - caret.top);
      });
    }

    app.addEventListener("input", revealCaret);
    // Return can be handled by Trix itself and reported only after it renders.
    app.addEventListener("trix-change", revealCaret);
  }, { once: true });
})();

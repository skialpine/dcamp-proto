(() => {
  if (!dcampTextPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    if (!app) return;

    app.addEventListener("input", event => {
      const editor = event.target.closest?.("trix-editor");
      if (!editor || document.activeElement !== editor) return;

      // WebKit can leave the active line under the edge of a capped editor.
      // Move the editor's own viewport without scrolling the page or history.
      requestAnimationFrame(() => {
        if (document.activeElement !== editor || editor.scrollHeight <= editor.clientHeight) return;
        const selection = document.getSelection();
        if (!selection?.isCollapsed || !editor.contains(selection.anchorNode)) return;
        const caret = selection.getRangeAt(0).getBoundingClientRect();
        if (!caret.height) return;
        const top = editor.getBoundingClientRect().top + editor.clientTop;
        const bottom = top + editor.clientHeight;
        if (caret.bottom > bottom) editor.scrollTop += Math.ceil(caret.bottom - bottom);
        else if (caret.top < top) editor.scrollTop -= Math.ceil(top - caret.top);
      });
    });

    let actionTap;
    const actionButton = event => event.target.closest?.(
      ":is(trix-toolbar, .action-menu, .comment-edit .composer-actions, .dm-edit .composer-actions) button:not(:disabled)",
    );
    app.addEventListener("touchstart", event => {
      actionTap = undefined;
      if (event.touches.length !== 1) return;
      const button = actionButton(event);
      const touch = event.touches[0];
      if (button) actionTap = { button, x: touch.clientX, y: touch.clientY };
    }, { passive: true, capture: true });
    app.addEventListener("touchcancel", () => { actionTap = undefined; }, { passive: true, capture: true });
    app.addEventListener("touchend", event => {
      const tap = actionTap;
      actionTap = undefined;
      if (!tap || !event.cancelable || event.touches.length || event.changedTouches.length !== 1 ||
          tap.button !== actionButton(event)) return;
      const touch = event.changedTouches[0];
      if (Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) > 10) return;
      // The physical iPhone can deliver touchend without the matching click.
      event.preventDefault();
      if (tap.button.closest("trix-toolbar")) {
        tap.button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      }
      tap.button.click();
    }, { passive: false, capture: true });
  }, { once: true });
})();

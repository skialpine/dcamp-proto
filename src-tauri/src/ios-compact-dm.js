(() => {
  if (!dcampTextPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    if (!app) return;

    const style = document.createElement("style");
    style.textContent = `
      [data-dcamp-compact-dm-thread] #app > .page-head:has(+ .pings-layout) { display: none; }
      [data-dcamp-compact-dm-thread] #app { padding-bottom: 12px; }
      [data-dcamp-compact-dm-thread] .ping-thread {
        min-height: calc(100vh - var(--topbar-h, 56px) - 24px);
        min-height: calc(100dvh - var(--topbar-h, 56px) - 24px);
      }
      [data-dcamp-compact-dm-thread] .ping-scroll {
        flex: 1 0 auto;
        contain: size;
        min-height: 8rem;
        max-height: none;
      }
      [data-dcamp-compact-dm-thread] .dm-row .am-btn {
        opacity: 1;
        width: 36px;
        height: 36px;
      }
      [data-dcamp-compact-dm-thread] .dm-row.me { min-width: min(12rem, 100%); }
      [data-dcamp-compact-dm-thread] .dm-row.me .am-list { left: 0; right: auto; }
      [data-dcamp-compact-dm-thread] .dm-row :is(th, td) {
        min-inline-size: 8em;
        overflow-wrap: normal;
      }
    `;
    document.head.append(style);

    let actionTap;
    const actionButton = event => event.target.closest?.(
      ".ping-compose trix-toolbar button:not(:disabled), .dm-row .action-menu button:not(:disabled), .dm-edit button:not(:disabled)",
    );
    app.addEventListener("touchstart", event => {
      actionTap = undefined;
      if (!document.documentElement.hasAttribute("data-dcamp-compact-dm-thread") ||
          event.touches.length !== 1) return;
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

    let boundScroll;
    const threadChanges = new MutationObserver(() => {
      if (!document.documentElement.hasAttribute("data-dcamp-compact-dm-thread")) return;
      const scroll = app.querySelector(".ping-scroll");
      if (!scroll || scroll === boundScroll) return;
      boundScroll = scroll;

      const editor = scroll.parentElement.querySelector(".ping-compose trix-editor");
      if (editor?.textContent.trim() || editor?.querySelector("figure")) {
        // The hosted thread focuses its composer from a timer. With a restored
        // draft, iOS can leave that editor focused without showing the keyboard.
        const focus = editor.focus.bind(editor);
        editor.focus = (...args) => {
          if (args.length) return focus(...args);
          delete editor.focus;
        };
      }

      // The SPA restores the scroll position from when its history request
      // started. Capture the position when the response actually prepends.
      const insertBefore = scroll.insertBefore.bind(scroll);
      let prepending = false;
      scroll.insertBefore = (row, anchor) => {
        if (!prepending && anchor === scroll.firstElementChild && anchor?.matches(".dm-row")) {
          prepending = true;
          const top = anchor.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
          queueMicrotask(() => {
            prepending = false;
            if (anchor.parentNode !== scroll || !scroll.isConnected) return;
            const currentTop = anchor.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
            scroll.scrollTop += currentTop - top;
          });
        }
        return insertBefore(row, anchor);
      };
    });
    threadChanges.observe(app, { childList: true, subtree: true });
  }, { once: true });
})();

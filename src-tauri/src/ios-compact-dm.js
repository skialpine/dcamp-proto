(() => {
  if (!dcampTextPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  document.addEventListener("DOMContentLoaded", () => {
    const topbar = document.getElementById("topbar");
    const app = document.getElementById("app");
    if (!topbar || !app) return;

    const style = document.createElement("style");
    style.textContent = `
      [data-dcamp-compact-dm-thread],
      [data-dcamp-compact-dm-thread] body { overflow: hidden; }
      [data-dcamp-compact-dm-thread] #topbar {
        position: fixed;
        inset-inline: 0;
        background: var(--bg);
      }
      [data-dcamp-compact-dm-thread] #dc-shell {
        padding-top: var(--dcamp-dm-topbar-height, 0px);
      }
      [data-dcamp-compact-dm-thread] #app { padding-bottom: 0; }
      [data-dcamp-compact-dm-thread] #app > .page-head:has(+ .pings-layout) { display: none; }
      [data-dcamp-compact-dm-thread] .ping-thread {
        flex: none;
        height: calc(var(--dcamp-dm-viewport-height, 100dvh) - var(--dcamp-dm-topbar-height, 0px) - 24px);
      }
      [data-dcamp-compact-dm-thread] .ping-scroll {
        flex: 1 1 0;
        min-height: 0;
        max-height: none;
        overscroll-behavior-y: contain;
      }
      [data-dcamp-compact-dm-thread] .ping-thread > :is(.th-head, .ping-compose) { flex: none; }
      [data-dcamp-compact-dm-thread] .dm-row .action-menu {
        position: sticky;
        top: 8px;
        align-self: flex-start;
      }
      [data-dcamp-compact-dm-thread] .dm-row .am-btn { opacity: 1; }
      [data-dcamp-compact-dm-thread] .dm-row :is(th, td) {
        min-inline-size: 8em;
        overflow-wrap: normal;
      }
    `;
    document.head.append(style);
    const toolbarSize = new ResizeObserver(() => {
      document.documentElement.style.setProperty("--dcamp-dm-topbar-height", topbar.offsetHeight + "px");
    });
    toolbarSize.observe(topbar);
    const viewport = window.visualViewport;
    function resizeThread() {
      if (viewport) {
        document.documentElement.style.setProperty("--dcamp-dm-viewport-height", viewport.height + "px");
      }
    }
    viewport?.addEventListener("resize", resizeThread);
    resizeThread();

    let boundScroll;
    const threadChanges = new MutationObserver(() => {
      if (!document.documentElement.hasAttribute("data-dcamp-compact-dm-thread")) return;
      const scroll = app.querySelector(".ping-scroll");
      if (!scroll || scroll === boundScroll) return;
      boundScroll = scroll;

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

      // A thread mounts with delayed composer autofocus. Leave focus alone
      // while reading and let the first explicit interaction open the editor.
      const editor = app.querySelector(".ping-compose trix-editor");
      if (editor && !editor.matches(":focus")) {
        const focus = editor.focus.bind(editor);
        editor.addEventListener("pointerdown", () => { delete editor.focus; }, { once: true });
        editor.focus = (...args) => {
          if (args.length) return focus(...args);
          delete editor.focus;
        };
      }
    });
    threadChanges.observe(app, { childList: true, subtree: true });
  }, { once: true });
})();

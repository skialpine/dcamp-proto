(() => {
  if (!dcampForumPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    if (!app) return;

    let boundScroll;
    const threadChanges = new MutationObserver(() => {
      if (!/^\/(?:support\/)?dcamp\/(?:dm|pings)(?:\/|$)/.test(location.pathname)) return;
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
    });
    threadChanges.observe(app, { childList: true, subtree: true });
  }, { once: true });
})();

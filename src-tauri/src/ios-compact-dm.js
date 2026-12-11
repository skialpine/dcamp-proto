(() => {
  if (!dcampForumPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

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
  }, { once: true });
})();

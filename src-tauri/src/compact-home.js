(() => {
  const phone = /\biPhone\b|\bAndroid\b.*\bMobile\b/.test(navigator.userAgent);
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = `
      @media (max-width: 640px) {
        #topbar .topbar-inner { flex-wrap: wrap; }
        #topbar #crumbs { flex-basis: 0; }
        #topbar .topbar-right { margin-inline-start: auto; }
      }
    `;
    // The SPA stacks its desktop sidebar above the page at this breakpoint.
    // Keep the standalone views and leave the saved pin for a wider viewport.
    if (phone) style.textContent += `
      @media (max-width: 760px) {
        #dc-sidebar,
        .nfy-out .nfy-pin,
        .ra-pin,
        .sum-pin,
        #app:has(> .bm-page) > .page-head > button:has(.fa-thumbtack) {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }, { once: true });
})();

(() => {
  const phone = /\biPhone\b|\bAndroid\b.*\bMobile\b/.test(navigator.userAgent);
  if (location.origin !== "https://decentespresso.com" || !phone) return;

  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    // The SPA stacks its desktop sidebar above the page at this breakpoint.
    // Keep the standalone views and leave the saved pin for a wider viewport.
    style.textContent = `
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

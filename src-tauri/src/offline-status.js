(() => {
  const forum = typeof dcampForumPage === "boolean" ? dcampForumPage :
    location.origin === "https://decentespresso.com";
  if (!forum || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  function install() {
    const notice = document.createElement("div");
    notice.id = "dcamp-prototype-offline";
    notice.setAttribute("role", "status");
    notice.style.cssText = "position:fixed;inset-inline:1rem;bottom:calc(1rem + env(safe-area-inset-bottom));max-width:32rem;margin:auto;z-index:10000;padding:.65rem 1rem;border-radius:.5rem;background:#262626;color:white;text-align:center;pointer-events:none;";
    document.body.appendChild(notice);

    function update() {
      notice.textContent = navigator.onLine ? "" : "You’re offline. Reconnect to get new content.";
      notice.hidden = navigator.onLine;
    }
    window.addEventListener("offline", update);
    window.addEventListener("online", update);
    update();
  }

  document.addEventListener("DOMContentLoaded", install, { once: true });
})();

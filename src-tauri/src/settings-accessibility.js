(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  function labelEmail() {
    const email = document.querySelector("#app .set-page #set-email");
    if (!email || email.labels.length || email.hasAttribute("aria-label") ||
        email.hasAttribute("aria-labelledby")) return;
    const label = email.closest(".field")?.querySelector(":scope > label");
    if (label && !label.htmlFor) label.htmlFor = email.id;
  }

  document.addEventListener("DOMContentLoaded", () => {
    labelEmail();
    new MutationObserver(labelEmail).observe(document.body, { childList: true, subtree: true });
  }, { once: true });
})();

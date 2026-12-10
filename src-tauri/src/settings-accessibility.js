(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  function nameSettingsControls() {
    const settings = document.querySelector("#app .set-page");
    if (!settings) return;

    for (const field of settings.querySelectorAll("#set-name, #set-about, #set-email")) {
      if (field.labels.length || field.hasAttribute("aria-label") ||
          field.hasAttribute("aria-labelledby")) continue;
      const label = field.closest(".field")?.querySelector(":scope > label");
      if (label && !label.htmlFor) label.htmlFor = field.id;
    }

    const notifications = settings.querySelector("#set-notif");
    const header = notifications?.querySelector(".notif-head");
    if (!header) return;
    for (const row of notifications.querySelectorAll(".notif-row:not(.notif-head)")) {
      const event = row.querySelector(".notif-label")?.textContent.trim();
      if (!event) continue;
      [...row.children].forEach((cell, index) => {
        const checkbox = cell.querySelector('input[type="checkbox"]');
        const channel = header.children[index]?.textContent.trim();
        if (checkbox && channel && !checkbox.labels.length &&
            !checkbox.hasAttribute("aria-label") && !checkbox.hasAttribute("aria-labelledby")) {
          checkbox.setAttribute("aria-label", `${event}, ${channel}`);
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    nameSettingsControls();
    new MutationObserver(nameSettingsControls).observe(document.body, { childList: true, subtree: true });
  }, { once: true });
})();

(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  const selector = ".boosts button.boost[data-emoji]";
  function describe(button) {
    if (!button.hasAttribute("aria-pressed")) {
      button.setAttribute("aria-pressed", String(button.classList.contains("mine")));
    }
    if (button.hasAttribute("aria-label") || button.hasAttribute("aria-labelledby")) return;
    const note = button.querySelector(":scope > .n")?.textContent.trim();
    const glyphs = button.querySelectorAll(":scope > .g").length;
    // Text notes use ×N for the total. Emoji show up to eight glyphs and +N.
    const count = note?.startsWith("×") ? Number(note.slice(1))
      : glyphs + (note?.startsWith("+") ? Number(note.slice(1)) : 0);
    const emoji = button.dataset.emoji;
    const name = emoji.startsWith("fa:") ? emoji.slice(3).replace(/-/g, " ") : emoji;
    button.setAttribute("aria-label", `${name}, ${count || 1}`);
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(selector).forEach(describe);
    // The SPA replaces reaction groups after voting and when a thread is redrawn.
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.matches(selector)) describe(node);
          node.querySelectorAll(selector).forEach(describe);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }, { once: true });
})();

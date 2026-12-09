(() => {
  if (location.origin !== "https://decentespresso.com") return;

  const storageKey = "dcamp_prototype_mac_text_scale";
  const steps = [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.75, 2];
  let scale = 1;
  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (steps.includes(saved)) scale = saved;
  } catch {
    // A storage error only affects persistence.
  }
  const schedule = createTextScaler(() => scale);

  function changeSize(action) {
    const index = steps.indexOf(scale);
    let next;
    if (action === "bigger") next = steps[Math.min(index + 1, steps.length - 1)];
    else if (action === "smaller") next = steps[Math.max(index - 1, 0)];
    else if (action === "default") next = 1;
    else return;
    if (next === scale) return;
    scale = next;

    try {
      localStorage.setItem(storageKey, String(scale));
    } catch {
      // Continue using the chosen size for this session.
    }
    schedule();
  }

  window.addEventListener("dcamp-desktop-text-size", ({ detail }) => changeSize(detail));
  window.addEventListener("keydown", (event) => {
    // The native menu handles Command/Ctrl + Equal. Also accept the literal
    // Plus key, as used by the prior Mac app and on numeric keypads.
    const primary = /Mac/.test(navigator.platform) ? event.metaKey : event.ctrlKey;
    if (!primary || event.altKey || event.key !== "+" || event.defaultPrevented) return;
    event.preventDefault();
    changeSize("bigger");
  });

  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver(() => {
      if (scale !== 1) schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    schedule();
  }, { once: true });
})();

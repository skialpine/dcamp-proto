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

  window.addEventListener("dcamp-desktop-text-size", ({ detail }) => {
    const index = steps.indexOf(scale);
    let next;
    if (detail === "bigger") next = steps[Math.min(index + 1, steps.length - 1)];
    else if (detail === "smaller") next = steps[Math.max(index - 1, 0)];
    else if (detail === "default") next = 1;
    else return;
    if (next === scale) return;
    scale = next;

    try {
      localStorage.setItem(storageKey, String(scale));
    } catch {
      // Continue using the chosen size for this session.
    }
    schedule();
  });

  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver(() => {
      if (scale !== 1) schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    schedule();
  }, { once: true });
})();

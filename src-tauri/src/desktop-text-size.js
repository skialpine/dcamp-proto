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
    const platform = navigator.platform;
    const primary = /Mac/.test(platform) ? event.metaKey : event.ctrlKey;
    if (!primary || event.altKey || event.defaultPrevented) return;
    let action;
    if (event.key === "+") action = "bigger";
    // Windows can deliver shortcuts directly to the focused WebView2 control.
    else if (platform === "Win32" && !event.shiftKey && !event.metaKey) {
      if (event.key === "=") action = "bigger";
      else if (event.key === "-") action = "smaller";
      else if (event.key === "0") action = "default";
    }
    if (!action) return;
    event.preventDefault();
    changeSize(action);
  });

  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver(() => {
      if (scale !== 1) schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    schedule();
  }, { once: true });
})();

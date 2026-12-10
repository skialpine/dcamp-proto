(() => {
  if (typeof dcampTextPage === "boolean" ? !dcampTextPage :
      location.origin !== "https://decentespresso.com") return;

  const storageKey = "dcamp_prototype_mac_text_scale";
  const preferenceId = "dcamp-desktop-text-size";
  const steps = [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.75, 2];
  let scale = 1;
  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (steps.includes(saved)) scale = saved;
  } catch {
    // A storage error only affects persistence.
  }
  const schedule = createTextScaler(() => scale);

  function applyScale(next) {
    if (!steps.includes(next) || next === scale) return;
    scale = next;
    const preference = document.getElementById(preferenceId);
    if (preference) preference.value = String(scale);

    try {
      localStorage.setItem(storageKey, String(scale));
    } catch {
      // Continue using the chosen size for this session.
    }
    schedule();
  }

  function changeSize(action) {
    const index = steps.indexOf(scale);
    if (action === "bigger") applyScale(steps[Math.min(index + 1, steps.length - 1)]);
    else if (action === "smaller") applyScale(steps[Math.max(index - 1, 0)]);
    else if (action === "default") applyScale(1);
  }

  function mountPreference() {
    const settings = document.querySelector("#app .set-page");
    if (!settings || settings.querySelector(`#${preferenceId}`)) return;

    const translate = text => window.dcampApp?.t(text) ?? text;
    const field = document.createElement("div");
    field.className = "field";
    const label = document.createElement("label");
    label.htmlFor = preferenceId;
    label.textContent = translate("Text size");
    const select = document.createElement("select");
    select.id = preferenceId;
    select.className = "input";
    for (const step of steps) {
      const text = step === 1 ? translate("Default") : `${Math.round(step * 100)}%`;
      select.add(new Option(text, String(step)));
    }
    select.value = String(scale);
    select.addEventListener("change", () => applyScale(Number(select.value)));
    const preview = document.createElement("p");
    preview.textContent = translate("This is how messages will look.");
    field.append(label, select, preview);
    settings.prepend(field);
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
      mountPreference();
      if (scale !== 1) schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    mountPreference();
    schedule();
  }, { once: true });
})();

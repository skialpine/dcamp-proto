(() => {
  if (typeof dcampTextPage === "boolean" ? !dcampTextPage :
      location.origin !== "https://decentespresso.com") return;

  const preferenceKey = "dcamp_prototype_ios_text_size";
  const choices = [
    ["system", "Follow iOS", null],
    ["small", "Small", 15],
    ["standard", "Standard", 17],
    ["large", "Large", 19],
    ["extraLarge", "Extra large", 23],
    ["extraExtraLarge", "Extra extra large", 28],
  ];
  let preference = "system";
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (choices.some(([value]) => value === saved)) preference = saved;
  } catch {
    // A temporarily unavailable store only affects persistence.
  }
  let systemScale = 1;
  const currentScale = () => {
    const size = choices.find(([value]) => value === preference)?.[2];
    return size == null ? systemScale : size / 17;
  };
  const schedule = createTextScaler(currentScale);

  function mountPreference() {
    const settings = document.querySelector("#app .set-page");
    if (!settings || settings.querySelector("#dcamp-ios-text-size")) return;

    const translate = text => window.dcampApp?.t(text) ?? text;
    const field = document.createElement("div");
    field.className = "field";
    const label = document.createElement("label");
    label.htmlFor = "dcamp-ios-text-size";
    label.textContent = translate("Text size");
    const select = document.createElement("select");
    select.id = label.htmlFor;
    select.className = "input";
    for (const [value, text] of choices) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = translate(text);
      select.append(option);
    }
    select.value = preference;
    select.addEventListener("change", () => {
      preference = select.value;
      try {
        localStorage.setItem(preferenceKey, preference);
      } catch {
        // Apply the choice for this session even if storage is unavailable.
      }
      schedule();
    });
    const preview = document.createElement("p");
    preview.textContent = translate("This is how messages will look.");
    field.append(label, select, preview);
    settings.prepend(field);
  }

  window.addEventListener("dcamp-native-text-size", event => {
    if (!Number.isFinite(event.detail) || event.detail <= 0) return;
    systemScale = event.detail;
    if (preference === "system") schedule();
  });

  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver(() => {
      mountPreference();
      if (currentScale() !== 1) schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    mountPreference();
    schedule();
  }, { once: true });
})();

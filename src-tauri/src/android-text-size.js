(() => {
  if (typeof dcampTextPage === "boolean" ? !dcampTextPage :
      location.origin !== "https://decentespresso.com") return;
  const choices = [
    ["system", "Follow Android"], ["small", "Small"], ["standard", "Standard"],
    ["large", "Large"], ["extraLarge", "Extra large"], ["extraExtraLarge", "Extra extra large"],
  ];
  const invoke = (choice) =>
    window.__TAURI_INTERNALS__.invoke("plugin:dcamp-android-text-size|text_size", { choice });

  function mountPreference() {
    if (!/^\/dcamp\/settings\/?$/.test(location.pathname)) return;
    const settings = document.querySelector("#app .set-page");
    if (!settings || settings.querySelector("#dcamp-android-text-size")) return;
    const translate = text => window.dcampApp?.t(text) ?? text;
    const field = document.createElement("div");
    field.className = "field";
    const label = document.createElement("label");
    label.htmlFor = "dcamp-android-text-size";
    label.textContent = translate("Text size");
    const select = document.createElement("select");
    select.id = label.htmlFor;
    select.className = "input";
    for (const [value, text] of choices) select.add(new Option(translate(text), value));
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    field.append(label, select, status);
    settings.prepend(field);

    let current = "system";
    async function apply(choice) {
      select.disabled = true;
      try {
        current = await invoke(choice);
        status.textContent = translate("This is how messages will look.");
      } catch {
        status.textContent = translate("Couldn’t change text size.");
      } finally {
        select.value = current;
        select.disabled = false;
      }
    }
    select.addEventListener("change", () => { void apply(select.value); });
    void apply(null);
  }

  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver(mountPreference).observe(document.body, { childList: true, subtree: true });
    mountPreference();
  }, { once: true });
})();

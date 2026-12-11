(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;
  const choices = [
    ["system", "Follow Android"], ["small", "Small"], ["standard", "Standard"],
    ["large", "Large"], ["extraLarge", "Extra large"], ["extraExtraLarge", "Extra extra large"],
  ];
  const invoke = (choice) =>
    window.__TAURI_INTERNALS__.invoke("plugin:dcamp-android-text-size|text_size", { choice });

  function mountPreference() {
    if (!/^\/dcamp\/settings\/?$/.test(location.pathname)) return;
    const setting = mountTextSizeSetting("dcamp-android-text-size", choices, { announce: true });
    if (!setting) return;
    const { select, preview } = setting;
    const translate = text => window.dcampApp?.t(text) ?? text;
    let current = "system";
    async function apply(choice) {
      select.disabled = true;
      try {
        current = await invoke(choice);
        preview.textContent = translate("This is how messages will look.");
      } catch {
        preview.textContent = translate("Couldn’t change text size.");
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

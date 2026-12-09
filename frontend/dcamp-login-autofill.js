(() => {
  if (!/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;
  const installed = Symbol.for("dcamp.loginAutofill");
  if (window[installed]) return;
  window[installed] = true;

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    if (!app) return;

    function labelLoginFields() {
      for (const input of app.querySelectorAll(".login-card .login-form .field > input")) {
        if (input.type === "email" && input.name === "email" && input.autocomplete === "email") {
          input.autocomplete = "username";
        }

        const label = input.parentElement.querySelector("label");
        if (label && !label.htmlFor && input.name) {
          input.id ||= `dcamp-login-${input.name}`;
          label.htmlFor = input.id;
        }
      }
    }

    // The hosted SPA replaces the whole login card between the two steps.
    new MutationObserver(labelLoginFields).observe(app, { childList: true });
    labelLoginFields();
  }, { once: true });
})();

(() => {
  const login = window.webkit?.messageHandlers?.dcampLogin;
  if (!login || window !== top || location.origin !== "https://decentespresso.com" ||
      !location.pathname.startsWith("/dcamp/")) return;

  // Only a hint survives a page reload. The native handler owns the credential.
  const key = "dcamp-browser-login";
  let active = false;
  if (sessionStorage.getItem(key)) {
    Object.defineProperty(window, "DCAMP_AUTHED", {
      configurable: true,
      set(value) {
        active = value === 0;
        Object.defineProperty(window, "DCAMP_AUTHED", {
          value: active ? 1 : value, writable: true, configurable: true,
        });
        if (!active) sessionStorage.removeItem(key);
      },
    });
  }

  const fetchPage = window.fetch.bind(window);
  window.fetch = async (input, options) => {
    if (!active) return fetchPage(input, options);
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin !== location.origin || url.pathname !== "/support/dcamp/api.adp") {
      return fetchPage(input, options);
    }
    const method = (options?.method || input.method || "GET").toUpperCase();
    const request = { query: url.search.slice(1) };
    if (method === "POST") {
      request.body = options?.body instanceof FormData
        ? new URLSearchParams(options.body).toString() : String(options?.body ?? "");
    } else if (method !== "GET") throw Error("Unsupported request");
    const action = url.searchParams.get("action");
    if (action === "auth_logout") {
      active = false;
      sessionStorage.removeItem(key);
    }
    try {
      const { status, text } = await login.postMessage(request);
      if (action === "bootstrap" && (status === 401 || !JSON.parse(text).me?.id)) {
        sessionStorage.removeItem(key);
        location.reload();
      }
      return new Response(text, { status, headers: { "Content-Type": "application/json" } });
    } catch (error) {
      if (action === "bootstrap" && String(error).includes("Signed out")) {
        sessionStorage.removeItem(key);
        location.reload();
      }
      throw error;
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    if (!app) return;
    function addLogin() {
      const email = app.querySelector("#login-email");
      const form = email?.form;
      if (!form || form.querySelector(".login-error") || app.querySelector("#dcamp-browser-login")) return;
      const button = document.createElement("button");
      button.id = "dcamp-browser-login";
      button.className = "btn primary login-go";
      button.textContent = "Sign in with Decent";
      button.style.marginBottom = "18px";
      const fallback = document.createElement("button");
      fallback.className = "btn login-go";
      fallback.textContent = "Use email or create an account";
      function showEmail() {
        fallback.remove();
        form.hidden = false;
        email.focus();
      }
      fallback.onclick = showEmail;
      button.onclick = async event => {
        if (!event.isTrusted || button.disabled) return;
        button.disabled = fallback.disabled = true;
        try {
          if (await login.postMessage("login")) {
            sessionStorage.setItem(key, "1");
            location.reload();
            return;
          }
        } catch {
          button.textContent = "Try browser sign-in again";
        }
        button.disabled = false;
        showEmail();
      };
      form.hidden = true;
      form.before(button, fallback);
      form.parentElement.querySelector(".login-passkey")?.remove();
      button.focus();
    }
    new MutationObserver(addLogin).observe(app, { childList: true });
    addLogin();
  });
})();

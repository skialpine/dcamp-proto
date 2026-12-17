(() => {
  function androidLogin(channel) {
    if (!channel) return;
    const pending = new Map();
    let next = 0;
    channel.onmessage = event => {
      const { id, result, error } = JSON.parse(event.data);
      const task = pending.get(id);
      if (!task) return;
      pending.delete(id);
      if (error) task.reject(new Error(error));
      else task.resolve(result);
    };
    return {
      postMessage(message) {
        return new Promise((resolve, reject) => {
          const id = ++next;
          pending.set(id, { resolve, reject });
          try { channel.postMessage(JSON.stringify({ id, message })); }
          catch (error) { pending.delete(id); reject(error); }
        });
      },
    };
  }

  const login = window.webkit?.messageHandlers?.dcampLogin ?? androidLogin(window.dcampLoginAndroid);
  if (!login || window !== top || location.origin !== "https://decentespresso.com" ||
      !location.pathname.startsWith("/dcamp/")) return;

  // Only a sign-in hint belongs in web storage. The native handler owns the credential.
  const key = "dcamp-browser-login";
  let active = false;
  async function forgetSession() {
    active = false;
    localStorage.removeItem(key);
    if (!await login.postMessage("forget").catch(() => false)) {
      alert("Could not delete the saved sign-in. Please retry after unlocking your device.");
    }
  }
  if (localStorage.getItem(key)) {
    Object.defineProperty(window, "DCAMP_AUTHED", {
      configurable: true,
      set(value) {
        active = value === 0;
        Object.defineProperty(window, "DCAMP_AUTHED", {
          value: active ? 1 : value, writable: true, configurable: true,
        });
        if (!active) void forgetSession();
      },
    });
  }

  // The hosted Trix editor and avatar picker both use XHR for attachment uploads.
  // Let WebKit/Chromium encode filenames, boundaries and bytes before crossing IPC.
  async function upload(form) {
    const multipart = new Response(form);
    const contentType = multipart.headers.get("content-type");
    const blob = await multipart.blob();
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    if (!active) throw Error("Signed out");
    return login.postMessage({ query: "", multipart: data, contentType });
  }

  const xhr = XMLHttpRequest.prototype;
  const open = xhr.open;
  const send = xhr.send;
  const uploads = new WeakSet();
  xhr.open = function(method, path, ...args) {
    uploads.delete(this);
    if (active && method === "POST" &&
        new URL(path, location.href).href === location.origin + "/support/dcamp/api.adp") {
      uploads.add(this);
    }
    return open.call(this, method, path, ...args);
  };
  xhr.send = function(form) {
    if (!uploads.has(this) || !(form instanceof FormData) || form.get("action") !== "upload") {
      return send.call(this, form);
    }
    upload(form).then(({ status, text }) => {
      Object.defineProperties(this, {
        status: { value: status }, responseText: { value: text }, readyState: { value: 4 },
      });
      this.dispatchEvent(new ProgressEvent("load"));
    }, () => this.dispatchEvent(new ProgressEvent("error")));
  };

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
      localStorage.removeItem(key);
    }
    try {
      const { status, text } = await login.postMessage(request);
      const bootstrap = action === "bootstrap" && status === 200 ? JSON.parse(text) : null;
      if (active && action === "bootstrap" && (status === 401 ||
          (bootstrap && bootstrap.ok !== false && "me" in bootstrap && !bootstrap.me?.id))) {
        await forgetSession();
        location.reload();
      }
      return new Response(text, { status, headers: { "Content-Type": "application/json" } });
    } catch (error) {
      if (action === "auth_logout") await forgetSession();
      if (action === "bootstrap" && String(error).includes("Signed out")) {
        localStorage.removeItem(key);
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
            localStorage.setItem(key, "1");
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

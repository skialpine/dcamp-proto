(() => {
  function androidLogin(channel) {
    if (!channel) return;
    const pending = new Map();
    let next = 0;
    channel.onmessage = event => {
      const { id, result, error, loaded, total } = JSON.parse(event.data);
      const task = pending.get(id);
      if (!task) return;
      if (loaded != null) {
        task.progress?.(loaded, total);
        return;
      }
      pending.delete(id);
      if (error) task.reject(new Error(error));
      else task.resolve(result);
    };
    return {
      postMessage(message, progress) {
        return new Promise((resolve, reject) => {
          const id = ++next;
          pending.set(id, { resolve, reject, progress });
          try { channel.postMessage(JSON.stringify({ id, message })); }
          catch (error) { pending.delete(id); reject(error); }
        });
      },
    };
  }

  const apple = window.webkit?.messageHandlers?.dcampLogin;
  const login = apple ?? androidLogin(window.dcampLoginAndroid);
  // Rust restricts injection to the canonical site and its supported language hosts.
  if (!login || window !== top || !location.pathname.startsWith("/dcamp/")) return;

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

  let member;
  let expired = false;
  // Register before the direct-entry Back shortcut mounts on DOMContentLoaded.
  window.addEventListener("keydown", event => {
    if (["Escape", "ArrowLeft", "ArrowRight"].includes(event.key) &&
        document.querySelector("#dcamp-session-notice[open]")) event.stopImmediatePropagation();
  }, true);

  function notice(message, buttonText, action) {
    const dialog = document.createElement("dialog");
    dialog.style.cssText = "max-width:min(90vw,26rem);border:0;border-radius:1rem;padding:1.5rem;color-scheme:light dark";
    const text = document.createElement("p");
    text.textContent = message;
    const button = document.createElement("button");
    button.className = "btn primary";
    button.textContent = buttonText;
    button.onclick = async event => {
      if (!event.isTrusted || button.disabled) return;
      for (const control of dialog.querySelectorAll("button")) control.disabled = true;
      try {
        if (!action || await action(text)) dialog.close();
      } catch {
        text.textContent = "Couldn’t sign in. Please try again.";
      } finally {
        for (const control of dialog.querySelectorAll("button")) control.disabled = false;
      }
    };
    dialog.id = "dcamp-session-notice";
    dialog.onclose = () => dialog.remove();
    dialog.append(text, button);
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  }

  async function expire() {
    if (!active) return;
    expired = true;
    await forgetSession();
    if (!member) return location.reload();

    // Keep the editor alive, including edits the SPA does not autosave.
    // Never replay a failed send or resume another member's screen.
    const dialog = notice("Your session expired. Sign in again to continue. Retry any failed send or upload.",
      "Sign in with Decent", async textNode => {
        if (!await login.postMessage("login")) return false;
        try {
          const { status, text } = await login.postMessage({ query: "action=bootstrap" });
          const info = status === 200 && JSON.parse(text);
          if (!info?.me?.id || info.ok === false) throw Error("Sign-in failed");
          if (String(info.me.id) !== member) {
            await forgetSession();
            textNode.textContent = "This draft belongs to another account. Sign in with the original account to continue.";
            return false;
          }
          localStorage.setItem(key, "1");
        } catch (error) {
          await forgetSession();
          throw error;
        }
        expired = false;
        active = true;
        return true;
      });
    dialog.oncancel = event => event.preventDefault();
    const leave = document.createElement("button");
    leave.className = "btn";
    leave.textContent = "Discard unsaved edits and return to login";
    leave.onclick = () => location.reload();
    dialog.append(" ", leave);
  }

  async function authenticated(message, progress) {
    if (expired) throw Error("Signed out");
    try {
      const response = apple ? await apple.postMessage(message) : await login.postMessage(message, progress);
      if (response.status === 401) throw Error("Signed out");
      return response;
    } catch (error) {
      if (String(error).includes("Signed out")) await expire();
      throw error;
    }
  }

  // Avoid reusing a still-running native upload’s ID after a page reload.
  let nextUpload = Date.now() * 1000;
  // The hosted Trix editor and avatar picker both use XHR for attachment uploads.
  // Let WebKit/Chromium encode filenames, boundaries and bytes before crossing IPC.
  async function upload(form, target) {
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
    const uploadId = ++nextUpload;
    function progress(loaded, total) {
      target.dispatchEvent(new ProgressEvent("progress", { lengthComputable: true, loaded, total }));
    }
    function appleProgress({ detail }) {
      if (detail?.id === uploadId) progress(detail.loaded, detail.total);
    }
    if (apple) window.addEventListener("dcamp-upload-progress", appleProgress);
    try {
      return await authenticated({ query: "", multipart: data, contentType, uploadId }, progress);
    } finally {
      if (apple) window.removeEventListener("dcamp-upload-progress", appleProgress);
    }
  }

  const xhr = XMLHttpRequest.prototype;
  const open = xhr.open;
  const send = xhr.send;
  const uploads = new WeakSet();
  xhr.open = function(method, path, ...args) {
    uploads.delete(this);
    if ((active || expired) && method === "POST" &&
        new URL(path, location.href).href === location.origin + "/support/dcamp/api.adp") {
      uploads.add(this);
    }
    return open.call(this, method, path, ...args);
  };
  xhr.send = function(form) {
    if (!uploads.has(this) || !(form instanceof FormData) || form.get("action") !== "upload") {
      return send.call(this, form);
    }
    upload(form, this.upload).then(({ status, text }) => {
      Object.defineProperties(this, {
        status: { value: status }, responseText: { value: text }, readyState: { value: 4 },
      });
      this.dispatchEvent(new ProgressEvent("load"));
    }, () => this.dispatchEvent(new ProgressEvent("error")));
  };

  const fetchPage = window.fetch.bind(window);
  window.fetch = async (input, options) => {
    if (!active && !expired) return fetchPage(input, options);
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
      try {
        const { status, text } = await login.postMessage(request);
        if (status === 204) return Response.json({ ok: true });
        if (status >= 200 && status < 300 && JSON.parse(text)?.ok === true) {
          return new Response(text, { status });
        }
      } catch {
        await forgetSession();
      }
      notice("Signed out on this device. Couldn’t confirm that Decent revoked the session.", "OK");
      throw Error("Session revocation unconfirmed");
    }
    const { status, text } = await authenticated(request);
    if (action === "bootstrap" && status === 200) {
      const data = JSON.parse(text);
      if (data?.ok !== false && data?.me?.id) member = String(data.me.id);
      else if (data && data.ok !== false && "me" in data) {
        await expire();
        throw Error("Signed out");
      }
    }
    return new Response(text, { status, headers: { "Content-Type": "application/json" } });
  };

  document.addEventListener("DOMContentLoaded", async () => {
    const app = document.getElementById("app");
    if (!app) return;
    // A language switch lands on a new origin with its own localStorage.
    // Ask native code once before offering sign-in. Never copy the token into the page.
    if (window.DCAMP_AUTHED === 0 && !active) {
      app.hidden = true;
      try {
        // Polling must not clear the device subscription during this handoff.
        window.dcampRestoringSession = login.postMessage("hasSession");
        if (await window.dcampRestoringSession) {
          localStorage.setItem(key, "1");
          location.reload();
          return;
        }
      } catch {
        // A missing or unavailable native session still permits email sign-in.
      }
      app.hidden = false;
    }
    function addLogin() {
      const email = app.querySelector("#login-email");
      const form = email?.form;
      if (!form || app.querySelector("#dcamp-browser-login")) return;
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
      form.parentElement.querySelector(".login-passkey")?.remove();
      if (form.querySelector(".login-error")) {
        form.before(button);
        return;
      }
      form.hidden = true;
      form.before(button, fallback);
      button.focus();
    }
    new MutationObserver(addLogin).observe(app, { childList: true });
    addLogin();
  });
})();

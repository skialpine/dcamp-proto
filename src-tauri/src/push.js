(() => {
  const macPolling = dcampPushPlatform === "mac-poll";
  const androidPolling = dcampPushPlatform === "android-poll";
  const backgroundPolling = dcampPushPlatform === "poll" || macPolling || androidPolling;
  const canonicalPage = location.origin === "https://decentespresso.com";
  const pollPage = backgroundPolling && typeof dcampForumPage === "boolean" && dcampForumPage;
  if ((!canonicalPage && !pollPage) || !/^\/dcamp(?:\/|$)/.test(location.pathname)) return;

  const api = new URL("/support/dcamp/api.adp", location.origin);
  const preferenceKey = "dcamp_prototype_push_member";
  const bindingKey = "dcamp_prototype_push_binding";
  const migrationKey = "dcamp_prototype_poll_migrated";
  const request = window.fetch.bind(window);
  const invoke = (command) => window.__TAURI_INTERNALS__.invoke("plugin:dcamp-push|" + command);
  function member() {
    const id = window.DCAMP_AUTHED && window.dcampApp?.state()?.me?.id;
    return id ? String(id) : "";
  }
  function binding() {
    try {
      const raw = localStorage.getItem(bindingKey);
      if (raw === null) return null;
      const saved = JSON.parse(raw);
      if (typeof saved?.member === "string" && saved.member.trim() &&
          typeof saved.token === "string" && saved.token.trim() &&
          (saved.confirmed === undefined || typeof saved.confirmed === "boolean")) {
        return saved;
      }
    } catch {
      // An unknown prior binding must block a new registration.
    }
  }
  let pollingEnabled = false;
  let refreshPermission = false;
  const enabledFor = (id) => !!id && (backgroundPolling
    ? nativeMember === id && pollingEnabled
    : localStorage.getItem(preferenceKey) === id);
  const settingEnabledFor = (id) => enabledFor(id) || (!backgroundPolling && binding()?.member === id);
  let running;
  let nativeMember;
  let registrationStatus = "";
  let paintSetting = () => {};
  let loggingOut = false;
  let retryAfter = 0;
  let migrationChecked = false;

  async function post(action, params) {
    const endpoint = new URL(api);
    endpoint.searchParams.set("action", action);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await request(endpoint, {
        method: "POST",
        credentials: "same-origin",
        body: new URLSearchParams(params),
        signal: controller.signal,
      });
      if (!response.ok || (await response.json())?.ok === false) {
        throw new Error("dcamp could not update notification registration");
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  async function removeBinding(id) {
    const saved = binding();
    if (!saved || saved.member !== id) return;
    await post("push_unregister", { token: saved.token });
    localStorage.removeItem(bindingKey);
  }

  function openRoute(envelope, id) {
    if (!envelope) return;
    let notification;
    try {
      notification = JSON.parse(envelope);
    } catch {
      return;
    }
    if (notification?.person_id !== id || typeof notification.route !== "string") return;
    const route = notification.route;
    const token = route.replace(/^#/, "");
    // Only the SPA's internal notification destinations are accepted.
    if (/^\/(?:message\/\d+(?:\?c=\d+)?|(?:pings|dm)\/\d+(?:\?m=\d+)?|chat(?:\?m=\d+)?|room\/\d+|activity|reactions)$/.test(token)) {
      window.dcampApp.go(token);
    }
  }

  async function syncPolling(id) {
    const sameMember = nativeMember === id;
    const configure = !sameMember || (refreshPermission && pollingEnabled);
    refreshPermission = false;
    if (configure) await configurePolling(id, false);
    const state = await invoke("poll_status");
    if (member() !== id || loggingOut) return;
    pollingEnabled = state !== 0;
    // A passive Mac permission recheck must not release the native queue
    // to the SPA if the window loses focus while authorization is pending.
    if (!(macPolling && sameMember && state === 1 && registrationStatus === "enabled")) {
      registrationStatus = ["", "pending", "enabled", "permission_denied", "native_failed"][state]
        ?? "native_failed";
    }
    if (!pollingEnabled) return;
    const route = await invoke("take_route");
    if (member() === id && enabledFor(id) && !loggingOut) openRoute(route, id);
  }

  async function configurePolling(id, ask) {
    await window.__TAURI_INTERNALS__.invoke("plugin:dcamp-push|configure_poll", {
      member: id || null,
      ask,
    });
    if (nativeMember !== id || ask) pollingEnabled = !!id && ask;
    nativeMember = id;
  }

  async function sync(id) {
    if (backgroundPolling) {
      await syncPolling(id);
      return;
    }
    if (binding() === undefined) return;
    if (!migrationChecked) {
      migrationChecked = true;
      if (!localStorage.getItem(migrationKey)) {
        const optedIn = await window.__TAURI_INTERNALS__.invoke("plugin:dcamp-push|previous_poll_opt_in", { member: id })
          .catch(() => null);
        if (member() !== id || loggingOut) return;
        if (optedIn === true) localStorage.setItem(preferenceKey, id);
        if (optedIn === false && enabledFor(id)) localStorage.removeItem(preferenceKey);
        if (optedIn !== null) localStorage.setItem(migrationKey, "1");
      }
    }
    const saved = binding();
    if (saved === undefined) return;
    const route = await invoke("take_route").catch(() => null);
    if (saved?.member === id && saved.confirmed && enabledFor(id) && member() === id && !loggingOut) {
      openRoute(route, id);
    }
    // A failed unregister leaves the previous binding in place. Do not reuse
    // that installation's token for another account without cleaning it up.
    if (!enabledFor(id) || member() !== id || loggingOut || (saved && saved.member !== id)) return;
    if (nativeMember !== id) {
      nativeMember = id;
      registrationStatus = "pending";
      retryAfter = 0;
      try {
        await invoke("start");
      } catch {
        registrationStatus = "native_failed";
      }
    }
    if (registrationStatus === "permission_denied" || registrationStatus === "native_failed") return;

    let token;
    try {
      token = await invoke("token");
    } catch (error) {
      registrationStatus = error === "permission_denied" ? "permission_denied" : "native_failed";
      return;
    }
    if (!token || loggingOut || member() !== id || !enabledFor(id)) return;
    if (saved?.token === token && saved.confirmed) {
      retryAfter = 0;
      registrationStatus = "enabled";
      return;
    }
    if (Date.now() < retryAfter) return;

    retryAfter = Date.now() + 30000;
    registrationStatus = "pending";
    paintSetting();
    try {
      if (saved && saved.token !== token) await removeBinding(id);
      if (loggingOut || member() !== id || !enabledFor(id)) return;
      // A lost response may still mean the server accepted the binding.
      // Persist the attempt before sending so opt-out and logout can remove it.
      localStorage.setItem(bindingKey, JSON.stringify({ member: id, token }));
      await post("push_register", { platform: dcampPushPlatform, token });
      localStorage.setItem(bindingKey, JSON.stringify({ member: id, token, confirmed: true }));
      retryAfter = 0;
      registrationStatus = "enabled";
    } catch {
      registrationStatus = "server_failed";
    }
  }

  function poll() {
    const id = member();
    const needsMigration = !backgroundPolling && !migrationChecked;
    if (running) return running;
    if (!id || loggingOut || document.hidden) return;
    if (!backgroundPolling) {
      const saved = binding();
      if (saved === undefined || (!needsMigration && !enabledFor(id) && !saved)) {
        paintSetting();
        return;
      }
    }
    running = sync(id).catch(() => {
      if (backgroundPolling) registrationStatus = "native_failed";
    }).finally(() => {
      running = undefined;
      paintSetting();
    });
    return running;
  }

  window.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const method = options?.method ?? (input instanceof Request ? input.method : "GET");
    const isNotificationAPI = url.origin === api.origin && url.pathname === api.pathname;
    const action = url.searchParams.get("action");
    if (macPolling && isNotificationAPI && action === "notif_poll" && method.toUpperCase() === "GET" &&
        registrationStatus === "enabled" && enabledFor(member()) && !document.hasFocus()) {
      // An inactive Mac window can stay visible in WebKit. Leave its queue for the native check.
      return Response.json({ ok: true, items: [] });
    }
    if (androidPolling && isNotificationAPI && action === "notif_poll" && method.toUpperCase() === "GET") {
      const id = member();
      const response = await request(input, options);
      if (!response.ok || !enabledFor(id) || member() !== id || loggingOut) return response;
      try {
        const delivered = new Set(await window.__TAURI_INTERNALS__.invoke("plugin:dcamp-push|poll_delivered", { member: id }));
        if (!delivered.size || member() !== id || loggingOut) return response;
        const data = await response.clone().json();
        if (Array.isArray(data?.items)) {
          const items = data.items.filter(item => !delivered.has(String(item.id)));
          return new Response(JSON.stringify({ ...data, items }), { headers: { "content-type": "application/json" } });
        }
      } catch {
        // Leave the hosted queue available if the local delivery history is inaccessible.
      }
      return response;
    }
    if (isNotificationAPI && action === "auth_logout" && method.toUpperCase() === "POST") {
      const id = member();
      loggingOut = true;
      await running;
      try {
        localStorage.removeItem(preferenceKey);
        if (backgroundPolling) await configurePolling("", false);
        else await removeBinding(id);
      } catch {
        // Sign-out must remain available when push or the network is down.
      }
    }
    return request(input, options);
  };

  function mountSetting() {
    const settings = document.querySelector("#app .set-page");
    const id = member();
    if (!settings || !id) return;
    const existing = settings.querySelector("#dcamp-push-setting");
    if (existing?.dataset.member === id) return;
    existing?.remove();
    const field = document.createElement("div");
    const button = document.createElement("button");
    const status = document.createElement("p");
    const retry = document.createElement("button");
    let settingError = "";
    field.id = "dcamp-push-setting";
    field.className = "field";
    field.dataset.member = id;
    button.type = "button";
    button.className = "btn";
    retry.type = "button";
    retry.className = "btn";
    status.setAttribute("role", "status");
    const t = (label) => window.dcampApp?.t(label) ?? label;
    retry.textContent = t("Retry device notification registration");
    function paint() {
      const buttonLabel = t(settingEnabledFor(id)
        ? "Turn off device notifications"
        : "Enable device notifications");
      if (button.textContent !== buttonLabel) button.textContent = buttonLabel;
      const state = enabledFor(id) ? (nativeMember === id ? registrationStatus : "pending") : "";
      const pollMessage = {
        pending: "Checking permission for background notifications…",
        enabled: macPolling
          ? "Background notifications are enabled while dcamp is running."
          : "Background notifications are enabled.",
        permission_denied: "Notification permission is off. Allow notifications in system settings, then retry.",
        native_failed: macPolling || androidPolling
          ? "Couldn’t schedule background notifications. Try again."
          : "Couldn’t schedule background notifications. Check Background App Refresh in system settings, then retry.",
      }[state];
      const unreadable = !backgroundPolling && binding() === undefined;
      const message = (unreadable && "Couldn’t read this device’s notification registration.") ||
        settingError || (backgroundPolling ? pollMessage : {
        pending: "Waiting for device notification registration…",
        enabled: "Device notifications are enabled.",
        permission_denied: "Notification permission is off. Allow notifications in system settings, then retry.",
        native_failed: "Couldn’t register this device for notifications. Try again.",
        server_failed: "Couldn’t save device notification registration. Try again.",
      }[state]);
      const statusLabel = message ? t(message) : "";
      if (status.textContent !== statusLabel) status.textContent = statusLabel;
      const hideRetry = unreadable || !["permission_denied", "native_failed", "server_failed"].includes(state);
      retry.hidden = hideRetry;
      retry.classList.toggle("hidden", hideRetry);
    }
    retry.addEventListener("click", async () => {
      await running;
      if (member() !== id || !enabledFor(id) || loggingOut || retry.hidden) return;
      if (backgroundPolling) {
        registrationStatus = "pending";
        paint();
        try {
          await configurePolling(id, true);
        } catch {
          registrationStatus = "native_failed";
          paint();
        }
        poll();
        return;
      }
      if (registrationStatus !== "server_failed") nativeMember = undefined;
      registrationStatus = "pending";
      retryAfter = 0;
      paint();
      poll();
    });
    button.addEventListener("click", async () => {
      if (member() !== id || loggingOut) return;
      button.disabled = true;
      settingError = "";
      try {
        await running;
        if (member() !== id || loggingOut || (!backgroundPolling && binding() === undefined)) return;
        if (settingEnabledFor(id)) {
          localStorage.removeItem(preferenceKey);
          await running;
          if (backgroundPolling) await configurePolling("", false);
          else await removeBinding(id);
          if (!backgroundPolling) nativeMember = undefined;
        } else {
          const saved = backgroundPolling ? null : binding();
          if (saved && saved.member !== id) {
            settingError = "Sign in to the previous account to turn off its device notifications first.";
            return;
          }
          nativeMember = undefined;
          if (!backgroundPolling) {
            localStorage.setItem(migrationKey, "1");
            localStorage.setItem(preferenceKey, id);
          }
          if (backgroundPolling) {
            registrationStatus = "pending";
            await configurePolling(id, true);
          }
          poll();
        }
      } catch {
        settingError = "Couldn’t update device notifications. Try again.";
      } finally {
        paint();
        button.disabled = false;
      }
    });
    paintSetting = paint;
    paint();
    field.append(button, status, retry);
    settings.prepend(field);
  }

  document.addEventListener("DOMContentLoaded", async () => {
    if (backgroundPolling && window.DCAMP_AUTHED === 0) {
      if (await window.dcampRestoringSession?.catch(() => false)) return;
      void configurePolling("", false).catch(() => {});
    }
    new MutationObserver(mountSetting).observe(document.body, { childList: true, subtree: true });
    function foreground() {
      if (document.hidden) return;
      // Keep the refresh queued if another poll is still finishing.
      refreshPermission = true;
      poll();
    }
    const applePolling = backgroundPolling && !androidPolling;
    document.addEventListener("visibilitychange", applePolling ? foreground : poll);
    if (macPolling) window.addEventListener("focus", foreground);
    window.setInterval(poll, 2000);
    mountSetting();
    poll();
  }, { once: true });
})();

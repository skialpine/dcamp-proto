const dcampDiagnostics = (() => {
  if (!dcampForumPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname) ||
      !window.__TAURI_INTERNALS__?.invoke) return;

  const invoke = request => window.__TAURI_INTERNALS__.invoke("plugin:dcamp-diagnostics|diagnostics", { request });
  const session = crypto.getRandomValues(new Uint32Array(1))[0];
  let sequence = 0;
  let enabled = false;
  let failed = false;
  let lastPosition;
  let readerAddress;
  const ready = invoke({ kind: "status" }).then(value => {
    enabled = value === true;
  }, () => { failed = true; });

  function route() {
    const path = window.dcampApp?.state().token ?? "/";
    const segment = path.split(/[/?]/)[1];
    if (segment === "message" || (segment === "commons" && document.querySelector("#app .comments"))) return "thread";
    if (segment === "p" || segment === "project") return "forum";
    if (segment === "pings" || segment === "dm") return "dm";
    if (segment === "room" || segment === "chat") return "chat";
    if (["search", "bookmarks", "settings"].includes(segment)) return segment;
    return segment ? "other" : "home";
  }

  function id(value) {
    const number = /^\d+$/.test(value ?? "") ? Number(value) : 0;
    return number > 0 && number <= 0xffffffff ? number : null;
  }

  function record(kind, fields = {}) {
    if (!enabled) return;
    void invoke({ kind: "record", event: { kind, route: route(), session, sequence: ++sequence, ...fields } })
      .catch(() => { failed = true; });
  }

  function sample(kind, reply = null) {
    if (!enabled) return;
    const divider = document.getElementById("since-last-visit");
    const current = reply ?? document.querySelector("#app .comment.flash");
    if (!divider && !current) return;

    const top = element => element ? Math.round(element.getBoundingClientRect().top) : null;
    const fields = {
      topic: id(window.dcampApp?.state().msg_id),
      reply: id(current?.id.slice(2)),
      unreadReply: id(divider?.nextElementSibling?.id.slice(2)),
      scrollY: Math.round(window.scrollY),
      replyTop: top(current),
      dividerTop: top(divider),
      toolbarBottom: Math.round(document.getElementById("topbar")?.getBoundingClientRect().bottom ?? 0),
    };
    const position = JSON.stringify(fields);
    if (position === lastPosition && kind !== "reader_scroll") return;
    lastPosition = position;
    record(kind, fields);
  }

  function mountSettings() {
    const settings = document.querySelector("#app .set-page");
    if (!settings || settings.querySelector("#dcamp-diagnostics")) return;
    const t = label => window.dcampApp?.t(label) ?? label;
    const section = document.createElement("fieldset");
    section.id = "dcamp-diagnostics";
    section.className = "field";
    const legend = document.createElement("legend");
    legend.textContent = t("Diagnostic logging");
    const label = document.createElement("label");
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    label.append(toggle, " ", t("Enable diagnostic logging"));
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const output = document.createElement("textarea");
    output.className = "input";
    output.setAttribute("aria-label", t("Diagnostic log"));
    output.readOnly = true;
    output.rows = 8;
    output.hidden = true;
    const button = text => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "btn small subtle";
      element.textContent = t(text);
      return element;
    };
    const view = button("View log");
    const copy = button("Copy log");
    const clear = button("Clear log");
    copy.hidden = true;
    const controls = [toggle, view, copy, clear];
    const busy = value => controls.forEach(control => { control.disabled = value; });
    const run = async action => {
      busy(true);
      try {
        status.textContent = "";
        await action();
      } catch {
        status.textContent = t("Could not access the local diagnostic log.");
      } finally {
        toggle.checked = enabled;
        busy(false);
      }
    };
    busy(true);
    void ready.then(() => {
      toggle.checked = enabled;
      if (failed) status.textContent = t("Could not access the local diagnostic log.");
      busy(false);
    });
    toggle.addEventListener("change", () => run(async () => {
      const choice = toggle.checked;
      await invoke({ kind: "enable", enabled: choice });
      enabled = choice;
      record("open");
      status.textContent = t(choice ? "Diagnostic logging enabled." : "Diagnostic logging disabled.");
    }));
    view.addEventListener("click", () => run(async () => {
      output.value = await invoke({ kind: "read" });
      output.hidden = false;
      copy.hidden = !output.value;
      if (!output.value) status.textContent = t("The diagnostic log is empty.");
    }));
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(output.value);
        status.textContent = t("Diagnostic log copied.");
      } catch {
        output.select();
        status.textContent = t("The diagnostic log is selected. Copy it using your device’s copy command.");
      }
    });
    clear.addEventListener("click", () => run(async () => {
      await invoke({ kind: "clear" });
      output.value = "";
      copy.hidden = true;
      status.textContent = t("Diagnostic log cleared.");
    }));
    const info = document.createElement("p");
    info.textContent = t("Keeps the newest 1 MiB of diagnostic events on this device.");
    section.append(legend, label, info, view, " ", copy, " ", clear, output, status);
    settings.prepend(section);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const app = document.getElementById("app");
    if (!app) return;
    let address = location.href;
    let shownThread;
    const observer = new MutationObserver(() => {
      mountSettings();
      if (!enabled) return;
      if (address !== location.href) {
        address = location.href;
        lastPosition = undefined;
        readerAddress = undefined;
        record("route");
      }
      const thread = app.querySelector(".comments");
      if (!thread || thread === shownThread) return;
      shownThread = thread;
      const openedAt = location.href;
      for (const delay of [250, 2200]) {
        setTimeout(() => {
          if (location.href === openedAt && thread.isConnected && readerAddress !== openedAt) {
            sample("settled");
          }
        }, delay);
      }
    });
    observer.observe(app, { childList: true, subtree: true });
    mountSettings();
    void ready.then(() => record("open"));
  }, { once: true });

  document.addEventListener("click", event => {
    if (!enabled || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('.nfy-row[data-id^="t"] .nfy-a');
    const target = link?.getAttribute("href")?.match(/^#\/message\/(\d+)(?:\?c=(\d+))?$/);
    if (target) record("new_topic", { topic: id(target[1]), reply: id(target[2]) });
    if (event.target.closest?.(".dcamp-prototype-back")) record("back");
  }, true);

  window.addEventListener("popstate", () => record("history"));
  for (const type of ["wheel", "touchmove"]) {
    window.addEventListener(type, event => {
      if (!enabled || !event.isTrusted || readerAddress === location.href ||
          !event.target.closest?.("#app .comments")) return;
      readerAddress = location.href;
      sample("reader_scroll");
    }, { capture: true, passive: true });
  }

  document.addEventListener("load", event => {
    if (enabled && event.target instanceof HTMLImageElement &&
        event.target.closest("#app .msg-detail, #app .comments")) {
      requestAnimationFrame(() => sample("image"));
    }
  }, true);

  return { landing(reply) { if (enabled) sample("landing", reply); } };
})();

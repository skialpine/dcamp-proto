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
  let shownThread;
  let shownDivider;
  let dividerReply;
  const feed = new Map();
  const idleMs = 180;
  let input;
  let inputAt;
  let idle;
  let resizeTimer;
  let previousY;
  let lastJump = -Infinity;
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
    const event = {
      kind, route: route(), session, sequence: ++sequence,
      elapsedMs: Math.round(performance.now()), ...fields,
    };
    void invoke({ kind: "record", event })
      .catch(() => { failed = true; });
  }

  function count(value) {
    return value === 0 || value === "0" ? 0 : id(value);
  }

  function observeApi(input, options) {
    if (!enabled || typeof input !== "string" || (options?.method ?? "GET") !== "GET" ||
        !input.startsWith(location.origin + "/support/dcamp/api.adp?")) return;
    const params = new URL(input).searchParams;
    const action = params.get("action");
    if (action === "new_for_you" && params.get("limit") !== "1") {
      return data => {
        if (!Array.isArray(data?.items)) return;
        if (!params.has("before")) feed.clear();
        for (const item of data.items) {
          const topic = id(item?.mid);
          if (!topic) continue;
          feed.set(topic, {
            feedReply: id(item.first_unread_cid),
            unreadCount: count(item.unread),
            newTopic: Boolean(item.is_new_topic),
          });
          if (feed.size > 500) feed.delete(feed.keys().next().value);
        }
      };
    }
    if (action !== "message") return;
    const topic = id(params.get("id"));
    if (!topic) return;
    const reply = id(params.get("c"));
    const start = performance.now();
    record("thread_request", { topic, reply });
    return data => {
      if (!Array.isArray(data?.comments)) return;
      const hasVisit = data.last_visit > 0;
      const first = hasVisit && data.comments.find(comment => comment.created_at > data.last_visit);
      record("thread_response", {
        topic, reply, durationMs: Math.round(performance.now() - start),
        hasVisit, unreadReply: id(first?.id),
        returnedCount: data.comments.length, totalCount: count(data.total),
        collapsed: data.collapsed == 1,
        targetPresent: reply ? data.comments.some(comment => Number(comment.id) === reply) : undefined,
      });
    };
  }

  // Observe the SPA's existing parse without copying large threads or changing
  // the promise it receives. Only fixed metadata leaves the page.
  function observeJson(response, inspect) {
    if (!response.ok || !Object.isExtensible(response)) return;
    const json = response.json;
    response.json = function (...args) {
      const result = json.apply(this, args);
      result.then(data => { if (enabled) inspect(data); }).catch(() => {});
      return result;
    };
  }

  function sample(kind, reply = null, details = {}) {
    if (!enabled) return;
    const divider = document.getElementById("since-last-visit");
    const current = reply ?? document.querySelector("#app .comment.flash");
    const comments = document.querySelector("#app .comments");
    if (!divider && !current && !comments) return;

    const top = element => element ? Math.round(element.getBoundingClientRect().top) : null;
    const fields = {
      topic: id(window.dcampApp?.state().msg_id),
      reply: id(current?.id.slice(2)),
      unreadReply: id(divider?.nextElementSibling?.id.slice(2)),
      scrollY: Math.round(window.scrollY),
      documentHeight: document.scrollingElement?.scrollHeight,
      viewportHeight: innerHeight,
      replyTop: top(current),
      dividerTop: top(divider),
      toolbarBottom: Math.round(document.getElementById("topbar")?.getBoundingClientRect().bottom ?? 0),
    };
    const position = JSON.stringify(fields);
    if (position === lastPosition && (kind === "image" || kind === "settled")) return;
    lastPosition = position;
    const column = comments?.getBoundingClientRect();
    const visible = column && document.elementFromPoint(column.left + column.width / 2,
      (fields.toolbarBottom ?? 0) + 24)?.closest(".comment");
    record(kind, {
      ...fields, ...details,
      visibleReply: id(visible?.id.slice(2)),
      input, inputAgeMs: input && Math.round(performance.now() - inputAt),
    });
  }

  // Retain only a fixed label. A stack may contain private URLs or query strings.
  function caller() {
    const stack = new Error().stack ?? "";
    if (stack.includes("dcampImageCorrection")) return "app_image";
    if (stack.includes("dcampScaleCorrection")) return "app_scale";
    if (stack.includes("dcampThreadRefresh")) return "app_refresh";
    if (!/\/dcamp\.js[?:]/.test(stack)) return "unknown";
    return stack.includes("anchorApply") ? "spa_restore" : "spa";
  }

  // Installed before the reply alignment wrapper, so this measures the actual
  // native call, even when the app redirects a SPA request to the divider.
  function traceScroll(owner, name, method) {
    const original = owner[name];
    owner[name] = function (...args) {
      if (!enabled || route() !== "thread") return original.apply(this, args);
      const beforeY = Math.round(scrollY);
      const result = original.apply(this, args);
      sample("scroll_call", null, {
        beforeY, source: caller(), method,
        toDivider: method === "into_view" ? this.id === "since-last-visit" : undefined,
      });
      return result;
    };
  }
  traceScroll(Element.prototype, "scrollIntoView", "into_view");
  traceScroll(window, "scrollTo", "to");
  traceScroll(window, "scroll", "to");
  traceScroll(window, "scrollBy", "by");

  function resetMovement() {
    clearTimeout(resizeTimer);
    clearTimeout(idle);
    idle = undefined;
    previousY = undefined;
    input = undefined;
    readerAddress = undefined;
    lastPosition = undefined;
    lastJump = -Infinity;
  }

  window.addEventListener("scroll", () => {
    if (!enabled || !shownThread?.isConnected) return;
    const y = Math.round(scrollY);
    const now = performance.now();
    if (Math.abs(y - previousY) >= innerHeight / 2 && now - lastJump >= idleMs) {
      lastJump = now;
      sample("scroll_jump", null, { beforeY: previousY });
    } else if (!idle) {
      sample("scroll_start", null, { beforeY: previousY });
    }
    previousY = y;
    clearTimeout(idle);
    idle = setTimeout(() => {
      idle = undefined;
      if (enabled && route() === "thread") sample("scroll_idle");
    }, idleMs);
  }, { passive: true });

  window.addEventListener("resize", () => {
    if (!enabled || !shownThread?.isConnected) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => sample("resize"), idleMs);
  });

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
      resetMovement();
      feed.clear();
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
    const observer = new MutationObserver(() => {
      mountSettings();
      if (!enabled) return;
      if (address !== location.href) {
        address = location.href;
        resetMovement();
        record("route", route() === "thread" ? { topic: id(window.dcampApp.state().msg_id) } : {});
      }
      const thread = app.querySelector(".comments");
      if (!thread) {
        shownThread = shownDivider = undefined;
        return;
      }
      if (thread !== shownThread && route() !== "thread") return;
      const divider = document.getElementById("since-last-visit");
      const unreadReply = id(divider?.nextElementSibling?.id.slice(2));
      if (thread !== shownThread || divider !== shownDivider || unreadReply !== dividerReply) {
        shownDivider = divider;
        dividerReply = unreadReply;
        record("divider", {
          topic: id(window.dcampApp?.state().msg_id), unreadReply, dividerPresent: !!divider,
        });
      }
      if (thread === shownThread) return;
      shownThread = thread;
      const openedAt = location.href;
      // Avoid forcing synchronous layout inside the SPA's mutation batch.
      requestAnimationFrame(() => {
        if (!enabled || location.href !== openedAt || !thread.isConnected) return;
        previousY = Math.round(scrollY);
        sample("thread_ready");
      });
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
    if (target) {
      const topic = id(target[1]);
      record("new_topic", { topic, reply: id(target[2]), ...feed.get(topic) });
    }
    if (event.target.closest?.(".dcamp-prototype-back")) record("back");
  }, true);

  window.addEventListener("popstate", () => record("history"));
  for (const [type, label] of Object.entries({
    wheel: "wheel", touchmove: "touch", keydown: "key", pointerdown: "pointer",
  })) {
    window.addEventListener(type, event => {
      if (!enabled || !event.isTrusted || !shownThread?.isConnected) return;
      if (type === "keydown" && (event.target.closest?.("input, textarea, [contenteditable]") ||
          !["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key))) return;
      const now = performance.now();
      const first = input !== label || now - inputAt > idleMs;
      input = label;
      inputAt = now;
      if (label !== "pointer") readerAddress = location.href;
      if (first) sample(label === "pointer" ? "pointer" : "reader_scroll");
    }, { capture: true, passive: true });
  }

  document.addEventListener("load", event => {
    if (enabled && event.target instanceof HTMLImageElement &&
        event.target.closest("#app .msg-detail, #app .comments")) {
      requestAnimationFrame(() => sample("image"));
    }
  }, true);

  return {
    observeApi, observeJson,
    topicSwipe(swipe) {
      if (enabled) record("topic_swipe", { topic: id(window.dcampApp?.state().msg_id), swipe });
    },
    landing(reply, redirected) {
      if (enabled) sample("landing", reply, { redirected });
    },
  };
})();

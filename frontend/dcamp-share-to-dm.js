(() => {
  if (!/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname) ||
      document.getElementById("dcamp-share-to-dm")) return;

  const dialog = document.createElement("dialog");
  dialog.id = "dcamp-share-to-dm";
  dialog.setAttribute("aria-labelledby", "dcamp-shared-link-heading");
  dialog.style.cssText = "box-sizing:border-box;width:min(28rem,calc(100% - 2rem));" +
    "max-height:80vh;border:1px solid var(--line-strong,#888);border-radius:12px;" +
    "background:var(--panel,Canvas);color:var(--ink,CanvasText);padding:1rem";
  dialog.innerHTML = `
    <h2 id="dcamp-shared-link-heading" tabindex="-1" autofocus></h2>
    <p class="share-preview" style="overflow-wrap:anywhere;white-space:pre-line"></p>
    <form style="display:flex;flex-wrap:wrap;gap:.5rem">
      <input type="search" class="input" autocomplete="off">
      <button type="submit" class="btn primary"></button>
      <button type="button" class="btn share-cancel"></button>
    </form>
    <p role="status" aria-live="polite"></p>
    <div class="share-results" style="display:grid;gap:.5rem"></div>`;

  const heading = dialog.querySelector("h2");
  const preview = dialog.querySelector(".share-preview");
  const form = dialog.querySelector("form");
  const search = form.querySelector("input");
  const searchButton = form.querySelector('[type="submit"]');
  const cancel = form.querySelector(".share-cancel");
  const status = dialog.querySelector("[role=status]");
  const results = dialog.querySelector(".share-results");
  const app = () => window.dcampApp;
  const t = label => app()?.t(label) ?? label;
  const initialized = new WeakSet();
  document.addEventListener("trix-initialize", event => initialized.add(event.target));
  let shared;
  let operation;
  let pendingTimer;
  const hasMember = () => window.DCAMP_AUTHED && app()?.state().me;

  function cancelOperation() {
    operation?.abort();
    operation = undefined;
  }

  function dismiss() {
    cancelOperation();
    shared = undefined;
    dialog.close();
  }

  cancel.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    dismiss();
  });
  window.addEventListener("keydown", event => {
    if (!dialog.open || event.key !== "Escape" ||
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    dismiss();
  }, true);

  function waitForComposer(token, names, previousHeader, signal) {
    return new Promise(resolve => {
      const observer = new MutationObserver(check);
      const timeout = setTimeout(() => finish(null), 10000);

      function finish(editor) {
        observer.disconnect();
        clearTimeout(timeout);
        document.removeEventListener("trix-initialize", check);
        signal.removeEventListener("abort", stop);
        resolve(editor);
      }

      function stop() { finish(null); }

      function check() {
        if (app().state().token !== token) return stop();
        const thread = document.querySelector(".ping-thread");
        const header = thread?.querySelector(".th-head");
        if (!header || header === previousHeader) return;
        const renderedNames = Array.from(header.querySelectorAll(".th-mname"), node => node.textContent).sort();
        if (JSON.stringify(renderedNames) !== JSON.stringify(names)) return;
        const editor = thread.querySelector(".ping-compose trix-editor");
        // Trix exposes editor before trix-initialize, when the SPA restores the draft.
        if (!editor || initialized.has(editor)) finish(editor);
      }

      if (signal.aborted) return stop();
      signal.addEventListener("abort", stop, { once: true });
      document.addEventListener("trix-initialize", check);
      observer.observe(document.body, { childList: true, subtree: true });
      check();
    });
  }

  async function stageLink(names, getConversation) {
    cancelOperation();
    operation = new AbortController();
    const { signal } = operation;
    const link = shared;
    const startingToken = app().state().token;
    results.replaceChildren();
    status.textContent = t("Opening conversation…");
    let id;
    try {
      id = String(await getConversation());
      if (!/^[1-9]\d*$/.test(id)) throw new Error("Invalid conversation ID");
    } catch {
      if (!signal.aborted) status.textContent = t("Couldn’t open the conversation. Search again to retry.");
      return;
    }
    if (signal.aborted) return;
    if (app().state().token !== startingToken) {
      status.textContent = t("The page changed. Search again to retry.");
      return;
    }
    const token = "/pings/" + id;
    const previousHeader = document.querySelector(".ping-thread .th-head");
    app().go(token);
    const element = await waitForComposer(token, [...names].sort(), previousHeader, signal);
    if (signal.aborted) return;
    if (!element) {
      status.textContent = t("Couldn’t open a writable conversation. Search again to retry.");
      return;
    }

    // Insert through Trix so draft persistence, attachments and undo use SPA behavior.
    const anchor = document.createElement("a");
    anchor.href = link.url;
    anchor.textContent = link.title || link.url;
    const block = document.createElement("div");
    block.append(anchor);
    dialog.close();
    element.focus({ preventScroll: false });
    const editor = element.editor;
    const end = editor.getDocument().getLength() - 1;
    editor.setSelectedRange(end);
    if (end > 0) editor.insertLineBreak();
    editor.insertHTML(block.outerHTML);
  }

  function addChoice(label, choose) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.textContent = label;
    button.addEventListener("click", choose);
    results.append(button);
    return button;
  }

  async function findConversations(q, offset, signal, seen) {
    status.textContent = t("Searching…");
    try {
      const limit = 30;
      const data = await app().api("dm_conversations", { q, offset, limit });
      if (signal.aborted) return;
      const conversations = data.conversations || [];
      for (const conversation of conversations) {
        const id = String(conversation.id);
        const names = (conversation.members || []).map(member => member.name);
        if (!/^[1-9]\d*$/.test(id) || !names.length || seen.has(id)) continue;
        seen.add(id);
        addChoice(names.join(", "), () => stageLink(names, () => id));
      }
      status.textContent = seen.size ? t("Choose a conversation to add the link to its draft.") :
        t("No matching conversations.");
      if (data.has_more && conversations.length) {
        const more = addChoice(t("Show more"), () => {
          more.remove();
          findConversations(q, offset + conversations.length, signal, seen);
        });
      } else if (!seen.size && q.length >= 2) {
        // The pinned public state omits can_post. Use the same permission as the SPA.
        const account = await app().api("bootstrap");
        if (signal.aborted) return;
        const memberId = String(app().state().me?.id);
        if (!account.me || String(account.me.id) !== memberId || Number(account.can_post) !== 1) {
          status.textContent = t("Your account can’t start direct messages.");
          return;
        }
        const people = await app().api("ping_recipients", { q });
        if (signal.aborted) return;
        for (const person of people.recipients || []) {
          const id = String(person.id);
          if (!/^[1-9]\d*$/.test(id) || id === memberId || !person.name) continue;
          addChoice(t("Start conversation with {name}").replace("{name}", () => person.name),
            () => stageLink([person.name], async () => {
              if (String(app().state().me?.id) !== memberId) return;
              const created = await app().api("dm_create", { participants: id }, "POST");
              return created.id;
            }));
        }
      }
    } catch {
      if (!signal.aborted) status.textContent = t("Couldn’t load conversations. Search again to retry.");
    }
  }

  function searchConversations() {
    cancelOperation();
    results.replaceChildren();
    const q = search.value.trim();
    if (!hasMember()) {
      status.textContent = t("Sign in to dcamp, then search again.");
      return;
    }
    operation = new AbortController();
    findConversations(q, 0, operation.signal, new Set());
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    searchConversations();
  });

  search.addEventListener("input", () => {
    cancelOperation();
    results.replaceChildren();
    status.textContent = "";
    if (!search.value.trim()) searchConversations();
  });

  function showLink() {
    heading.textContent = t("Share link in a direct message");
    preview.textContent = [shared.title, shared.url].filter(Boolean).join("\n");
    const label = t("Find a person…");
    search.setAttribute("aria-label", label);
    search.placeholder = label;
    searchButton.textContent = t("Search");
    cancel.textContent = t("Cancel");
    status.textContent = "";
    search.value = "";
    results.replaceChildren();
    if (!dialog.open) dialog.showModal();
    heading.focus({ preventScroll: true });
    searchConversations();
  }

  window.addEventListener("dcamp:shared-link", event => {
    if (!(event instanceof CustomEvent) || typeof event.detail?.url !== "string") return;
    let url;
    try {
      url = new URL(event.detail.url);
    } catch {
      return;
    }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return;
    // A cancelable event requests confirmation that this link reached the dialog.
    if (event.cancelable && (!dialog.isConnected || dialog.open || !hasMember() || document.hidden)) return;
    cancelOperation();
    const title = event.detail.title;
    shared = { url: url.href, title: typeof title === "string" ? title.trim() : "" };
    showWhenReady();
    if (dialog.open) event.preventDefault();
  });

  // Ready means the event listener is installed, even while the SPA is booting.
  // Native can dispatch the request event if it missed the initial announcement.
  const announceReady = () => window.dispatchEvent(new CustomEvent("dcamp:share-inbox-ready"));
  window.addEventListener("dcamp:share-inbox-request-ready", announceReady);

  function showWhenReady() {
    clearTimeout(pendingTimer);
    if (!shared || !dialog.isConnected) return;
    if (hasMember()) showLink();
    else pendingTimer = setTimeout(showWhenReady, 250);
  }

  function mount() {
    document.body.append(dialog);
    showWhenReady();
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });
  announceReady();
})();

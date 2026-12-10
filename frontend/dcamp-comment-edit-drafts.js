(() => {
  if (!/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;
  const installed = Symbol.for("dcamp.commentEditDrafts");
  if (window[installed]) return;
  window[installed] = true;

  const endpoint = `${location.origin}/support/dcamp/api.adp?action=comment_update`;
  const memberId = () => window.dcampApp?.state().me?.id;
  const keyFor = (member, comment) => `dcamp_prototype_comment_edit_${member}_${comment}`;
  const read = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  function draftBody(value) {
    try {
      return JSON.parse(value)?.body;
    } catch {
      return undefined;
    }
  }

  function save(key, body) {
    try {
      const revision = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
      const value = JSON.stringify({ body, revision });
      localStorage.setItem(key, value);
      return value;
    } catch {}
  }

  const clear = (key) => {
    try {
      localStorage.removeItem(key);
    } catch {}
  };
  const edits = new WeakMap();

  function track(editor) {
    const form = editor.closest(".comment-edit");
    if (!form || edits.has(form)) return;
    const id = form.closest(".comment")?.id.match(/^c-(\d+)$/)?.[1];
    const member = memberId();
    const input = document.getElementById(editor.getAttribute("input"));
    if (!id || member == null || !input || !editor.editor) return;

    const key = keyFor(member, id);
    const stored = read(key);
    const edit = { key, revision: stored, cancelled: false };
    edits.set(form, edit);
    const draft = draftBody(stored);
    if (typeof draft === "string") editor.editor.loadHTML(draft);

    let previousBody = input.value.trim();
    // Trix may normalize HTML as it loads it. Keep the saved body aligned with
    // the actual payload, without replacing a draft another tab just changed.
    if (typeof draft === "string" && previousBody !== draft && read(key) === stored) {
      edit.revision = save(key, previousBody);
    }
    editor.addEventListener("trix-change", () => {
      if (edit.cancelled || !form.isConnected || memberId() !== member) return;
      const body = input.value.trim();
      if (body === previousBody) return;
      previousBody = body;
      edit.revision = save(key, body);
    });
  }

  // Trix loads the original HTML in its editor's listener before this event bubbles.
  document.addEventListener("trix-initialize", (event) => track(event.target));
  document.addEventListener("click", (event) => {
    const cancel = event.target.closest?.(".comment-edit .composer-actions button.subtle");
    if (!cancel) return;
    const edit = edits.get(cancel.closest(".comment-edit"));
    if (!edit) return;
    edit.cancelled = true;
    if (read(edit.key) === edit.revision) clear(edit.key);
  }, true);

  // Observe the pinned SPA's exact request without changing its response or timing.
  const fetch = window.fetch;
  window.fetch = function (url, options) {
    const result = fetch.apply(this, arguments);
    if (url !== endpoint || options?.method !== "POST" || !(options.body instanceof URLSearchParams)) {
      return result;
    }
    const member = memberId();
    const id = options.body.get("id");
    const body = options.body.get("body");
    if (member == null || !id || !body) return result;
    const key = keyFor(member, id);
    const submitted = read(key);
    if (draftBody(submitted) !== body) return result;

    result.then(async (response) => {
      if (!response.ok) return;
      const status = await response.clone().json();
      // A save can finish after another revision was typed or restored in another tab.
      if (status?.ok === true && read(key) === submitted) clear(key);
    }).catch(() => {});
    return result;
  };
})();

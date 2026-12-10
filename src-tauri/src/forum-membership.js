(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  function mountLeaveAction() {
    const actions = document.querySelector("#app .page-head .head-actions");
    if (!actions || actions.querySelector("#dcamp-leave-forum")) return;

    const app = window.dcampApp;
    const state = app?.state();
    const project = state?.token.match(/^\/project\/(\d+)\/?(?:[?#].*)?$/);
    if (!state?.me || !project) return;
    const forum = state.boards.find(board => String(board.id) === project[1]);
    if (!forum || !["region", "roaster"].includes(forum.kind)) return;

    const button = document.createElement("button");
    button.id = "dcamp-leave-forum";
    button.type = "button";
    button.className = "btn subtle small";
    button.textContent = app.t("Leave forum");
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    button.addEventListener("click", async () => {
      button.disabled = true;
      status.textContent = "";
      try {
        await app.api("project_leave", { id: forum.id }, "POST");
        // A new bootstrap supplies the updated membership list for Home.
        if (button.isConnected) location.replace("/dcamp/");
      } catch {
        button.disabled = false;
        status.textContent = app.t("Couldn’t leave this forum. Try again.");
      }
    });
    actions.append(button, status);
  }

  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver(mountLeaveAction).observe(document.body, { childList: true, subtree: true });
    mountLeaveAction();
  }, { once: true });
})();

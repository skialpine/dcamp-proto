(() => {
  if (!/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  document.addEventListener("click", event => {
    const menu = event.target.closest?.(".action-menu");
    if (!menu || !event.target.closest(".am-btn") || menu.querySelector(".dcamp-share-link")) return;
    const post = menu.closest(".comment, .msg-detail");
    const token = post?.querySelector("[data-copy]")?.dataset.copy;
    const path = token && window.dcampApp?.path(token);
    if (!path) return;
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith("/dcamp/")) return;

    const list = menu.querySelector(".am-list");
    const button = document.createElement("button");
    const translate = text => window.dcampApp?.t(text) ?? text;
    button.type = "button";
    button.className = "am-item dcamp-share-link";
    button.textContent = translate("Share link");
    button.addEventListener("click", async click => {
      click.stopPropagation();
      try {
        if (typeof dcampNativeShare !== "undefined" && dcampNativeShare) {
          await window.__TAURI_INTERNALS__.invoke("plugin:dcamp-share|share_link", { url: url.href });
        } else if (navigator.share) {
          await navigator.share({ url: url.href });
        } else {
          await navigator.clipboard.writeText(url.href);
          button.textContent = translate("Link copied");
          return;
        }
        list.classList.add("hidden");
      } catch (error) {
        if (error?.name === "AbortError") list.classList.add("hidden");
        else button.textContent = translate("Couldn’t share link");
      }
    });
    list.appendChild(button);

    const directMessage = document.createElement("button");
    directMessage.type = "button";
    directMessage.className = "am-item";
    directMessage.textContent = translate("Share link in a direct message");
    directMessage.addEventListener("click", click => {
      click.stopPropagation();
      list.classList.add("hidden");
      window.dispatchEvent(new CustomEvent("dcamp:shared-link", { detail: { url: url.href } }));
    });
    list.appendChild(directMessage);
  }, true);
})();

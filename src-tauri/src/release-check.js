(() => {
  if (!dcampForumPage || !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  const repository = "https://github.com/skialpine/dcamp-proto";
  const releases = "https://api.github.com/repos/skialpine/dcamp-proto/releases?per_page=30";
  const current = dcampInstalledVersion;
  const platformPackage = {
    android: /\.apk$/i,
    ios: /(?:\.ipa|\.xcarchive\.zip)$/i,
    linux: /\.deb$/i,
    macos: /\.dmg$/i,
    windows: /\.exe$/i,
  }[dcampReleasePlatform];
  if (!platformPackage) return;
  const t = label => window.dcampApp?.t(label) ?? label;

  function version(tag) {
    if (typeof tag !== "string") return null;
    const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(tag);
    if (!match) return null;
    return { core: match.slice(1, 4).map(Number), pre: match[4]?.split(".") ?? [] };
  }

  function compare(a, b) {
    for (let i = 0; i < a.core.length; i++) {
      if (a.core[i] !== b.core[i]) return a.core[i] - b.core[i];
    }
    if (!a.pre.length || !b.pre.length) return Number(!a.pre.length) - Number(!b.pre.length);
    for (let i = 0; i < Math.min(a.pre.length, b.pre.length); i++) {
      if (a.pre[i] === b.pre[i]) continue;
      const aNumeric = /^\d+$/.test(a.pre[i]);
      const bNumeric = /^\d+$/.test(b.pre[i]);
      if (aNumeric && bNumeric) return Number(a.pre[i]) - Number(b.pre[i]);
      if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
      return a.pre[i] < b.pre[i] ? -1 : 1;
    }
    return a.pre.length - b.pre.length;
  }

  function showAbout(checkImmediately) {
    if (document.getElementById("dcamp-release-about")) return;
    const dialog = document.createElement("dialog");
    dialog.id = "dcamp-release-about";
    dialog.setAttribute("aria-labelledby", "dcamp-release-about-heading");
    const title = document.createElement("h2");
    title.id = "dcamp-release-about-heading";
    title.textContent = "dcamp Prototype";
    const installed = document.createElement("p");
    installed.textContent = t("Version") + " " + current;
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const releaseLink = document.createElement("a");
    releaseLink.textContent = t("View releases");
    releaseLink.href = repository + "/releases";
    releaseLink.target = "_blank";
    releaseLink.rel = "noopener noreferrer";
    const installerLink = document.createElement("a");
    installerLink.className = "btn";
    installerLink.textContent = t("Download installer");
    installerLink.target = "_blank";
    installerLink.rel = "noopener noreferrer";
    installerLink.download = "";
    const install = document.createElement("p");
    install.hidden = true;
    const installHint = document.createElement("span");
    install.append(installerLink, " ", installHint);
    const check = document.createElement("button");
    check.className = "btn";
    check.type = "button";
    check.textContent = t("Check for update");
    const close = document.createElement("button");
    close.className = "btn";
    close.type = "button";
    close.textContent = t("Close");
    const actions = document.createElement("p");
    actions.append(check, " ", close);
    dialog.append(title, installed, status, install, releaseLink, actions);
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });

    async function checkForUpdate() {
      if (check.disabled) return;
      check.disabled = true;
      status.textContent = t("Checking for updates…");
      releaseLink.href = repository + "/releases";
      releaseLink.textContent = t("View releases");
      install.hidden = true;
      installerLink.removeAttribute("href");
      const request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 8000);
      dialog.addEventListener("close", () => request.abort(), { once: true, signal: request.signal });
      try {
        const response = await fetch(releases, { credentials: "omit", redirect: "error", signal: request.signal });
        if (!response.ok) throw new Error("Release check unavailable");
        const installedVersion = version(current);
        const list = await response.json();
        const available = list.flatMap(release => {
          const candidate = version(release.tag_name);
          if (release.draft || !candidate || (!installedVersion.pre.length && candidate.pre.length)) return [];
          const files = release.assets?.filter(asset =>
            asset.state === "uploaded" && typeof asset.name === "string" &&
            /^[A-Za-z0-9][A-Za-z0-9._ -]*$/.test(asset.name) && platformPackage.test(asset.name));
          if (!files?.length) return [];
          const archiveOnly = dcampReleasePlatform === "ios" && !files.some(asset => /\.ipa$/i.test(asset.name));
          const installer = dcampReleasePlatform === "ios" ? undefined :
            files.find(asset => !/(?:^|[._-])unsigned(?:[._-]|$)/i.test(asset.name));
          return [{ tag: release.tag_name, version: candidate, archiveOnly, installer }];
        }).sort((a, b) => compare(b.version, a.version))[0];
        if (available && compare(available.version, installedVersion) > 0) {
          status.textContent = t(available.archiveOnly
            ? "New iOS archive available. It requires signing before installation."
            : "Update available") + " · " + available.tag;
          releaseLink.href = repository + "/releases/tag/" + encodeURIComponent(available.tag);
          releaseLink.textContent = t("View update");
          if (available.installer) {
            installerLink.href = repository + "/releases/download/" +
              encodeURIComponent(available.tag) + "/" + encodeURIComponent(available.installer.name);
            installHint.textContent = t("Open the downloaded file to install the update.");
            install.hidden = false;
          } else if (dcampReleasePlatform === "android") {
            status.textContent = t("New Android package available. It requires signing before installation.") +
              " · " + available.tag;
          }
        } else {
          status.textContent = t("No newer release is available for this platform.");
        }
      } catch {
        if (dialog.open) status.textContent = t("Couldn’t check for updates. Please try again later.");
      } finally {
        clearTimeout(timeout);
        request.abort();
        check.disabled = false;
      }
    }

    check.addEventListener("click", checkForUpdate);
    document.body.append(dialog);
    dialog.showModal();
    if (checkImmediately) void checkForUpdate();
  }

  document.addEventListener("click", event => {
    if (!event.target.closest?.("#me-chip") || !window.DCAMP_AUTHED) return;
    const dropdown = document.getElementById("me-dropdown");
    if (!dropdown || dropdown.querySelector("#dcamp-about-menu-item")) return;
    for (const [id, label, check] of [
      ["dcamp-about-menu-item", "About", false],
      ["dcamp-update-menu-item", "Check for update", true],
    ]) {
      const item = document.createElement("button");
      item.id = id;
      item.type = "button";
      item.className = "me-item";
      item.textContent = t(label);
      item.addEventListener("click", () => showAbout(check));
      dropdown.append(item);
    }
  }, true);
})();

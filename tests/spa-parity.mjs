import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { html, assets } from "./helpers/pinned-spa.mjs";
import { png as pixel } from "./helpers/fixture-png.mjs";
const browser = await chromium.launch({
  executablePath: process.env.DCAMP_TEST_CHROMIUM,
});
const origin = "https://decentespresso.com";
const frenchOrigin = "https://fr.decentespresso.com";
const forumOrigins = [origin, frenchOrigin];
const author = { id: 1, name: "Fixture Member" };
const forum = {
  id: 8,
  slug: "general-forum",
  name: "General Forum",
  kind: "core",
  color: "#3578a8",
};
const now = Math.floor(Date.now() / 1000);
const msg = {
  id: 10,
  project_id: 8,
  slug: "fixture-topic",
  subject: "Fixture topic",
  author,
  body: "<div>Fixture body</div>",
  created_at: now,
  lang: "en",
};
const replyID = 11;
const topicPath = "/dcamp/general-forum/fixture-topic";
const replyPath = `${topicPath}/${replyID}`;
const topicToken = `#/message/${msg.id}`;
const replyToken = `${topicToken}?c=${replyID}`;
let comments = [],
  postBody,
  uploadBody;
let backProjects;
const requests = [];
const unexpectedWrites = [];
const fixtureWrites = new Set(["upload", "comment_create", "ui_prefs_save", "new_for_you_read"]);
// Route every request to in-memory fixture data or pinned local assets.
// An unmatched request is aborted, so this test never posts to production.
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_4 like Mac OS X) AppleWebKit/605.1.15",
  serviceWorkers: "block",
});
async function checkOfflineNotice() {
  const notice = page.locator("#dcamp-prototype-offline");
  await page.context().setOffline(true);
  await notice.waitFor({ state: "visible" });
  await page.context().setOffline(false);
  await notice.waitFor({ state: "hidden" });
}

page.setDefaultTimeout(5000);
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.stack));
try {
  await page.addInitScript({
    content: readFileSync("frontend/dcamp-back-navigation.js", "utf8"),
  });
  await page.addInitScript({
    content: readFileSync("src-tauri/src/compact-home.js", "utf8"),
  });
  await page.addInitScript({
    content: `(() => {
      const dcampForumPage = ${JSON.stringify(forumOrigins)}.includes(location.origin);
      const dcampMobileBrowser = true;
      window.fixtureOpens = [];
      window.__TAURI_INTERNALS__ = {
        invoke: async (command, args) => window.fixtureOpens.push({ command, ...args })
      };
      ${readFileSync("src-tauri/src/popup-links.js", "utf8")}
      ${readFileSync("src-tauri/src/offline-status.js", "utf8")}
    })();`,
  });
  await page.addInitScript({
    content: `Object.defineProperty(navigator, "share", {
      value: async ({ url }) => { window.fixtureSharedURL = url; }
    });\n${readFileSync("frontend/dcamp-share-link.js", "utf8")}
    \n${readFileSync("frontend/dcamp-share-to-dm.js", "utf8")}`,
  });
  await page.addInitScript({
    content: `(() => {
      ${readFileSync("src-tauri/src/text-scaler.js", "utf8")}
      ${readFileSync("src-tauri/src/text-size-setting.js", "utf8")}
      ${readFileSync("src-tauri/src/desktop-text-size.js", "utf8")}
    })();`,
  });
  const popups = [];
  page.context().on("page", popup => popups.push(popup.url()));
  await page.context().routeWebSocket("**/*", socket => socket.close());
  await page.context().route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const file = url.pathname.split("/").at(-1);
    const forumHost = forumOrigins.includes(url.origin);
    if (file === "api.adp" && forumHost) {
      const body = request.postData() || "";
      const action =
        url.searchParams.get("action") ||
        new URLSearchParams(body).get("action") ||
        (body.includes('name="action"') ? "upload" : "");
      requests.push(action);
      const method = request.method();
      if (method !== "GET" && (method !== "POST" || !fixtureWrites.has(action))) {
        unexpectedWrites.push(`${method} ${action || file}`);
        return route.abort();
      }
      let data = { ok: true };
      switch (action) {
        case "bootstrap":
          data = {
            ...data,
            me: author,
            projects: [forum],
            categories: [],
            can_post: 1,
            bc_linked: 1,
            lang: "en",
          };
          break;
        case "projects":
          await backProjects?.promise;
          data.projects = [forum];
          break;
        case "home_summary_info":
          data.hours = 24;
          break;
        case "new_for_you":
          data = {
            ...data,
            total_topics: 1,
            snapshot: now,
            items: [
              {
                mid: 10,
                project_id: 8,
                slug: msg.slug,
                subject: msg.subject,
                preview: "New unread reply",
                unread: 1,
                is_new_topic: 1,
                latest_at: now,
                latest_author: author,
                forum: forum.name,
              },
            ],
          };
          break;
        case "activity_feed":
          data.items = [];
          break;
        case "dm_conversations":
          data.conversations = [];
          break;
        case "categories":
          data.categories = [];
          break;
        case "resolve_msg":
        case "msg_link":
          data = {
            ...data,
            id: 10,
            slug: msg.slug,
            board_slug: forum.slug,
            project_id: 8,
          };
          break;
        case "message":
          data = {
            ...data,
            message: msg,
            comments,
            project_name: forum.name,
            collapsed: 0,
            last_visit: 0,
            bookmarks: { m: 0, c: [] },
          };
          break;
        case "bookmarks_list": {
          const topicBookmark = {
            message_id: msg.id,
            comment_id: 0,
            project_id: forum.id,
            project_name: forum.name,
            slug: msg.slug,
            subject: msg.subject,
            author,
            route: topicToken,
          };
          data.items = [
            {
              ...topicBookmark,
              comment_id: replyID,
              snippet: "Fixture reply",
              route: replyToken,
            },
            topicBookmark,
          ];
          break;
        }
        case "upload":
          uploadBody = body;
          data = {
            ...data,
            url: origin + "/fixture-photo.png",
            is_image: 1,
            filename: "fixture-photo.png",
          };
          break;
        case "comment_create":
          postBody = new URLSearchParams(body).get("body");
          comments = [
            { id: replyID, author, body: postBody, created_at: now, lang: "en" },
          ];
          data.id = replyID;
          break;
        default:
          data = {
            ...data,
            items: [],
            notifications: [],
            comments: [],
            lines: [],
            conversations: [],
            strings: {},
          };
      }
      return route.fulfill({ json: data });
    }
    if (url.origin === origin && file === "fixture-photo.png")
      return route.fulfill({ body: pixel, contentType: "image/png" });
    if (assets.has(file)) {
      return route.fulfill(assets.get(file));
    }
    if (
      forumHost &&
      url.pathname.startsWith("/dcamp") &&
      request.isNavigationRequest()
    ) {
      return route.fulfill({ body: html, contentType: "text/html" });
    }
    return route.abort();
  });
  await page.goto(origin + "/dcamp/");
  const summarySize = await page.locator(".home-summary .sum-go").evaluate(
    async (button) => {
      const size = () => parseFloat(getComputedStyle(button).fontSize);
      const change = async (detail) => {
        window.dispatchEvent(new CustomEvent("dcamp-desktop-text-size", { detail }));
        await new Promise(requestAnimationFrame);
      };
      const initial = size();
      await change("smaller");
      await change("smaller");
      const minimum = size();
      const repeated = [];
      for (let i = 0; i < 5; i++) {
        // Exercise the observer as the hosted SPA replaces the button label.
        button.textContent = i % 2 ? "Summarize" : "Show summary";
        await change("smaller");
        repeated.push(size());
      }
      await change("default");
      return { initial, minimum, repeated, reset: size() };
    },
  );
  assert.ok(Math.abs(summarySize.minimum - summarySize.initial * 0.8) < 0.02, JSON.stringify(summarySize));
  assert.ok(summarySize.repeated.every((size) => size === summarySize.minimum));
  assert.equal(summarySize.reset, summarySize.initial);
  await page.evaluate(() => {
    const mac = /Mac/.test(navigator.platform);
    window.dispatchEvent(new KeyboardEvent("keydown", {
      key: "+", metaKey: mac, ctrlKey: !mac, shiftKey: true, cancelable: true,
    }));
  });
  await page.waitForFunction((initial) =>
    Math.abs(parseFloat(getComputedStyle(document.querySelector(".home-summary .sum-go")).fontSize) -
      initial * 1.1) < 0.02, summarySize.initial);
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("dcamp-desktop-text-size", { detail: "default" }));
  });
  await page.locator(".nfy-go").click();
  await page.locator(".nfy-list .nfy-a").first().click();
  await page.locator("trix-editor").waitFor({ timeout: 10000 });
  await page.locator(".msg-detail .am-btn").click();
  await page.getByRole("button", { name: "Share link", exact: true }).click();
  assert.equal(await page.evaluate(() => window.fixtureSharedURL),
    origin + topicPath);
  await page.locator(".msg-detail .am-btn").click();
  await page.getByRole("button", { name: "Share link in a direct message", exact: true }).click();
  const shareDialog = page.getByRole("dialog", { name: "Share link in a direct message" });
  await shareDialog.getByText(origin + topicPath, { exact: true }).waitFor();
  const pullToRefresh = readFileSync("src-tauri/src/pull-to-refresh.js", "utf8");
  await page.evaluate(async (source) => {
    window.eval(source);
    // Let a fallback reload scheduled by the refresh handler run first.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }, pullToRefresh);
  assert.ok(await shareDialog.isVisible());
  await shareDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.locator("trix-editor").fill("Fixture reply");
  await checkOfflineNotice();
  assert.match(await page.locator("trix-editor").innerText(), /Fixture reply/);
  await page.evaluate(pullToRefresh);
  assert.match(await page.locator("trix-editor").innerText(), /Fixture reply/);
  await page
    .locator(".composer trix-toolbar input[type=file]")
    .setInputFiles({
      name: "fixture-photo.png",
      mimeType: "image/png",
      buffer: pixel,
    });
  await page.waitForFunction(() =>
    document
      .querySelector("trix-editor")
      ?.innerHTML.includes("fixture-photo.png"),
  );
  await page
    .getByRole("button", { name: "Add comment", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  const postedReply = page.locator(`#c-${replyID}`);
  const postedImage = postedReply.locator("img");
  await postedImage.waitFor({ timeout: 10000 });
  assert.ok(uploadBody.includes('filename="fixture-photo.png"'));
  assert.ok(postBody.includes("Fixture reply"));
  assert.ok(postBody.includes("fixture-photo.png"));
  const photoURL =
    (await postedImage.getAttribute("data-full")) ||
    (await postedImage.getAttribute("src"));
  assert.match(photoURL, /fixture-photo.png/);
  await postedReply.locator(".am-btn").click();
  await postedReply.getByRole("button", { name: "Share link", exact: true }).click();
  assert.equal(await page.evaluate(() => window.fixtureSharedURL), origin + replyPath);
  backProjects = Promise.withResolvers();
  await page.getByRole("button", { name: "Go back" }).press("Enter");
  await page.waitForFunction(
    () =>
      location.pathname === "/dcamp/" &&
      document.querySelector("#app.dcamp-prototype-back-pending"),
  );
  backProjects.resolve();
  backProjects = undefined;
  await page.waitForFunction(
    () =>
      document.querySelector(".nfy-go[aria-expanded=true]") &&
      !document.querySelector("#app.dcamp-prototype-back-pending"),
  );
  await page.evaluate(() => history.forward());
  await page.locator("trix-editor").waitFor();
  backProjects = Promise.withResolvers();
  await page.evaluate(() => history.back());
  await page.waitForFunction(
    () =>
      location.pathname === "/dcamp/" &&
      document.querySelector("#app.dcamp-prototype-back-pending"),
  );
  backProjects.resolve();
  backProjects = undefined;
  await page.waitForFunction(
    () =>
      document.querySelector(".nfy-go[aria-expanded=true]") &&
      !document.querySelector("#app.dcamp-prototype-back-pending"),
  );
  assert.equal(await page.locator(".nfy-go").getAttribute("aria-expanded"), "true");
  assert.equal(
    requests.filter((action) => action === "comment_create").length,
    1,
  );
  await page.locator(".home-summary .nfy-go").click();
  await Promise.all([
    page.waitForEvent("load"),
    page.evaluate(pullToRefresh),
  ]);
  await page.locator(".home-summary .sum-go").waitFor();
  await page.goto(origin + topicPath);
  await page.locator("trix-editor").waitFor();
  assert.equal((await page.locator("trix-editor").innerText()).trim(), "");
  const topicDocument = await page.evaluate(() => performance.timeOrigin);
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).searchParams.get("action") === "message"),
    page.evaluate(pullToRefresh),
  ]);
  assert.equal(await page.evaluate(() => performance.timeOrigin), topicDocument);
  assert.equal(new URL(page.url()).pathname, topicPath);
  await page.locator("trix-editor").waitFor();
  await page.evaluate(() => localStorage.setItem("dcamp_sidebar", JSON.stringify({
    open: true,
    desc: { kind: "bookmarks", label: "Bookmarks" },
  })));
  await page.goto(origin + "/dcamp/bookmarks");
  await page.getByRole("heading", { name: "Bookmarks", exact: true }).waitFor();
  const bookmarkList = page.locator(".bm-page");
  const topicBookmark = bookmarkList.getByRole("link").filter({
    has: page.getByText(msg.subject, { exact: true }),
  });
  const replyBookmark = bookmarkList.getByRole("link").filter({
    has: page.getByText(`Comment on: ${msg.subject}`, { exact: true }),
  });
  await replyBookmark.waitFor();
  assert.match(await replyBookmark.innerText(), /Fixture reply/);
  assert.equal(await topicBookmark.getAttribute("href"), topicToken);
  assert.equal(await replyBookmark.getAttribute("href"), replyToken);
  await page.locator("#dc-sidebar").waitFor({ state: "attached" });
  assert.equal(await page.locator("#dc-sidebar").isVisible(), false);
  assert.equal(await page.getByRole("button", { name: "Show in sidebar" }).count(), 0);
  await page.setViewportSize({ width: 900, height: 844 });
  await page.locator("#dc-sidebar").waitFor({ state: "visible" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await page.locator(".home-summary .sum-go").waitFor();
  assert.equal(await page.evaluate(() => location.pathname), "/dcamp/");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.dcamp_sidebar).desc.kind), "bookmarks");
  await page.evaluate(() => localStorage.setItem("dcamp_sidebar", JSON.stringify({
    open: true,
    desc: { kind: "new", label: "New" },
  })));
  await page.setViewportSize({ width: 900, height: 844 });
  await page.reload();
  await page.locator(".nfy-docked .nfy-list").waitFor();
  await page.evaluate(() => {
    for (let step = 0; step < 6; step++) {
      window.dispatchEvent(new CustomEvent("dcamp-desktop-text-size", { detail: "bigger" }));
    }
  });
  await page.waitForFunction(() => {
    const badge = document.querySelector(".nfy-docked .nfy-count");
    const topbar = document.getElementById("topbar");
    const heading = document.querySelector(".nfy-docked .act-title");
    const badgeSize = parseFloat(getComputedStyle(badge).fontSize);
    return badgeSize === 24 && badge.clientHeight >= badgeSize &&
      getComputedStyle(heading).display === "block" &&
      getComputedStyle(document.getElementById("dc-sidebar")).top === topbar.offsetHeight + "px";
  });
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("dcamp-desktop-text-size", { detail: "default" }));
  });
  const refreshRequest = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("action") === "new_for_you",
  );
  await page.evaluate(pullToRefresh);
  await refreshRequest;
  assert.equal(await page.locator("#dc-sidebar").isVisible(), true);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator("#dc-sidebar").isVisible(), false);
  await page.locator(".home-summary .nfy-go").click();
  await page.locator(".home-summary ~ .nfy-out .nfy-list, .home-summary .nfy-list").waitFor();
  await page.waitForLoadState("networkidle");
  const refreshInline = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("action") === "new_for_you",
  );
  const homeNavigationCount = await page.evaluate(() => performance.timeOrigin);
  await page.evaluate(pullToRefresh);
  await refreshInline;
  assert.equal(await page.evaluate(() => performance.timeOrigin), homeNavigationCount);
  assert.equal(await page.locator(".home-summary .nfy-go").getAttribute("aria-expanded"), "true");

  await page.goto(frenchOrigin + "/dcamp/");
  await page.locator(".home-summary .sum-go").waitFor();
  await checkOfflineNotice();

  const menu = page.locator("#me-dropdown");
  const home = page.url();
  const accountPaths = ["/support/signin/", "/support/", "/"];
  for (const path of accountPaths) {
    await page.locator("#me-chip").click();
    const link = menu.locator(`a[href="${path}"]`);
    await link.evaluate(anchor => anchor.click());
    assert.equal(await menu.isVisible(), true);
    await link.click();
    await menu.waitFor({ state: "hidden" });
    assert.equal(page.url(), home);
  }
  assert.deepEqual(await page.evaluate(() => window.fixtureOpens), accountPaths.map(path => ({
    command: "plugin:opener|open_url", url: frenchOrigin + path, with: "inAppBrowser",
  })));
  await page.locator("#me-chip").click();
  await menu.getByRole("button", { name: "My settings" }).click();
  await page.waitForURL(frenchOrigin + "/dcamp/settings");
  assert.deepEqual(popups, [], "Unexpected browser popups");

  const startup = await browser.newPage({ serviceWorkers: "block" });
  let startupStatus = 200;
  await startup.exposeFunction("fixtureStartupReachable", command => {
    assert.equal(command, "plugin:dcamp-startup|reachable");
    return startupStatus === 200 ? origin + "/dcamp/" : null;
  });
  await startup.addInitScript(() => {
    window.__TAURI_INTERNALS__ = { invoke: window.fixtureStartupReachable };
  });
  await startup.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "http://tauri.localhost") {
      const script = url.pathname === "/startup.js";
      return route.fulfill({
        body: readFileSync(script ? "src-tauri/startup/startup.js" : "src-tauri/startup/index.html"),
        contentType: script ? "application/javascript" : "text/html",
      });
    }
    return url.href === origin + "/dcamp/"
      ? route.fulfill({ status: startupStatus, body: "<h1>Connected</h1>", contentType: "text/html" })
      : route.abort();
  });
  await startup.context().setOffline(true);
  await startup.goto("http://tauri.localhost/");
  await startup.getByRole("button", { name: "Try again" }).click();
  assert.match(await startup.getByRole("status").innerText(), /offline/);
  const startupHistoryLength = await startup.evaluate(() => history.length);
  await startup.context().setOffline(false);
  await startup.getByRole("heading", { name: "Connected" }).waitFor();
  assert.equal(await startup.evaluate(() => history.length), startupHistoryLength);
  await startup.addInitScript(() => {
    window.fixtureOnline = false;
    Object.defineProperty(navigator, "onLine", { get: () => window.fixtureOnline });
  });
  await startup.goto("http://tauri.localhost/");
  await startup.getByRole("button", { name: "Try again" }).waitFor();
  await startup.evaluate(() => { window.fixtureOnline = true; });
  await startup.getByRole("heading", { name: "Connected" }).waitFor();
  startupStatus = 503;
  await startup.goto("http://tauri.localhost/");
  await startup.evaluate(() => { window.fixtureOnline = true; });
  await startup.getByText("Couldn’t connect to dcamp.").waitFor();
  assert.equal(startup.url(), "http://tauri.localhost/");
  startupStatus = 200;
  await startup.getByRole("button", { name: "Try again" }).click();
  await startup.getByRole("heading", { name: "Connected" }).waitFor();
  assert.deepEqual(unexpectedWrites, [], "Unexpected fixture API writes");
  assert.deepEqual(pageErrors, [], "Uncaught browser errors");
  console.log(
    "Offline pinned SPA passed, including topic and reply sharing and the bookmarks list. All API requests intercepted.",
  );
} finally {
  backProjects?.resolve();
  await browser.close();
}

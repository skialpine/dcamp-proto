import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { connectAndroidFixture } from "./helpers/android-webview.mjs";
import { launchWindowsFixture } from "./helpers/windows-webview.mjs";

const origin = "https://decentespresso.com";
const apiPath = "/support/dcamp/api.adp";
const readAsset = (file) => readFileSync(new URL(`../baseline/spa/${file}`, import.meta.url));
const html = readAsset("index.html").toString().replace(
  "window.DCAMP_AUTHED = 0;",
  "window.DCAMP_AUTHED = 1;",
);
const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
].map((file) => [file, readAsset(file)]));

const member = { id: 1, name: "Fixture Member" };
const peer = { id: 2, name: "Fixture Peer" };
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const created_at = Math.floor(Date.now() / 1000);
const topic = {
  id: 10, project_id: forum.id, slug: "fixture-topic", subject: "Fixture bookmark topic",
  author: peer, body: "<p>Fixture topic body</p>", created_at, lang: "en",
};
const reply = { id: 21, author: peer, body: "Fixture bookmark reply", created_at, lang: "en" };
const topicPath = `/dcamp/${forum.slug}/${topic.slug}`;
const replyPath = `${topicPath}/${reply.id}`;
const bookmarksPath = "/dcamp/bookmarks";
const topicToken = `#/message/${topic.id}`;
const replyToken = `${topicToken}?c=${reply.id}`;
const bookmarkItems = new Map([
  [0, { route: topicToken, snippet: "Fixture topic body" }],
  [reply.id, { route: replyToken, snippet: reply.body }],
]);
const topicRoute = { id: topic.id, project_id: forum.id, slug: topic.slug, board_slug: forum.slug };
const reads = {
  bootstrap: { me: member, projects: [forum], categories: [], lang: "en", can_post: 0, bc_linked: 1 },
  resolve_msg: topicRoute,
  msg_link: topicRoute,
  categories: { categories: [] },
  notif_poll: { items: [] },
};

// Fixture state survives page reloads and backs both the thread and the saved list.
const saved = new Set();
const writes = [];
const unexpectedWrites = [];
const pageErrors = [];
const android = await connectAndroidFixture();
const native = android ?? await launchWindowsFixture();
const browser = native?.browser ?? await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  const context = native?.page.context() ?? await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 260 } });
  const routes = native?.page ?? context;
  if (!native) {
    await context.addInitScript({ path: "frontend/dcamp-back-navigation.js" });
    await context.addInitScript({ path: "frontend/dcamp-reply-anchor.js" });
  }
  await routes.routeWebSocket("**/*", (socket) => socket.close());
  await routes.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const action = url.searchParams.get("action");
    const isApi = url.origin === origin && url.pathname === apiPath;
    if (request.method() !== "GET") {
      const body = new URLSearchParams(request.postData());
      const commentId = body.get("c");
      const on = body.get("on");
      if (request.method() !== "POST" || !isApi || action !== "bookmark_set" ||
          url.searchParams.size !== 1 || body.size !== 4 || body.get("action") !== action ||
          body.get("id") !== String(topic.id) || !["0", String(reply.id)].includes(commentId) ||
          !["0", "1"].includes(on)) {
        unexpectedWrites.push(`${request.method()} ${url.pathname} ${action ?? ""}`);
        return route.abort();
      }

      const id = Number(commentId);
      writes.push([id, Number(on)]);
      if (on === "1") saved.add(id);
      else saved.delete(id);
      return route.fulfill({ json: { ok: true } });
    }
    if (isApi && action === "message" && url.searchParams.get("id") === String(topic.id)) {
      return route.fulfill({ json: {
        ok: true, message: topic, comments: [reply], project_name: forum.name,
        bookmarks: { m: Number(saved.has(0)), c: saved.has(reply.id) ? [reply.id] : [] },
      } });
    }
    if (isApi && action === "bookmarks_list") {
      return route.fulfill({ json: {
        ok: true,
        items: [...saved].reverse().map((id) => ({
          message_id: topic.id, comment_id: id, project_id: forum.id, project_name: forum.name,
          slug: topic.slug, subject: topic.subject, author: peer, ...bookmarkItems.get(id),
        })),
      } });
    }
    if (isApi && Object.hasOwn(reads, action)) {
      return route.fulfill({ json: { ok: true, ...reads[action] } });
    }
    if (url.origin === origin && [topicPath, replyPath, bookmarksPath].includes(url.pathname) &&
        request.isNavigationRequest()) {
      return route.fulfill({ body: html, contentType: "text/html" });
    }
    const file = url.pathname.split("/").at(-1);
    if ([origin, "https://fast.decentespresso.com"].includes(url.origin) && assets.has(file) &&
        ["script", "stylesheet"].includes(request.resourceType())) {
      return route.fulfill({
        body: assets.get(file),
        contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
      });
    }
    return route.abort();
  });

  context.setDefaultTimeout(5000);
  context.on("weberror", (error) => pageErrors.push(error.error().message));
  let page = native?.page ?? await context.newPage();
  if (native && !android) await page.setViewportSize({ width: 390, height: 260 });
  const check = expect.configure({ timeout: 5000 });
  const topicDetail = () => page.locator(".msg-detail");
  const replyDetail = () => page.locator(`#c-${reply.id}`);
  const list = () => page.locator(".bm-page");

  async function openActions(detail, bookmarked) {
    await detail.getByRole("button", { name: "Actions", exact: true }).click();
    const action = detail.getByRole("button", {
      name: bookmarked ? "Remove bookmark" : "Bookmark", exact: true,
    });
    await check(action).toBeVisible();
    return action;
  }

  async function checkThread(topicSaved, replySaved) {
    await check(topicDetail().getByRole("heading", { name: topic.subject })).toBeVisible();
    for (const [detail, bookmarked] of [[topicDetail(), topicSaved], [replyDetail(), replySaved]]) {
      await openActions(detail, bookmarked);
      await detail.getByRole("button", { name: "Actions", exact: true }).click();
    }
  }

  async function change(detail, on) {
    const action = await openActions(detail, !on);
    const feedback = page.locator(".toast").getByText(on ? "Bookmarked" : "Bookmark removed", {
      exact: true,
    });
    await check(feedback).toBeHidden();
    await action.click();
    await check(feedback).toBeVisible();
  }

  function bookmarkLink(title) {
    return list().getByRole("link").filter({ has: page.getByText(title, { exact: true }) });
  }

  async function checkList(topicSaved, replySaved) {
    await check(page.getByRole("heading", { name: "Bookmarks", exact: true })).toBeVisible();
    for (const [title, token, bookmarked] of [
      [topic.subject, topicToken, topicSaved],
      [`Comment on: ${topic.subject}`, replyToken, replySaved],
    ]) {
      const link = bookmarkLink(title);
      if (bookmarked) await check(link).toHaveAttribute("href", token);
      else await check(link).toHaveCount(0);
    }
    await check(list().getByRole("link")).toHaveCount(Number(topicSaved) + Number(replySaved));
    if (!topicSaved && !replySaved) await check(list().getByText("No bookmarks yet")).toBeVisible();
  }

  await page.goto(origin + topicPath);
  await checkThread(false, false);
  await change(topicDetail(), true);
  await checkThread(true, false);
  await change(replyDetail(), true);
  await checkThread(true, true);
  await page.reload();
  await checkThread(true, true);

  await page.goto(origin + bookmarksPath);
  await checkList(true, true);
  await page.reload();
  await checkList(true, true);
  const replyTitle = `Comment on: ${topic.subject}`;
  async function openFullPageBookmark(title) {
    if (native) {
      await bookmarkLink(title).click();
      return page;
    }
    const [tab] = await Promise.all([context.waitForEvent("page"), bookmarkLink(title).click()]);
    return tab;
  }

  const replyPage = await openFullPageBookmark(replyTitle);
  await check(replyPage).toHaveURL(origin + replyPath);
  if (!native) {
    await replyPage.setViewportSize({ width: 390, height: 844 });
    await replyPage.reload();
  }
  const linkedReply = replyPage.locator(".comment.flash");
  await check(linkedReply).toHaveAttribute("id", `c-${reply.id}`);
  await check.poll(() => linkedReply.evaluate(element => Math.abs(
    element.getBoundingClientRect().top - parseFloat(getComputedStyle(element).scrollMarginTop)
  ))).toBeLessThanOrEqual(2);
  if (android) {
    android.back();
    await check(page).toHaveURL(origin + bookmarksPath);
  } else if (native) {
    await page.getByRole("button", { name: "Go back", exact: true }).press("Enter");
    await check(page).toHaveURL(origin + bookmarksPath);
  } else await replyPage.close();
  await checkList(true, true);

  // The toolbar dropdown opens in the same tab, even over the full saved list.
  await bookmarkLink(topic.subject).scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => scrollY);
  if (!android) assert.ok(scroll > 0, "the saved list is scrolled before opening a bookmark");
  await page.locator("#bm-btn").click();
  await page.locator("#bm-dropdown").getByText(replyTitle, { exact: true }).click();
  await check(page).toHaveURL(origin + replyPath);
  await check(page.locator(".comment.flash")).toHaveAttribute("id", `c-${reply.id}`);
  await page.getByRole("button", { name: "Go back", exact: true }).press("Enter");
  await check(page).toHaveURL(origin + bookmarksPath);
  await checkList(true, true);
  await check.poll(() => page.evaluate((before) => Math.abs(scrollY - before), scroll)).toBeLessThanOrEqual(1);

  await check(list().locator(".bm-row a:focus")).toBeInViewport();

  const replyRow = list().locator(".bm-row").filter({ hasText: reply.body });
  await replyRow.getByRole("button", { name: "Remove bookmark", exact: true }).click();
  await checkList(true, false);
  await page.reload();
  await checkList(true, false);
  // Full-page bookmark links open a new tab and keep the list available.
  page = await openFullPageBookmark(topic.subject);
  await check(page).toHaveURL(origin + topicPath);
  await checkThread(true, false);

  // Removing the topic must also leave a saved reply alone.
  await change(replyDetail(), true);
  await checkThread(true, true);
  await change(topicDetail(), false);
  await checkThread(false, true);
  await page.reload();
  await checkThread(false, true);
  await change(replyDetail(), false);
  await checkThread(false, false);
  await page.goto(origin + bookmarksPath);
  await checkList(false, false);
  await page.reload();
  await checkList(false, false);

  assert.deepEqual(writes, [
    [0, 1], [reply.id, 1], [reply.id, 0], [reply.id, 1], [0, 0], [reply.id, 0],
  ], "exact topic and reply bookmark writes");
} finally {
  if (native) await native.close();
  else await browser.close();
  assert.deepEqual(unexpectedWrites, [], "unexpected write attempts");
  assert.deepEqual(pageErrors, [], "uncaught browser errors");
}

console.log("Offline pinned SPA bookmark actions passed for exact topic and reply links, independent saves and removals, and Back to the saved list.");

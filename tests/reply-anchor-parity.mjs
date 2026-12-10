import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const englishOrigin = "https://decentespresso.com";
const frenchOrigin = "https://fr.decentespresso.com";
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
const temporaryError = "Fixture thread temporarily unavailable";
const expiredError = "Please log in to continue";
const pullToRefresh = readFileSync(new URL("../src-tauri/src/pull-to-refresh.js", import.meta.url), "utf8");
const author = { id: 2, name: "Fixture Peer" };
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const topic = {
  id: 10, project_id: forum.id, slug: "reply-anchor", subject: "Reply anchor fixture",
  author, body: "<p>Fixture topic body</p>", created_at: 1796800000, lang: "en",
};
const targetId = 14;
const spaCorrectionWindow = 2200;
const topicPath = `/dcamp/${forum.slug}/${topic.slug}`;
const replyPath = `${topicPath}/${targetId}`;
const images = ["/fixture/first.svg", "/fixture/second.svg"];
const comments = Array.from({ length: 24 }, (_, index) => {
  const id = 11 + index;
  const image = images[id - 12];
  return {
    id, author, created_at: topic.created_at + index + 1, lang: "en",
    body: `<p>Fixture reply ${id}</p>${image ? `<img src="${image}" alt="Delayed image ${id}">` : ""}`,
  };
});

async function withReply(check, {
  long = false, collapsed = false, failure, nativeRetry = false, origin = englishOrigin,
} = {}) {
  const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
  const writes = [];
  const errors = [];
  let replyRequests = 0;
  let loadAllRequests = 0;
  const expired = failure === "expired";
  const entryPath = collapsed ? topicPath : replyPath;
  const gates = new Map(images.map((path) => [path, Promise.withResolvers()]));
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const action = url.searchParams.get("action");
      if (request.method() !== "GET") {
        writes.push(`${request.method()} ${url.pathname} ${action ?? ""}`);
        return route.abort();
      }
      if (url.origin === origin && url.pathname === apiPath) {
        const reads = {
          bootstrap: { me: member, projects: [forum], categories: [], lang: "en" },
          categories: { categories: [] },
          notif_poll: { items: [] },
        };
        let data = reads[action];
        if (action === "resolve_msg" && url.searchParams.get("slug") === topic.slug &&
            url.searchParams.get("project_id") === String(forum.id)) {
          data = { id: topic.id, project_id: forum.id, slug: topic.slug, board_slug: forum.slug };
        }
        if (collapsed && action === "message" && url.searchParams.get("id") === String(topic.id) &&
            !url.searchParams.has("c")) {
          if (url.searchParams.get("all") === "1") {
            if (nativeRetry && ++loadAllRequests > 1) {
              return route.fulfill({ json: {
                ok: true, message: topic, comments, project_name: forum.name,
              } });
            }
            return route.fulfill({ json: { ok: false, error: "Fixture could not load all messages" } });
          }
          data = { message: topic, comments: [...comments.slice(0, 2), ...comments.slice(-2)],
            project_name: forum.name, collapsed: 1, head: 2, total: comments.length };
        }
        if (action === "message" && url.searchParams.get("id") === String(topic.id) &&
            url.searchParams.get("c") === String(targetId)) {
          replyRequests++;
          if (expired && replyRequests === 1) {
            return route.fulfill({ status: 401, json: { ok: false, error: expiredError } });
          }
          if ((failure === "first-load" && replyRequests === 1) ||
              (failure === "refresh" && replyRequests === 2)) {
            return route.fulfill({ json: { ok: false, error: temporaryError } });
          }
          const thread = long ? comments.map((comment) => comment.id === targetId
            ? { ...comment, body: comment.body + "<p>More detail in the unread reply.</p>".repeat(40) }
            : comment) : comments;
          data = { message: topic, comments: thread, project_name: forum.name };
        }
        if (data) return route.fulfill({ json: { ok: true, ...data } });
      }
      if (url.origin === origin && url.pathname === entryPath && request.isNavigationRequest()) {
        const body = expired && replyRequests
          ? html.replace("window.DCAMP_AUTHED = 1;", "window.DCAMP_AUTHED = 0;") : html;
        return route.fulfill({ body, contentType: "text/html" });
      }
      if (url.origin === origin && request.resourceType() === "image" && gates.has(url.pathname)) {
        await gates.get(url.pathname).promise;
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="500"><rect width="180" height="500" fill="teal"/></svg>',
        });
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

    const page = await context.newPage();
    await page.clock.install({ time: new Date("2026-12-10T00:00:00Z") });
    await page.addInitScript({ path: "frontend/dcamp-reply-anchor.js" });
    if (failure === "refresh") await page.addInitScript({ path: "frontend/dcamp-back-navigation.js" });
    if (nativeRetry) {
      const retryScript = readFileSync("src-tauri/src/thread-load-retry.js", "utf8");
      await page.addInitScript({ content: `(() => {
        const dcampForumPage = [${JSON.stringify(englishOrigin)}, ${JSON.stringify(frenchOrigin)}].includes(location.origin);
        ${retryScript}
      })();` });
    }
    page.setDefaultTimeout(5000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + entryPath, { waitUntil: "domcontentloaded" });
    if (collapsed || expired) {
      await check({ page });
      return;
    }
    if (failure === "first-load") {
      await expect(page.locator(".toast-warn")).toContainText(temporaryError);
      if (nativeRetry) {
        const historyLength = await page.evaluate(() => history.length);
        await expect(page.getByRole("status").getByText("Couldn’t load this thread.")).toBeVisible();
        await page.getByRole("button", { name: "Try again" }).click();
        await expect(page.locator(`#c-${targetId}`)).toBeVisible();
        assert.equal(await page.evaluate(() => history.length), historyLength);
      } else {
        await page.reload({ waitUntil: "domcontentloaded" });
      }
    }
    const target = page.locator(`#c-${targetId}`);
    await expect(target).toContainText(`Fixture reply ${targetId}`, { timeout: 5000 });
    await expect(page.locator(".comment.flash")).toHaveAttribute("id", `c-${targetId}`, {
      timeout: 5000,
    });
    const position = (reply = target) => reply.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        top: Math.round(rect.top),
        topOffset: Math.round(rect.top - parseFloat(getComputedStyle(element).scrollMarginTop)),
        scrollY: Math.round(window.scrollY),
      };
    });
    const initial = await position();
    assert.ok(Math.abs(initial.topOffset) <= 2, JSON.stringify({ initial }));
    const pending = images.map((path) => page.locator(`img[src="${path}"]`));
    for (const image of pending) {
      assert.equal(await image.evaluate((element) => element.complete), false);
    }
    const release = async (index) => {
      gates.get(images[index]).resolve();
      await expect.poll(() => pending[index].evaluate((element) =>
        element.complete && element.getBoundingClientRect().height
      ), { timeout: 5000 }).toBeGreaterThan(300);
    };
    await check({ page, target, initial, position, release });
  } finally {
    for (const gate of gates.values()) gate.resolve();
    await browser.close();
    assert.deepEqual(writes, [], "unexpected write attempts (blocked)");
    assert.deepEqual(errors, [], "uncaught browser errors");
  }
}

test("an expired native reply link opens sign-in at the original destination", async () => {
  await withReply(async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Welcome to dcamp" })).toBeVisible();
    await expect(page).toHaveURL(englishOrigin + replyPath);
    await expect(page.locator(".msg-detail")).toHaveCount(0);
  }, { failure: "expired", nativeRetry: true });
});

test("native pull-to-refresh keeps the linked reply visible on failure and retries in place", async () => {
  await withReply(async ({ page, target }) => {
    await page.evaluate(() => {
      const sidebar = document.getElementById("dc-sidebar");
      const refresh = document.createElement("button");
      refresh.className = "dc-sb-refresh";
      refresh.textContent = "Refresh docked New";
      sidebar.append(refresh);
      sidebar.classList.remove("hidden");
    });
    await expect(page.getByRole("button", { name: "Refresh docked New" })).toBeVisible();
    const currentThread = await page.locator(".msg-detail").elementHandle();
    const previousHistory = await page.evaluate(() => history.length);
    await page.evaluate(pullToRefresh);
    await expect(page.locator(".toast-warn")).toContainText(temporaryError);
    assert.equal(await currentThread.evaluate(thread => thread.isConnected), true);
    await expect(target).toBeInViewport();
    await page.evaluate(pullToRefresh);
    await expect.poll(() => currentThread.evaluate(thread => thread.isConnected)).toBe(false);
    await expect(page).toHaveURL(englishOrigin + replyPath);
    await expect(target).toBeInViewport();
    assert.equal(await page.evaluate(() => history.length), previousHistory);
  }, { failure: "refresh" });
});

test("native Load all preserves visible replies on failure and loads the full thread on retry", async () => {
  await withReply(async ({ page }) => {
    const subject = page.getByRole("heading", { name: topic.subject });
    const loadAll = page.getByRole("button", { name: "Load all messages (20)" });
    const visibleReplies = page.locator("#app .comments .comment");
    await expect(subject).toBeVisible();
    await expect(visibleReplies).toHaveCount(4);
    await loadAll.click();
    await expect(page.locator(".toast-warn")).toContainText("Fixture could not load all messages");
    await expect(subject).toBeVisible();
    await expect(visibleReplies).toHaveCount(4);
    await expect(visibleReplies.first()).toContainText("Fixture reply 11");
    await expect(visibleReplies.last()).toContainText("Fixture reply 34");
    await expect(loadAll).toBeEnabled();
    await loadAll.click();
    await expect(visibleReplies).toHaveCount(comments.length);
    await expect(visibleReplies.nth(2)).toContainText("Fixture reply 13");
    await expect(loadAll).toHaveCount(0);
  }, { collapsed: true, nativeRetry: true });
});

test("reloading after a failed thread load keeps the original reply destination", async () => {
  await withReply(async ({ page, target }) => {
    await expect(page).toHaveURL(englishOrigin + replyPath);
    await expect(target).toBeInViewport();
  }, { failure: "first-load" });
});

test("the native retry button recovers the exact linked reply after a failed load on the French host", async () => {
  await withReply(async ({ page, target }) => {
    await expect(page).toHaveURL(frenchOrigin + replyPath);
    await expect(target).toBeInViewport();
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  }, { failure: "first-load", nativeRetry: true, origin: frenchOrigin });
});

test("a tall linked reply lands at its beginning and stays there as the thread settles", async () => {
  await withReply(async ({ page, target, position, release }) => {
    const topOffset = async () => Math.abs((await position()).topOffset);
    await expect.poll(topOffset).toBeLessThanOrEqual(2);
    await release(0);
    await page.clock.runFor(spaCorrectionWindow);
    await expect.poll(topOffset).toBeLessThanOrEqual(2);
    await release(1);
    await expect.poll(topOffset).toBeLessThanOrEqual(2);
  }, { long: true });
});

test("reply permalink keeps the exact reply in view as images above it load", async () => {
  await withReply(async ({ page, target, position, release }) => {
    await release(0);
    await expect.poll(async () => Math.abs((await position()).topOffset), {
      timeout: 2500,
    }).toBeLessThanOrEqual(2);

    // Release the second image after the SPA's last scheduled correction (1800 ms).
    await page.clock.runFor(spaCorrectionWindow);
    await release(1);
    await expect.poll(async () => Math.abs((await position()).topOffset))
      .toBeLessThanOrEqual(2);
    await expect(target).toBeInViewport({ timeout: 500 });
  });
});

test("wheel scrolling takes control while images above the reply are pending", async () => {
  await withReply(async ({ page, initial, position, release }) => {
    const readerReply = page.locator("#c-21");
    await page.mouse.move(190, 500);
    await page.mouse.wheel(0, 720);
    await expect.poll(async () => (await position()).scrollY - initial.scrollY, {
      timeout: 5000,
    }).toBeGreaterThan(600);
    const afterWheel = await position();
    const readerPosition = await position(readerReply);
    await release(0);
    await release(1);

    // Leave all scheduled corrections time to run after the real wheel input.
    await page.clock.runFor(spaCorrectionWindow);
    const afterImages = await position();
    const readerAfterImages = await position(readerReply);
    assert.ok(afterImages.top < 0, JSON.stringify({ afterWheel, afterImages }));
    await expect(readerReply).toBeInViewport({ timeout: 500 });
    assert.ok(Math.abs(readerAfterImages.top - readerPosition.top) <= 24,
      JSON.stringify({ readerPosition, readerAfterImages }));
  });
});

import assert from "node:assert/strict";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { html, assets } from "./helpers/pinned-spa.mjs";

const origin = "https://decentespresso.com";
const commons = "/dcamp/commons";
const category = commons + "/apps";
const apiPath = "/support/dcamp/api.adp";

const item = {
  kind: "app", slug: "fixture-timer", title: "Fixture espresso timer", summary: "A community timer",
  author: "Fixture member", price: "free", review: "approved", editable: 0, status: "active",
  web_url: "https://example.test/timer",
  images: ["https://example.test/timer-front.svg", "https://example.test/timer-back.svg"],
  discussions: [{ site: "dcamp", id: 12, comment: 41, title: "Timer discussion", replies: 2 }],
};
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const author = { id: 2, name: "Fixture writer" };
const created_at = Math.floor(Date.now() / 1000);
const topic = {
  id: 12, project_id: forum.id, slug: "timer-discussion", subject: "Timer discussion",
  author, body: "<p>The timer topic body.</p>", lang: "en", created_at,
};
const reply = {
  id: 41, author, created_at, body: "<p>A reply about the timer.</p>".repeat(42), lang: "en",
};
const topicPath = `/dcamp/${forum.slug}/${topic.slug}`;
const sourceParam = `from=commons/apps/${item.slug}`;
const kind = { kind: "app", plural: "apps", name: "Apps", description: "Community apps", count: 1 };
const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, offline: true, serviceWorkers: "block" });
  const unexpected = [];
  const errors = [];
  const lists = [];
  const summaries = [];
  const discussionReads = [];
  let itemHasThread = false;
  await context.routeWebSocket("**/*", socket => socket.close());
  await context.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") {
      unexpected.push([request.method(), url.pathname]);
      return route.abort();
    }
    if (item.images.includes(url.href)) {
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>',
      });
    }
    if (url.origin === origin && url.pathname === `/api/commons/${item.slug}`) {
      return route.fulfill({ json: { item } });
    }
    if (url.origin === origin && url.pathname === apiPath) {
      const { action, ...params } = Object.fromEntries(url.searchParams);
      switch (action) {
        case "bootstrap":
          return route.fulfill({ json: { me: { id: 1, name: "Fixture member" }, projects: [forum], categories: [], lang: "en" } });
        case "resolve_msg":
        case "msg_link":
          return route.fulfill({ json: { id: topic.id, project_id: forum.id, slug: topic.slug, board_slug: forum.slug } });
        case "activity_unread":
        case "dm_unread":
          return route.fulfill({ json: { ok: true, unread: 0 } });
        case "categories":
          return route.fulfill({ json: { ok: true, categories: [] } });
        case "thread_summary":
          return route.fulfill({ json: { ok: true, count: 0, summary: "" } });
        case "message":
          discussionReads.push(params);
          return route.fulfill({ json: { message: topic, comments: [reply], project_name: forum.name } });
        case "commons_home":
          return route.fulfill({ json: { kinds: [kind], web_url: "https://example.test/commons" } });
        case "commons_list":
          lists.push(params);
          return route.fulfill({ json: { ...kind, total: 1, items: [item], tags: [] } });
        case "commons_item":
          assert.deepEqual(params, { slug: item.slug });
          return route.fulfill({ json: {
            item, description_html: "<p>Time an espresso shot.</p>",
            ...(itemHasThread ? { thread_id: topic.id } : {}),
          } });
        case "commons_summary":
          summaries.push(params);
          return route.fulfill({ json: {
            cached: true, days: Number(params.days), summary: "<p>Fixture Commons digest</p>",
          } });
        default:
          return route.abort();
      }
    }
    if (url.origin === origin && request.isNavigationRequest() && (url.pathname.startsWith(commons) || url.pathname === topicPath ||
          url.pathname === `${topicPath}/${reply.id}`)) {
      return route.fulfill({ body: html, contentType: "text/html" });
    }
    const file = url.pathname.split("/").at(-1);
    if ([origin, "https://fast.decentespresso.com"].includes(url.origin) && assets.has(file) &&
        ["script", "stylesheet"].includes(request.resourceType())) {
      return route.fulfill(assets.get(file));
    }
    return route.abort();
  });

  const page = await context.newPage();
  await page.addInitScript({ path: "frontend/dcamp-back-navigation.js" });
  await page.addInitScript({ path: "frontend/dcamp-reply-anchor.js" });
  page.on("pageerror", error => errors.push(error.message));
  const check = expect.configure({ timeout: 5000 });
  await page.goto(origin + commons);
  await check(page.getByRole("heading", { name: "Commons", exact: true })).toBeVisible();
  await check(page.getByRole("link", { name: "Commons on the website →" })).toHaveAttribute("href", "https://example.test/commons");
  await page.getByRole("link", { name: /Apps 1 Community apps/ }).click();
  await check(page).toHaveURL(origin + category);
  const search = page.locator(".cmn-search input");
  await search.fill("  espresso timer  ");
  await search.press("Enter");
  await check(page).toHaveURL(origin + category + "?q=espresso%20timer");
  await check.poll(() => lists.at(-1)?.q).toBe("espresso timer");
  await page.getByRole("link", { name: new RegExp(item.title) }).click();
  await check(page).toHaveURL(origin + category + "/" + item.slug);
  await check(page.getByText("Time an espresso shot.")).toBeVisible();
  const carousel = page.locator(".cmn-car");
  await check(carousel.locator("img")).toHaveCount(2);
  await carousel.press("ArrowRight");
  await check(carousel.locator(".cmn-live")).toHaveText("Picture 2 / 2");
  const discussion = page.getByRole("link", { name: "Timer discussion" });
  await check(discussion).toHaveAttribute("href", `#/message/12?c=41&${sourceParam}`);
  await check(page.getByRole("link", { name: "Public page →", exact: true })).toHaveAttribute("href", item.web_url);
  await check(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);

  await discussion.click();
  await check(page).toHaveURL(`${origin}${topicPath}?c=41&${sourceParam}`);
  const linked = page.locator("#c-41.ref-target.flash");
  await check(linked).toBeInViewport();
  await check(page.locator(".ref-from")).toContainText("This comment mentions it.");
  await check(page.locator(".ref-from").getByRole("link", { name: item.title })).toHaveAttribute(
    "href", `#/commons/apps/${item.slug}`,
  );
  await check.poll(() => linked.evaluate(node => Math.abs(
    node.getBoundingClientRect().top - parseFloat(getComputedStyle(node).scrollMarginTop),
  ))).toBeLessThanOrEqual(3);
  assert.deepEqual(discussionReads, [{ id: "12", c: "41" }]);

  await page.getByRole("button", { name: "Go back" }).click();
  await check(page).toHaveURL(`${origin}${category}/${item.slug}`);
  await check(discussion).toBeVisible();
  await page.getByRole("button", { name: "Go back" }).click();
  await check(search).toHaveValue("espresso timer");
  await check(page.getByRole("link", { name: new RegExp(item.title) })).toBeVisible();
  assert.deepEqual(lists.map(({ q }) => q), ["", "espresso timer", "espresso timer"]);

  await page.goto(`${origin}${topicPath}/${reply.id}?${sourceParam}`);
  await check(linked).toBeInViewport();
  await check(page.locator(".ref-from")).toContainText("This comment mentions it.");
  assert.deepEqual(discussionReads, [{ id: "12", c: "41" }, { id: "12", c: "41" }]);

  await page.goto(origin + commons + "/summary/3");
  await check(page.getByText("Fixture Commons digest")).toBeVisible();
  assert.ok(summaries.some(({ days, peek }) => days === "3" && peek === "1"));
  itemHasThread = true;
  await page.goto(`${origin}${category}/${item.slug}?c=${reply.id}`);
  const itemReply = page.locator("#c-41.flash");
  await itemReply.waitFor();
  await check.poll(() => itemReply.evaluate(node => Math.abs(
    node.getBoundingClientRect().top - parseFloat(getComputedStyle(node).scrollMarginTop),
  ))).toBeLessThanOrEqual(3);

  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log("Commons category search, exact discussion reply, detail return, member permissions, and cached summary passed offline.");
} finally {
  await browser.close();
}

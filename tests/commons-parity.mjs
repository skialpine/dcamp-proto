import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://decentespresso.com";
const commons = "/dcamp/commons";
const category = commons + "/apps";
const apiPath = "/support/dcamp/api.adp";
const source = (file) => readFileSync(new URL(`../baseline/spa/${file}`, import.meta.url));
const html = source("index.html").toString().replace("window.DCAMP_AUTHED = 0;", "window.DCAMP_AUTHED = 1;");
const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js", "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
].map(file => [file, source(file)]));
const item = {
  kind: "app", slug: "fixture-timer", title: "Fixture espresso timer", summary: "A community timer",
  author: "Fixture member", price: "free", review: "approved", editable: 0, status: "active",
  web_url: "https://example.test/timer",
  images: ["https://example.test/timer-front.svg", "https://example.test/timer-back.svg"],
  discussions: [{ site: "dcamp", id: 12, title: "Timer discussion", replies: 2 }],
};
const kind = { kind: "app", plural: "apps", name: "Apps", description: "Community apps", count: 1 };
const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, offline: true, serviceWorkers: "block" });
  const unexpected = [];
  const errors = [];
  const lists = [];
  const summaries = [];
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
    if (url.origin === origin && url.pathname === apiPath) {
      const { action, ...params } = Object.fromEntries(url.searchParams);
      switch (action) {
        case "bootstrap":
          return route.fulfill({ json: { me: { id: 1, name: "Fixture member" }, projects: [], categories: [], lang: "en" } });
        case "commons_home":
          return route.fulfill({ json: { kinds: [kind], web_url: "https://example.test/commons" } });
        case "commons_list":
          lists.push(params);
          return route.fulfill({ json: { ...kind, total: 1, items: [item], tags: [] } });
        case "commons_item":
          assert.deepEqual(params, { slug: item.slug });
          return route.fulfill({ json: { item, description_html: "<p>Time an espresso shot.</p>" } });
        case "commons_summary":
          summaries.push(params);
          return route.fulfill({ json: {
            cached: true, days: Number(params.days), summary: "<p>Fixture Commons digest</p>",
          } });
        default:
          return route.abort();
      }
    }
    if (url.origin === origin && request.isNavigationRequest() && url.pathname.startsWith(commons)) {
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

  const page = await context.newPage();
  await page.addInitScript({ path: "frontend/dcamp-back-navigation.js" });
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
  await check(page.getByRole("link", { name: "Timer discussion" })).toHaveAttribute("href", "#/message/12");
  await check(page.getByRole("link", { name: "Public page →", exact: true })).toHaveAttribute("href", item.web_url);
  await check(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Go back" }).click();
  await check(search).toHaveValue("espresso timer");
  await check(page.getByRole("link", { name: new RegExp(item.title) })).toBeVisible();
  assert.deepEqual(lists.map(({ q }) => q), ["", "espresso timer", "espresso timer"]);

  await page.goto(origin + commons + "/summary/3");
  await check(page.getByText("Fixture Commons digest")).toBeVisible();
  assert.ok(summaries.some(({ days, peek }) => days === "3" && peek === "1"));
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log("Commons category search, detail return, member permissions, and cached summary passed offline.");
} finally {
  await browser.close();
}

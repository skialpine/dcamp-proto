import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";
import { expect } from "playwright/test";
import { connectAndroidFixture } from "./helpers/android-webview.mjs";
import { launchWindowsFixture } from "./helpers/windows-webview.mjs";

const origin = "https://decentespresso.com";
const searchPath = "/dcamp/search";
const searchEntryPages = [
  { path: "/dcamp/", heading: "Home" },
  { path: "/dcamp/bookmarks", heading: "Bookmarks" },
];
const apiPath = "/support/dcamp/api.adp";
const readAsset = (name) => readFileSync(new URL(`../baseline/spa/${name}`, import.meta.url));
const html = readAsset("index.html").toString().replace(
  "window.DCAMP_AUTHED = 0;",
  "window.DCAMP_AUTHED = 1;",
);
const assets = new Map(
  ["trix.css", "all.min.css", "dcamp.css", "trix.js", "emoji.js",
    "countries.js", "dcamp.js", "agent_tools.js"].map((name) => [name, readAsset(name)]),
);

const author = { id: 1, name: "Fixture Member" };
const otherAuthor = { id: 2, name: "Other Member" };
const general = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const problems = { id: 9, slug: "problems", name: "Problems", kind: "core" };
const projects = [general, problems];
const query = "pressure valve";
const now = Math.floor(Date.now() / 1000);
const year = 365 * 24 * 60 * 60;
const topic = {
  id: 10, project_id: general.id, slug: "pressure-valve", subject: "Pressure valve maintenance",
  author, body: "<p>Maintenance topic body</p>", created_at: now - 1000, lang: "en",
};
const target = {
  id: 12, author: otherAuthor, body: "<p>Target pressure valve reply</p>",
  created_at: now - 500, lang: "en",
};
const sibling = { ...target, id: 11, body: "<p>Adjacent reply</p>" };
const topicLink = `#/message/${topic.id}`;
const topicPath = `/dcamp/${general.slug}/${topic.slug}`;
const staleTopic = `/dcamp/${general.slug}/pressure_valve`;
const hits = [
  {
    id: topic.id, slug: topic.slug, type: "message", title: topic.subject, snippet: "Maintenance topic body",
    author, forum_id: general.id, forum: general.name, created_at: topic.created_at, score: 30,
    link: topicLink,
  },
  {
    type: "comment", title: "Pressure valve reply", snippet: "Target pressure valve reply",
    author: otherAuthor, forum_id: general.id, forum: general.name, created_at: target.created_at, score: 20,
    link: `${topicLink}?c=${target.id}`,
  },
  {
    type: "message", title: "Older pressure valve topic", snippet: "Archived valve discussion",
    author, forum_id: problems.id, forum: problems.name, created_at: now - 1.5 * year, score: 10,
    link: "#/message/20",
  },
];
const titles = hits.map((hit) => hit.title);
const allTypes = "messages,comments,chat,pings,blog,docs";
const searchRequests = [];
const messageRequests = [];
const resolveRequests = [];
let derekStarts = 0;

const android = await connectAndroidFixture();
const native = android ?? await launchWindowsFixture();
const browser = native?.browser ?? await launchOfflineBrowser();
try {
  const page = native?.page ?? await browser.newPage({ serviceWorkers: "block" });
  const frontend = ["dcamp-back-navigation.js", "dcamp-search-history.js"];
  if (!native) await page.addInitScript({
    content: [
      `(() => {
        const schedule = window.setTimeout;
        window.setTimeout = function (callback, delay, ...args) {
          if (delay === 30 && history.state?.dcampPrototypeSearchFilters?.focusedResult &&
              String(callback).includes("input.focus()")) {
            window.runSearchAutofocus = callback;
            return 0;
          }
          return schedule.call(this, callback, delay, ...args);
        };
      })();`,
      readFileSync(new URL("../src-tauri/src/compact-home.js", import.meta.url), "utf8"),
      ...frontend.map(name => readFileSync(new URL(`../frontend/${name}`, import.meta.url), "utf8")),
    ].join("\n"),
  });
  page.setDefaultTimeout(5000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  // Fulfill from the pinned snapshot or fixture data. Abort every other browser request.
  await page.routeWebSocket("**/*", (socket) => socket.close());
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.href === origin + apiPath + "?action=derek_search_start" &&
        request.method() === "POST" && new URLSearchParams(request.postData()).get("q") === query) {
      derekStarts++;
      return route.fulfill({ json: { ok: true, token: "fixture-derek" } });
    }
    if (request.method() !== "GET") return route.abort();
    if (url.origin === origin && url.pathname === apiPath) {
      const { action, ...params } = Object.fromEntries(url.searchParams);
      let data;
      switch (action) {
        case "bootstrap":
          data = { me: author, projects, categories: [], lang: "en", bc_linked: 1,
            home: { info: { first: true } } };
          break;
        case "projects":
          data = { projects };
          break;
        case "search": {
          searchRequests.push(params);
          const types = (params.types || "").split(",");
          const years = Number(params.years);
          data = {
            results: params.q === query ? hits.filter((hit) =>
              types.includes(hit.type === "message" ? "messages" : "comments") &&
              (years === 0 || hit.created_at >= now - years * year)
            ) : [],
            forums: projects,
            people: [author, otherAuthor],
          };
          break;
        }
        case "derek_search_poll":
          if (params.token !== "fixture-derek") return route.abort();
          data = { done: true, html: "<p>Fixture answer about pressure valves</p>" };
          break;
        case "message":
          messageRequests.push(params);
          if (params.id !== String(topic.id)) return route.abort();
          data = { message: topic, comments: [sibling, target], project_name: general.name };
          break;
        case "resolve_msg":
          resolveRequests.push(params);
          return route.fulfill({ json: { ok: false, error: "Fixture topic moved" } });
        case "categories":
          data = { categories: [] };
          break;
        case "bookmarks_list":
          data = { items: [] };
          break;
        case "activity_unread":
        case "dm_unread":
        case "chat_unread":
          data = { unread: 0 };
          break;
        default:
          return route.abort();
      }
      return route.fulfill({ json: { ok: true, ...data } });
    }
    if (url.origin === origin && request.isNavigationRequest() &&
        (url.pathname === searchPath || url.pathname === staleTopic ||
          url.pathname === `${staleTopic}/${target.id}` ||
          searchEntryPages.some(({ path }) => path === url.pathname))) {
      return route.fulfill({ body: html, contentType: "text/html" });
    }
    const file = url.pathname.split("/").at(-1);
    if ([origin, "https://fast.decentespresso.com"].includes(url.origin) && assets.has(file)) {
      return route.fulfill({
        body: assets.get(file),
        contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
      });
    }
    return route.abort();
  });

  await page.goto(origin + searchPath);
  const input = page.locator(".search-input");
  const results = page.locator(".search-hit .hit-title");
  const types = page.locator(".facet-types");
  const age = page.getByRole("slider");
  const facet = (name) => page.locator(".facet-block")
    .filter({ has: page.getByText(name, { exact: true }) });

  await expect(page.locator(".since-lbl")).toHaveText("1 year");
  await input.fill(`  ${query}  `);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(results).toHaveText(titles.slice(0, 2));
  await expect(page).toHaveURL(`${origin}${searchPath}/${encodeURIComponent(query)}`);

  await types.getByRole("checkbox", { name: "Comments", exact: true }).uncheck();
  await expect(results).toHaveText([titles[0]]);
  await expect(types.getByRole("checkbox", { name: "All", exact: true })).not.toBeChecked();
  await types.getByRole("checkbox", { name: "All", exact: true }).check();
  await expect(results).toHaveText(titles.slice(0, 2));

  await age.press("ArrowRight");
  await expect(page.locator(".since-lbl")).toHaveText("2 years");
  await expect(results).toHaveText(titles);
  await age.press("End");
  await expect(page.locator(".since-lbl")).toHaveText("All time");
  await expect(results).toHaveText(titles);
  await types.getByRole("checkbox", { name: "Blog", exact: true }).uncheck();
  await expect(results).toHaveText(titles);

  await facet("Forums").getByRole("checkbox", { name: problems.name }).uncheck();
  await expect(results).toHaveText(titles.slice(0, 2));
  await facet("People").getByRole("checkbox", { name: author.name }).uncheck();
  await expect(results).toHaveText([titles[1]]);
  await facet("People").getByRole("checkbox", { name: "All", exact: true }).check();
  await expect(results).toHaveText(titles.slice(0, 2));
  await page.getByRole("radio", { name: "Newest" }).check();
  await expect(results).toHaveText([titles[1], titles[0]]);

  const filters = [
    { q: query, types: allTypes, years: "1" },
    { q: query, types: "messages,chat,pings,blog,docs", years: "1" },
    { q: query, types: allTypes, years: "1" },
    { q: query, types: allTypes, years: "2" },
    { q: query, types: allTypes, years: "0" },
    { q: query, types: "messages,comments,chat,pings,docs", years: "0" },
  ];
  assert.deepEqual(searchRequests, filters);

  await page.locator(".search-hit").filter({ hasText: titles[0] }).click();
  await expect(page).toHaveURL(origin + topicPath);
  await expect(page.locator(".msg-detail")).toContainText("Maintenance topic body");

  if (android) android.back();
  else await page.goBack();
  await expect(page).toHaveURL(`${origin}${searchPath}/${encodeURIComponent(query)}`);
  await expect(input).toHaveValue(query);
  await expect(page.locator(".since-lbl")).toHaveText("All time");
  await expect(page.getByRole("radio", { name: "Newest" })).toBeChecked();
  await expect(types.getByRole("checkbox", { name: "Blog", exact: true })).not.toBeChecked();
  await expect(facet("Forums").getByRole("checkbox", { name: problems.name })).not.toBeChecked();
  await expect(results).toHaveText([titles[1], titles[0]]);
  assert.deepEqual(searchRequests, [...filters, filters.at(-1)]);

  const keyboardSearch = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.origin === origin && url.pathname === apiPath &&
      url.searchParams.get("action") === "search";
  });
  await input.fill(`  ${query}  `);
  await input.press("Enter");
  await keyboardSearch;
  await expect(results).toHaveText([titles[1], titles[0], titles[2]]);
  assert.deepEqual(searchRequests, [...filters, filters.at(-1), filters.at(-1)]);

  await page.getByRole("button", { name: /Ask Derek/ }).click();
  const answer = page.locator(".derek-body");
  await expect(answer).toHaveText("Fixture answer about pressure valves");

  await page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent = ".search-hit { min-height: 640px; }";
    document.head.appendChild(style);
  });
  const replyResult = page.locator(".search-hit").filter({ hasText: titles[1] });
  await replyResult.evaluate(row => row.scrollIntoView({ block: "start" }));
  const searchScroll = await page.evaluate(() => window.scrollY);
  assert.ok(searchScroll > 0);
  await replyResult.press("Enter");
  await expect(page).toHaveURL(`${origin}${topicPath}/${target.id}`);
  const anchoredReply = page.locator(`#c-${target.id}`);
  await expect(anchoredReply).toContainText("Target pressure valve reply");
  await expect(anchoredReply).toHaveClass(/\bflash\b/);
  await expect(anchoredReply).toBeInViewport();
  await expect(page.locator(`#c-${sibling.id}`)).not.toHaveClass(/\bflash\b/);
  assert.deepEqual(messageRequests, [
    { id: String(topic.id) },
    { id: String(topic.id), c: String(target.id) },
  ]);
  await page.getByRole("button", { name: "Go back" }).click();
  await expect(page).toHaveURL(`${origin}${searchPath}/${encodeURIComponent(query)}`);
  await expect(results).toHaveText([titles[1], titles[0], titles[2]]);
  if (!native) {
    // Replay the hosted SPA's delayed autofocus after the search response.
    await expect(replyResult).toBeFocused();
    await page.evaluate(() => window.runSearchAutofocus());
  }
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(searchScroll);
  await expect(replyResult).toBeFocused();
  await expect(answer).toHaveText("Fixture answer about pressure valves");
  assert.equal(derekStarts, 1);
  assert.deepEqual(searchRequests, [...filters, filters.at(-1), filters.at(-1), filters.at(-1)]);

  for (const stalePath of [staleTopic, `${staleTopic}/${target.id}`]) {
    await page.goto(origin + stalePath);
    await expect(page).toHaveURL(`${origin}${searchPath}/${encodeURIComponent(query)}`);
    await expect(input).toHaveValue(query);
    await expect(page.locator(".since-lbl")).toHaveText("All time");
    await expect(results).toHaveText(titles);
  }
  assert.deepEqual(resolveRequests, Array(2).fill({ project_id: String(general.id), slug: "pressure_valve" }));
  assert.deepEqual(searchRequests.slice(-2), Array(2).fill({ q: query, types: allTypes, years: "0" }));
  assert.equal(messageRequests.length, 2, "Stale links should search rather than opening a different topic");
  if (!native) {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const bounds = await page.evaluate(() => Object.fromEntries(
        [".dcamp-prototype-back", "#me-chip", ".search-go"].map(selector => {
          const { left, right } = document.querySelector(selector).getBoundingClientRect();
          return [selector, { left, right }];
        })));
      for (const [control, { left, right }] of Object.entries(bounds)) {
        assert.ok(left >= 0 && right <= width && right > left,
          `${control} must fit within ${width}px (actual ${left}–${right})`);
      }
      await page.locator("#me-chip").click();
      await expect(page.locator("#me-dropdown")).toBeVisible();
      await page.locator("#me-chip").click();
      await expect(page.locator("#me-dropdown")).toBeHidden();
    }
  }
  for (const { path, heading } of searchEntryPages) {
    await page.goto(origin + path);
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await page.locator("#search-link").click();
    await expect(page).toHaveURL(origin + searchPath);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
  }
  assert.deepEqual(pageErrors, []);

  console.log("Pinned SPA search passed: type and age requests, forum and people facets, and newest sort.");
  console.log("Back restored the query, content types, age, forum facet, and sort with one search request.");
  console.log(`Opened ${topicPath} and ${topicPath}/${target.id}; reply #c-${target.id} was highlighted in the viewport.`);
  console.log("Stale topic and reply links both recovered through an all-time search.");
  console.log("Every browser request was fulfilled locally or blocked.");
} finally {
  if (native) await native.close();
  else await browser.close();
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://fr.decentespresso.com";
const homePath = "/dcamp/";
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

const forums = [
  {
    id: 41, slug: "fixture-denver", name: "Denver Espresso", kind: "region",
    color: "#456789", description: "Espresso owners in Denver",
    suggested: true, reason: "Your city",
  },
  {
    id: 42, slug: "fixture-roaster", name: "Fixture Roasting", kind: "roaster",
    color: "#834567", description: "Coffee from Fixture Roasting",
  },
];
const pages = new Set([homePath, `${homePath}find/region`, `${homePath}find/roaster`,
  ...forums.map(({ slug }) => `${homePath}${slug}/`)]);
const myProjects = new Set();
let rejectLeave = true;
const flags = { show_regions: 1, show_roasters: 1 };
const requests = [];
const writes = [];
const unexpectedWrites = [];
const pageErrors = [];
const fixtures = {
  home_summary_info: { first: true },
  home_summary: {},
  location_get: { located: true, city: "Denver", country_code: "US" },
  messages: { messages: [], total: 0 },
  categories: { categories: [] },
  activity_unread: { unread: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
};

const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });

try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.routeWebSocket("**/*", (socket) => socket.close());
  await context.route("**/*", (route) => {
    const request = route.request();
    const { origin: requestOrigin, pathname, searchParams } = new URL(request.url());
    const method = request.method();
    const action = searchParams.get("action");
    const isApi = requestOrigin === origin && pathname === apiPath;

    if (method !== "GET") {
      const body = Object.fromEntries(new URLSearchParams(request.postData()));
      const forum = forums.find(({ id }) => String(id) === body.id);
      if (isApi && method === "POST" && action === "project_join" &&
          body.action === action && forum && !myProjects.has(forum.id)) {
        writes.push(body);
        myProjects.add(forum.id);
        return route.fulfill({ json: { ok: true } });
      }
      if (isApi && method === "POST" && action === "project_leave" &&
          body.action === action && forum && myProjects.has(forum.id)) {
        writes.push(body);
        if (rejectLeave) {
          rejectLeave = false;
          return route.fulfill({ json: { ok: false, error: "Fixture rejected leave" } });
        }
        myProjects.delete(forum.id);
        return route.fulfill({ json: { ok: true } });
      }
      unexpectedWrites.push({ method, url: request.url(), body });
      return route.abort();
    }
    if (isApi) {
      const projects = forums.filter(({ id }) => myProjects.has(id));
      let data = Object.hasOwn(fixtures, action) ? fixtures[action] : undefined;
      switch (action) {
        case "bootstrap":
          data = {
            me: { id: 1, name: "Fixture Member" },
            projects, categories: [], lang: "en", ...flags,
            home: { info: fixtures.home_summary_info },
          };
          break;
        case "projects":
          data = { projects };
          break;
        case "projects_discover": {
          const kind = searchParams.get("kind");
          requests.push(kind);
          data = { projects: forums.filter((forum) => forum.kind === kind && !myProjects.has(forum.id)) };
          break;
        }
      }
      return data ? route.fulfill({ json: { ok: true, ...data } }) : route.abort();
    }
    if (requestOrigin === origin && request.isNavigationRequest() && pages.has(pathname)) {
      return route.fulfill({ body: html, contentType: "text/html" });
    }
    const file = pathname.split("/").at(-1);
    if ([origin, "https://fast.decentespresso.com"].includes(requestOrigin) && assets.has(file)) {
      return route.fulfill({
        body: assets.get(file),
        contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
      });
    }
    return route.abort();
  });

  const page = await context.newPage();
  const overlay = readFileSync("src-tauri/src/forum-membership.js", "utf8");
  await page.addInitScript({ content: `(() => {
    const dcampForumPage = location.origin === ${JSON.stringify(origin)};
    ${overlay}
  })();` });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const home = origin + homePath;
  const cards = page.locator(".discover-card");
  const empty = page.getByText("Nothing to join here yet.", { exact: true });
  const findLink = (title) => page.locator(".section-find").filter({ hasText: title });
  const homeMember = (name) => page.locator(".opt-card").getByRole("heading", { name, exact: true });

  for (const forum of forums) {
    const title = forum.kind === "region" ? "Find regional forums" : "Find roaster forums";
    const discoveryUrl = `${home}find/${forum.kind}`;
    await page.goto(home);
    await expect(findLink(title)).toBeVisible();
    await expect(homeMember(forum.name)).toHaveCount(0);
    await findLink(title).click();
    await expect(page).toHaveURL(discoveryUrl);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText(forum.name);
    await expect(cards).toContainText(forum.description);
    if (forum.suggested) {
      await expect(page.locator(".find-loc")).toContainText("Denver, US");
      await expect(cards.locator(".sugg-pill")).toHaveText(forum.reason);
    }

    await cards.getByRole("button", { name: "Join", exact: true }).click();
    await expect(empty).toBeVisible();
    await expect(cards).toHaveCount(0);
    await page.reload();
    await expect(empty).toBeVisible();
    await expect(cards).toHaveCount(0);
    await page.goto(home);
    await expect(homeMember(forum.name)).toBeVisible();

    await homeMember(forum.name).click();
    await page.getByRole("button", { name: "Open forum", exact: true }).click();
    await expect(page).toHaveURL(`${home}${forum.slug}/`);
    const leave = page.getByRole("button", { name: "Leave forum", exact: true });
    await expect(leave).toBeEnabled();
    if (rejectLeave) {
      await leave.click();
      await expect(page.getByText("Couldn’t leave this forum. Try again.")).toBeVisible();
      await expect(leave).toBeEnabled();
      assert.equal(myProjects.has(forum.id), true);
    }
    await leave.click();
    await expect(page).toHaveURL(home);
    await expect(page.locator(".find-card").filter({ hasText: title })).toBeVisible();
    await expect(homeMember(forum.name)).toHaveCount(0);
    await findLink(title).click();
    await expect(page).toHaveURL(discoveryUrl);
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText(forum.name);
    await expect(cards.getByRole("button", { name: "Join", exact: true })).toBeVisible();
  }

  for (const enabled of ["region", "roaster"]) {
    flags.show_regions = Number(enabled === "region");
    flags.show_roasters = Number(enabled === "roaster");
    const title = enabled === "region" ? "Find regional forums" : "Find roaster forums";
    const disabled = enabled === "region" ? "roaster" : "region";
    await page.goto(`${home}find/${disabled}`);
    await expect(page).toHaveURL(home);
    await expect(findLink(title)).toBeVisible();
    await expect(page.locator(".section-find")).toHaveCount(1);
    await findLink(title).click();
    await expect(page).toHaveURL(`${home}find/${enabled}`);
    await expect(cards).toHaveCount(1);
  }
  flags.show_regions = 0;
  flags.show_roasters = 0;
  for (const { kind } of forums) {
    await page.goto(`${home}find/${kind}`);
    await expect(page).toHaveURL(home);
    await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
    await expect(page.locator(".section-find")).toHaveCount(0);
  }

  assert.deepEqual(requests, ["region", "region", "region", "roaster", "roaster", "roaster", "region", "roaster"]);
  assert.deepEqual(writes, [
    { action: "project_join", id: "41" },
    { action: "project_leave", id: "41" },
    { action: "project_leave", id: "41" },
    { action: "project_join", id: "42" },
    { action: "project_leave", id: "42" },
  ]);
  assert.deepEqual(unexpectedWrites, []);
  assert.deepEqual(pageErrors, []);
  console.log("FIND-02 passed discovery, join, leave, and retry after a rejected request for regional and roaster forums, plus feature flag gating.");
} finally {
  await browser.close();
}

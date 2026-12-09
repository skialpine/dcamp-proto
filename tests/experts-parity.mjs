import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://decentespresso.com";
const homePath = "/dcamp/";
const adminPath = "/dcamp/adminland";
const expertsPath = adminPath + "/experts";
const searchPath = "/dcamp/search/pressure";
const apiPath = "/support/dcamp/api.adp";
const pages = new Set([homePath, adminPath, expertsPath, searchPath]);
const readAsset = (name) => readFileSync(new URL(`../baseline/spa/${name}`, import.meta.url));
const html = readAsset("index.html").toString().replace(
  "window.DCAMP_AUTHED = 0;",
  "window.DCAMP_AUTHED = 1;",
);
const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
].map((name) => [name, readAsset(name)]));

const viewer = { id: 1, name: "Fixture Viewer" };
const expert = { id: 2, name: "Fixture Expert", email: "expert@example.test", machine: "DE1PRO" };
const candidate = { id: 3, name: "Fixture Candidate", email: "candidate@example.test" };
const merged = { id: 4, name: "Fixture Duplicate", merged_into_id: candidate.id };
const people = [expert, candidate, viewer];
const results = people.map((author) => ({
  type: "comment", title: `Pressure advice from ${author.name}`, author,
  snippet: "Fixture search result", created_at: 1700000000, link: `#/message/${author.id}`,
}));
const reads = {
  projects: { projects: [] },
  categories: { categories: [] },
  adminland_counts: { experts: 1 },
  mod_counts: { pending: 0 },
  home_summary_info: {},
  home_summary: {},
  new_for_you: { items: [], total_topics: 0 },
  ai_provider_get: { provider: "fixture", providers: [{ name: "fixture", label: "Fixture" }] },
  ai_health: {},
  schema_status: { clean: 1 },
  app_settings_get: {},
  activity_unread: { unread: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
  notif_poll: { items: [] },
};

const check = expect.configure({ timeout: 5000 });

async function withFixture({ isAdmin, experts = [expert] }, run) {
  const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
  const unexpectedRequests = [];
  const pageErrors = [];
  const expertReads = [];
  const memberQueries = [];
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    await context.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const action = url.searchParams.get("action");
      const reply = (data) => route.fulfill({ json: { ok: true, ...data } });
      if (request.method() !== "GET") {
        unexpectedRequests.push(`${request.method()} ${action ?? url.pathname}`);
        return route.abort();
      }
      if (url.origin === origin && url.pathname === apiPath) {
        if (action === "bootstrap") {
          return reply({
            me: viewer, is_admin: Number(isAdmin), can_post: Number(!isAdmin),
            bc_linked: 1, lang: "en", projects: [], categories: [],
          });
        }
        if (action === "experts_list") {
          expertReads.push(action);
          if (isAdmin) return reply({ experts });
        }
        if (isAdmin && action === "members") {
          const query = url.searchParams.get("q");
          memberQueries.push(query);
          if (url.searchParams.get("limit") === "25" && query) {
            const members = [expert, candidate, merged].filter((person) =>
              [person.name, person.email].some((value) => value?.toLowerCase().includes(query.toLowerCase())),
            );
            return reply({ members });
          }
        }
        if (action === "search" && url.searchParams.get("q") === "pressure") {
          return reply({ results, people, forums: [], experts: experts.map(({ id }) => id) });
        }
        if (Object.hasOwn(reads, action)) return reply(reads[action]);
        unexpectedRequests.push(`GET ${action ?? url.pathname}`);
        return route.abort();
      }
      if (url.origin === origin && pages.has(url.pathname) && request.isNavigationRequest()) {
        return route.fulfill({ body: html, contentType: "text/html" });
      }
      const file = url.pathname.split("/").at(-1);
      if ([origin, "https://fast.decentespresso.com"].includes(url.origin) &&
          assets.has(file) && ["script", "stylesheet"].includes(request.resourceType())) {
        return route.fulfill({
          body: assets.get(file),
          contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
        });
      }
      return route.abort();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await run(page, { expertReads, memberQueries });
  } finally {
    await browser.close();
  }
  assert.deepEqual(unexpectedRequests, [], "unexpected API reads or write attempts");
  assert.deepEqual(pageErrors, [], "uncaught browser errors");
}

test("WEB-02 Experts: admin navigation, roster and member lookup", async () => {
  await withFixture({ isAdmin: true }, async (page, { expertReads, memberQueries }) => {
    const heading = (name) => page.getByRole("heading", { name, exact: true });
    await page.goto(origin + homePath);
    await check(heading("Home")).toBeVisible();
    await page.getByRole("button", { name: "Your account: Fixture Viewer" }).click();
    await page.getByRole("button", { name: "Adminland", exact: true }).click();
    await check(page).toHaveURL(origin + adminPath);
    await heading("Experts").click();
    await check(page).toHaveURL(origin + expertsPath);
    await check(heading("Experts")).toBeVisible();
    await check(page.getByText("Experts: 1", { exact: true })).toBeVisible();

    const roster = page.locator(".member-list:not(.x-search) .member-row");
    await check(roster).toHaveCount(1);
    for (const value of [expert.name, expert.email, expert.machine]) {
      await check(roster.getByText(value, { exact: true })).toBeVisible();
    }
    const remove = roster.getByRole("button", { name: "Remove", exact: true });
    await check(remove).toBeVisible();
    await check(remove).toBeEnabled();

    const lookup = page.getByPlaceholder("Search members by name or email…");
    const matches = page.locator(".x-search");
    await check(lookup).toBeFocused();
    await check(matches).toBeHidden();
    await lookup.fill("Fixture");
    await check(matches.locator(".member-row")).toHaveCount(2);
    const expertMatch = matches.locator(".member-row").filter({ hasText: expert.name });
    const candidateMatch = matches.locator(".member-row").filter({ hasText: candidate.name });
    await check(expertMatch.getByText("Expert", { exact: true })).toBeVisible();
    await check(expertMatch.getByRole("button", { name: "Add", exact: true })).toHaveCount(0);
    const add = candidateMatch.getByRole("button", { name: "Add", exact: true });
    await check(add).toBeVisible();
    await check(add).toBeEnabled();
    await check(matches.getByText(merged.name, { exact: true })).toHaveCount(0);

    await lookup.fill(candidate.email);
    await check(matches.locator(".member-row")).toHaveCount(1);
    await check(candidateMatch).toBeVisible();
    await lookup.fill("missing@example.test");
    await check(matches.getByText("No members match.", { exact: true })).toBeVisible();
    await lookup.clear();
    await check(matches).toBeHidden();
    assert.deepEqual(memberQueries, ["Fixture", candidate.email, "missing@example.test"]);

    await page.locator("#crumbs").getByRole("link", { name: "Adminland" }).click();
    await check(heading("Adminland")).toBeVisible();
    await page.goto(origin + expertsPath);
    await check(heading("Experts")).toBeVisible();
    await check(page.getByText("Experts: 1", { exact: true })).toBeVisible();
    assert.equal(expertReads.length, 2);
  });
});

test("WEB-02 Experts: direct link shows an empty roster to an eligible admin", async () => {
  await withFixture({ isAdmin: true, experts: [] }, async (page) => {
    await page.goto(origin + expertsPath);
    await check(page.getByRole("heading", { name: "Experts", exact: true })).toBeVisible();
    await check(page.getByText("Experts: 0", { exact: true })).toBeVisible();
    await check(page.getByText("No experts yet.", { exact: true })).toBeVisible();
    await check(page.getByRole("button", { name: "Remove", exact: true })).toHaveCount(0);
  });
});

test("WEB-02 Experts: members can filter search and cannot open the admin screen", async () => {
  await withFixture({ isAdmin: false }, async (page, { expertReads, memberQueries }) => {
    const accountMenu = page.locator("#me-dropdown");
    const adminEntry = accountMenu.getByRole("button", {
      name: "Adminland", exact: true, includeHidden: true,
    });
    for (const path of [expertsPath, adminPath]) {
      await page.goto(origin + path);
      await check(page).toHaveURL(origin + homePath);
      await check(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: "Your account: Fixture Viewer" }).click();
    await check(accountMenu).toBeVisible();
    await check(adminEntry).toHaveCount(0);
    assert.deepEqual(expertReads, []);
    assert.deepEqual(memberQueries, []);

    await page.goto(origin + searchPath);
    const filter = page.getByRole("checkbox", { name: "Experts only", exact: true });
    const hits = page.locator(".search-hit .hit-title");
    await check(filter).not.toBeChecked();
    await check(hits).toHaveText(results.map(({ title }) => title));
    await filter.check();
    await check(hits).toHaveText([results[0].title, results[2].title]);
    await filter.uncheck();
    await check(hits).toHaveText(results.map(({ title }) => title));
  });
});

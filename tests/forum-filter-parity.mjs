import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { connectAndroidFixture } from "./helpers/android-webview.mjs";

const origin = "https://decentespresso.com";
const boardPath = "/dcamp/problems/";
const solvedPath = `${boardPath}fixture-seal-issue`;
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

const member = { id: 1, name: "Fixture Member" };
const neighbor = { id: 2, name: "Fixture Neighbor" };
const board = { id: 9, slug: "problems", name: "Problems", kind: "core" };
const createdAt = Math.floor(Date.now() / 1000);
const messages = [
  { id: 11, subject: "Canadian pressure issue", author: member, country: "CA", comment_count: 12, status: "unsolved" },
  { id: 12, subject: "Australian temperature issue", author: neighbor, country: "AU", comment_count: 10, status: "unsolved", commented: true },
  { id: 13, subject: "French flow issue", author: neighbor, country: "FR", comment_count: 11, status: "unsolved", mentioned: true },
  { id: 14, subject: "Canadian display issue", author: member, country: "CA", comment_count: 2, status: "unsolved" },
  { id: 15, subject: "Canadian seal issue", author: member, country: "CA", comment_count: 14, status: "solved" },
].map((message) => ({ ...message, project_id: board.id, created_at: createdAt, lang: "en" }));

const solvedTopic = { ...messages[4], slug: "fixture-seal-issue", body: "<p>Fixture seal topic body</p>" };

const comments = [
  { id: 51, created_at: createdAt - 120, body: "<p>Read before the last visit.</p>".repeat(30) },
  { id: 52, created_at: createdAt - 30, body: "<p>First unread reply.</p>".repeat(30) },
  { id: 53, created_at: createdAt - 10, body: "<p>Newest unread reply.</p>" },
].map((comment) => ({ ...comment, author: neighbor, author_country: "CA", lang: "en" }));

const fixtures = {
  msg_link: { id: solvedTopic.id, project_id: board.id, slug: solvedTopic.slug, board_slug: board.slug },
  message: { message: solvedTopic, comments, last_visit: createdAt - 60, project_name: board.name },
  bootstrap: { me: member, projects: [board], categories: [], lang: "en", bc_linked: 1 },
  categories: { categories: [] },
  activity_unread: { unread: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
};

const boardRequests = [];
const filterWrites = [];
const unexpectedWrites = [];
const pageErrors = [];
const savedFilters = new Map();
const savedId = "71";
const savedName = "Popular in Canada and Australia";
const android = await connectAndroidFixture();
const browser = android?.browser ?? await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });

let androidOpenedBoard = false;

async function openBoard() {
  if (android) {
    await android.page.evaluate(() => localStorage.removeItem("dcamp_forum_filter"));
    if (androidOpenedBoard) {
      await android.page.goto(origin + boardPath);
      return android.page;
    }
    androidOpenedBoard = true;
  }
  const context = android?.page.context() ?? await browser.newContext({ serviceWorkers: "block" });
  const routes = android?.page ?? context;
  if (!android) await context.addInitScript({
    content: readFileSync(new URL("../frontend/dcamp-back-navigation.js", import.meta.url), "utf8"),
  });
  await routes.routeWebSocket("**/*", (socket) => socket.close());
  // Every response is local. Only the two preset mutations can modify the in-memory fixture.
  await routes.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const action = url.searchParams.get("action");
    const isApi = url.origin === origin && url.pathname === apiPath;

    if (method !== "GET") {
      if (isApi && method === "POST" && ["filter_save", "filter_delete"].includes(action)) {
        const body = Object.fromEntries(new URLSearchParams(request.postData()));
        filterWrites.push(body);
        if (action === "filter_save") {
          savedFilters.set(savedId, { id: savedId, name: body.name, spec: body.spec });
        } else {
          savedFilters.delete(body.id);
        }
        return route.fulfill({ json: { ok: true } });
      }
      unexpectedWrites.push(`${method} ${url.pathname} ${action || ""}`.trim());
      return route.abort();
    }
    if (isApi) {
      let data = Object.hasOwn(fixtures, action) ? fixtures[action] : undefined;
      if (action === "messages") {
        const { action: _, ...params } = Object.fromEntries(url.searchParams);
        boardRequests.push(params);
        const countries = (params.countries || "").split(",");
        const matching = messages.filter((message) =>
          String(message.project_id) === params.project_id &&
          (params.status === "all" || message.status === params.status) &&
          (params.popular !== "1" || message.comment_count >= 10) &&
          (!params.mine || {
            posted: message.author.id === member.id,
            commented: message.commented,
            mentioned: message.mentioned,
          }[params.mine]) &&
          (!params.countries || countries.includes(message.country))
        );
        const offset = Number(params.offset);
        data = {
          messages: matching.slice(offset, offset + Number(params.limit)),
          total: matching.length,
          last_visit: 0,
        };
      }
      if (action === "filters_list") data = { filters: [...savedFilters.values()] };
      if (data) return route.fulfill({ json: { ok: true, ...data } });
      return route.abort();
    }
    if (url.origin === origin && url.pathname === boardPath && request.isNavigationRequest()) {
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

  const page = android?.page ?? await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(origin + boardPath);
  return page;
}

const unfiltered = {
  project_id: String(board.id), offset: "0", limit: "30", status: "unsolved",
  popular: "0", mine: "", countries: "",
};
const popular = { popular: "1" };
const combined = { ...popular, countries: "CA,AU" };
const expectedRequests = [];

async function expectBoard(page, ids, ...filters) {
  expectedRequests.push(...(filters.length ? filters : [{}]).map((params) => ({ ...unfiltered, ...params })));
  await expect.poll(() => boardRequests.length).toBe(expectedRequests.length);
  assert.deepEqual(boardRequests, expectedRequests);
  await expect(page.locator(".msg-list .msg-row h3")).toHaveText(
    ids.map((id) => messages.find((message) => message.id === id).subject),
  );
}

const popup = (page) => page.locator(".filter-pop");
const openFilter = (page) => page.getByRole("button", { name: "Filter", exact: true }).click();
const editFilter = (page) => page.getByTitle("Edit filter").click();
const filterSwitch = (page) => popup(page).getByRole("switch");
const preset = (page) => popup(page).getByRole("button", { name: savedName, exact: true });
const allUnsolved = [11, 12, 13, 14];
const combinedResults = [11, 12];

try {
  const page = await openBoard();
  await expect(page.getByRole("heading", { name: board.name, exact: true })).toBeVisible();
  await expectBoard(page, allUnsolved);
  await openFilter(page);
  await expect(filterSwitch(page)).toBeDisabled();
  await expect(filterSwitch(page)).toHaveAttribute("aria-checked", "false");

  for (const [label, results, filters] of [
    ["I posted", [11, 14], { mine: "posted" }],
    ["I commented", [12], { mine: "commented" }],
    ["I'm mentioned", [13], { mine: "mentioned" }],
    ["Popular", [11, 12, 13], popular],
  ]) {
    const option = popup(page).getByRole("button", { name: label, exact: true });
    await option.click();
    await expectBoard(page, results, filters);
    await expect(option).toHaveClass(/\bactive\b/);
    await expect(popup(page).locator(".fp-opt.active")).toHaveCount(1);
    await expect(filterSwitch(page)).toHaveAttribute("aria-checked", "true");
  }

  const countrySearch = popup(page).getByPlaceholder("Search countries…");
  const canada = popup(page).getByRole("checkbox", { name: "Canada", exact: true });
  const australia = popup(page).getByRole("checkbox", { name: "Australia", exact: true });
  await countrySearch.fill(" ca ");
  await expect(canada).toBeVisible();
  await expect(australia).toHaveCount(0);
  await canada.check();
  await expectBoard(page, [11], { ...popular, countries: "CA" });

  await countrySearch.fill("australia");
  await expect(canada).toBeChecked();
  await australia.check();
  await expectBoard(page, combinedResults, combined);
  await expect(popup(page).locator(".fp-ccsel")).toHaveText("Countries: Canada, Australia");
  await expect(page.locator(".filter-ctl .tf-lbl")).toHaveText("Popular · Canada, Australia");

  await popup(page).getByPlaceholder("Name this filter…").fill(`  ${savedName}  `);
  await popup(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(preset(page)).toBeVisible();

  await filterSwitch(page).click();
  await expectBoard(page, allUnsolved);
  await expect(filterSwitch(page)).toHaveAttribute("aria-checked", "false");
  await expect(canada).toBeChecked();
  await expect(australia).toBeChecked();

  // The browser-local selection survives a reload even when suspended.
  await page.reload();
  await expectBoard(page, allUnsolved);
  await expect(page.locator(".filter-ctl .tf-lbl")).toHaveText("Popular · Canada, Australia");
  await editFilter(page);
  await expect(filterSwitch(page)).toBeEnabled();
  await expect(filterSwitch(page)).toHaveAttribute("aria-checked", "false");
  await expect(canada).toBeChecked();
  await expect(australia).toBeChecked();
  await expect(preset(page)).toBeVisible();

  await filterSwitch(page).click();
  await expectBoard(page, combinedResults, combined);
  await page.reload();
  await expectBoard(page, combinedResults, combined);
  await page.getByRole("tab", { name: "Solved", exact: true }).click();
  const solved = { ...combined, status: "solved" };
  await expectBoard(page, [15], solved);

  await page.getByRole("link", { name: /Canadian seal issue/ }).click();
  await expect(page).toHaveURL(origin + solvedPath);
  await expect(page.locator(".msg-detail").getByRole("heading", { name: solvedTopic.subject })).toBeVisible();
  await expect(page.locator(".comments-h")).toHaveText("Comments: 3");
  const unread = page.locator("#since-last-visit");
  await expect(unread).toHaveText("Since your last visit");
  await expect(page.locator("#since-last-visit + .comment")).toHaveAttribute("id", "c-52");
  await expect(unread).toBeInViewport();
  await expect(page.locator("#c-53")).not.toBeInViewport();

  if (android) android.back();
  else await page.evaluate(() => history.back());
  await expect(page).toHaveURL(origin + boardPath);
  // The overlay reselects Solved once the pinned SPA has rendered its default view.
  await expectBoard(page, [15], combined, solved);
  await expect(page.getByRole("tab", { name: "Solved", exact: true })).toHaveClass(/\bactive\b/);
  await expect(page.locator(".filter-ctl .tf-lbl")).toHaveText("Popular · Canada, Australia");

  await editFilter(page);
  await popup(page).getByRole("button", { name: "Clear filter", exact: true }).click();
  await expectBoard(page, [15], { status: "solved" });
  await expect(popup(page)).toHaveCount(0);
  await page.reload();
  await expectBoard(page, allUnsolved);
  await expect(page.getByRole("button", { name: "Filter", exact: true })).toBeVisible();

  // A new browser context has no local selection and shares the fixture account's presets.
  const freshPage = await openBoard();
  await expectBoard(freshPage, allUnsolved);
  await openFilter(freshPage);
  await expect(filterSwitch(freshPage)).toBeDisabled();
  await preset(freshPage).click();
  await expectBoard(freshPage, combinedResults, combined);
  await expect(popup(freshPage)).toHaveCount(0);

  await editFilter(freshPage);
  await expect(preset(freshPage)).toBeVisible();
  await popup(freshPage).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(preset(freshPage)).toHaveCount(0);
  await expect(freshPage.locator(".msg-list .msg-row")).toHaveCount(combinedResults.length);

  const finalPage = await openBoard();
  await expectBoard(finalPage, allUnsolved);
  const listResponse = finalPage.waitForResponse((response) =>
    new URL(response.url()).searchParams.get("action") === "filters_list",
  );
  await openFilter(finalPage);
  assert.deepEqual(await (await listResponse).json(), { ok: true, filters: [] });
  await expect(preset(finalPage)).toHaveCount(0);

  assert.deepEqual(filterWrites, [
    { action: "filter_save", name: savedName, spec: JSON.stringify({ view: "popular", countries: ["CA", "AU"] }) },
    { action: "filter_delete", id: savedId },
  ]);
  assert.deepEqual(unexpectedWrites, []);
  assert.deepEqual(pageErrors, []);
  console.log("Pinned SPA forum filters passed involvement, countries, first unread landing, status composition, browser Back, reload persistence, and preset save, apply, and delete.");
} finally {
  if (android) await android.close();
  else await browser.close();
}

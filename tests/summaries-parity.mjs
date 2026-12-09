import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://decentespresso.com";
const summariesPath = "/dcamp/summaries";
const apiPath = "/support/dcamp/api.adp";
const readAsset = (name) => readFileSync(new URL(`../baseline/spa/${name}`, import.meta.url));
const html = readAsset("index.html").toString().replace(
  "window.DCAMP_AUTHED = 0;",
  "window.DCAMP_AUTHED = 1;",
);
const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
].map((name) => [name, readAsset(name)]));

const projects = [
  { id: 9, slug: "problems", name: "Problems", kind: "core" },
  { id: 8, slug: "general-forum", name: "General Forum", kind: "core" },
];
const reads = {
  bootstrap: { me: { id: 1, name: "Fixture Member" }, projects, categories: [], lang: "en", bc_linked: 1 },
  projects: { projects },
  categories: { categories: [] },
  activity_unread: { unread: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
  notif_poll: { items: [] },
};
const periods = { day: "Daily", week: "Weekly", month: "Monthly" };
const check = expect.configure({ timeout: 5000 });

test("META-01: summary windows and account preferences", async () => {
  let preferences = {};
  const saves = [];
  const jobs = new Map();
  const polls = [];
  const unexpectedWrites = [];
  const unexpectedReads = [];
  const pageErrors = [];
  const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });

  async function openSummaries() {
    const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const action = url.searchParams.get("action");
      const isApi = url.origin === origin && url.pathname === apiPath;
      const reply = (data) => route.fulfill({ json: { ok: true, ...data } });
      // Deny every request that cannot be served by the fixture or pinned assets.
      if (request.method() !== "GET") {
        const body = new URLSearchParams(request.postData());
        const period = body.get("period");
        const sources = body.get("sources");
        if (isApi && request.method() === "POST" && body.get("action") === action &&
            Object.hasOwn(periods, period) && sources !== null) {
          if (action === "summary_prefs_save" && body.size === 4 &&
              ["0", "1"].includes(body.get("email_enabled"))) {
            preferences = { period, sources, email_enabled: Number(body.get("email_enabled")) };
            saves.push(preferences);
            return reply({});
          }
          if (action === "summary_stream_start" && body.size === 3 && sources) {
            const token = `fixture-${jobs.size + 1}`;
            jobs.set(token, { period, sources });
            return reply({ token });
          }
        }
        unexpectedWrites.push(`${request.method()} ${url.pathname} ${action ?? ""}`);
        return route.abort();
      }
      if (isApi) {
        if (action === "summary_prefs_get") return reply(preferences);
        if (action === "summary_stream_poll") {
          const token = url.searchParams.get("token");
          const job = jobs.get(token);
          if (!job) {
            unexpectedReads.push(`summary_stream_poll token=${token}`);
            return route.abort();
          }
          polls.push(token);
          return reply({
            done: 1,
            summary: `<p>Fixture recap for ${job.period} (${job.sources})</p>`,
            mine: "<p>Fixture mention</p>",
          });
        }
        if (Object.hasOwn(reads, action)) return reply(reads[action]);
        unexpectedReads.push(action ?? url.pathname);
        return route.abort();
      }
      if (url.origin === origin && url.pathname === summariesPath && request.isNavigationRequest()) {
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
    await page.goto(origin + summariesPath);
    await check(page.getByRole("heading", { name: "Summaries by email" })).toBeVisible();
    return page;
  }

  try {
    const page = await openSummaries();
    const panel = page.locator(".sum-panel");
    const status = panel.locator(".sum-sub-status");
    const output = panel.locator(".summary-out");
    const summarize = panel.getByRole("button", { name: "Summarize", exact: true });
    const activePeriod = panel.locator(".period-btns button.primary");
    const checkbox = (name) => panel.getByRole("checkbox", { name });
    const email = "Send this regularly by email";

    await check(status).toContainText("You're not subscribed");
    await check(activePeriod).toHaveText("Weekly");
    await check(checkbox("General Forum")).toBeChecked();
    await check(checkbox("Problems")).not.toBeChecked();
    await check(checkbox("Chat Room")).not.toBeChecked();
    await check(checkbox(email)).not.toBeChecked();

    const expectedJobs = [];
    for (const [period, label, sources] of [
      ["week", "Weekly", "8"],
      ["day", "Daily", "8"],
      ["month", "Monthly", "8,chat"],
    ]) {
      if (period === "month") {
        await checkbox("Chat Room").check();
        await check(output).toBeEmpty();
        await check.poll(() => preferences).toEqual({ period: "day", sources, email_enabled: 0 });
      }
      if (period !== "week") {
        await panel.getByRole("button", { name: label }).click();
        await check(output).toBeEmpty();
        await check.poll(() => preferences).toEqual({ period, sources, email_enabled: 0 });
      }
      await check(activePeriod).toHaveText(label);
      await summarize.click();
      await check(output.getByText(`${label} Summary of dcamp`, { exact: true })).toBeVisible();
      await check(output.getByText(`Fixture recap for ${period} (${sources})`)).toBeVisible();
      await check(output.getByText("Fixture mention", { exact: true })).toBeVisible();
      expectedJobs.push({ period, sources });
    }
    assert.deepEqual([...jobs.values()], expectedJobs);
    assert.deepEqual(polls, [...jobs.keys()]);

    await checkbox(email).check();
    await check(status).toContainText("Monthly · General Forum, Chat Room");
    await check.poll(() => preferences).toEqual({ period: "month", sources: "8,chat", email_enabled: 1 });
    await page.context().close();

    // A fresh context has no browser storage from the first session.
    const reopened = await openSummaries();
    const restored = reopened.locator(".sum-panel");
    const restoredStatus = restored.locator(".sum-sub-status");
    await check(restoredStatus).toContainText("You're subscribed to email summaries.");
    await check(restoredStatus).toContainText("Monthly · General Forum, Chat Room");
    await check(restored.locator(".period-btns button.primary")).toHaveText("Monthly");
    await check(restored.getByRole("checkbox", { name: "General Forum" })).toBeChecked();
    await check(restored.getByRole("checkbox", { name: "Chat Room" })).toBeChecked();
    await check(restored.getByRole("checkbox", { name: "Problems" })).not.toBeChecked();
    await check(restored.getByRole("checkbox", { name: email })).toBeChecked();

    await restored.getByRole("checkbox", { name: email }).uncheck();
    await check.poll(() => preferences).toEqual({ period: "month", sources: "8,chat", email_enabled: 0 });
    await reopened.reload();
    await check(restoredStatus).toContainText("You're not subscribed");
    await check(restored.getByRole("checkbox", { name: email })).not.toBeChecked();
    await check(restored.locator(".period-btns button.primary")).toHaveText("Monthly");
    await check(restored.getByRole("checkbox", { name: "Chat Room" })).toBeChecked();

    assert.deepEqual(saves, [
      { period: "day", sources: "8", email_enabled: 0 },
      { period: "day", sources: "8,chat", email_enabled: 0 },
      { period: "month", sources: "8,chat", email_enabled: 0 },
      { period: "month", sources: "8,chat", email_enabled: 1 },
      { period: "month", sources: "8,chat", email_enabled: 0 },
    ]);
  } finally {
    await browser.close();
  }
  assert.deepEqual(unexpectedReads, [], "unexpected API reads");
  assert.deepEqual(unexpectedWrites, [], "unexpected write attempts");
  assert.deepEqual(pageErrors, [], "uncaught browser errors");
});

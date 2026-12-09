import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://decentespresso.com";
const homePath = "/dcamp/";
const adminPath = "/dcamp/adminland";
const noticesPath = adminPath + "/bc-notices";
const apiPath = "/support/dcamp/api.adp";
const readAsset = (file) => readFileSync(new URL(`../baseline/spa/${file}`, import.meta.url));
const html = readAsset("index.html").toString().replace("window.DCAMP_AUTHED = 0;", "window.DCAMP_AUTHED = 1;");
const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
].map((file) => [file, readAsset(file)]));

const notice = "Read the full thread at {url}.";
const message = {
  id: 123456,
  subject: "Fixture Basecamp thread",
  board: "General Forum",
  status: "missing",
  bc_url: "https://3.basecamp.com/1/buckets/2/messages/123456",
  dcamp_url: origin + "/dcamp/general-forum/fixture-thread",
  current: "<p>Original fixture message</p>",
  new: "<p>Proposed fixture notice</p><p>Original fixture message</p>",
};
const refused = {
  id: 123457,
  subject: "Fixture unmatched message",
  bc_url: "https://3.basecamp.com/1/buckets/2/messages/123457",
};
const reads = {
  projects: { projects: [] },
  categories: { categories: [] },
  mod_counts: { pending: 0 },
  home_summary_info: {},
  home_summary: {},
  new_for_you: { items: [] },
  activity_unread: { unread: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
  notif_poll: { items: [] },
};
const check = expect.configure({ timeout: 5000 });

test("WEB-02: Basecamp notices routing, admin permissions, preview and per-message apply", async () => {
  const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });

  async function withSession(isAdmin, verify) {
    const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
    const noticeRequests = [];
    const writes = [];
    const unexpectedRequests = [];
    const pageErrors = [];
    try {
      await context.routeWebSocket("**/*", (socket) => socket.close());
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const method = request.method();
        const action = url.searchParams.get("action");
        const reject = () => {
          unexpectedRequests.push(`${method} ${action ?? url.pathname}`);
          return route.abort();
        };
        const reply = (data = {}) => route.fulfill({ json: { ok: true, ...data } });

        if (url.origin === origin && url.pathname === apiPath) {
          if (action?.startsWith("bc_notice") || action?.startsWith("bc_annotate")) {
            noticeRequests.push(action);
            if (!isAdmin) return reject();
          }
          if (method === "GET") {
            if (action === "bootstrap") {
              return reply({
                me: { id: 1, name: "Fixture Member" }, projects: [], categories: [],
                lang: "en", is_admin: Number(isAdmin), can_post: 1, bc_linked: 1,
              });
            }
            if (Object.hasOwn(reads, action)) return reply(reads[action]);
            if (isAdmin && ["adminland_counts", "ai_provider_get", "ai_health", "schema_status", "app_settings_get"].includes(action)) {
              return reply();
            }
            if (isAdmin && action === "bc_notice_get") return reply({ template: "" });
            if (isAdmin && action === "bc_notice_auto_get") {
              return reply({ enabled: false, live: false, log: [
                { at: 1796600000, status: "updated", subject: "Fixture automatic notice" },
              ] });
            }
            if (isAdmin && action === "bc_annotate") {
              const { template, ...filters } = Object.fromEntries(url.searchParams);
              assert.deepEqual(filters, { action, days: "30", mode: "missing", apply: "0", max: "5", close: "0", older: "0" });
              assert.ok(template?.includes(notice));
              return reply({ scanned: 2, count: 1, errors: 0, nolink: 1, reached_end: true, messages: [message, refused] });
            }
          }
          // Only the deliberate per-message confirmation may write.
          if (isAdmin && method === "POST" && action === "bc_annotate_one") {
            const { template, ...fields } = Object.fromEntries(new URLSearchParams(request.postData()));
            assert.deepEqual(fields, { action, id: String(message.id), mode: "missing", close: "0" });
            assert.ok(template?.includes(notice));
            writes.push(fields);
            return reply();
          }
          return reject();
        }
        if (method !== "GET") return reject();
        if (url.origin === origin && request.isNavigationRequest() &&
            [homePath, adminPath, noticesPath].includes(url.pathname)) {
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
      await verify(page, noticeRequests, writes);
      assert.deepEqual(unexpectedRequests, []);
      assert.deepEqual(pageErrors, []);
    } finally {
      await context.close();
    }
  }

  try {
    await withSession(true, async (page, noticeRequests, writes) => {
      const heading = page.getByRole("heading", { name: "Basecamp notices", exact: true, level: 1 });
      await page.goto(origin + homePath);
      await page.getByRole("heading", { name: "Home", exact: true }).waitFor();
      await page.locator("#me-chip").click();
      await page.getByRole("button", { name: "Adminland", exact: true }).click();
      await check(page).toHaveURL(origin + adminPath);
      await page.getByRole("heading", { name: "Basecamp notices", exact: true, level: 3 }).click();
      await check(page).toHaveURL(origin + noticesPath);
      await check(heading).toBeVisible();

      await page.goto(origin + noticesPath);
      await check(heading).toBeVisible();
      await check(page.getByText("Recent automatic notices", { exact: true })).toBeVisible();
      await check(page.getByText(/updated · Fixture automatic notice/)).toBeVisible();
      await check(page.getByText(/automatic notices only run on the live server/)).toBeVisible();
      await check(page.getByRole("checkbox", { name: /Automatically add the notice/ })).not.toBeChecked();
      const editor = page.locator("trix-editor");
      await editor.fill(notice);
      await check(editor).toHaveText(notice);
      await check(page.getByRole("radio", { name: /Only add a notice/ })).toBeChecked();
      await check(page.getByRole("checkbox", { name: /Also close comments/ })).not.toBeChecked();
      const [days, older, max, safety] = await page.locator(".bcn-grid").getByRole("combobox").all();
      await check(days).toHaveValue("30");
      await check(older).toHaveValue("0");
      await check(max).toHaveValue("1");
      await check(safety).toHaveValue("confirm");
      await max.selectOption("5");

      await page.getByRole("button", { name: "Preview (dry run)", exact: true }).click();
      await check(page.getByText("Dry run — nothing changed", { exact: true })).toBeVisible();
      const matchedCard = page.locator(".bcn-card").filter({ hasText: message.subject });
      const refusedCard = page.locator(".bcn-card").filter({ hasText: refused.subject });
      await check(matchedCard.getByText(message.board, { exact: true })).toBeVisible();
      await check(matchedCard.getByRole("link", { name: "Open in Basecamp" })).toHaveAttribute("href", message.bc_url);
      await check(matchedCard.getByRole("link", { name: "dcamp thread" })).toHaveAttribute("href", message.dcamp_url);
      await check(matchedCard.locator(".bcn-prev").first()).toHaveText("Original fixture message");
      await check(matchedCard.locator(".bcn-prev.after")).toContainText("Proposed fixture notice");
      const apply = page.getByRole("button", { name: "Apply this", exact: true });
      await check(apply).toHaveCount(0);
      assert.deepEqual(writes, []);

      await page.getByRole("button", { name: "Run", exact: true }).click();
      await check(apply).toHaveCount(1);
      await check(refusedCard.getByText(/No dcamp thread matches/)).toBeVisible();
      await check(refusedCard.getByRole("button")).toHaveCount(0);
      assert.deepEqual(writes, []);

      await matchedCard.getByRole("button", { name: "Apply this", exact: true }).click();
      await check(matchedCard.getByText("updated ✓", { exact: true })).toBeVisible();
      assert.equal(writes.length, 1);
      assert.equal(noticeRequests.filter((action) => action === "bc_annotate").length, 2);
    });

    await withSession(false, async (page, noticeRequests, writes) => {
      for (const path of [adminPath, noticesPath]) {
        await page.goto(origin + path);
        await check(page).toHaveURL(origin + homePath);
        await check(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
        await page.locator("#me-chip").click();
        await check(page.getByRole("button", { name: "My settings", exact: true })).toBeVisible();
        await check(page.getByRole("button", { name: "Adminland", exact: true, includeHidden: true })).toHaveCount(0);
        await check(page.getByRole("heading", { name: "Basecamp notices", exact: true })).toHaveCount(0);
      }
      assert.deepEqual(noticeRequests, []);
      assert.deepEqual(writes, []);
    });
  } finally {
    await browser.close();
  }
});

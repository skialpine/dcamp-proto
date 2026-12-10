import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://fr.decentespresso.com";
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

const member = { id: 1, name: "Fixture Member" };
const peer = { id: 2, name: "Fixture Peer" };
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const now = Math.floor(Date.now() / 1000);
const topic = {
  id: 10, project_id: forum.id, slug: "fixture-topic", subject: "Fixture topic",
  author: member, body: "<p>Fixture topic body</p>", created_at: now, lang: "en",
};
const topicPath = `/dcamp/${forum.slug}/${topic.slug}`;
const topicRoute = `#/message/${topic.id}`;
const items = [
  { kind: "mention", ids: "31,32", subject: topic.subject, preview: "Fixture mention preview", more: 1 },
  { kind: "comment_followed", ids: "33", subject: "Fixture followed reply" },
  { kind: "boostsum", subject: "Fixture reaction roundup" },
  { kind: "comment_own", ids: "34", subject: "Fixture earlier reply", read: 1 },
].map((item, index) => ({
  actor: peer, created_at: now - index * 60, route: topicRoute, read: 0, ...item,
}));

const groups = [
  {
    type: "comment", subject: topic.subject, route: `${topicRoute}?c=21`,
    snippet: "Fixture comment excerpt", last_at: now, count: 2, new: 1,
    reactors: [
      { person: peer, content: "👍", created_at: now, new: 1 },
      { person: { id: 3, name: "Fixture Reader" }, content: "Well said", created_at: now - 60 },
    ],
  },
  {
    type: "message", subject: topic.subject, route: topicRoute, last_at: now - 120, count: 1,
    reactors: [{ person: peer, content: "🎉", created_at: now - 120 }],
  },
];
const reads = {
  bootstrap: { me: member, projects: [forum], categories: [], lang: "en", bc_linked: 1 },
  projects: { projects: [forum] },
  categories: { categories: [] },
  home_summary_info: { hours: 24 },
  new_for_you: { items: [], total_topics: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
  notif_poll: { items: [] },
  msg_link: { project_id: forum.id, slug: topic.slug, board_slug: forum.slug },
};
const unread = () => items.filter((item) => !item.read).length;
const writes = [];
const unexpectedWrites = [];
const pageErrors = [];
const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.routeWebSocket("**/*", (socket) => socket.close());
  // Fulfill known requests from disk or memory and abort everything else.
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const action = url.searchParams.get("action");
    const isApi = url.origin === origin && url.pathname === apiPath;
    if (request.method() !== "GET") {
      const body = new URLSearchParams(request.postData());
      const ids = body.get("ids");
      const boosts = body.get("boosts");
      const validRead = boosts === "1" ? ids === "" : boosts === null && ["", "31,32"].includes(ids);
      if (!isApi || request.method() !== "POST" || action !== "activity_read" ||
          body.get("action") !== action || body.size !== (boosts === null ? 2 : 3) || !validRead) {
        unexpectedWrites.push(`${request.method()} ${url.pathname} ${action ?? ""}`);
        return route.abort();
      }
      writes.push({ ids, boosts });
      for (const item of items) {
        if (boosts === "1" ? item.kind === "boostsum" : ids === "" || item.ids === ids) {
          item.read = 1;
        }
      }
      return route.fulfill({ json: { ok: true } });
    }
    if (isApi) {
      let data;
      if (action === "activity_unread") data = { unread: unread() };
      else if (action === "activity_feed") {
        const ordered = [...items].sort((a, b) => a.read - b.read);
        data = { items: ordered.slice(0, Number(url.searchParams.get("limit"))), unread: unread() };
      } else if (action === "reactions_feed") {
        data = { groups: items.find((item) => item.kind === "boostsum").read
          ? groups.map((group) => ({
            ...group, new: 0, reactors: group.reactors.map((reactor) => ({ ...reactor, new: 0 })),
          }))
          : groups };
      } else if (action === "message" && url.searchParams.get("id") === String(topic.id)) {
        data = { message: topic, comments: [], project_name: forum.name };
      } else if (Object.hasOwn(reads, action)) data = reads[action];
      if (data) return route.fulfill({ json: { ok: true, ...data } });
      return route.abort();
    }
    if (url.origin === origin && request.isNavigationRequest() &&
        ["/dcamp/", "/dcamp/activity", "/dcamp/reactions", topicPath].includes(url.pathname)) {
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
  const overlay = readFileSync("src-tauri/src/activity-mention-read.js", "utf8");
  await page.addInitScript({ content: `(() => {
    const dcampForumPage = location.origin === ${JSON.stringify(origin)};
    ${overlay}
  })();` });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const check = expect.configure({ timeout: 5000 });
  const bell = page.locator("#notif-bell");
  const dropdown = page.locator("#notif-dropdown");
  const panel = page.locator(".ra-out");
  const rows = panel.locator(".act-row");

  await page.goto(origin + "/dcamp/");
  await check(bell).toHaveAccessibleName("Notifications, 3 unread");
  await bell.click();
  await check(dropdown.locator(".act-row")).toHaveCount(3);
  const mention = dropdown.locator('[data-kind="mention"]');
  await check(mention).toContainText("@mentioned you in:");
  await check(mention).toContainText("Fixture mention preview");
  await check(mention).toContainText("+1 more");
  await mention.click();
  await check(page).toHaveURL(origin + topicPath);
  await check(page.locator(".msg-detail").getByRole("heading", { name: topic.subject })).toBeVisible();
  await check(dropdown).toBeHidden();
  await check(bell).toHaveAccessibleName("Notifications, 2 unread");
  assert.deepEqual(writes, [{ ids: "31,32", boosts: null }]);

  await bell.click();
  await check(dropdown.locator(".act-row")).toHaveCount(2);
  await check(dropdown.locator('[data-kind="mention"]')).toHaveCount(0);
  await dropdown.getByRole("button", { name: "See all activity" }).click();
  await check(page).toHaveURL(origin + "/dcamp/activity");
  await check(rows).toHaveCount(4);
  await check(rows.locator(".act-title")).toHaveText([
    "Re: Fixture followed reply", "Fixture reaction roundup",
    "@mentioned you in: Fixture topic +1 more", "Re: Fixture earlier reply",
  ]);
  await check(rows.locator(".act-dot")).toHaveCount(2);
  await check(panel.locator(".act-sep")).toHaveText("Earlier");

  const roundup = rows.filter({ hasText: "Fixture reaction roundup" });
  await check(roundup).toHaveAttribute("href", "#/reactions");
  const [reactionsPage] = await Promise.all([
    context.waitForEvent("page", { timeout: 5000 }),
    roundup.click(),
  ]);
  reactionsPage.on("pageerror", (error) => pageErrors.push(error.message));
  await check(reactionsPage).toHaveURL(origin + "/dcamp/reactions");
  await check(reactionsPage.getByRole("heading", { name: "Reactions on your posts" })).toBeVisible();
  await check(reactionsPage.getByText("Past 30 days, newest first.")).toBeVisible();
  const cards = reactionsPage.locator(".rx-card");
  await check(cards.locator(".rx-title")).toHaveText([`Your comment on “${topic.subject}”`, topic.subject]);
  await check(cards.first()).toHaveAttribute("href", `${topicRoute}?c=21`);
  await check(cards.last()).toHaveAttribute("href", topicRoute);
  await check(cards.first().locator(".rx-snip")).toHaveText("Fixture comment excerpt");
  await check(cards.first().locator(".rx-who.new")).toContainText("Fixture Peer 👍");
  await check(cards.first().locator(".rx-who").last()).toContainText("Fixture Reader Well said");
  await check(cards.first().locator(".rx-meta")).toContainText("2 reactions · 1 new");
  await check(cards.last().locator(".rx-meta")).toContainText("1 reaction");
  const reactionsBell = reactionsPage.locator("#notif-bell");
  await check(reactionsBell).toHaveAccessibleName("Notifications, 1 unread");
  assert.deepEqual(writes.at(-1), { ids: "", boosts: "1" });

  await reactionsPage.reload();
  await check(cards).toHaveCount(2);
  await check(reactionsPage.locator(".rx-card.has-new, .rx-who.new")).toHaveCount(0);
  await check(reactionsBell).toHaveAccessibleName("Notifications, 1 unread");
  await check.poll(() => writes.length).toBe(3);
  await reactionsPage.close();

  await bell.click();
  await check(dropdown.locator(".act-row")).toHaveCount(1);
  await check(dropdown.locator(".act-row")).toContainText("Fixture followed reply");
  await dropdown.getByRole("button", { name: "See all activity" }).click();
  await panel.getByRole("button", { name: "Mark all read" }).click();
  await check(rows).toHaveCount(4);
  await check(rows.locator(".act-dot")).toHaveCount(0);
  await check(panel.getByRole("button", { name: "Mark all read" })).toHaveCount(0);
  await check(bell).toHaveAccessibleName("Notifications");
  await bell.click();
  await check(dropdown.getByText("You’re all caught up")).toBeVisible();
  assert.deepEqual(writes, [
    { ids: "31,32", boosts: null },
    { ids: "", boosts: "1" },
    { ids: "", boosts: "1" },
    { ids: "", boosts: null },
  ]);

  items[0].read = 0;
  items[1].read = 0;
  await page.goto(origin + "/dcamp/activity");
  const feedMention = panel.locator('.act-row[data-kind="mention"]');
  await check(feedMention).toHaveClass(/unread/);
  const [destination] = await Promise.all([
    context.waitForEvent("page", { timeout: 5000 }),
    feedMention.click(),
  ]);
  await check(destination).toHaveURL(origin + topicPath);
  await check(feedMention.locator(".act-dot")).toHaveCount(0);
  await check(rows.filter({ hasText: "Fixture followed reply" })).toHaveClass(/unread/);
  assert.deepEqual(writes.slice(4), [{ ids: "31,32", boosts: null }]);
  await destination.close();
} finally {
  await browser.close();
  assert.deepEqual(unexpectedWrites, [], "unexpected write attempts");
  assert.deepEqual(pageErrors, [], "uncaught browser errors");
}

console.log("Pinned SPA activity and reactions passed for notification navigation, scoped reads, reaction groups, reload, and mark all read.");

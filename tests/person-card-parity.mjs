import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://decentespresso.com";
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

const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const owner = { id: 1, name: "Fixture Owner", about: "Original bio", machine: "DE1PRO" };
const peer = { id: 2, name: "Fixture Peer", is_decent: 1 };
const created_at = Math.floor(Date.now() / 1000);
const topic = {
  id: 10, project_id: forum.id, slug: "fixture-profile-topic", subject: "Fixture profile topic",
  author: owner, body: '<p>Ask <a href="#/p/2">@Fixture Peer</a></p>', created_at, lang: "en",
};
const topicPath = `/dcamp/${forum.slug}/${topic.slug}`;
const olderTopic = {
  ...topic, id: 11, slug: "older-topic", subject: "Older topic", created_at: created_at - 400,
};
const olderTopicPath = `/dcamp/${forum.slug}/${olderTopic.slug}`;
const activity = {
  messages: [
    olderTopic,
    topic,
  ],
  comments: [
    { id: 21, message_id: topic.id, message_subject: topic.subject, body: "<p>Fixture reply</p>", created_at: created_at - 100 },
    { id: 22, message_id: 11, message_subject: "Older topic", body: "<p>Older reply</p>", created_at: created_at - 500 },
  ],
  chat: [
    { id: 31, body: "<p>Recent chat</p>", created_at: created_at - 50 },
    { id: 32, body: "<p>Earlier chat</p>", created_at: created_at - 200 },
  ],
};
const activityLinks = [
  "#/message/10", "#/chat?m=31", "#/message/10?c=21",
  "#/chat?m=32", "#/message/11", "#/message/11?c=22",
];
const reads = {
  projects: { projects: [forum] },
  categories: { categories: [] },
  home_summary_info: { hours: 24 },
  new_for_you: { items: [], total_topics: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
  activity_unread: { unread: 0 },
  notif_poll: { items: [] },
  member_shots: { shots: [] },
  member_cocktails: { cocktails: [] },
};
const check = expect.configure({ timeout: 5000 });
const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  for (const role of ["owner", "read-only", "admin"]) {
    const isOwner = role === "owner";
    const isAdmin = role === "admin";
    const canPost = role !== "read-only";
    const me = isOwner ? owner : { id: 3, name: "Fixture Viewer" };
    const unexpectedWrites = [];
    const reports = [];
    const pageErrors = [];
    const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
    try {
      await context.routeWebSocket("**/*", (socket) => socket.close());
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const action = url.searchParams.get("action");
        const isApi = url.origin === origin && url.pathname === apiPath;
        if (request.method() !== "GET") {
          if (role === "read-only" && isApi && request.method() === "POST" && action === "report_person") {
            reports.push(Object.fromEntries(new URLSearchParams(request.postData())));
            const result = reports.length === 1
              ? { ok: false, error: "Fixture rejected report" }
              : { ok: true };
            return route.fulfill({ json: result });
          }
          unexpectedWrites.push(`${request.method()} ${url.pathname} ${action ?? ""}`);
          return route.abort();
        }
        if (isApi) {
          const id = url.searchParams.get("id");
          let data;
          if (action === "bootstrap") {
            data = {
              me, my_userid: isOwner ? 101 : 103, my_email: "viewer@example.test",
              projects: [forum], categories: [], lang: "en", bc_linked: 1,
              can_post: Number(canPost), is_admin: Number(isAdmin),
            };
          } else if (action === "person_card" && id === String(owner.id)) {
            data = { person: owner, city: "Denver", country_code: "US", ...activity };
            if (isAdmin) Object.assign(data, { admin_email: "owner@example.test", decent_id: 101 });
          } else if (action === "person_card" && id === String(peer.id)) {
            data = { person: peer };
          } else if (action === "person_activity" && id === String(owner.id)) {
            data = activity;
          } else if (action === "resolve_msg" || action === "msg_link" || action === "message") {
            const message = [topic, olderTopic].find((post) =>
              action === "resolve_msg" ? post.slug === url.searchParams.get("slug") : String(post.id) === id);
            if (message) {
              data = action === "message"
                ? { message, comments: [], project_name: forum.name }
                : { id: message.id, project_id: forum.id, slug: message.slug, board_slug: forum.slug };
            }
          } else if (Object.hasOwn(reads, action)) {
            data = reads[action];
          }
          if (data) return route.fulfill({ json: { ok: true, ...data } });
          return route.abort();
        }
        if (url.origin === origin && request.isNavigationRequest() &&
            [topicPath, olderTopicPath].includes(url.pathname)) {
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
      const card = page.locator(".person-card");
      const author = page.locator('.msg-detail .dc-person[data-pid="1"]').first();
      const actions = card.getByRole("button", { name: /Direct message|Mute|Report|Moderate/ });

      await page.goto(origin + topicPath);
      await author.click();
      await check(card.locator(".pc-name")).toHaveText(owner.name);
      await check(card.locator(".pc-about")).toHaveText(owner.about);
      await check(card.locator(".owner-badge")).toHaveText("DE1PRO");
      await check(card.locator(".pc-ids")).toContainText("dcamp id 1");
      await check(card.locator(".pc-loc")).toHaveText("Denver, United States");
      if (isOwner) {
        await check(card.locator(".pc-ids")).toContainText("This is you");
        await check(card.locator(".pc-ids")).toContainText("decent user id 101");
        await check(actions).toHaveCount(0);

        await check(card.locator(".act-kind")).toHaveText(["posted", "chatted", "commented", "chatted", "posted"]);
        await check(card.locator(".act-snip").first()).toHaveText("— Recent chat");
        await card.getByRole("button", { name: "See all activity" }).click();
        await check(card).toBeHidden();
        const fullActivity = page.locator(".activity");
        await check(fullActivity.getByRole("heading")).toHaveText(`${owner.name} — Recent activity`);
        const links = fullActivity.getByRole("link");
        await check(links).toHaveCount(activityLinks.length);
        for (const [index, href] of activityLinks.entries()) {
          await check(links.nth(index)).toHaveAttribute("href", href);
        }
        await fullActivity.getByRole("link", { name: /posted Older topic/ }).click();
        await check(fullActivity).toBeHidden();
        await check(page).toHaveURL(origin + olderTopicPath);
        await check(page.getByRole("heading", { name: olderTopic.subject })).toBeVisible();

        await page.getByRole("link", { name: "@Fixture Peer" }).click();
        await check(card.locator(".decent-badge")).toHaveText("DECENT");
        await check(card.getByRole("button", { name: "Direct message Fixture" })).toBeVisible();
        await check(card.getByRole("button", { name: "See all activity" })).toHaveCount(0);
      } else {
        await check(card.locator(".pc-ids")).not.toContainText("This is you");
        if (!isAdmin) {
          await check(actions).toHaveText(["Mute", "Report"]);
          const report = card.getByRole("button", { name: "Report", exact: true });
          const dialog = page.locator(".report-dialog");
          const reason = dialog.getByPlaceholder("Why are you reporting this person?");
          const submit = dialog.getByRole("button", { name: "Submit report" });
          const message = "Fixture report about this topic";
          await report.click();
          await check(dialog.getByRole("heading", { name: "Report this person" })).toBeVisible();
          await check(dialog).toContainText(origin + topicPath);
          await submit.click();
          await check(reason).toBeFocused();
          await check(page.getByText("Please say why you are reporting this person.")).toBeVisible();
          assert.deepEqual(reports, []);
          await reason.fill("Draft to discard");
          await dialog.getByRole("button", { name: "Cancel" }).click();
          await check(dialog).toBeHidden();
          assert.deepEqual(reports, []);

          await author.click();
          await report.click();
          await reason.fill(`  ${message}  `);
          await submit.click();
          await check(page.getByText("Fixture rejected report")).toBeVisible();
          await check(reason).toHaveValue(`  ${message}  `);
          await check(submit).toBeEnabled();
          await submit.click();
          await check(dialog).toBeHidden();
          await check(page.getByText("Thank you. Your report has been sent to the moderators.")).toBeVisible();
          assert.deepEqual(reports, Array.from({ length: 2 }, () => ({
            action: "report_person", id: String(owner.id), reason: message, url: origin + topicPath,
          })));
          await author.click();
        }
      }
      if (isAdmin) {
        await check(card.locator(".pc-ids")).toContainText("owner@example.test");
        await check(card.getByRole("link", { name: "101" })).toHaveAttribute("href", origin + "/admin/billing?memberid=101");
      } else {
        await check(card).not.toContainText("owner@example.test");
        await check(card.locator(".pc-ids a")).toHaveCount(0);
      }
    } finally {
      await context.close();
      assert.deepEqual(unexpectedWrites, [], `${role}: unexpected write attempts`);
      assert.deepEqual(pageErrors, [], `${role}: uncaught browser errors`);
    }
  }
} finally {
  await browser.close();
}

console.log("META-02 passed person cards, profile activity, and reporting with an explicit retry.");

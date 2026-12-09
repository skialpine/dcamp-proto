import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://decentespresso.com";
const apiPath = "/support/dcamp/api.adp";
const readAsset = (file) => readFileSync(new URL(`../baseline/spa/${file}`, import.meta.url));
const html = readAsset("index.html").toString().replace(
  "window.DCAMP_AUTHED = 0;",
  "window.DCAMP_AUTHED = 1;",
);
const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
].map((file) => [file, readAsset(file)]));

const member = { id: 1, name: "Fixture Member" };
const peer = { id: 2, name: "Fixture Peer" };
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const created_at = Math.floor(Date.now() / 1000);
const topic = {
  id: 10, project_id: forum.id, slug: "fixture-topic", subject: "Fixture topic",
  author: peer, body: "<p>Fixture topic body</p>", created_at, lang: "en",
};
const chat = { id: 11, author: peer, body: "Fixture chat message", created_at, lang: "en" };
const dm = { id: 12, sender: peer, body: "Fixture direct message", created_at, lang: "en" };
const conversation = { id: 21, members: [peer], last: dm.body, unread: 0 };
const forumPath = `/dcamp/${forum.slug}`;
const topicPath = `${forumPath}/${topic.slug}`;
const newPath = `${forumPath}/new`;
const chatPath = "/dcamp/chat";
const dmPath = `/dcamp/dm/${conversation.id}`;
const pages = new Set([forumPath, `${forumPath}/`, topicPath, newPath, chatPath, dmPath]);

const reads = {
  messages: { messages: [topic], total: 1 },
  categories: { categories: [] },
  resolve_msg: { id: topic.id, project_id: forum.id, slug: topic.slug, board_slug: forum.slug },
  message: { message: topic, comments: [], project_name: forum.name },
  chat: { lines: [chat], last_id: chat.id },
  dm_conversations: { conversations: [conversation] },
  dm_thread: { members: conversation.members, messages: [dm], max_id: dm.id },
  dm_poll: { last_id: dm.id },
  dm_unread: { unread: 0 },
  notif_poll: { items: [] },
};

const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  for (const [role, canPost] of [["ordinary posting member", true], ["read-only member", false]]) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 844 },
      serviceWorkers: "block",
    });
    const unexpectedWrites = [];
    const pageErrors = [];
    try {
      // Both sessions use identical content and Basecamp linkage. Only can_post differs.
      await context.routeWebSocket("**/*", (socket) => socket.close());
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const action = url.searchParams.get("action");
        if (request.method() !== "GET") {
          // Opening a DM saves the last selected conversation as a UI preference.
          const body = new URLSearchParams(request.postData());
          if (request.method() === "POST" && url.origin === origin && url.pathname === apiPath &&
              action === "ui_prefs_save" && body.get("name") === "dcamp_last_dm" &&
              body.get("value") === String(conversation.id)) {
            return route.fulfill({ json: { ok: true } });
          }
          unexpectedWrites.push(`${request.method()} ${action || url.pathname}`);
          return route.abort();
        }
        if (url.origin === origin && url.pathname === apiPath) {
          if (action === "bootstrap") {
            return route.fulfill({ json: {
              ok: true, me: member, projects: [forum], categories: [], lang: "en",
              is_admin: 0, can_post: Number(canPost), bc_linked: 1,
            } });
          }
          if (Object.hasOwn(reads, action)) {
            return route.fulfill({ json: { ok: true, ...reads[action] } });
          }
          return route.abort();
        }
        if (url.origin === origin && request.isNavigationRequest() && pages.has(url.pathname)) {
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
      page.on("pageerror", (error) => pageErrors.push(error.message));
      const check = expect.configure({ timeout: 5000 });
      const button = (name, scope = page) => scope.getByRole("button", { name, includeHidden: true });
      const notice = page.locator(".readonly-note");

      async function postingControl(control, label) {
        const assertion = check(control, `${role}: ${label}`);
        if (canPost) {
          await assertion.toBeVisible();
          await assertion.toBeEnabled();
        } else {
          await assertion.toHaveCount(0);
        }
      }

      async function composer(scope, submit, label) {
        const editor = scope.locator("trix-editor");
        await postingControl(editor, `${label} editor`);
        await postingControl(submit, `${label} submit button`);
        if (canPost) {
          await check(editor, `${role}: ${label} editor`).toBeEditable();
          await check(notice).toHaveCount(0);
        } else {
          await check(notice, `${role}: ${label} notice`).toBeVisible();
          await check(notice).toContainText("You have read only access");
        }
      }

      await page.goto(origin + forumPath);
      await check(page.getByRole("link", { name: /Fixture topic/ })).toBeVisible();
      const newMessage = button(/New message/);
      await postingControl(newMessage, "forum New message");
      if (canPost) {
        await newMessage.click();
        await check(page).toHaveURL(origin + newPath);
      } else {
        await page.goto(origin + newPath);
      }
      await check(page.getByRole("heading", { name: "New message", exact: true })).toBeVisible();
      await composer(page, button("Post this message"), "new topic");
      await postingControl(page.getByPlaceholder("Subject", { exact: true }), "new topic subject");

      await page.goto(origin + topicPath);
      await check(page.getByText("Fixture topic body", { exact: true })).toBeVisible();
      await composer(page, page.locator(".cmt-send"), "topic reply");
      if (!canPost) await check(button("Add comment")).toHaveCount(0);

      await page.goto(origin + chatPath);
      await check(page.locator(".chat-scroll").getByText(chat.body, { exact: true })).toBeVisible();
      const chatCompose = page.locator(".chat-compose");
      await composer(chatCompose, button("Send", chatCompose), "chat");

      await page.goto(origin + dmPath);
      const thread = page.locator(".ping-thread");
      await check(thread.getByText(dm.body, { exact: true })).toBeVisible();
      await postingControl(button(/New conversation/), "DM New conversation");
      await composer(thread, button("Send", thread), "direct message");

      console.log(`Pinned SPA permissions passed for ${role}: forum, new topic, reply, chat, and DM.`);
    } finally {
      await context.close();
      assert.deepEqual(unexpectedWrites, [], `${role}: unexpected write attempts`);
      assert.deepEqual(pageErrors, [], `${role}: browser errors`);
    }
  }
} finally {
  await browser.close();
}

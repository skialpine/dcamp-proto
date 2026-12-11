import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";
import { connectAndroidFixture } from "./helpers/android-webview.mjs";
import { launchWindowsFixture } from "./helpers/windows-webview.mjs";
import { expect } from "playwright/test";
import { touchButton } from "./helpers/touch-button.mjs";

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

const homePath = "/dcamp/";
const chatPath = "/dcamp/chat";
const project = { id: 8, name: "Fixture Regional Forum", kind: "region", color: "#336699" };
const room = `proj:${project.id}`;
const roomPath = `/dcamp/room/${project.id}`;
const pages = new Set([homePath, chatPath, roomPath]);
const member = { id: 1, name: "Fixture Member" };
const peer = { id: 2, name: "Fixture Ada" };
const bot = { id: 3, name: "Fixture Derek", is_bot: 1 };
const created_at = Math.floor(Date.now() / 1000);
const line = (id, author, body) => ({ id, author, body, created_at, lang: "en" });
const main = line(10, peer, "Fixture main room greeting");
const quoted = "Preheat the group";
const history = [
  line(20, peer, "Fixture regional room greeting"),
  line(21, peer, `${quoted} before pulling a shot.`),
  line(22, member, "Fixture member reply"),
];
const cursor = history.at(-1).id;
const typing = { ...line(23, bot, "Start with a rinse"), streaming: 1 };
const partial = { ...typing, body: "Start with a rinse, then wait" };
const completed = { ...partial, body: "Start with a rinse, then wait for the group to warm up.", streaming: 0 };

const android = await connectAndroidFixture();
const native = android ?? await launchWindowsFixture();
const browser = native?.browser ?? await launchOfflineBrowser();
const check = expect.configure({ timeout: 10000 });

const widths = native ? [await native.page.evaluate(() => innerWidth)] : [1280, 390];

try {
  for (const width of widths) {
    const context = native?.page.context() ?? await browser.newContext({
      viewport: { width, height: 844 },
      serviceWorkers: "block",
    });
    const routes = native?.page ?? context;
    const writes = [];
    const errors = [];
    const roomReads = [];
    const roomCursors = [];
    const allowStream = Promise.withResolvers();
    let publishReply = false;
    let finishReply = false;
    let replyPublished = false;
    let linePolls = 0;

    try {
      // The pinned SPA, including timers and Trix, runs with every request intercepted.
      await routes.routeWebSocket("**/*", (socket) => socket.close());
      await routes.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const action = url.searchParams.get("action");
        if (request.method() !== "GET") {
          writes.push(`${request.method()} ${action || url.pathname}`);
          return route.abort();
        }

        if (url.origin === origin && url.pathname === apiPath) {
          const respond = (data) => route.fulfill({ json: { ok: true, ...data } });
          switch (action) {
            case "bootstrap":
              return respond({
                me: member, projects: [project], categories: [], can_post: 1,
                bc_linked: 1, lang: "en", show_regions: 1,
              });
            case "projects":
              return respond({ projects: [project] });
            case "home_summary_info":
              return respond({});
            case "notif_poll":
              return respond({ items: [] });
            case "dm_unread":
              return respond({ unread: 0 });
            case "chat": {
              const requestedRoom = url.searchParams.get("room");
              const since = url.searchParams.get("since");
              if (since === null) roomReads.push(requestedRoom);
              if (requestedRoom === "main") {
                return respond({ lines: since === null ? [main] : [], last_id: main.id });
              }
              if (requestedRoom !== room) return route.abort();
              if (since === null) {
                return respond({
                  lines: replyPublished ? [...history, completed] : history,
                  last_id: replyPublished ? completed.id : cursor,
                });
              }
              roomCursors.push(since);
              if (since === String(cursor) && publishReply && !replyPublished) {
                replyPublished = true;
                return respond({ lines: [typing], last_id: typing.id });
              }
              if (since === String(cursor) || since === String(typing.id)) {
                return respond({ lines: [], last_id: Number(since) });
              }
              return route.abort();
            }
            case "chat_line":
              if (!replyPublished || url.searchParams.get("id") !== String(typing.id)) {
                return route.abort();
              }
              await allowStream.promise;
              linePolls += 1;
              if (linePolls === 1) {
                return route.fulfill({ status: 503, json: { ok: false, error: "Fixture temporary outage" } });
              }
              return respond({ line: finishReply ? completed : partial });
            default:
              return route.abort();
          }
        }

        const file = url.pathname.split("/").at(-1);
        if (url.origin === origin && request.isNavigationRequest() && pages.has(url.pathname)) {
          return route.fulfill({ body: html, contentType: "text/html" });
        }
        if ([origin, "https://fast.decentespresso.com"].includes(url.origin) && assets.has(file) &&
            ["script", "stylesheet"].includes(request.resourceType())) {
          return route.fulfill({
            body: assets.get(file),
            contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
          });
        }
        return route.abort();
      });

      const page = native?.page ?? await context.newPage();
      await page.clock.install();
      page.on("pageerror", (error) => {
        // WebKit can report a deferred resize notification as a page error.
        // The layout and composer checks below still have to pass.
        if (error.message === "ResizeObserver loop completed with undelivered notifications.") {
          console.warn(`Chat at ${width}px: ${error.message}`);
        } else {
          errors.push(error.message);
        }
      });
      if (!native && width <= 640) {
        const controls = readFileSync("src-tauri/src/ios-composer-controls.js", "utf8");
        await page.addInitScript({ content: `const dcampTextPage = true;\n${controls}` });
      }
      await page.goto(origin + homePath);
      const rows = page.locator(".chat-scroll .chat-line");
      const row = (message) => page.locator(`.chat-scroll .chat-line[data-id="${message.id}"]`);
      const content = (message) => row(message).locator(".content");
      const composer = page.locator(".chat-compose");
      const editor = composer.locator("trix-editor");
      const openMain = () => page.getByRole("link", { name: /Chat Room/ }).click();
      const openRegion = async () => {
        await page.getByRole("button", { name: project.name }).click();
        await page.getByRole("button", { name: "Open chatroom" }).click();
      };
      const goHome = () => page.getByRole("link", { name: "Home", exact: true }).first().click();

      await openMain();
      await check(page).toHaveURL(origin + chatPath);
      await check(page.getByRole("heading", { name: "Chat Room", exact: true })).toBeVisible();
      await check(content(main)).toHaveText(main.body);
      await goHome();
      await openRegion();
      await check(page).toHaveURL(origin + roomPath);
      await check(page.getByRole("heading", { name: project.name, exact: true })).toBeVisible();
      await check(rows.locator(".content")).toHaveText(history.map(({ body }) => body));
      await check(page.locator(".chat-scroll .chat-line.cont")).toHaveCount(1);
      await check(row(history[1])).toHaveClass(/\bcont\b/);
      await check(composer.getByRole("button", { name: "Send", exact: true })).toBeEnabled();

      // Seed a text selection at both widths and exercise the SPA's quote control.
      await content(history[1]).evaluate((element, length) => {
        const range = document.createRange();
        range.setStart(element.firstChild, 0);
        range.setEnd(element.firstChild, length);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }, quoted.length);
      await page.getByRole("button", { name: "Quote & reply" }).click();
      await check(editor.locator("blockquote")).toHaveText(quoted);
      await check(editor.getByRole("link", { name: `@${peer.name}` })).toBeVisible();
      await check(editor).toBeFocused();
      if (!native && width <= 640) {
        const bold = composer.locator('trix-toolbar button[data-trix-attribute="bold"]');
        const boldActive = () => editor.evaluate(element => Boolean(element.editor.attributeIsActive("bold")));
        const before = await boldActive();
        await touchButton(bold);
        assert.equal(await boldActive(), !before);
        await touchButton(bold);
      }
      await page.waitForFunction(({ key, quote }) => {
        const draft = JSON.parse(localStorage.getItem(key));
        return draft?.body.includes(quote);
      }, { key: `dcamp_draft_chat_proj_${project.id}`, quote: quoted });

      publishReply = true;
      const botRow = row(typing);
      await page.clock.runFor(26000);
      await check(content(typing)).toHaveText(typing.body);
      await check(botRow).toHaveClass(/\bstreaming\b/);
      const replyNode = await botRow.elementHandle();
      allowStream.resolve();
      await page.clock.runFor(1000);
      await check(content(typing)).toHaveText(partial.body);
      assert.equal(await botRow.evaluate((element, previous) => element === previous, replyNode), true);
      finishReply = true;
      await page.clock.runFor(1000);
      await check(content(typing)).toHaveText(completed.body);
      await check(botRow).not.toHaveClass(/\bstreaming\b/);
      assert.equal(await botRow.evaluate((element, previous) => element === previous, replyNode), true,
        "The recovered bot reply should finish in the existing chat row");
      assert.ok(linePolls >= 3, "Expected a failed poll followed by partial and final updates");
      await page.clock.runFor(26000);
      await check.poll(() => roomCursors).toContain(String(typing.id));
      await check(editor.locator("blockquote")).toHaveText(quoted);
      await check(rows).toHaveCount(history.length + 1);

      await goHome();
      await openMain();
      await check(content(main)).toHaveText(main.body);
      await check(editor).toBeEmpty();
      await goHome();
      await openRegion();
      await check(page).toHaveURL(origin + roomPath);
      await check(editor.locator("blockquote")).toHaveText(quoted);
      await check(content(typing)).toHaveText(completed.body);
      assert.deepEqual(roomReads, ["main", room, "main", room]);
    } finally {
      allowStream.resolve();
      if (!native) await context.close();
    }

    assert.deepEqual(writes, [], `${width}px: unexpected writes`);
    assert.deepEqual(errors, [], `${width}px: browser errors`);
    console.log(`TALK-01 passed at ${width}px: room routing, grouped lines, room-scoped quote draft, and bot stream recovery.`);
  }
} finally {
  if (native) await native.close();
  else await browser.close();
}

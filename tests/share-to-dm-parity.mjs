import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const origin = "https://decentespresso.com";
const apiPath = "/support/dcamp/api.adp";
const source = file => readFileSync(new URL(`../baseline/spa/${file}`, import.meta.url));
const receiver = readFileSync(new URL("../frontend/dcamp-share-to-dm.js", import.meta.url), "utf8");
const html = source("index.html").toString("utf8")
  .replace("window.DCAMP_AUTHED = 0;", "window.DCAMP_AUTHED = 1;")
  .replace('<script src="//fast.decentespresso.com/support/dcamp/dcamp.js', `
    <script>
      window.shareReadyCount = 0;
      window.addEventListener("dcamp:share-inbox-ready", () => window.shareReadyCount++);
    </script>
    <script src="/dcamp/share-receiver-fixture.js"></script>
    <script src="//fast.decentespresso.com/support/dcamp/dcamp.js`);
const assets = new Set([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
]);
const me = { id: 1, name: "Fixture Member" };
const ada = { id: 2, name: "Fixture Ada" };
const lin = { id: 3, name: "Fixture Lin" };
const newPerson = { id: 4, name: "Fixture New" };
const conversations = [
  { id: 21, members: [ada], last: "Ada message", unread: 0 },
  { id: 22, members: [lin], last: "Lin message", unread: 0 },
];
const url = "https://example.test/article?a=1&b=2#part";
const title = '<img src=x onerror="window.injected=true"> Shared article';
const draftKey = "dcamp_draft_dm_21";
const draft = '<div><strong>Existing bold</strong> and <em>italic</em> <a href="https://example.test/old">old link</a></div>';

const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    const writes = [];
    const searchPages = [];
    const pageErrors = [];
    let releaseBootstrap;
    const bootstrapGate = new Promise(resolve => { releaseBootstrap = resolve; });
    let allowCreate = false;
    let allowSend = false;
    let created = false;
    let canPost = true;
    try {
      await context.addInitScript(({ key, body }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ body }));
      }, { key: draftKey, body: draft });
      await context.routeWebSocket("**/*", socket => socket.close());
      await context.route("**/*", async route => {
        const request = route.request();
        const target = new URL(request.url());
        const isAPI = target.origin === origin && target.pathname === apiPath;
        const action = target.searchParams.get("action");
        if (request.method() !== "GET") {
          const body = new URLSearchParams(request.postData());
          if (isAPI && request.method() === "POST") {
            if (action === "ui_prefs_save" && body.get("name") === "dcamp_last_dm") {
              return route.fulfill({ json: { ok: true } });
            }
            writes.push({ action, fields: Object.fromEntries(body) });
            if (action === "dm_create" && allowCreate && body.get("participants") === "4") {
              created = true;
              return route.fulfill({ json: { ok: true, id: 23 } });
            }
            if (action === "dm_send" && allowSend) return route.fulfill({ json: { ok: true } });
          } else {
            writes.push({ method: request.method(), path: target.pathname });
          }
          return route.abort();
        }
        if (isAPI) {
          const available = created ? [...conversations, { id: 23, members: [newPerson], last: "", unread: 0 }] : conversations;
          const id = Number(target.searchParams.get("id"));
          let data;
          switch (action) {
            case "bootstrap":
              await bootstrapGate;
              data = { me, projects: [], categories: [], can_post: Number(canPost), lang: "en" };
              break;
            case "dm_conversations": {
              const q = target.searchParams.get("q")?.toLowerCase() || "";
              if (q === "fixture") {
                const offset = Number(target.searchParams.get("offset"));
                searchPages.push([offset, target.searchParams.get("limit")]);
                data = { conversations: conversations.slice(offset, offset + 1), has_more: offset === 0 };
              } else {
                data = { conversations: available.filter(c => c.members.some(m => m.name.toLowerCase().includes(q))) };
              }
              break;
            }
            case "ping_recipients":
              data = { recipients: target.searchParams.get("q") === "Fixture New" ?
                [newPerson, { name: "Unregistered owner", email: "owner@example.test" }] : [] };
              break;
            case "dm_thread": {
              const conversation = available.find(c => c.id === id);
              if (!conversation) break;
              data = {
                members: conversation.members, max_id: 100,
                messages: [{ id: 100, sender: conversation.members[0], body: conversation.last,
                  lang: "en", created_at: 1700000000 }],
              };
              break;
            }
            case "dm_poll":
              data = { last_id: 100 };
              break;
            case "dm_unread":
              data = { unread: 0 };
              break;
            case "notif_poll":
              data = { items: [] };
              break;
          }
          return data ? route.fulfill({ json: { ok: true, ...data } }) : route.abort();
        }

        if (target.origin === origin && request.isNavigationRequest() && /^\/dcamp\/dm\/1\/2[123]$/.test(target.pathname)) {
          return route.fulfill({ body: html, contentType: "text/html" });
        }
        if (target.origin === origin && target.pathname === "/dcamp/share-receiver-fixture.js") {
          return route.fulfill({ body: receiver, contentType: "application/javascript" });
        }
        const file = target.pathname.split("/").at(-1);
        if ([origin, "https://fast.decentespresso.com"].includes(target.origin) &&
            assets.has(file) && ["script", "stylesheet"].includes(request.resourceType())) {
          return route.fulfill({
            body: source(file),
            contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
          });
        }
        return route.abort();
      });

      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      page.on("pageerror", error => pageErrors.push(error.message));

      await page.goto(origin + "/dcamp/dm/1/22", { waitUntil: "domcontentloaded" });
      const share = detail => page.evaluate(detail => {
        window.dispatchEvent(new CustomEvent("dcamp:shared-link", { detail }));
      }, detail);
      const dialog = page.getByRole("dialog", { name: "Share link in a direct message" });
      assert.equal(await page.evaluate(() => window.shareReadyCount), 1);
      await page.evaluate(() => window.dispatchEvent(new Event("dcamp:share-inbox-request-ready")));
      assert.equal(await page.evaluate(() => window.shareReadyCount), 2);
      await share({ url, title });
      assert.equal(await dialog.isVisible(), false);
      releaseBootstrap();
      await dialog.waitFor();
      await dialog.getByRole("button", { name: ada.name, exact: true }).waitFor();
      await dialog.getByRole("button", { name: lin.name, exact: true }).waitFor();
      assert.deepEqual(writes, []);
      assert.equal(await dialog.locator(".share-preview").textContent(), `${title}\n${url}`);
      assert.equal(await dialog.locator("img").count(), 0);
      assert.equal(await page.evaluate(() => window.injected), undefined);

      const search = async name => {
        await dialog.getByRole("searchbox", { name: "Find a person…" }).fill(name);
        await dialog.getByRole("button", { name: "Search", exact: true }).click();
      };
      await search("Fixture");
      await dialog.getByRole("button", { name: "Show more", exact: true }).click();
      await dialog.getByRole("button", { name: lin.name, exact: true }).waitFor();
      assert.deepEqual(searchPages, [[0, "30"], [1, "30"]]);
      await search("Ada");
      await dialog.getByRole("button", { name: ada.name, exact: true }).waitFor();
      assert.equal(await dialog.getByRole("button", { name: lin.name, exact: true }).count(), 0);
      assert.deepEqual(writes, []);
      await dialog.getByRole("button", { name: ada.name, exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(new URL(page.url()).pathname, "/dcamp/dm/1/21");

      const editor = page.locator(".ping-compose trix-editor");
      const sharedAnchor = editor.getByRole("link", { name: title, exact: true });
      assert.equal(await sharedAnchor.getAttribute("href"), url);
      assert.equal(await editor.locator("strong").textContent(), "Existing bold");
      assert.equal(await editor.locator("em").textContent(), "italic");
      assert.equal(await editor.getByRole("link", { name: "old link" }).getAttribute("href"), "https://example.test/old");
      await page.waitForFunction(({ key, title }) => {
        const body = JSON.parse(localStorage.getItem(key))?.body;
        if (!body?.includes("<strong>Existing bold</strong>")) return false;
        const saved = new DOMParser().parseFromString(body, "text/html");
        return Array.from(saved.querySelectorAll("a")).some(link => link.textContent === title);
      }, { key: draftKey, title });
      assert.deepEqual(writes, []);
      assert.equal(await page.locator(".dm-body").getByText("Shared article", { exact: false }).count(), 0);

      await page.reload();
      assert.equal(await sharedAnchor.getAttribute("href"), url);
      assert.equal(await editor.locator("strong").textContent(), "Existing bold");
      assert.equal(await editor.locator("em").textContent(), "italic");

      await share({ url: "javascript:alert(1)", title: "Unsafe" });
      assert.equal(await dialog.isVisible(), false);
      await share({ url: "https://example.test/cancelled" });
      await dialog.getByRole("button", { name: "Cancel" }).click();
      assert.equal(await editor.getByText("https://example.test/cancelled").count(), 0);

      const beforeEscape = page.url();
      for (const focusSearch of [false, true]) {
        await share({ url: "https://example.test/escape" });
        await dialog.waitFor();
        if (focusSearch) await dialog.getByRole("searchbox").focus();
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        assert.equal(page.url(), beforeEscape);
        assert.equal(await editor.getByText("https://example.test/escape").count(), 0);
      }

      const nextURL = "https://example.test/new";
      await share({ url: nextURL });
      await search("Fixture New");
      const start = dialog.getByRole("button", { name: "Start conversation with Fixture New" });
      await start.waitFor();
      assert.equal(await dialog.getByText("Unregistered owner").count(), 0);
      assert.deepEqual(writes, []);
      allowCreate = true;
      await start.click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(new URL(page.url()).pathname, "/dcamp/dm/1/23");
      assert.equal(await editor.getByRole("link", { name: nextURL }).getAttribute("href"), nextURL);
      assert.deepEqual(writes, [{ action: "dm_create", fields: { action: "dm_create", participants: "4" } }]);

      allowSend = true;
      await page.locator(".ping-compose").getByRole("button", { name: "Send", exact: true }).click();
      await editor.getByRole("link", { name: nextURL }).waitFor({ state: "hidden" });
      assert.deepEqual(writes.map(write => write.action), ["dm_create", "dm_send"]);
      assert.equal(writes[1].fields.convo, "23");
      assert.ok(writes[1].fields.body.includes(`href="${nextURL}"`));
      canPost = false;
      allowCreate = false;
      await page.reload();
      await share({ url });
      await search("Fixture Readonly Target");
      await dialog.getByRole("status").getByText("Your account can’t start direct messages.").waitFor();
      assert.equal(await dialog.getByRole("button", { name: /Start conversation/ }).count(), 0);
      assert.deepEqual(writes.map(write => write.action), ["dm_create", "dm_send"]);
      assert.deepEqual(pageErrors, []);
      console.log(`Width ${width}: early ingress, existing rich draft, new conversation and explicit Send passed offline.`);
    } finally {
      releaseBootstrap();
      await context.close();
    }
  }
} finally {
  await browser.close();
}

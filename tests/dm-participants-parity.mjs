import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const origin = "https://decentespresso.com";
const apiPath = "/support/dcamp/api.adp";
const dmPath = "/dcamp/dm";
const source = (file) => readFileSync(new URL(`../baseline/spa/${file}`, import.meta.url));
const html = source("index.html").toString("utf8").replace(
  "window.DCAMP_AUTHED = 0;",
  "window.DCAMP_AUTHED = 1;",
);
const assets = new Set([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
]);

const me = { id: 1, name: "Fixture Member" };
const ada = { id: 2, name: "Fixture Ada" };
const lin = { id: 3, name: "Fixture Lin" };
const guest = { id: 4, name: "Fixture Guest" };
const bot = { id: 5, name: "Fixture Bot", is_bot: 1 };
const groupId = "21";
const botId = "22";
const history = "Fixture group message";
const inviteDenied = "Fixture invitation forbidden";
const removeDenied = "Fixture removal forbidden";
const inviteFields = { action: "dm_invite", convo: groupId, participants: String(guest.id), days: "3" };
const removeFields = { action: "dm_remove", convo: groupId, person: String(guest.id) };

const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });

try {
  for (const width of [1280, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      serviceWorkers: "block",
    });
    const writes = [];
    const unexpectedWrites = [];
    const pageErrors = [];
    let members = [ada, lin];
    let canPost = true;
    let inviteAllowed = false;
    let removeAllowed = false;
    let removalDisconnected = false;

    try {
      await context.routeWebSocket("**/*", (socket) => socket.close());
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const isApi = url.origin === origin && url.pathname === apiPath;
        const action = url.searchParams.get("action");
        const ok = (data = {}) => route.fulfill({ json: { ok: true, ...data } });
        const deny = (error) => route.fulfill({ status: 403, json: { ok: false, error } });

        if (request.method() !== "GET") {
          const form = new URLSearchParams(request.postData());
          const fields = Object.fromEntries(form);
          if (isApi && request.method() === "POST" && fields.action === action &&
              form.size === Object.keys(fields).length) {
            if (action === "ui_prefs_save" && form.size === 3 && fields.name === "dcamp_last_dm" &&
                [groupId, botId].includes(fields.value)) return ok();

            if (action === "dm_invite" && fields.convo === groupId &&
                fields.participants === String(guest.id) && fields.days === "3") {
              writes.push(fields);
              if (!canPost || !inviteAllowed) return deny(inviteDenied);
              members = [...members, guest];
              return ok();
            }

            if (action === "dm_remove" && fields.convo === groupId &&
                fields.person === String(guest.id) && members.includes(guest)) {
              writes.push(fields);
              if (!canPost || !removeAllowed) return deny(removeDenied);
              if (removalDisconnected) return route.abort("internetdisconnected");
              members = members.filter((person) => person !== guest);
              return ok();
            }
          }
          unexpectedWrites.push({ method: request.method(), path: url.pathname, action, fields });
          return route.abort();
        }

        if (isApi) {
          const id = url.searchParams.get("id");
          switch (action) {
            case "bootstrap":
              return ok({ me, projects: [], categories: [], can_post: Number(canPost), lang: "en" });
            case "dm_conversations":
              return ok({ conversations: [
                { id: groupId, members, last: history, unread: 0 },
                { id: botId, members: [bot], last: "Fixture bot message", unread: 0 },
              ] });
            case "dm_thread":
              if (![groupId, botId].includes(id)) return route.abort();
              return ok({
                members: id === groupId ? members : [bot],
                max_id: 100,
                messages: [{
                  id: 100, sender: id === groupId ? ada : bot,
                  body: id === groupId ? history : "Fixture bot message",
                  lang: "en", created_at: 1700000000,
                }],
              });
            case "ping_recipients":
              return ok({ recipients: url.searchParams.get("q") === guest.name ? [guest] : [] });
            case "dm_poll":
              return ok({ last_id: 100 });
            case "dm_unread":
              return ok({ unread: 0 });
            case "notif_poll":
              return ok({ items: [] });
            default:
              return route.abort();
          }
        }

        if (url.origin === origin && request.isNavigationRequest() &&
            [groupId, botId].some((id) => url.pathname === `${dmPath}/${me.id}/${id}`)) {
          return route.fulfill({ body: html, contentType: "text/html" });
        }
        const file = url.pathname.split("/").at(-1);
        if (assets.has(file) && ["script", "stylesheet"].includes(request.resourceType()) &&
            [origin, "https://fast.decentespresso.com"].includes(url.origin)) {
          return route.fulfill({
            body: source(file),
            contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
          });
        }
        return route.abort();
      });

      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      page.on("pageerror", (error) => pageErrors.push(error.message));
      const thread = page.locator(".ping-thread");
      const roster = thread.locator(".th-people");
      const invite = thread.getByRole("button", { name: /Invite/ });
      const chip = (person) => roster.locator(".th-member").filter({
        has: page.getByText(person.name, { exact: true }),
      });
      const removeButtons = roster.getByRole("button", { name: "Remove from conversation" });
      const guestRemove = chip(guest).getByRole("button", { name: "Remove from conversation" });
      const groupLabel = width === 390
        ? page.getByRole("combobox", { name: "Conversations" }).locator(`option[value="${groupId}"]`)
        : page.locator(`.ping-list a[href="#/pings/${groupId}"] .nm`);
      const groupHistory = thread.locator(".dm-body").getByText(history, { exact: true });
      const open = (id) => page.goto(`${origin}${dmPath}/${me.id}/${id}`);
      const assertRoster = async (...people) => {
        assert.deepEqual(await roster.locator(".th-mname").allTextContents(), people.map(({ name }) => name));
      };
      const confirmRemoval = async (accept) => {
        let prompt;
        page.once("dialog", async (dialog) => {
          prompt = dialog.message();
          if (accept) await dialog.accept();
          else await dialog.dismiss();
        });
        await guestRemove.click();
        assert.equal(prompt, `Remove ${guest.name}?`);
      };

      await open(groupId);
      await groupHistory.waitFor();
      await assertRoster(ada, lin);
      assert.equal(await removeButtons.count(), 2);
      await groupLabel.getByText(lin.name, { exact: false }).waitFor({ state: "attached" });

      await invite.click();
      const heading = page.getByRole("heading", { name: "Add people to this conversation" });
      const add = page.getByRole("button", { name: /^Add to conversation/ });
      const search = page.getByPlaceholder("Search owners or people by name / email…");
      const historyDays = page.getByRole("spinbutton");
      await heading.waitFor();
      assert.ok(await add.isDisabled());
      assert.equal(await historyDays.inputValue(), "1");
      await historyDays.fill("3");
      await search.fill(guest.name);
      await page.locator(".recipient-row").getByText(guest.name, { exact: true }).click();
      assert.equal(await add.textContent(), "Add to conversation (1)");

      const [deniedInvitation] = await Promise.all([
        page.waitForResponse((response) =>
          new URL(response.url()).searchParams.get("action") === "dm_invite"),
        page.locator(".toast").filter({ hasText: inviteDenied }).waitFor({ state: "attached" }),
        add.click(),
      ]);
      assert.equal(deniedInvitation.status(), 403);
      assert.ok(await heading.isVisible());
      assert.ok(await page.locator(".picker-chosen").getByText(guest.name, { exact: true }).isVisible());
      assert.equal(await historyDays.inputValue(), "3");
      await assertRoster(ada, lin);
      assert.deepEqual(writes, [inviteFields]);

      inviteAllowed = true;
      await add.click();
      await heading.waitFor({ state: "hidden" });
      await chip(guest).waitFor();
      await groupLabel.getByText(guest.name, { exact: false }).waitFor({ state: "attached" });
      await assertRoster(ada, lin, guest);
      assert.ok(await groupHistory.isVisible());

      await confirmRemoval(false);
      assert.deepEqual(writes, [inviteFields, inviteFields]);
      await assertRoster(ada, lin, guest);

      await confirmRemoval(true);
      await page.getByText(removeDenied, { exact: true }).waitFor();
      await assertRoster(ada, lin, guest);

      removeAllowed = true;
      removalDisconnected = true;
      const failed = page.waitForEvent("requestfailed", {
        predicate: (request) => new URL(request.url()).searchParams.get("action") === "dm_remove",
      });
      await confirmRemoval(true);
      await failed;
      await page.getByText("Failed to fetch", { exact: true }).waitFor();
      await assertRoster(ada, lin, guest);

      removalDisconnected = false;
      await confirmRemoval(true);
      await chip(guest).waitFor({ state: "detached" });
      await groupLabel.getByText(guest.name, { exact: false }).waitFor({ state: "detached" });
      await assertRoster(ada, lin);
      assert.ok(await groupHistory.isVisible());

      await open(botId);
      await chip(bot).waitFor();
      await assertRoster(bot);
      assert.equal(await invite.count(), 0);

      canPost = false;
      await open(groupId);
      await groupHistory.waitFor();
      await assertRoster(ada, lin);
      assert.equal(await invite.count(), 0);
      assert.equal(await removeButtons.count(), 0);

      assert.deepEqual(writes, [inviteFields, inviteFields, removeFields, removeFields, removeFields]);
      assert.deepEqual(unexpectedWrites, []);
      assert.deepEqual(pageErrors, []);
      console.log(`${width}px: roster updates, permission gates, rejected writes, and retry passed with intercepted traffic.`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";
import { expect } from "playwright/test";
import { connectAndroidFixture } from "./helpers/android-webview.mjs";
import { launchWindowsFixture } from "./helpers/windows-webview.mjs";
import { touchButton } from "./helpers/touch-button.mjs";
import { html, assets } from "./helpers/pinned-spa.mjs";

const origin = "https://decentespresso.com";
const dmPath = "/dcamp/dm";
const apiPath = "/support/dcamp/api.adp";

const me = { id: 1, name: "Fixture Member" };
const people = [
  { id: 2, name: "Fixture Ada" },
  { id: 3, name: "Fixture Lin" },
];
const conversations = people.map((person, index) => ({
  id: 21 + index,
  members: [person],
  last: `Fixture message from ${person.name}`,
  unread: index === 0 ? 12 : 0,
}));
const threads = new Map(conversations.map((conversation, index) => {
  const message = {
    id: 101 + index,
    sender: people[index],
    body: conversation.last,
    lang: "en",
    created_at: Math.floor(Date.now() / 1000),
  };
  return [String(conversation.id), {
    members: conversation.members,
    messages: [message],
    max_id: message.id,
  }];
}));
const historyId = String(conversations[0].id);
const historyThread = threads.get(historyId);
const latest = historyThread.messages[0];
const historyMessage = (id, body) => ({ ...latest, id, body, created_at: latest.created_at - 60 });
const anchor = historyMessage(74, "Fixture repeated message");
const olderPages = [
  [historyMessage(75, anchor.body), historyMessage(76, "Fixture older message")],
  [historyMessage(73, "Fixture oldest message"), anchor],
];
// Make the initial slice scrollable at both viewport widths.
historyThread.messages.unshift(...Array.from({ length: 24 }, (_, index) =>
  historyMessage(77 + index, `Fixture recent message ${index + 1}`),
));
historyThread.has_more = true;
historyThread.messages[5].mine = true;
const tableMessage = historyThread.messages[6];
tableMessage.mine = true;
tableMessage.body = "<table><tbody>" + "<tr><td>External links</td><td>Opens a dismissible browser view.</td><td>Uses the system-browser fallback.</td></tr>".repeat(16) + "</tbody></table>";
const cursorFor = (message) => [String(message.created_at), String(message.id), "40"];
const expectedCursors = [cursorFor(historyThread.messages[0]), cursorFor(olderPages[0][0])];
const incoming = { ...latest, id: latest.id + 10, body: "Fixture incoming message" };

const android = await connectAndroidFixture();
const native = android ?? await launchWindowsFixture();
const browser = native?.browser ?? await launchOfflineBrowser();

const requestedThreads = new Set();
const unexpectedWrites = [];
const pageErrors = [];
let widths;

try {
  // The native page stays intercepted until shutdown. Windows resizes to wide
  // within its compact scenario, while offline widths use separate contexts.
  widths = native ? [android ? await android.page.evaluate(() => innerWidth) : 390] : [1280, 390];
  for (const width of widths) {
    const requestedCursors = [];
    const openedThreads = [];
    const listRequests = [];
    let longConversationList = false;
    let historyRead = false;
    let incomingAvailable = false;
    let holdOlder = false;
    let releaseOlder;
    const incomingRequests = [];
    const context = native?.page.context() ?? await browser.newContext({
      viewport: { width, height: 844 },
      serviceWorkers: "block",
    });
    const routes = native?.page ?? context;
    try {
      // Serve the pinned SPA and fixture API entirely through interception.
      await routes.routeWebSocket("**/*", (socket) => socket.close());
      await routes.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const action = url.searchParams.get("action");

        if (request.method() !== "GET") {
          const body = new URLSearchParams(request.postData());
          if (url.origin === origin && url.pathname === apiPath &&
              request.method() === "POST" && action === "ui_prefs_save" &&
              body.get("name") === "dcamp_last_dm" && threads.has(body.get("value"))) {
            return route.fulfill({ json: { ok: true } });
          }
          unexpectedWrites.push(`${request.method()} ${action || url.pathname}`);
          return route.abort();
        }

        if (url.origin === origin && url.pathname === apiPath) {
          const id = url.searchParams.get("id");
          let data;
          switch (action) {
            case "bootstrap":
              data = { me, projects: [], categories: [], can_post: 1, lang: "en" };
              break;
            case "projects":
              data = { projects: [] };
              break;
            case "dm_conversations": {
              const { q, offset, limit } = Object.fromEntries(url.searchParams);
              listRequests.push({ q, offset });
              const pool = longConversationList
                ? [...Array.from({ length: 32 }, (_, index) => ({
                  id: 300 + index, members: [{ id: 400 + index, name: `Fixture contact ${index + 1}` }],
                  last: "Earlier conversation", unread: 0,
                })), ...conversations]
                : conversations;
              const matches = pool.filter(conversation =>
                !q || conversation.members.some(person => person.name.toLowerCase().includes(q.toLowerCase())));
              const start = Number(offset || 0);
              const end = start + Number(limit || 30);
              data = { has_more: end < matches.length, conversations: matches.slice(start, end).map((conversation) =>
                historyRead && conversation.id === Number(historyId)
                  ? { ...conversation, unread: 0 }
                  : conversation,
              ) };
              break;
            }
            case "dm_thread":
              if (id === historyId && (url.searchParams.has("bca") || url.searchParams.has("bid"))) {
                const cursor = ["bca", "bid", "limit"].map((key) => url.searchParams.get(key));
                requestedCursors.push(cursor);
                const index = expectedCursors.findIndex((expected) =>
                  expected.every((value, key) => value === cursor[key]),
                );
                if (index >= 0) {
                  if (holdOlder) {
                    holdOlder = false;
                    await new Promise(resolve => { releaseOlder = resolve; });
                  }
                  data = {
                    ...historyThread,
                    messages: olderPages[index],
                    has_more: index < olderPages.length - 1,
                  };
                }
                break;
              }
              data = threads.get(id);
              if (id === historyId) {
                historyRead = true;
                if (incomingAvailable) {
                  incomingRequests.push("dm_thread");
                  data = { ...data, messages: [...data.messages, incoming], max_id: incoming.id };
                }
              }
              if (data) {
                requestedThreads.add(`${width}:${id}`);
                openedThreads.push(id);
              }
              break;
            case "dm_poll":
              if (threads.has(id)) {
                if (id === historyId && incomingAvailable) incomingRequests.push("dm_poll");
                data = { last_id: id === historyId && incomingAvailable ? incoming.id : threads.get(id).max_id };
              }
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

        const file = url.pathname.split("/").at(-1);
        if (url.origin === origin && request.isNavigationRequest() &&
            (url.pathname === "/dcamp/" || url.pathname === dmPath || /^\/dcamp\/dm\/\d+\/\d+$/.test(url.pathname))) {
          return route.fulfill({ body: html, contentType: "text/html" });
        }
        if (assets.has(file) && ["script", "stylesheet"].includes(request.resourceType()) &&
            [origin, "https://fast.decentespresso.com"].includes(url.origin)) {
          return route.fulfill(assets.get(file));
        }
        return route.abort();
      });

      const page = native?.page ?? await context.newPage();
      if (native && !android) {
        await context.clearCookies();
        await page.setViewportSize({ width, height: 844 });
      }
      page.setDefaultTimeout(5000);
      page.on("pageerror", (error) => pageErrors.push(error.message));

      async function installOverlay() {
        await context.addInitScript({
          content: "const dcampForumPage = true;\n" + [
            "../src-tauri/src/compact-conversations.js",
            "../frontend/dcamp-back-navigation.js",
            "../src-tauri/src/ios-compact-dm.js",
            "../src-tauri/src/ios-composer-controls.js",
            "../src-tauri/src/dm-history.js",
            "../src-tauri/src/composer-caret.js",
          ].map(path => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n"),
        });
      }
      const wide = width > 960;
      if (!native && wide) await installOverlay();
      await page.goto(origin + dmPath);
      await page.getByRole("heading", { name: "Direct Messages" }).waitFor();

      const list = page.locator(".ping-list");
      const picker = page.getByRole("combobox", { name: "Conversations" });
      const thread = page.locator(".ping-thread");
      const [first, second] = conversations;
      const scroll = thread.locator(".ping-scroll");
      const row = (message) => scroll.locator(`#dm-${message.id}`);
      const position = (message) => row(message).evaluate((element) => {
        const viewport = element.closest(".ping-scroll");
        return element.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
      });
      const assertPosition = async (message, previous, behavior) => {
        const current = await position(message);
        assert.ok(Math.abs(current - previous) <= 1,
          `${width}px ${behavior}: message ${message.id} moved from ${previous}px to ${current}px`);
      };
      // The iOS DM view also anchors at the newest message on a normal open.
      // An exact message permalink is a separate entry point checked below.
      const waitForEnd = async () => {
        await page.waitForFunction(() => {
          const viewport = document.querySelector(".ping-scroll");
          return viewport && viewport.scrollHeight > viewport.clientHeight &&
            viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= 1;
        });
        assert.ok(await row(latest).evaluate((element) => {
          const viewport = element.closest(".ping-scroll").getBoundingClientRect();
          const message = element.getBoundingClientRect();
          return message.top >= viewport.top && message.bottom <= viewport.bottom;
        }), "The newest message must be visible at the end of the thread");
      };
      const message = (conversation) => thread.locator(".dm-body").getByText(
        conversation.last, { exact: true },
      );

      const toolbarBack = page.getByRole("button", { name: "Go back", exact: true });

      async function checkWideConversations() {
        const firstLink = list.getByRole("link", { name: /Fixture Ada/ });
        const secondLink = list.getByRole("link", { name: /Fixture Lin/ });
        for (const [link, conversation] of [[firstLink, first], [secondLink, second]]) {
          await link.click();
          await message(conversation).waitFor();
          if (conversation === first) await waitForEnd();
          await firstLink.waitFor();
          await secondLink.waitFor();
          const listBounds = await list.boundingBox();
          const threadBounds = await thread.boundingBox();
          assert.ok(listBounds && threadBounds && listBounds.x + listBounds.width <= threadBounds.x,
            "The conversation list must remain beside the open thread");
          assert.equal(await picker.isVisible(), false);
        }
        await toolbarBack.click();
        await expect(message(first)).toBeVisible({ timeout: 1500 });
        await expect(page).toHaveURL(`${origin}${dmPath}/${me.id}/${first.id}`);
        await expect(list).toBeVisible();
        console.log("Wide view: toolbar Back restored the first thread beside the conversation list.");
      }

      if (wide) {
        const firstLink = list.getByRole("link", { name: /Fixture Ada/ });
        await firstLink.locator(".pip").getByText(String(first.unread), { exact: true }).waitFor();
        await checkWideConversations();
      } else if (!native || width > 640) {
        await picker.waitFor();
        await picker.locator(`option[value="${first.id}"]`).getByText(`(${first.unread})`).waitFor({ state: "attached" });
        assert.equal(await list.isVisible(), false);
        await picker.selectOption(String(first.id));
        await message(first).waitFor();
        await waitForEnd();

        const draft = "Fixture draft kept unsent";
        const editor = thread.locator("trix-editor");
        await editor.fill(draft);
        await page.waitForFunction(({ id, draft }) => {
          const stored = JSON.parse(localStorage.getItem(`dcamp_draft_dm_${id}`));
          return stored?.body.includes(draft);
        }, { id: first.id, draft });

        await picker.selectOption(String(second.id));
        await message(second).waitFor();
        assert.equal((await editor.innerText()).trim(), "");
        await picker.selectOption(String(first.id));
        await message(first).waitFor();
        await expect(editor).toHaveText(draft);
        assert.equal(await thread.locator(".dm-body").getByText(draft, { exact: true }).count(), 0);
        console.log(`Compact (${width}px): the picker opened both threads and restored the unsent draft only in its original conversation.`);
      }

      const simulateIphone = !native && width <= 640;
      if (!native && !wide) await installOverlay();
      await page.goto(`${origin}${dmPath}/${me.id}/${historyId}`);
      const rowIds = () => scroll.locator(".dm-row").evaluateAll((rows) => rows.map((row) => row.id));
      const ids = (messages) => messages.map(({ id }) => `dm-${id}`);
      await message(first).waitFor();
      await waitForEnd();
      if (simulateIphone) {
        const restored = thread.locator(".ping-compose trix-editor");
        await expect(restored).toHaveText("Fixture draft kept unsent");
        await restored.click();
        await expect(restored).toBeFocused();
        const bold = thread.locator('.ping-compose [data-trix-attribute="bold"]');
        const boldActive = () => restored.evaluate(editor => Boolean(editor.editor.attributeIsActive("bold")));
        await touchButton(bold, 40);
        assert.equal(await boldActive(), false);
        await touchButton(bold);
        assert.equal(await boldActive(), true);
        await touchButton(bold);
        await restored.blur();
      }
      assert.deepEqual(await rowIds(), ids(historyThread.messages));
      for (const [index, messages] of olderPages.entries()) {
        const previousFirst = index === 0 ? historyThread.messages[0] : olderPages[index - 1][0];
        const moveWhileLoading = !native && wide && index === 0;
        holdOlder = moveWhileLoading;
        let previous = await row(previousFirst).evaluate((element) => {
          const viewport = element.closest(".ping-scroll");
          viewport.scrollTop = 0;
          return element.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
        });
        if (moveWhileLoading) {
          await expect.poll(() => Boolean(releaseOlder)).toBe(true);
          previous = await row(previousFirst).evaluate(element => {
            const viewport = element.closest(".ping-scroll");
            viewport.scrollTop = 140;
            return element.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
          });
          releaseOlder();
        }
        await scroll.locator(`#dm-${messages[0].id}`).waitFor();
        await assertPosition(previousFirst, previous, "older pagination");
        const loadedHistory = olderPages.slice(0, index + 1).reverse().flat();
        assert.deepEqual(await rowIds(), ids([...loadedHistory, ...historyThread.messages]));
        assert.deepEqual(requestedCursors, expectedCursors.slice(0, index + 1));
      }

      const reading = historyThread.messages[5];
      if (!native && wide) {
        const editor = thread.locator(".ping-compose trix-editor");
        await editor.click();
        await expect(editor).toBeFocused();
        const originalDraft = await editor.evaluate(element => element.innerHTML);
        await editor.press("End");
        for (let i = 0; i < 8; i++) await editor.press("Enter");
        await page.keyboard.insertText("Last draft line");
        // Reproduce WebKit leaving the active line below the scrolling editor.
        const { clipped, ...outerScroll } = await editor.evaluate(element => {
          // Start with the whole composer in view so the browser's own caret
          // reveal cannot scroll the page toward a partly obscured editor.
          window.scrollTo({ top: document.scrollingElement.scrollHeight, behavior: "instant" });
          element.scrollTop = 0;
          const caret = getSelection().getRangeAt(0).getBoundingClientRect();
          const bottom = element.getBoundingClientRect().top + element.clientTop + element.clientHeight;
          element.dispatchEvent(new InputEvent("input", { bubbles: true }));
          return {
            clipped: caret.bottom > bottom + 1,
            page: window.scrollY, history: document.querySelector(".ping-scroll").scrollTop,
          };
        });
        assert.equal(clipped, true, "the active line starts outside the editor viewport");
        await expect.poll(() => editor.evaluate(element => {
          const caret = getSelection().getRangeAt(0).getBoundingClientRect();
          const bottom = element.getBoundingClientRect().top + element.clientTop + element.clientHeight;
          return caret.height > 0 && caret.bottom <= bottom + 1 && element.scrollTop > 0;
        })).toBe(true);
        assert.deepEqual(await page.evaluate(() => ({
          page: window.scrollY, history: document.querySelector(".ping-scroll").scrollTop,
        })), outerScroll);
        // Return splits an existing line. Trix handles this edit itself, so
        // the browser does not necessarily emit a native input event.
        await editor.evaluate(element => {
          element.editor.loadHTML(Array.from({ length: 14 }, (_, index) =>
            `<div>Fixture line ${index}: split this existing text</div>`).join(""));
          const offset = element.editor.getDocument().toString().indexOf("split this", 260);
          element.editor.setSelectedRange(offset + 5);
        });
        await page.keyboard.press("Enter");
        assert.match(await editor.evaluate(element => element.editor.getDocument().toString()), /split\n/);
        // Simulate a post-render clipping reset after the browser has settled.
        await editor.evaluate(async element => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          element.scrollTop = 0;
          element.dispatchEvent(new Event("trix-change", { bubbles: true }));
        });
        await expect.poll(() => editor.evaluate(element => {
          const selection = getSelection();
          const caret = selection.getRangeAt(0).getBoundingClientRect();
          const top = element.getBoundingClientRect().top + element.clientTop;
          return caret.height > 0 && caret.top >= top - 1 && caret.bottom <= top + element.clientHeight + 1;
        }), { message: "Return in existing text keeps the active line visible" }).toBe(true);
        await editor.evaluate(element => {
          const lines = Array.from({ length: 12 }, (_, index) => `<div>Fixture message line ${index}</div>`);
          element.editor.loadHTML(lines.join(""));
          const end = element.editor.getDocument().getLength() - 1;
          element.editor.setSelectedRange(end);
        });
        await page.keyboard.press("Enter");
        const clippedAfterReturn = await editor.evaluate(element => {
          const { anchorNode, anchorOffset } = getSelection();
          const lineBreak = anchorNode?.childNodes[anchorOffset];
          element.scrollTop = 0;
          const bottom = element.getBoundingClientRect().top + element.clientTop + element.clientHeight;
          element.dispatchEvent(new Event("trix-change", { bubbles: true }));
          return lineBreak?.nodeName === "BR" && lineBreak.getBoundingClientRect().bottom > bottom;
        });
        assert.equal(clippedAfterReturn, true);
        await expect.poll(() => editor.evaluate(element => {
          const { anchorNode, anchorOffset } = getSelection();
          const lineBreak = anchorNode?.childNodes[anchorOffset];
          const top = element.getBoundingClientRect().top + element.clientTop;
          return lineBreak?.nodeName === "BR" &&
            lineBreak.getBoundingClientRect().bottom <= top + element.clientHeight + 1;
        }), { message: "Return at the end reveals the blank line before any typing" }).toBe(true);
        await editor.evaluate((element, html) => element.editor.loadHTML(html), originalDraft);
        await editor.blur();
      }
      if (simulateIphone) {
        const editor = thread.locator(".ping-compose trix-editor");
        await expect(page.locator("#topbar")).toHaveCSS("position", "sticky");
        const layout = await thread.evaluate(element => ({
          bottom: element.getBoundingClientRect().bottom + window.scrollY,
          height: window.innerHeight,
          history: element.querySelector(".ping-scroll").clientHeight,
        }));
        assert.ok(Math.abs(layout.height - layout.bottom) <= 14);
        assert.ok(layout.history > layout.height * 0.45);
        const table = row(tableMessage).locator("table");
        assert.ok(await table.evaluate(element => element.scrollWidth > element.clientWidth));
        await editor.click();
        await expect(editor).toBeFocused();
        await editor.blur();
        const actions = row(reading).getByRole("button", { name: "Actions" });
        await expect(actions).toHaveCSS("opacity", "1");
        await touchButton(actions);
        const menuBox = await row(reading).locator(".am-list").boundingBox();
        const paneBox = await scroll.boundingBox();
        assert.ok(menuBox.x >= paneBox.x && menuBox.x + menuBox.width <= paneBox.x + paneBox.width);
        await touchButton(row(reading).getByRole("button", { name: "Edit", exact: true }));
        await expect(row(reading).locator("trix-editor")).toHaveText(reading.body);
        await touchButton(row(reading).getByRole("button", { name: "Cancel", exact: true }));
        await expect(row(reading).locator("trix-editor")).toHaveCount(0);
      }
      await row(reading).evaluate((element) => element.scrollIntoView({ block: "center" }));
      const previous = await position(reading);
      assert.ok(await scroll.evaluate((element) =>
        element.scrollHeight - element.clientHeight - element.scrollTop > 80));
      incomingAvailable = true;
      await row(incoming).waitFor();
      assert.deepEqual(incomingRequests, ["dm_poll", "dm_thread"]);
      await assertPosition(reading, previous, "incoming poll");
      incomingAvailable = false;

      requestedCursors.length = 0;
      await page.goto(`${origin}${dmPath}/${me.id}/${historyId}?m=${anchor.id}`);
      const target = scroll.locator(`#dm-${anchor.id}.flash`);
      await target.waitFor();
      assert.equal(await target.locator(".dm-body").innerText(), anchor.body);
      assert.deepEqual(await scroll.locator(".dm-row.flash").evaluateAll((rows) =>
        rows.map((row) => row.id)), ids([anchor]));
      assert.deepEqual(requestedCursors, expectedCursors);
      console.log(`Width ${width}: an unread thread opened at the newest message, both older pages held the viewport, an incoming poll held the reading position, and the direct link highlighted the exact message.`);

      if (width <= 640) {
        await page.goto(origin + "/dcamp/");
        openedThreads.length = 0;
        await page.locator(".dm-card").click();
        await expect(page).toHaveURL(origin + dmPath);
        await list.getByRole("searchbox", { name: "Find a person…" }).waitFor();
        const firstLink = list.getByRole("link", { name: /Fixture Ada/ });
        const secondLink = list.getByRole("link", { name: /Fixture Lin/ });
        await secondLink.waitFor();
        assert.deepEqual(openedThreads, [], "Opening Direct Messages must leave the last thread unread");
        await expect(thread).toBeHidden();

        await firstLink.click();
        await message(first).waitFor();
        const editor = thread.locator("trix-editor");
        const draft = "Fixture draft kept unsent";
        if (native) {
          await editor.fill(draft);
          await page.waitForFunction(({ id, draft }) =>
            JSON.parse(localStorage.getItem(`dcamp_draft_dm_${id}`))?.body.includes(draft),
          { id: first.id, draft });
        }
        await expect(editor).toHaveText(draft);
        await expect(picker).toBeHidden();
        await expect(list).toBeHidden();
        if (android) {
          if (android.keyboardVisible()) {
            android.back();
            await expect.poll(android.keyboardVisible).toBe(false);
          }
          android.back();
        } else {
          await toolbarBack.click();
        }
        await expect(page).toHaveURL(origin + dmPath);
        await secondLink.click();
        await message(second).waitFor();
        await expect(editor).toHaveText("");
        await page.goBack();
        await expect(page).toHaveURL(origin + dmPath);
        await firstLink.click();
        await expect(editor).toHaveText(draft);
        assert.deepEqual(openedThreads, [String(first.id), String(second.id), String(first.id)]);

        longConversationList = true;
        await page.goBack();
        const filter = list.getByRole("searchbox", { name: "Find a person…" });
        await filter.fill("fixture");
        await expect.poll(() => listRequests.at(-1)?.q).toBe("fixture");
        await list.getByRole("button", { name: /Show more/ }).click();
        await expect(list.locator(".conv")).toHaveCount(34);
        assert.ok(listRequests.some(({ q, offset }) => q === "fixture" && offset === "30"));
        await firstLink.scrollIntoViewIfNeeded();
        const previousListScroll = await list.evaluate(el => el.scrollTop);
        assert.ok(previousListScroll > 0);
        await firstLink.click();
        await expect(editor).toHaveText(draft);
        await toolbarBack.click();
        await expect(filter).toHaveValue("fixture");
        await expect(list.locator(".conv")).toHaveCount(34);
        await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeCloseTo(previousListScroll, 0);

        if (!android) {
          longConversationList = false;
          await page.setViewportSize({ width: 1280, height: 844 });
          await page.goto(origin + dmPath);
          await expect(page).toHaveURL(`${origin}${dmPath}/${me.id}/${first.id}`);
          await checkWideConversations();
        }
        console.log("Compact native view: Home opened the list, and Back retained the filter, loaded pages, scroll position, and thread drafts.");
      }
    } finally {
      releaseOlder?.();
      if (!native) await context.close();
    }
  }
} finally {
  if (native) await native.close();
  else await browser.close();
}

assert.deepEqual([...requestedThreads].sort(), widths.flatMap(width => [`${width}:21`, `${width}:22`]).sort());
assert.deepEqual(unexpectedWrites, []);
assert.deepEqual(pageErrors, []);
console.log("All traffic intercepted. Both threads fetched in each session, with zero send attempts or page errors.");

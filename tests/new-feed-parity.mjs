import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";
import { expect } from "playwright/test";
import { connectAndroidFixture } from "./helpers/android-webview.mjs";
import { launchWindowsFixture } from "./helpers/windows-webview.mjs";
import { html, assets } from "./helpers/pinned-spa.mjs";

const origin = "https://decentespresso.com";
const homePath = "/dcamp/";
const apiPath = "/support/dcamp/api.adp";

const author = { id: 1, name: "Fixture Member" };
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const snapshot = Math.floor(Date.now() / 1000);
const topics = Array.from({ length: 32 }, (_, index) => ({
  mid: 100 + index,
  project_id: forum.id,
  slug: `fixture-topic-${index + 1}`,
  subject: `Unread fixture topic ${index + 1}`,
  latest_author: author,
  latest_at: snapshot - index * 60,
  forum: forum.name,
  unread: index % 3 + 1,
  first_unread_cid: 200 + index,
}));
const firstPage = topics.slice(0, 30);
const cursor = "fixture-page-two";
const failure = "Fixture pagination temporarily unavailable";
const countQuery = { limit: "1" };
const firstQuery = { limit: "30" };
const moreQuery = { limit: "30", before: cursor };
const newRequests = [];
let failNextPage = true;
let holdReturnRefresh = false;
const returnRefresh = Promise.withResolvers();

function newFeed(params) {
  newRequests.push(params);
  const total = { total_topics: topics.length, snapshot };
  if (params.limit === "1" && !params.before) {
    return { ...total, items: topics.slice(0, 1) };
  }
  if (params.limit === "30" && !params.before) {
    return { ...total, items: firstPage, next_cursor: cursor };
  }
  if (params.limit === "32" && !params.before) return { ...total, items: topics };
  if (params.limit === "30" && params.before === cursor) {
    if (failNextPage) {
      failNextPage = false;
      return { ok: false, error: failure };
    }
    // Overlap the page boundary to verify that the SPA does not duplicate a topic.
    return { ...total, items: topics.slice(firstPage.length - 1), next_cursor: null };
  }
  return { ok: false, error: "Unexpected fixture pagination parameters" };
}

const apiFixtures = {
  bootstrap: { me: author, projects: [forum], categories: [], lang: "en", bc_linked: 1, can_post: 1,
    ui_prefs: { dcamp_sidebar: "" } },
  projects: { projects: [forum] },
  categories: { categories: [] },
  home_summary_info: { hours: 24 },
  activity_unread: { unread: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
  activity_feed: { items: [] },
  dm_conversations: { conversations: [] },
  commons_item: { item: { kind: "app", slug: "fixture", title: "Fixture app", images: [] }, thread_id: 102 },
};

const android = await connectAndroidFixture();
const native = android ?? await launchWindowsFixture();
const browser = native?.browser ?? await launchOfflineBrowser();
try {
  const page = native?.page ?? await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(5000);
  const pageErrors = [];
  const writeRequests = [];
  const markedRead = [];
  const bulkReads = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  if (!native) {
    await page.addInitScript({ path: "frontend/dcamp-new-undo.js" });
    const diagnostics = readFileSync("src-tauri/src/diagnostics.js", "utf8");
    const anchors = readFileSync("frontend/dcamp-reply-anchor.js", "utf8");
    await page.addInitScript({ content: `
      window.fixtureDiagnostics = [];
      window.__TAURI_INTERNALS__ = { invoke: async (_, { request }) => {
        if (request.kind === "record") window.fixtureDiagnostics.push(request.event);
        return true;
      } };
      const dcampForumPage = true;
      const dcampNewIos = true;
      ${readFileSync("frontend/dcamp-back-navigation.js", "utf8")}
      ${readFileSync("src-tauri/src/mobile-new-gestures.js", "utf8")}
      ${diagnostics}
      ${readFileSync("src-tauri/src/thread-load-retry.js", "utf8")}
      ${anchors}
    ` });
  }

  // Fulfill locally or abort every request. The SPA never contacts the live service.
  await page.routeWebSocket("**/*", (socket) => socket.close());
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") {
      if (request.method() === "POST" && url.origin === origin && url.pathname === apiPath) {
        const action = url.searchParams.get("action");
        const params = new URLSearchParams(request.postData());
        if (action === "new_for_you_read" && params.has("items")) {
          markedRead.push(params.get("items"));
          return route.fulfill({ json: { ok: true } });
        }
        if (action === "activity_read" && params.get("ids") === "") {
          bulkReads.push("activity");
          return route.fulfill({ json: { ok: true } });
        }
        if (action === "new_for_you_read" && params.get("all") === "1" &&
            params.get("through") === String(snapshot)) {
          bulkReads.push("new");
          return route.fulfill({ json: { ok: true } });
        }
      }
      writeRequests.push(`${request.method()} ${url.pathname}`);
      return route.abort();
    }
    if (url.origin === origin && url.pathname === apiPath) {
      const { action, ...params } = Object.fromEntries(url.searchParams);
      if (action === "new_for_you" && params.limit === "32" && holdReturnRefresh) {
        await returnRefresh.promise;
      }
      const dockTopic = topics.slice(2, 10).find(topic =>
        params.id === String(topic.mid) && params.c === String(topic.first_unread_cid));
      const data = action === "new_for_you" ? newFeed(params) :
        action === "resolve_msg" && params.slug === topics[8].slug ? { id: topics[8].mid } :
        action === "message" && dockTopic ? {
          message: { id: dockTopic.mid, project_id: forum.id, slug: dockTopic.slug, author,
            subject: dockTopic.subject, body: "<p>Docked topic body</p>", created_at: snapshot },
          commons: dockTopic.mid === 102 ? { kind: "app", slug: "fixture" } : null,
          last_visit: snapshot - 1,
          comments: [
            { id: 99, author, body: "<p>Earlier reply</p>".repeat(20),
              created_at: dockTopic.mid === 102 ? snapshot - 2 : snapshot },
            { id: dockTopic.first_unread_cid, author, body: "<p>Docked unread reply</p>", created_at: snapshot + 1 },
          ],
        } :
        action === "message" && params.id === "130" && params.c === "230" ? {
          message: { id: 130, project_id: forum.id, slug: topics[30].slug, author,
            subject: topics[30].subject, body: "<p>Fixture topic</p>", created_at: snapshot },
          last_visit: snapshot + 6,
          comments: Array.from({ length: 16 }, (_, index) => ({
            id: index + 223, author, body: index + 223 === 230
              ? "<p>Long unread reply paragraph.</p>".repeat(40)
              : `<p>${"Fixture reply text. ".repeat(25)}</p>`,
            created_at: snapshot + index, lang: "en",
          })),
        } : apiFixtures[action];
      if (!data) return route.abort();
      return route.fulfill({ json: { ok: true, ...data } });
    }
    if (url.origin === origin && url.pathname === homePath && request.isNavigationRequest()) {
      return route.fulfill({ body: html, contentType: "text/html" });
    }
    const file = url.pathname.split("/").at(-1);
    if ([origin, "https://fast.decentespresso.com"].includes(url.origin) && assets.has(file)) {
      return route.fulfill(assets.get(file));
    }
    return route.abort();
  });

  await page.goto(origin + homePath);
  const newButton = page.locator(".nfy-go");
  const count = newButton.locator(".ra-pip");
  const panel = page.locator(".nfy-out");
  const rows = panel.locator(".nfy-row");
  const more = panel.getByRole("button", { name: "Load more", exact: true });
  const retry = panel.getByRole("button", { name: "Try again", exact: true });
  const error = panel.locator(".nfy-err");

  async function expectTopics(expected) {
    await expect(rows.locator(".act-title")).toHaveText(expected.map((topic) => topic.subject));
    await expect(rows.locator(".nfy-count")).toHaveText(expected.map((topic) => String(topic.unread)));
    await expect(count).toHaveText(String(topics.length));
    await expect(count).toBeVisible();
  }

  await expect(count).toHaveText(String(topics.length));
  assert.deepEqual(newRequests, [countQuery]);

  await newButton.click();
  await expectTopics(firstPage);
  await expect(more).toBeEnabled();

  await more.click();
  await expect(error).toContainText(failure);
  await expect(retry).toBeVisible();
  await expectTopics(firstPage);
  await expect(more).toBeEnabled();

  // Try again reloads the first page in the pinned SPA. Load more then reuses its cursor.
  await retry.click();
  await expect(error).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  await expectTopics(firstPage);
  await expect(more).toBeEnabled();

  await more.click();
  await expectTopics(topics);
  await expect(rows.last().locator(".nfy-a")).toHaveAttribute("href", "#/message/131?c=231");
  await expect(more).toHaveCount(0);
  await expect(error).toHaveCount(0);
  assert.deepEqual(newRequests, [countQuery, firstQuery, moreQuery, firstQuery, moreQuery]);
  const unread = rows.nth(30).locator(".nfy-a");
  const neighbor = panel.locator('.nfy-row[data-id="t129"] .nfy-a');
  await unread.evaluate(row => row.scrollIntoView({ block: "center" }));
  const top = () => neighbor.evaluate(row => row.getBoundingClientRect().top);
  const previousTop = await top();
  await unread.click();
  await expect(page).toHaveURL(`${origin}/dcamp/${forum.slug}/${topics[30].slug}/230`);
  const firstUnread = page.locator("#c-230.flash");
  await expect(firstUnread).toBeInViewport();
  const expectAligned = locator => expect.poll(() => locator.evaluate(target => {
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop);
    const toolbar = document.getElementById("topbar").getBoundingClientRect().bottom;
    return Math.abs(target.getBoundingClientRect().top - Math.max(margin, toolbar));
  })).toBeLessThanOrEqual(2);
  const divider = page.locator("#since-last-visit");
  await expectAligned(divider);
  if (!native) {
    const events = await page.evaluate(() => window.fixtureDiagnostics);
    const selection = events.find(event => event.kind === "new_topic");
    const landing = events.find(event => event.kind === "landing");
    assert.equal(selection?.topic, 130);
    assert.equal(selection?.reply, 230);
    assert.equal(selection.feedReply, 230);
    assert.equal(selection.unreadCount, 1);
    const response = events.find(event => event.kind === "thread_response");
    assert.equal(response.reply, 230);
    assert.equal(response.targetPresent, true);
    assert.equal(response.hasVisit, true);
    assert.equal(response.unreadReply, 230);
    assert.equal(response.returnedCount, 16);
    assert.ok(response.durationMs >= 0);
    assert.ok(events.some(event => event.kind === "divider" && event.dividerPresent && event.unreadReply === 230));
    assert.equal(landing?.topic, 130);
    assert.equal(landing?.reply, 230);
    assert.equal(landing?.unreadReply, 230);
    assert.ok(landing.dividerTop >= landing.toolbarBottom && landing.dividerTop <= landing.toolbarBottom + 20);
    assert.ok(landing.sequence > selection.sequence);
    assert.equal(landing.redirected, true);
    const call = events.find(event => event.kind === "scroll_call" && event.method === "into_view");
    assert.equal(call?.source, "spa");
    assert.equal(call.toDivider, true);
    assert.equal(call.scrollY, landing.scrollY);
    assert.ok(call.sequence < landing.sequence);
    await firstUnread.evaluate(reply => {
      const image = document.createElement("img");
      image.hidden = true;
      reply.parentNode.prepend(image);
      image.dispatchEvent(new Event("load"));
      const second = image.cloneNode();
      image.after(second);
      second.dispatchEvent(new Event("load"));
    });
    await page.waitForFunction(() => window.fixtureDiagnostics.some(event => event.source === "app_image"));
    assert.equal(await page.evaluate(() =>
      window.fixtureDiagnostics.filter(event => event.source === "app_image").length), 1);
    await page.mouse.move(450, 350);
    await page.mouse.wheel(0, 160);
    await page.waitForFunction(() => window.fixtureDiagnostics.some(event =>
      event.kind === "scroll_idle" && event.input === "wheel"));
    const movement = await page.evaluate(() => {
      window.scrollBy(0, -100);
      return window.fixtureDiagnostics.at(-1);
    });
    assert.equal(movement.source, "unknown");
    assert.equal(movement.method, "by");
    assert.equal(movement.beforeY - movement.scrollY, 100);
    assert.ok(movement.inputAgeMs >= 0);
    assert.ok(!JSON.stringify(events).includes("Long unread reply paragraph"));
  }
  if (android) {
    const editor = page.locator(".composer trix-editor");
    await editor.fill("Unsent Android reply");
    const draft = () => editor.evaluate(element => ({
      text: element.textContent,
      selection: element.editor.getSelectedRange(),
    }));
    const textWidth = () => page.locator(".msg-detail h1").evaluate(heading => {
      const range = document.createRange();
      const text = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT).nextNode();
      range.setStart(text, 0);
      range.setEnd(text, 6);
      return range.getBoundingClientRect().width;
    });
    await editor.evaluate(element => element.editor.setSelectedRange([7, 14]));
    const before = await draft();
    const width = await textWidth();
    assert.deepEqual(before.selection, [7, 14]);
    await android.withFontScale(1.8, async () => {
      await expect.poll(textWidth).toBeGreaterThan(width * 1.2);
      assert.deepEqual(await draft(), before);
    });
    await expect.poll(textWidth).toBeCloseTo(width, 0);
    await editor.fill("");
    if (android.keyboardVisible()) {
      android.back();
      await expect.poll(android.keyboardVisible).toBe(false);
      await expect(page.locator("#c-230")).toBeAttached();
    }
    android.back();
  } else {
    holdReturnRefresh = true;
    await page.getByRole("button", { name: "Go back" }).press("Enter");
  }
  await expect(newButton).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#app")).not.toHaveClass(/dcamp-prototype-back-pending/);
  await expect.poll(async () => Math.abs(await top() - previousTop)).toBeLessThanOrEqual(12);
  if (!native) {
    assert.equal(await page.evaluate(() => history.state.dcampPrototypeListPosition.rows), topics.length);
    assert.deepEqual(await page.evaluate(() => window.fixtureDiagnostics.map(event => event.kind)
      .filter(kind => kind === "back" || kind === "history")), ["back", "history"]);
  }
  await expect(panel.locator('.nfy-row[data-id="t130"]')).toHaveCount(0);
  if (!android) {
    const focusedRow = panel.locator(".nfy-a:focus");
    await expect(focusedRow).toBeInViewport();
    const originalRow = await focusedRow.elementHandle();
    returnRefresh.resolve();
    await expect.poll(() => originalRow.evaluate(row => row.isConnected)).toBe(false);
    await expect(focusedRow).toBeInViewport();
  }
  const first = panel.locator(`.nfy-row[data-id="t${topics[0].mid}"]`);
  const mark = first.getByRole("button", { name: "Mark read", exact: true });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await page.clock.install();
  await mark.press("Enter");
  await expect(first).toBeHidden();
  await expect(undo).toBeFocused();
  assert.deepEqual(markedRead, []);
  // Android WebView 91 has no Array.prototype.at.
  await page.evaluate(() => {
    Object.defineProperty(Array.prototype, "at", { value: undefined });
  });
  await undo.press("Enter");
  await expect(first).toBeVisible();
  await expect(mark).toBeFocused();
  await page.clock.runFor(4500);
  assert.deepEqual(markedRead, []);
  for (const shortcut of ["Meta+z", "Control+z"]) {
    await mark.press("Enter");
    await expect(undo).toBeFocused();
    const field = await page.evaluateHandle(() =>
      document.body.appendChild(document.createElement("textarea")));
    await field.focus();
    await page.keyboard.press(shortcut);
    await expect(first).toBeHidden();
    await field.evaluate((element) => element.remove());
    await undo.focus();
    await page.keyboard.press(shortcut);
    await expect(first).toBeVisible();
    await expect(mark).toBeFocused();
  }
  assert.deepEqual(markedRead, []);
  await mark.press("Enter");
  await page.clock.runFor(1000);
  const second = panel.locator(`.nfy-row[data-id="t${topics[1].mid}"]`);
  await second.getByRole("button", { name: "Mark read", exact: true }).press("Enter");
  await page.clock.runFor(3600);
  await expect.poll(() => markedRead).toEqual([`${topics[0].mid}:${topics[0].latest_at}`]);
  await expect(first).toHaveCount(0);
  await expect(second).toBeHidden();
  await page.clock.runFor(1000);
  await expect.poll(() => markedRead).toEqual(topics.slice(0, 2).map(topic =>
    `${topic.mid}:${topic.latest_at}`));
  await expect(second).toHaveCount(0);
  if (!native) {
    await page.setViewportSize({ width: 390, height: 820 });
    await page.goto(origin + homePath);
    await newButton.click();
    // Use separate topics so the SPA's saved reading anchors don't affect
    // the fresh unread landing in the docked fixture below.
    await rows.nth(6).locator(".nfy-a").click();
    await expect(page.locator("#c-206.flash")).toBeInViewport();
    const swipe = (x, y, selector = "#c-206") => page.locator(selector).evaluate((target, [x, y]) => {
      for (const type of ["touchstart", "touchmove", "touchend"]) {
        const point = type === "touchstart" ? { clientX: 300, clientY: 180 } : { clientX: x, clientY: y };
        target.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
          touches: type === "touchend" ? [] : [point], changedTouches: [point],
        }));
      }
    }, [x, y]);
    await swipe(190, 340);
    await swipe(250, 180);
    await expect(page.locator(".dcamp-next-topic")).toHaveCount(0);
    await expect(page.locator("#app")).toHaveCSS("translate", "none");
    await expect(page).toHaveURL(/fixture-topic-7\/206$/);
    if (browser.browserType().name() === "chromium") {
      const input = await page.context().newCDPSession(page);
      const box = await page.locator("#c-206").boundingBox();
      const send = (type, x) => input.send("Input.dispatchTouchEvent", {
        type, touchPoints: x ? [{ x, y: box.y + 20 }] : [],
      });
      await send("touchStart", 290);
      await send("touchMove", 250);
      const preview = page.locator(".dcamp-next-topic");
      await expect(preview).toHaveCSS("translate", "350px");
      await send("touchMove", 130);
      await expect(preview).toHaveCSS("translate", "230px");
      await expect(page.locator("#app")).toHaveCSS("translate", "-40px");
      await expect(page.getByText("Next › " + topics[7].subject)).toBeVisible();
      await send("touchEnd");
      await input.detach();
    } else {
      await swipe(120, 190);
    }
    await expect(page.locator("#c-207.flash")).toBeInViewport();
    assert.equal(await page.evaluate(() => history.state.dcampPrototypeNewReply), "207");
    // Keep advancing across the divider and the blank reading space below
    // short replies. A thumb naturally arcs down during a long swipe.
    await swipe(100, 240, "#since-last-visit");
    await expect(page.locator("#c-208.flash")).toBeInViewport();
    await swipe(120, 190, "#app");
    await expect(page.locator("#c-209.flash")).toBeInViewport();
    assert.deepEqual(await page.evaluate(() => window.fixtureDiagnostics
      .filter(e => e.kind === "topic_swipe").map(e => e.swipe)), ["short", "advance", "advance", "advance"]);
    await page.goBack();
    await expect(page.locator("#c-208.flash")).toBeInViewport();

    await page.setViewportSize({ width: 1100, height: 820 });
    apiFixtures.activity_feed.items = [{
      kind: "comment_followed", created_at: snapshot, actor: author, subject: "Fixture activity",
    }];
    apiFixtures.bootstrap.ui_prefs.dcamp_sidebar = JSON.stringify({
      open: true, desc: { kind: "activity", label: "Recent Activity" },
    });
    await page.goto(origin + homePath);
    await newButton.click();
    await mark.press("Enter");
    const sidebarBulk = page.locator("#dc-sidebar .act-markall");
    await sidebarBulk.click();
    await expect.poll(() => bulkReads).toEqual(["activity"]);
    await expect(undo).toBeVisible();
    await expect(first).toBeHidden();
    await undo.click();
    await expect(first).toBeVisible();

    // New can lack a target even when the response has an unread divider.
    topics[4].first_unread_cid = null;
    topics[4].is_new_topic = 1;
    apiFixtures.message = {
      message: { id: 104, project_id: forum.id, slug: topics[4].slug, author,
        subject: topics[4].subject, body: "<p>Private fixture body</p>", created_at: snapshot },
      last_visit: snapshot - 1,
      comments: [{ id: 204, author, body: "<p>Unread comment</p>", created_at: snapshot }],
    };
    apiFixtures.bootstrap.ui_prefs.dcamp_sidebar = JSON.stringify({
      open: true, desc: { kind: "new", label: "New" },
    });
    await page.goto(origin + homePath);
    const dock = page.locator("#dc-sidebar .nfy-docked");
    for (const topic of topics.slice(2, 4)) {
      await dock.locator(`.nfy-row[data-id="t${topic.mid}"] .nfy-a`).click();
      const reply = page.locator("#c-" + topic.first_unread_cid + ".flash");
      await expect(reply).toBeInViewport();
      if (topic.mid === 102) {
        await expect(page).toHaveURL(origin + "/dcamp/commons/apps/fixture?c=202");
        await expectAligned(divider);
      } else {
        // The thread boundary disagrees with New. Keep the exact reply.
        await expectAligned(reply);
      }
    }
    await page.getByRole("button", { name: "Go back" }).click();
    await expect(page).toHaveURL(origin + homePath);
    await expect(dock).toBeVisible();
    await dock.locator('.nfy-row[data-id="t104"] .nfy-a').click();
    await expect(divider).toBeVisible();
    await page.waitForFunction(() => window.fixtureDiagnostics.some(event =>
      event.topic === 104 && event.kind === "scroll_call" && event.toDivider));
    const trace = await page.evaluate(() => window.fixtureDiagnostics.filter(event => event.topic === 104));
    const clicked = trace.find(event => event.kind === "new_topic");
    assert.equal(clicked.reply, null);
    assert.equal(clicked.feedReply, null);
    assert.equal(clicked.newTopic, true);
    assert.equal(trace.find(event => event.kind === "thread_response").unreadReply, 204);
    assert.ok(!JSON.stringify(trace).includes("Private fixture body"));
    await divider.evaluate(node => node.remove());
    await page.waitForFunction(() => window.fixtureDiagnostics.some(event =>
      event.topic === 104 && event.kind === "divider" && event.dividerPresent === false));
    await page.getByRole("button", { name: "Go back" }).click();
    await expect(page).toHaveURL(origin + homePath);
    // Back changes the URL before Home renders. nfyRefreshDocked then replaces
    // the buttons, which can detach a focused mark button before Enter lands.
    await expect(page.locator("#app .home-summary")).toBeVisible();
    const dockMark = dock.locator('.nfy-row[data-id="t100"] .nfy-mark');
    const beforeRefresh = await dockMark.elementHandle();
    await page.clock.runFor(1500);
    await expect.poll(() => beforeRefresh.evaluate(node => node.isConnected)).toBe(false);
    await dockMark.press("Enter");
    await expect(undo).toBeVisible();
    await sidebarBulk.click();
    await expect(undo).toBeHidden();
    await expect.poll(() => bulkReads).toEqual(["activity", "new"]);
    await page.clock.runFor(4500);
    assert.equal(markedRead.length, 2);
  }
  assert.deepEqual(writeRequests, []);
  assert.deepEqual(pageErrors, []);

  console.log("New opened the exact first unread reply, restored the neighboring row on Back, and passed pagination and Undo.");
} finally {
  returnRefresh.resolve();
  if (native) await native.close();
  else await browser.close();
}

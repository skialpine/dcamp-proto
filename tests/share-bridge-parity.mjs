import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const origin = "https://fr.decentespresso.com";
const source = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });

try {
  const page = await browser.newPage();
  await page.route("**/*", route => route.request().isNavigationRequest() &&
    route.request().url() === origin + "/dcamp/dm/1/22"
    ? route.fulfill({ contentType: "text/html", body: `
      <article class="comment"><div class="action-menu">
        <button class="am-btn">Actions</button><div class="am-list"><span data-copy="post"></span></div>
      </div></article>` })
    : route.abort());
  await page.goto(origin + "/dcamp/dm/1/22");
  await page.evaluate(() => {
    window.DCAMP_AUTHED = 1;
    window.fixture = {
      me: null,
      queue: [
        { id: "first", url: "https://example.test/first", title: "First" },
        { id: "second", url: "https://example.test/second", title: null },
      ],
      calls: [],
      ackFails: true,
      pickerAvailable: false,
    };
    window.dcampApp = {
      state: () => ({ me: fixture.me }),
      path: () => "/dcamp/thread/1",
      t: label => label,
      api: async () => ({ conversations: [] }),
    };
    window.__TAURI_INTERNALS__ = {
      async invoke(command, args) {
        const name = command.split("|")[1];
        fixture.calls.push([name, args]);
        if (name === "peek") {
          if (fixture.paused) await new Promise(resolve => { fixture.resume = resolve; });
          return fixture.queue[0] ?? null;
        }
        if (name === "ack") {
          if (fixture.ackFails || fixture.queue[0]?.id !== args.id) return false;
          fixture.queue.shift();
          return true;
        }
        if (name === "share_link") {
          if (!fixture.pickerAvailable) throw new Error("Share picker cannot be presented right now");
          return;
        }
        throw new Error(command);
      },
    };
    // Drive the actual polling callback deterministically for each bridge state.
    const setInterval = window.setInterval;
    window.setInterval = callback => {
      fixture.poll = callback;
      window.setInterval = setInterval;
    };
  });
  await page.addScriptTag({
    content: `(() => { const dcampForumPage = location.origin === "${origin}";
      ${source("src-tauri/src/share-inbox.js")} })()`,
  });
  const poll = () => page.evaluate(() => fixture.poll());
  const calls = () => page.evaluate(() => fixture.calls.map(([name, args]) => [name, args?.id ?? args?.url ?? null]));
  await poll();
  assert.deepEqual(await calls(), []);
  await page.evaluate(() => { fixture.me = { id: 1 }; });
  await poll();
  assert.deepEqual(await calls(), [["peek", null]]);

  await page.addScriptTag({ content: source("frontend/dcamp-share-to-dm.js") });
  await page.evaluate(() => {
    fixture.paused = true;
    fixture.inFlight = fixture.poll();
    window.dispatchEvent(new CustomEvent("dcamp:shared-link", {
      detail: { url: "https://example.test/manual" },
    }));
    fixture.resume();
    fixture.paused = false;
    return fixture.inFlight;
  });
  assert.deepEqual(await calls(), [["peek", null], ["peek", null]]);
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.locator(".share-preview").textContent(), "https://example.test/manual");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await poll();
  assert.equal(await dialog.locator(".share-preview").textContent(), "First\nhttps://example.test/first");
  assert.equal(await page.evaluate(() => fixture.queue.length), 2);
  await page.keyboard.press("Escape");
  assert.equal(await dialog.isVisible(), false);
  await page.evaluate(() => { fixture.ackFails = false; });
  await poll();
  assert.equal(await dialog.isVisible(), false, "ack retry does not reopen the accepted link");
  assert.deepEqual((await calls()).slice(-3), [["peek", null], ["ack", "first"], ["ack", "first"]]);

  await poll();
  assert.equal(await dialog.locator(".share-preview").textContent(), "https://example.test/second");
  assert.equal(await page.evaluate(() => fixture.queue.length), 0);
  const count = (await calls()).length;
  await poll();
  assert.equal((await calls()).length, count, "a visible share dialog blocks the next peek");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.addScriptTag({
    content: `(() => { const dcampNativeShare = true; ${source("frontend/dcamp-share-link.js")} })()`,
  });
  await page.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("button", { name: "Share link", exact: true }).click();
  const retry = page.getByRole("button", { name: "Couldn’t share link" });
  await retry.waitFor();
  assert.equal(await page.locator(".am-list").evaluate(element => element.classList.contains("hidden")), false);
  await page.evaluate(() => { fixture.pickerAvailable = true; });
  await retry.click();
  await page.waitForFunction(() => document.querySelector(".am-list").classList.contains("hidden"));
  assert.deepEqual((await calls()).slice(-2), [
    ["share_link", origin + "/dcamp/thread/1"],
    ["share_link", origin + "/dcamp/thread/1"],
  ]);
} finally {
  await browser.close();
}

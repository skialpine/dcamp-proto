import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chromium } from "playwright";

test("Android Back and pull-to-refresh preserve dialogs, list position and drafts in French", async () => {
  const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
  try {
    const page = await browser.newPage({ hasTouch: true, serviceWorkers: "block" });
    const url = "https://fr.decentespresso.com/dcamp/general-forum/fixture";
    let loads = 0;
    await page.route("**/*", route => {
      if (!route.request().isNavigationRequest() || route.request().url() !== url) return route.abort();
      loads++;
      return route.fulfill({ contentType: "text/html", body: `
        <button class="dcamp-prototype-back" hidden>Back</button>
        <main id="app" style="min-height:150vh">
          <p id="content">Thread</p>
          <div style="height:30px;overflow:auto"><p id="pane" style="height:80px">Scrollable pane</p></div>
          <trix-editor contenteditable="true"></trix-editor>
        </main>
        <dialog id="fixture-dialog">Preview</dialog>` });
    });
    const refresh = readFileSync("src-tauri/src/pull-to-refresh.js", "utf8");
    const gestures = readFileSync("src-tauri/src/android-gestures.js", "utf8");
    await page.addInitScript({ content: `(() => { const dcampForumPage = location.origin === "https://fr.decentespresso.com"; const refreshDcamp = () => { ${refresh} }; ${gestures} })();` });
    await page.goto(url);

    const back = () => page.evaluate(() =>
      !window.dispatchEvent(new Event("dcamp-android-back", { cancelable: true })));
    assert.equal(await back(), false);
    await page.evaluate(() => {
      window.DCAMP_AUTHED = 1;
      window.backActivations = 0;
      const button = document.querySelector(".dcamp-prototype-back");
      button.hidden = false;
      button.onclick = () => { window.backActivations++; };
      document.querySelector("dialog").showModal();
    });
    assert.equal(await back(), true);
    assert.equal(await page.locator("dialog").isVisible(), false);
    assert.equal(await page.evaluate(() => window.backActivations), 0);
    assert.equal(await back(), true);
    assert.equal(await page.evaluate(() => window.backActivations), 1);

    const pull = ({ selector = "#content", dx = 0, cancel = false } = {}) => page.evaluate(
      ({ selector, dx, cancel }) => {
        const target = document.querySelector(selector);
        const first = new Touch({ identifier: 0, target, clientX: 100, clientY: 80 });
        const last = new Touch({ identifier: 0, target, clientX: 100 + dx, clientY: 200 });
        target.dispatchEvent(new TouchEvent("touchstart", { touches: [first], bubbles: true }));
        if (cancel) target.dispatchEvent(new TouchEvent("touchcancel", { bubbles: true }));
        target.dispatchEvent(new TouchEvent("touchend", { changedTouches: [last], bubbles: true }));
      }, { selector, dx, cancel });
    await pull({ dx: 100 });
    await pull({ cancel: true });
    await pull({ selector: "#pane" });
    await page.evaluate(() => scrollTo(0, 100));
    await pull();
    await page.evaluate(() => {
      scrollTo(0, 0);
      document.querySelector("trix-editor").textContent = "Unsent reply";
    });
    await pull();
    assert.equal(await page.locator("trix-editor").textContent(), "Unsent reply");
    await page.evaluate(() => {
      document.querySelector("trix-editor").textContent = "";
      document.querySelector("dialog").showModal();
    });
    await pull();
    assert.equal(await page.locator("dialog").isVisible(), true);
    await back();
    assert.equal(loads, 1);
    await Promise.all([page.waitForNavigation(), pull()]);
    assert.equal(loads, 2);
  } finally {
    await browser.close();
  }
});

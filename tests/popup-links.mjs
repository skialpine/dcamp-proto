import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const origin = "https://decentespresso.com";
const summary = origin + "/dcamp/summary";
const topic = origin + "/dcamp/general-forum/fixture-topic?view=all#comment-12";
const browser = await chromium.launch({
  executablePath: process.env.DCAMP_TEST_CHROMIUM,
});

try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", (route) => {
    if (route.request().url() === summary) {
      return route.fulfill({
        contentType: "text/html",
        body: `<button onclick="window.open('${topic}', '_blank', 'noopener')">Summary topic</button>
          <a href="${topic}" target="_blank">Topic link</a>
          <a href="#/message/12?c=34" target="_blank">Saved reply</a>
          <a href="https://example.test/article" target="_blank"><span>Outside article</span></a>
          <a href="/admin/billing" target="_blank">Billing</a>`,
      });
    }
    if (route.request().url() === topic.split("#")[0]) {
      return route.fulfill({ contentType: "text/html", body: "<h1>Fixture topic</h1>" });
    }
    return route.abort();
  });
  await page.addInitScript({
    content: `window.fixtureOpens = [];
      window.__TAURI_INTERNALS__ = {
        invoke: async (command, args) => window.fixtureOpens.push({ command, ...args })
      };
      ${readFileSync(new URL("../src-tauri/src/popup-links.js", import.meta.url), "utf8")}`,
  });

  await page.goto(summary);
  for (const label of ["Summary topic", "Topic link"]) {
    await Promise.all([page.waitForURL(topic), page.getByText(label, { exact: true }).click()]);
    await page.goBack();
    assert.equal(page.url(), summary);
  }

  await page.evaluate(() => {
    window.dcampApp = { go: (token) => { window.fixtureRoute = token; } };
  });
  await page.getByText("Saved reply").click();
  assert.equal(await page.evaluate(() => window.fixtureRoute), "#/message/12?c=34");
  assert.equal(page.url(), summary);

  await page.getByText("Outside article").click();
  await page.getByText("Billing").click();
  await page.evaluate(() => window.open("mailto:fixture@example.test", "_blank"));
  assert.equal(page.url(), summary);
  assert.deepEqual(await page.evaluate(() => window.fixtureOpens), [
    "https://example.test/article",
    origin + "/admin/billing",
    "mailto:fixture@example.test",
  ].map((url) => ({ command: "plugin:opener|open_url", url })));
  console.log("Popup link fixtures passed");
} finally {
  await browser.close();
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const origin = "https://decentespresso.com";
const summary = origin + "/dcamp/summary";
const topic = origin + "/dcamp/general-forum/fixture-topic?view=all#comment-12";
const localizedHelp = "https://fr.decentespresso.com/dcamp/help";
const browser = await chromium.launch({
  executablePath: process.env.DCAMP_TEST_CHROMIUM,
});

try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const popups = [];
  page.context().on("page", popup => popups.push(popup.url()));
  await page.context().routeWebSocket("**/*", socket => socket.close());
  await page.context().route("**/*", (route) => {
    if (route.request().url() === localizedHelp) {
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: '<a href="https://example.test/guide">Lire le guide</a>',
      });
    }
    if (route.request().url() === summary) {
      return route.fulfill({
        contentType: "text/html",
        body: `<button onclick="window.open('${topic}', '_blank', 'noopener')">Summary topic</button>
          <a href="${topic}" target="_blank">Topic link</a>
          <a href="#/message/12?c=34" target="_blank">Saved reply</a>
          <a href="https://example.test/article" target="_blank"><span>Outside article</span></a>
          <a href="/admin/billing" target="_blank">Billing</a>
          <a href="/docs/fixture-guide">Decent guide</a>
          <a href="/support/dcamp/attachments/fixture.txt" target="_blank" download>Download fixture</a>
          <a href="https://example.test/plain">Plain outside link</a>
          <button onclick="window.open('mailto:fixture@example.test', '_blank')">Email</button>
          <button onclick="setTimeout(() => { window.open('https://example.test/delayed', '_blank'); window.fixtureDelayed = true; }, 0)">Delayed popup</button>
          <div id="bc-expired-banner"><button class="bcx-renew" onclick="window.fixtureRenewed = true">Renew Basecamp login</button></div>
          <div class="set-bc-row"><button class="bc-link-btn" onclick="window.fixtureRenewed = true">Link your Basecamp account</button></div>
          <button onclick="location.href = '/bazaar/edit?id=77'">Edit listing</button>
          <button onclick="setTimeout(() => location.assign('https://example.test/authorize'), 50)">Authorize</button>
          <button onclick="const frame = document.createElement('iframe'); frame.src = 'https://example.test/player'; frame.onload = () => { window.fixtureFrame = true; }; document.body.append(frame)">Add player</button>
          <button onclick="history.pushState(null, '', '/dcamp/pushed'); history.back()">Route in place</button>
          <button onclick="location.href = '/langswitch?lang=fr'">French</button>
          <button onclick="location.href = '/dcamp/help'">Help page</button>
          <iframe src="https://www.youtube.com/embed/Video123"></iframe>
          <script>window.open('https://www.youtube.com/watch?v=Video123', '_blank')</script>`,
      });
    }
    if (route.request().url() === topic.split("#")[0]) {
      return route.fulfill({ contentType: "text/html", body: "<h1>Fixture topic</h1>" });
    }
    if (route.request().url() === "https://www.youtube.com/embed/Video123") {
      return route.fulfill({ contentType: "text/html", body: "<h1>Embedded video</h1>" });
    }
    if (route.request().url() === origin + "/dcamp/redirect") {
      return route.fulfill({ contentType: "text/html", body: "<script>location.href = '/unprompted'</script>" });
    }
    if ([origin + "/langswitch?lang=fr", origin + "/dcamp/help", origin + "/unprompted",
      "https://example.test/player"].includes(route.request().url())) {
      return route.fulfill({ contentType: "text/html", body: "<h1>Fixture page</h1>" });
    }
    return route.abort();
  });
  await page.addInitScript({
    content: `window.fixtureOpens = [];
      const dcampMobileBrowser = true;
      const dcampForumPage = location.origin === ${JSON.stringify(origin)} ||
        location.href === ${JSON.stringify(localizedHelp)};
      window.__TAURI_INTERNALS__ = {
        invoke: async (command, args) => window.fixtureOpens.push({ command, ...args })
      };
      ${readFileSync(new URL("../src-tauri/src/popup-links.js", import.meta.url), "utf8")}`,
  });

  await page.goto(summary);
  await page.frameLocator("iframe").getByRole("heading", { name: "Embedded video" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.fixtureOpens), []);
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
  await page.getByText("Decent guide").click();
  await page.getByText("Download fixture").click();
  await page.getByText("Plain outside link").evaluate(link => link.click());
  await page.getByText("Plain outside link").click();
  await page.getByText("Email", { exact: true }).click();
  const webSettings = page.getByRole("button", { name: "Open settings on the web" });
  await webSettings.first().evaluate(button => button.click());
  await webSettings.first().click();
  await webSettings.last().click();
  assert.equal(await page.evaluate(() => window.fixtureRenewed), undefined);
  await page.getByText("Delayed popup", { exact: true }).click();
  await page.waitForFunction(() => window.fixtureDelayed);
  assert.equal(page.url(), summary);
  assert.deepEqual(await page.evaluate(() => window.fixtureOpens), [
    { url: "https://example.test/article", with: "inAppBrowser" },
    { url: origin + "/admin/billing", with: "inAppBrowser" },
    { url: origin + "/docs/fixture-guide", with: "inAppBrowser" },
    { url: origin + "/support/dcamp/attachments/fixture.txt" },
    { url: "https://example.test/plain", with: "inAppBrowser" },
    { url: "mailto:fixture@example.test" },
    { url: origin + "/dcamp/settings" },
    { url: origin + "/dcamp/settings" },
  ].map(args => ({ command: "plugin:opener|open_url", ...args })));

  // Navigations set by a script follow the same policy as links.
  await page.evaluate(() => { window.fixtureOpens = []; });
  await page.getByText("Edit listing").click();
  await page.waitForFunction(() => window.fixtureOpens.length === 1);
  await page.getByText("Authorize").click();
  await page.waitForFunction(() => window.fixtureOpens.length === 2);
  await page.getByText("Add player").click();
  await page.waitForFunction(() => window.fixtureFrame);
  await page.getByText("Route in place").click();
  await page.waitForURL(summary);
  assert.deepEqual(await page.evaluate(() => window.fixtureOpens), [
    { url: origin + "/bazaar/edit?id=77", with: "inAppBrowser" },
    { url: "https://example.test/authorize", with: "inAppBrowser" },
  ].map(args => ({ command: "plugin:opener|open_url", ...args })));
  for (const [label, destination] of [["French", "/langswitch?lang=fr"], ["Help page", "/dcamp/help"]]) {
    await Promise.all([page.waitForURL(origin + destination), page.getByText(label, { exact: true }).click()]);
    assert.deepEqual(await page.evaluate(() => window.fixtureOpens), []);
    await page.goto(summary);
  }
  // Without a recent member action, a script cannot open a browser.
  await page.goto(origin + "/dcamp/redirect", { waitUntil: "commit" });
  await page.waitForURL(origin + "/unprompted");
  assert.deepEqual(await page.evaluate(() => window.fixtureOpens), []);

  await page.goto(localizedHelp);
  await page.getByRole("link", { name: "Lire le guide" }).click();
  assert.equal(page.url(), localizedHelp);
  assert.deepEqual(await page.evaluate(() => window.fixtureOpens), [{
    command: "plugin:opener|open_url", url: "https://example.test/guide", with: "inAppBrowser",
  }]);
  assert.deepEqual(popups, [], "Unexpected browser popups");
  console.log("Popup link fixtures passed");
} finally {
  await browser.close();
}

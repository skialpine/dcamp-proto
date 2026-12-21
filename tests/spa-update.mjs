import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expect } from "playwright/test";
import { assets, html } from "./helpers/pinned-spa.mjs";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";

const browser = await launchOfflineBrowser();
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const origin = "https://decentespresso.com";
  let checks = 0, loads = 0, changed = false, documentHtml = html;
  let cssReads = 0;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.routeWebSocket("**/*", socket => socket.close());
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") return route.abort();
    if (url.pathname === "/dcamp/") {
      if (request.isNavigationRequest()) loads++;
      else checks++;
      return route.fulfill({ contentType: "text/html", body: documentHtml });
    }
    const file = url.pathname.split("/").pop();
    // The stylesheet loaded, but the first attempt to fingerprint it failed.
    if (file === "dcamp.css" && request.resourceType() === "fetch" && ++cssReads === 1) {
      return route.abort();
    }
    const asset = assets.get(file);
    if (asset) return route.fulfill({
      ...asset, headers: { "access-control-allow-origin": origin },
      body: changed && file === "dcamp.css" ? asset.body + "\n/* update */" : asset.body,
    });
    if (file === "api.adp") return route.fulfill({ json: {
      ok: true, me: { id: 1, name: "Fixture" }, projects: [], categories: [], lang: "en",
      home: { info: { hours: 24 } }, items: [], conversations: [], total: 0,
    } });
    return route.abort();
  });
  await page.addInitScript({ content: `(() => {
    const dcampForumPage = true, dcampMobileBrowser = true;
    ${readFileSync("src-tauri/src/spa-update.js", "utf8")}
  })();` });
  await page.goto(origin + "/dcamp/");
  const ready = () => page.waitForLoadState("networkidle");
  await ready();
  assert.equal(checks, 1);
  assert.ok(cssReads > 1, "Home must retry the unavailable stylesheet fingerprint");
  assert.equal(loads, 1);
  await page.locator(".home-summary .nfy-go").click();
  const beforeChange = cssReads;
  changed = true;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => checks).toBe(2);
  await expect.poll(() => cssReads).toBeGreaterThan(beforeChange);
  await expect(page.locator(".home-summary .nfy-go")).toHaveAttribute("aria-expanded", "true");
  assert.equal(loads, 1);
  await page.locator(".home-summary .nfy-go").click();
  await page.evaluate(() => window.dcampApp.go("/help"));
  await page.waitForURL("**/dcamp/help");
  await page.evaluate(() => window.dcampApp.go("/"));
  await expect.poll(() => loads).toBe(2);
  await ready();
  assert.equal(loads, 2);
  documentHtml = html.replace(/dcamp\.js\?v=\d+/, "dcamp.js?v=next");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => loads).toBe(3);
  await ready();
  assert.equal(loads, 3);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

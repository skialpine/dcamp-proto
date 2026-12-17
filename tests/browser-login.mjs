import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";
import { assets, html } from "./helpers/pinned-spa.mjs";

const browser = await launchOfflineBrowser();
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const home = "https://decentespresso.com/dcamp/";
  const calls = [];
  let bootError = false;
  const signedOut = html.replace("window.DCAMP_AUTHED = 1;", "window.DCAMP_AUTHED = 0;");
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.href === home) return route.fulfill({ contentType: "text/html", body: signedOut });
    const asset = assets.get(url.pathname.split("/").pop());
    return asset ? route.fulfill(asset) : route.abort();
  });
  await context.exposeFunction("nativeLogin", message => {
    calls.push(message);
    if (message === "login") return calls.length > 1;
    if (bootError && message.query?.startsWith("action=bootstrap")) {
      return { status: 200, text: '{"ok":false,"schema_error":true,"is_admin":1}' };
    }
    if (message.multipart) return { status: 200, text: '{"ok":true,"url":"/fixture"}' };
    const data = message.query.startsWith("action=bootstrap")
      ? { me: { id: 1, name: "Fixture" }, home: { info: { hours: 24 } },
          projects: [{ id: 8, name: "Forum" }], lang: "en", categories: [] }
      : { ok: true, items: [], conversations: [] };
    return { status: 200, text: JSON.stringify(data) };
  });
  async function open(android = false) {
    const page = await context.newPage();
    const bridge = android ? `
      window.dcampLoginAndroid = {
        async postMessage(data) {
          const { id, message } = JSON.parse(data);
          const result = await window.nativeLogin(message);
          this.onmessage({ data: JSON.stringify({ id, result }) });
        }
      };
    ` : `
      window.webkit = { messageHandlers: { dcampLogin: { postMessage: m => window.nativeLogin(m) } } };
    `;
    await page.addInitScript({ content: bridge + readFileSync("src-tauri/src/browser-login.js", "utf8") });
    page.setDefaultTimeout(6000);
    await page.goto(home);
    return page;
  }
  const initial = await open();
  await initial.locator("#dcamp-browser-login").click();
  await initial.locator("#login-email").waitFor();
  await initial.locator("#dcamp-browser-login").click();
  await initial.locator(".proj-card").first().waitFor();
  await initial.close();

  bootError = true;
  const retry = await open();
  await retry.getByText("Fix the database schema", { exact: true }).waitFor();
  await retry.close();
  bootError = false;
  const page = await open(true);
  await page.locator(".proj-card").first().waitFor();
  assert.equal(calls.filter(m => m === "login").length, 2);
  const result = await page.evaluate(() => new Promise((resolve, reject) => {
    const data = new FormData();
    data.append("action", "upload");
    data.append("file", new File([new Uint8Array([0, 13, 255])], "café.png", { type: "image/png" }));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/support/dcamp/api.adp");
    setTimeout(() => reject(Error("No upload callback")), 6000);
    xhr.onload = () => resolve(xhr.responseText);
    xhr.onerror = () => reject(Error("upload failed"));
    xhr.send(data);
  }));
  assert.equal(JSON.parse(result).url, "/fixture");
  const upload = calls.find(m => m.multipart);
  const body = await new Response(Buffer.from(upload.multipart, "base64"), {
    headers: { "Content-Type": upload.contentType },
  }).formData();
  assert.equal(body.get("action"), "upload");
  assert.equal(body.get("file").name, "café.png");
  assert.deepEqual([...await body.get("file").bytes()], [0, 13, 255]);
  await page.locator("#me-chip").click();
  await page.locator("#me-dropdown button").filter({ hasText: "Log out" }).click();
  await page.getByText("Log back in", { exact: true }).click();
  await page.locator("#dcamp-browser-login").waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("dcamp-browser-login")), null);
  assert.ok(calls.some(m => m.query === "action=auth_logout"));
} finally {
  await browser.close();
}

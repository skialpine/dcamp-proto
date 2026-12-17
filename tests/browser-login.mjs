import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";
import { assets, signedOutHtml } from "./helpers/pinned-spa.mjs";

const browser = await launchOfflineBrowser();
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const home = "https://decentespresso.com/dcamp/";
  const french = "https://fr.decentespresso.com/dcamp/";
  const calls = [];
  let hasSession = false;
  let bootError = false;
  let expired = false;
  let failLogout = false;
  let memberId = 1;
  const modules = [];
  const cleared = [];
  await context.exposeBinding("pollCommand", ({ frame }, command, args) => {
    if (command.endsWith("|configure_poll") && !args.member) cleared.push(frame.url());
    return 0;
  });
  await context.routeWebSocket("**/*", socket => socket.close());
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/support/api/page_modules") {
      modules.push(url.searchParams.get("action"));
      return route.fulfill({ status: 401, json: { ok: false, error: "authentication required" } });
    }
    if (url.searchParams.get("action") === "auth_email") {
      return route.fulfill({ json: { ok: false, error: "Fixture email error" } });
    }
    if (url.pathname === "/langswitch") {
      const host = url.searchParams.get("lang") === "fr" ? "fr.decentespresso.com" : "decentespresso.com";
      // Playwright WebKit cannot fulfill a synthetic HTTP redirect.
      return route.fulfill({ contentType: "text/html", body: `<script>location.replace("https://${host}/dcamp/")</script>` });
    }
    if ([home, french, home + "forum/new"].includes(url.href)) {
      return route.fulfill({ contentType: "text/html", body: signedOutHtml });
    }
    const asset = assets.get(url.pathname.split("/").pop());
    return asset ? route.fulfill(asset) : route.abort();
  });
  await context.exposeBinding("nativeLogin", ({ frame }, message) => {
    if (message === "hasSession") return hasSession;
    calls.push(message);
    if (message === "login") {
      hasSession = calls.length > 1;
      return hasSession;
    }
    if (message !== "forget" && !hasSession) throw Error("Signed out");
    if (message === "forget" || message.query === "action=auth_logout") hasSession = false;
    if (message === "forget") return true;
    if (message.query === "action=auth_logout" && failLogout) return { status: 503, text: "" };
    if (expired) return { status: 401, text: "" };
    if (bootError && message.query?.startsWith("action=bootstrap")) {
      return { status: 200, text: '{"ok":false,"schema_error":true,"is_admin":1}' };
    }
    if (message.query === "action=tr_prepare") return { status: 200, text: '{"ready":true}' };
    if (message.multipart) return { status: 200, text: '{"ok":true,"url":"/fixture"}' };
    const data = message.query.startsWith("action=bootstrap")
      ? { me: { id: memberId, name: "Fixture" }, home: { info: { hours: 24 } },
          projects: [{ id: 8, slug: "forum", kind: "core", name: "Forum" }], can_post: 1, bc_linked: 1,
          lang: frame.url() === french ? "fr" : "en", categories: [] }
      : { ok: true, categories: [], messages: [], total: 0, items: [], conversations: [] };
    return { status: 200, text: JSON.stringify(data) };
  });
  async function open(android = false) {
    const page = await context.newPage();
    const bridge = android ? `
      window.dcampLoginAndroid = {
        async postMessage(data) {
          const { id, message } = JSON.parse(data);
          if (message.multipart) this.onmessage({ data: JSON.stringify({ id, loaded: 3, total: 9 }) });
          const reply = await window.nativeLogin(message).then(
            result => ({ id, result }), error => ({ id, error: error.message }),
          );
          this.onmessage({ data: JSON.stringify(reply) });
        }
      };
    ` : `
      window.webkit = { messageHandlers: { dcampLogin: { postMessage: m => {
        if (m.multipart) window.dispatchEvent(new CustomEvent("dcamp-upload-progress", {
          detail: { id: m.uploadId, loaded: 3, total: 9 },
        }));
        return window.nativeLogin(m);
      } } } };
    `;
    await page.addInitScript({ content: bridge + readFileSync("frontend/dcamp-back-navigation.js", "utf8") +
      readFileSync("src-tauri/src/browser-login.js", "utf8") +
      `window.__TAURI_INTERNALS__ = { invoke: window.pollCommand };
       const dcampPushPlatform = "poll", dcampForumPage = true;` +
      readFileSync("src-tauri/src/push.js", "utf8") });
    page.setDefaultTimeout(6000);
    await page.goto(home);
    return page;
  }
  const attach = page => page.evaluate(() => new Promise((resolve, reject) => {
    const data = new FormData();
    data.append("action", "upload");
    data.append("file", new File([new Uint8Array([0, 13, 255])], "café.png", { type: "image/png" }));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/support/dcamp/api.adp");
    setTimeout(() => reject(Error("No upload callback")), 6000);
    const progress = [];
    xhr.upload.onprogress = e => progress.push([e.loaded, e.total]);
    xhr.onload = () => resolve({ text: xhr.responseText, progress });
    xhr.onerror = () => reject(Error("upload failed"));
    xhr.send(data);
  }));
  const initial = await open();
  await initial.locator("#dcamp-browser-login").click();
  await initial.locator("#login-email").fill("fixture@example.invalid");
  await initial.locator(".login-form button[type=submit]").click();
  await initial.locator(".login-error").waitFor();
  assert.equal(await initial.locator(".login-passkey").count(), 0);
  assert.deepEqual(cleared, [home]);
  await initial.locator("#dcamp-browser-login").click();
  await initial.locator(".proj-card").first().waitFor();
  assert.deepEqual((await attach(initial)).progress, [[3, 9]]);
  await initial.locator("#lang-chip").click();
  const languageRequest = initial.waitForRequest(request => new URL(request.url()).pathname === "/langswitch");
  await initial.locator(".lang-item").filter({ hasText: /Français/ }).click();
  assert.equal(new URL((await languageRequest).url()).searchParams.get("lang"), "fr");
  await initial.waitForURL(french);
  await initial.locator(".proj-card").first().waitFor();
  assert.equal((await initial.locator(".lang-item.current").textContent()).trim(), "Français");
  await initial.locator("#lang-chip").click();
  await initial.locator(".lang-item").filter({ hasText: /English/ }).click();
  await initial.waitForURL(home);
  await initial.locator(".proj-card").first().waitFor();
  assert.equal((await initial.locator(".lang-item.current").textContent()).trim(), "English");
  assert.deepEqual(cleared, [home], "Language handoff must preserve notification opt-in");
  assert.ok(modules.includes("dcamp_list"));
  await initial.close();

  bootError = true;
  const retry = await open();
  await retry.getByText("Fix the database schema", { exact: true }).waitFor();
  await retry.close();
  bootError = false;
  const page = await open(true);
  await page.locator(".proj-card").first().waitFor();
  assert.equal(calls.filter(m => m === "login").length, 2);
  const result = await attach(page);
  assert.equal(JSON.parse(result.text).url, "/fixture");
  assert.deepEqual(result.progress, [[3, 9]]);
  const upload = calls.findLast(m => m.multipart);
  const body = await new Response(Buffer.from(upload.multipart, "base64"), {
    headers: { "Content-Type": upload.contentType },
  }).formData();
  assert.equal(body.get("action"), "upload");
  assert.equal(body.get("file").name, "café.png");
  assert.deepEqual([...await body.get("file").bytes()], [0, 13, 255]);
  await page.goto(home + "forum/new");
  await page.locator(".dcamp-prototype-back").waitFor();
  const subject = page.getByPlaceholder("Subject", { exact: true });
  await subject.fill("Unsent draft");
  const editor = page.locator("trix-editor");
  await editor.click();
  await page.keyboard.type("Keep this text");
  expired = true;
  await page.evaluate(() => fetch("/support/dcamp/api.adp?action=notif_poll").catch(() => {}));
  const reconnect = page.getByRole("dialog").getByRole("button", { name: "Sign in with Decent" });
  await reconnect.waitFor();
  await page.keyboard.press("Escape");
  assert.ok(await reconnect.isVisible());
  assert.ok(page.url().endsWith("/forum/new"));
  assert.equal(await page.evaluate(() => localStorage.getItem("dcamp-browser-login")), null);
  expired = false;
  memberId = 2;
  await reconnect.click();
  await page.getByText(/original account/).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("dcamp-browser-login")), null);
  memberId = 1;
  await reconnect.click();
  await reconnect.waitFor({ state: "detached" });
  assert.equal(await subject.inputValue(), "Unsent draft");
  assert.match(await editor.innerText(), /Keep this text/);
  expired = true;
  await assert.rejects(attach(page), /upload failed/);
  await reconnect.waitFor();
  expired = false;
  await reconnect.click();
  await reconnect.waitFor({ state: "detached" });
  assert.equal(calls.filter(m => m.multipart).length, 3);
  assert.equal(calls.filter(m => m === "forget").length, 3);
  assert.match(await editor.innerText(), /Keep this text/);
  assert.equal(await subject.inputValue(), "Unsent draft");
  failLogout = true;
  await page.locator("#me-chip").click();
  await page.locator("#me-dropdown button").filter({ hasText: "Log out" }).click();
  await page.getByRole("dialog").getByText(/Couldn’t confirm/).waitFor();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await page.getByText("Log back in", { exact: true }).click();
  await page.locator("#dcamp-browser-login").waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("dcamp-browser-login")), null);
  assert.ok(calls.some(m => m.query === "action=auth_logout" && m.body === "action=auth_logout"));

  // A stale web hint can outlive the native token, or the server can reject a saved token.
  for (const saved of [false, true]) {
    hasSession = saved;
    expired = saved;
    await page.evaluate(() => localStorage.setItem("dcamp-browser-login", "1"));
    await page.goto(home, { waitUntil: "commit" });
    await page.locator("#dcamp-browser-login").waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("dcamp-browser-login")), null);
    assert.equal(hasSession, false);
  }
} finally {
  await browser.close();
}

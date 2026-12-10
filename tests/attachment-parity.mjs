import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { connectAndroidFixture } from "./helpers/android-webview.mjs";
import { launchWindowsFixture } from "./helpers/windows-webview.mjs";

const origin = "https://decentespresso.com";
const apiPath = "/support/dcamp/api.adp";
const readAsset = (file) => readFileSync(new URL(`../baseline/spa/${file}`, import.meta.url));
const html = readAsset("index.html").toString("utf8").replace(
  "window.DCAMP_AUTHED = 0;",
  "window.DCAMP_AUTHED = 1;",
);
const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
].map((file) => [file, readAsset(file)]));

const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const forumPath = `/dcamp/${forum.slug}`;
const newTopicPath = `${forumPath}/new`;
const photoURL = origin + "/fixture-photo.png";
const photo = {
  name: "fixture-photo.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0XQAAAAASUVORK5CYII=",
    "base64",
  ),
};
const reads = {
  bootstrap: {
    me: { id: 1, name: "Fixture Member" },
    projects: [forum], categories: [], lang: "en", can_post: 1, bc_linked: 1,
  },
  messages: { messages: [], total: 0 },
  forum_summary: { count: 0, summary: "" },
  categories: { categories: [] },
  dm_unread: { unread: 0 },
  activity_unread: { unread: 0 },
  notif_poll: { items: [] },
};

const android = await connectAndroidFixture();
const windows = android ? null : await launchWindowsFixture();
const native = android ?? windows;
const browser = native?.browser ?? await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
const firstUpload = Promise.withResolvers();
try {
  const context = native?.page.context() ?? await browser.newContext({ serviceWorkers: "block" });
  const routes = native?.page ?? context;
  const unexpectedRequests = [];
  const pageErrors = [];
  const uploads = [];
  const submissions = [];
  let subjectChecks = 0;

  // Serve the pinned SPA and fixtures. Every other request is blocked.
  await routes.routeWebSocket("**/*", (socket) => socket.close());
  await routes.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const action = url.searchParams.get("action");
    if (url.origin === origin && url.pathname === apiPath && request.method() === "POST") {
      if (action === "subject_check") {
        subjectChecks++;
        return route.fulfill({ json: { verdict: "good" } });
      }
      if (action === "message_create") {
        submissions.push(new URLSearchParams(request.postData()));
        return route.fulfill({ json: { ok: false, error: "Fixture server declined the post" } });
      }
      const contentType = request.headers()["content-type"];
      if (contentType?.startsWith("multipart/form-data;")) {
        const form = await new Response(request.postDataBuffer(), {
          headers: { "content-type": contentType },
        }).formData();
        if (form.get("action") === "upload") {
          uploads.push(form.get("file"));
          if (uploads.length === 1) {
            await firstUpload.promise;
            return route.fulfill({ status: 413, contentType: "text/html", body: "Payload too large" });
          }
          return route.fulfill({
            json: { ok: true, url: photoURL, is_image: 1, filename: photo.name },
          });
        }
      }
    }
    if (request.method() !== "GET") {
      unexpectedRequests.push(`${request.method()} ${url.pathname} ${action || ""}`.trim());
      return route.abort();
    }
    if (url.origin === origin && url.pathname === apiPath) {
      if (Object.hasOwn(reads, action)) {
        return route.fulfill({ json: { ok: true, ...reads[action] } });
      }
      unexpectedRequests.push(`GET ${url.pathname} ${action}`);
      return route.abort();
    }
    if (url.origin === origin && request.isNavigationRequest() &&
        [forumPath, newTopicPath].includes(url.pathname)) {
      return route.fulfill({ body: html, contentType: "text/html" });
    }
    if (request.url() === photoURL && request.resourceType() === "image") {
      return route.fulfill({ body: photo.buffer, contentType: photo.mimeType });
    }
    const file = url.pathname.split("/").at(-1);
    if ([origin, "https://fast.decentespresso.com"].includes(url.origin) && assets.has(file) &&
        ["script", "stylesheet"].includes(request.resourceType())) {
      return route.fulfill({
        body: assets.get(file),
        contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
      });
    }
    return route.abort();
  });

  const page = native?.page ?? await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const check = expect.configure({ timeout: 5000 });
  const subject = page.getByPlaceholder("Subject", { exact: true });
  const editor = page.locator("trix-editor");
  const picker = page.locator("trix-toolbar input[type=file]");
  const attachments = editor.locator("figure[data-trix-attachment]");
  const post = page.getByRole("button", { name: "Post this message", exact: true });
  const subjectText = "Fixture topic with an attachment";
  const bodyText = "Keep this draft through an upload failure.";

  await page.goto(origin + forumPath);
  await page.getByRole("button", { name: /New message/ }).click();
  await check(page).toHaveURL(origin + newTopicPath);
  await check(subject).toBeFocused();
  await subject.fill(subjectText);
  await editor.fill(bodyText);

  if (android) {
    if (android.keyboardVisible()) {
      android.back();
      await check.poll(android.keyboardVisible).toBe(false);
    }
    await page.locator("trix-toolbar .trix-button--icon-attach").click();
    await check.poll(android.foregroundActivity).toMatch(/documentsui|photopicker|chooser/i);
    android.back();
    await check.poll(android.foregroundActivity).toContain("com.decentespresso.dcamp.prototype");
    await check(editor).toHaveText(bodyText);
    assert.deepEqual(uploads, []);
  }
  if (windows) {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.locator("trix-toolbar .trix-button--icon-attach").click(),
    ]);
    await chooser.setFiles(photo);
  } else {
    await picker.setInputFiles(photo);
  }
  await check.poll(() => uploads.length).toBe(1);
  await check(attachments).toHaveCount(1);
  await post.click();
  await check(page.getByText("Wait for attachments to finish uploading…", { exact: true })).toBeVisible();
  assert.deepEqual(unexpectedRequests, [], "Posting during upload must send no request");

  firstUpload.resolve();
  await check(page.getByText("Upload failed: file is too large to upload", { exact: true })).toBeVisible();
  await check(attachments).toHaveCount(0);
  await check(subject).toHaveValue(subjectText);
  await check(editor).toHaveText(bodyText);
  await check(page).toHaveURL(origin + newTopicPath);
  assert.equal(uploads.length, 1, "A failed upload must wait for manual retry");
  assert.deepEqual(unexpectedRequests, [], "Upload failure must send no submission request");

  // The pinned SPA removes the failed attachment. Retry through the same file picker.
  await picker.setInputFiles(photo);
  await check(attachments).toHaveCount(1);
  await check(attachments.locator("img")).toHaveAttribute("src", photoURL);
  await check(subject).toHaveValue(subjectText);
  await check(editor).toContainText(bodyText);
  await check(post).toBeEnabled();

  // Wait through the debounced draft save and verify the successful retry survives reload.
  await page.waitForFunction(({ key, subjectText, bodyText, photoURL }) => {
    const draft = JSON.parse(localStorage.getItem(key));
    return draft?.subject === subjectText && draft.body.includes(bodyText) &&
      draft.body.includes(photoURL);
  }, { key: `dcamp_draft_msg_${forum.id}`, subjectText, bodyText, photoURL });
  await page.reload();
  await check(page).toHaveURL(origin + newTopicPath);
  await check(subject).toHaveValue(subjectText);
  await check(editor).toContainText(bodyText);
  await check(attachments).toHaveCount(1);
  await check(attachments.locator("img")).toHaveAttribute("src", photoURL);

  assert.equal(submissions.length, 0, "Restoring an attachment must never submit a draft");
  for (let attempt = 1; attempt <= 2; attempt++) {
    await post.click();
    await check.poll(() => submissions.length).toBe(attempt);
    await check(page.getByText("Fixture server declined the post", { exact: false }).last()).toBeVisible();
    await check(subject).toHaveValue(subjectText);
    await check(editor).toContainText(bodyText);
    await check(attachments.locator("img")).toHaveAttribute("src", photoURL);
    await check(post).toBeEnabled();
    assert.equal(submissions[attempt - 1].get("subject"), subjectText);
    assert.match(submissions[attempt - 1].get("body"), /fixture-photo\.png/);
  }
  assert.equal(subjectChecks, 1, "A manual retry must not rerun the subject check");
  assert.equal(uploads.length, 2, "Only the initial selection and manual retry may upload");
  for (const file of uploads) {
    assert.equal(file?.name, photo.name);
    assert.equal(file.type, photo.mimeType);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), photo.buffer);
  }
  if (!native) await context.close();
  assert.deepEqual(unexpectedRequests, [], "Unexpected requests, including any automatic submission");
  assert.deepEqual(pageErrors, [], "Uncaught browser errors");
  console.log("Pinned SPA recovered from upload and submit failures, restored the attachment, and retried only on explicit action.");
} finally {
  firstUpload.resolve();
  if (native) await native.close();
  else await browser.close();
}

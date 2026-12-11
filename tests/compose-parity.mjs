import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { touchButton } from "./helpers/touch-button.mjs";

const origin = "https://decentespresso.com";
const apiPath = "/support/dcamp/api.adp";
const readAsset = (file) => readFileSync(new URL(`../baseline/spa/${file}`, import.meta.url));
const html = readAsset("index.html").toString().replace(
  "window.DCAMP_AUTHED = 0;",
  "window.DCAMP_AUTHED = 1;",
);
const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "dcamp.js", "agent_tools.js",
].map((file) => [file, readAsset(file)]));
const member = { id: 1, name: "Fixture Member" };
const peer = { id: 2, name: "Fixture Peer" };
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const topic = {
  id: 10, project_id: forum.id, slug: "compose-fixture", subject: "Compose fixture",
  author: peer, body: "<p>Quote this sentence. Leave this one out.</p>",
  created_at: Math.floor(Date.now() / 1000), lang: "en",
};
const quoteText = "Quote this sentence. Leave this one out.";
const original = { id: 11, author: member, body: "<p>Original reply</p>", created_at: topic.created_at, lang: "en" };
const comments = [original];
const pendingEdit = Promise.withResolvers();
let activeMember = member;
const forumPath = `/dcamp/${forum.slug}`;
const topicPath = `${forumPath}/${topic.slug}`;
const images = new Map();
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0XQAAAAASUVORK5CYII=",
  "base64",
);
const reads = {
  bootstrap: { me: member, projects: [forum], categories: [], lang: "en", can_post: 1, bc_linked: 1 },
  messages: { messages: [topic], total: 1 },
  thread_summary: { count: 0, summary: "" },
  forum_summary: { count: 0, summary: "" },
  categories: { categories: [] },
  resolve_msg: { id: topic.id, project_id: forum.id, slug: topic.slug, board_slug: forum.slug },
  message: { message: topic, comments, project_name: forum.name },
  notif_poll: { items: [] },
  dm_unread: { unread: 0 },
  activity_unread: { unread: 0 },
};

const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  const attempts = { comment_create: [], comment_update: [] };
  const unexpected = [];
  const errors = [];
  await context.routeWebSocket("**/*", (socket) => socket.close());
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const action = url.searchParams.get("action");
    const isApi = url.origin === origin && url.pathname === apiPath;
    if (isApi && request.method() === "POST") {
      if (Object.hasOwn(attempts, action)) {
        const payload = new URLSearchParams(request.postData());
        attempts[action].push(payload);
        if (attempts[action].length === 1) {
          return route.fulfill({ json: { ok: false, error: `Fixture rejected ${action}` } });
        }
        const body = payload.get("body");
        if (action === "comment_create") {
          comments.push({ ...original, id: 12, body });
          return route.fulfill({ json: { ok: true, id: 12 } });
        }
        if (attempts[action].length === 2) await pendingEdit.promise;
        comments[0] = { ...original, body };
        return route.fulfill({ json: { ok: true } });
      }
      const contentType = request.headers()["content-type"];
      if (contentType?.startsWith("multipart/form-data;")) {
        const form = await new Response(request.postDataBuffer(), {
          headers: { "content-type": contentType },
        }).formData();
        if (form.get("action") === "upload") {
          const file = form.get("file");
          const path = `/fixture/${file.name}`;
          images.set(path, { type: file.type, bytes: Buffer.from(await file.arrayBuffer()) });
          return route.fulfill({ json: { ok: true, url: origin + path, is_image: 1, filename: file.name } });
        }
      }
    }
    if (request.method() === "GET") {
      if (isApi && action === "bootstrap") {
        return route.fulfill({
          json: { ok: true, ...reads.bootstrap, me: activeMember, is_admin: Number(activeMember === peer) },
        });
      }
      if (isApi && Object.hasOwn(reads, action)) {
        return route.fulfill({ json: { ok: true, ...reads[action] } });
      }
      if (isApi && action === "mention_search") {
        const people = url.searchParams.get("q").toLowerCase() === "fixture" ? [member, peer] : [];
        return route.fulfill({ json: { ok: true, people } });
      }
      if (isApi && action === "message_poll") {
        return route.fulfill({ json: { ok: true, count: comments.length, last_id: comments.at(-1).id } });
      }
      if (url.origin === origin && request.isNavigationRequest() && [forumPath, topicPath].includes(url.pathname)) {
        return route.fulfill({ body: html, contentType: "text/html" });
      }
      if (url.origin === origin && images.has(url.pathname)) {
        return route.fulfill({ body: png, contentType: "image/png" });
      }
      const file = url.pathname.split("/").at(-1);
      if ([origin, "https://fast.decentespresso.com"].includes(url.origin) && assets.has(file) &&
          ["script", "stylesheet"].includes(request.resourceType())) {
        return route.fulfill({
          body: assets.get(file),
          contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
        });
      }
    }
    if (isApi || request.method() !== "GET") unexpected.push(`${request.method()} ${action ?? url.pathname}`);
    return route.abort();
  });

  const page = await context.newPage();
  for (const file of ["dcamp-back-navigation.js", "dcamp-comment-edit-drafts.js"]) {
    await page.addInitScript({ path: new URL(`../frontend/${file}`, import.meta.url).pathname });
  }
  const iosTextScripts = ["text-scaler.js", "text-size-setting.js", "ios-text-size.js", "ios-composer-controls.js"].map(file =>
    readFileSync(new URL(`../src-tauri/src/${file}`, import.meta.url), "utf8"));
  await page.addInitScript({ content: `(() => { const dcampTextPage = true;\n${iosTextScripts.join("\n")}\n})();` });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => errors.push(error.message));
  const check = expect.configure({ timeout: 5000 });
  const topicLink = page.getByRole("link", { name: topic.subject });
  const main = page.locator(".msg-detail");
  const composer = page.locator(".composer.flat");
  const reply = composer.locator("trix-editor");
  const replyInput = composer.locator('input[type="hidden"]');
  const draftKey = `dcamp_draft_comment_${topic.id}`;
  const readDraft = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.body ?? "", draftKey);

  await page.goto(origin + forumPath);
  await topicLink.click();
  await check(page).toHaveURL(origin + topicPath);
  await main.getByRole("button", { name: "Quote & reply" }).tap();
  await check(reply.locator("blockquote")).toHaveText(quoteText);
  await check(reply.locator('a[href="#/p/2"]')).toHaveText("@Fixture Peer");
  await check(reply.getByRole("link", { name: "wrote:" })).toHaveAttribute("href", "#/message/10");
  await check(reply).toBeFocused();

  await page.keyboard.insertText("@fixture");
  await check(page.locator(".mention-row")).toHaveCount(2);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("Thanks for the details.");
  await check(reply.locator('a[href="#/p/2"]')).toHaveCount(2);
  await check(reply.locator("blockquote")).not.toContainText("Thanks");
  await check(reply.getByText("Thanks for the details.", { exact: false })).toBeVisible();
  await check(page.locator(".mention-pop")).toHaveCount(0);
  await check.poll(() => replyInput.inputValue()).toContain("Thanks for the details.");

  const selection = await reply.evaluate(element => {
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
      const start = node.data.indexOf("details");
      if (start < 0) continue;
      getSelection().setBaseAndExtent(node, start, node, start + "details".length);
      return getSelection().toString();
    }
  });
  const readSelection = () => page.evaluate(() => getSelection().toString());
  assert.equal(selection, "details");
  assert.equal(await readSelection(), selection, "the selection remains stable before resizing");
  const beforeScale = await reply.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
  const richDraft = await replyInput.inputValue();
  for (const scale of [1.8, 1]) {
    await page.evaluate(detail => window.dispatchEvent(new CustomEvent("dcamp-native-text-size", { detail })), scale);
    await check.poll(() => reply.evaluate(element => parseFloat(getComputedStyle(element).fontSize)))
      .toBeCloseTo(beforeScale * scale, 2);
    await check(reply).toBeFocused();
    await check(replyInput).toHaveValue(richDraft);
    assert.equal(await readSelection(), selection);
  }
  await reply.evaluate(element => element.editor.setSelectedRange(element.editor.getDocument().getLength() - 1));

  await reply.evaluate((editor, bytes) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([Uint8Array.from(bytes)], "pasted.png", { type: "image/png" }));
    editor.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
  }, [...png]);
  await check(reply.locator('img[src$="/pasted.png"]')).toBeVisible();

  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    composer.locator(".dc-attach-btn").click(),
  ]);
  await chooser.setFiles({ name: "picked.png", mimeType: "image/png", buffer: png });
  await check(reply.locator('img[src$="/picked.png"]')).toBeVisible();

  await composer.getByTitle("Insert table", { exact: true }).click();
  const tableEditor = page.locator(".tbl-editor");
  await tableEditor.getByRole("checkbox", { name: "Header row" }).check();
  await tableEditor.locator("th").first().fill("Coffee");
  await tableEditor.locator("td").first().fill("Light roast");
  await tableEditor.getByRole("button", { name: "Insert table", exact: true }).click();
  await check(reply.locator("table th").first()).toHaveText("Coffee");
  await check(reply.locator("table td").first()).toHaveText("Light roast");

  const draft = await replyInput.inputValue();
  await check.poll(readDraft).toBe(draft);
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  await check(page).toHaveURL(origin + forumPath);
  await topicLink.click();
  await check(reply.locator("blockquote")).toHaveText(quoteText);
  await check(reply.locator('a[href="#/p/2"]')).toHaveCount(2);
  await check(reply).toContainText("Thanks for the details.");
  await check(reply.locator('img[src$="/pasted.png"]')).toBeVisible();
  await check(reply.locator('img[src$="/picked.png"]')).toBeVisible();
  const restored = await replyInput.inputValue();
  await check(reply.locator("table th").first()).toHaveText("Coffee");
  await check(reply.locator("table td").first()).toHaveText("Light roast");

  const submit = composer.getByRole("button", { name: "Add comment" }).filter({ visible: true });
  await submit.click();
  await check(page.getByText("Fixture rejected comment_create")).toBeVisible();
  await check(replyInput).toHaveValue(restored);
  await check.poll(readDraft).toBe(restored);
  await submit.click();
  const posted = page.locator("#c-12 .content");
  await check(posted).toContainText("Thanks for the details.");
  await check(posted.locator("blockquote")).toHaveText(quoteText);
  await check(posted.locator("table th").first()).toHaveText("Coffee");
  await check(posted.locator("table td").first()).toHaveText("Light roast");
  await check(reply).toHaveText("");
  await check.poll(readDraft).toBe("");

  const comment = page.locator("#c-11");
  const edit = comment.locator(".comment-edit");
  const editor = edit.locator("trix-editor");
  const save = edit.getByRole("button", { name: "Save", exact: true });
  async function openEdit(target = comment) {
    await touchButton(target.getByRole("button", { name: "Actions" }));
    await touchButton(target.getByRole("button", { name: "Edit", exact: true }));
    await check(target.locator("trix-editor")).toBeFocused();
  }

  await openEdit();
  await check(editor).toHaveText("Original reply");
  await editor.fill("Revised fixture reply");
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  await check(page).toHaveURL(origin + forumPath);
  await topicLink.click();
  await openEdit();
  await check(editor).toHaveText("Revised fixture reply");

  await save.click();
  await check(page.getByText("Fixture rejected comment_update")).toBeVisible();
  await check(editor).toHaveText("Revised fixture reply");
  await save.click();
  await check.poll(() => attempts.comment_update.length).toBe(2);
  await editor.fill("Newer edit while saving");
  pendingEdit.resolve();
  await check(comment.locator(".content")).toHaveText("Revised fixture reply");
  await check(editor).toHaveCount(0);

  await openEdit(page.locator("#c-12"));
  await check(page.locator("#c-12 trix-editor")).toContainText("Thanks for the details.");
  await touchButton(page.locator("#c-12 .comment-edit").getByRole("button", { name: "Cancel" }));
  await check(page.locator("#c-12 .content")).toBeVisible();
  await openEdit();
  await check(editor).toHaveText("Newer edit while saving");

  activeMember = peer;
  await page.reload();
  await openEdit();
  await check(editor).toHaveText("Revised fixture reply");
  await editor.fill("Separate member draft");
  activeMember = member;
  await page.reload();
  await openEdit();
  await check(editor).toHaveText("Newer edit while saving");

  await edit.getByRole("button", { name: "Cancel", exact: true }).click();
  await check(comment.locator(".content")).toHaveText("Revised fixture reply");
  await openEdit();
  await check(editor).toHaveText("Revised fixture reply");

  await editor.fill("Final saved edit");
  await save.click();
  await check(comment.locator(".content")).toHaveText("Final saved edit");
  await openEdit();
  const editDraftKey = `dcamp_prototype_comment_edit_${member.id}_${original.id}`;
  await check.poll(() => page.evaluate((key) => localStorage.getItem(key), editDraftKey)).toBeNull();
  await check(editor).toHaveText("Final saved edit");

  await editor.fill("Older edit from this tab");
  const otherTab = await context.newPage();
  await otherTab.addInitScript(() => {
    // Older Android WebViews have getRandomValues but lack randomUUID.
    Object.defineProperty(window.crypto, "randomUUID", { value: undefined });
  });
  await otherTab.addInitScript({ path: new URL("../frontend/dcamp-comment-edit-drafts.js", import.meta.url).pathname });
  otherTab.on("pageerror", error => errors.push(error.message));
  await otherTab.goto(origin + topicPath);
  const otherComment = otherTab.locator("#c-11");
  await otherComment.getByRole("button", { name: "Actions" }).click();
  await otherComment.getByRole("button", { name: "Edit", exact: true }).click();
  const otherEditor = otherComment.locator(".comment-edit trix-editor");
  await check(otherEditor).toHaveText("Older edit from this tab");
  await otherEditor.fill("Newer edit from a second tab");
  await edit.getByRole("button", { name: "Cancel", exact: true }).click();
  await check(comment.locator(".content")).toHaveText("Final saved edit");
  await openEdit();
  await check(editor).toHaveText("Newer edit from a second tab");
  await otherTab.close();

  assert.equal(attempts.comment_create.length, 2);
  for (const payload of attempts.comment_create) {
    assert.equal(payload.get("message_id"), String(topic.id));
    assert.equal(payload.get("body"), restored);
  }
  assert.equal(attempts.comment_update.length, 3);
  for (const payload of attempts.comment_update) {
    assert.equal(payload.get("id"), String(original.id));
  }
  const submittedEdits = attempts.comment_update.map((payload) => payload.get("body"));
  assert.equal(submittedEdits[0], submittedEdits[1]);
  assert.match(submittedEdits[0], /Revised fixture reply/);
  assert.match(submittedEdits[2], /Final saved edit/);
  assert.deepEqual([...images], [
    ["/fixture/pasted.png", { type: "image/png", bytes: png }],
    ["/fixture/picked.png", { type: "image/png", bytes: png }],
  ]);
  await context.close();
  assert.deepEqual(unexpected, [], "Unexpected requests (blocked)");
  assert.deepEqual(errors, [], "Uncaught browser errors");
} finally {
  pendingEdit.resolve();
  await browser.close();
}

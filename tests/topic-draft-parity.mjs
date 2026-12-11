import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { touchButton } from "./helpers/touch-button.mjs";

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

const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  const unexpectedRequests = [];
  const pageErrors = [];
  let composerLoads = 0;

  // Fulfill only fixture reads and pinned assets. Block all other traffic.
  await context.routeWebSocket("**/*", (socket) => socket.close());
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const action = url.searchParams.get("action");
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
      if (url.pathname === newTopicPath) composerLoads++;
      return route.fulfill({ body: html, contentType: "text/html" });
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

  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const check = expect.configure({ timeout: 5000 });
  const subject = page.getByPlaceholder("Subject", { exact: true });
  const editor = page.locator("trix-editor");
  const bold = editor.locator("strong");
  const subjectText = 'Fixture draft with "quotes" & punctuation';
  const plainText = "Plain text:";
  const boldText = "bold draft";
  const bodyText = `${plainText} ${boldText}`;

  const controls = readFileSync("src-tauri/src/ios-composer-controls.js", "utf8");
  await page.addInitScript({ content: `const dcampTextPage = true;\n${controls}` });
  await page.goto(origin + forumPath);
  await page.getByRole("button", { name: /New message/ }).click();
  await check(page).toHaveURL(origin + newTopicPath);
  await check(page.getByRole("heading", { name: "New message", exact: true })).toBeVisible();
  await check(subject).toHaveValue("");
  await check(editor).toHaveText("");

  // Wait for the subject autofocus before typing into Trix.
  await check(subject).toBeFocused();
  await subject.fill(subjectText);
  await editor.fill(plainText);
  await editor.press("End");
  await editor.press("Space");
  await touchButton(page.locator('trix-toolbar button[data-trix-attribute="bold"]'));
  await check.poll(() => editor.evaluate(element => element.editor.attributeIsActive("bold"))).toBeTruthy();
  await page.keyboard.insertText(boldText);
  await check(editor).toHaveText(bodyText);
  await check(bold).toHaveText(boldText);

  // Wait for the SPA's debounced save without seeding or changing its storage.
  await page.waitForFunction(({ key, subjectText, boldText }) => {
    const draft = JSON.parse(localStorage.getItem(key));
    return draft?.subject === subjectText && draft.body.includes(`<strong>${boldText}</strong>`);
  }, { key: `dcamp_draft_msg_${forum.id}`, subjectText, boldText });

  const loadsBeforeReload = composerLoads;
  await page.reload();
  assert.equal(composerLoads, loadsBeforeReload + 1, "Reload must fetch a new composer document");
  await check(page).toHaveURL(origin + newTopicPath);
  await check(subject).toHaveValue(subjectText);
  await check(editor).toHaveText(bodyText);
  await check(bold).toHaveText(boldText);
  await check(page.getByRole("button", { name: "Post this message", exact: true })).toBeEnabled();

  await context.close();
  assert.deepEqual(unexpectedRequests, [], "Unexpected API calls or write attempts");
  assert.deepEqual(pageErrors, [], "Uncaught browser errors");
  console.log("Pinned SPA restored the unsent new-topic subject and bold formatting after reload. All traffic intercepted, with zero write attempts.");
} finally {
  await browser.close();
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://fr.decentespresso.com";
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
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const topic = {
  id: 10, project_id: forum.id, slug: "fixture-topic", subject: "Fixture thread actions",
  author: { id: 2, name: "Fixture Peer" }, body: "<p>Fixture topic body</p>",
  created_at: Math.floor(Date.now() / 1000), lang: "en",
  boosts: { mine: "👍", list: [
    { content: "👍", count: 2 }, { content: "❤️", count: 10 }, { content: "Nice shot", count: 3 },
  ] },
};
const topicPath = `/dcamp/${forum.slug}/${topic.slug}`;
const reads = {
  bootstrap: { me: member, projects: [forum], categories: [], lang: "en", can_post: 1 },
  resolve_msg: { id: topic.id, project_id: forum.id, slug: topic.slug, board_slug: forum.slug },
  categories: { categories: [] },
  notif_poll: { items: [] },
};

let state = { following: 0, muted: 0 };
let rejectNextWrite = false;
const writes = [];
const unexpectedWrites = [];
const pageErrors = [];
const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.routeWebSocket("**/*", (socket) => socket.close());
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const action = url.searchParams.get("action");
    const isApi = url.origin === origin && url.pathname === apiPath;
    if (request.method() !== "GET") {
      const body = new URLSearchParams(request.postData());
      if (isApi && request.method() === "POST" && action === "boost_toggle" &&
          body.get("action") === action && body.get("parent_type") === "message" &&
          body.get("parent_id") === String(topic.id) && body.get("content") === "👍" &&
          body.size === 4 && topic.boosts.mine === "👍") {
        topic.boosts.mine = "";
        topic.boosts.list[0].count = 1;
        return route.fulfill({ json: { ok: true, boosts: topic.boosts } });
      }
      const field = { thread_follow: "follow", thread_mute: "mute" }[action];
      const value = body.get(field);
      if (request.method() !== "POST" || !isApi || !field || !["0", "1"].includes(value) ||
          body.get("action") !== action || body.get("id") !== String(topic.id) ||
          body.size !== 3) {
        unexpectedWrites.push(`${request.method()} ${url.pathname} ${action ?? ""}`);
        return route.abort();
      }

      writes.push([action, Number(value)]);
      if (rejectNextWrite) {
        rejectNextWrite = false;
        return route.fulfill({ json: { ok: false, error: `Fixture rejected ${action}` } });
      }

      // Match the native baseline fixture's follow/mute transitions.
      const enabled = Number(value);
      state = field === "follow"
        ? { following: enabled, muted: 1 - enabled }
        : { following: enabled ? 0 : state.following, muted: enabled };
      const result = field === "follow" ? { following: state.following } : state;
      return route.fulfill({ json: { ok: true, ...result } });
    }
    if (isApi && action === "message" && url.searchParams.get("id") === String(topic.id)) {
      return route.fulfill({ json: {
        ok: true, message: topic, comments: [], project_name: forum.name, ...state,
      } });
    }
    if (isApi && Object.hasOwn(reads, action)) {
      return route.fulfill({ json: { ok: true, ...reads[action] } });
    }
    if (url.origin === origin && url.pathname === topicPath && request.isNavigationRequest()) {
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
  const overlay = readFileSync("src-tauri/src/reaction-accessibility.js", "utf8");
  await page.addInitScript({ content: `(() => {
    const dcampForumPage = location.origin === ${JSON.stringify(origin)};
    ${overlay}
  })();` });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const check = expect.configure({ timeout: 5000 });
  const detail = page.locator(".msg-detail");
  const follow = detail.locator(".thread-follow");
  const actions = detail.getByRole("button", { name: "Actions", exact: true });
  const muteAction = detail.getByRole("button", { name: /^(Unmute|Mute) thread$/ });

  async function checkState(following, muted) {
    assert.deepEqual(state, { following, muted });
    await check(follow).toHaveText(following ? "Following" : "Follow");
    await check(follow).toBeEnabled();
    await actions.click();
    await check(muteAction).toHaveText(muted ? "Unmute thread" : "Mute thread");
    await actions.click();
  }

  async function change(action, value, { following, muted, feedback, reject = false }) {
    const previousWrites = writes.length;
    rejectNextWrite = reject;
    if (action === "thread_follow") {
      await follow.click();
    } else {
      await actions.click();
      await muteAction.click();
    }
    await check(page.locator(reject ? ".toast-warn" : ".toast").getByText(feedback, {
      exact: true,
    })).toBeVisible();
    assert.deepEqual(writes.slice(previousWrites), [[action, value]]);
    await checkState(following, muted);
  }

  await page.goto(origin + topicPath);
  await expect(detail.locator('[data-emoji="👍"] .g')).toHaveText(["👍", "👍"]);
  await expect(detail.locator('[data-emoji="❤️"] .g')).toHaveCount(8);
  await expect(detail.locator('[data-emoji="❤️"] .n')).toHaveText("+2");
  await expect(detail.getByRole("button", { name: "👍, 2", pressed: true })).toBeVisible();
  await expect(detail.getByRole("button", { name: "❤️, 10", pressed: false })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Nice shot, 3", pressed: false })).toBeVisible();
  await detail.getByRole("button", { name: "👍, 2", pressed: true }).click();
  await expect(detail.getByRole("button", { name: "👍, 1", pressed: false })).toBeVisible();
  await check(detail.getByRole("heading", { name: topic.subject })).toBeVisible();
  await checkState(0, 0);

  await change("thread_follow", 1, {
    following: 0, muted: 0, feedback: "Fixture rejected thread_follow", reject: true,
  });
  await change("thread_follow", 1, {
    following: 1, muted: 0, feedback: "Following this thread.",
  });
  await change("thread_mute", 1, {
    following: 1, muted: 0, feedback: "Fixture rejected thread_mute", reject: true,
  });
  await change("thread_mute", 1, {
    following: 0, muted: 1, feedback: "Muted: no notifications, and this thread is left out of your summaries.",
  });
  await page.reload();
  await checkState(0, 1);

  await change("thread_mute", 0, { following: 0, muted: 0, feedback: "Unmuted." });
  await change("thread_follow", 1, {
    following: 1, muted: 0, feedback: "Following this thread.",
  });
  await change("thread_follow", 0, {
    following: 0, muted: 1, feedback: "You won’t be notified about this thread any more, and it’s left out of your summaries.",
  });
  await page.reload();
  await checkState(0, 1);
  await change("thread_follow", 1, {
    following: 1, muted: 0, feedback: "Following this thread.",
  });
  await page.reload();
  await checkState(1, 0);
} finally {
  await browser.close();
  assert.deepEqual(unexpectedWrites, [], "unexpected write attempts");
  assert.deepEqual(pageErrors, [], "uncaught browser errors");
}

console.log("Pinned SPA thread actions passed for follow, unfollow, mute, unmute, reload, and rejected-write recovery.");

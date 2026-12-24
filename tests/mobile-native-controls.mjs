import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "https://fr.decentespresso.com";
const source = file => readFileSync(file, "utf8");
const pageBody = `
  <button id="me-chip">Account</button><div id="me-dropdown"></div>
  <main class="nfy-out"><div class="nfy-list">
    <article class="nfy-row" data-id="t42">
      <a class="nfy-a" href="/dcamp/general-forum/topic">Test topic</a>
      <button class="nfy-mark">Mark read</button>
    </article>
  </div></main><textarea aria-label="Draft"></textarea>`;

async function fixture(run, ios, platform = ios ? "ios" : "android") {
  const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
  try {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 760 } });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === origin && url.pathname === "/dcamp/" && route.request().isNavigationRequest()) {
        return route.fulfill({ contentType: "text/html", body: pageBody });
      }
      if (url.href === "https://api.github.com/repos/skialpine/dcamp-proto/releases?per_page=30") {
        return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: [
          { tag_name: "v0.1.0-beta.3", assets: [{ state: "uploaded", name: "dcamp.apk" }] },
          { tag_name: "v0.1.0-beta.10", assets: [{ state: "uploaded", name: "dcamp.apk" }] },
          { tag_name: "v0.1.0-beta.4", assets: [{ state: "uploaded", name: "dcamp_ios-unsigned.ipa" }] },
          { tag_name: "v0.1.0-beta.5", assets: [{ state: "uploaded", name: "dcamp.dmg" }] },
          { tag_name: "v0.1.0-beta.6", assets: [{ state: "uploaded", name: "dcamp.exe" }] },
          { tag_name: "v0.1.0-beta.7", assets: [{ state: "uploaded", name: "dcamp.deb" }] },
          { tag_name: "v0.1.0-beta.8", assets: [{ state: "uploaded", name: "dcamp-arm64-release-unsigned.apk" }] },
          { tag_name: "v0.1.0-beta.11", draft: true, assets: [{ state: "uploaded", name: "dcamp.apk" }] },
        ] });
      }
      return route.abort();
    });
    await page.addInitScript(() => {
      window.DCAMP_AUTHED = 1;
      window.dcampApp = { state: () => ({ me: { id: 51 } }), t: label => label };
      window.nativeUndo = [];
      window.__TAURI_INTERNALS__ = { invoke: async (_, args) => nativeUndo.push(args.available) };
    });
    await page.addInitScript({ content: `(() => {
      const dcampForumPage = location.origin === ${JSON.stringify(origin)};
      const dcampNewIos = ${ios};
      const dcampSystemNewUndo = ${ios};
      const dcampInstalledVersion = "0.1.0-beta.2";
      const dcampReleasePlatform = ${JSON.stringify(platform)};
      ${source("frontend/dcamp-new-undo.js")}
      ${source("src-tauri/src/mobile-new-gestures.js")}
      ${source("src-tauri/src/release-check.js")}
    })();` });
    await page.goto(origin + "/dcamp/");
    await run(page);
  } finally {
    await browser.close();
  }
}

async function touch(page, kind, x) {
  await page.locator(".nfy-a").evaluate((target, { kind, x }) => {
    const finger = new Touch({ identifier: 1, target, clientX: x, clientY: 55 });
    target.dispatchEvent(new TouchEvent(kind, {
      bubbles: true, cancelable: true, touches: kind === "touchend" ? [] : [finger],
      changedTouches: [finger],
    }));
  }, { kind, x });
}

test("iPhone swipe marks a New topic and the system undo restores it", () => fixture(async page => {
  await page.addStyleTag({ content: ".nfy-row { height: 120px; }" });
  const row = page.locator(".nfy-row");
  const swipeLabel = row.locator(".dcamp-new-swipe-label");
  await expect(row).toHaveCSS("touch-action", "pan-y pinch-zoom");
  const input = await page.context().newCDPSession(page);
  const send = (type, touchPoints = []) => input.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", [{ x: 125, y: 55 }]);
  await send("touchMove", [{ x: 120, y: 95 }]);
  await send("touchEnd");
  await expect(row).toHaveCSS("translate", "none");
  await expect(row).toBeVisible();
  await expect(swipeLabel).toHaveCount(0);

  await send("touchStart", [{ x: 370, y: 55 }]);
  await send("touchMove", [{ x: 332, y: 66 }]);
  await expect(row).toHaveCSS("translate", "-38px");
  await send("touchEnd");
  await expect(row).toHaveCSS("translate", "none");
  await expect(row).toBeVisible();

  await send("touchStart", [{ x: 370, y: 55 }]);
  await send("touchMove", [{ x: 332, y: 66 }]);
  await send("touchMove", [{ x: 266, y: 84 }]);
  await expect(row).toHaveCSS("translate", "-104px");
  await expect(swipeLabel).toHaveText("Mark read");
  const labelBox = await swipeLabel.boundingBox();
  const rowBox = await row.boundingBox();
  assert.equal(labelBox.x, rowBox.x + rowBox.width);
  await send("touchEnd");
  await expect(page.getByText("Test topic")).toBeHidden();
  await expect(swipeLabel).toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => nativeUndo), [true]);
  await page.getByRole("textbox", { name: "Draft" }).focus();
  assert.deepEqual(await page.evaluate(() => nativeUndo), [true, false]);
  await page.evaluate(() => window.dispatchEvent(new Event("dcamp-native-new-undo")));
  await expect(page.getByText("Test topic")).toBeHidden();
  await page.locator("#dcamp-new-undo button").focus();
  await page.evaluate(() => window.dispatchEvent(new Event("dcamp-native-new-undo")));
  await expect(page.getByText("Test topic")).toBeVisible();
}, true));

test("Android long-press offers Mark read before changing the row", () => fixture(async page => {
  await touch(page, "touchstart", 180);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Mark read" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  assert.equal(await page.locator(".nfy-a").evaluate(link => {
    link.addEventListener("click", event => event.preventDefault(), { once: true });
    const activation = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 });
    let fired = false;
    link.addEventListener("click", () => { fired = true; }, { once: true });
    link.dispatchEvent(activation);
    return fired;
  }), true);
  await touch(page, "touchstart", 180);
  await expect(dialog.getByRole("button", { name: "Mark read" })).toBeVisible();
  await dialog.getByRole("button", { name: "Mark read" }).click();
  await expect(page.locator(".nfy-a")).toBeHidden();
}, false));

test("Android update check picks the newer published Android release", () => fixture(async page => {
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: "Check for update", exact: true }).click();
  await expect(page.getByRole("link", { name: "View update" })).toHaveAttribute(
    "href", "https://github.com/skialpine/dcamp-proto/releases/tag/v0.1.0-beta.10",
  );
  await expect(page.getByRole("link", { name: "Download installer" })).toHaveAttribute(
    "href", "https://github.com/skialpine/dcamp-proto/releases/download/v0.1.0-beta.10/dcamp.apk",
  );
}, false));

test("iPhone update check announces a newer release and points to SideStep without a download", () => fixture(async page => {
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: "Check for update", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Update available · v0.1.0-beta.4. Install it with SideStep or the tool you used to install dcamp.",
  );
  await expect(page.getByRole("link", { name: "Download installer" })).toBeHidden();
  await expect(page.getByRole("link", { name: "View update" })).toHaveAttribute(
    "href", "https://github.com/skialpine/dcamp-proto/releases/tag/v0.1.0-beta.4",
  );
}, true));

for (const [platform, beta, extension] of [["macos", 5, "dmg"], ["windows", 6, "exe"], ["linux", 7, "deb"]]) {
  test(`${platform} update check links to its newest compatible package release`, () => fixture(async page => {
    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("button", { name: "Check for update", exact: true }).click();
    await expect(page.getByRole("link", { name: "View update" })).toHaveAttribute(
      "href", `https://github.com/skialpine/dcamp-proto/releases/tag/v0.1.0-beta.${beta}`,
    );
    await expect(page.getByRole("link", { name: "Download installer" })).toHaveAttribute(
      "href", `https://github.com/skialpine/dcamp-proto/releases/download/v0.1.0-beta.${beta}/dcamp.${extension}`,
    );
  }, false, platform));
}

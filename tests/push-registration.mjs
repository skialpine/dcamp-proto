import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright";

const source = readFileSync(new URL("../src-tauri/src/push.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../baseline/spa/dcamp.css", import.meta.url), "utf8");
const preferenceKey = "dcamp_prototype_push_member";
const bindingKey = "dcamp_prototype_push_binding";

async function fixture(run, platform = "apns", previousOptIn = null) {
  let pollingAccount = null;
  const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    const writes = [];
    let failRegistration = false;
    let failUnregister = false;
    await context.exposeBinding("mockPollConfiguration", (_context, { member, ask }) => {
      if (ask) pollingAccount = member;
      if (!member || pollingAccount !== member) pollingAccount = null;
    });
    await context.exposeBinding("mockPollingEnabled", () => pollingAccount !== null);
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === "GET" && url.pathname === "/dcamp/") {
        return route.fulfill({
          contentType: "text/html",
          body: '<link rel="stylesheet" href="/fixture.css"><main id="app"><div class="set-page"></div></main>',
        });
      }
      if (request.method() === "GET" && url.pathname === "/fixture.css") {
        return route.fulfill({ contentType: "text/css", body: css });
      }
      if (request.method() === "GET" && url.searchParams.get("action") === "notif_poll") {
        return route.fulfill({ json: { ok: true, items: [{ id: 3 }] } });
      }
      if (request.method() === "POST" && url.pathname === "/support/dcamp/api.adp") {
        const action = url.searchParams.get("action");
        writes.push([action, Object.fromEntries(new URLSearchParams(request.postData() ?? ""))]);
        if (action === "push_register" && failRegistration) return route.fulfill({ json: { ok: false } });
        if (action === "push_unregister" && failUnregister) return route.abort();
        return route.fulfill({ json: { ok: true } });
      }
      return route.abort();
    });
    await page.addInitScript((previousOptIn) => {
      window.DCAMP_AUTHED = true;
      window.dcampApp = {
        state: () => ({ me: { id: 17 } }),
        t: (text) => text,
        go: (route) => { window.openedRoute = route; },
      };
      window.pollConfiguration = [];
      window.setInterval = (callback) => { window.pollPush = callback; };
      window.pushStarts = 0;
      window.__TAURI_INTERNALS__ = {
        invoke: async (command, args) => {
          switch (command) {
            case "plugin:dcamp-push|take_route":
              return window.notificationRoutes?.shift() ?? null;
            case "plugin:dcamp-push|configure_poll":
              window.pollConfiguration.push(args);
              return window.mockPollConfiguration(args);
            case "plugin:dcamp-push|poll_delivered":
              return window.nativeDelivered ?? [];
            case "plugin:dcamp-push|poll_status":
              return (await window.mockPollingEnabled()) ? (window.nativePollStatus ?? 1) : 0;
            case "plugin:dcamp-push|previous_poll_opt_in":
              return previousOptIn;
            case "plugin:dcamp-push|start":
              window.pushStarts++;
              return;
            case "plugin:dcamp-push|token":
              if (window.pushError) throw window.pushError;
              return window.pushToken ?? null;
            default:
              throw new Error(command);
          }
        },
      };
    }, previousOptIn);
    await page.addInitScript({ content: `const dcampPushPlatform = ${JSON.stringify(platform)};
      const dcampForumPage = ["https://decentespresso.com", "https://fr.decentespresso.com"].includes(location.origin);
      ${source}` });
    await page.goto("https://decentespresso.com/dcamp/");
    await run({
      page,
      writes,
      enable: page.getByRole("button", { name: "Enable device notifications" }),
      disable: page.getByRole("button", { name: "Turn off device notifications" }),
      retry: page.getByRole("button", { name: "Retry device notification registration" }),
      status: (text) => page.getByRole("status").filter({ hasText: text }).waitFor(),
      rejectRegistration: () => { failRegistration = true; },
      acceptRegistration: () => { failRegistration = false; },
      rejectUnregister: () => { failUnregister = true; },
    });
  } finally {
    await browser.close();
  }
}

test("unreadable prior push binding blocks registration without breaking settings", () => fixture(async ({
  page, writes, enable, status,
}) => {
  for (const value of ["{", "", JSON.stringify({ member: "17", token: "existing", confirmed: "false" })]) {
    await page.evaluate(({ key, value }) => {
      localStorage.setItem(key, value);
      window.pushToken = "replacement";
    }, { key: bindingKey, value });
    await enable.click();
    await status("Couldn’t read this device’s notification registration");
    assert.equal(await page.evaluate(key => localStorage.getItem(key), bindingKey), value);
  }
  assert.equal(await page.evaluate(() => window.pushStarts), 0);
  assert.deepEqual(writes, []);
}));

test("push stays opt-in, reports native failures, and retries explicitly", () => fixture(async ({
  page, writes, enable, disable, retry, status,
}) => {
  assert.equal(await page.evaluate(() => window.pushStarts), 0);
  assert.deepEqual(writes, []);
  assert.equal(await retry.isVisible(), false);
  await enable.click();
  await status("Waiting for device notification registration");
  assert.equal(await retry.isVisible(), false);

  await page.evaluate(() => {
    window.pushError = "permission_denied";
    window.pollPush();
  });
  await status("Allow notifications in system settings");
  await retry.waitFor();
  await page.evaluate(() => window.pollPush());
  assert.equal(await page.evaluate(() => window.pushStarts), 1);
  assert.deepEqual(writes, []);

  await page.evaluate(() => { window.pushError = "registration_failed"; });
  await retry.click();
  await status("Couldn’t register this device");
  assert.equal(await page.evaluate(() => window.pushStarts), 2);

  await page.evaluate(() => {
    window.pushError = "";
    window.pushToken = "apns-token";
  });
  await retry.click();
  await status("Device notifications are enabled");
  assert.equal(await retry.isVisible(), false);
  assert.equal(await page.evaluate(() => window.pushStarts), 3);
  assert.deepEqual(writes, [["push_register", { platform: "apns", token: "apns-token" }]]);

  await disable.click();
  await enable.waitFor();
  assert.deepEqual(writes.at(-1), ["push_unregister", { token: "apns-token" }]);
  assert.deepEqual(await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)),
    [preferenceKey, bindingKey]), [null, null]);
}));

test("server rejection can be retried without another native start, then logout unregisters", () => fixture(async ({
  page, writes, enable, retry, status, rejectRegistration, acceptRegistration,
}) => {
  rejectRegistration();
  await page.evaluate(() => { window.pushToken = "apns-token"; });
  await enable.click();
  await status("Couldn’t save device notification registration");
  assert.equal(writes.length, 1);
  await page.evaluate(() => window.pollPush());
  acceptRegistration();
  await retry.click();
  await status("Device notifications are enabled");
  assert.equal(await page.evaluate(() => window.pushStarts), 1);
  assert.equal(writes.filter(([action]) => action === "push_register").length, 2);
  await page.evaluate(() => fetch("/support/dcamp/api.adp?action=auth_logout", { method: "POST" }));
  assert.deepEqual(writes.slice(-2), [
    ["push_unregister", { token: "apns-token" }],
    ["auth_logout", {}],
  ]);
  assert.deepEqual(await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)),
    [preferenceKey, bindingKey]), [null, null]);
}));

test("logout tries to remove an unconfirmed binding and proceeds if cleanup fails", () => fixture(async ({
  page, writes, enable, status, rejectRegistration, rejectUnregister,
}) => {
  rejectRegistration();
  rejectUnregister();
  await page.evaluate(() => { window.pushToken = "apns-token"; });
  await enable.click();
  await status("Couldn’t save device notification registration");
  await page.evaluate(() => fetch("/support/dcamp/api.adp?action=auth_logout", { method: "POST" }));
  assert.deepEqual(writes.slice(-2), [
    ["push_unregister", { token: "apns-token" }],
    ["auth_logout", {}],
  ]);
  assert.deepEqual(await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)),
    [preferenceKey, bindingKey]), [null, JSON.stringify({ member: "17", token: "apns-token" })]);
}));

test("iOS polling uses the same settings and tap routing without registering a push token", () => fixture(async ({
  page, writes, enable, status,
}) => {
  await enable.click();
  await status("Checking permission for background notifications");
  assert.deepEqual(await page.evaluate(() => window.pollConfiguration.at(-1)), { member: "17", ask: true });
  await page.evaluate(() => {
    window.nativePollStatus = 2;
    window.notificationRoutes = [JSON.stringify({ person_id: "18", route: "/dm/5" })];
    window.pollPush();
  });
  await status("Background notifications are enabled.");
  assert.equal(await page.evaluate(() => window.openedRoute), undefined);
  await page.evaluate(async () => {
    window.notificationRoutes = [JSON.stringify({ person_id: "17", route: "/dm/5" })];
    window.pollPush();
  });
  await page.waitForFunction(() => window.openedRoute === "/dm/5");
  await page.evaluate(() => fetch("/support/dcamp/api.adp?action=auth_logout", { method: "POST" }));
  assert.deepEqual(await page.evaluate(() => window.pollConfiguration.at(-1)), { member: null, ask: false });
  assert.deepEqual(writes, [["auth_logout", {}]]);
}, "poll"));

test("an inactive Mac leaves its queue for the native check only while device notifications are enabled", () => fixture(async ({
  page, enable, disable, status,
}) => {
  const checkQueue = (focused) => page.evaluate(async (focused) => {
    document.hasFocus = () => focused;
    const response = await fetch("/support/dcamp/api.adp?action=notif_poll");
    return (await response.json()).items;
  }, focused);
  assert.deepEqual(await checkQueue(false), [{ id: 3 }]);
  await enable.click();
  await page.evaluate(() => {
    window.nativePollStatus = 2;
    window.pollPush();
  });
  await status("Background notifications are enabled while dcamp is running");
  assert.deepEqual(await checkQueue(false), []);
  assert.deepEqual(await checkQueue(true), [{ id: 3 }]);
  await page.evaluate(async () => {
    window.nativePollStatus = 1;
    window.dispatchEvent(new Event("focus"));
    await window.pollPush();
  });
  assert.deepEqual(await checkQueue(false), []);
  await disable.click();
  assert.deepEqual(await checkQueue(false), [{ id: 3 }]);
}, "mac-poll"));

test("a French page keeps the device opt-in and can route alerts and stop polling on sign-out", () => fixture(async ({
  page, enable, disable, writes,
}) => {
  await enable.click();
  await disable.waitFor();
  await page.goto("https://fr.decentespresso.com/dcamp/");
  await disable.waitFor();
  assert.deepEqual(await page.evaluate(() => window.pollConfiguration), [{ member: "17", ask: false }]);
  await page.evaluate(() => {
    window.notificationRoutes = [JSON.stringify({ person_id: "17", route: "/message/5?c=9" })];
    window.pollPush();
  });
  await page.waitForFunction(() => window.openedRoute === "/message/5?c=9");
  await page.evaluate(() => fetch("/support/dcamp/api.adp?action=auth_logout", { method: "POST" }));
  assert.deepEqual(await page.evaluate(() => window.pollConfiguration.at(-1)), { member: null, ask: false });
  assert.deepEqual(writes, [["auth_logout", {}]]);
  await page.goto("https://decentespresso.com/dcamp/");
  await page.waitForFunction(() => window.pollConfiguration.length === 1);
  await enable.waitFor();
}, "poll"));

test("Apple push imports a polling opt-in once and respects an APNs opt-out after reload", () => fixture(async ({
  page, enable, disable,
}) => {
  await disable.waitFor();
  await page.waitForFunction(() => window.pushStarts === 1);
  await disable.click();
  await page.reload();
  await page.evaluate(() => window.pollPush());
  await enable.waitFor();
  assert.equal(await page.evaluate(() => window.pushStarts), 0);
}, "apns", true));

test("Android does not repeat a device notification in the foreground toast queue", () => fixture(async ({
  page, enable, status, writes,
}) => {
  await enable.click();
  await page.evaluate(() => {
    window.nativePollStatus = 2;
    window.nativeDelivered = ["3"];
    window.pollPush();
  });
  await status("Background notifications are enabled.");
  const items = await page.evaluate(async () => {
    const response = await fetch("/support/dcamp/api.adp?action=notif_poll");
    return (await response.json()).items;
  });
  assert.deepEqual(items, []);
  assert.deepEqual(writes, []);
}, "android-poll"));

for (const platform of ["poll", "mac-poll"]) {
  test(`${platform} rechecks revoked and restored permission without prompting`, () => fixture(async ({
    page, enable, status, writes,
  }) => {
    const resume = (state) => page.evaluate(({ state, platform }) => {
      window.nativePollStatus = state;
      if (platform === "mac-poll") window.dispatchEvent(new Event("focus"));
      else document.dispatchEvent(new Event("visibilitychange"));
    }, { state, platform });
    await page.evaluate(() => { window.nativePollStatus = 2; });
    await enable.click();
    await status("Background notifications are enabled");
    await resume(3);
    await status("Allow notifications in system settings");
    await resume(2);
    await status("Background notifications are enabled");
    assert.deepEqual(await page.evaluate(() => window.pollConfiguration.slice(-3)), [
      { member: "17", ask: true },
      { member: "17", ask: false },
      { member: "17", ask: false },
    ]);
    assert.deepEqual(writes, []);
  }, platform));
}

test("FCM rotates immediately after confirmation, backs off on failure and stops on opt-out", () => fixture(async ({
  page, enable, disable, status, writes, rejectRegistration, acceptRegistration, retry,
}) => {
  const rotate = token => page.evaluate(token => {
    window.pushToken = token;
    return window.pollPush();
  }, token);
  const start = Date.now();
  await page.clock.setFixedTime(new Date(start));
  await rotate("first");
  assert.deepEqual(writes, []);
  await enable.click();
  await status("Device notifications are enabled");
  rejectRegistration();
  await rotate("second");
  await status("Couldn’t save device notification registration");
  assert.deepEqual(writes, [
    ["push_register", { platform: "fcm", token: "first" }],
    ["push_unregister", { token: "first" }],
    ["push_register", { platform: "fcm", token: "second" }],
  ]);
  acceptRegistration();
  await rotate("third");
  assert.equal(await retry.isVisible(), true);
  assert.equal(writes.length, 3);
  await page.clock.setFixedTime(new Date(start + 30000));
  await page.evaluate(() => window.pollPush());
  await status("Device notifications are enabled");
  assert.deepEqual(writes.slice(3), [
    ["push_unregister", { token: "second" }],
    ["push_register", { platform: "fcm", token: "third" }],
  ]);
  assert.equal(await page.evaluate(() => window.pushStarts), 1);
  await disable.click();
  await enable.waitFor();
  await rotate("fourth");
  assert.deepEqual(writes.slice(5), [["push_unregister", { token: "third" }]]);
}, "fcm"));

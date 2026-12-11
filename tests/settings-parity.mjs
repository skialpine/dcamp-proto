import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";
import { expect } from "playwright/test";
import { connectAndroidFixture } from "./helpers/android-webview.mjs";
import { launchWindowsFixture } from "./helpers/windows-webview.mjs";
import { html, assets } from "./helpers/pinned-spa.mjs";

const homePath = "/dcamp/";
const settingsPath = "/dcamp/settings";
const apiPath = "/support/dcamp/api.adp";

const check = expect.configure({ timeout: 5000 });
const android = await connectAndroidFixture();
const native = android ?? await launchWindowsFixture();
const browser = native?.browser ?? await launchOfflineBrowser();

async function checkSettings(role, canPost, canSeeProblems, origin = "https://decentespresso.com") {
  const context = native?.page.context() ?? await browser.newContext({ offline: true, serviceWorkers: "block" });
  const routes = native?.page ?? context;
  const writes = [];
  const unexpectedWrites = [];
  const pageErrors = [];
  const member = { id: canPost ? 41 : 42, name: "Fixture Member", about: "Initial bio" };
  const location = { located: 1, country_code: "US", city: "Denver", show_location: 1 };
  const notifications = {
    types: ["mention", "dm"], email: ["mention"], popup: ["dm"], newthread: "off",
    can_problems: Number(canSeeProblems),
  };
  const uiPrefs = { dcamp_theme: "light" };

  try {
    // Keep account state in the fixture. Every request is fulfilled locally or blocked.
    await routes.routeWebSocket("**/*", (socket) => socket.close());
    await routes.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const action = url.searchParams.get("action");
      const isApi = url.origin === origin && url.pathname === apiPath;
      if (request.method() !== "GET") {
        if (!isApi || request.method() !== "POST" ||
            !["settings_save", "location_save", "notif_prefs_save", "ui_prefs_save"].includes(action)) {
          unexpectedWrites.push(`${request.method()} ${url.pathname} ${action ?? ""}`.trim());
          return route.abort();
        }
        const body = Object.fromEntries(new URLSearchParams(request.postData()));
        writes.push(body);
        switch (action) {
          case "settings_save":
            Object.assign(member, { name: body.name, about: body.about });
            if ("show_location" in body) location.show_location = Number(body.show_location);
            break;
          case "location_save":
            Object.assign(location, { country_code: body.country, city: body.city });
            break;
          case "notif_prefs_save":
            Object.assign(notifications, {
              email: body.email.split(",").filter(Boolean),
              popup: body.popup.split(",").filter(Boolean),
              newthread: body.newthread,
            });
            break;
          case "ui_prefs_save":
            if (body.name === "dcamp_theme") uiPrefs.dcamp_theme = body.value;
            break;
        }
        return route.fulfill({ json: { ok: true } });
      }

      if (url.origin === origin && url.pathname === "/support/api/page_modules" && action === "dcamp_list") {
        return route.fulfill({ json: { ok: true, modules: [] } });
      }
      if (isApi) {
        const reads = {
          bootstrap: {
            me: member, projects: [], categories: [], lang: "en",
            can_post: Number(canPost), is_admin: 0, ui_prefs: uiPrefs,
            home: { info: { first: 1 } },
          },
          location_get: location,
          notif_prefs_get: notifications,
          summary_prefs_get: { email_enabled: 0 },
          person_mutes: { people: [] },
          notif_poll: { items: [] },
        };
        if (Object.hasOwn(reads, action)) {
          return route.fulfill({ json: { ok: true, ...reads[action] } });
        }
        return route.abort();
      }
      if (url.origin === origin && request.isNavigationRequest() &&
          [homePath, settingsPath].includes(url.pathname)) {
        return route.fulfill({ body: html, contentType: "text/html" });
      }
      const file = url.pathname.split("/").at(-1);
      if ([origin, "https://fast.decentespresso.com"].includes(url.origin) && assets.has(file) &&
          ["script", "stylesheet"].includes(request.resourceType())) {
        return route.fulfill(assets.get(file));
      }
      return route.abort();
    });

    const page = native?.page ?? await context.newPage();
    if (!native) {
      const overlay = readFileSync("src-tauri/src/settings-accessibility.js", "utf8");
      await page.addInitScript({ content: `(() => {
        const dcampForumPage = location.origin === ${JSON.stringify(origin)};
        ${overlay}
      })();` });
    }
    if (!native && canSeeProblems) {
      const diagnostics = readFileSync("src-tauri/src/diagnostics.js", "utf8");
      await page.addInitScript({ content: `(() => {
        const dcampForumPage = true;
        window.__TAURI_INTERNALS__ = { invoke: async (_, { request }) => {
          if (request.kind === "status") return localStorage.fixtureLogEnabled === "true";
          if (request.kind === "enable") localStorage.fixtureLogEnabled = String(request.enabled);
          if (request.kind === "record") localStorage.fixtureLog = JSON.stringify(request.event);
          if (request.kind === "clear") delete localStorage.fixtureLog;
          if (request.kind === "read") return localStorage.fixtureLog ?? "";
        } };
        ${diagnostics}
      })();` });
    }
    page.setDefaultTimeout(5000);
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const account = page.locator("#me-chip");
    const name = page.getByRole("textbox", { name: "Display name", exact: true });
    const about = page.getByRole("textbox", { name: "About me", exact: true });
    const city = page.getByPlaceholder("City", { exact: true });
    const country = page.getByPlaceholder("Search country…");
    const showLocation = page.getByRole("checkbox", { name: "Show my city & country on my profile card" });
    const mentionEmail = page.getByRole("checkbox", { name: /When someone @mentions me,? Email/ });
    const mentionPopup = page.getByRole("checkbox", { name: /When someone @mentions me,? Popup/ });
    const dmPopup = page.getByRole("checkbox", { name: /When someone sends me a direct message,? Popup/ });
    const newTopic = page.getByRole("checkbox", { name: /When someone starts a new topic,? Popup/ });
    const newProblems = page.getByRole("checkbox", { name: /…including new Problems,? Popup/ });
    const dark = page.getByRole("button", { name: "Dark", exact: true });

    async function openSettings() {
      await account.click();
      await page.getByRole("button", { name: "My settings", exact: true }).click();
      await check(page).toHaveURL(origin + settingsPath);
      await check(page.getByRole("heading", { name: "My settings", exact: true })).toBeVisible();
      await check(page.getByRole("link", { name: "dcamp identity", includeHidden: true })).toHaveCount(0);
      await check(page.getByRole("textbox", { name: "Email address", exact: true })).toBeVisible();
    }

    async function expectSavedSettings() {
      await check(name).toHaveValue("Updated Member");
      await check(about).toHaveValue("Updated bio");
      await check(city).toHaveValue("Toronto");
      await check(country).toHaveValue("Canada");
      await check(dark).toHaveClass(/\bactive\b/);
      await check(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await check(mentionEmail).not.toBeChecked();
      await check(mentionPopup).toBeChecked();
      await check(dmPopup).toBeChecked();
      await check(newTopic).toBeChecked();
      if (canPost) {
        await check(showLocation).toBeVisible();
        await check(showLocation).not.toBeChecked();
      } else {
        await check(page.locator("#set-loc-show")).toHaveCount(0);
      }
      if (canSeeProblems) {
        await check(newProblems).toBeEnabled();
        await check(newProblems).not.toBeChecked();
      } else {
        await check(newProblems).toHaveCount(0);
      }
    }

    await page.goto(origin + homePath);
    await check(account).toHaveAccessibleName("Your account: Fixture Member");
    await openSettings();
    if (!native && canSeeProblems) {
      const logging = page.getByRole("checkbox", { name: "Enable diagnostic logging" });
      await check(logging).toBeEnabled();
      await check(logging).not.toBeChecked();
      await logging.check();
      await check.poll(() => page.evaluate(() => localStorage.fixtureLogEnabled)).toBe("true");
      await page.reload();
      await check(logging).toBeChecked();
      await logging.uncheck();
      await check.poll(() => page.evaluate(() => localStorage.fixtureLogEnabled)).toBe("false");
      const output = page.getByRole("textbox", { name: "Diagnostic log" });
      await page.getByRole("button", { name: "View log" }).click();
      await check(output).toHaveValue(/"kind":"open"/);
      await page.getByRole("button", { name: "Clear log" }).click();
      await check(output).toHaveValue("");
    }
    if (native) {
      const textSize = page.getByLabel("Text size", { exact: true });
      await check(textSize).toBeEnabled();
      const initial = await textSize.inputValue();
      const headingWidth = () => page.getByRole("heading", { name: "My settings", exact: true })
        .evaluate(element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return range.getBoundingClientRect().width;
        });
      if (android) {
        await textSize.selectOption("standard");
        await check(textSize).toHaveValue("standard");
        await check(textSize).toBeEnabled();
        const standard = await headingWidth();
        try {
          await textSize.selectOption("extraExtraLarge");
          await check.poll(headingWidth).toBeGreaterThan(standard * 1.3);
          await page.reload();
          await check(textSize).toHaveValue("extraExtraLarge");
          await check.poll(headingWidth).toBeGreaterThan(standard * 1.3);
          await textSize.selectOption("system");
          await check(textSize).toHaveValue("system");
          await check(textSize).toBeEnabled();
        } finally {
          await textSize.selectOption(initial);
          await check(textSize).toHaveValue(initial);
          await check(textSize).toBeEnabled();
        }
      } else {
        const standard = await headingWidth();
        try {
          await textSize.selectOption("1.5");
          await check.poll(headingWidth).toBeGreaterThan(standard * 1.3);
          await page.reload();
          await check(textSize).toHaveValue("1.5");
          await check.poll(headingWidth).toBeGreaterThan(standard * 1.3);
        } finally {
          await textSize.selectOption(initial);
          await check(textSize).toHaveValue(initial);
        }
      }
      assert.deepEqual(writes, [], "Text size changes are device-local");
    }
    await check(name).toHaveValue("Fixture Member");
    await check(about).toHaveValue("Initial bio");
    await check(city).toHaveValue("Denver");
    await check(page.locator("html")).toHaveAttribute("data-theme", "light");
    await check(mentionEmail).toBeChecked();
    await check(mentionPopup).not.toBeChecked();
    await check(newTopic).not.toBeChecked();
    if (canPost) {
      await check(showLocation).toBeChecked();
      await showLocation.uncheck();
    } else {
      await check(page.locator("#set-loc-show")).toHaveCount(0);
    }
    if (canSeeProblems) {
      await check(newProblems).toBeDisabled();
    } else {
      await check(newProblems).toHaveCount(0);
    }

    await name.fill("  Updated Member  ");
    await about.fill("  Updated bio  ");
    await country.fill("Canada");
    await page.locator(".country-it").filter({ hasText: /^CanadaCA$/ }).click();
    await city.fill("  Toronto  ");
    await mentionEmail.uncheck();
    await mentionPopup.check();
    await newTopic.check();
    await dark.click();
    await check(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await check.poll(() => writes.length).toBe(1);
    assert.deepEqual(writes[0], { action: "ui_prefs_save", name: "dcamp_theme", value: "dark" });

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await check(page).toHaveURL(origin + homePath);
    await check(account).toHaveAccessibleName("Your account: Updated Member");
    await openSettings();
    await expectSavedSettings();

    // Removing the cookie makes bootstrap the sole source of the theme on reload.
    if (android) await page.evaluate(() => { document.cookie = "dcamp_theme=; Max-Age=0; Path=/"; });
    else await context.clearCookies({ name: "dcamp_theme" });
    await page.reload();
    await check(page.getByRole("heading", { name: "My settings", exact: true })).toBeVisible();
    await expectSavedSettings();

    const normalizedWrites = writes.slice(1).map(body => body.action === "notif_prefs_save"
      ? { ...body, popup: body.popup.split(",").sort(), email: body.email.split(",").sort() }
      : body).sort((a, b) => a.action.localeCompare(b.action));
    assert.deepEqual(normalizedWrites, [
      { action: "location_save", country: "CA", city: "Toronto" },
      { action: "notif_prefs_save", email: [""], popup: ["dm", "mention"], newthread: canSeeProblems ? "noproblems" : "all" },
      {
        action: "settings_save", name: "Updated Member", avatar_img: "", about: "Updated bio",
        ...(canPost ? { show_location: "0" } : {}),
      },
    ]);
    assert.equal(location.show_location, canPost ? 0 : 1);
  } finally {
    if (!native) await context.close();
  }
  assert.deepEqual(unexpectedWrites, [], `${role}: unexpected write attempts`);
  assert.deepEqual(pageErrors, [], `${role}: browser errors`);
  console.log(`META-02 settings passed for ${role}: profile fields, location, appearance, notifications, and reload.`);
}

try {
  await checkSettings("posting member with Problems access", true, true);
  if (!native) {
    await checkSettings("posting member without Problems access", true, false);
    await checkSettings("read-only member on the French host", false, false, "https://fr.decentespresso.com");
  }
} finally {
  if (native) await native.close();
  else await browser.close();
}

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

export async function connectAndroidFixture() {
  const endpoint = process.env.DCAMP_TEST_ANDROID_CDP;
  if (!endpoint) return null;
  const serial = process.env.DCAMP_TEST_ANDROID_SERIAL;
  assert.match(serial ?? "", /^emulator-\d+$/, "Select a dedicated Android emulator");
  const adb = process.env.DCAMP_TEST_ADB || "adb";
  const shell = (...args) => execFileSync(adb, ["-s", serial, "shell", ...args]);
  const browser = await chromium.connectOverCDP(endpoint, { noDefaults: true });
  try {
    const page = browser.contexts().flatMap(context => context.pages())
      .find(tab => tab.url() === "https://decentespresso.com/dcamp/");
    assert.ok(page, "Open dcamp Home in the dedicated Android emulator before running the fixture");
    return {
      browser,
      page,
      back: () => shell("input", "keyevent", "KEYCODE_BACK"),
      foregroundActivity() {
        const activities = shell("dumpsys", "activity", "activities").toString().split("\n");
        return activities.find(line => /^\s*topResumedActivity[=:]/.test(line))
          ?? activities.find(line => /^\s*ResumedActivity:/.test(line))
          ?? "";
      },
      keyboardVisible: () => /\bmInputShown=true\b/.test(shell("dumpsys", "input_method").toString()),
      async withFontScale(scale, verify) {
        const previous = shell("settings", "get", "system", "font_scale").toString().trim();
        try {
          shell("settings", "put", "system", "font_scale", String(scale));
          await verify();
        } finally {
          if (previous === "null") shell("settings", "delete", "system", "font_scale");
          else shell("settings", "put", "system", "font_scale", previous);
        }
      },
      async close() {
        try {
          // End the mocked session before disconnecting its request interceptor.
          shell("am", "force-stop", "com.decentespresso.dcamp.prototype");
        } finally {
          await browser.close();
        }
      },
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

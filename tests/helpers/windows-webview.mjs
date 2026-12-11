import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { chromium } from "playwright";

export async function launchWindowsFixture() {
  const executable = process.env.DCAMP_TEST_WINDOWS_EXE;
  if (!executable) return null;
  assert.equal(process.platform, "win32");
  const profile = await mkdtemp(join(tmpdir(), "dcamp-webview-"));
  const endpoint = "http://127.0.0.1:9227";
  const app = spawn(executable, {
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      // The native probe uses its own HTTP client, outside WebView2 interception.
      HTTPS_PROXY: "http://127.0.0.1:1",
      NO_PROXY: "localhost,127.0.0.1",
      // Requests that escape interception must fail, including the startup navigation.
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        "--remote-debugging-port=9227 --proxy-server=http://127.0.0.1:1",
    },
    stdio: "ignore",
  });
  let launchError;
  app.on("error", error => { launchError = error; });
  let browser;
  async function close() {
    try {
      if (app.pid && app.exitCode === null) {
        execFileSync("taskkill.exe", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" });
      }
    } finally {
      await browser?.close();
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }

  try {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if (launchError) throw launchError;
      assert.equal(app.exitCode, null, "dcamp exited before WebView2 was ready");
      const response = await fetch(endpoint + "/json/list", {
        signal: AbortSignal.timeout(500),
      }).catch(() => null);
      if (response?.ok && (await response.json()).some(target => target.type === "page")) {
        browser = await chromium.connectOverCDP(endpoint, { noDefaults: true, timeout: 5000 });
        const [page] = browser.contexts().flatMap(context => context.pages());
        assert.ok(page, "WebView2 must expose the installed dcamp window");
        // CDP can expose the window before Tauri loads its bundled startup page.
        // Let the blocked startup request settle before the fixture navigates.
        await page.waitForFunction(() =>
          location.origin === "https://decentespresso.com" ||
          location.protocol === "chrome-error:" ||
          (location.hostname === "tauri.localhost" &&
            document.querySelector("#retry:not([hidden])")),
        undefined, { timeout: 10000 });
        return { browser, page, close };
      }
      await setTimeout(250);
    }
    throw new Error("Timed out waiting for the installed dcamp WebView2");
  } catch (error) {
    await close();
    throw error;
  }
}

import { chromium, webkit } from "playwright";

export function launchOfflineBrowser() {
  return process.env.DCAMP_TEST_WEBKIT === "1"
    ? webkit.launch()
    : chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
}

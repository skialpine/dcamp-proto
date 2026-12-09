import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: process.env.DCAMP_TEST_CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 600, height: 480 } });
  const scaler = readFileSync("src-tauri/src/text-scaler.js", "utf8");
  await page.setContent(`
    <style>
      @media (max-width: 500px) { p { font-size: 14px; } }
    </style>
    <main id="app"><p>Fixture text</p></main>
    <script>
      ${scaler}
      let scale = 1;
      const schedule = createTextScaler(() => scale);
      window.setScale = (next) => { scale = next; schedule(); };
    </script>`);
  await page.evaluate(() => window.setScale(2));
  await page.waitForFunction(() => getComputedStyle(document.querySelector("p")).fontSize === "32px");
  await page.setViewportSize({ width: 450, height: 480 });
  await page.waitForFunction(() => getComputedStyle(document.querySelector("p")).fontSize === "28px");
  await page.evaluate(() => window.setScale(1));
  await page.waitForFunction(() => getComputedStyle(document.querySelector("p")).fontSize === "14px");
  console.log("Text scaling followed viewport changes and reset to the responsive baseline");
} finally {
  await browser.close();
}

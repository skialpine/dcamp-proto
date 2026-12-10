import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { expect } from "playwright/test";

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

  await page.setContent(`
    <style>
      body { margin: 0; font: 17px/1.5 sans-serif; overflow-anchor: none; }
      #topbar { position: sticky; top: 0; background: white; }
      .comment { margin: 24px; }
    </style>
    <header id="topbar">dcamp</header>
    <main id="app">
      ${Array.from({ length: 12 }, (_, i) =>
        `<div class="comment" id="c-${i}"><div class="content">
          <p>${"Fixture reply with a few words. ".repeat(10)}</p>
          ${i === 5 ? '<img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22160%22 height=%2280%22/%3E" width="160" height="80" alt="Fixture image">' : ""}
        </div></div>`).join("")}
    </main>
    <script>
      (() => {
      ${scaler}
      let scale = 1;
      const schedule = createTextScaler(() => scale);
      window.setScale = (next) => { scale = next; schedule(); };
      })();
    </script>`);
  const paragraph = page.locator("#c-5 p");
  const relativeTop = () => paragraph.evaluate(node =>
    node.getBoundingClientRect().top - document.querySelector("#topbar").getBoundingClientRect().bottom);
  await paragraph.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - 42));
  const initial = await relativeTop();
  for (const scale of [2, 1]) {
    await page.evaluate(value => window.setScale(value), scale);
    await expect(paragraph).toHaveCSS("font-size", `${17 * scale}px`);
    await expect.poll(async () => Math.abs(await relativeTop() - initial)).toBeLessThanOrEqual(2);
  }
  console.log("The same reply stayed under the sticky header when increasing and decreasing text size.");

  const desktop = readFileSync("src-tauri/src/desktop-text-size.js", "utf8");
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { value: "Win32" }));
  await page.route("**/*", (route) => {
    if (route.request().url() !== "https://decentespresso.com/dcamp/") return route.abort();
    return route.fulfill({ contentType: "text/html", body: `<p style="font-size:20px">Fixture text</p><input aria-label="Draft">
      <script>${scaler}\n${desktop}</script>` });
  });
  await page.goto("https://decentespresso.com/dcamp/");
  const draft = page.getByRole("textbox", { name: "Draft" });
  await draft.fill("Unsent draft");
  for (const [shortcut, size] of [
    ["Control+Equal", 22],
    ["Control+Equal", 24],
    ["Control+Minus", 22],
    ["Control+0", 20],
  ]) {
    await draft.press(shortcut);
    await expect(page.locator("p")).toHaveCSS("font-size", `${size}px`);
    await expect(draft).toHaveValue("Unsent draft");
    await expect(draft).toBeFocused();
  }
  console.log("Windows WebView shortcuts resized text without altering or blurring the focused draft.");
} finally {
  await browser.close();
}

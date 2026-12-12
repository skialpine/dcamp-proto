import { readFileSync } from "node:fs";
import { launchOfflineBrowser } from "./helpers/offline-browser.mjs";
import { expect } from "playwright/test";

const browser = await launchOfflineBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 600, height: 480 } });
  const scaler = readFileSync("src-tauri/src/text-scaler.js", "utf8");
  // A container query in the docked sidebar makes WebKit lay out the
  // temporarily unscaled thread while the scaler reads computed font sizes.
  for (const rows of [70, 6500]) {
    const thread = await browser.newPage({ viewport: { width: 1100, height: 748 } });
    await thread.setContent(`<!doctype html>
      <style>
        #dc-sidebar { container-type: inline-size; }
        p { margin: 0; font: 16px/1.25 sans-serif; }
      </style>
      <aside id="dc-sidebar"><span>New</span></aside>
      <main id="app">${"<p>Reply</p>".repeat(rows)}</main>
      <script>${scaler}
        observeTextScale(() => 1.2, () => {});
      </script>`);
    await thread.waitForSelector("p[data-dcamp-native-font-size]");
    const offsets = await thread.evaluate(async () => {
      const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      scrollTo(0, document.documentElement.scrollHeight);
      await settle();
      const positions = [scrollY];
      for (const count of [10, 11]) {
        document.querySelector("#dc-sidebar span").textContent = String(count);
        await settle();
        positions.push(scrollY);
      }
      return positions;
    });
    expect(offsets[0]).toBeGreaterThan(0);
    expect(offsets).toEqual(Array(3).fill(offsets[0]));
    await thread.close();
  }
  console.log("Short and long scaled threads held their reading position during sidebar updates.");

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
      .composer-head { display:flex; gap:10px; }
      .composer-head label { flex:1; }
      .composer-head .btn { white-space:nowrap; font:inherit; }
    </style>
    <header id="topbar">dcamp</header>
    <main id="app">
      ${Array.from({ length: 12 }, (_, i) =>
        `<div class="comment" id="c-${i}"><div class="content">
          <p>${"Fixture reply with a few words. ".repeat(10)}</p>
          ${i === 5 ? '<img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22160%22 height=%2280%22/%3E" width="160" height="80" alt="Fixture image">' : ""}
        </div></div>`).join("")}
      <div class="composer-head">
        <label>Add a comment</label>
        <button class="btn">Add comment with a longer translated label</button>
      </div>
      <trix-editor contenteditable="true" style="display:block"><em>Unsent test reply</em></trix-editor>
      <div style="height:500px"></div>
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

  const editor = page.locator("trix-editor");
  const draftText = editor.locator("em");
  await editor.focus();
  await editor.evaluate(element => {
    window.scrollBy(0, element.getBoundingClientRect().top - 100);
    const text = element.querySelector("em").firstChild;
    getSelection().setBaseAndExtent(text, 7, text, 11);
  });
  for (const scale of [2, 1]) {
    await page.evaluate(value => window.setScale(value), scale);
    await expect(editor).toHaveCSS("font-size", `${17 * scale}px`);
    await expect(draftText).toHaveCSS("font-size", `${17 * scale}px`);
    await expect(editor.locator("[data-dcamp-native-font-size]")).toHaveCount(0);
    await expect(editor).toBeFocused();
    await expect(editor).toBeInViewport();
    await expect.poll(() => page.evaluate(() => getSelection().toString())).toBe("test");
    if (scale === 2) {
      const button = await page.getByRole("button", { name: /Add comment/ }).boundingBox();
      expect(button.x + button.width).toBeLessThanOrEqual(450);
    }
  }
  console.log("The focused editor and its selected text survived live reflow.");

  const desktop = ["text-size-setting.js", "desktop-text-size.js"]
    .map(file => readFileSync(`src-tauri/src/${file}`, "utf8")).join("\n");
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { value: "Win32" }));
  await page.route("**/*", (route) => {
    if (route.request().url() !== "https://decentespresso.com/dcamp/") return route.abort();
    return route.fulfill({ contentType: "text/html", body: `<p style="font-size:20px">Fixture text</p><input aria-label="Draft">
      <main id="app"><section class="set-page"></section></main>
      <script>${scaler}\n${desktop}</script>` });
  });
  await page.goto("https://decentespresso.com/dcamp/");
  const draft = page.getByRole("textbox", { name: "Draft" });
  await draft.fill("Unsent draft");
  const text = page.getByText("Fixture text", { exact: true });
  const textSize = page.getByLabel("Text size", { exact: true });
  for (const [shortcut, size] of [
    ["Control+Equal", 22],
    ["Control+Equal", 24],
    ["Control+Minus", 22],
    ["Control+0", 20],
  ]) {
    await draft.press(shortcut);
    await expect(text).toHaveCSS("font-size", `${size}px`);
    await expect(textSize).toHaveValue(String(size / 20));
    await expect(draft).toHaveValue("Unsent draft");
    await expect(draft).toBeFocused();
  }
  console.log("Windows WebView shortcuts resized text without altering or blurring the focused draft.");

  await textSize.selectOption("1.5");
  await expect(text).toHaveCSS("font-size", "30px");
  await page.reload();
  await expect(textSize).toHaveValue("1.5");
  await expect(text).toHaveCSS("font-size", "30px");
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("dcamp-desktop-text-size", { detail: "default" }));
  });
  await expect(textSize).toHaveValue("1");
  await expect(text).toHaveCSS("font-size", "20px");
} finally {
  await browser.close();
}

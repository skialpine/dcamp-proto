import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { expect } from "playwright/test";
import { launchWindowsFixture } from "../tests/helpers/windows-webview.mjs";

const origin = "https://decentespresso.com";
const fixture = origin + "/dcamp/help";
const linkPath = "/dcamp-external-link";
let browserReceivedLink = false;
const server = createServer((request, response) => {
  if (request.url === linkPath) browserReceivedLink = true;
  response.writeHead(request.url === linkPath ? 200 : 404, { "content-type": "text/plain" });
  response.end("dcamp external link fixture");
});

let installed;
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const external = `http://127.0.0.1:${server.address().port}${linkPath}`;
  installed = await launchWindowsFixture();
  assert.ok(installed, "Set DCAMP_TEST_WINDOWS_EXE to the installed Windows app");
  const { page } = installed;
  await page.route("**/*", route => route.request().url() === fixture
    ? route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><main><h1>dcamp Help fixture</h1><a href="${external}">External page</a></main>`,
    })
    : route.abort());
  await page.goto(fixture);
  await page.getByRole("link", { name: "External page" }).click();
  await expect.poll(() => browserReceivedLink, { timeout: 15_000 }).toBe(true);
  await expect(page).toHaveURL(fixture);
  await expect(page.getByRole("heading", { name: "dcamp Help fixture" })).toBeVisible();
  console.log("The Windows default browser received the external link and dcamp stayed on Help.");
} finally {
  server.close();
  await installed?.close();
}

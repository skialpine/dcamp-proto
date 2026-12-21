import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const readAsset = file => readFileSync(new URL(`../../baseline/spa/${file}`, import.meta.url));
export const signedOutHtml = readAsset("index.html").toString("utf8");
const signedOut = "window.DCAMP_AUTHED = 0;";
assert.ok(signedOutHtml.includes(signedOut), "Pinned SPA HTML must include the signed-out marker");

export const html = signedOutHtml.replace(signedOut, "window.DCAMP_AUTHED = 1;");
export const assets = new Map([
  "trix.css", "all.min.css", "dcamp.css", "trix.js",
  "emoji.js", "countries.js", "passkeys.js", "dcamp.js", "agent_tools.js",
].map(file => [file, {
  body: readAsset(file),
  contentType: file.endsWith(".css") ? "text/css" : "application/javascript",
}]));

// Summary cards fetched only on the full administrator dashboard.
export const adminCardReads = {
  dadmins_list: { dadmins: [] },
  dadmin_log: { entries: [] },
};

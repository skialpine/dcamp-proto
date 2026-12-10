import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

const baseline = new URL("../baseline/spa/index.html", import.meta.url);
const icon = new URL("../src-tauri/icons/32x32.png", import.meta.url);
const frontend = new URL("../frontend/", import.meta.url);
const scripts = [
  "dcamp-back-navigation.js",
  "dcamp-comment-edit-drafts.js",
  "dcamp-login-autofill.js",
  "dcamp-new-undo.js",
  "dcamp-reply-anchor.js",
  "dcamp-search-history.js",
  "dcamp-share-link.js",
  "dcamp-share-to-dm.js",
];
const output = new URL("../dist/dcamp/", import.meta.url);

const html = await readFile(baseline, "utf8");
const marker = '<script src="//fast.decentespresso.com/support/dcamp/dcamp.js?';
if (html.split(marker).length !== 2) {
  throw new Error("Expected exactly one dcamp SPA entry script");
}

// Install Back before the router writes its first history entry. Use an
// absolute path so reloading a nested conversation loads the same script.
const tags = scripts.map(file => `<script src="/dcamp/${file}"></script>\n`).join("");
await mkdir(output, { recursive: true });
for (const file of scripts) await copyFile(new URL(file, frontend), new URL(file, output));
await copyFile(icon, new URL("favicon.png", output));
const document = html.replace("</head>", '  <link rel="icon" href="/dcamp/favicon.png" type="image/png">\n</head>');
await writeFile(new URL("index.html", output), document.replace(marker, tags + marker));
console.log("Built the dcamp SPA document and shared frontend scripts in dist/dcamp/");

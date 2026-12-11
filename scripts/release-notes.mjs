import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const metadata = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
const tauri = JSON.parse(await readFile(new URL("src-tauri/tauri.conf.json", root), "utf8"));
const requested = process.argv[2] || metadata.version;
const version = requested.replace(/^v/, "");
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`Invalid release version: ${requested}`);
}
if (metadata.version !== version || tauri.version !== version) {
  throw new Error(`Release ${version} must match package.json and tauri.conf.json`);
}

const changelog = await readFile(new URL("CHANGELOG.md", root), "utf8");
const entries = [...changelog.matchAll(/^## \[([^\]]+)\][^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)];
const entry = entries.find(([, entryVersion]) => entryVersion === version)?.[2]?.trim();
if (!entry) throw new Error(`Add a CHANGELOG.md entry for ${version} before building the release`);

const sections = entry.split(/(?=^### )/m);
for (const heading of ["Major changes", "Bug fixes"]) {
  const block = sections.find(section => section.startsWith(`### ${heading}\n`));
  if (!block || !/^- \S/m.test(block)) {
    throw new Error(`Release ${version} needs a ${heading} list; use “- None.” if empty`);
  }
}

const output = new URL("dist/release-notes.md", root);
await mkdir(new URL("./", output), { recursive: true });
await writeFile(output, `# dcamp Prototype v${version}\n\n${entry}\n`);

// The Linux smoke wrapper maps both hosts to loopback and trusts its test certificate.
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { dirname, join } from "node:path";

const host = "decentespresso.com";
const staticHost = "fast.decentespresso.com";
const readAsset = (name) => readFileSync(new URL(`../baseline/spa/${name}`, import.meta.url));
const entry = readAsset("index.html").toString();
const signedOut = "window.DCAMP_AUTHED = 0;";
if (!entry.includes(signedOut)) throw new Error("Pinned SPA sign-in marker changed");
const html = entry.replace(signedOut, "window.DCAMP_AUTHED = 1;");
const assets = new Map([
  [`${staticHost}/support/dcamp/vendor/trix.css`, "trix.css"],
  [`${staticHost}/css/all.min.css`, "all.min.css"],
  [`${staticHost}/support/dcamp/dcamp.css`, "dcamp.css"],
  [`${staticHost}/support/dcamp/vendor/trix.js`, "trix.js"],
  [`${staticHost}/js/emoji.js`, "emoji.js"],
  [`${staticHost}/js/data/countries.js`, "countries.js"],
  [`${staticHost}/support/dcamp/dcamp.js`, "dcamp.js"],
  [`${host}/support/dcamp/agent_tools.js`, "agent_tools.js"],
].map(([path, name]) => [path, {
  body: readAsset(name),
  type: name.endsWith(".css") ? "text/css" : "application/javascript",
}]));

const member = { id: 1, name: "Fixture Member" };
const peer = { id: 2, name: "Fixture Peer" };
const forum = { id: 8, slug: "general-forum", name: "General Forum", kind: "core" };
const query = "fixture pressure";
const created_at = Math.floor(Date.now() / 1000) - 60;
const topic = {
  id: 10, project_id: forum.id, slug: "fixture-pressure", subject: "Fixture pressure topic",
  author: peer, body: "<p>Fixture topic body</p>", created_at, lang: "en",
};
const reply = { id: 21, author: peer, body: "<p>Fixture linked reply</p>", created_at, lang: "en" };
const adjacent = { ...reply, id: 20, body: "<p>Fixture adjacent reply</p>" };
let postedReply;
const topicPath = `/dcamp/${forum.slug}/${topic.slug}`;
const replyLink = `#/message/${topic.id}?c=${reply.id}`;
const topicRoute = { id: topic.id, project_id: forum.id, slug: topic.slug, board_slug: forum.slug };
const pages = new Set([
  "/dcamp", "/dcamp/", "/dcamp/search", `/dcamp/search/${encodeURIComponent(query)}`,
  "/dcamp/bookmarks", "/dcamp/help", topicPath, `${topicPath}/${reply.id}`,
]);
const reads = {
  bootstrap: { me: member, projects: [forum], categories: [], lang: "en", bc_linked: 1, can_post: 1,
    ui_prefs: { dcamp_sidebar: "" } },
  projects: { projects: [forum] },
  categories: { categories: [] },
  home_summary_info: { hours: 24 },
  activity_unread: { unread: 0 },
  dm_unread: { unread: 0 },
  chat_unread: { unread: 0 },
  activity_feed: { items: [] },
  dm_conversations: { conversations: [] },
  notif_poll: { items: [] },
  bookmarks_list: { items: [{
    message_id: topic.id, comment_id: reply.id, project_id: forum.id, project_name: forum.name,
    slug: topic.slug, subject: topic.subject, author: peer, route: replyLink,
  }] },
  new_for_you: {
    total_topics: 1, snapshot: created_at, items: [{
      mid: topic.id, project_id: forum.id, slug: topic.slug, subject: topic.subject,
      latest_author: peer, latest_at: created_at, forum: forum.name, unread: 1,
      first_unread_cid: reply.id,
    }],
  },
};

function apiFixture(params) {
  const action = params.get("action");
  switch (action) {
    case "search":
      return { forums: [forum], people: [peer], results: params.get("q") === query ? [{
        type: "comment", title: topic.subject, snippet: "Matching fixture comment",
        author: peer, forum_id: forum.id, forum: forum.name, created_at, score: 1, link: replyLink,
      }] : [] };
    case "message":
      if (params.get("id") !== String(topic.id) ||
          ![null, String(reply.id)].includes(params.get("c"))) return;
      return { message: topic, comments: postedReply ? [adjacent, reply, postedReply] : [adjacent, reply], project_name: forum.name,
        bookmarks: { m: 0, c: [reply.id] } };
    case "msg_link":
      if (params.get("id") === String(topic.id)) return topicRoute;
      return;
    case "resolve_msg":
      if (params.get("project_id") === String(forum.id) && params.get("slug") === topic.slug) {
        return topicRoute;
      }
      return;
    default:
      if (Object.hasOwn(reads, action)) return reads[action];
  }
}

function send(response, status, type, body) {
  response.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  response.end(body);
}

async function readFixtureBody(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 8192) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const { DCAMP_LINUX_TLS_KEY, DCAMP_LINUX_TLS_CERT } = process.env;
if (!DCAMP_LINUX_TLS_KEY || !DCAMP_LINUX_TLS_CERT) {
  throw new Error("Set DCAMP_LINUX_TLS_KEY and DCAMP_LINUX_TLS_CERT to the fixture TLS files");
}
const photoName = "dcamp-fixture.png";
const previewPath = `/fixture/${photoName}`;
const photoUrl = `https://${host}${previewPath}`;
const photoPath = join(dirname(DCAMP_LINUX_TLS_CERT), "attachment-fixture", photoName);
let photoUploaded = false;
const server = createServer({
  key: readFileSync(DCAMP_LINUX_TLS_KEY),
  cert: readFileSync(DCAMP_LINUX_TLS_CERT),
}, async (request, response) => {
  const url = new URL(`https://${host}${request.url}`);
  const requestHost = request.headers.host?.replace(/:\d+$/, "");
  if (requestHost === host && request.method === "POST" &&
      url.pathname === "/support/dcamp/api.adp" &&
      request.headers["content-type"]?.startsWith("multipart/form-data;")) {
    try {
      const payload = await readFixtureBody(request);
      if (!payload) return send(response, 413, "text/plain", "Fixture upload too large");
      const form = await new Response(payload, {
        headers: { "content-type": request.headers["content-type"] },
      }).formData();
      const file = form.get("file");
      if (form.get("action") === "upload" && file?.name === photoName &&
          Buffer.from(await file.arrayBuffer()).equals(readFileSync(photoPath))) {
        console.log(`uploaded ${photoName}`);
        photoUploaded = true;
        return send(response, 200, "application/json", JSON.stringify({
          ok: true, url: photoUrl,
        }));
      }
    } catch (error) {
      console.error("Fixture upload could not be read:", error.message);
    }
    return send(response, 400, "text/plain", "Unexpected fixture upload");
  }
  if (requestHost === host && request.method === "POST" &&
      url.pathname === "/support/dcamp/api.adp" && url.searchParams.get("action") === "comment_create" &&
      request.headers["content-type"] === "application/x-www-form-urlencoded") {
    const payload = await readFixtureBody(request).catch(() => null);
    if (!payload) return send(response, 400, "text/plain", "Could not read fixture reply");
    const fields = new URLSearchParams(payload.toString());
    const body = fields.get("body");
    if (!postedReply && photoUploaded && fields.size === 3 &&
        fields.get("action") === "comment_create" && fields.get("message_id") === String(topic.id) &&
        body?.includes(`src="${photoUrl}"`)) {
      postedReply = { ...reply, id: 22, author: member,
        body: `<p>Fixture photo reply posted</p><p><img src="${photoUrl}" alt="${photoName}"></p>` };
      console.log("posted fixture photo reply");
      return send(response, 200, "application/json", JSON.stringify({ ok: true, id: postedReply.id }));
    }
    return send(response, 400, "application/json", JSON.stringify({ ok: false, error: "Unexpected fixture reply" }));
  }
  if (request.method !== "GET") {
    return send(response, 405, "text/plain", "Read-only fixture");
  }
  if (url.pathname === "/health" && [host, "127.0.0.1"].includes(requestHost)) {
    return send(response, 200, "text/plain", "ok");
  }
  if (requestHost === host && url.pathname === previewPath) {
    console.log("loaded fixture photo preview");
    return send(response, 200, "image/png", readFileSync(photoPath));
  }
  if (requestHost === host && url.pathname === "/downloads") {
    if (request.headers["user-agent"] === "dcamp-fixture-handler") {
      console.log("external link /downloads");
    }
    return send(response, 200, "text/plain", "Fixture external page");
  }
  if (requestHost === host && url.pathname === "/support/dcamp/api.adp") {
    const data = apiFixture(url.searchParams);
    if (data) {
      const action = url.searchParams.get("action");
      const evidence = {
        bootstrap: "bootstrap",
        search: `search q=${JSON.stringify(url.searchParams.get("q"))}`,
        bookmarks_list: "bookmarks_list",
        new_for_you: `new_for_you limit=${url.searchParams.get("limit")}`,
        message: `message id=${topic.id} c=${url.searchParams.get("c") ?? "-"}`,
      }[action];
      if (evidence) console.log(evidence);
    }
    return send(response, data ? 200 : 404, "application/json",
      JSON.stringify(data ? { ok: true, ...data } : { ok: false, error: "Unknown fixture request" }));
  }
  if (requestHost === host && pages.has(url.pathname)) {
    console.log("page", url.pathname);
    return send(response, 200, "text/html; charset=utf-8", html);
  }
  const asset = assets.get(requestHost + url.pathname);
  if (asset) return send(response, 200, asset.type, asset.body);
  send(response, 404, "text/plain", "Unknown fixture path");
});
server.listen(Number(process.env.DCAMP_LINUX_TLS_PORT ?? 443), "127.0.0.1");

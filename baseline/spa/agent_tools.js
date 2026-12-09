/* dcamp - tools for AI agents (WebMCP).
   dcamp registers the things a member can do as named tools, so an agent can use it without a
   mouse: document/navigator.modelContext.registerTool() where the browser has WebMCP (Chrome
   149+: --enable-blink-features=WebMCP or the origin trial), and always
   window.decentAgent = {tools, call(name, args)} for any agent that can run page JS.
   dcamp is a single-page app, so every tool is registered once and checks when it is called
   whether it fits the current view (WebMCP has no unregisterTool). Tools act through dcamp's own
   controls, router and API (window.dcampApp, set up in dcamp.js), never re-implementing them.
   Presentation mode (set_presentation_mode) shows a pointer that moves to, and clicks, each
   control a tool uses, and types letter by letter: for recording explainer videos.
   Same design as /cocktails/js/agent_tools.js. Loaded by support/dcamp/index.adp. */
(function () {
  "use strict";
  if (window.decentAgent) return;

  // ---------- helpers ----------
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function txt(e) { return (e && (e.innerText || e.textContent) || "").replace(/\s+/g, " ").trim(); }
  function box(e) {
    var r = e.getBoundingClientRect();
    if (r.width || r.height || getComputedStyle(e).display !== "contents") return r;
    var L = 1e9, T = 1e9, R = -1e9, Bm = -1e9;
    [].forEach.call(e.children, function (c) { var q = box(c); if (!q.width && !q.height) return; L = Math.min(L, q.left); T = Math.min(T, q.top); R = Math.max(R, q.right); Bm = Math.max(Bm, q.bottom); });
    return R > L ? { left: L, top: T, right: R, bottom: Bm, width: R - L, height: Bm - T } : r;
  }
  function visible(e) { if (!e || !e.isConnected) return false; var r = box(e); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; }
  // the page's CSS zoom (the explainer recorder sets html zoom 1.5): positions read from the page
  // are screen pixels, CSS lengths written get multiplied by it, so all positioning divides by Z()
  function Z() { return (parseFloat(getComputedStyle(document.documentElement).zoom) || 1) * (parseFloat(getComputedStyle(document.body).zoom) || 1); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, " ").trim(); }   // letters and digits in any script (Chinese, Korean, Arabic labels)
  // the best match for a name among items: exact, then starts-with, then contains
  function best(items, name, key) {
    var n = norm(name); if (!n) return null;
    var f = function (t) { return items.filter(function (x) { return t(norm(key(x))); })[0]; };
    return f(function (k) { return k === n; }) || f(function (k) { return k.indexOf(n) === 0; }) || f(function (k) { return k.indexOf(n) >= 0; }) || null;
  }
  function fail(msg, extra) { var o = { ok: false, error: msg }; if (extra) for (var k in extra) o[k] = extra[k]; return o; }
  function D() { return window.dcampApp; }
  // a dcamp UI label in the page's language (dcamp's own t()), for tools that pick a control by its label
  function tr(s) { return D() && D().t ? D().t(s) : s; }
  function S0() { return D() ? D().state() : { token: "", me: null, boards: [] }; }
  var APP = "#app";

  // ---------- where we are ----------
  function view() {
    if (document.body.classList.contains("login-mode") || !S0().me) return "login";
    var t = S0().token || "/", m;
    if (t === "/") return "home";
    if (/^\/project\/\d+\/new/.test(t)) return "new_message";
    if (/^\/project\/\d+/.test(t)) return "board";
    if (/^\/message\//.test(t)) return "thread";
    if (/^\/(chat|room\/)/.test(t)) return "chat";
    if (/^\/pings\/\d+/.test(t)) return "dm";
    if (/^\/pings/.test(t)) return "dm_list";
    if ((m = t.match(/^\/(search|help|settings|summaries|summary|activity|reactions|bookmarks|members|adminland|find)/))) return { summary: "home", find: "find_forum" }[m[1]] || m[1];
    return "other";
  }
  function heading() { return txt($(APP + " h1")); }
  // wait for a view to finish drawing: the token changed (if asked) and #app has stopped changing
  async function settle(fromToken, ms) {
    var end = Date.now() + (ms || 10000), last = -1, quiet = 0;
    while (Date.now() < end) {
      await sleep(120);
      if (fromToken != null && S0().token === fromToken) continue;
      var app = $(APP), n = app ? app.innerHTML.length : 0;
      var loading = app && /^(Loading|Chargement|Laden|Cargando)/i.test(txt(app));
      if (n === last && !loading) { if ((quiet += 120) >= 480) break; } else quiet = 0;
      last = n;
    }
    if (zoomed) await unzoom();
  }

  // ---------- presentation mode (a visible pointer, for videos) ----------
  var VIS = { on: false, speed: 1 };
  try { var sv = JSON.parse(sessionStorage.getItem("decentAgentVisual") || "null"); if (sv) VIS = sv; } catch (e) { }
  var ptr = null, ptrX = null, ptrY = null, lastPressed = null;
  try { var pp = JSON.parse(sessionStorage.getItem("decentAgentPtr") || "null"); if (pp) { ptrX = pp[0]; ptrY = pp[1]; } } catch (e) { }
  function pointer() {
    if (ptr) return ptr;
    var st = document.createElement("style");
    st.textContent = ".dAgPtr{position:fixed;left:0;top:0;width:26px;height:26px;margin:-4px 0 0 -4px;z-index:2147483647;pointer-events:none;transition:transform .55s cubic-bezier(.3,.7,.3,1);filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}" +
      ".dAgPtr.clk::after{content:'';position:absolute;left:-14px;top:-14px;width:36px;height:36px;border-radius:50%;border:3px solid #FF3B1D;animation:dAgRip .45s ease-out forwards}" +
      "@keyframes dAgRip{from{transform:scale(.3);opacity:1}to{transform:scale(1.3);opacity:0}}" +
      ".dAgHi{outline:3px solid #FF3B1D!important;outline-offset:4px!important;border-radius:6px;transition:outline-color .3s}" +
      ".dAgCap{position:fixed;z-index:2147483646;max-width:340px;background:#0A0A0A;color:#fff;font:600 15px/1.35 system-ui,sans-serif;padding:9px 13px;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.25);pointer-events:none}";
    document.head.appendChild(st);
    ptr = document.createElement("div"); ptr.className = "dAgPtr";
    ptr.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#fff" stroke="#0A0A0A" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(ptr);
    if (ptrX == null) { ptrX = innerWidth * 0.62; ptrY = innerHeight * 0.55; }
    ptr.style.transition = "none"; ptr.style.transform = "translate(" + ptrX / Z() + "px," + ptrY / Z() + "px)";
    ptr.offsetWidth; ptr.style.transition = "";
    return ptr;
  }
  function wait(ms) { return sleep(ms / (VIS.speed || 1)); }
  // the element that scrolls: dcamp scrolls the window, but some panels (DM thread, chat) scroll inside
  async function into(el) {
    var r = el.getBoundingClientRect();
    // a cut, not a scroll: John found scrolling motion confusing in the videos
    if (el.closest(".dc-pop, .person-card, #modal, header")) return;   // pop-ups are on screen already
    // a block taller than the screen: keep (or put) its top in view rather than centring its middle
    if (r.height > innerHeight * 0.7) { if (r.top < 0 || r.top > innerHeight * 0.5) { el.scrollIntoView({ behavior: "instant", block: "start" }); await wait(150); } return; }
    if (r.top < 70 || r.bottom > innerHeight - 20) { el.scrollIntoView({ behavior: "instant", block: "center" }); await wait(150); }
  }
  async function moveTo(el) {
    pointer(); await into(el);
    var r = el.getBoundingClientRect();
    ptrX = r.left + Math.min(r.width / 2, 60); ptrY = r.top + r.height / 2;
    ptr.style.transform = "translate(" + ptrX / Z() + "px," + ptrY / Z() + "px)";
    try { sessionStorage.setItem("decentAgentPtr", JSON.stringify([ptrX, ptrY])); } catch (e) { }
    await wait(650);
  }
  // click a control: in presentation mode, point at it and click visibly first
  async function press(el) {
    if (!el) return false;
    if (zoomed) { await unzoom(); if (ptr) ptr.style.opacity = ""; }
    if (VIS.on && visible(el)) { if (el !== lastPressed) await moveTo(el); lastPressed = el; ptr.classList.remove("clk"); ptr.offsetWidth; ptr.classList.add("clk"); await wait(250); }
    el.click();
    if (VIS.on) await wait(400);
    return true;
  }
  async function typeInto(el, text) {
    if (VIS.on) { await press(el); el.value = ""; for (var i = 0; i < text.length; i++) { el.value += text[i]; el.dispatchEvent(new Event("input", { bubbles: true })); await wait(70 + Math.random() * 60); } await wait(500); }
    else { el.focus(); el.value = text; el.dispatchEvent(new Event("input", { bubbles: true })); }
  }
  // type into a Trix editor through Trix itself, one character at a time, so dcamp's Markdown
  // shortcuts and the @mention popup react exactly as they do to a person typing
  async function typeTrix(ed, text) {
    if (VIS.on) await press(ed);
    ed.focus();
    for (var i = 0; i < 40 && !ed.editor; i++) await sleep(100);
    var E = ed.editor; if (!E) return false;
    for (var k = 0; k < text.length; k++) {
      if (text[k] === "\n") E.insertLineBreak(); else E.insertString(text[k]);
      // a Markdown marker (** _ ~~ ` # - > 1.) is converted on trix-change, which comes a moment
      // later: let it happen before typing on, or the next character lands in the wrong place
      if (/[*_~`#>\-]/.test(text[k]) || (/\s/.test(text[k]) && /[*_~`#>\-.]/.test(text[k - 1] || ""))) await sleep(120);
      if (VIS.on) await wait(45 + Math.random() * 45); else if (k % 20 === 19) await sleep(0);
    }
    if (VIS.on) await wait(400);
    return true;
  }
  // navigate inside the app: click the visible link to it when there is one (presentation),
  // else use dcamp's router; then wait for the new view
  async function goTo(token, el) {
    var from = S0().token;
    if (zoomed) await unzoom();   // an outline must never carry over onto the next view
    if (el && visible(el)) await press(el); else D().go(token);
    await settle(from === token ? null : from);
    return info();
  }
  function linkTo(token) {
    var path = D() && D().path(token);
    return $$('a[href]').filter(function (a) { var h = a.getAttribute("href"); return visible(a) && (h === "#" + token || (path && h === path)); })[0] || null;
  }
  function info() {
    var st = S0();
    return { ok: true, view: view(), url: location.href, heading: heading(), me: st.me && st.me.name, language: st.lang };
  }

  // ---------- what's on the page ----------
  function boards() { return (S0().boards || []).filter(function (b) { return b.kind !== "chat"; }); }
  function threadRows() {
    return $$(APP + " a.msg-row").filter(visible).map(function (a) {
      var m = (a.getAttribute("href") || "").match(/message\/(\d+)/);
      var title = a.querySelector(".titleline h3"), by = a.querySelector(".sub span");
      var pv = $(".row-preview", a), rc = $(".row-comment", a), pill = $(".pill", a);
      return { id: m ? +m[1] : null, title: title ? txt(title) : txt(a).slice(0, 100), by: by ? txt(by) : undefined, category: pill ? txt(pill) : undefined,
        preview: pv ? txt(pv).slice(0, 140) : undefined, latest: rc ? txt(rc).slice(0, 140) : undefined, el: a };
    });
  }
  function rowTitle(a) { var h = a.querySelector(".titleline h3"); return h ? txt(h) : txt(a); }
  function links(limit) {
    var seen = {}, out = [];
    $$(APP + " a[href], header a[href]").forEach(function (a) { var h = a.getAttribute("href"); if (!visible(a) || seen[h] || h === "#") return; var t = txt(a) || a.getAttribute("aria-label") || a.title || ""; if (!t) return; seen[h] = 1; out.push({ text: t.slice(0, 80), href: h }); });
    return out.slice(0, limit || 60);
  }
  function findByText(sel, text) {
    var els = $$(sel).filter(visible);
    return best(els, text, function (e) { return txt(e) || e.getAttribute("aria-label") || e.title || e.value || ""; });
  }
  function composer() { return $$(APP + " trix-editor").filter(visible).pop() || null; }
  function sendButton() {
    var v = view();
    var sel = v === "thread" ? APP + " button.btn.primary" : v === "new_message" ? APP + " button.btn.primary" : APP + " button.chat-send";
    var bs = $$(sel).filter(visible);
    if (v === "thread") bs = bs.filter(function (b) { return /comment/i.test(txt(b)) || b.closest(".composer"); });
    if (v === "new_message") bs = bs.filter(function (b) { return /post|publish|send/i.test(txt(b)); });
    return bs.pop() || null;
  }
  // a message's or a comment's own controls (the opening message's are outside any .comment)
  function partOf(cid) { return cid ? $("#c-" + cid) : $(APP + " .msg-detail"); }
  function own(scope, sel, cid) { return $$(sel, scope).filter(function (e) { return cid ? true : !e.closest(".comment"); })[0] || null; }

  // ---------- the tools ----------
  var T = [];
  function tool(name, description, props, required, execute, when) {
    T.push({ name: name, description: description, inputSchema: { type: "object", properties: props || {}, required: required || [] }, execute: execute, when: when || function () { return true; } });
  }
  var S = { type: "string" }, N = { type: "number" }, B = { type: "boolean" };
  function en(vals, d) { return { type: "string", enum: vals, description: d }; }
  function on() { var v = [].slice.call(arguments); return function () { return v.indexOf(view()) >= 0; }; }
  var member = function () { return view() !== "login"; };

  tool("get_page_info", "Where you are in dcamp (the Decent Espresso owners' forum): the view (home, board, thread, chat, dm, dm_list, search, settings, help, bookmarks, activity, reactions, new_message, login), its heading, who is logged in, the tools that fit this view, and the start of its text.", {}, [], function () {
    var o = info(); o.presentation_mode = VIS.on; o.tools = active().map(function (t) { return t.name; }); o.text = txt($(APP)).slice(0, 1500); return o;
  });
  tool("go_to", "Open a main part of dcamp: home (the forums and the 'what did I miss' summary), board (one forum; give board), chat (the Chat Room), dms (Direct Messages), search, help, settings (My settings), summaries (email summaries), activity (Recent activity), reactions (reactions to your posts), bookmarks.",
    { page: en(["home", "board", "chat", "dms", "search", "help", "settings", "summaries", "activity", "reactions", "bookmarks"]), board: { type: "string", description: "for page board: General Forum, Most Popular Topics, Problems, Programmer's Forum (list_boards)" } }, ["page"], async function (a) {
      var tok = { home: "/", chat: "/chat", dms: "/pings", search: "/search", help: "/help", settings: "/settings", summaries: "/summaries", activity: "/activity", reactions: "/reactions", bookmarks: "/bookmarks" }[a.page];
      if (a.page === "board") { var b = best(boards(), a.board || "", function (x) { return x.name; }); if (!b) return fail("which board?", { boards: boards().map(function (x) { return x.name; }) }); tok = "/project/" + b.id; }
      if (!tok) return fail("unknown page " + a.page);
      var el = linkTo(tok);
      if (!el && a.page === "search") el = $("#search-link"); if (!el && a.page === "help") el = $("#help-link"); if (!el && a.page === "home") el = $("header a.brand");
      return goTo(tok, el);
    }, member);
  tool("list_boards", "The forums (boards) you can read, with their descriptions.", {}, [], function () {
    return { ok: true, boards: boards().map(function (b) { var c = linkTo("/project/" + b.id); return { name: b.name, about: c ? txt(c).replace(b.name, "").trim().slice(0, 140) : undefined }; }) };
  }, member);
  tool("list_threads", "The threads listed on this board (title, category, start of the post, latest comment).", { limit: N }, [], function (a) {
    return { ok: true, board: heading(), threads: threadRows().slice(0, a.limit || 30).map(function (r) { delete r.el; return r; }) };
  }, on("board", "home"));
  tool("open_thread", "Open a thread by its title (as listed on the board; close spellings work) or id.", { title: S, id: N }, [], async function (a) {
    if (a.id) return goTo("/message/" + a.id, linkTo("/message/" + a.id));
    var rows = threadRows(), r = best(rows, a.title || "", function (x) { return rowTitle(x.el); });
    if (!r) return fail("no thread like " + a.title + " here", { threads: rows.slice(0, 20).map(function (x) { return rowTitle(x.el); }) });
    return goTo("/message/" + r.id, r.el);
  }, on("board", "home", "search", "bookmarks", "activity", "thread"));
  tool("read_thread", "The open thread as data: subject, author, the post's text, and its comments (id, author, text), whether you follow it.", { limit: N }, [], function (a) {
    var d = $(APP + " .msg-detail"); if (!d) return fail("no thread open");
    var body = own(d, ".content");
    var fol = $(".thread-follow", d);
    return { ok: true, id: S0().msg_id, subject: txt($("h1", d)), author: body ? body.getAttribute("data-aname") : "", text: body ? txt(body).slice(0, 2000) : "", following: fol ? /following/i.test(txt(fol)) || fol.classList.contains("on") : undefined,
      comments: $$(APP + " .comment").slice(0, a.limit || 40).map(function (c) { return { id: +c.id.replace("c-", ""), author: txt($(".who", c)), text: txt($(".content", c)).slice(0, 600) }; }) };
  }, on("thread"));
  tool("filter_board", "Narrow the board's thread list: show popular (10+ comments), posted (threads you started), commented, mentioned, or none to clear; on Problems also status unsolved/solved/closed/all. country filters to threads from members in that country.",
    { show: en(["popular", "posted", "commented", "mentioned", "none"]), status: en(["unsolved", "solved", "closed", "all"]), country: S, keep_open: B }, [], async function (a) {
      if (a.status) { var sb = findByText(APP + " .seg-btn", tr({ unsolved: "Unsolved", solved: "Solved", closed: "Closed", all: "All" }[a.status] || a.status)); if (!sb) return fail("status filters are on the Problems board only"); await press(sb); await sleep(250); }
      if (a.show || a.country) {
        var pop = $(".filter-pop");
        if (!(pop && visible(pop))) {   // the popup may already be open (a presentation step by step)
          var fb = $(APP + " .filter-btn, " + APP + " .tf-edit"); if (!fb) return fail("no filter on this view");
          await press(fb); await sleep(250);
          pop = $(".filter-pop");
        }
        if (a.show) {
          var cur = pop && $(".fp-opt.active", pop);
          if (a.show === "none") { if (cur) await press(cur); }
          else { var o = pop && findByText(".filter-pop .fp-opt", tr({ popular: "Popular", posted: "I posted", commented: "I commented", mentioned: "I'm mentioned" }[a.show])); if (!o) return fail("no filter " + a.show); if (o !== cur) await press(o); }
        }
        if (a.country) {
          var s = pop && $(".fp-search", pop); if (s) await typeInto(s, a.country); await sleep(200);
          var row = findByText(".filter-pop .fp-country", a.country); if (!row) return fail("no country like " + a.country);
          var cb = $("input", row); if (VIS.on) await press(cb); else cb.click();
        }
        await settle(null, 2500);
        if (!a.keep_open) document.body.click();   // close the popup
      }
      return { ok: true, threads: threadRows().slice(0, 10).map(function (r) { return rowTitle(r.el); }) };
    }, on("board"));
  tool("summarize", "Have AI write a summary of what was said on this view (home = all the forums, a board, a thread or the chat) over the past N days (1-30; default since your last visit). Waits up to 'wait' seconds (default 40) for the summary to finish and returns it.",
    { days: N, wait: N, quick: B }, [], async function (a) {
      for (var w0 = 0; w0 < 80 && !$(APP + " .sum-go"); w0++) await sleep(100);
      var sel = $(APP + " .days-sel"), go = $(APP + " .sum-go"); if (!go) return fail("no summary on this view");
      if (a.days && sel) {
        var opt = [].slice.call(sel.options).filter(function (o) { return o.value === String(a.days) || new RegExp("\\b" + a.days + " day").test(o.text); })[0];
        if (opt) {
          if (VIS.on) await press(sel); sel.value = opt.value; sel.dispatchEvent(new Event("change", { bubbles: true }));
          // dcamp then checks for a ready-made summary of that window and relabels the button
          // ("Summarize" -> "Show summary"): press it only once that has settled
          var lbl = txt($(APP + " .sum-go")), same = 0; for (var w = 0; w < 80 && same < 5; w++) { await sleep(100); var l2 = txt($(APP + " .sum-go")); same = l2 === lbl ? same + 1 : 0; lbl = l2; }
        }
      }
      // picking a window shows its summary by itself when one is ready ("Hide summary"): press only if not
      go = $(APP + " .sum-go") || go;
      if (!$$(APP + " .summary-out .summary-box").filter(visible).length) await press(go);
      else if (VIS.on) await moveTo($(APP + " .summary-out .summary-box"));
      var end = Date.now() + (a.wait || 40) * 1000, out = null, prev = "", same = 0;
      // quick: return as soon as a summary is showing (a video step; the text may still be growing)
      while (Date.now() < end) { await sleep(a.quick ? 150 : 600); out = $$(APP + " .summary-box, #dc-sidebar .summary-box").filter(visible).pop(); var t = out ? txt(out) : ""; if (a.quick && t.length > 40) break; if (t && t === prev && t.length > 40) { if (++same >= 4) break; } else same = 0; prev = t; }
      return out ? { ok: true, summary: txt(out).slice(0, 3000) } : fail("no summary yet");
    }, on("home", "board", "thread", "chat"));
  tool("recent_activity", "Show (or hide) Recent activity on the home page: new comments on your threads, mentions, reactions, new topics.", { show: B }, [], async function (a) {
    var b = $(APP + " .ra-go"); if (!b) return fail("open home first (go_to home)");
    await press(b); await settle();
    return { ok: true, items: $$(APP + " .ra-item, " + APP + " .activity-row, " + APP + " [class*=activity] li").filter(visible).slice(0, 15).map(txt) };
  }, on("home"));
  tool("search", "Search dcamp's threads, comments, chat and people. show:true types it into the search box; ask_derek:true then asks Derek, the AI answerbot, to answer the question from the forum.",
    { query: S, show: B, ask_derek: B }, ["query"], async function (a) {
      if (view() !== "search") await goTo("/search", $("#search-link"));
      var inp = null; for (var w = 0; w < 100 && !(inp = $$(APP + " .search-input").filter(visible)[0]); w++) await sleep(100);
      if (!inp) return fail("search didn't open");
      await typeInto(inp, a.query); await press($(APP + " .search-go"));
      for (var w2 = 0; w2 < 200 && !$$(APP + " .search-hit, " + APP + " .search-results .empty").filter(visible).length; w2++) await sleep(100);
      await settle(null, 4000);
      var res = { ok: true, count: txt($(APP + " .search-count")), results: $$(APP + " .search-hit").filter(visible).slice(0, 12).map(function (r) { return { title: txt($(".hit-title", r)), where: txt($(".hit-meta", r)), snippet: txt($(".hit-snip", r)).slice(0, 200) }; }) };
      var more = $(APP + " .search-more"); if (more && visible(more)) res.more = txt(more);
      if (a.ask_derek) {
        var d = $(APP + " .derek-ask-btn"), memo = "decentAgentDerek:" + a.query;
        // presentation: an answer made earlier (off camera) appears at once; the live one replaces it later
        var cached = null; try { cached = sessionStorage.getItem(memo); } catch (e) { }
        if (d && VIS.on && cached) { await press(d); var pnl = $(APP + " .derek-ask"); if (pnl) { pnl.classList.remove("hidden"); pnl.innerHTML = cached; } res.derek = txt(pnl).slice(0, 2000); return res; }
        if (d) { await press(d); await sleep(1500); var end = Date.now() + 45000, prev = "", same = 0, ans; while (Date.now() < end) { await sleep(700); ans = $$(APP + " .derek-box:not(.loading) .derek-body").filter(visible).pop(); var t = ans ? txt(ans) : ""; if (t.length > 60 && t === prev) { if (++same >= 3) break; } else same = 0; prev = t; } res.derek = ans ? txt(ans).slice(0, 2000) : null; var pn = $(APP + " .derek-ask"); if (ans && pn) { try { sessionStorage.setItem(memo, pn.innerHTML); } catch (e) { } } }
      }
      return res;
    }, member);
  // Ask Derek about the search already on the results page (the "Ask Derek about …" button); in
  // presentation mode an answer made earlier for the same query (search ask_derek) shows at once
  tool("ask_derek", "On the search results page: press 'Ask Derek about …' and return his answer to the current search (wait: seconds, default 45).", { wait: N }, [], async function (a) {
    var d = $(APP + " .derek-ask-btn"); if (!d || !visible(d)) return fail("no Ask Derek button here: search first");
    var q = (txt(d).match(/[“"](.+)[”"]/) || [])[1] || "", memo = "decentAgentDerek:" + q, cached = null;
    try { cached = sessionStorage.getItem(memo); } catch (e) { }
    await press(d);
    var pnl = $(APP + " .derek-ask");
    if (VIS.on && cached && pnl) { pnl.classList.remove("hidden"); pnl.innerHTML = cached; return { ok: true, derek: txt(pnl).slice(0, 2000), cached: true }; }
    var end = Date.now() + (a.wait || 45) * 1000, prev = "", same = 0, ans;
    while (Date.now() < end) { await sleep(700); ans = $$(APP + " .derek-box:not(.loading) .derek-body").filter(visible).pop(); var t = ans ? txt(ans) : ""; if (t.length > 60 && t === prev) { if (++same >= 3) break; } else same = 0; prev = t; }
    if (ans && pnl) { try { sessionStorage.setItem(memo, pnl.innerHTML); } catch (e) { } }
    return ans ? { ok: true, derek: txt(ans).slice(0, 2000) } : fail("no answer yet");
  }, on("search"));
  tool("list_dms", "Your direct-message conversations (who, latest message).", {}, [], async function () {
    var r = await D().api("dm_conversations", { limit: 30 });
    return { ok: true, conversations: (r.conversations || []).map(function (c) { return { id: c.id, with: (c.members || []).map(function (m) { return m.name; }).join(", ") || c.title, latest: String(c.preview || "").replace(/<[^>]+>/g, "").slice(0, 120), unread: c.unread }; }) };
  }, member);
  tool("open_dm", "Open a direct-message conversation: with a person (by name, from your conversations) or by id; person_id (a dcamp person id) opens, or starts, the one-to-one conversation with them.", { person: S, id: N, person_id: N }, [], async function (a) {
    var id = a.id;
    if (!id && a.person_id) { var dr = await D().api("dm_direct", { person: a.person_id }, "POST"); if (!dr || !dr.id) return fail("couldn't open a conversation with person " + a.person_id); id = dr.id; }
    if (!id) {
      var r = await D().api("dm_conversations", { limit: 50 });
      var c = best(r.conversations || [], a.person || "", function (x) { return (x.members || []).map(function (m) { return m.name; }).join(" ") + " " + (x.title || ""); });
      if (!c) return fail("no conversation with " + a.person);
      id = c.id;
    }
    var row = $$(APP + " .conv-list [data-id='" + id + "'], " + APP + " .conv-list a").filter(function (e) { return visible(e) && (e.getAttribute("data-id") == id || /\/(pings|dm)\/(\d+\/)?/.test(e.getAttribute("href") || "") && (e.getAttribute("href") || "").match(/(\d+)$/)[1] == id); })[0];
    return goTo("/pings/" + id, row || linkTo("/pings/" + id));
  }, member);
  tool("write", "Type text into this view's composer (a comment on a thread, a chat line, a direct message, or a new message, where 'subject' fills the subject line). It is typed as a person would, so Markdown (**bold**, *italic*, # heading, - list, > quote) turns into rich text as you type. It does NOT send: use send for that.",
    { text: S, subject: S }, ["text"], async function (a) {
      if (a.subject != null) { var sj = $$(APP + " input").filter(function (i) { return visible(i) && /subject/i.test(i.placeholder || i.className || ""); })[0]; if (!sj) return fail("no subject line here"); await typeInto(sj, a.subject); }
      var ed = composer(); if (!ed) return fail("no composer on this view");
      await typeTrix(ed, a.text);
      return { ok: true, composer_text: txt(ed).slice(0, 500) };
    }, on("thread", "chat", "dm", "new_message"));
  tool("type_text", "Type into a text box on this view (not the rich-text composer: use write for that), found by its placeholder text or a CSS selector. enter:true presses Enter afterwards.", { placeholder: S, selector: S, text: S, enter: B }, ["text"], async function (a) {
    var boxes = $$("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea").filter(visible);
    var el = a.selector ? $$(a.selector).filter(visible)[0] : best(boxes, a.placeholder || "", function (e) { return e.placeholder || e.getAttribute("aria-label") || ""; });
    if (!el) return fail("no text box like " + (a.selector || a.placeholder), { boxes: boxes.map(function (e) { return e.placeholder; }).filter(Boolean).slice(0, 20) });
    await typeInto(el, a.text);
    if (a.enter) el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    return { ok: true, typed: a.text };
  });
  tool("clear_composer", "Empty this view's composer (and forget its saved draft).", {}, [], async function () {
    var ed = composer(); if (!ed || !ed.editor) return fail("no composer on this view");
    ed.editor.loadHTML(""); await sleep(VIS.on ? 300 : 700); return { ok: true };
  }, on("thread", "chat", "dm", "new_message"));
  // dcamp positions .mention-pop from the caret's screen rectangle; under the page zoom that CSS length is
  // multiplied by the zoom, so the popup lands far below the composer (and scrolling to it shows a blank
  // page). Scale the written position back so it sits under the caret, as it does at zoom 1.
  function fixMentionPop(pop) {
    var z = Z(); if (!pop || z === 1) return;
    var l = parseFloat(pop.style.left), t = parseFloat(pop.style.top);
    if (!isNaN(l) && !pop.dataset.dAgFixed) { pop.style.left = (l / z) + "px"; pop.style.top = (t / z) + "px"; pop.dataset.dAgFixed = "1"; }
  }
  tool("mention", "In the composer, @mention a member: types @ and the start of their name, then picks them from the popup (they get notified when you send).", { name: S }, ["name"], async function (a) {
    var ed = composer(); if (!ed) return fail("no composer on this view");
    // type @ and the first name; if the popup doesn't offer them, try the surname instead
    var parts = a.name.split(/\s+/), row = null, pop = null, typed = "";
    for (var pi = 0; pi < Math.min(parts.length, 2) && !row; pi++) {
      var q = (pi ? parts[parts.length - 1] : parts[0]).replace(/[^\w.\-]/g, "");
      if (typed) { for (var d = 0; d < typed.length; d++) ed.editor.deleteInDirection("backward"); await wait(300); }
      typed = "@" + q; await typeTrix(ed, (pi === 0 && /\S$/.test(txt(ed)) ? " " : "") + typed);
      for (var i = 0; i < 30 && !(pop = $$(".mention-pop").filter(visible)[0]); i++) await sleep(150);
      if (!pop) continue;
      await wait(600);
      fixMentionPop(pop);
      row = $$(".mention-pop .mention-row").filter(function (r) { return norm(txt(r)).indexOf(norm(a.name)) === 0; })[0] || null;
    }
    if (!row) return fail("no member like " + a.name, { choices: pop ? $$(".mention-row", pop).map(txt).slice(0, 8) : [] });
    if (VIS.on) await moveTo(row);
    row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })); row.click();
    await wait(400);
    return { ok: true, composer_text: txt(ed).slice(0, 300) };
  }, on("thread", "chat", "dm", "new_message"));
  tool("send", "Send what is in the composer: posts the comment, chat line, direct message or new message (visible to other members; it notifies people). Only when the member really wants it sent.", {}, [], async function () {
    var b = sendButton(); if (!b) return fail("no send button here");
    var from = S0().token; await press(b); await settle(view() === "new_message" ? from : null);
    return { ok: true, sent: true, view: view() };
  }, on("thread", "chat", "dm", "new_message"));
  tool("new_message", "Start a new thread on this board (opens the composer; then write with subject and text, and send).", {}, [], async function () {
    var b = findByText(APP + " button.btn.primary", tr("New message")); if (!b) return fail("open a board first");
    var from = S0().token; await press(b); await settle(from); return info();
  }, on("board"));
  tool("react", "Add a reaction (an emoji, by name or the emoji itself, e.g. 'thumbs up', '❤️', 'coffee') to the thread's post or to a comment (comment_id from read_thread). A reaction already there is just added to.",
    { emoji: S, comment_id: N }, ["emoji"], async function (a) {
      var part = partOf(a.comment_id); if (!part) return fail("no such post or comment");
      var existing = $$(".boost", part).filter(function (b) { return (a.comment_id || !b.closest(".comment")) && txt(b).indexOf(a.emoji) === 0; })[0];
      if (existing) { await press(existing); return { ok: true, reacted: a.emoji, added_to_existing: true }; }
      var add = own(part, ".react-add", a.comment_id); if (!add) return fail("can't react here");
      await press(add); await sleep(250);
      var pk = $(".emoji-picker"); if (!pk) return fail("the emoji picker didn't open");
      var s = $(".emoji-search", pk); if (s && !/\p{Extended_Pictographic}/u.test(a.emoji)) { await typeInto(s, a.emoji); await sleep(250); }
      var btn = $$(".ep-emoji", pk).filter(visible).filter(function (b) { return /\p{Extended_Pictographic}/u.test(a.emoji) ? txt(b) === a.emoji : true; })[0];
      if (!btn) return fail("no emoji like " + a.emoji);
      var got = txt(btn); await press(btn);
      return { ok: true, reacted: got };
    }, on("thread"));
  tool("follow_thread", "Follow this thread (be notified of new comments) or stop following it.", { on: B }, [], async function (a) {
    var f = null; for (var w = 0; w < 30 && !(f = $(APP + " .thread-follow")); w++) await sleep(100);   // drawn once the thread's data is in
    if (!f) return fail("no Follow button here");
    var now = f.classList.contains("on") || /^following/i.test(txt(f)), want = a.on == null ? !now : !!a.on;
    if (want !== now) await press(f); else if (VIS.on) await moveTo(f);
    return { ok: true, following: want };
  }, on("thread"));
  async function menuItem(cid, label) {
    var part = partOf(cid); if (!part) return fail("no such post or comment");
    var btn = own(part, ".am-btn", cid); if (!btn) return fail("no ⋯ menu here");
    var list = btn.parentNode.querySelector(".am-list");
    if (!(list && visible(list))) { await press(btn); await sleep(200); list = btn.parentNode.querySelector(".am-list"); }   // already open: don't toggle it shut
    else if (VIS.on) await moveTo(btn);
    if (!label) return { ok: true, items: list ? $$(".am-item", list).map(txt) : [] };   // just open it
    var it = list && best($$(".am-item", list), label, txt);
    if (!it) { var have = list ? $$(".am-item", list).map(txt) : []; btn.click(); return fail("no menu item like " + label, { items: have }); }
    var said = txt(it); await press(it); return { ok: true, chose: said };
  }
  tool("bookmark", "Bookmark the thread's post or a comment (comment_id) so it's in your Bookmarks list (the bookmark icon at the top); on:false removes it.", { comment_id: N, on: B }, [], async function (a) {
    var r = await menuItem(a.comment_id, tr(a.on === false ? "Remove bookmark" : "Bookmark"));
    if (!r.ok && r.items && r.items.some(function (x) { return /remove bookmark/i.test(x) === (a.on !== false); })) return { ok: true, already: true };
    return r;
  }, on("thread"));
  tool("post_menu", "Choose an item from the ⋯ menu of the thread's post or a comment: e.g. Link to this (copies its link), Bookmark, Edit, Pin, Move… (the reply lists the items). Without item: just opens the menu and lists its items.", { item: S, comment_id: N }, [], function (a) { return menuItem(a.comment_id, a.item); }, on("thread"));
  tool("open_person", "Open a member's profile card (their picture, about line, machine, location, recent posts, and Message / Mute / Report) by clicking their name or picture on this view.", { name: S }, ["name"], async function (a) {
    var els = $$(APP + " .dc-person").filter(visible);
    var p = best(els.filter(function (e) { return txt(e); }), a.name, txt) || best(els, a.name, function (e) { var c = e.closest(".comment, .dm-row, .msg-detail, .chat-line"); var w = c && $(".who, .dm-name, .name", c); return w ? txt(w) : ""; });
    if (!p) return fail("nobody like " + a.name + " on this view");
    await press(p); await sleep(400);
    var card = $(".person-card"); return card ? { ok: true, card: txt(card).slice(0, 600) } : fail("the card didn't open");
  }, member);
  tool("top_menu", "Open one of the menus at the top right: notifications (the bell: replies, mentions, reactions, new topics), bookmarks (your latest bookmarks), language, account (My settings, Log out). item: then choose an entry in it by its text. close:true closes whatever is open.",
    { menu: en(["notifications", "bookmarks", "language", "account"]), item: S, close: B }, [], async function (a) {
      // close pop-ups the way dcamp does: a press outside them (never Escape: on a board or thread
      // dcamp takes Escape as "go back")
      if (a.close) {
        if (zoomed) await unzoom();
        // a dialog window (#modal-overlay): its own Cancel / Close button
        var ov = $("#modal-overlay");
        if (ov && !ov.classList.contains("hidden")) { var cb = best($$("#modal button").filter(visible), "Cancel", txt) || best($$("#modal button").filter(visible), "Close", txt); if (cb) await press(cb); }
        var o = document.body; o.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); o.click(); await wait(300); return { ok: true };
      }
      var id = { notifications: "notif", bookmarks: "bm", language: "lang", account: "me" }[a.menu];
      var btn = $("#" + id + (id === "bm" ? "-btn" : id === "notif" ? "-bell" : "-chip")); if (!btn) return fail("no " + a.menu + " menu");
      var dd = $("#" + id + "-dropdown");
      if (!(dd && visible(dd) && !dd.classList.contains("hidden"))) { await press(btn); await sleep(500); }   // already open: leave it open
      var entries = dd ? $$("button, a, .notif-item, li", dd).filter(visible) : [];
      if (a.item) {
        var e = best(entries, a.item, txt); if (!e) return fail("nothing like " + a.item + " in " + a.menu, { entries: entries.map(txt).filter(Boolean).slice(0, 20) });
        var from = S0().token; await press(e); await settle(from === S0().token ? null : from); return info();
      }
      return { ok: true, entries: entries.map(txt).filter(Boolean).slice(0, 20) };
    }, member);
  tool("view_photo", "Photos and files in posts: open the n-th image on this view large (lightbox), then next / prev / close.", { action: en(["open", "next", "prev", "close"]), n: N }, ["action"], async function (a) {
    var lb = $("#lightbox");
    if (a.action === "open") {
      var imgs = $$(APP + " .content img, " + APP + " .dm-row img, " + APP + " .chat-line img").filter(function (i) { return visible(i) && !i.closest(".dc-person") && i.width > 40; });
      var im = imgs[(a.n || 1) - 1]; if (!im) return fail("no image here", { images: imgs.length });
      await press(im); await sleep(400); return { ok: true, open: !!(lb = $("#lightbox")) && !lb.classList.contains("hidden"), images: imgs.length };
    }
    if (!lb || lb.classList.contains("hidden")) return fail("no photo open");
    await press($(".lb-" + a.action, lb)); return { ok: true, showing: txt($(".lb-count", lb)) };
  }, member);
  tool("set_theme", "Light, dark, or follow the system: dcamp's colour theme (on My settings).", { theme: en(["light", "dark", "system"]) }, ["theme"], async function (a) {
    if (view() !== "settings") await goTo("/settings", null);
    var b = $(APP + ' button[data-theme-val="' + a.theme + '"]'); if (!b) return fail("no theme buttons");   // by value: the labels are translated
    await press(b); return { ok: true, theme: a.theme };
  }, member);

  // ---- generic ----
  tool("list_links", "The links on this view (text and target).", { limit: N }, [], function (a) { return { ok: true, links: links(a.limit) }; });
  tool("follow_link", "Open a link on this view by its text (or its href).", { text: S, href: S }, [], async function (a) {
    var el = a.href ? $$("a[href]").filter(function (x) { return visible(x) && x.getAttribute("href") === a.href; })[0] : findByText(APP + " a[href], header a[href]", a.text || "");
    if (!el) return fail("no visible link like " + (a.text || a.href), { links: links(30) });
    var from = S0().token; await press(el); await settle(S0().token === from ? null : from); return info();
  });
  tool("press_button", "Press a visible button on this view by its text or label (anything the other tools don't cover).", { text: S }, ["text"], async function (a) {
    var el = findByText(".person-card button, .filter-pop button, .emoji-picker button, [role=dialog] button, #modal button, " + APP + " button, " + APP + " [role=button], header button", a.text);
    if (!el) return fail("no visible button like " + a.text, { buttons: $$(APP + " button").filter(visible).map(function (b) { return txt(b) || b.title || b.getAttribute("aria-label"); }).filter(Boolean).slice(0, 40) });
    await press(el); await sleep(200); return { ok: true, pressed: txt(el) || el.title };
  });
  tool("scroll_page", "Scroll: top, bottom, up, down, to the first element whose text contains 'text', or to a CSS selector.", { to: en(["top", "bottom", "up", "down"]), text: S, selector: S, block: S }, [], async function (a) {
    // instant (a cut): scrolling motion confuses viewers
    if (zoomed) await unzoom();   // the view changes: no outline may stay behind
    if (a.selector) { var se = $$(a.selector).filter(visible)[0]; if (!se) return fail("nothing like " + a.selector); se.scrollIntoView({ behavior: "instant", block: a.block || "start" }); }
    else if (a.text) { var el = findByText(APP + " h1, " + APP + " h2, " + APP + " label, " + APP + " .comments-h, " + APP + " .comment, " + APP + " .msg-row, " + APP + " .dm-row, " + APP + " .chat-line, " + APP + " section, " + APP + " a, " + APP + " button", a.text); if (!el) return fail("nothing like " + a.text); el.scrollIntoView({ behavior: "instant", block: a.block || "start" }); }
    else window.scrollTo({ top: a.to === "top" ? 0 : a.to === "bottom" ? document.body.scrollHeight : scrollY + (a.to === "up" ? -0.8 : 0.8) * innerHeight, behavior: "instant" });
    await wait(150); return { ok: true, scroll_y: Math.round(scrollY) };
  });
  var HSEL = APP + " h1, " + APP + " h2, " + APP + " .comment, " + APP + " .msg-row, " + APP + " .proj-card, " + APP + " .dm-row, " + APP + " .chat-line, " + APP + " a, " + APP + " button, " + APP + " .summary-box, header button, header a";
  tool("highlight", "Presentation: outline something on the view (by its text) and optionally show a caption next to it, for a few seconds.", { text: S, caption: S, seconds: N }, ["text"], async function (a) {
    var el = null; for (var i = 0; i < 15 && !(el = findByText(HSEL, a.text)); i++) await sleep(200);
    if (!el) return fail("nothing like " + a.text);
    await into(el); el.classList.add("dAgHi");
    var cap = null;
    if (a.caption) { pointer(); cap = document.createElement("div"); cap.className = "dAgCap"; cap.textContent = a.caption; document.documentElement.appendChild(cap); var r = el.getBoundingClientRect(), zz = Z(); cap.style.left = Math.min(innerWidth - 360 * zz, Math.max(12, r.left)) / zz + "px"; cap.style.top = (r.bottom + 12 > innerHeight - 60 ? r.top - 56 : r.bottom + 12) / zz + "px"; }
    await sleep((a.seconds || 2.5) * 1000);
    el.classList.remove("dAgHi"); if (cap) cap.remove();
    return { ok: true };
  });
  // ---- presentation: zoom in on a part of the page, drift ----
  var zoomed = null;
  async function unzoom() {
    if (!zoomed) return;
    var was = zoomed.t.z > 1;
    document.body.style.transform = ""; document.body.style.transformOrigin = ""; zoomed.el.remove(); if (zoomed.cap) zoomed.cap.remove(); zoomed = null;
    if (was) await wait(650);
  }
  function findIn(sel, text, last) {
    var els = $$(sel).filter(visible);
    if (last) els.reverse();   // the newest (a chat's latest lines are at the bottom)
    return text ? best(els, text, function (e) { return txt(e) || e.getAttribute("aria-label") || e.title || ""; }) : els[0] || null;
  }
  function zoomTo(el, want) {
    var Bd = document.body, vw = innerWidth, vh = innerHeight, cur = zoomed ? zoomed.t : { tx: 0, ty: 0, z: 1 };
    var r = box(el), x = (r.left + scrollX - cur.tx) / cur.z, y = (r.top + scrollY - cur.ty) / cur.z, w = r.width / cur.z, h = r.height / cur.z;
    var z = Math.max(1, Math.min(want || 1.6, 0.92 * vw / w, 0.8 * vh / h));
    var cx = x + w / 2, cy = y + h / 2;
    var tx = Math.min(0, Math.max(vw - vw * z, vw / 2 - cx * z)), ty = Math.min(scrollY, scrollY + vh / 2 - cy * z);
    Bd.style.transformOrigin = "0 0"; Bd.style.transition = "transform " + (0.75 / (VIS.speed || 1)).toFixed(2) + "s cubic-bezier(.3,.7,.3,1)";
    Bd.style.transform = "translate(" + tx / Z() + "px," + ty / Z() + "px) scale(" + z + ")";
    return { tx: tx, ty: ty, z: z };
  }
  // a stand-in element whose box is the union of several (focus {all:true}): outline all four forums
  function unionOf(els) {
    var L = 1e9, T = 1e9, R = -1e9, Bm = -1e9;
    els.forEach(function (e) { var q = box(e); L = Math.min(L, q.left); T = Math.min(T, q.top); R = Math.max(R, q.right); Bm = Math.max(Bm, q.bottom); });
    var u = { getBoundingClientRect: function () { return { left: L, top: T, right: R, bottom: Bm, width: R - L, height: Bm - T }; },
      closest: function () { return null; }, isConnected: true, scrollIntoView: function () { els[0].scrollIntoView.apply(els[0], arguments); } };
    return u;
  }
  tool("title_card", "Presentation: show a large line of text (e.g. a web address) centred over the bottom of the screen, for 'seconds' (keep:true leaves it until title_card {clear:true}).", { text: S, seconds: N, keep: B, clear: B }, [], async function (a) {
    var old = $(".dAgTitle"); if (old) old.remove(); if (a.clear) return { ok: true };
    var d = document.createElement("div"); d.className = "dAgTitle"; d.textContent = a.text || "";
    d.style.cssText = "position:fixed;left:50%;bottom:" + (90 / Z()) + "px;transform:translateX(-50%);z-index:2147483646;background:rgba(10,10,10,.88);color:#fff;" +
      "font:700 " + (46 / Z()) + "px/1.2 system-ui,sans-serif;padding:" + (18 / Z()) + "px " + (34 / Z()) + "px;border-radius:" + (16 / Z()) + "px;box-shadow:0 10px 30px rgba(0,0,0,.3);pointer-events:none;white-space:nowrap";
    document.documentElement.appendChild(d);
    if (!a.keep) { await sleep((a.seconds || 3) * 1000); d.remove(); }
    return { ok: true };
  });
  // drag a picture onto the composer, as if from the desktop: a thumbnail travels with the pointer
  // from the right edge of the screen, then a real drop event with the file (dcamp uploads it)
  tool("drop_file", "Drag a picture (by its URL on this site) from outside the window and drop it into this view's composer: it uploads and appears in the message.", { url: S, name: S }, ["url"], async function (a) {
    var ed = composer(); if (!ed) return fail("no composer on this view");
    ed.scrollIntoView({ behavior: "instant", block: "center" }); await wait(150);   // the composer in mid-screen first (a long thread keeps growing as its images load)
    var blob = await (await fetch(a.url, { credentials: "same-origin" })).blob();
    var name = a.name || a.url.split("/").pop().split("?")[0];
    var file = new File([blob], name, { type: blob.type || "image/jpeg" });
    if (VIS.on) {
      pointer();
      var g = document.createElement("img"); g.src = URL.createObjectURL(blob);
      g.style.cssText = "position:fixed;left:0;top:0;width:" + (150 / Z()) + "px;border-radius:" + (8 / Z()) + "px;box-shadow:0 10px 28px rgba(0,0,0,.35);opacity:.92;z-index:2147483646;pointer-events:none;transition:transform .9s cubic-bezier(.3,.7,.3,1)";
      var sx = innerWidth - 60, sy = innerHeight * 0.35, r = ed.getBoundingClientRect(), tx = r.left + r.width * 0.45, ty = r.top + Math.min(r.height / 2, 40);
      g.style.transform = "translate(" + sx / Z() + "px," + sy / Z() + "px)"; document.documentElement.appendChild(g);
      ptr.style.transition = "none"; ptr.style.transform = "translate(" + sx / Z() + "px," + sy / Z() + "px)"; ptr.offsetWidth; ptr.style.transition = "transform .9s cubic-bezier(.3,.7,.3,1)";
      await wait(250);
      g.style.transform = "translate(" + (tx - 20) / Z() + "px," + (ty - 20) / Z() + "px)"; ptr.style.transform = "translate(" + tx / Z() + "px," + ty / Z() + "px)"; ptrX = tx; ptrY = ty;
      await wait(1000); g.remove(); ptr.style.transition = "";
    }
    var dt = new DataTransfer(); dt.items.add(file);
    ["dragenter", "dragover", "drop"].forEach(function (t) { ed.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); });
    for (var i = 0; i < 30 && !$("figure, img", ed); i++) await sleep(100);
    await wait(450);   // let the upload progress show
    return { ok: !!$("figure, img", ed), dropped: name };
  });
  tool("focus", "Presentation: zoom the view in on one part of it (found by its text, or a CSS selector, or both: the selector's element whose text matches), outline it, optionally with a caption, for 'seconds'. zoom:1 = outline only. keep:true stays (until the next focus, which glides straight there, or focus {release:true}).",
    { text: S, selector: S, zoom: N, seconds: N, caption: S, keep: B, release: B, all: B, last: B }, [], async function (a) {
      if (a.release) { await unzoom(); if (ptr) ptr.style.opacity = ""; return { ok: true }; }
      var el = null;
      for (var i = 0; i < 15 && !el; i++) { el = a.selector ? findIn(a.selector, a.text, a.last) : findByText(HSEL, a.text || ""); if (!el) await sleep(200); }
      if (el && a.all && a.selector) el = unionOf($$(a.selector).filter(visible));
      if (!el) { await unzoom(); return fail("nothing like " + (a.selector || "") + " " + (a.text || "")); }
      if (zoomed) {
        zoomed.el.remove(); if (zoomed.cap) { zoomed.cap.remove(); zoomed.cap = null; }
        var cur = zoomed.t, r0 = box(el), y0 = (r0.top + scrollY - cur.ty) / cur.z - scrollY, y1 = y0 + r0.height / cur.z;
        if (cur.z === 1 || y0 < 60 || y1 > innerHeight - 20) await unzoom();
      }
      var still = (a.zoom || 1.6) <= 1;
      // the outline: a box in page coordinates (inside body, so it zooms with the page);
      // position:fixed parents (the top bar) need a fixed box instead
      function outline(t0) {
        var rb = box(el), zz = Z(), hi = document.createElement("div"), fixed = !!el.closest("header");
        hi.className = "dAgBox";
        var sx = fixed ? 0 : scrollX, sy = fixed ? 0 : scrollY;
        hi.style.cssText = "position:" + (fixed ? "fixed" : "absolute") + ";pointer-events:none;z-index:2147483640;border:3px solid #FF3B1D;border-radius:8px;box-sizing:border-box;" +
          "left:" + ((rb.left + sx - t0.tx) / t0.z / zz - 6) + "px;top:" + ((rb.top + sy - (fixed ? 0 : t0.ty)) / t0.z / zz - 6) + "px;width:" + (rb.width / t0.z / zz + 12) + "px;height:" + (rb.height / t0.z / zz + 12) + "px";
        (fixed ? document.documentElement : document.body).appendChild(hi); return hi;
      }
      var hi;
      if (still && zoomed && zoomed.t.z > 1) {
        hi = outline(zoomed.t);
        zoomed.el = document.createElement("i");
        await unzoom(); await into(el);
      } else {
        if (!zoomed || still) { if (!el.closest("header")) await into(el); if (ptr && !still) ptr.style.opacity = "0"; }
        hi = outline(zoomed ? zoomed.t : { tx: 0, ty: 0, z: 1 });
      }
      var t = (still || el.closest("header")) ? { tx: 0, ty: 0, z: 1 } : zoomTo(el, a.zoom);
      zoomed = { el: hi, cap: null, t: t };
      await wait(still ? 300 : 800);
      if (a.caption) {
        var cap = document.createElement("div"); cap.className = "dAgCap"; cap.textContent = a.caption; document.documentElement.appendChild(cap);
        var q = box(el), zq = Z(); cap.style.left = Math.min(innerWidth - 360 * zq, Math.max(12, q.left)) / zq + "px"; cap.style.top = (q.bottom + 64 > innerHeight ? Math.max(12, q.top - 56) : q.bottom + 12) / zq + "px";
        zoomed.cap = cap;
      }
      if (!a.keep) { await sleep((a.seconds || 2.5) * 1000); await unzoom(); if (ptr) ptr.style.opacity = ""; }
      return { ok: true, zoom: +t.z.toFixed(2) };
    });
  tool("drift", "Presentation: scroll the view slowly by 'pixels' (negative = up) over 'seconds', so a still view keeps moving gently.", { pixels: N, seconds: N }, [], async function (a) {
    var from = scrollY, dy = a.pixels || 160, ms = (a.seconds || 3) * 1000, t0 = performance.now();
    await new Promise(function (res) { (function step(t) { var k = Math.min(1, (t - t0) / ms); window.scrollTo(0, from + dy * (0.5 - Math.cos(Math.PI * k) / 2)); if (k < 1) requestAnimationFrame(step); else res(); })(t0); });
    return { ok: true, scroll_y: Math.round(scrollY) };
  });
  tool("set_presentation_mode", "Turn presentation mode on or off: a visible pointer moves to and clicks each control the tools use, and text is typed letter by letter (for screen recordings). speed > 1 is faster.", { on: B, speed: N }, ["on"], function (a) {
    VIS = { on: !!a.on, speed: a.speed || 1 };
    try { sessionStorage.setItem("decentAgentVisual", JSON.stringify(VIS)); } catch (e) { }
    if (VIS.on) pointer(); else if (ptr) { ptr.remove(); ptr = null; }
    return { ok: true, presentation_mode: VIS };
  });

  // ---------- register ----------
  function active() { return T.filter(function (t) { try { return t.when(); } catch (e) { return false; } }); }
  async function call(name, args) {
    var t = T.filter(function (x) { return x.name === name; })[0];
    if (!t) return fail("no tool " + name);
    if (!D()) return fail("dcamp hasn't started yet");
    if (!t.when()) return fail(name + " doesn't fit this view (" + view() + ")", { tools: active().map(function (x) { return x.name; }) });
    try { return await t.execute(args || {}); } catch (e) { return fail(String(e && e.message || e)); }
  }
  window.decentAgent = {
    version: 1, call: call, view: view,
    tools: function () { return active().map(function (t) { return { name: t.name, description: t.description, inputSchema: t.inputSchema }; }); }
  };
  // every tool at once (a single-page app; there is no unregister): each checks the view when called
  var MC = document.modelContext || navigator.modelContext;
  if (MC && MC.registerTool) {
    T.forEach(function (t) {
      try {
        var p = MC.registerTool({ name: t.name, description: t.description, inputSchema: t.inputSchema,
          annotations: { readOnlyHint: /^(get_|list_|read_)/.test(t.name) },
          execute: async function (args) { return { content: [{ type: "text", text: JSON.stringify(await call(t.name, args)) }] }; } });
        if (p && p.catch) p.catch(function () { });
      } catch (e) { }
    });
  }
  if (VIS.on) { if (document.body) pointer(); else document.addEventListener("DOMContentLoaded", pointer); }
})();

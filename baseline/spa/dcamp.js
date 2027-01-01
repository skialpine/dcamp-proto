/* dcamp — Basecamp-style forums.  Vanilla JS SPA over /support/dcamp/api.adp */
(function () {
  "use strict";

  // ---- state -------------------------------------------------------------
  var ME = null;
  var BOOT_HOME = null;   // bootstrap's home-page payload (home=1), used once by the first viewHome
  var MY_USERID = null;          // the viewer's decent website userid (from bootstrap)
  var MY_EMAIL = "";             // the viewer's dcamp email (from bootstrap)
  var LANG = "en";               // current UI/content language (from host subdomain)
  // native names; order = current-first is handled in the menu builder
  var LANGS = [["en", "English"], ["fr", "Français"], ["de", "Deutsch"], ["es", "Español"],
    ["kr", "한국어"], ["zh-hans", "简体中文"], ["zh-hant", "繁體中文"], ["ar", "العربية"]];
  var T_MAP = {}, T_PENDING = {}, T_TIMER = null;   // UI-string translation cache (current lang)
  var IS_ADMIN = false;          // is the viewer a Decent admin? (gates Members + emails)
  // A "dcamp admin" (2026-12-17): the moderation side of Adminland, without /admin/
  // or the site plumbing.  Full Decent admins are dcamp admins too.  The server
  // decides; this only picks which controls to show.
  var IS_DADMIN = false;
  var BANNED = false;            // banned from posting (can still read)
  // may the viewer use admin powers on something by this author?  dcamp admins
  // can't touch Decent staff (the server also refuses other dcamp admins).
  function canTouch(a) { return IS_ADMIN || (IS_DADMIN && !(a && a.is_decent == 1)); }
  var ADMIN_UNBOUND = false;     // #15: verified admin who hasn't linked their admin login to a dcamp member yet
  var OFFTOPIC_ON = false;       // #9: offer to move off-topic comments to their own thread
  var AI_PROVIDER = "AI";        // display name of the AI provider in use (server decides)
  var SHOW_REGIONS = false;      // admin setting: show the "regional forums" feature (default off)
  var SHOW_PENDING = false;      // admin setting: show the "Pending forums" approval tool (default off)
  var SHOW_VISUALIZER = true;    // admin setting: show the Visualizer mirror tool (default on)
  var SHOW_COMPOSER_TEST = false;// admin setting: show the Composer test sandbox (default off)
  var SHOW_ROASTERS = false;     // admin setting: show the "roaster forums" feature (default off)
  var CAN_POST = false;          // current DE1 owner (or admin) — may post, else read-only
  var BC_LINKED = false;         // has the viewer linked their Basecamp account?
  var BC_EXPIRED = false;        // ...linked, but Basecamp no longer accepts that login (renew it)
  var BC_LINK_ERROR = "";        // why: "expired" | "no_access" (that Basecamp identity can't open Decent's account)
  var BC_PERSON_ID = 0, BC_NAME = "", BC_EMAIL = "";   // linked Basecamp identity (Settings row; helps debug DM sync)
  var PING_UNREAD = 0, CHAT_UNREAD = 0;   // unread DM + Chat Room counts (bootstrap) — pips on the home cards
  var CATS = [];                 // global + (loaded) project categories
  // The forum filter is a remembered SELECTION (involvement + countries) plus an
  // on/off flag that says whether it's currently applied. The selection persists
  // (localStorage) even while OFF, so returning to the Filter popup re-checks the
  // countries you had chosen. The thread-view chip toggles only the on/off flag.
  var FORUM_FILTER = { view: "", countries: [] };
  var FORUM_FILTER_ON = false;
  try {
    var _ff = JSON.parse(localStorage.getItem("dcamp_forum_filter") || "null");
    if (_ff && typeof _ff === "object") {
      FORUM_FILTER = { view: _ff.view || "", countries: Array.isArray(_ff.countries) ? _ff.countries : [] };
      FORUM_FILTER_ON = !!_ff.on && !!(FORUM_FILTER.view || FORUM_FILTER.countries.length);
    }
  } catch (e) {}
  function saveForumFilter() {
    try { localStorage.setItem("dcamp_forum_filter", JSON.stringify({ view: FORUM_FILTER.view, countries: FORUM_FILTER.countries, on: FORUM_FILTER_ON })); } catch (e) {}
  }
  function forumFilterSelected() { return !!(FORUM_FILTER.view || FORUM_FILTER.countries.length); }
  function forumFilterActive() { return FORUM_FILTER_ON && forumFilterSelected(); }
  // The applied query params (empty when the filter is off).
  function forumFilterParams() {
    if (!forumFilterActive()) return { popular: 0, mine: "", countries: "" };
    return { popular: FORUM_FILTER.view === "popular" ? 1 : 0,
             mine: (FORUM_FILTER.view && FORUM_FILTER.view !== "popular") ? FORUM_FILTER.view : "",
             countries: FORUM_FILTER.countries.join(",") };
  }
  function forumFilterLabel(f) {
    var bits = [];
    var VL = { popular: t("Popular"), posted: t("I posted"), commented: t("I commented"), mentioned: t("I'm mentioned") };
    if (f.view && VL[f.view]) bits.push(VL[f.view]);
    if (f.countries && f.countries.length) {
      var C = window.countries || {};
      bits.push(f.countries.map(function (c) { return C[c] || c; }).slice(0, 3).join(", ") + (f.countries.length > 3 ? " +" + (f.countries.length - 3) : ""));
    }
    return bits.join(" · ");
  }
  // Hide comments (and the main post) whose author isn't in the chosen countries
  // while the country filter is on. Each .comment / .msg-detail carries a
  // data-country (author's ISO-2, blank when unknown -> treated as non-matching).
  // Returns the number hidden, for the chip's "(N hidden)" note.
  function applyThreadCountryFilter(root) {
    root = root || app;
    var on = forumFilterActive() && FORUM_FILTER.countries.length > 0;
    var set = FORUM_FILTER.countries;
    var hidden = 0;
    Array.prototype.forEach.call(root.querySelectorAll(".comment[data-country], .comment:not([data-country])"), function (el) {
      if (el.id && el.id.indexOf("c-") !== 0) return;   // real comments only
      if (!on) { el.classList.remove("country-hidden"); return; }
      var cc = (el.getAttribute("data-country") || "").toUpperCase();
      var match = cc && set.indexOf(cc) >= 0;
      el.classList.toggle("country-hidden", !match);
      if (!match) hidden++;
    });
    return hidden;
  }
  // Thread-view chip: shows the remembered filter as an on/off toggle (the
  // selection is kept either way, so it can be switched back on) and, while on,
  // hides comments from authors outside the chosen countries.
  function threadFilterChip() {
    if (!forumFilterSelected() || projectIsSale(CUR_MSG_PROJECT)) return null;   // on a machine for sale the country is the machine's: hide nobody's question
    var hid = applyThreadCountryFilter();
    var note = (FORUM_FILTER_ON && FORUM_FILTER.countries.length && hid) ? " · " + tn("{n} hidden", hid) : "";
    var chip = el('<div class="thread-filter' + (FORUM_FILTER_ON ? " on" : " off") + '">' +
      '<button class="tf-edit" type="button" title="' + esc(t("Edit filter")) + '">' + ic("filter") +
      '<span class="tf-lbl">' + esc(forumFilterLabel(FORUM_FILTER)) + esc(note) + "</span></button>" +
      '<button class="tf-toggle" type="button">' + esc(FORUM_FILTER_ON ? t("Filter on") : t("Filter off")) + "</button></div>");
    chip.querySelector(".tf-edit").addEventListener("click", function () { openFilterPopup(chip, refreshThreadChip); });
    chip.querySelector(".tf-toggle").addEventListener("click", function () {
      FORUM_FILTER_ON = !FORUM_FILTER_ON; saveForumFilter(); refreshThreadChip();
    });
    THREAD_CHIP = chip;
    return chip;
  }
  var THREAD_CHIP = null;   // the live thread-view filter chip (for in-place refresh)
  function refreshThreadChip() {
    var old = THREAD_CHIP;   // capture BEFORE threadFilterChip() reassigns THREAD_CHIP
    if (!old || !old.parentNode) return;
    var fresh = threadFilterChip();   // this sets THREAD_CHIP = fresh
    if (fresh) { old.replaceWith(fresh); }
    else { old.remove(); THREAD_CHIP = null; }
  }
  // The filter popup (involvement + countries + on/off + clear + saved filters),
  // shared by the forum-list Filter button and the thread-view chip. onApply runs
  // after every change: the list re-pages, the thread re-hides non-matching comments.
  function openFilterPopup(anchor, onApply) {
    onApply = onApply || function () {};
    var pop = el('<div class="filter-pop"></div>');
    function applyAndReload() { FORUM_FILTER_ON = forumFilterSelected(); saveForumFilter(); paintOnoff(); onApply(); }
    function setView(v) { FORUM_FILTER.view = (FORUM_FILTER.view === v) ? "" : v; }
    function applySpec(sp) { sp = sp || {}; FORUM_FILTER = { view: sp.view || "", countries: Array.isArray(sp.countries) ? sp.countries.slice() : [] }; }
    // On/Off toggle — apply or suspend the current selection without clearing it.
    var topRow = el('<div class="fp-toprow"><span class="fp-toptitle">' + esc(t("Filter")) + '</span>' +
      '<button class="fp-onoff" type="button" role="switch"></button></div>');
    var onoffBtn = topRow.querySelector(".fp-onoff");
    function paintOnoff() {
      onoffBtn.textContent = FORUM_FILTER_ON ? t("On") : t("Off");
      onoffBtn.classList.toggle("on", FORUM_FILTER_ON);
      onoffBtn.setAttribute("aria-checked", FORUM_FILTER_ON ? "true" : "false");
      onoffBtn.disabled = !forumFilterSelected();
    }
    paintOnoff();
    onoffBtn.addEventListener("click", function () {
      if (!forumFilterSelected()) return;
      FORUM_FILTER_ON = !FORUM_FILTER_ON; saveForumFilter(); paintOnoff(); onApply();
    });
    pop.appendChild(topRow);
    // involvement
    var VIEWS = [["popular", t("Popular"), "fire"], ["posted", t("I posted"), "pen-to-square"], ["commented", t("I commented"), "comment"], ["mentioned", t("I'm mentioned"), "at"]];
    var inv = el('<div class="fp-sec"><div class="fp-h">' + esc(t("Show")) + "</div></div>");
    VIEWS.forEach(function (v) {
      var b = el('<button class="fp-opt' + (FORUM_FILTER.view === v[0] ? " active" : "") + '" type="button">' + ic(v[2]) + esc(v[1]) + "</button>");
      b.addEventListener("click", function () {
        setView(v[0]);
        inv.querySelectorAll(".fp-opt").forEach(function (x) { x.classList.remove("active"); });
        if (FORUM_FILTER.view === v[0]) b.classList.add("active");
        applyAndReload();
      });
      inv.appendChild(b);
    });
    pop.appendChild(inv);
    // countries — search-as-you-type multiselect over window.countries {code:name}.
    var cWrap = el('<div class="fp-sec"><div class="fp-h">' + esc(t("Countries")) + '<div class="fp-ccsel"></div></div></div>');
    var selLbl = cWrap.querySelector(".fp-ccsel");
    var COUNTRIES = window.countries || {};
    function updateSelLbl() {
      selLbl.textContent = FORUM_FILTER.countries.length
        ? t("Countries") + ": " + FORUM_FILTER.countries.map(function (c) { return COUNTRIES[c] || c; }).join(", ")
        : "";
    }
    updateSelLbl();
    var search = el('<input class="input fp-search" type="text" placeholder="' + esc(t("Search countries…")) + '">');
    var clist = el('<div class="fp-countries"></div>');
    cWrap.appendChild(search); cWrap.appendChild(clist);
    function renderCountries(q) {
      clear(clist);
      q = (q || "").trim().toLowerCase();
      var codes = Object.keys(COUNTRIES).sort(function (a, b) { return COUNTRIES[a].localeCompare(COUNTRIES[b]); });
      var shown = 0;
      codes.forEach(function (code) {
        var name = COUNTRIES[code], checked = FORUM_FILTER.countries.indexOf(code) >= 0;
        if (q && name.toLowerCase().indexOf(q) < 0 && code.toLowerCase() !== q && !checked) return;
        if (!q && !checked && shown >= 300) return;
        shown++;
        var row = el('<label class="fp-country"><input type="checkbox"' + (checked ? " checked" : "") + "><span>" + esc(name) + "</span></label>");
        row.querySelector("input").addEventListener("change", function (e) {
          if (e.target.checked) { if (FORUM_FILTER.countries.indexOf(code) < 0) FORUM_FILTER.countries.push(code); }
          else { FORUM_FILTER.countries = FORUM_FILTER.countries.filter(function (x) { return x !== code; }); }
          updateSelLbl();
          applyAndReload();
        });
        clist.appendChild(row);
      });
    }
    renderCountries("");
    search.addEventListener("input", function () { renderCountries(search.value); });
    pop.appendChild(cWrap);
    // clear
    var actions = el('<div class="fp-actions"></div>');
    var clearB = el('<button class="btn small subtle" type="button">' + ic("xmark") + " " + esc(t("Clear filter")) + "</button>");
    clearB.addEventListener("click", function () { applySpec({}); closePopover(); applyAndReload(); });
    actions.appendChild(clearB);
    pop.appendChild(actions);
    // saved filters (logged-in members only)
    if (ME) {
      var saved = el('<div class="fp-sec fp-saved"><div class="fp-h">' + esc(t("Saved filters")) + "</div></div>");
      var savedList = el('<div class="fp-saved-list"></div>');
      saved.appendChild(savedList);
      function loadSaved() {
        api("filters_list").then(function (d) {
          clear(savedList);
          (d.filters || []).forEach(function (f) {
            var row = el('<div class="fp-saved-row"><button class="fp-saved-name" type="button">' + esc(f.name) + '</button><button class="fp-saved-del" type="button" title="' + esc(t("Delete")) + '">' + ic("trash-can") + "</button></div>");
            row.querySelector(".fp-saved-name").addEventListener("click", function () {
              var sp = {}; try { sp = JSON.parse(f.spec); } catch (e) {}
              applySpec(sp); closePopover(); applyAndReload();
            });
            row.querySelector(".fp-saved-del").addEventListener("click", function () {
              api("filter_delete", { id: f.id }, "POST").then(loadSaved).catch(showError);
            });
            savedList.appendChild(row);
          });
        }).catch(function () {});
      }
      loadSaved();
      var saveRow = el('<div class="fp-save"><input class="input fp-save-name" type="text" placeholder="' + esc(t("Name this filter…")) + '"><button class="btn small primary" type="button">' + esc(t("Save")) + "</button></div>");
      saveRow.querySelector("button").addEventListener("click", function () {
        var nm = saveRow.querySelector("input").value.trim();
        if (!nm) return;
        if (!forumFilterSelected()) { toast(t("Choose a filter first.")); return; }
        api("filter_save", { name: nm, spec: JSON.stringify({ view: FORUM_FILTER.view, countries: FORUM_FILTER.countries.slice() }) }, "POST")
          .then(function () { saveRow.querySelector("input").value = ""; loadSaved(); }).catch(showError);
      });
      saved.appendChild(saveRow);
      pop.appendChild(saved);
    }
    openPopover(anchor, pop);
  }
  // keyboard nav across a thread list: ordered ids + which project they came from
  var NAV = { ids: [], project: null };
  var CUR_MSG_ID = null, CUR_MSG_PROJECT = null;   // set while viewing a message
  var PROJECTS = [];
  var BOOST_EMOJI = ["👍","🎉","❤️","😄","🙏","🔥","👀","🚀","💯","😮"];

  var app = document.getElementById("app");
  var crumbs = document.getElementById("crumbs");

  // ---- tiny helpers ------------------------------------------------------
  // a live message list (Chat, DMs) is "at the bottom" within 80px of it: new lines then
  // keep the reader at the bottom; further up, they stay where they are reading.
  // One rule for both (Jeff's SPA-improvements.md).
  function nearBottom(sc) { return sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80; }
  function el(html) { var t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; }
  // Font Awesome 7 duotone icon.  ic("coffee") -> '<i class="fad fa-coffee"></i>'.
  // Pass extra classes (e.g. a size or color modifier) as the 2nd arg.
  function ic(name, extra) { return '<i class="fad fa-' + name + (extra ? " " + extra : "") + '"></i>'; }
  function esc(s) { return (s == null ? "" : String(s)).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; })
    // keep NUMERIC character references intact so emoji stored as &#N; render (subjects, names,
    // category labels, etc.).  Tcl 8.6 can't emit raw 4-byte emoji, so they live as &#N; in the DB.
    // Numeric refs only — never named entities or tags — so this stays XSS-safe.
    .replace(/&amp;(#(?:\d+|[xX][0-9a-fA-F]+);)/g, "&$1"); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function getCookie(k) {
    var m = document.cookie.match("(?:^|; )" + k.replace(/([.$?*|{}()\[\]\\\/\+^])/g, "\\$1") + "=([^;]*)");
    return m ? decodeURIComponent(m[1]) : null;
  }
  function setCookie(k, v, days) {
    var exp = new Date(Date.now() + (days || 365) * 864e5).toUTCString();
    document.cookie = k + "=" + encodeURIComponent(v) + "; expires=" + exp + "; path=/; samesite=lax";
  }

  // #12: theme = "light" | "dark" | "system" (default). "system" stores no
  // data-theme so the CSS prefers-color-scheme media query takes over. Persisted
  // in a cookie (read pre-paint by index.adp) and mirrored to server prefs.
  function curTheme() { var v = getCookie("dcamp_theme"); return (v === "dark" || v === "light") ? v : "system"; }
  function applyTheme(v) {
    if (v === "dark" || v === "light") document.documentElement.setAttribute("data-theme", v);
    else document.documentElement.removeAttribute("data-theme");
  }
  function setTheme(v) {
    if (v !== "dark" && v !== "light") v = "system";
    applyTheme(v);
    try { refreshMachineIcons(); } catch (e) {}   // swap thumbnails to match the new theme
    try { relegibilize(); } catch (e) {}          // re-check author text colours for the new theme
    if (v === "system") { setCookie("dcamp_theme", "", -1); prefPush("dcamp_theme", ""); }
    else { setCookie("dcamp_theme", v, 365); prefPush("dcamp_theme", v); }
  }
  // In "system" mode the OS can flip light/dark with no setTheme() call — the CSS
  // vars change but author colours must be re-checked too. Re-run the guard then.
  try {
    if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
      if (curTheme() === "system") { try { relegibilize(); } catch (e) {} try { refreshMachineIcons(); } catch (e) {} }
    });
  } catch (e) {}

  // ---- server-synced UI prefs --------------------------------------------
  // Each pref keeps a LOCAL mirror (a cookie, or a localStorage entry for the
  // bigger ones) that applies synchronously before first paint -- so there is
  // never a flash.  MySQL (dcamp_ui_prefs) is the cross-device source of truth:
  // prefPush() writes the server, fire-and-forget, whenever the local mirror
  // changes; reconcilePrefs() runs ONCE at boot from the bootstrap payload and
  // copies any server value that differs into the local mirror.  Because
  // reconcile runs BEFORE the first route()/render and before the sidebar
  // mounts, every page-specific pref is read fresh from the corrected mirror on
  // its first render -- so the only value we actively re-apply here is the one
  // already written to the DOM at parse time (the --maxw column width).  An
  // empty value clears the pref (server deletes the row).
  function prefPush(key, value) {
    try {
      api("ui_prefs_save", { name: key, value: value == null ? "" : String(value) }, "POST")
        .catch(function () {});   // best-effort: the local mirror already holds it
    } catch (e) {}
  }
  function reconcilePrefs(server) {
    if (!server) return;
    // --maxw is the one pref already painted to the DOM (at parse time), so it's
    // the only one we actively re-apply -- and only when the server genuinely
    // disagrees with the cookie we painted from (a real column-width change).
    if ("dcamp_maxw" in server && String(server.dcamp_maxw) !== String(getCookie("dcamp_maxw") || "")) {
      if (server.dcamp_maxw) setCookie("dcamp_maxw", server.dcamp_maxw, 365); else setCookie("dcamp_maxw", "", -1);
      var mw = parseInt(server.dcamp_maxw, 10);
      if (mw > 0) document.documentElement.style.setProperty("--maxw", mw + "px");
      else document.documentElement.style.removeProperty("--maxw");
    }
    // Cookie-mirrored prefs read lazily by a later render (sidebar width on
    // mount, summary folds when a summary renders, last DM on #/pings): the
    // mirror update alone is enough -- the first read after boot sees it.
    ["dcamp_sidebar_w", "dcamp_dm_listw", "dcamp_sum_collapsed", "dcamp_last_dm", "dcamp_vid_hidden"].forEach(function (k) {
      if (!(k in server)) return;
      if (String(server[k]) === String(getCookie(k) || "")) return;
      if (server[k] == null || server[k] === "") setCookie(k, "", -1); else setCookie(k, server[k], 365);
    });
    // #12: theme — adopt the server's choice if it differs from our cookie, and
    // re-apply data-theme live (index.adp painted from the cookie pre-boot).
    if ("dcamp_theme" in server) {
      var st = (server.dcamp_theme === "dark" || server.dcamp_theme === "light") ? server.dcamp_theme : "system";
      if (st !== curTheme()) {
        if (st === "system") setCookie("dcamp_theme", "", -1); else setCookie("dcamp_theme", st, 365);
        applyTheme(st);
      }
    }
    // Pinned sidebar: the server stores only {open,desc} (never the cached
    // summary HTML).  Adopt the server's pin identity, but KEEP the local cached
    // `data` when it's for the same pinned summary so we don't force a needless
    // re-fetch on the device that generated it.
    if ("dcamp_sidebar" in server) {
      try {
        if (!server.dcamp_sidebar) {
          localStorage.removeItem("dcamp_sidebar");
        } else {
          var srv = JSON.parse(server.dcamp_sidebar);
          if (srv && srv.open && srv.desc) {
            var loc = sbState();
            var same = loc && loc.desc && JSON.stringify(loc.desc) === JSON.stringify(srv.desc);
            if (!same) localStorage.setItem("dcamp_sidebar", JSON.stringify({ open: true, desc: srv.desc }));
          }
        }
      } catch (e) {}
    }
  }

  // ---- resizable central column (gutter) --------------------------------
  // The width is shared across every page via the --maxw CSS var + a cookie, so
  // a thread you widen stays wide on the forum list too.  Apply the saved width
  // immediately (before first paint) to avoid a flash at the default width.
  (function () {
    var w = parseInt(getCookie("dcamp_maxw"), 10);
    if (w > 0) document.documentElement.style.setProperty("--maxw", w + "px");
  })();
  // Add the drag handle to the right edge of #app; dragging it resizes the
  // column symmetrically (the column is centered, so both gutters change).
  function attachGutterResize() {
    var app = document.getElementById("app");
    if (!app || app.querySelector(":scope > .gutter-handle")) return;
    app.classList.add("resizable");
    var h = el('<div class="gutter-handle" title="Drag to resize the column width"></div>');
    app.appendChild(h);
    var dragging = false;
    function setW(px) {
      px = Math.max(720, Math.min(window.innerWidth - 40, px));
      document.documentElement.style.setProperty("--maxw", px + "px");
    }
    h.addEventListener("pointerdown", function (e) {
      e.preventDefault(); dragging = true; h.classList.add("drag");
      try { h.setPointerCapture(e.pointerId); } catch (x) {}
    });
    h.addEventListener("pointermove", function (e) {
      if (dragging) setW(2 * (e.clientX - window.innerWidth / 2));
    });
    function end(e) {
      if (!dragging) return; dragging = false; h.classList.remove("drag");
      try { h.releasePointerCapture(e.pointerId); } catch (x) {}
      var w = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--maxw"), 10);
      if (w > 0) { setCookie("dcamp_maxw", w, 365); prefPush("dcamp_maxw", w); }
    }
    h.addEventListener("pointerup", end);
    h.addEventListener("pointercancel", end);
    h.addEventListener("dblclick", function () {   // double-click = reset to default
      document.documentElement.style.removeProperty("--maxw"); setCookie("dcamp_maxw", "", -1); prefPush("dcamp_maxw", "");
    });
  }

  // ---- resizable DM conversation list -----------------------------------
  // The vertical divider between the conversation list (.ping-list) and the
  // active thread (.ping-main). Dragging sets --dm-listw on the layout; the
  // width is mirrored to a cookie and pushed to MySQL so it sticks per-person
  // across devices.  Double-click resets to the 300px default.
  function attachPingResize(layout) {
    var handle = layout.querySelector(".ping-resizer");
    var listEl = layout.querySelector(".ping-list");
    if (!handle || !listEl) return;
    var dragging = false;
    function setW(px) {
      px = Math.max(180, Math.min(560, px));
      layout.style.setProperty("--dm-listw", px + "px");
    }
    handle.addEventListener("pointerdown", function (e) {
      e.preventDefault(); dragging = true; handle.classList.add("drag");
      try { handle.setPointerCapture(e.pointerId); } catch (x) {}
    });
    handle.addEventListener("pointermove", function (e) {
      if (dragging) setW(e.clientX - listEl.getBoundingClientRect().left);
    });
    function end(e) {
      if (!dragging) return; dragging = false; handle.classList.remove("drag");
      try { handle.releasePointerCapture(e.pointerId); } catch (x) {}
      var w = parseInt(layout.style.getPropertyValue("--dm-listw"), 10);
      if (w > 0) { setCookie("dcamp_dm_listw", w, 365); prefPush("dcamp_dm_listw", w); }
    }
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    handle.addEventListener("dblclick", function () {   // reset to the 300px default
      layout.style.removeProperty("--dm-listw"); setCookie("dcamp_dm_listw", "", -1); prefPush("dcamp_dm_listw", "");
    });
  }

  // Absolute API base from the ORIGIN (which never contains user:pass@), so fetch()
  // works even when the page was opened via http://user:pass@host/… — relative URLs
  // would inherit those credentials and fetch() refuses to build a Request from them.
  // Pinned to the fixed mount (NOT derived from location.pathname) because the app
  // now runs at clean deep paths like /dcamp/programmers/foo, where a relative
  // "api.adp" would resolve to the wrong place.  The api endpoint stays at /support/.
  var API = location.origin + "/support/dcamp/api.adp";

  function api(action, params, method) {
    var url = API + "?action=" + encodeURIComponent(action);
    var opts = { method: method || "GET", credentials: "same-origin" };
    if (params) {
      var body = new URLSearchParams();
      body.set("action", action);
      Object.keys(params).forEach(function (k) { body.set(k, params[k] == null ? "" : params[k]); });
      if ((method || "GET") === "GET") { url = API + "?" + body.toString(); }
      else { opts.body = body; opts.headers = { "Content-Type": "application/x-www-form-urlencoded" }; }
    }
    return fetch(url, opts).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok === false) {
        var e = new Error(j.error || t("request failed"));
        if (j.code) e.code = j.code;       // e.g. "bc_link_required"
        if (j.peak) { e.peak = 1; e.ends_in = j.ends_in; }   // DeepSeek peak-price hours: admin bulk paused
        if (j.schema_error) { e.schema_error = 1; e.me_id = j.me_id; e.is_admin = j.is_admin; }  // db schema out of date
        throw e;
      }
      return j;
    });
  }

  // Beta gate: posting forum/chat content requires a linked Basecamp account so
  // each post can be mirrored to Basecamp as its author.  Returns true when the
  // viewer may post; otherwise pops a prompt to link and returns false (callers
  // bail).  Also used as a backstop when the server returns code "bc_link_required".
  // Kick off the Basecamp OAuth link, remembering the SPA route the user is on
  // so the callback's "Return to the forum" button brings them back here.
  function bcLinkStart(onErr) {
    return api("bc_link_start", { return_to: "#" + CUR_TOKEN }, "POST")
      .then(function (r) { if (r.url) location.href = r.url; })
      .catch(onErr || showError);
  }
  // Linking Basecamp is no longer required to post (2026-09-01): an owner can post
  // whether or not they've linked. Unlinked members' messages/comments are mirrored
  // to Basecamp under the shared "dcamp" account (server side). Kept as a no-op so
  // existing composer callers need no change.
  function bcRequireLink() { return true; }
  // catch-handler for the gated composers: re-prompt on the server backstop, else show the error
  function postCatch(e) { if (e && e.code === "bc_link_required") { bcRequireLink(); return; } showError(e); }
  // Discreet notice under a composer's submit button. Linking is optional now:
  // when linked, posts mirror to Basecamp as you; when not, they mirror as the
  // shared "dcamp" account — with an optional offer to link and post under your
  // own name. Never blocks. Appends to `parent`.
  // Important banner above every view while the viewer's Basecamp login has
  // expired (server bootstrap bc_link_expired): pings, bookmarks and posting under
  // their own name all depend on it.  "Not now" hides it for this browser session.
  function paintBcExpiredBanner() {
    var b = document.getElementById("bc-expired-banner");
    if (!b) return;
    var dismissed = false;
    try { dismissed = sessionStorage.getItem("dcamp_bc_expired_dismissed") === "1"; } catch (e) {}
    if (!BC_EXPIRED || dismissed) { b.classList.add("hidden"); clear(b); return; }
    clear(b);
    var noAccess = (BC_LINK_ERROR === "no_access");
    b.appendChild(el('<div class="bcx-title">' + ic("triangle-exclamation") + " " + esc(noAccess
      ? t("Your linked Basecamp account can\u2019t open Decent\u2019s Basecamp")
      : t("Your Basecamp login has expired")) + "</div>"));
    b.appendChild(el('<div class="bcx-body">' + esc(noAccess
      ? t("The Basecamp account you linked isn\u2019t a member of Decent\u2019s Basecamp, so dcamp can\u2019t bring in your pings and bookmarks, and your posts are sent to Basecamp as \u201cdcamp\u201d. Link again with the Basecamp account you use for Decent. If Basecamp signs you straight back in to the wrong account, sign out of Basecamp first.")
      : t("dcamp can no longer bring in your Basecamp pings and bookmarks, and your posts are sent to Basecamp as \u201cdcamp\u201d instead of under your name. Renew your login to fix this \u2014 it only takes a moment.")) + "</div>"));
    var act = el('<div class="bcx-act"></div>');
    var renew = el('<button class="btn bcx-renew">' + ic("link") + " " + esc(noAccess ? t("Link again") : t("Renew Basecamp login")) + "</button>");
    renew.addEventListener("click", function () {
      renew.disabled = true;
      bcLinkStart(function (e) { renew.disabled = false; showError(e); });
    });
    var later = el('<button class="btn subtle small bcx-later">' + esc(t("Not now")) + "</button>");
    later.addEventListener("click", function () {
      try { sessionStorage.setItem("dcamp_bc_expired_dismissed", "1"); } catch (e) {}
      b.classList.add("hidden");
    });
    act.appendChild(renew); act.appendChild(later);
    b.appendChild(act);
    b.classList.remove("hidden");
  }
  function bcWarn(parent) {
    if (BC_LINKED) {
      parent.appendChild(el('<div class="bc-note">' + esc(t("What you write will be cross-posted to Basecamp.")) + "</div>"));
      return;
    }
    var w = el('<div class="bc-note">' +
      esc(t("Your posts are shared to the Decent Basecamp.")) + " " +
      '<a href="#" class="bc-warn-link">' + esc(t("Link your Basecamp account to post under your own name")) + "</a></div>");
    w.querySelector(".bc-warn-link").addEventListener("click", function (e) {
      e.preventDefault();
      bcLinkStart();
    });
    parent.appendChild(w);
  }
  var CHAT_RESIZE = null;      // active window-resize handler for the chat view (deduped on re-entry)
  var LAST_SUMMARY = null;     // {sig, html} of the last shown Summaries result, so it survives back/forward

  // ---- composer drafts: never lose an in-progress message -----------------
  // Persist whatever is being typed in any composer to localStorage (falling
  // back to a cookie), keyed by composer context, and recall it when you come
  // back to that same context.  Cleared only when the message is actually sent.
  var DRAFTS_LS = (function () { try { localStorage.setItem("dcamp_dt", "1"); localStorage.removeItem("dcamp_dt"); return true; } catch (e) { return false; } })();
  function draftGet(key) {
    try {
      if (DRAFTS_LS) return localStorage.getItem(key);
      var mm = document.cookie.match(new RegExp("(?:^|; )" + key + "=([^;]*)"));
      return mm ? decodeURIComponent(mm[1]) : null;
    } catch (e) { return null; }
  }
  function draftSet(key, val) {
    try {
      if (DRAFTS_LS) { localStorage.setItem(key, val); return; }
      document.cookie = key + "=" + encodeURIComponent(val) + "; path=/; max-age=2592000; samesite=lax";
    } catch (e) {}
  }
  function draftClear(key) {
    try {
      if (DRAFTS_LS) { localStorage.removeItem(key); return; }
      document.cookie = key + "=; path=/; max-age=0";
    } catch (e) {}
  }
  function draftLoad(key) { var s = draftGet(key); if (!s) return null; try { return JSON.parse(s); } catch (e) { return null; } }
  // Save (debounced) as the editor — and any companion field via the returned
  // schedule() — changes; stores {subject?, body}.  An empty draft is cleared so
  // we never recall a blank.  cancel() stops a pending save (call it on send so
  // a late timer can't resurrect a draft we just cleared).
  function draftWire(editor, key, snapshot) {
    var timer = null;
    function save() {
      var d = snapshot();
      var has = (d.body && stripHtml(d.body).trim()) || (d.subject && d.subject.trim());
      if (has) draftSet(key, JSON.stringify(d)); else draftClear(key);
    }
    function schedule() { if (timer) clearTimeout(timer); timer = setTimeout(save, 400); }
    function cancel() { if (timer) { clearTimeout(timer); timer = null; } }
    editor.trix.addEventListener("trix-change", schedule);
    return { schedule: schedule, cancel: cancel };
  }

  function toast(msg, kind) {
    var pre = kind === "warn" ? ic("triangle-exclamation") + " " : "";
    var t = el('<div class="toast' + (kind ? " toast-" + kind : "") + '">' + pre + esc(msg) + '</div>');
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add("show"); });
    setTimeout(function () { t.classList.remove("show"); setTimeout(function () { t.remove(); }, 250); }, 2200);
  }

  // translate a templated string and substitute the count: tn("{n} days ago", 3)
  // -> "il y a 3 jours" / "vor 3 Tagen" / "قبل 3 يوم" (the {n} placeholder is kept
  // by the translator, so the number lands wherever the language puts it).
  function tn(s, n) { return t(s).replace(/\{n\}/g, n); }
  // two-placeholder variant, e.g. tn2("{done} of {total} translated", 3, 27)
  function tn2(s, a, b) { return t(s).replace(/\{done\}/g, a).replace(/\{total\}/g, b); }
  // #17/F1: general named-placeholder interpolation. Translate the WHOLE phrase as
  // one key with {name} slots, then substitute — so word order stays correct per
  // language instead of concatenating fragments. e.g. ti("past {days} days", {days:7}).
  // Values are inserted verbatim (numbers or already-escaped text); an unknown
  // placeholder is left untouched so a typo is visible rather than silently blank.
  function ti(s, vars) {
    return t(s).replace(/\{(\w+)\}/g, function (m, k) {
      return (vars && Object.prototype.hasOwnProperty.call(vars, k)) ? vars[k] : m;
    });
  }
  // seconds -> short human duration: "12s", "1m 05s", "3m"
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + "s";
    var m = Math.floor(sec / 60), s = sec % 60;
    return s ? m + "m " + (s < 10 ? "0" + s : s) + "s" : m + "m";
  }
  // dcamp language code -> BCP-47 locale for Intl date formatting.  Most match,
  // but dcamp uses "kr" for Korean (BCP-47 is "ko"); zh-hans/zh-hant want the
  // capitalized script subtag.  Without this, toLocaleDateString(undefined,…)
  // followed the *browser* locale, so dates stayed English for a Korean viewer.
  function dateLocale() {
    var M = { kr: "ko", "zh-hans": "zh-Hans", "zh-hant": "zh-Hant" };
    return M[LANG] || LANG || undefined;
  }
  function ago(epoch) {
    var s = Math.floor(Date.now() / 1000) - Number(epoch), n;
    if (s < 60) return t("just now");
    if (s < 3600) { n = Math.floor(s / 60);   return tn(n === 1 ? "{n} minute ago" : "{n} minutes ago", n); }
    if (s < 86400) { n = Math.floor(s / 3600); return tn(n === 1 ? "{n} hour ago" : "{n} hours ago", n); }
    if (s < 604800) { n = Math.floor(s / 86400); return tn(n === 1 ? "{n} day ago" : "{n} days ago", n); }
    var d = new Date(epoch * 1000);
    return d.toLocaleDateString(dateLocale(), { month: "short", day: "numeric", year: "numeric" });
  }

  // Route one of our own hosted raster images through the on-demand resizer
  // (/support/dcamp/img -> width-capped .avif, cached; falls back to the original
  // if the server can't encode). Leaves foreign URLs and non-raster files alone.
  function dcScale(url, w) {
    if (!url || url.indexOf("/support/") !== 0) return url;
    if (!/^\/support\/(dcamp\/(attachments|avatars)|commons\/photos)\//.test(url)) return url;
    if (!/\.(jpe?g|png|webp|bmp|heic|heif)$/i.test(url.split("?")[0])) return url;
    return "/support/dcamp/img?src=" + encodeURIComponent(url) + "&w=" + w;
  }
  // Inline onerror handler: if the resized variant can't be fetched (e.g. the
  // resizer route isn't registered yet — it's startup-only — or a transient 5xx),
  // fall back to the full original so images never break.
  var IMG_FALLBACK = "this.onerror=null;var f=this.getAttribute('data-full');if(f)this.src=f";
  // Retry our own pictures that still fail after that fallback (the server was
  // restarting, or the network dropped): try again after 4 s, 15 s and 45 s, and at
  // once when the browser comes back online.  Without this a page opened during a
  // deploy keeps blank pictures until it is reloaded.  A resized variant that still
  // has its original to fall back to is left to its own onerror first.
  var IMG_RETRY_DELAYS = [4000, 15000, 45000];
  function imgRetryURL(src, n) {
    var u = src.replace(/([?&])dcr=\d+(&|$)/, function (m, a, b) { return b ? a : ""; });
    return u + (u.indexOf("?") >= 0 ? "&" : "?") + "dcr=" + n;
  }
  function imgRetryNow(img) {
    if (!img.isConnected || (img.complete && img.naturalWidth > 0)) return;
    var n = (img._dcRetry || 0);
    img.src = imgRetryURL(img.getAttribute("src") || img.src, n);
  }
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (!img || img.tagName !== "IMG") return;
    var src = img.getAttribute("src") || "";
    if (src.indexOf("/support/dcamp/") !== 0) return;          // only our own files
    if (src.indexOf("/support/dcamp/img?") === 0 && img.getAttribute("data-full")) return;  // its fallback runs first
    var n = img._dcRetry || 0;
    if (n >= IMG_RETRY_DELAYS.length) return;                    // give up: it's really missing
    img._dcRetry = n + 1;
    clearTimeout(img._dcRetryT);
    img._dcRetryT = setTimeout(function () { imgRetryNow(img); }, IMG_RETRY_DELAYS[n]);
  }, true);
  document.addEventListener("load", function (e) {
    var img = e.target;
    if (!img || img.tagName !== "IMG" || !img._dcRetry) return;
    var th = img.closest(".row-thumb.broken");                  // a list thumbnail marked broken
    if (th) th.classList.remove("broken");
  }, true);
  window.addEventListener("online", function () {
    Array.prototype.forEach.call(document.querySelectorAll("img"), function (img) {
      if (img._dcRetry && !(img.complete && img.naturalWidth > 0)) { clearTimeout(img._dcRetryT); imgRetryNow(img); }
    });
  });
  // Rewrite inline post images to a display-sized .avif, keeping the full original
  // in data-full so the lightbox + download link still serve the original.
  function scaleImgs(root) {
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll("figure.dc-att img, figure.attachment img"), function (img) {
      var src = img.getAttribute("src");
      var scaled = dcScale(src, 1200);
      if (scaled !== src) {
        img.setAttribute("data-full", src);
        img.setAttribute("src", scaled);
        img.onerror = function () { this.onerror = null; this.src = src; };
      }
    });
  }
  // Parse an rgb()/rgba()/#hex colour string -> [r,g,b] (0..255), or null.
  function parseRGB(c) {
    if (!c) return null;
    var m = c.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    if (m) return [+m[1], +m[2], +m[3]];
    m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) { var h = m[1]; if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
      return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)]; }
    return null;
  }
  // ---- legibility guard --------------------------------------------------
  // Make author-picked text colours legible against whatever background they
  // actually land on, in EITHER theme. Someone composing in light mode may hard-
  // pick a near-black that vanishes on the dark theme (and vice-versa), or a
  // saturated colour that clashes with a chat bubble. We measure the WCAG contrast
  // of each coloured run against its REAL background and, when it's too low, either
  // clear the colour (so the text follows the theme --ink, which adapts) or — if the
  // author also set a background — force black/white, whichever reads. Legibility
  // beats fidelity to the author's exact colour. The original colour is stashed in
  // data-dc-oc so the decision is re-made from scratch on every pass (e.g. when the
  // theme toggles, a colour that read in light mode is re-checked for dark mode).
  var MIN_CONTRAST = 4.5;   // WCAG AA for normal text
  function relLum(rgb) {
    var a = rgb.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  function contrast(x, y) {
    var L1 = relLum(x), L2 = relLum(y);
    if (L1 < L2) { var s = L1; L1 = L2; L2 = s; }
    return (L1 + 0.05) / (L2 + 0.05);
  }
  function bgStr(n) {
    if (n.isConnected && window.getComputedStyle) return getComputedStyle(n).backgroundColor;
    return (n.style && n.style.backgroundColor) || "";
  }
  // the solid background actually behind an element: first opaque bg walking up
  // (when attached), else an inline background on the subtree, else the theme --bg.
  function effectiveBg(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var s = bgStr(n); if (!s) continue;
      var rgb = parseRGB(s); if (!rgb) continue;                    // 'transparent' -> null
      var nums = s.match(/[\d.]+/g);                                // rgb() -> 3, rgba() -> 4
      var alpha = (nums && nums.length >= 4) ? parseFloat(nums[3]) : 1;
      if (alpha > 0.5) return rgb;                                  // opaque enough to be the background
    }
    var v = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
    return parseRGB(v) || (darkNow() ? [22, 19, 15] : [253, 249, 243]);
  }
  function inkColor() {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    return parseRGB(v) || (darkNow() ? [235, 230, 222] : [30, 26, 20]);
  }
  // A near-black / near-white BACKGROUND is a page theme carried over by a paste
  // (text copied from a dark- or light-mode page), never a deliberate highlight:
  // Basecamp strips it, and the native app ignores it (Inline.isIllegibleExtreme).
  function isThemeExtreme(rgb) {
    return (rgb[0] < 40 && rgb[1] < 40 && rgb[2] < 40) || (rgb[0] > 220 && rgb[1] > 220 && rgb[2] > 220);
  }
  function fixInlineColors(root) {
    if (!root) return;
    var els = root.querySelectorAll('[style*="color"], font[color]');
    if (!els.length) return;
    var ink = inkColor();
    Array.prototype.forEach.call(els, function (el) {
      // drop a pasted theme background first, so the text-colour check below
      // measures against OUR background (and then fixes the pasted text colour too)
      var ib = el.style && el.style.backgroundColor, ibr = ib && parseRGB(ib);
      if (ibr && isThemeExtreme(ibr)) el.style.backgroundColor = "";
      // original author colour — stash once so every re-pass decides from scratch
      var orig = el.getAttribute("data-dc-oc");
      if (orig === null) {
        orig = (el.style && el.style.color) ? el.style.color : (el.getAttribute("color") || "");
        if (!orig) return;                                          // background-color-only span
        el.setAttribute("data-dc-oc", orig);
        if (el.tagName === "FONT" && el.hasAttribute("color")) el.removeAttribute("color");  // let inline style win
      }
      var oc = parseRGB(orig); if (!oc) return;
      var bg = effectiveBg(el);
      if (contrast(oc, bg) >= MIN_CONTRAST) { el.style.color = orig; return; }   // author colour reads fine here
      // Too low. Prefer inheriting the theme ink (adapts to future theme flips)
      // when it reads; else force whichever of black/white reads on this bg.
      if (contrast(ink, bg) >= MIN_CONTRAST) { el.style.color = ""; return; }
      el.style.color = (contrast([245, 245, 245], bg) >= contrast([17, 17, 17], bg)) ? "#f5f5f5" : "#111111";
    });
  }
  // every rendered content region — where posted text lives (NOT the composer).
  var CONTENT_SEL = ".content,.bubble,.dm-body,.chat-line,.summary-box,.del-body,.dc-trix";
  // re-evaluate every rendered content region (call after the theme toggles)
  function relegibilize() {
    Array.prototype.forEach.call(document.querySelectorAll(CONTENT_SEL), fixInlineColors);
  }
  // Central net: guard the legibility of any content region that gets rendered or
  // whose body is swapped (translation, edit) — so EVERY render path is covered
  // without a per-site call, and future ones automatically. We watch childList
  // only and act on inline style/attrs (never childList), so it can't re-trigger
  // itself. The live composer (trix-editor / contenteditable) is deliberately
  // excluded — the author should see their own picked colour while typing; the
  // guard only applies to text once it's rendered for readers.
  (function installLegibilityGuard() {
    if (!window.MutationObserver) return;
    var pending = null, dirty = [];
    function flush() {
      pending = null; var rs = dirty; dirty = [];
      rs.forEach(function (r) { if (r && r.isConnected) { try { fixInlineColors(r); } catch (e) {} } });
    }
    function mark(r) {
      if (!r || dirty.indexOf(r) >= 0) return;
      if (r.closest && r.closest("trix-editor,[contenteditable=true]")) return;   // never the composer
      dirty.push(r);
      if (!pending) pending = (window.requestAnimationFrame || function (f) { return setTimeout(f, 0); })(flush);
    }
    function scan(node) {
      if (!node || node.nodeType !== 1) return;
      if (node.matches && node.matches(CONTENT_SEL)) mark(node);
      if (node.querySelectorAll) Array.prototype.forEach.call(node.querySelectorAll(CONTENT_SEL), mark);
    }
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        for (var j = 0; j < m.addedNodes.length; j++) scan(m.addedNodes[j]);
        // innerHTML swapped into an existing region (target is/inside a .content)
        var t = m.target;
        if (t && t.nodeType === 1 && t.closest) { var c = t.closest(CONTENT_SEL); if (c) mark(c); }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  })();
  function avatar(person, cls) {
    if (person && person.avatar_img) {
      var av = person.avatar_img, sc = dcScale(av, 200);
      var extra = (sc !== av) ? ' data-full="' + esc(av) + '" onerror="' + IMG_FALLBACK + '"' : '';
      return '<span class="avatar ' + (cls || "") + '"><img src="' + esc(sc) + '"' + extra + ' alt="" loading="lazy"></span>';
    }
    return '<span class="avatar ' + (cls || "") + '" style="background:' + esc(person.avatar_color || "#888") + '">' +
      esc(person.initials || "?") + '</span>';
  }

  // A category's glyph is a Font Awesome 7 duotone icon NAME (e.g. "bullhorn"),
  // rendered via ic(); a legacy/custom value may still be an emoji, so fall back.
  function catGlyph(val) {
    if (!val) return "";
    return /^[a-z][a-z0-9-]+$/.test(val) ? ic(val) : '<span class="emo">' + esc(val) + "</span>";
  }
  function catPill(emoji, name) {
    if (!name) return "";
    return '<span class="pill">' + (emoji ? catGlyph(emoji) + " " : "") + esc(t(name)) + "</span>";
  }

  // Is this project the Problems board? (matched by its canonical name, as on the server)
  function isProblemsProject(projId) {
    var p = (PROJECTS || []).filter(function (x) { return String(x.id) === String(projId); })[0];
    return !!(p && p.name === "Problems");
  }
  function statusTokenFor(name) { return name === "Solved" ? "solved" : name === "Closed" ? "notaproblem" : "unsolved"; }
  // Inline 3-way status control for a Problems thread (author + admins only).
  // Repaints in place on success and keeps the message object in sync.
  function problemStatusControl(m) {
    var OPTS = [["unsolved", t("Unsolved"), "circle-dot"], ["solved", t("Solved"), "circle-check"], ["notaproblem", t("Closed"), "circle-xmark"]];
    var wrap = el('<span class="seg-filter status-set" title="' + esc(t("Set status")) + '"></span>');
    OPTS.forEach(function (pair) {
      var b = el('<button class="seg-btn' + (pair[0] === statusTokenFor(m.category_name) ? " active" : "") + '">' + ic(pair[2]) + esc(pair[1]) + "</button>");
      b.addEventListener("click", function () {
        if (pair[0] === statusTokenFor(m.category_name)) return;
        b.disabled = true;
        api("message_set_status", { id: m.id, status: pair[0] }, "POST").then(function (r) {
          m.category_id = r.category_id; m.category_name = r.category_name; m.category_emoji = r.category_emoji;
          wrap.querySelectorAll(".seg-btn").forEach(function (x) { x.classList.remove("active"); });
          b.classList.add("active"); b.disabled = false;
          toast(t("Status updated"));
        }).catch(function (e) { b.disabled = false; showError(e); });
      });
      wrap.appendChild(b);
    });
    return wrap;
  }

  // a tiny thumbnail of the person's espresso machine (falls back to a mug icon)
  // FB-12: is the UI currently dark? (explicit data-theme, else OS for "system")
  function darkNow() {
    var th = document.documentElement.getAttribute("data-theme");
    if (th === "dark") return true;
    if (th === "light") return false;
    return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }
  // FB-12: dark-mode darkening of the white-background machine thumbnails is done
  // CLIENT-SIDE (see darkenMachineIcons) — no server image processing (an on-demand
  // .adp deadlocked NaviServer's conn threads) and no pre-generated files/maps, so
  // new machine models just work. machineIco always emits the plain source thumbnail.
  function machineIco(person) {
    if (!person || !person.machine_sku) return ic("mug-hot", "machine-ico");
    // inline onerror runs in global scope, so el()/ic() (module-private) aren't
    // reachable — emit the mug-icon markup literally instead of calling them
    return '<img class="machine-ico" data-sku="' + esc(person.machine_sku) +
      '" src="/img/small/' + encodeURIComponent(person.machine_sku) + '_220x142.avif" alt="" ' +
      (darkNow() ? 'onload="window.dcDarkenIco&&window.dcDarkenIco(this)" ' : '') +
      'onerror="this.outerHTML=&#39;&lt;i class=&quot;fad fa-mug-hot machine-ico&quot;&gt;&lt;/i&gt;&#39;">';
  }
  // Client-side dark thumbnail: floodfill the connected white background (from the
  // four corners, so a white machine in the centre survives) with the dark panel
  // colour, on a canvas, and swap the image to the result. Cached per SKU. Robust
  // for any model, zero server work.  Same-origin images -> canvas isn't tainted.
  var DARK_ICO_CACHE = {};
  function darkenIco(img) {
    try {
      // Already darkened: stop here. Setting img.src fires "load" again (Safari 27.2
      // does so even for the same src), which re-runs this via the inline onload, so
      // this check must come BEFORE the cache swap or it loops forever at 100% CPU.
      if (img.src.indexOf("data:") === 0) return;
      if (!darkNow()) return;                                     // only darken in dark mode
      var sku = img.getAttribute("data-sku"); if (!sku) return;
      if (DARK_ICO_CACHE[sku]) { img.src = DARK_ICO_CACHE[sku]; return; }
      var W = img.naturalWidth || 220, H = img.naturalHeight || 142;
      if (!W || !H) return;
      var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      var ctx = cv.getContext("2d"); ctx.drawImage(img, 0, 0, W, H);
      var id = ctx.getImageData(0, 0, W, H), d = id.data, DR = 33, DG = 29, DB = 24, FZ = 226;
      var seen = new Uint8Array(W * H), st = [0, W - 1, (H - 1) * W, H * W - 1];
      while (st.length) {
        var p = st.pop(); if (seen[p]) continue; seen[p] = 1;
        var i = p * 4;
        if (d[i] < FZ || d[i + 1] < FZ || d[i + 2] < FZ) continue;   // not background-white
        d[i] = DR; d[i + 1] = DG; d[i + 2] = DB;
        var x = p % W, y = (p / W) | 0;
        if (x > 0) st.push(p - 1); if (x < W - 1) st.push(p + 1);
        if (y > 0) st.push(p - W); if (y < H - 1) st.push(p + W);
      }
      ctx.putImageData(id, 0, 0);
      var url = cv.toDataURL("image/png");
      DARK_ICO_CACHE[sku] = url; img.src = url;
    } catch (e) {}
  }
  window.dcDarkenIco = darkenIco;   // reachable from the inline onload (global scope)
  // swap already-rendered machine thumbnails when the theme changes (no re-render)
  function refreshMachineIcons() {
    var dark = darkNow();
    Array.prototype.forEach.call(document.querySelectorAll("img.machine-ico[data-sku]"), function (img) {
      var sku = img.getAttribute("data-sku");
      if (dark) {
        if (img.complete && img.naturalWidth) darkenIco(img);
        else img.addEventListener("load", function () { darkenIco(img); }, { once: true });
      } else {
        img.src = "/img/small/" + encodeURIComponent(sku) + "_220x142.avif";   // restore the light source
      }
    });
  }
  // badges next to a person: DECENT (staff) + the espresso machine they own + since
  function ownerBadge(person) {
    if (!person) return "";
    var s = "";
    // Mark anything written by the currently logged-in member, so you can always
    // tell which posts/comments are "you" (helps when your name matches others').
    if (ME && person.id && String(person.id) === String(ME.id)) s += ' <span class="me-badge" title="' + esc(t("This is you — the logged-in member")) + '">' + esc(t("me")) + '</span>';
    if (person.is_decent == 1) s += ' <span class="decent-badge" title="' + esc(t("Decent Espresso staff")) + '">DECENT</span>';
    var since = person.since > 0 ? (" " + t("since") + " " + person.since) : "";
    if (person.machine) s += ' <span class="owner-badge" title="' + esc(t("Owns a Decent espresso machine")) + '">' + machineIco(person) + " " + esc(person.machine) + since + "</span>";
    else if (person.is_member == 1) s += ' <span class="owner-badge" title="' + esc(t("Owns a Decent espresso machine")) + '">' + ic("mug-hot") + " " + esc(t("owner")) + since + "</span>";
    return s;
  }

  // Blog/Docs topics frame the site's calculators (iframe.dc-frame, from
  // /embed_fragment.adp); the framed page posts its height so the frame fits it.
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.dcFrame !== 1 || !(d.height > 0)) return;
    if (e.origin !== location.origin && !/^https:\/\/([a-z-]+\.)?decentespresso\.com$/.test(e.origin)) return;
    Array.prototype.forEach.call(document.querySelectorAll("iframe.dc-frame"), function (f) {
      if (f.contentWindow === e.source) f.style.height = Math.min(Math.ceil(d.height), 5000) + "px";
    });
  });

  // ---- YouTube embedding (landscape + portrait/Shorts aware) -------------
  function ytInfo(url) {
    if (!url) return null;
    var m;
    if ((m = url.match(/youtube\.com\/shorts\/([\w-]{6,})/))) return { id: m[1], portrait: true };
    if ((m = url.match(/youtube\.com\/watch\?[^"'\s]*\bv=([\w-]{6,})/))) return { id: m[1], portrait: false };
    if ((m = url.match(/youtu\.be\/([\w-]{6,})/))) return { id: m[1], portrait: false };
    if ((m = url.match(/youtube\.com\/embed\/([\w-]{6,})/))) return { id: m[1], portrait: false };
    // The Basecamp importer stores a YouTube video as a link to its POSTER FRAME
    // (<a class="dc-embed" href="https://i.ytimg.com/vi/<id>/hqdefault.jpg">▶ video),
    // so clicking it opened a still image instead of the video.  The id is right
    // there in the thumbnail path — recognise it and the normal embed path takes
    // over, turning every imported video into a real player.
    if ((m = url.match(/i\.ytimg\.com\/vi\/([\w-]{6,})\//))) return { id: m[1], portrait: false };
    return null;
  }
  function ytEmbedHtml(info) {
    return '<div class="yt-embed' + (info.portrait ? " portrait" : "") + '"><iframe src="https://www.youtube.com/embed/' +
      info.id + '" allowfullscreen allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" loading="lazy" frameborder="0"></iframe></div>';
  }
  var VIDEO_RE = /\.(mp4|mov|webm|m4v)$/i;
  // replace YouTube links (incl. imported dc-embed) + bare-text URLs with players,
  // and turn attached video-file links (e.g. dc-file *.mov) into inline <video>
  // Basecamp @mentions import as
  //   <bc-attachment content-type=…/mention><figure>
  //     <img …avatar… data-avatar-for-person-id=… width=20 height=20>
  //     <figcaption>Name</figcaption></figure></bc-attachment>
  // <figure>/<figcaption> are block-level, so when this sits inside a <p> the
  // HTML parser force-closes the <p> at the <figure> start tag (a <figure> start
  // tag implies </p>) and reparents the figure as a block sibling — the avatar
  // lands on its own line with a break before and after.  CSS can't fix a mangled
  // tree, so rewrite each mention to an inline <span> pill BEFORE it is parsed.
  function bcInlineMentions(html) {
    if (!html || html.indexOf("basecamp.mention") < 0) return html;
    return html.replace(/<bc-attachment\b[^>]*content-type="application\/vnd\.basecamp\.mention"[^>]*>[\s\S]*?<\/bc-attachment>/gi, function (block) {
      var im = block.match(/<img\b[^>]*>/i);   // the rendered avatar (the one in content="…" is entity-escaped, so not matched)
      var src = "", pid = "";
      if (im) {
        var ms = im[0].match(/\ssrc="([^"]*)"/i); if (ms) src = ms[1];
        var mp = im[0].match(/data-avatar-for-person-id="([^"]*)"/i); if (mp) pid = mp[1];
      }
      var fc = block.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
      var name = fc ? fc[1].replace(/<[^>]*>/g, "").trim() : "";   // already entity-escaped text; keep as-is
      var ava = src ? '<img class="avatar" data-avatar-for-person-id="' + esc(pid) + '" src="' + esc(src) + '" alt="" loading="lazy">' : "";
      if (!ava && !name) return "";
      return '<span class="bc-mention">' + ava + name + "</span>";
    });
  }

  // Trim what usually ends a sentence, not an address: trailing . , ; : ! ? ' and a
  // closing ) ] } with no opening partner inside the URL (keeps Wikipedia_(x) links).
  function bareUrlTrim(u) {
    for (;;) {
      var c = u.charAt(u.length - 1);
      if (/[.,;:!?'*]/.test(c)) { u = u.slice(0, -1); continue; }
      var pair = { ")": "(", "]": "[", "}": "{" }[c];
      if (pair && u.split(c).length > u.split(pair).length) { u = u.slice(0, -1); continue; }
      return u;
    }
  }

  function embedYouTube(html) {
    if (!html) return html;
    html = bcInlineMentions(html);   // inline Basecamp @mentions first (avoids <figure>-in-<p> block breaks)
    var hasVideo = /\.(mp4|mov|webm|m4v)/i.test(html);
    // "i.ytimg.com" does NOT contain "youtu", so this early-out used to skip every
    // imported video body before anything could look at it.
    // ...nor a body whose TEXT (outside tags) holds a web address: that gets linked below.
    // (Tags stripped first, or every body with any <a href>/<img src> would be re-parsed.)
    var bareUrl = html.indexOf("://") >= 0 && html.replace(/<[^>]*>/g, "").indexOf("://") >= 0;
    if (html.indexOf("youtu") < 0 && html.indexOf("ytimg") < 0 && !hasVideo && !bareUrl) return html;
    var doc = new DOMParser().parseFromString("<div id='r'>" + html + "</div>", "text/html");
    var root = doc.getElementById("r");
    Array.prototype.forEach.call(root.querySelectorAll("a[href]"), function (a) {
      var href = a.getAttribute("href") || "";
      var info = ytInfo(href);
      if (info) {
        // portrait can't be read from a watch/youtu.be/ytimg id, so the server bakes
        // data-portrait="1" onto offloaded/imported portrait videos (dcamp_yt_embed_html)
        // → render the player 9:16 instead of pillar-boxing it inside a 16:9 frame.
        if (a.getAttribute("data-portrait") === "1") info.portrait = true;
        // A TITLED YouTube link → embed the player.  A link whose visible text
        // is still the raw URL (the same as the href) → leave it a plain link
        // ("link text == url → show the url, not YouTube").  Imported / YouTube-
        // offloaded posts carry an explicit marker → always embed.
        var marked = a.classList.contains("dc-embed") || a.classList.contains("dc-youtube") || a.hasAttribute("data-yt");
        var txt = (a.textContent || "").trim();
        var rawUrl = /^https?:\/\/\S+$/i.test(txt) || txt === href || txt === href.replace(/\/+$/, "");
        if (marked || !rawUrl) { var d = doc.createElement("div"); d.innerHTML = ytEmbedHtml(info); if (d.firstChild) a.replaceWith(d.firstChild); }
        return;
      }
      if (VIDEO_RE.test(href.split("?")[0].split("#")[0])) {
        var wrap = doc.createElement("div"); wrap.className = "dc-video";
        var v = doc.createElement("video"); v.controls = true; v.preload = "metadata"; v.setAttribute("playsinline", "");
        v.src = href; wrap.appendChild(v); a.replaceWith(wrap);
      }
    });
    // imported Basecamp posts embed YouTube as a raw <figure><iframe width=600 …> —
    // swap those for the responsive .yt-embed so they fit the container (chat/thread)
    Array.prototype.forEach.call(root.querySelectorAll("iframe[src]"), function (f) {
      // skip players we built above (or in an earlier pass): re-wrapping one would
      // nest a 16:9 .yt-embed inside a portrait one (an /embed/ URL can't say it's
      // portrait), so a Shorts video played in the top third of its 9:16 box
      if (f.closest(".yt-embed")) return;
      var info = ytInfo(f.getAttribute("src") || "");
      if (!info) return;
      var d = doc.createElement("div"); d.innerHTML = ytEmbedHtml(info);
      var target = (f.parentElement && f.parentElement.tagName === "FIGURE") ? f.parentElement : f;
      if (d.firstChild) target.replaceWith(d.firstChild);
    });
    var walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var texts = [], n;
    while ((n = walker.nextNode())) texts.push(n);
    // Bare web addresses in text become plain clickable links (to-do 10484069480: they
    // used to stay text unless they were YouTube).  A bare YouTube URL is its own link
    // text (text == url) → a plain link too, NOT the player, per the rule above.
    var re = /https?:\/\/[^\s<>"]+/g;
    texts.forEach(function (t) {
      if (!t.nodeValue || t.nodeValue.indexOf("://") < 0) return;
      if (t.parentElement && t.parentElement.closest("a,pre,code,textarea,script,style")) return;
      re.lastIndex = 0; if (!re.test(t.nodeValue)) return;
      re.lastIndex = 0;
      var frag = doc.createDocumentFragment(), last = 0, mm, s = t.nodeValue;
      while ((mm = re.exec(s))) {
        var u = bareUrlTrim(mm[0]);
        if (!/^https?:\/\/[^\/?#.]+\.[^\/?#]/i.test(u) && !/^https?:\/\/localhost\b/i.test(u)) continue;   // "https://" alone, no host
        frag.appendChild(doc.createTextNode(s.slice(last, mm.index)));
        var au = doc.createElement("a"); au.setAttribute("href", u); au.textContent = u;
        frag.appendChild(au);
        last = mm.index + u.length;
      }
      frag.appendChild(doc.createTextNode(s.slice(last)));
      t.replaceWith(frag);
    });
    return root.innerHTML;
  }

  // render a boost's content: a FontAwesome icon ("fa:name") -> <i>, else emoji/text
  function boostGlyph(content) {
    if (typeof content === "string" && content.indexOf("fa:") === 0) {
      return '<i class="fa-duotone fa-' + content.slice(3).replace(/[^a-z0-9-]/g, "") + '"></i>';
    }
    return esc(content);
  }
  // text boost = has letters/digits but is NOT a fa: icon (icons aren't shrunk)
  function isTextBoost(s) { return /[A-Za-z0-9]/.test(s || "") && String(s).indexOf("fa:") !== 0; }
  // A reaction shows its emoji once per person who left it (two hearts = ❤️❤️), not a
  // count (John, 2026-12-10). Past BOOST_RUN_MAX the rest is "+N", so a much-loved post
  // doesn't fill a line. A text reaction shows once, with "×N" when several left it.
  var BOOST_RUN_MAX = 8;
  function boostRun(content, count) {
    count = Math.max(1, +count || 1);
    if (isTextBoost(content)) return boostGlyph(content) + (count > 1 ? ' <span class="n">×' + count + "</span>" : "");
    var shown = Math.min(count, BOOST_RUN_MAX), g = boostGlyph(content), out = "";
    for (var i = 0; i < shown; i++) out += '<span class="g">' + g + "</span>";
    return out + (count > shown ? ' <span class="n">+' + (count - shown) + "</span>" : "");
  }
  function boostsHtml(boosts, ptype, pid, hideAdd) {
    var list = (boosts && boosts.list) || [];
    var mine = (boosts && boosts.mine) || "";
    // show the viewer's own reaction first (stable sort keeps the rest in count order)
    if (mine) list = list.slice().sort(function (a, b) { return (b.content === mine ? 1 : 0) - (a.content === mine ? 1 : 0); });
    var html = '<div class="boosts" data-ptype="' + ptype + '" data-pid="' + pid + '"' + (hideAdd ? ' data-hideadd="1"' : "") + ">";
    list.forEach(function (b) {
      var isMine = b.content === mine;
      // hover popup: who left this reaction (avatar + name)
      var who = "";
      if (b.people && b.people.length) {
        who = '<span class="boost-who">' + b.people.map(function (p) {
          return '<span class="bw-row">' + avatar(p, "sm") + '<span class="bw-name">' + esc(p.name) + "</span></span>";
        }).join("") + "</span>";
      }
      // screen readers hear "👍, 3, yours" once, not the run of emoji and the who-popup
      // (Jeff's SPA-improvements.md)
      var aria = b.content + ", " + b.count + (isMine ? ", " + t("yours") : "");
      html += '<button class="boost' + (isMine ? " mine" : "") + (isTextBoost(b.content) ? " text" : "") +
        '" data-emoji="' + esc(b.content) + '" aria-label="' + esc(aria) + '" aria-pressed="' + (isMine ? "true" : "false") + '">' +
        boostRun(b.content, b.count) +
        (isMine ? '<span class="trash" aria-hidden="true">' + ic("trash-can") + '</span>' : "") + who + "</button>";
    });
    // hide the + once the viewer has boosted, or when the host shows its own + (hideAdd)
    if (!mine && !hideAdd) html += '<button class="boost add" data-add="1" title="' + esc(t("Add a boost or note")) + '" aria-label="' + esc(t("Add a boost or note")) + '">😊&#8202;+</button>';
    html += "</div>";
    return html;
  }

  // ---- rich text editor (Trix — Basecamp's own editor) -------------------
  var HR_CT = "application/vnd.trix.horizontal-rule";
  var TABLE_CT = "application/vnd.dcamp.table";   // pasted tables (Trix has no table model)
  var UPLOADS = 0;          // in-flight attachment uploads (blocks Post/Send)
  var TRIX_SEQ = 0;

  // Trix's document model has no <table>, so a pasted table would be flattened
  // to tab-separated text.  Instead we keep the table's HTML and insert it as a
  // Trix content-attachment (an opaque block, like the <hr> button).  Rebuild a
  // clean table from the clipboard HTML: keep only table-structure + harmless
  // inline tags, drop every attribute except cell colspan/rowspan and safe
  // <a href>.  The server sanitiser (dcamp_sanitize_html) re-scrubs it on save.
  function sanitizeTableHtml(html) {
    var doc;
    try { doc = new DOMParser().parseFromString(html || "", "text/html"); } catch (e) { return ""; }
    var tables = doc.body && doc.body.querySelectorAll("table");
    if (!tables || !tables.length) return "";
    var DROP = "script,style,link,meta,base,noscript,template,object,embed,iframe,svg,math," +
               "form,input,textarea,select,button,frame,frameset,applet,marquee,title,video,audio,source,track,img";
    var out = "";
    Array.prototype.forEach.call(tables, function (tbl) {
      Array.prototype.forEach.call(tbl.querySelectorAll(DROP), function (n) { n.remove(); });
      var all = [tbl].concat(Array.prototype.slice.call(tbl.querySelectorAll("*")));
      all.forEach(function (n) {
        Array.prototype.slice.call(n.attributes).forEach(function (a) {
          var nm = a.name.toLowerCase(), val = (a.value || "").trim(), keep = false;
          if ((nm === "colspan" || nm === "rowspan") && (n.tagName === "TD" || n.tagName === "TH") && /^\d+$/.test(val)) keep = true;
          else if (nm === "href" && n.tagName === "A" && /^(https?:|mailto:|#|\/)/i.test(val)) keep = true;
          if (!keep) n.removeAttribute(a.name);
        });
      });
      out += tbl.outerHTML;
    });
    return out;
  }

  // same {getHTML, focusEditor} contract the call sites already use
  function richEditor(placeholder, initialHtml) {
    var wrap = el('<div class="trix-wrap"></div>');
    var input = el('<input type="hidden">');
    input.id = "trix-" + (++TRIX_SEQ);
    var ed = document.createElement("trix-editor");
    ed.setAttribute("input", input.id);
    ed.classList.add("dc-trix");
    if (placeholder) ed.setAttribute("placeholder", placeholder);
    // native browser spell-check: live red squiggles + right-click corrections
    ed.setAttribute("spellcheck", "true");
    ed.setAttribute("autocorrect", "on");
    ed.setAttribute("lang", "en");
    wrap.appendChild(input); wrap.appendChild(ed);
    function load() {
      try { ed.editor.loadHTML(initialHtml || ""); } catch (e) {}
      // re-assert spellcheck in case Trix reset it on the contenteditable host
      try { ed.setAttribute("spellcheck", "true"); ed.spellcheck = true; } catch (e) {}
    }
    if (ed.editor) load(); else ed.addEventListener("trix-initialize", load, { once: true });
    wrap.getHTML = function () { return (input.value || "").trim(); };
    wrap.focusEditor = function () { try { ed.focus(); } catch (e) {} };
    wrap.trix = ed;
    wrap.insertQuote = function (text, aid, aname, src) {   // used by "Quote and reply"
      try {
        ed.focus();
        if (!ed.editor) return;
        // Always append at the very end of the composer.
        var len = ed.editor.getDocument().getLength();
        ed.editor.setSelectedRange([len, len]);
        // If the composer already has text, start the quote on its own line.
        if ((input.value || "").trim()) ed.editor.insertLineBreak();
        // #7: attribution = @author (→ profile) + "wrote:" linked back to the
        // original message/comment, so a quote always points to its source.
        var attrib = "";
        if (aid && aname) {
          var wrote = src ? ('<a href="' + esc(src) + '">' + esc(t("wrote")) + ":</a>") : (esc(t("wrote")) + ":");
          attrib = '<a href="#/p/' + aid + '">@' + esc(aname) + "</a> " + wrote + "<br>";
        }
        ed.editor.insertHTML(attrib + "<blockquote>" + esc(text).replace(/\n+/g, "<br>") + "</blockquote>");
        // Break out of the quote: first line break adds a soft newline inside the
        // blockquote, the second makes Trix end the quote and drop the cursor onto a
        // fresh normal line below it (its breakFormattedBlock path).
        ed.editor.insertLineBreak();
        ed.editor.insertLineBreak();
      } catch (e) {}
    };
    setTimeout(function () { if (wrap.isConnected) modEmit("composer", { el: wrap, editor: wrap.trix || null }); }, 0);
    return wrap;
  }

  // ---- @mention autocomplete (attached to each Trix editor) -------------
  function attachMentions(ed) {
    if (ed.dcMention) return; ed.dcMention = 1;
    var box = null, items = [], sel = 0, trigAt = -1, tmr = null;
    function close() { if (box) { box.remove(); box = null; } items = []; }
    function detect() {
      if (!ed.editor) return null;
      var caret = ed.editor.getSelectedRange()[1];
      var before = ed.editor.getDocument().toString().slice(0, caret);
      var m = before.match(/(?:^|\s)@([\w.\-]*)$/);
      return m ? { q: m[1], caret: caret } : null;
    }
    function caretRect() {
      var s = window.getSelection();
      if (!s.rangeCount) return null;
      return s.getRangeAt(0).getClientRects()[0] || s.getRangeAt(0).getBoundingClientRect();
    }
    // the meta line under the name.  Admins see member #, real name, email and
    // most-recent shipping city/country; everyone else sees only the location
    // the person chose to share.  All fields are optional.  ("About Me" is not
    // here -- it renders inline right after the name.)
    function mentionMeta(it) {
      var loc = [it.city, it.country].filter(Boolean).join(", ");
      var meta = [];
      if (it.is_admin_view) {
        if (it.member_no) meta.push("#" + esc(String(it.member_no)));
        if (it.real_name && it.real_name !== it.name) meta.push(esc(it.real_name));
        if (it.email) meta.push(esc(it.email));
      }
      if (loc) meta.push(esc(loc));
      return meta.length ? '<div class="mn-meta">' + meta.join(" · ") + "</div>" : "";
    }
    function render() {
      if (!box) { box = el('<div class="mention-pop"></div>'); document.body.appendChild(box); }
      clear(box);
      if (sel >= items.length) sel = items.length - 1; if (sel < 0) sel = 0;
      items.forEach(function (it, i) {
        var nameLine = '<span class="mn">' + esc(it.name) + "</span>" +
          (it.about ? '<span class="mn-about">' + esc(it.about) + "</span>" : "");
        var row = el('<div class="mention-row' + (i === sel ? " sel" : "") + '">' + avatar(it, "sm") +
          '<div class="mn-wrap"><div class="mn-line">' + nameLine + "</div>" + mentionMeta(it) + "</div></div>");
        row.addEventListener("mousedown", function (e) { e.preventDefault(); choose(i); });
        // Mouse and keyboard share one selection: moving into a row makes it the
        // sole highlight, so hover can't light up a second row alongside the
        // keyboard-selected one.
        row.addEventListener("mousemove", function () { if (sel !== i) { sel = i; render(); } });
        box.appendChild(row);
      });
      var r = caretRect();
      if (r) { box.style.left = (r.left + window.scrollX) + "px"; box.style.top = (r.bottom + window.scrollY + 4) + "px"; }
    }
    function update() {
      var info = detect();
      if (!info || info.q.length < 1) { close(); return; }
      trigAt = info.caret - info.q.length - 1;
      clearTimeout(tmr);
      tmr = setTimeout(function () {
        api("mention_search", { q: info.q }).then(function (d) {
          items = (d.people || []).slice(0, 8);
          if (items.length) render(); else close();
        }).catch(close);
      }, 110);
    }
    function choose(i) {
      var it = items[i]; if (!it) return;
      var caret = ed.editor.getSelectedRange()[1];
      ed.editor.setSelectedRange([trigAt, caret]);
      // insert as a real #/p/ link so it gets the same pill styling as saved
      // mentions (backend autolink leaves existing anchors untouched).  Then
      // deactivate the link so the trailing space + further typing isn't linked.
      ed.editor.insertHTML('<a href="#/p/' + it.id + '">@' + esc(it.name) + "</a>");
      try { ed.editor.deactivateAttribute("href"); } catch (e) {}
      ed.editor.insertString(" ");
      close();
    }
    ed.addEventListener("trix-change", update);
    ed.addEventListener("keydown", function (e) {
      if (!box) return;
      if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % items.length; render(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; render(); }
      else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(sel); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    }, true);
    ed.addEventListener("blur", function () { setTimeout(close, 150); });
  }

  // ---- markdown -> HTML (for pasting a whole markdown block) ------------
  function looksLikeMarkdown(s) {
    return /(\*\*|__|~~|`|\[[^\]\n]+\]\([^)\s]+\))/.test(s) ||
      /^\s{0,3}(#{1,3}\s|[-*]\s|\d+\.\s|>\s|```)/m.test(s);
  }
  // inline spans — input is ALREADY html-escaped, so markers survive but text is safe
  function mdInline(s) {
    s = s.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
    s = s.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    s = s.replace(/(^|[^_\w])_([^_\n]+)_/g, "$1<em>$2</em>");
    s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
    return s;
  }
  function mdToHtml(text) {
    var lines = String(text).replace(/\r\n?/g, "\n").split("\n");
    var out = [], i = 0, m;
    function flushList(re, strip, tag) {
      var b = [];
      while (i < lines.length && re.test(lines[i])) { b.push("<li>" + mdInline(esc(lines[i].replace(strip, ""))) + "</li>"); i++; }
      out.push("<" + tag + ">" + b.join("") + "</" + tag + ">");
    }
    while (i < lines.length) {
      var line = lines[i];
      if (/^```/.test(line)) {                                   // fenced code
        var c = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) { c.push(esc(lines[i])); i++; }
        i++; out.push("<pre>" + c.join("\n") + "</pre>"); continue;
      }
      if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { out.push("<h1>" + mdInline(esc(m[2])) + "</h1>"); i++; continue; }
      if (/^>\s?/.test(line)) {
        var q = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) { q.push(mdInline(esc(lines[i].replace(/^>\s?/, "")))); i++; }
        out.push("<blockquote>" + q.join("<br>") + "</blockquote>"); continue;
      }
      if (/^[-*]\s+/.test(line)) { flushList(/^[-*]\s+/, /^[-*]\s+/, "ul"); continue; }
      if (/^\d+\.\s+/.test(line)) { flushList(/^\d+\.\s+/, /^\d+\.\s+/, "ol"); continue; }
      if (/^\s*$/.test(line)) { i++; continue; }                 // blank
      var p = [];                                                // paragraph
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,3}\s|>\s?|[-*]\s|\d+\.\s|```)/.test(lines[i])) {
        p.push(mdInline(esc(lines[i]))); i++;
      }
      out.push("<div>" + p.join("<br>") + "</div>");
    }
    return out.join("");
  }

  // ---- paste a bare URL -> auto-link to the referenced page's <title> ----
  // A plain-text paste of a single http(s) URL is turned into a link whose
  // visible text is the target page's title.  Trix has already inserted the
  // raw URL by the time trix-paste fires, so we (1) link it to itself at once
  // (clickable even if no title comes back) and (2) ask the server for the
  // title — browsers can't read a cross-origin page's <title> — then swap the
  // visible text in once it lands, locating the URL by its text so the edit is
  // safe across the async gap.
  function isBareUrl(s) {
    return /^https?:\/\/\S+$/i.test(s) && !/\s/.test(s) && s.length <= 2000;
  }
  function fetchUrlTitle(url) {
    var fd = new FormData();
    fd.append("action", "url_title");
    fd.append("url", url);
    return fetch(API, { method: "POST", credentials: "same-origin", body: fd })
      .then(function (r) { return r.json(); })
      .then(function (j) { return (j && j.ok && j.title) ? String(j.title) : ""; })
      .catch(function () { return ""; });
  }
  // Replace the current on-screen instance of `url` (the plain text Trix just
  // pasted, or the self-link from a previous swap) with an <a href=url>text</a>.
  // Locates the URL by its text in the document string so the edit is safe
  // across the async title-fetch gap.
  function dcSwapUrlText(ed, start, url, text) {
    var ed2 = ed.editor; if (!ed2) return false;
    var full, idx;
    try { full = ed2.getDocument().toString(); } catch (e) { return false; }
    idx = full.indexOf(url, Math.max(0, start - 2));
    if (idx < 0) return false;                         // user edited it away -> leave as-is
    ed.mdBusy = 1;
    try {
      ed2.setSelectedRange([idx, idx + url.length]);
      ed2.insertHTML('<a href="' + esc(url) + '">' + esc(text) + "</a>");
      var caret = idx + text.length;
      ed2.setSelectedRange([caret, caret]);
      try { ed2.deactivateAttribute("href"); } catch (e) {}
    } catch (e) { return false; } finally { ed.mdBusy = 0; }
    return true;
  }
  // A pasted bare URL — including a YouTube URL — is linked to the page title.
  // For YouTube, embedYouTube (read side) then turns a TITLED link into the
  // player; a link whose text is still the raw URL (no title came back) stays a
  // plain link, per the "link text == url → show the url, not the player" rule.
  // Trix's own link for a pasted pasteboard-URL is exactly <a href="X">X</a>;
  // return X for that, "" for any other rich paste.
  function urlFromLinkPaste(html) {
    var d = new DOMParser().parseFromString(html, "text/html").body;   // inert: no handlers run
    var l = d.firstChild;
    if (d.childNodes.length !== 1 || !l || l.nodeName !== "A") return "";
    var href = l.getAttribute("href") || "";
    return (isBareUrl(href) && l.textContent === href) ? href : "";
  }
  function autolinkPastedUrl(ed, start, url) {
    if (!dcSwapUrlText(ed, start, url, url)) return;   // link the URL to itself now
    fetchUrlTitle(url).then(function (title) {         // then upgrade to the page title
      if (title && title !== url) dcSwapUrlText(ed, start, url, title);
    });
  }

  // ---- markdown auto-format as you type ---------------------------------
  // Watches each Trix editor: when the user completes a markdown pattern, the
  // raw markdown is swapped for real rich-text formatting in place.
  //   block (line start, on the trailing space):  "# "→heading  "- "/"* "→bullet
  //     "1. "→numbered  "> "→quote
  //   inline (on the closing delimiter):  **b**/__b__→bold  *i*/_i_→italic
  //     ~~s~~→strike   and  [text](url)→link
  //   ``` on its own line → code block  (Trix has no inline `code`)
  function attachMarkdown(ed) {
    if (ed.dcMd) return; ed.dcMd = 1;
    var INLINE = [
      { re: /\*\*([^*\n]+)\*\*$/,        attr: "bold",   d: 2 },
      { re: /__([^_\n]+)__$/,            attr: "bold",   d: 2 },
      { re: /~~([^~\n]+)~~$/,            attr: "strike", d: 2 },
      { re: /(?:^|[^*\w])\*([^*\n]+)\*$/,   attr: "italic", d: 1, g: 1 },
      { re: /(?:^|[^_\w])_([^_\n]+)_$/,     attr: "italic", d: 1, g: 1 }
    ];
    function run() {
      var ed2 = ed.editor; if (!ed2 || ed.mdBusy) return;
      var r = ed2.getSelectedRange(); if (r[0] !== r[1]) return;   // collapsed caret only
      var caret = r[1];
      var before = ed2.getDocument().toString().slice(0, caret);
      // block-level — current line so far is just the marker + a space
      var line = before.slice(before.lastIndexOf("\n") + 1);
      // ``` on its own line → code block.  Trix has no inline code, so backticks
      // are otherwise left alone; skip when already in a code block so a closing
      // fence (or any backticks typed inside code) stays literal.
      if (line === "```" && !ed2.attributeIsActive("code")) {
        ed.mdBusy = 1;
        try { ed2.setSelectedRange([caret - 3, caret]); ed2.deleteInDirection("backward"); ed2.activateAttribute("code"); }
        finally { ed.mdBusy = 0; }
        return;
      }
      var blk = /^#{1,3}\s$/.test(line) ? "heading1"
        : /^[-*]\s$/.test(line) ? "bullet"
        : /^\d+\.\s$/.test(line) ? "number"
        : /^>\s$/.test(line) ? "quote" : null;
      if (blk) {
        var ls = caret - line.length;
        ed.mdBusy = 1;
        try { ed2.setSelectedRange([ls, caret]); ed2.deleteInDirection("backward"); ed2.activateAttribute(blk); }
        finally { ed.mdBusy = 0; }
        return;
      }
      // inline — closing delimiter just typed
      for (var i = 0; i < INLINE.length; i++) {
        var m = before.match(INLINE[i].re); if (!m) continue;
        var inner = INLINE[i].g ? m[INLINE[i].g] : m[1];
        var s = caret - (inner.length + 2 * INLINE[i].d);   // start of the opening delimiter
        var attr = INLINE[i].attr;
        ed.mdBusy = 1;
        try {
          ed2.setSelectedRange([s, caret]); ed2.insertString(inner);
          ed2.setSelectedRange([s, s + inner.length]); ed2.activateAttribute(attr);
          ed2.setSelectedRange([s + inner.length, s + inner.length]); ed2.deactivateAttribute(attr);
        } finally { ed.mdBusy = 0; }
        return;
      }
      // [text](url) link
      var lm = before.match(/\[([^\]\n]+)\]\(([^)\s]+)\)$/);
      if (lm) {
        var s2 = caret - lm[0].length;
        ed.mdBusy = 1;
        try {
          ed2.setSelectedRange([s2, caret]);
          ed2.insertHTML('<a href="' + esc(lm[2]) + '">' + esc(lm[1]) + "</a>");
          try { ed2.deactivateAttribute("href"); } catch (e) {}
        } finally { ed.mdBusy = 0; }
      }
    }
    ed.addEventListener("trix-change", run);

    // paste: if the clipboard is plain-text markdown, let Trix insert it, then
    // swap the inserted range for converted rich text.  (Rich/HTML clipboards —
    // copied from a web page or doc — are left to Trix's own paste handling.)
    var pasteStart = null;
    ed.addEventListener("paste", function () {
      try { pasteStart = ed.editor.getSelectedRange()[0]; } catch (e) { pasteStart = null; }
    }, true);
    ed.addEventListener("trix-paste", function (e) {
      var p = e.paste || {}, ed2 = ed.editor;
      var start = pasteStart; pasteStart = null;
      if (!ed2) return;
      // Rich paste containing a table: Trix just flattened it to tab-separated
      // text. Select that flattened range and swap it for a table content-attachment.
      if (p.html && /<table[\s>]/i.test(p.html)) {
        var tbl = sanitizeTableHtml(p.html);
        if (tbl) {
          try {
            var tend = ed2.getSelectedRange()[1];
            if (start != null && tend > start) ed2.setSelectedRange([start, tend]);
            ed2.insertAttachment(new Trix.Attachment({ content: tbl, contentType: TABLE_CT }));
            ed2.insertLineBreak();
          } catch (x) {}
          return;
        }
      }
      // A URL copied as a pasteboard URL (Safari address bar / Share → Copy) is
      // linked by Trix itself (<a href="X">X</a>), so it arrives as p.html —
      // still upgrade it to the page title like a plain bare-URL paste.
      if (p.html) {
        var lu = urlFromLinkPaste(p.html);
        if (lu) { autolinkPastedUrl(ed, start == null ? 0 : start, lu); return; }
      }
      if (p.html) {
        // Foreign rich paste can carry an inline background-color (highlight)
        // the user never chose; the bgColor parser would otherwise adopt it.
        // Strip the background over just the pasted range — user-applied
        // highlights come from the colour button, never through paste.
        if (start != null) {
          try {
            var hend = ed2.getSelectedRange()[1];
            if (hend > start) {
              ed2.setSelectedRange([start, hend]);
              ed2.deactivateAttribute("bgColor");
              ed2.setSelectedRange([hend, hend]);
            }
          } catch (x) {}
        }
        return;
      }
      if (start == null) return;                            // other rich paste → leave as-is
      var str = p.string || "";
      var bare = str.trim();
      if (isBareUrl(bare)) { autolinkPastedUrl(ed, start, bare); return; }   // bare URL (incl. YouTube) → link to page title
      if (!str || !looksLikeMarkdown(str)) return;
      var end = ed2.getSelectedRange()[1];
      if (end <= start) return;
      ed.mdBusy = 1;
      try { ed2.setSelectedRange([start, end]); ed2.insertHTML(mdToHtml(str)); }
      catch (x) {} finally { ed.mdBusy = 0; }
    });
  }

  // ---- "Quote and reply" floating button --------------------------------
  var COMMENT_EDITOR = null;     // the comment composer on the current message page
  var IS_TOUCH = false;
  try { IS_TOUCH = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch (e) {}

  // Push a plain-text quote into the current composer + focus it. Shared by both
  // the floating selection button and the per-block touch chip below.
  function commitQuote(ed, text, aid, aname, src) {
    if (!ed || !text) return;
    ed.insertQuote(text, aid, aname, src);
    var c = document.querySelector(".composer.flat") || document.querySelector(".chat-compose");
    if (c) c.scrollIntoView({ behavior: "smooth", block: "center" });
    // Re-assert focus after the (async) smooth scroll so the caret lands in the
    // composer, ready to type.
    ed.focusEditor();
    setTimeout(function () { ed.focusEditor(); }, 60);
  }

  // Quote a whole content block. On tablets, dragging out a precise text
  // selection is awkward and the OS selection callout covers our floating
  // button, so touch users get an explicit per-block chip that quotes the lot.
  function quoteBlock(contentEl) {
    var text = contentEl && (contentEl.innerText || contentEl.textContent || "").trim();
    if (!text) return;
    commitQuote(COMMENT_EDITOR, text,
      contentEl.getAttribute("data-aid") || "", contentEl.getAttribute("data-aname") || "",
      contentEl.getAttribute("data-src") || "");
  }

  // Add the touch-only "Quote & reply" chip to a reading-surface content block.
  // No-op on mouse devices (they have the floating selection button) and for
  // read-only visitors (no composer to quote into).
  function addQuoteChip(contentEl) {
    if (!IS_TOUCH || !contentEl || !CAN_POST) return;
    var chip = el('<button type="button" class="quote-chip">' + ic("quote-left") + ' ' + esc(t("Quote & reply")) + '</button>');
    chip.addEventListener("click", function (e) { e.preventDefault(); quoteBlock(contentEl); });
    // Sibling, not child: translateThread() rewrites the block's innerHTML, which
    // would wipe a nested chip. Living outside .content also means a post-translate
    // quote captures the translated text the reader actually sees.
    contentEl.insertAdjacentElement("afterend", chip);
  }

  function setupQuoteReply() {
    var btn = null, quoteText = "", quoteAid = "", quoteAname = "", quoteSrc = "";
    function hide() { if (btn) { btn.style.display = "none"; } }
    function doInsert() {
      var ed = COMMENT_EDITOR;
      // Drop the source-text highlight BEFORE we touch the editor. If we cleared
      // it afterwards it would wipe Trix's caret and leave the composer unfocused.
      window.getSelection().removeAllRanges();
      hide();
      commitQuote(ed, quoteText, quoteAid, quoteAname, quoteSrc);
    }
    function ensureBtn() {
      if (btn) return;
      btn = el('<button class="quote-btn">' + ic("quote-left") + ' ' + esc(t("Quote & reply")) + '</button>');
      document.body.appendChild(btn);
      // mousedown (desktop) and touchstart (tablet) both fire before the button
      // would steal the source selection; preventDefault preserves that selection
      // and, on touch, stops the tap falling through to the text underneath.
      btn.addEventListener("mousedown", function (e) { e.preventDefault(); doInsert(); });
      btn.addEventListener("touchstart", function (e) { e.preventDefault(); doInsert(); }, { passive: false });
    }
    // Decide whether the live selection is quotable and, if so, park the button
    // just above it (or below, when it hugs the viewport top — to clear the iOS
    // selection callout, which sits above the highlight).
    function showFor() {
      var s = window.getSelection();
      if (!s || s.isCollapsed || !s.toString().trim()) { hide(); return; }
      var n = s.anchorNode, e = n && (n.nodeType === 1 ? n : n.parentElement);
      var content = e && e.closest && e.closest(".msg-detail .content, .comment .content, .chat-line .content");
      if (!content || !COMMENT_EDITOR) { hide(); return; }
      quoteText = s.toString().trim();
      quoteAid = content.getAttribute("data-aid") || "";
      quoteAname = content.getAttribute("data-aname") || "";
      quoteSrc = content.getAttribute("data-src") || "";
      var r;
      try { r = s.getRangeAt(0).getBoundingClientRect(); } catch (x) { hide(); return; }
      if (!r || (!r.width && !r.height)) { hide(); return; }
      ensureBtn();
      btn.style.display = "";
      var bw = btn.offsetWidth || 150, bh = btn.offsetHeight || 34;
      var left = Math.min(Math.max(8, r.left), window.innerWidth - bw - 8);
      var top = r.top - bh - 8;
      if (top < 4) top = r.bottom + 8;
      btn.style.left = (left + window.scrollX) + "px";
      btn.style.top = (top + window.scrollY) + "px";
    }
    // Desktop finalises a selection on mouseup. Touch has no reliable mouseup, so
    // also listen to selectionchange (which DOES fire on touch), debounced so it
    // settles after the drag-handles stop moving rather than firing mid-drag.
    document.addEventListener("mouseup", function () { setTimeout(showFor, 10); });
    var scT = null;
    document.addEventListener("selectionchange", function () {
      if (scT) clearTimeout(scT);
      scT = setTimeout(showFor, IS_TOUCH ? 350 : 120);
    });
    document.addEventListener("scroll", hide, true);
  }

  // upload one file via multipart, resolve to {url, is_image, filename}.
  // Uses XHR (not fetch) so we can report real byte-level upload progress via
  // onProgress(pct) — fetch() can't observe upload progress.
  function uploadFile(file, onProgress) {
    return new Promise(function (resolve, reject) {
      var fd = new FormData();
      fd.append("action", "upload");
      fd.append("file", file);
      var xhr = new XMLHttpRequest();
      xhr.open("POST", API, true);
      xhr.withCredentials = true;                 // = credentials:"same-origin"
      xhr.upload.onprogress = function (e) {
        if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total * 100);
      };
      xhr.onload = function () {
        // NaviServer rejects an oversize upload with a 413 HTML page, not JSON,
        // so guard the status before trying to parse the body.
        if (xhr.status === 413) return reject(new Error("file is too large to upload"));
        try {
          var j = JSON.parse(xhr.responseText);
          if (j.ok === false) return reject(new Error(j.error || "upload failed"));
          resolve(j);
        } catch (err) { reject(new Error("upload failed (server error)")); }
      };
      xhr.onerror = function () { reject(new Error("network error")); };
      xhr.send(fd);
    });
  }

  // a Trix attachment (drag/drop/paste/attach) -> upload -> stamp public URL.
  // Feed byte progress into Trix so it animates its built-in per-attachment bar.
  function handleTrixUpload(att) {
    var file = att.file;
    if (!file) return;                 // attachments loaded from saved HTML have no File
    UPLOADS++;
    uploadFile(file, function (pct) {
      att.setUploadProgress(Math.min(99, Math.round(pct)));   // <100 until confirmed
    }).then(function (res) {
      att.setAttributes({ url: res.url, href: res.url });
      att.setUploadProgress(100);
    }).catch(function (e) {
      toast("Upload failed: " + (e && e.message ? e.message : e), "warn"); att.remove();
    }).then(function () { UPLOADS--; });
  }

  // Trix has no native file-attach button — add one that opens a file picker
  function trixAddAttach(ed) {
    var tb = ed.toolbarElement;
    if (!tb || tb.querySelector(".dc-attach-btn")) return;
    var grp = tb.querySelector(".trix-button-group--block-tools") || tb.querySelector(".trix-button-group");
    var fi = el('<input type="file" multiple style="display:none">');
    var btn = el('<button type="button" class="trix-button dc-attach-btn" title="Attach files" tabindex="-1">' + ic("paperclip") + '</button>');
    btn.addEventListener("click", function () { fi.click(); });
    fi.addEventListener("change", function () {
      Array.prototype.forEach.call(fi.files, function (f) { ed.editor.insertFile(f); });
      fi.value = "";
    });
    (grp || tb).appendChild(btn); tb.appendChild(fi);
  }
  // horizontal-rule button (Trix has none) — inserts an <hr> that round-trips
  function trixAddHr(ed) {
    var grp = ed.toolbarElement && ed.toolbarElement.querySelector(".trix-button-group--block-tools");
    if (!grp || grp.querySelector('[data-trix-action="x-hr"]')) return;
    grp.insertAdjacentHTML("beforeend",
      '<button type="button" class="trix-button trix-hr-btn" data-trix-action="x-hr" title="Horizontal rule" tabindex="-1">―</button>');
  }
  // "Go" button in the link dialog opens the link being edited
  function trixAddGo(ed) {
    var dlg = ed.toolbarElement && ed.toolbarElement.querySelector('[data-trix-dialog="href"]');
    var grp = dlg && dlg.querySelector(".trix-button-group");
    if (!grp || grp.querySelector(".dc-go-btn")) return;
    var go = document.createElement("input");
    go.type = "button"; go.value = "Go"; go.className = "trix-button trix-button--dialog dc-go-btn";
    go.addEventListener("click", function () {
      var i = dlg.querySelector('input[name="href"]'), u = i && (i.value || "").trim();
      if (u && !/^(javascript|data):/i.test(u)) window.open(u, "_blank", "noopener");
    });
    grp.appendChild(go);
    // "Revert to URL": replace the link's text (e.g. an auto-linked page title)
    // with the bare URL, kept as a link to itself so it stays clickable.  We
    // click Trix's own Unlink button first — it thaws the frozen link selection,
    // hides the dialog and refocuses the editor — then re-insert the URL as a
    // self-link over the same range.  mousedown+preventDefault keeps the frozen
    // link selection alive while our button is pressed.
    if (!grp.querySelector(".dc-revert-btn")) {
      var rev = document.createElement("input");
      rev.type = "button"; rev.value = t("Revert to URL");
      rev.className = "trix-button trix-button--dialog dc-revert-btn";
      rev.addEventListener("mousedown", function (e) {
        e.preventDefault();
        var i = dlg.querySelector('input[name="href"]'), u = i && (i.value || "").trim();
        if (!u) return;
        var r = null; try { r = ed.editor.getSelectedRange(); } catch (x) {}
        var unlink = dlg.querySelector('[data-trix-method="removeAttribute"]');
        if (unlink) unlink.click(); else { try { ed.editor.deactivateAttribute("href"); } catch (x) {} }
        if (r && r[1] > r[0]) {
          try {
            ed.editor.setSelectedRange(r);
            ed.editor.insertHTML('<a href="' + esc(u) + '">' + esc(u) + "</a>");  // URL text, linked to itself
            var caret = r[0] + u.length;
            ed.editor.setSelectedRange([caret, caret]);
            try { ed.editor.deactivateAttribute("href"); } catch (x) {}
          } catch (x) {}
        }
      });
      grp.appendChild(rev);
    }
    // "Embed" (YouTube only): shown at the LEFT of the dialog when the URL field
    // holds a YouTube video. Makes the link a TITLED link (fetches the video
    // title), which the read view renders as the inline player — a raw-URL link
    // would stay a plain link (see embedYouTube). Hidden unless it's a YouTube URL.
    if (!grp.querySelector(".dc-embed-btn")) {
      var emb = document.createElement("input");
      emb.type = "button"; emb.value = t("Embed");
      emb.className = "trix-button trix-button--dialog dc-embed-btn";
      emb.style.display = "none";
      emb.addEventListener("mousedown", function (e) {
        e.preventDefault();
        var i = dlg.querySelector('input[name="href"]'), u = i && (i.value || "").trim();
        if (!u || !ytInfo(u)) return;
        var r = null; try { r = ed.editor.getSelectedRange(); } catch (x) {}
        if (!r) return;
        var unlink = dlg.querySelector('[data-trix-method="removeAttribute"]');
        if (unlink) unlink.click(); else { try { ed.editor.deactivateAttribute("href"); } catch (x) {} }
        var start = r[0];
        try {
          ed.editor.setSelectedRange(r);                                        // whole link range, or the caret
          ed.editor.insertHTML('<a href="' + esc(u) + '">' + esc(u) + "</a>");  // self-link now (embeds once titled)
          var caret = start + u.length;
          ed.editor.setSelectedRange([caret, caret]);
          try { ed.editor.deactivateAttribute("href"); } catch (x) {}
        } catch (x) { start = null; }
        if (start != null) {
          fetchUrlTitle(u).then(function (title) {                             // swap URL text → video title → embeds on view
            if (title && title !== u) dcSwapUrlText(ed, start, u, title);
          });
        }
      });
      grp.insertBefore(emb, grp.firstChild);                                    // to the LEFT of "Link"
      var href = dlg.querySelector('input[name="href"]');
      if (href) {
        var syncEmbed = function () { emb.style.display = ytInfo((href.value || "").trim()) ? "" : "none"; };
        href.addEventListener("input", syncEmbed);
        href.addEventListener("focus", syncEmbed);
        syncEmbed();
      }
    }
  }
  // text-colour + highlight button — opens a swatch popover (Trix has none)
  var FG_SWATCHES = ["#1c1c1c", "#6b6b6b", "#e11d48", "#ea580c", "#ca8a04", "#16a34a", "#0ea5e9", "#2563eb", "#7c3aed"];
  var BG_SWATCHES = ["#fef08a", "#bbf7d0", "#bae6fd", "#fbcfe8", "#fecaca", "#e9d5ff", "#fed7aa", "#e5e7eb"];
  // normalise a CSS colour ("rgb(a,b,c)" / "#rgb" / "#rrggbb") to lowercase
  // "#rrggbb", or "" when it's absent/transparent — so swatches can be compared.
  function normHex(c) {
    if (!c) return "";
    c = String(c).trim().toLowerCase();
    if (c === "transparent" || c === "rgba(0, 0, 0, 0)") return "";
    var m = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) return "#" + [1, 2, 3].map(function (i) { return ("0" + parseInt(m[i], 10).toString(16)).slice(-2); }).join("");
    if (/^#[0-9a-f]{3}$/.test(c)) return "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    if (/^#[0-9a-f]{6}$/.test(c)) return c;
    return "";
  }
  // FB-1: what fg/bg colour is currently applied to the selection? Ask Trix for the
  // attributes common to the SELECTED RANGE — reliable regardless of DOM focus (the
  // old DOM-anchor walk reported "none" right after applying a colour, until the
  // text was re-selected).
  function selColors(ed) {
    var res = { fg: "", bg: "" };
    try {
      var attrs = ed.editor.getDocument().getCommonAttributesAtRange(ed.editor.getSelectedRange()) || {};
      res.fg = normHex(attrs.fgColor || "");
      res.bg = normHex(attrs.bgColor || "");
    } catch (e) {}
    return res;
  }
  // FB-5: type rich HTML into a container progressively (a "typing" reveal). Builds
  // the formatted DOM first, blanks every text node, then fills them back in order.
  function typeInto(host, html) {
    host.innerHTML = html || "";
    var nodes = [];
    (function walk(n) { for (var c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) { if ((c.nodeValue || "").length) nodes.push(c); } else if (c.nodeType === 1) walk(c); } })(host);
    var full = nodes.map(function (n) { return n.nodeValue; });
    nodes.forEach(function (n) { n.nodeValue = ""; });
    var i = 0, pos = 0, step = 4;
    var timer = setInterval(function () {
      if (i >= nodes.length) { clearInterval(timer); return; }
      var s = full[i];
      pos += step;
      if (pos >= s.length) { nodes[i].nodeValue = s; i++; pos = 0; }
      else nodes[i].nodeValue = s.slice(0, pos);
    }, 14);
    host._typeTimer = timer;
  }
  function trixColorPop(ed, anchor) {
    document.querySelectorAll(".dc-color-pop").forEach(function (p) { p.remove(); });
    var saved = ed.editor.getSelectedRange();          // remember selection; buttons/inputs steal focus
    var active = selColors(ed);                        // FB-1: current fg/bg of the selection
    function apply(name, val) {
      try {
        ed.editor.setSelectedRange(saved);
        if (val) ed.editor.activateAttribute(name, val); else ed.editor.deactivateAttribute(name);
        ed.focus(); ed.editor.setSelectedRange(saved);
      } catch (e) {}
    }
    var pop = el('<div class="dc-color-pop" role="dialog"></div>');
    function section(label, name, swatches, clearLabel, activeVal) {
      var sec = el('<div class="dc-color-sec"></div>');
      sec.appendChild(el('<div class="dc-color-lbl">' + esc(label) + '</div>'));
      var row = el('<div class="dc-color-row"></div>');
      var matched = false;
      swatches.forEach(function (c) {
        var on = normHex(c) === activeVal && activeVal !== "";
        if (on) matched = true;
        var sw = el('<button type="button" class="dc-swatch' + (on ? " active" : "") + '" tabindex="-1" title="' + c + '"></button>');
        sw.style.background = c;
        sw.addEventListener("mousedown", function (e) { e.preventDefault(); apply(name, c); pop.remove(); });
        row.appendChild(sw);
      });
      // custom colour (native picker) — can't preventDefault or it won't open.
      // If the active colour isn't one of our swatches, show + highlight it here.
      var customOn = activeVal !== "" && !matched;
      var custom = el('<label class="dc-swatch dc-swatch-custom' + (customOn ? " active" : "") + '" title="Custom…"><input type="color" tabindex="-1"></label>');
      if (customOn) custom.style.background = activeVal;
      custom.querySelector("input").addEventListener("input", function () { apply(name, this.value); });
      row.appendChild(custom);
      // remove this colour — marked active when there IS no colour set
      var clr = el('<button type="button" class="dc-swatch dc-swatch-clear' + (activeVal === "" ? " active" : "") + '" tabindex="-1" title="' + esc(clearLabel) + '">✕</button>');
      clr.addEventListener("mousedown", function (e) { e.preventDefault(); apply(name, null); pop.remove(); });
      row.appendChild(clr);
      sec.appendChild(row);
      return sec;
    }
    pop.appendChild(section("Foreground text color", "fgColor", FG_SWATCHES, "No text colour", active.fg));
    pop.appendChild(section("Background text color", "bgColor", BG_SWATCHES, "No highlight", active.bg));
    document.body.appendChild(pop);
    // position near the button, kept on-screen; flip above when short on room below
    // (chat/DM composers sit at the bottom of the viewport, so downward would clip)
    var r = anchor.getBoundingClientRect();
    var vh = document.documentElement.clientHeight;
    var top = (r.bottom + 6 + pop.offsetHeight > vh && r.top - 6 - pop.offsetHeight > 0)
      ? (window.scrollY + r.top - 6 - pop.offsetHeight)
      : (window.scrollY + r.bottom + 6);
    pop.style.top = top + "px";
    var left = window.scrollX + r.left;
    left = Math.min(left, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8);
    pop.style.left = Math.max(8, left) + "px";
    // dismiss on outside click / Escape
    setTimeout(function () {
      function off(e) {
        if (pop.contains(e.target) || e.target === anchor) return;
        pop.remove(); document.removeEventListener("mousedown", off, true); document.removeEventListener("keydown", esckey, true);
      }
      function esckey(e) { if (e.key === "Escape") { pop.remove(); document.removeEventListener("mousedown", off, true); document.removeEventListener("keydown", esckey, true); } }
      document.addEventListener("mousedown", off, true);
      document.addEventListener("keydown", esckey, true);
    }, 0);
  }
  function trixAddColor(ed) {
    var grp = ed.toolbarElement && ed.toolbarElement.querySelector(".trix-button-group--text-tools");
    if (!grp || grp.querySelector(".dc-color-btn")) return;
    var btn = el('<button type="button" class="trix-button dc-color-btn" title="Text colour &amp; highlight" tabindex="-1">' + ic("brush") + '</button>');
    btn.addEventListener("mousedown", function (e) { e.preventDefault(); });  // keep editor focus/selection
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      if (document.querySelector(".dc-color-pop")) { document.querySelectorAll(".dc-color-pop").forEach(function (p) { p.remove(); }); return; }
      trixColorPop(ed, btn);
    });
    grp.appendChild(btn);
  }

  // ---- table editor -----------------------------------------------------
  // Trix has no table model, so (like the <hr> button and pasted tables) a
  // table lives as an opaque TABLE_CT content-attachment.  We can't edit cells
  // inside that block, so instead we edit a grid in a modal and (re)insert the
  // block.  Cells are plain text; inserting replaces the selection, editing
  // replaces the existing block in place.
  function tableFromHost(host) {
    var t = host && host.querySelector && host.querySelector("table");
    if (!t) return { rows: [["", ""], ["", ""]], header: true };
    var rows = [], header = false;
    Array.prototype.forEach.call(t.rows, function (tr, i) {
      var cells = [];
      Array.prototype.forEach.call(tr.cells, function (c) {
        if (i === 0 && c.tagName === "TH") header = true;
        cells.push((c.innerText || c.textContent || "").replace(/ /g, " ").replace(/\s+$/, ""));
      });
      if (cells.length) rows.push(cells);
    });
    if (!rows.length) return { rows: [["", ""], ["", ""]], header: true };
    var w = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 1);
    rows.forEach(function (r) { while (r.length < w) r.push(""); });
    return { rows: rows, header: header };
  }
  function gridToTableHtml(rows, header) {
    var html = "<table><tbody>";
    rows.forEach(function (cells, r) {
      html += "<tr>";
      var tag = (header && r === 0) ? "th" : "td";
      cells.forEach(function (txt) {
        html += "<" + tag + ">" + esc(txt == null ? "" : String(txt)).replace(/\n/g, "<br>") + "</" + tag + ">";
      });
      html += "</tr>";
    });
    return html + "</tbody></table>";
  }
  function openTableEditor(editor, host) {
    if (!editor) return;
    var editing = !!(host && host.querySelector && host.querySelector("table"));
    var init = tableFromHost(editing ? host : null);
    var rows = init.rows.map(function (r) { return r.slice(); });
    var header = init.header;
    var focus = { r: 0, c: 0 };

    var box = el('<div class="tbl-editor"></div>');
    box.appendChild(el('<h2>' + (editing ? "Edit table" : "Insert table") + '</h2>'));
    var bar = el('<div class="tbl-bar"></div>');
    var addRow = el('<button type="button" class="btn small">' + ic("plus") + ' Row</button>');
    var addCol = el('<button type="button" class="btn small">' + ic("plus") + ' Column</button>');
    var delRow = el('<button type="button" class="btn small ghost">' + ic("minus") + ' Row</button>');
    var delCol = el('<button type="button" class="btn small ghost">' + ic("minus") + ' Column</button>');
    var hdrWrap = el('<label class="tbl-hdr"><input type="checkbox"> Header row</label>');
    var hdr = hdrWrap.querySelector("input"); hdr.checked = header;
    [addRow, addCol, delRow, delCol, hdrWrap].forEach(function (n) { bar.appendChild(n); });
    var scroll = el('<div class="tbl-scroll"></div>');
    var foot = el('<div class="tbl-foot"></div>');
    var cancel = el('<button type="button" class="btn ghost">Cancel</button>');
    var ok = el('<button type="button" class="btn primary">' + (editing ? "Save changes" : "Insert table") + '</button>');
    foot.appendChild(cancel); foot.appendChild(ok);
    box.appendChild(bar); box.appendChild(scroll); box.appendChild(foot);

    function readBack() {
      Array.prototype.forEach.call(scroll.querySelectorAll("tr"), function (tr, ri) {
        Array.prototype.forEach.call(tr.cells, function (cell, ci) {
          if (rows[ri]) rows[ri][ci] = (cell.innerText || "").replace(/ /g, " ");
        });
      });
    }
    function render() {
      clear(scroll);
      var t = document.createElement("table");
      t.className = "tbl-grid";
      rows.forEach(function (cells, ri) {
        var tr = document.createElement("tr");
        cells.forEach(function (txt, ci) {
          var cell = document.createElement(header && ri === 0 ? "th" : "td");
          cell.contentEditable = "true";
          cell.textContent = txt;
          cell.addEventListener("focus", function () { focus = { r: ri, c: ci }; });
          cell.addEventListener("input", function () { rows[ri][ci] = (cell.innerText || "").replace(/ /g, " "); });
          tr.appendChild(cell);
        });
        t.appendChild(tr);
      });
      scroll.appendChild(t);
    }
    addRow.addEventListener("click", function () { readBack(); var w = rows[0] ? rows[0].length : 1, nr = []; while (nr.length < w) nr.push(""); rows.push(nr); render(); });
    addCol.addEventListener("click", function () { readBack(); rows.forEach(function (r) { r.push(""); }); render(); });
    delRow.addEventListener("click", function () { readBack(); if (rows.length > 1) { rows.splice(Math.min(focus.r, rows.length - 1), 1); render(); } });
    delCol.addEventListener("click", function () { readBack(); if (rows[0] && rows[0].length > 1) { var c = Math.min(focus.c, rows[0].length - 1); rows.forEach(function (r) { r.splice(c, 1); }); render(); } });
    hdr.addEventListener("change", function () { readBack(); header = hdr.checked; render(); });
    cancel.addEventListener("click", closeModal);
    ok.addEventListener("click", function () {
      readBack();
      var html = gridToTableHtml(rows, header);
      try {
        var att = null;
        if (editing) {
          var doc = editor.getDocument();
          att = doc.getAttachmentById(parseInt(host.getAttribute("data-trix-id"), 10));
          if (att) {
            editor.setSelectedRange(doc.getRangeOfAttachment(att));
            editor.insertAttachment(new Trix.Attachment({ content: html, contentType: TABLE_CT }));
          }
        }
        if (!att) {
          editor.insertAttachment(new Trix.Attachment({ content: html, contentType: TABLE_CT }));
          editor.insertLineBreak();
        }
      } catch (x) {}
      closeModal();
    });
    render();
    openModal(box, true);
    setTimeout(function () { var f = scroll.querySelector("td,th"); if (f) f.focus(); }, 30);
  }
  // "Insert table" toolbar button (Trix has none) — mirrors the <hr> button
  function trixAddTable(ed) {
    var grp = ed.toolbarElement && ed.toolbarElement.querySelector(".trix-button-group--block-tools");
    if (!grp || grp.querySelector('[data-trix-action="x-table"]')) return;
    grp.insertAdjacentHTML("beforeend",
      '<button type="button" class="trix-button trix-table-btn" data-trix-action="x-table" title="Insert table" tabindex="-1">' + ic("table") + '</button>');
  }

  // Phones: the toolbar is ONE row that scrolls sideways (dcamp.css); ‹ › chevrons show only on
  // the side(s) with more buttons. Also marks the toolbar "dc-live" once Trix has computed button
  // state, so undo/redo/indent (hidden until then) appear only when usable.
  function trixAddScroll(ed) {
    var tb = ed.toolbarElement, row = tb && tb.querySelector(".trix-button-row");
    if (!row || tb.querySelector(".dc-chev")) return;
    function chev(cls, label, dir) {
      var b = el('<button type="button" class="dc-chev ' + cls + '" tabindex="-1">' + (dir < 0 ? "‹" : "›") + '</button>');
      b.setAttribute("aria-label", label);
      b.addEventListener("mousedown", function (e) { e.preventDefault(); row.scrollBy({ left: dir * row.clientWidth * 0.7 }); });
      tb.appendChild(b); return b;
    }
    var l = chev("dc-chev-l", t("More buttons"), -1), r = chev("dc-chev-r", t("More buttons"), 1);
    function update() {
      var max = row.scrollWidth - row.clientWidth;
      l.classList.toggle("on", row.scrollLeft > 2);
      r.classList.toggle("on", row.scrollLeft < max - 2);
    }
    row.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    ed.addEventListener("trix-selection-change", function () { tb.classList.add("dc-live"); requestAnimationFrame(update); });
    requestAnimationFrame(update);
  }

  // one-time global Trix wiring (upload bridge, toolbar add-ons, link-open)
  function setupTrix() {
    document.addEventListener("trix-attachment-add", function (e) { handleTrixUpload(e.attachment); });
    document.addEventListener("trix-initialize", function (e) {
      trixAddAttach(e.target); trixAddHr(e.target); trixAddTable(e.target); trixAddColor(e.target); trixAddGo(e.target); attachMentions(e.target); attachMarkdown(e.target);
      trixAddScroll(e.target);
    });
    document.addEventListener("trix-action-invoke", function (e) {
      if (e.actionName === "x-table") { openTableEditor(e.target.editor, null); return; }
      if (e.actionName !== "x-hr") return;
      e.target.editor.insertAttachment(new Trix.Attachment({ content: "<hr>", contentType: HR_CT }));
      e.target.editor.insertLineBreak();
    });
    document.addEventListener("dblclick", function (e) {
      // double-click a table block in the composer → reopen the grid editor
      // (must win over the link-open handler for links living inside a cell)
      var fig = e.target.closest && e.target.closest("[data-trix-id]");
      if (fig && fig.querySelector && fig.querySelector("table")) {
        var host = fig.closest("trix-editor");
        if (host && host.editor) { e.preventDefault(); openTableEditor(host.editor, fig); return; }
      }
      // links aren't clickable while editing — double-click opens them
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || !a.closest("trix-editor")) return;
      var href = a.getAttribute("href");
      if (href && !/^(javascript|data):/i.test(href)) { e.preventDefault(); window.open(href, "_blank", "noopener"); }
    });
  }
  // hide the filename/size caption Trix adds under image previews (best-effort)
  try { Trix.config.attachments.preview.caption = { name: false, size: false }; } catch (e) {}
  // Trix previews only gif/png/webp/jpeg inline; add AVIF (incl. animated) so it shows as a picture, not a file chip
  try { Trix.models.Attachment.previewablePattern = /^image(\/(gif|png|webp|avif|jpe?g)|$)/; } catch (e) {}

  // Text colour + highlight: register two custom Trix text attributes that map
  // to inline color / background-color.  activateAttribute(name, value) applies
  // the picked colour to the selection (or arms it for the next typed text).
  // The parser lets an edited post reconstruct the attribute from saved HTML so
  // colours survive a round-trip.  The server sanitizer (dcamp_safe_style) keeps
  // only these two properties, so no other inline style leaks through.
  try {
    Trix.config.textAttributes.fgColor = {
      styleProperty: "color", inheritable: true,
      parser: function (el) { return el.style && el.style.color ? el.style.color : undefined; }
    };
    Trix.config.textAttributes.bgColor = {
      styleProperty: "backgroundColor", inheritable: true,
      parser: function (el) { return el.style && el.style.backgroundColor ? el.style.backgroundColor : undefined; }
    };
  } catch (e) {}

  // ---- modal -------------------------------------------------------------
  var overlay = document.getElementById("modal-overlay");
  var modal = document.getElementById("modal");
  function openModal(node, wide) { clear(modal); modal.classList.toggle("wide", !!wide); modal.appendChild(node); overlay.classList.remove("hidden"); }
  function closeModal() { overlay.classList.add("hidden"); modal.classList.remove("wide"); clear(modal); }
  overlay.addEventListener("click", function (e) { if (e.target === overlay) closeModal(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !overlay.classList.contains("hidden")) closeModal(); });

  // ---- attachment lightbox (full-size viewer with prev/next) -------------
  var LB = { el: null, items: [], idx: 0 };
  function attType(url) {
    var u = (url || "").split("?")[0].split("#")[0].toLowerCase();
    var ext = u.slice(u.lastIndexOf(".") + 1);
    if (/^(jpe?g|png|gif|webp|bmp|svg|avif|heic)$/.test(ext)) return "image";
    if (/^(mp4|mov|webm|m4v|ogv)$/.test(ext)) return "video";
    if (/^(mp3|wav|m4a|ogg|aac|flac)$/.test(ext)) return "audio";
    if (ext === "pdf") return "pdf";
    if (/^(md|markdown|txt|text|log|csv|json)$/.test(ext)) return "text";
    return "other";
  }
  // ordered attachments within a content block -> [{url,name,type,el}]
  function collectAttachments(container) {
    var out = [];
    // figure.attachment img too: pasted / Trix image attachments use that class,
    // and without it their own <img> was never collected, so clicking one
    // opened an empty lightbox -- i.e. nothing happened.
    var els = container.querySelectorAll("figure.dc-att img, figure.attachment img, figure.attachment, a.dc-file");
    Array.prototype.forEach.call(els, function (e) {
      if (e.tagName === "FIGURE") {
        if (e.querySelector("img")) return;   // its <img> is collected on its own
        var f = fileAttInfo(e); if (f) { f.el = e; out.push(f); }
      }
      else if (e.tagName === "IMG") out.push({ url: e.getAttribute("data-full") || e.getAttribute("src"), name: e.getAttribute("alt") || "", type: "image", el: e });
      else { var u = e.getAttribute("href"); out.push({ url: u, name: (e.textContent || "").replace(/^[\s\u{1F4CE}]*/u, "").trim(), type: attType(u), el: e }); }
    });
    return out.filter(function (x) { return x.url; });
  }
  // a non-image file attachment -> {url,name,type}, else null (images use the lightbox).
  // Trix file figures: <figure class="attachment attachment--file" data-trix-attachment=
  // {href,filename…}><a href><figcaption>name size</figcaption></a></figure>;
  // Basecamp imports: <a class="dc-file" href download>📎 name</a>.
  function fileAttInfo(att) {
    var url = "", name = "";
    if (att.tagName === "A") {
      url = att.getAttribute("href");
      name = (att.textContent || "").replace(/^[\s\u{1F4CE}]*/u, "").trim();
    } else {
      if (att.querySelector("img")) return null;
      var meta = {};
      try { meta = JSON.parse(att.getAttribute("data-trix-attachment") || "{}"); } catch (_) {}
      var a = att.querySelector("a[href]");
      url = (a && a.getAttribute("href")) || meta.href || meta.url || "";
      var nm = att.querySelector(".attachment__name");
      name = meta.filename || (nm && nm.textContent) || "";
    }
    if (!url) return null;
    if (!name) name = decodeURIComponent(url.split("?")[0].split("/").pop() || "");
    var type = attType(url);
    return type === "image" ? null : { url: url, name: name.trim(), type: type };
  }
  // click on a file -> small menu: Download / Copy link (/ Preview when the lightbox can show it)
  function fileMenu(att, file, box) {
    var abs = new URL(file.url, location.href).href;
    var list = el('<div class="file-menu"></div>');
    function item(icon, label, fn) {
      var b = el('<button class="am-item">' + ic(icon) + " " + esc(label) + "</button>");
      b.addEventListener("click", function (e) { e.stopPropagation(); closePopover(); fn(); });
      list.appendChild(b);
    }
    item("download", t("Download"), function () {
      var a = document.createElement("a");
      a.href = abs; a.setAttribute("download", file.name || "");
      document.body.appendChild(a); a.click(); a.remove();
    });
    item("link", t("Copy link"), function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(abs).then(function () { toast(t("Link copied")); }).catch(function () { window.prompt(t("Copy this link:"), abs); });
      } else { window.prompt(t("Copy this link:"), abs); }
    });
    if (file.type !== "other") item("eye", t("Preview"), function () {
      var items = collectAttachments(box), idx = -1;
      for (var i = 0; i < items.length; i++) { if (items[i].el === att) { idx = i; break; } }
      if (idx < 0) { items = [file]; idx = 0; }
      openLightbox(items, idx);
    });
    var name = el('<div class="file-menu-name"></div>'); name.textContent = file.name;
    list.insertBefore(name, list.firstChild);
    var pop = openPopover(att, list);
    pop.classList.add("file-pop");
    // drop down UNDER the link (openPopover puts it beside, which lands over the sidebar)
    if (CUR_POP_RO) { CUR_POP_RO.disconnect(); CUR_POP_RO = null; }
    var Z = (parseFloat(getComputedStyle(document.documentElement).zoom) || 1) * (parseFloat(getComputedStyle(document.body).zoom) || 1);
    function place() {
      var r = (att.querySelector("a") || att).getBoundingClientRect(), pr = pop.getBoundingClientRect();
      var left = Math.max(8, Math.min(r.left, window.innerWidth - pr.width - 8));
      var top = (r.bottom + 4 + pr.height > window.innerHeight - 8) ? Math.max(8, r.top - pr.height - 4) : r.bottom + 4;
      pop.style.left = (left + window.scrollX) / Z + "px";
      pop.style.top = (top + window.scrollY) / Z + "px";
    }
    place(); requestAnimationFrame(place);   // second pass runs after openPopover's own rAF clamp
    list.querySelector(".am-item").focus();
  }
  function buildLightbox() {
    LB.el = el('<div id="lightbox" class="hidden">' +
      '<div class="lb-bar"><span class="lb-name"></span><span class="lb-count"></span>' +
      '<a class="lb-dl" target="_blank" rel="noopener" title="Open / download">⤓</a>' +
      '<button class="lb-close" title="Close (Esc)">' + ic("xmark") + '</button></div>' +
      '<button class="lb-prev" title="Previous (←)">' + ic("chevron-left") + '</button>' +
      '<div class="lb-stage"></div>' +
      '<button class="lb-next" title="Next (→)">' + ic("chevron-right") + '</button></div>');
    document.body.appendChild(LB.el);
    LB.el.querySelector(".lb-close").addEventListener("click", closeLightbox);
    LB.el.querySelector(".lb-prev").addEventListener("click", function (e) { e.stopPropagation(); lbNav(-1); });
    LB.el.querySelector(".lb-next").addEventListener("click", function (e) { e.stopPropagation(); lbNav(1); });
    LB.el.addEventListener("click", function (e) {
      if (e.target === LB.el || e.target.classList.contains("lb-stage")) closeLightbox();
    });
  }
  function openLightbox(items, idx) {
    if (!items.length) return;
    LB.items = items; LB.idx = idx;
    if (!LB.el) buildLightbox();
    LB.el.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    renderLightbox();
  }
  function closeLightbox() {
    if (!LB.el) return;
    LB.el.classList.add("hidden");
    clear(LB.el.querySelector(".lb-stage"));   // stop any playing video
    document.body.style.overflow = "";
  }
  function lbNav(d) { LB.idx = (LB.idx + d + LB.items.length) % LB.items.length; renderLightbox(); }
  function renderLightbox() {
    var it = LB.items[LB.idx], stage = LB.el.querySelector(".lb-stage");
    clear(stage);
    LB.el.querySelector(".lb-name").textContent = it.name || "";
    LB.el.querySelector(".lb-count").textContent = LB.items.length > 1 ? (LB.idx + 1) + " / " + LB.items.length : "";
    LB.el.querySelector(".lb-dl").setAttribute("href", it.url);
    var multi = LB.items.length > 1;
    LB.el.querySelector(".lb-prev").style.display = multi ? "" : "none";
    LB.el.querySelector(".lb-next").style.display = multi ? "" : "none";
    var node;
    if (it.type === "image") node = el('<img class="lb-media" src="' + esc(it.url) + '" alt="">');
    else if (it.type === "video") node = el('<video class="lb-media" controls autoplay playsinline src="' + esc(it.url) + '"></video>');
    else if (it.type === "audio") node = el('<audio controls autoplay src="' + esc(it.url) + '" style="width:80vw"></audio>');
    else if (it.type === "pdf") node = el('<iframe class="lb-frame" src="' + esc(it.url) + '"></iframe>');
    else if (it.type === "text") {
      node = el('<pre class="lb-text">Loading…</pre>');
      fetch(it.url, { credentials: "same-origin" }).then(function (r) { return r.text(); })
        .then(function (t) { node.textContent = t; }).catch(function () { node.textContent = "(could not load)"; });
    } else {
      node = el('<div class="lb-other">No inline preview for this file type.<br><br>' +
        '<a class="btn primary" href="' + esc(it.url) + '" target="_blank" rel="noopener" download>Download ' + esc(it.name || "file") + "</a></div>");
    }
    stage.appendChild(node);
  }
  // An image the author linked somewhere else -- e.g. a shot chart pasted from
  // the "copy link" button, <a href=shot page><img src=chart.png></a> -- is a
  // link, not a picture to enlarge: returns that <a>, else null.  An image
  // linked to its own file (how Trix and Basecamp wrap plain image
  // attachments) is not, so those keep the lightbox.
  function imgOwnLink(target) {
    if (!target || !target.closest || target.tagName !== "IMG") return null;
    var a = target.closest("a[href]");
    if (!a || a.classList.contains("dc-file") || !a.closest(".content, .bubble")) return null;
    if (a.closest("trix-editor")) return null;
    var abs = function (u) { try { return new URL(u, location.href).href; } catch (_) { return u; } };
    var href = abs(a.getAttribute("href"));
    var srcs = [target.getAttribute("src"), target.getAttribute("data-full")].filter(Boolean).map(abs);
    return srcs.indexOf(href) >= 0 ? null : a;
  }
  function setupLightbox() {
    // linked images get a hand, not the lightbox's zoom-in cursor
    app.addEventListener("mouseover", function (e) {
      if (imgOwnLink(e.target)) e.target.style.cursor = "pointer";
    });
    // delegated: a click on any attachment opens the lightbox at that item,
    // cycling through all attachments in the same message body / comment / line.
    app.addEventListener("click", function (e) {
      if (!e.target.closest) return;
      if (e.target.closest("a.dc-embed")) return;   // youtube etc. stay external links
      if (imgOwnLink(e.target)) return;              // let the browser follow the link
      var att = e.target.closest("figure.dc-att, figure.attachment, a.dc-file");
      if (!att) return;
      var box = att.closest(".content, .bubble");
      if (!box) return;
      var file = fileAttInfo(att);
      if (file) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // browser: new tab / window / save
        e.preventDefault();
        fileMenu(att, file, box);
        return;
      }
      e.preventDefault();
      var items = collectAttachments(box);
      var target = att.tagName === "A" ? att : att.querySelector("img");
      var idx = 0;
      for (var i = 0; i < items.length; i++) { if (items[i].el === target) { idx = i; break; } }
      openLightbox(items, idx);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && CUR_POP && CUR_POP.classList.contains("file-pop")) { closePopover(); return; }
      if (!LB.el || LB.el.classList.contains("hidden")) return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") lbNav(-1);
      else if (e.key === "ArrowRight") lbNav(1);
    });
  }

  // ---- crumbs ------------------------------------------------------------
  function setCrumbs(parts) {
    clear(crumbs);
    parts.forEach(function (p, i) {
      if (i) crumbs.appendChild(el('<span class="sep">/</span>'));
      if (p.href) crumbs.appendChild(el('<a href="' + p.href + '">' + esc(p.label) + "</a>"));
      else crumbs.appendChild(el('<span class="here">' + esc(p.label) + "</span>"));
    });
    // window title = the current page (last crumb) — e.g. a thread's subject
    var last = parts.length ? parts[parts.length - 1].label : "";
    if (parts.length === 1 && last === t("Home")) last = "";   // the home page's tab just says dcamp
    document.title = (last ? last : "dcamp");
  }

  // =======================================================================
  // VIEW: home (all projects / boards)
  // =======================================================================
  // short uppercase label shown on each forum card
  function forumLabel(name) {
    var n = (name || "").toLowerCase();
    if (n.indexOf("general") >= 0) return "GENERAL";
    if (n.indexOf("popular") >= 0) return "POPULAR";
    if (n.indexOf("problem") >= 0) return "PROBLEMS";
    if (n.indexOf("program") >= 0) return "PROGRAMERS";
    return (name || "").toUpperCase();
  }

  function projectIsSale(pid) {
    return (PROJECTS || []).some(function (x) { return String(x.id) === String(pid) && x.kind === "sale"; });
  }

  // is a project an opt-in region/roaster forum? (native — no Basecamp-link gate)
  function projectIsNative(pid) {
    var p = PROJECTS.filter(function (x) { return String(x.id) === String(pid); })[0];
    return !!(p && (p.kind === "region" || p.kind === "roaster" || p.kind === "blog" || p.kind === "docs" || p.kind === "commons" || p.kind === "sale"));
  }

  // short text for a forum's coloured swatch.  core boards keep their named
  // label ("GENERAL"); region/roaster forums use the first 3 letters of their
  // first name-token ("Paris"→"PAR", "OMA · Hong Kong"→"OMA").
  function swatchText(p) {
    if ((p.kind || "core") === "core") return forumLabel(p.name);
    var first = (p.name || "").split(/[·,\/|–-]/)[0].trim();
    return (first || p.name || "").toUpperCase().slice(0, 3);
  }

  // duotone icon for a core board's coloured swatch (matches the Chat / Direct
  // Messages / Summaries cards).  Keyed off the canonical English board name so it
  // is language-independent; unknown core boards fall back to a generic icon.
  function swatchIcon(p) {
    if (p.kind === "blog") return "newspaper";
    if (p.kind === "docs") return "book";
    if (p.kind === "commons") return "cubes";
    if (p.kind === "sale") return "tag";
    var n = (p.name || "").toLowerCase();
    if (n.indexOf("popular") >= 0) return "fire";
    if (n.indexOf("problem") >= 0) return "screwdriver-wrench";
    if (n.indexOf("program") >= 0) return "code";
    return "comments";
  }

  // a forum card (used for core boards AND joined region/roaster forums).  Board
  // title + description are short admin-authored labels → translate via the
  // UI-string path (t()), not the message translator.  Core boards link straight
  // to the forum; a region/roaster card opens a chooser (forum vs chatroom).
  function projCard(p) {
    // Match the Chat Room card: a single count pip after the title of new messages
    // since your last visit (no separate "Messages: N · … since your last visit" line).
    var pip = p.new_since > 0 ? ' <span class="pip" title="' + esc(t("New topics since you last opened this forum. Opening it clears the count.")) + '">' + p.new_since + "</span>" : "";
    var direct = (p.kind || "core") === "core" || p.kind === "blog" || p.kind === "docs" || p.kind === "sale";   // no paired chatroom to choose
    var inner =
      '<div class="swatch" style="background:' + esc(p.color) + '">' + (direct ? ic(swatchIcon(p)) : esc(swatchText(p))) + "</div>" +
      "<h3>" + esc(t(p.name)) + pip + "</h3>" +
      "<p>" + esc(p.description ? t(p.description) : "") + "</p>";
    if (direct) {
      return el('<a class="proj-card" href="#/project/' + p.id + '">' + inner + "</a>");
    }
    var card = el('<div class="proj-card opt-card" role="button" tabindex="0">' + inner + "</div>");
    card.addEventListener("click", function () { openForumChooser(p, card); });
    card.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openForumChooser(p, card); } });
    return card;
  }

  // forum-vs-chatroom chooser for a region/roaster forum (popover off the card).
  function openForumChooser(p, anchor) {
    var node = el('<div class="chooser"></div>');
    node.appendChild(el('<div class="chooser-title">' + esc(t(p.name)) + "</div>"));
    node.appendChild(el('<div class="chooser-sub">' + esc(t("Open the forum or the live chatroom")) + "</div>"));
    var f = el('<button class="chooser-opt">' + ic("rectangle-list") + " " + esc(t("Open forum")) + "</button>");
    var c = el('<button class="chooser-opt">' + ic("comments") + " " + esc(t("Open chatroom")) + "</button>");
    f.addEventListener("click", function () { closePopover(); go("/project/" + p.id); });
    c.addEventListener("click", function () { closePopover(); go("/room/" + p.id); });
    node.appendChild(f); node.appendChild(c);
    openPopover(anchor, node);
  }

  // an opt-in forum section ("Your regional forums" / "Your roaster forums"):
  // the forums the viewer has joined, plus a "Find …" entry to discover more.
  function joinableSection(title, list, kind, findLabel, blurb) {
    var wrap = el('<div class="join-sect"></div>');
    var head = el('<h2 class="section-h join-head"></h2>');
    head.appendChild(document.createTextNode(title));
    head.appendChild(el('<a class="section-find" href="#/find/' + kind + '">' + ic("magnifying-glass") + " " + esc(findLabel) + "</a>"));
    wrap.appendChild(head);
    var grid = el('<div class="grid"></div>');
    list.forEach(function (p) { grid.appendChild(projCard(p)); });
    if (!list.length) {
      grid.appendChild(el('<a class="proj-card find-card" href="#/find/' + kind + '">' +
        '<div class="swatch" style="background:#888780">＋</div>' +
        "<h3>" + esc(findLabel) + "</h3><p>" + esc(blurb) + "</p></a>"));
    }
    wrap.appendChild(grid);
    return wrap;
  }

  function viewHome(autoWin, openActivity) {
    setCrumbs([{ label: t("Home") }]);
    // First home render after boot: use what bootstrap already sent (projects +
    // BOOT_HOME) instead of four more requests.  Later visits fetch fresh.
    var bh = BOOT_HOME; BOOT_HOME = null;
    (bh ? Promise.resolve({ projects: PROJECTS }) : api("projects")).then(function (d) {
      PROJECTS = d.projects;
      clear(app);
      var core = PROJECTS.filter(function (p) { return (p.kind || "core") === "core"; });
      var regions = PROJECTS.filter(function (p) { return p.kind === "region"; });
      var roasters = PROJECTS.filter(function (p) { return p.kind === "roaster"; });
      var content = PROJECTS.filter(function (p) { return p.kind === "blog" || p.kind === "docs" || p.kind === "sale"; });   // every blog/docs article, and machine for sale, as a topic
      app.appendChild(el(
        '<div class="page-head"><div><h1>' + esc(t("Home")) + "</h1></div></div>"));
      // Admins: if anything is held by the AI abuse filter, show a notice at the
      // top of the home page linking to Adminland > Moderation.  Placeholder is
      // added synchronously so it keeps its spot; filled only when pending > 0.
      if (IS_DADMIN) {
        var modNote = el("<div></div>");
        app.appendChild(modNote);
        (bh && bh.mod ? Promise.resolve(bh.mod) : api("mod_counts")).then(function (mc) {
          if (!mc || !mc.pending || mc.pending < 1) return;
          var a = el('<a href="#/adminland/moderation" class="mod-home-note" style="display:flex;gap:12px;align-items:center;' +
            'margin:0 0 16px;padding:12px 14px;border-radius:10px;background:#2a1a12;border:1px solid #b45309;color:inherit;text-decoration:none"></a>');
          a.appendChild(el('<span style="font-size:20px;line-height:1">' + ic("gavel") + "</span>"));
          a.appendChild(el('<span style="flex:1;min-width:0"><b>' + esc(t("Content is awaiting moderation")) + "</b><br>" +
            '<span class="sub">' + esc(tn("{n} held item(s) need your review.", mc.pending)) + "</span></span>"));
          a.appendChild(el("<span>" + ic("chevron-right") + "</span>"));
          modNote.appendChild(a);
        }).catch(function () { });
      }
      // Whole-forum + personal "what's new" digest, using the SAME summarize
      // dropdown (since-last-visit / past N days) as the forum pages.  home_summary
      // is per-viewer + multi-source, so it also carries the personal "mine" block
      // (rendered by summarizeBar).  We fetch the "last activity" hours first so the
      // dropdown can offer the pre-selected "since your last visit (Nh)" option;
      // the panel keeps its spot above the grid and fills in when the fetch returns.
      var hsPanel = el('<div class="home-summary"></div>');
      app.appendChild(hsPanel);
      (bh && bh.info ? Promise.resolve(bh.info) : api("home_summary_info")).then(function (r) {
        // synthesize a last-visit timestamp from the server's hours count so
        // summarizeBar can build the "since your last visit" option client-side
        var lastVisit = (r && !r.first && r.hours) ? (Date.now() / 1000 - r.hours * 3600) : 0;
        var bootPeek = bh && bh.peek;
        var hb = summarizeBar(lastVisit, function (win, peek) {
          if (peek && bootPeek && win.days == bh.peek_days) { var p = bootPeek; bootPeek = null; return Promise.resolve(p); }
          return api("home_summary", Object.assign({ peek: peek ? 1 : 0 }, win));
        }, { pinInfo: { action: "home_summary", params: {}, label: t("Home") },
             urlBase: "/dcamp/summary", baseUrl: "/dcamp/", autoWin: autoWin, replaceFrom: ["/dcamp/activity"],
             onShow: function () { if (ra) ra.hide(true); if (nfy) nfy.hide(); } });   // summary, New and activity are mutually exclusive
        hb.bar.appendChild(el('<a class="hs-all" href="#/summaries">' + esc(t("Email summaries")) + ' →</a>'));
        hsPanel.appendChild(hb.bar); hsPanel.appendChild(hb.out);
        // "New" button, right of Summarize (where Recent activity was); it re-opens
        // when you come back home, unless the URL asks for a summary or the feed
        var nfy = mountNew(hb.bar, hsPanel, { open: NFY_INLINE_OPEN && autoWin == null && !openActivity,
          onShow: function () { hb.hide(); if (ra) ra.hide(); } });
        // The Recent activity feed has no home button any more: it opens here only at
        // /dcamp/activity (the bell's "See all activity"), and its button goes when closed.
        var ra = openActivity ? mountRecentActivity(hb.bar, hsPanel, { open: true, removeOnHide: true,
          onShow: function () { hb.hide(true); if (nfy) nfy.hide(); } }) : null;
      }).catch(function () { });
      var grid = el('<div class="grid"></div>');
      core.forEach(function (p) { grid.appendChild(projCard(p)); });
      // the Chat Room follows the forums (after the Programmers' forum); Direct Messages stay under Other.
      // An unread pip on the card heading tells you there's something new without
      // opening it (chat = lines since you last opened the room; DM = unread pings)
      var chatPip = CHAT_UNREAD > 0 ? ' <span class="pip" title="' + esc(t("New chat lines since you last opened the chat room. Opening it clears the count.")) + '">' + CHAT_UNREAD + "</span>" : "";
      var dmPip = PING_UNREAD > 0 ? ' <span class="pip" title="' + esc(t("Unread direct messages. Opening a conversation clears its count.")) + '">' + PING_UNREAD + "</span>" : "";
      grid.appendChild(el('<a class="proj-card chat-card" href="#/chat"><div class="swatch" style="background:#15803d">' + ic("comments") + '</div>' +
        "<h3>" + esc(t("Chat Room")) + chatPip + "</h3><p>" + esc(t("Live community chat for Decent espresso owners.")) + "</p></a>"));
      app.appendChild(grid);
      // "Other" section: Direct Messages, Blog, Docs, Commons (Summaries now lives under My settings)
      app.appendChild(el('<h2 class="section-h">' + esc(t("Other")) + "</h2>"));
      var other = el('<div class="grid"></div>');
      other.appendChild(el('<a class="proj-card dm-card" href="#/pings"><div class="swatch" style="background:#7c3aed">' + ic("envelope") + '</div>' +
        "<h3>" + esc(t("Direct Messages")) + dmPip + "</h3><p>" + esc(t("Your private conversations.")) + "</p></a>"));
      content.forEach(function (p) { other.appendChild(projCard(p)); });   // Blog, Docs
      setTimeout(function () { modEmit("home", { el: app }); }, 0);
      // Decent Commons, the community catalog (viewCommons), for everyone since 2026-12-11
      other.appendChild(el('<a class="proj-card" href="#/commons"><div class="swatch" style="background:#a8442a">' + ic("cubes") + '</div>' +
        "<h3>" + esc(t("Commons")) + "</h3><p>" + esc(t("Apps, skins, extensions, profiles, 3D prints & more.")) + "</p></a>"));
      app.appendChild(other);
      // opt-in forum sections, after "Other" — each gated by an admin setting
      // (both hidden by default; admins enable them in Adminland > Settings).
      if (SHOW_REGIONS)
        app.appendChild(joinableSection(t("Your regional forums"), regions, "region",
          t("Find regional forums"), t("Join forums for your city, country and region.")));
      if (SHOW_ROASTERS)
        app.appendChild(joinableSection(t("Your roaster forums"), roasters, "roaster",
          t("Find roaster forums"), t("Join forums for the roasters you buy from.")));
    }).catch(showError);
  }

  // =======================================================================
  // VIEW: help / feature guide
  // =======================================================================
  // Fully localized: every visible string goes through t() as clean plain text
  // (bold/kbd are wrapped around the result here, never inside the t() argument,
  // so the UI translator gets clean text). The whole UI phrase set is translated
  // blocking-with-progress at boot (ensureUiTranslated), so these labels resolve
  // synchronously here — no async re-render.
  function viewHelp() {
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Help") }]);
    clear(app);
    var nav = [
      ["forums", "Forums"], ["posting", "Posting"], ["reactions", "Reactions"],
      ["activity", "Activity & notifications"], ["bookmarks", "Bookmarks"],
      ["chat", "Chat Room"], ["dms", "Direct Messages"], ["ai", "AI assistants"],
      ["summaries", "Summaries"], ["search", "Search"], ["people", "People & privacy"]
    ];
    if (IS_ADMIN) nav.push(["members", "Members"]);   // Members is an admin-only page
    if (SHOW_REGIONS || SHOW_ROASTERS) nav.push(["optin", "Regional forums"]);
    nav.push(["languages", "Languages"], ["account", "Your account"], ["shortcuts", "Shortcuts"]);
    var H = [];
    // small builders so every t() argument stays clean plain text
    function P(s, cls) { return "<p" + (cls ? " class='" + cls + "'" : "") + ">" + esc(t(s)) + "</p>"; }
    function LI(lead, rest) { return "<li><b>" + esc(t(lead)) + "</b>" + (rest ? " — " + esc(t(rest)) : "") + "</li>"; }
    function LP(s) { return "<li>" + esc(t(s)) + "</li>"; }
    function SEC(id, emoji, title, body) { return "<section class='help-sec' id='" + id + "'><h2>" + emoji + " " + esc(t(title)) + "</h2>" + body + "</section>"; }
    // a "go to this feature" action link at the foot of a section
    function OPEN(href, label) { return "<p class='help-open'><a href='" + href + "'>" + esc(t(label)) + " →</a></p>"; }
    // a small captioned screen-capture of a feature
    function SHOT(name, cap) { return "<img class='help-shot' src='/support/dcamp/help/" + name + ".png?v=3' alt='" + esc(t(cap)) + "' loading='lazy'>" + (cap ? "<p class='help-shot-cap'>" + esc(t(cap)) + "</p>" : ""); }
    // the core boards, linked to their forums (from PROJECTS, so ids are right on dev+prod)
    var coreForums = (PROJECTS || []).filter(function (p) { return p.kind === "core"; }).map(function (p) {
      return "<li><a href='#/project/" + p.id + "'><b>" + esc(t(p.name)) + "</b></a>" + (p.description ? " — " + esc(t(p.description)) : "") + "</li>";
    }).join("");
    H.push("<div class='help'>");
    // top-right "Get the app" callout: Mac + Android download directly; iPhone/iPad needs
    // SideStep (on a Mac), so it opens the dcamp iPad tab of /downloads instead.
    var appsBox = "<aside class='help-apps'>" +
      "<div class='help-apps-title'>" + ic("mobile-screen-button") + " " + esc(t("Get the dcamp app")) + "</div>" +
      "<div class='help-apps-sub'>" + esc(t("Free for iPhone, iPad, Mac and Android.")) + "</div>" +
      "<div class='help-apps-btns'>" +
      "<a class='btn small' href='/downloads#dcamp-ipad'><i class='fab fa-apple'></i>" + esc(t("iPhone & iPad")) + "</a>" +
      "<a class='btn small' href='https://github.com/johnbuckman/dcamp-ios/releases/latest/download/dcamp-macos-latest.zip'><i class='fab fa-apple'></i>" + esc(t("Mac")) + "</a>" +
      "<a class='btn small' href='https://github.com/johnbuckman/dcamp-android/releases/latest/download/dcamp-android-latest.apk'><i class='fab fa-android'></i>" + esc(t("Android")) + "</a>" +
      "</div>" +
      "<a class='help-apps-more' href='/downloads#dcamp'>" + esc(t("Install instructions")) + " →</a>" +
      "</aside>";
    H.push(appsBox);   // floated right: the heading and intro wrap around it
    H.push("<div class='page-head'><div><h1>" + esc(t("Help")) + "</h1>" +
      "<div class='sub'>" + esc(t("Everything you can do in dcamp")) + "</div></div></div>");
    H.push(P("dcamp is the community forum for owners of Decent Espresso machines. Read and join discussions, chat live, message people privately, and get AI-written summaries of what you missed.", "help-lead"));

    // two-column body: a sticky table-of-contents sidebar + the content column
    H.push("<div class='help-body'>");
    H.push("<nav class='help-toc'>");
    nav.forEach(function (n) { H.push("<button data-target='" + n[0] + "'>" + esc(t(n[1])) + "</button>"); });
    H.push("</nav>");
    H.push("<div class='help-content'>");

    // the explainer video card, floated right opposite the first heading: the thumbnail plays
    // the YouTube video in a pop-up (privacy-enhanced youtube-nocookie player); its x hides it
    // for good (pref dcamp_vid_hidden: cookie mirror + dcamp_ui_prefs, so every device)
    var VID_YT = "CaMSjxTaBFQ";
    var vidCard = getCookie("dcamp_vid_hidden") === "1" ? "" :
      "<div class='help-vid'><button type='button' class='help-vid-hide' aria-label='" + esc(t("Hide this video")) + "'>&times;</button>" +
      "<button type='button' class='help-vid-btn' aria-label='" + esc(t("Play the dcamp video")) + "'>" +
      "<img src='/support/dcamp/help/video.jpg' srcset='/support/dcamp/help/video-640.jpg 640w, /support/dcamp/help/video.jpg 1280w' sizes='(max-width:900px) 100vw, 300px' width='1280' height='720' alt=''>" +
      "<span class='help-vid-cap'><span>" + esc(t("Watch the 4-minute tour")) + "</span><span class='help-vid-play' aria-hidden='true'><svg viewBox='0 0 24 24'><path d='M7 4.5v15l13-7.5z' fill='#fff'/></svg></span></span>" +
      "</button></div>";
    H.push(SEC("forums", ic("rectangle-list"), "Forums & threads",
      P("The home page lists every forum (discussion board). Open a forum to see its threads, newest first. A “new since your last visit” count shows what's changed since you were last here.") +
      (coreForums ? "<p class='help-sub'>" + esc(t("The core boards:")) + "</p><ul class='help-forums'>" + coreForums + "</ul>" : "") +
      "<ul>" + LI("Open a thread", "to read the original message and all of its comments.") +
      LI("Filter", "the Filter button in a forum narrows its threads to Popular (10 or more comments), ones you posted, ones you commented on, or ones you're mentioned in — and to people from the countries you pick.") +
      LI("Filter on / off", "your filter is remembered: a chip shows what it's set to, and one tap switches it off or back on without losing your choices.") +
      LI("Saved filters", "give a filter a name and save it, then pick it from the list next time.") +
      LI("Filter inside a thread", "with a country filter on, a thread hides comments from people outside those countries and tells you how many are hidden.") +
      LI("Follow a thread", "the Follow button at the top of a thread sends you its new comments. You already follow threads you started or commented on; tap Following to stop hearing about one.") +
      LI("Long threads", "very long threads show the first and the latest messages, with a “Load all messages” button in between.") +
      LI("The Problems board", "filter problem reports by Unsolved, Solved or Closed — and the person who asked (or an admin) can set a thread's status.") +
      LP("Long thread lists keep loading more as you scroll.") + "</ul>" +
      P("If you start a thread that reads like a problem, dcamp may move it to the Problems forum and tell you; a post you don't categorise gets a suggested category automatically.", "help-note") +
      SHOT("forums", "The home page: the community forums and the chat room.")).replace("<h2>", vidCard + "<h2>"));

    H.push(SEC("posting", ic("pen-nib"), "Writing posts & comments",
      P("Use New message in any forum to start a thread. Give it a subject, pick a category, and write in the rich-text editor.") +
      SHOT("thread", "A thread: the original post, with the author's machine badge.") +
      "<ul>" + LI("Rich text", "headings, lists, quotes, code, and even text colour and highlight.") +
      LI("Attachments", "drag, drop or paste in images and files — you'll watch them upload. Click an image to open it large, with next / previous and download; click a file for a menu to download it, copy a link to it, or preview it.") +
      LI("Tables, dividers & links", "insert a table (double-click to edit it later) or a divider, and paste a web link to have dcamp fill in the page's title.") +
      LI("Markdown as you type", "**bold**, *italic*, # headings, lists, > quotes and ``` code ``` turn into rich text as you type; pasted Markdown is converted too.") +
      LI("YouTube", "paste a YouTube or Shorts link and it becomes an inline player.") +
      LI("Quote & reply", "select text in a post and choose “Quote & reply” to bring it into your comment as a quote.") +
      LI("Drafts are kept", "an unsent message, comment, chat line or direct message is saved if you leave, and restored when you come back.") +
      LI("A link to any post", "click a post or comment's time, or use “Link to this”, to copy a direct link to it.") +
      LI("Derek may already have an answer", "when a new post reads like a question or problem, dcamp first shows what Derek found in the community. Read it, then post anyway or skip posting if it solved things.") +
      LI("Off-topic comments", "if your comment seems to belong somewhere else, dcamp offers to move it into a new thread of its own. Nothing moves unless you say yes.") +
      LI("@mentions", "type @ to mention someone; they're notified and it appears in their summaries.") +
      LI("Subject helper", "if your subject doesn't describe the post well, dcamp suggests a clearer one you can accept or keep.") +
      LI("Comments", "reply on any thread; press ⌘↵ to post. New comments appear as people add them, and a marker shows what's new since your last visit.") +
      LI("Edit, delete, pin", "change or remove your own posts (deletes aren't permanent), pin a key reply to the top, and use “Link to this” for a direct link.") + "</ul>" +
      P("Your posts are cross-posted to the Decent Basecamp so the whole community sees them. You can optionally link your Basecamp account once to post under your own name; otherwise your posts are shared there as “dcamp”.", "help-note")));

    H.push(SEC("reactions", ic("thumbs-up"), "Reactions & boosts",
      P("React to any message or comment with an emoji — or a short word or two of your own. Reactions appear under the item; pick from categories or search the emoji picker, and hover a reaction to see who left it.") +
      P("Reactions on your own posts and comments are gathered on one page — open it from the “Reactions on your posts” row in New, or from Recent activity — listing who reacted, newest first, over the past 30 days.") +
      SHOT("reactions", "Emoji reactions on a post, each with a count.")));

    H.push(SEC("activity", ic("bell"), "Activity & notifications",
      P("dcamp keeps track of what's happened that involves you, so you don't have to hunt for it.") +
      "<ul>" + LI("The bell", "the bell at the top shows a red count of unread items. Open it to see them; click one to go there and mark it read, or use Mark all read.") +
      LI("New", "the New button on the home page, beside Summarize, shows a red count of topics with posts you haven't read. Click it for the list: each topic with its unread count, opening at the first reply you haven't read, plus unread mentions of you, direct messages and new reactions on your posts. “Mark read” on a row (or “Mark all read”) clears it without opening it.") +
      LI("Keep New in the sidebar", "use “Show in sidebar” to keep New alongside whatever you're reading: click a row to open it, and work your way down the list.") +
      LI("Recent activity", "a full list of mentions of you, replies to your threads and to threads you follow, direct messages and reactions, with unread ones marked. Open it from “See all activity” in the bell; “Show in sidebar” keeps it alongside whatever you're reading.") +
      LI("Read as you go", "anything you open is marked read, and replies in the same thread are grouped into one line.") +
      LI("New topics", "if you'd like to hear about every new thread, turn on “When someone starts a new topic” in My settings — with or without new Problems. It's off unless you choose it.") + "</ul>" +
      OPEN("#/activity", "Open Recent activity")));

    H.push(SEC("bookmarks", ic("bookmark"), "Bookmarks",
      P("Save any post or comment to come back to later.") +
      "<ul>" + LI("Bookmark", "choose “Bookmark” in the ⋯ menu of a post or comment; “Remove bookmark” in the same menu takes it off.") +
      LI("Your latest", "the bookmark icon at the top lists your most recent bookmarks, each with a remove button.") +
      LI("See all bookmarks", "opens the full list, which you can also keep in the sidebar while you read.") + "</ul>" +
      OPEN("#/bookmarks", "Open Bookmarks")));

    H.push(SEC("chat", ic("comments"), "Chat Room",
      P("The Chat Room is live, free-flowing community chat for Decent owners. Lines are rich text and support @mentions and pasted images; press ⌘↵ to send, and “Link to this” copies a direct link to any line.") +
      SHOT("chat", "Live community chat, with each person's machine.") +
      OPEN("#/chat", "Open the Chat Room")));

    H.push(SEC("dms", ic("envelope"), "Direct Messages",
      P("Have private conversations with one or more people.") +
      SHOT("dms", "Starting a conversation — message anyone, or ask the Derek answerbot.") +
      "<ul>" + LI("Start a conversation", "and invite people by name or email (up to 50).") +
      LI("Add or remove people", "invite more later — choosing how much past history they can see — or take someone out of a group.") +
      LI("Archive", "a conversation to tuck it out of the way; it comes back when there's new activity.") +
      LI("Pick up where you left off", "unread conversations are badged, and dcamp reopens your last one.") +
      LI("Ask Derek", "the espresso-savvy AI answerbot, right inside a direct message.") + "</ul>" +
      OPEN("#/pings", "Open Direct Messages")));

    H.push(SEC("ai", ic("wand-magic-sparkles"), "AI assistants",
      P("dcamp has two espresso-savvy AI assistants, Derek and AI. Start a one-on-one direct message with one, or @mention it in a thread, comment or chat line to bring it into the conversation. @deepseek still reaches the AI assistant too.") +
      "<ul>" + LP("They can draw on the whole community forum to answer, and reply in whatever language you're reading in.") +
      LP("Their replies stream in as they're written.") +
      LP("An assistant only joins when you @mention it (or in a one-on-one conversation with it) — it won't chime in uninvited.") + "</ul>"));

    H.push(SEC("summaries", ic("receipt"), "Summaries",
      P("Get an AI-written overview of what happened in dcamp, so you can catch up fast.") +
      P("Look for the “Summarize” button on the home page, in any forum, on a thread and in the Chat Room — it sums up just that place, either since your last visit or over the past few days, and you can pin a summary to the side to keep it with you while you read.") +
      SHOT("summaries", "A weekly summary, with mentions of you called out.") +
      "<ul>" + LP("Choose a period — daily, weekly or monthly — and which sources to include.") +
      LP("Mentions of you are called out separately.") +
      LP("Turn on email summaries to receive them regularly in your language, or email yourself a sample now.") + "</ul>" +
      OPEN("#/summaries", "Open Summaries")));

    H.push(SEC("search", ic("magnifying-glass"), "Search",
      P("Search across messages, comments, chat and direct messages with the magnifying glass at the top.") +
      "<ul>" + LP("Filter by type (messages, comments, chat, DMs), forum and person — or tick “Experts only” to see answers from the community's most experienced members.") +
      LP("The best matches come first; “Show more results…” reveals the weaker ones.") +
      LP("“Ask Derek about …” gets the AI assistant's answer to your search, right on the results page.") +
      LP("Sort by relevance or by most recent, and limit how far back to look.") +
      LP("The address updates as you type, so any search can be bookmarked or shared.") + "</ul>" +
      SHOT("search", "Search results, with type, forum and people filters.")));

    H.push(SEC("people", ic("shield-halved"), "People & privacy",
      P("Click anyone's name or avatar to open their card — their recent activity, their machine, and a button to message them directly.") +
      "<ul>" + LI("Mute someone", "hides their messages, comments, chat and direct messages from you, and stops them notifying you; unmute any time from My settings.") +
      LI("Report someone", "sends a private note to the moderators if a person is being abusive.") +
      LI("Mute a thread", "every notification email has a link to stop notifying you about that particular thread.") + "</ul>"));

    if (IS_ADMIN)   // the Members page is admin-only, so only admins see this section
      H.push(SEC("members", ic("users"), "Members & who can post",
        P("The Members page lists everyone with a dcamp account; search by name or email.") +
        "<ul>" + LP("Decent machine owners can post and comment — their machine is shown.") +
        LP("Everyone else has read-only access.") +
        LP("Click anyone's name or avatar to see their recent activity or send them a direct message.") + "</ul>"));

    if (SHOW_REGIONS || SHOW_ROASTERS)
      H.push(SEC("optin", ic("location-dot"), "Regional & roaster forums",
        P("Beyond the core boards you can join forums for your city, country or region, and for the coffee roasters you buy from — each with its own thread board and chatroom. Don't see yours? Request a region or suggest a roaster for us to add.")));

    H.push(SEC("languages", ic("language"), "Languages",
      P("Pick your language from the globe icon at the top. The interface and other members' posts are translated automatically, so you can take part in your own language.") +
      P("Every translated post has its own “originally in … / show in …” button, so you can read any post exactly as it was written and switch back at any time.", "help-note") +
      SHOT("languages", "Switch language from the globe menu at the top.")));

    H.push(SEC("account", ic("gear"), "Your account",
      P("Click your picture (top right) for My settings, Mark all read, links back to /support and the Decent Website, and log out. My settings is where you manage:") +
      "<ul>" + LI("Your profile", "your display name, a short line about you, your picture, and your city and country — which you can choose to show on your card.") +
      LI("Your email", "change the email you sign in with; it updates your Decent account too.") +
      LI("Appearance", "Light, Dark, or System to follow your device.") +
      LI("Notifications", "for @mentions, direct messages, and replies to your posts and threads — as a popup inside dcamp, an email, or both — plus new topics in the bell.") +
      LI("Email summaries", "the regular catch-up emails described above.") +
      LI("Muted people", "review everyone you've muted, and unmute them.") +
      LI("Close your account", "takes you out of search and the member list; it's reversible — signing back in reopens it.") + "</ul>"));

    H.push(SEC("shortcuts", ic("keyboard"), "Keyboard shortcuts",
      "<ul><li><kbd>Esc</kbd> — " + esc(t("go back: from a thread to its forum, or from any page back to the Forums home.")) + "</li>" +
      "<li><kbd>←</kbd> / <kbd>→</kbd> — " + esc(t("previous / next thread while reading one.")) + "</li>" +
      "<li><kbd>⌘</kbd><kbd>↵</kbd> — " + esc(t("post a comment, chat line or direct message.")) + "</li></ul>"));

    H.push("</div></div></div>");   // close .help-content, .help-body, .help
    var wrap = el(H.join(""));
    app.appendChild(wrap);
    // TOC links → smooth-scroll to the section (no hash change, so routing is untouched)
    Array.prototype.forEach.call(wrap.querySelectorAll(".help-toc button"), function (b) {
      b.addEventListener("click", function () {
        var s = wrap.querySelector("#" + b.getAttribute("data-target"));
        if (s) s.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    var vid = wrap.querySelector(".help-vid");
    if (vid) {
      vid.querySelector(".help-vid-hide").addEventListener("click", function () {
        vid.remove();
        setCookie("dcamp_vid_hidden", "1", 3650);
        prefPush("dcamp_vid_hidden", "1");
      });
      var vb = vid.querySelector(".help-vid-btn");
      vb.addEventListener("click", function () {
        var o = el("<div class='help-vid-pop' role='dialog' aria-modal='true' aria-label='" + esc(t("Play the dcamp video")) + "'>" +
          "<div class='help-vid-box'><button type='button' class='help-vid-x' aria-label='" + esc(t("Close")) + "'>&times;</button>" +
          "<iframe src='https://www.youtube-nocookie.com/embed/" + VID_YT + "?autoplay=1&rel=0&hl=" + encodeURIComponent(LANG) + "&cc_lang_pref=" + encodeURIComponent(LANG) +
          "' title='" + esc(t("Play the dcamp video")) + "' allow='autoplay; encrypted-media; picture-in-picture; fullscreen' allowfullscreen></iframe></div></div>");
        function close() { o.remove(); window.removeEventListener("keydown", key, true); vb.focus(); }
        function key(e) { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); close(); } }
        o.addEventListener("click", function (e) { if (e.target === o || e.target.closest(".help-vid-x")) close(); });
        window.addEventListener("keydown", key, true);   // window capture runs before dcamp's Esc = "go back" (document)
        document.body.appendChild(o);
        o.querySelector(".help-vid-x").focus();
      });
    }
  }

  // "request a forum we don't have yet" panel → admin approval queue.
  function findRequestPanel(kind, isRegion) {
    var panel = el('<div class="find-request"></div>');
    panel.appendChild(el('<h2 class="section-h">' + esc(isRegion ? t("Request a region") : t("Suggest a roaster")) + "</h2>"));
    var hint = el('<div class="find-empty">' + esc(isRegion
      ? t("Don't see your city or country? Ask us to add it — an admin reviews new regions.")
      : t("Buying from a roaster we don't list? Suggest it — an admin reviews new roasters.")) + "</div>");
    panel.appendChild(hint);
    var form = el('<div class="req-form"></div>');
    var name = el('<input class="input" placeholder="' + esc(isRegion ? t("Region name (e.g. Lyon)") : t("Roaster name")) + '">');
    form.appendChild(name);
    var scope, city, country, website;
    if (isRegion) {
      scope = el('<select class="input"><option value="city">' + esc(t("City")) + '</option><option value="metro">' + esc(t("Metro area")) +
        '</option><option value="country">' + esc(t("Country")) + "</option></select>");
      country = el('<input class="input" maxlength="2" placeholder="' + esc(t("Country code (e.g. FR)")) + '" style="text-transform:uppercase">');
      form.appendChild(scope); form.appendChild(country);
    } else {
      city = el('<input class="input" placeholder="' + esc(t("City")) + '">');
      country = el('<input class="input" maxlength="2" placeholder="' + esc(t("Country code (e.g. HK)")) + '" style="text-transform:uppercase">');
      website = el('<input class="input" placeholder="' + esc(t("Website (optional)")) + '">');
      form.appendChild(city); form.appendChild(country); form.appendChild(website);
    }
    var btn = el('<button class="btn primary small">' + esc(isRegion ? t("Request region") : t("Suggest roaster")) + "</button>");
    btn.addEventListener("click", function () {
      if (!name.value.trim()) { name.focus(); return; }
      btn.disabled = true;
      var call = isRegion
        ? api("region_request", { name: name.value.trim(), scope: scope.value, country: country.value.trim() }, "POST")
        : api("roaster_request", { name: name.value.trim(), city: city.value.trim(), country: country.value.trim(), website: website.value.trim() }, "POST");
      call.then(function (r) {
        btn.disabled = false;
        toast(r.duplicate ? t("That one's already on our list — thanks!") : t("Thanks! An admin will review it."));
        name.value = ""; if (city) city.value = ""; if (country) country.value = ""; if (website) website.value = "";
      }).catch(function (e) { btn.disabled = false; toast(e.message || t("Could not send the request")); });
    });
    form.appendChild(btn);
    panel.appendChild(form);
    return panel;
  }

  // =======================================================================
  // VIEW: discover & join opt-in forums (regional / roaster)
  // =======================================================================
  function viewFind(kind) {
    var isRegion = kind !== "roaster";
    // the feature can be hidden by an admin; don't expose the discover page via a direct URL
    if ((isRegion && !SHOW_REGIONS) || (!isRegion && !SHOW_ROASTERS)) { go("/"); return; }
    var title = isRegion ? t("Find regional forums") : t("Find roaster forums");
    var blurb = isRegion ? t("Join forums for your city, country and region.")
                         : t("Join forums for the roasters you buy from.");
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: title }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + esc(title) + '</h1><div class="sub">' + esc(blurb) + "</div></div></div>"));
    // location context (region only): "Based on Paris, France — change in settings"
    if (isRegion) {
      api("location_get").then(function (l) {
        if (l && l.located) {
          var where = [l.city, l.country_code].filter(Boolean).join(", ");
          var note = el('<div class="find-loc">' + ic("location-dot") + " " + esc(t("Suggestions based on your location:")) + " " + esc(where) +
            ' · <a href="#" class="find-loc-edit">' + esc(t("change")) + "</a></div>");
          note.querySelector(".find-loc-edit").addEventListener("click", function (e) { e.preventDefault(); openSettings(); });
          app.insertBefore(note, app.querySelector(".grid"));
        }
      }).catch(function () {});
    }
    var holder = el('<div class="grid"></div>');
    holder.appendChild(el('<div class="find-empty">' + esc(t("Loading…")) + "</div>"));
    app.appendChild(holder);
    app.appendChild(findRequestPanel(kind, isRegion));
    api("projects_discover", { kind: kind }).then(function (d) {
      clear(holder);
      if (!d.projects.length) {
        holder.appendChild(el('<div class="find-empty">' + esc(t("Nothing to join here yet.")) + "</div>"));
        return;
      }
      d.projects.forEach(function (p) {
        var card = el('<div class="proj-card discover-card' + (p.suggested ? " suggested" : "") + '"></div>');
        card.appendChild(el('<div class="swatch" style="background:' + esc(p.color) + '">' + esc(swatchText(p)) + "</div>"));
        var h = el("<h3>" + esc(t(p.name)) + "</h3>");
        if (p.suggested && p.reason) { h.appendChild(el('<span class="sugg-pill">' + esc(t(p.reason)) + "</span>")); }
        card.appendChild(h);
        card.appendChild(el("<p>" + esc(p.description ? t(p.description) : "") + "</p>"));
        var btn = el('<button class="btn primary small join-btn">' + esc(t("Join")) + "</button>");
        btn.addEventListener("click", function () {
          btn.disabled = true;
          api("project_join", { id: p.id }, "POST").then(function () {
            toast(t("Joined") + " " + p.name);
            card.remove();
            if (!holder.querySelector(".discover-card")) holder.appendChild(el('<div class="find-empty">' + esc(t("Nothing to join here yet.")) + "</div>"));
          }).catch(function (e) { btn.disabled = false; toast(e.message || t("Could not join")); });
        });
        card.appendChild(btn);
        holder.appendChild(card);
      });
    }).catch(showError);
  }

  // =======================================================================
  // VIEW: Summaries — a per-user DeepSeek digest across chosen sources +
  // period, with saved prefs and an optional regular email.
  // =======================================================================
  function viewSummaries() {
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("My settings"), href: "#/settings" }, { label: t("Summaries by email") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("receipt") + " " + esc(t("Summaries by email")) + '</h1><div class="sub">' +
      esc(t("Read an overview of what's happened here recently.")) + "</div></div></div>"));
    var box = el('<div class="composer flat sum-panel"></div>');

    // --- time period (Day / Week / Month) — also the email cadence ---
    var periodSel = "week", loaded = false, sampleTimer = null;
    // re-enable the "email a sample" button (on any setting change / after 60s)
    function enableSample() { if (sampleTimer) { clearTimeout(sampleTimer); sampleTimer = null; } if (typeof sampleBtn !== "undefined" && sampleBtn) sampleBtn.disabled = false; }
    // hide the shown summary once it's stale (period/sources changed)
    function hideSummary() { if (typeof out !== "undefined" && out) out.innerHTML = ""; LAST_SUMMARY = null; }
    var pwrap = el('<div class="sum-field"><label>' + esc(t("Time period")) + '</label><div class="sum-btns period-btns"></div></div>');
    var pbtns = {};
    [["day", t("Daily")], ["week", t("Weekly")], ["month", t("Monthly")]].forEach(function (pp) {
      var b = el('<button class="btn small">' + esc(pp[1]) + "</button>");
      pbtns[pp[0]] = b;
      b.addEventListener("click", function () { if (periodSel !== pp[0]) hideSummary(); periodSel = pp[0]; paintPeriods(); saveProse(); enableSample(); paintSubStatus(); });
      pwrap.querySelector(".period-btns").appendChild(b);
    });
    function paintPeriods() { Object.keys(pbtns).forEach(function (k) { pbtns[k].classList.toggle("primary", k === periodSel); }); }

    // --- sources: the 4 forums + Chat Room ---
    var swrap = el('<div class="sum-field"><label>' + esc(t("Include")) + '</label><div class="sum-sources"></div></div>');
    var srcDefs = [];
    PROJECTS.forEach(function (p) { srcDefs.push({ token: String(p.id), label: t(p.name) }); });
    srcDefs.push({ token: "chat", label: t("Chat Room") });
    // first-visit default = General Forum only (fall back to the first forum)
    var genForum = PROJECTS.filter(function (p) { return p.name === "General Forum"; })[0] || PROJECTS[0];
    var defaultToken = genForum ? String(genForum.id) : null;
    var srcLabelMap = {};
    srcDefs.forEach(function (s) { srcLabelMap[s.token] = s.label; });
    var srcBoxes = {};
    srcDefs.forEach(function (s) {
      var lab = el('<label class="sum-src"><input type="checkbox"> <span>' + esc(s.label) + "</span></label>");
      srcBoxes[s.token] = lab.querySelector("input");
      srcBoxes[s.token].addEventListener("change", function () { hideSummary(); saveProse(); enableSample(); paintSubStatus(); });
      swrap.querySelector(".sum-sources").appendChild(lab);
    });
    function selectedSources() { return Object.keys(srcBoxes).filter(function (k) { return srcBoxes[k].checked; }); }

    // --- generate + output ---
    var genBtn = el('<button class="btn primary sum-go">' + esc(t("Summarize")) + "</button>");
    var out = el('<div class="summary-out"></div>');
    genBtn.addEventListener("click", function () {
      var src = selectedSources();
      if (!src.length) { out.innerHTML = '<div class="summary-box err">' + esc(t("Choose at least one source to summarise.")) + "</div>"; return; }
      var sumTitle = { day: t("Daily Summary of dcamp"), week: t("Weekly Summary of dcamp"), month: t("Monthly Summary of dcamp") }[periodSel] || t("Summary of dcamp");
      // Build the shown HTML from a poll payload (used both mid-stream and at the end).
      function compose(d) {
        var html = "";
        if (d.mine) html += '<div class="summary-box mine"><div class="summary-h">' + esc(t("You were mentioned:")) + "</div>" + d.mine + "</div>";
        if (d.summary) html += '<div class="summary-box"><div class="summary-h">' + esc(sumTitle) + "</div>" + d.summary + "</div>";
        return html;
      }
      // Streaming (item: summaries were slow and people gave up). Show a progress
      // bar + a live "Reading/Writing <source> (i/n)" status; cached sources pop in
      // instantly, uncached ones stream. The running summary fills in below the bar.
      out.innerHTML = '<div class="summary-prog"><div class="sum-prog-status">' + esc(t("Summarizing…")) +
        '</div><div class="sum-prog-track"><div class="sum-prog-bar"></div></div></div><div class="summary-live"></div>';
      var statusEl = out.querySelector(".sum-prog-status"), barEl = out.querySelector(".sum-prog-bar"), liveEl = out.querySelector(".summary-live");
      genBtn.disabled = true;
      function done() { genBtn.disabled = false; }
      function fail(e) { done(); out.innerHTML = '<div class="summary-box err">' + esc((e && e.message) || t("Summary failed")) + "</div>"; }
      api("summary_stream_start", { sources: src.join(","), period: periodSel }, "POST").then(function (s) {
        if (!s || !s.token) { fail(); return; }
        var tries = 0;
        var poll = setInterval(function () {
          if (++tries > 430) { clearInterval(poll); fail(); return; }   // ~5min ceiling @700ms
          api("summary_stream_poll", { token: s.token }).then(function (d) {
            if (!d) return;
            if (d.error) { clearInterval(poll); fail({ message: d.error }); return; }
            if (d.done) {
              clearInterval(poll); done();
              var html = compose({ mine: d.mine, summary: d.summary });
              out.innerHTML = html; collapsifySummary(out);
              LAST_SUMMARY = { sig: src.join(",") + "|" + periodSel, html: html };   // survive back/forward (raw, pre-collapse)
              return;
            }
            if (barEl) barEl.style.width = Math.max(6, +d.pct || 0) + "%";
            if (statusEl) {
              if (d.label && d.n) statusEl.textContent = (d.phase === "writing" ? t("Writing") : t("Reading")) + " · " + d.label + " (" + d.idx + "/" + d.n + ")";
              else statusEl.textContent = t("Summarizing…");
            }
            if (liveEl) liveEl.innerHTML = compose({ mine: d.mine, summary: d.summary });
          }).catch(function (e) { clearInterval(poll); fail(e); });
        }, 700);
      }).catch(fail);
    });

    // --- email toggle (sends on the chosen period as the cadence) ---
    var emailWrap = el('<label class="sum-email"><input type="checkbox"> <span>' + esc(t("Send this regularly by email")) + "</span></label>");
    var emailBox = emailWrap.querySelector("input");
    var emailHint = el('<div class="sum-email-hint">' + esc(t("You'll get this summary by email — daily, weekly or monthly to match the time period above. Weekly messages are sent Monday morning, and monthly messages are sent on the 1st of each month.")) + "</div>");
    emailBox.addEventListener("change", function () { saveProse(); enableSample(); paintSubStatus(); });
    // one-off "send me a sample right now" (independent of the toggle).  Once
    // pressed it greys out and stays disabled until a setting above changes, the
    // page is reloaded, or 60s pass — so a burst of clicks can't spam emails.
    var sampleBtn = el('<button class="btn small sum-sample">' + ic("envelope") + " " + esc(t("Email me a sample now")) + "</button>");
    sampleBtn.addEventListener("click", function () {
      if (sampleBtn.disabled) return;
      var src = selectedSources();
      if (!src.length) { toast(t("Choose at least one source to summarise.")); return; }
      sampleBtn.disabled = true;
      if (sampleTimer) clearTimeout(sampleTimer);
      sampleTimer = setTimeout(enableSample, 60000);
      api("summary_email_sample", { sources: src.join(","), period: periodSel }, "POST").then(function (r) {
        toast(t("Sample summary emailed to") + " " + (r.email || ""));
      }).catch(function (e) { toast(e.message || t("Could not send the email")); enableSample(); });
    });

    // A clear banner at the top of the page: are you currently subscribed, and to
    // what?  (The email checkbox alone left people unsure whether it was on.)
    var subStatus = el('<div class="sum-sub-status"></div>');
    var PERIOD_LABEL = { day: t("Daily"), week: t("Weekly"), month: t("Monthly") };
    function paintSubStatus() {
      if (emailBox.checked) {
        var names = selectedSources().map(function (k) { return srcLabelMap[k] || k; });
        subStatus.className = "sum-sub-status on";
        subStatus.innerHTML = ic("circle-check") + " <strong>" + esc(t("You're subscribed to email summaries.")) + "</strong> "
          + esc((PERIOD_LABEL[periodSel] || "") + (names.length ? " · " + names.join(", ") : ""));
      } else {
        subStatus.className = "sum-sub-status off";
        subStatus.innerHTML = ic("circle") + " " + esc(t("You're not subscribed to email summaries — tick the box below to start."));
      }
    }
    box.appendChild(subStatus);
    box.appendChild(pwrap); box.appendChild(swrap);
    box.appendChild(el('<div class="sum-actions"></div>')).appendChild(genBtn);
    box.appendChild(out);
    box.appendChild(el('<hr class="set-sep">'));
    box.appendChild(emailWrap); box.appendChild(emailHint); box.appendChild(sampleBtn);
    app.appendChild(box);

    // persist the selection (a permanent part of the user's identity)
    function saveProse() {
      if (!loaded) return;
      api("summary_prefs_save", { sources: selectedSources().join(","), period: periodSel, email_enabled: emailBox.checked ? 1 : 0 }, "POST").catch(function () {});
    }

    // load saved prefs (first visit -> only General Forum checked, weekly, email off)
    api("summary_prefs_get").then(function (p) {
      periodSel = p.period || "week";
      var saved = (p.sources || "").split(",").filter(Boolean);
      var first = saved.length === 0;
      Object.keys(srcBoxes).forEach(function (k) { srcBoxes[k].checked = first ? (k === defaultToken) : saved.indexOf(k) >= 0; });
      emailBox.checked = p.email_enabled == 1;
      paintPeriods();
      paintSubStatus();
      loaded = true;
      // restore the last-shown summary (e.g. after following a link + Back) if it
      // still matches the current selection
      if (LAST_SUMMARY && LAST_SUMMARY.sig === selectedSources().join(",") + "|" + periodSel) { out.innerHTML = LAST_SUMMARY.html; collapsifySummary(out); }
    }).catch(function () { Object.keys(srcBoxes).forEach(function (k) { srcBoxes[k].checked = (k === defaultToken); }); paintPeriods(); paintSubStatus(); loaded = true; });
  }

  // =======================================================================
  // VIEW: forum (message list)
  // =======================================================================
  var LIST_OBS = null;   // infinite-scroll observer for the current project list
  function viewProject(pid, autoWin) {
    var PAGE = 30;
    // The Problems board filters by status (Unsolved default); other boards don't.
    var curProj = (PROJECTS || []).filter(function (p) { return String(p.id) === String(pid); })[0];
    var isProblems = !!(curProj && curProj.name === "Problems");
    var st = { offset: 0, total: 0, loading: false, status: isProblems ? "unsolved" : "" };
    // The involvement + countries filter lives in FORUM_FILTER (persisted, gated by
    // its on/off flag); forumFilterParams() yields the applied query params.
    function rowFor(m) {
      var rc = m.recent_comment;
      // first column = thumbnail of the first media in the thread, else author avatar
      var _thsc = m.thumb && m.thumb.src ? dcScale(m.thumb.src, 240) : "";
      var firstCol = (m.thumb && m.thumb.src)
        ? '<span class="row-thumb t-' + m.thumb.type + '"><img src="' + esc(_thsc) +
          '" loading="lazy" alt="" data-full="' + esc(m.thumb.src) + '"></span>'
        : avatar(m.author, "");
      var rowEl = el(
        '<a class="msg-row" href="#/message/' + m.id + '">' + firstCol +
        '<div class="body">' +
        '<div class="titleline">' + (m.pinned == 1 ? '<span class="pin" title="Pinned">' + ic("thumbtack") + '</span>' : "") +
        "<h3>" + esc(m.subject) + "</h3>" + catPill(m.category_emoji, m.category_name) + "</div>" +
        (m.preview ? '<div class="row-preview">' + esc(m.preview) + "</div>" : "") +
        (rc ? '<div class="row-comment"><b>' + esc(t("Recent comment by")) + " " + esc(rc.author) + ':</b> <span class="rc-text">' + esc(rc.text) + "</span></div>" : "") +
        '<div class="sub"><span>' + esc(m.author.name) + ownerBadge(m.author) + "</span><span class=\"dot\">·</span><span>" + ago(m.created_at) + "</span>" +
        (m.comment_count > 0 ? '<span class="dot">·</span><span class="count-bubble">' + ic("comment") + " " + esc(tn(m.comment_count == 1 ? "{n} comment" : "{n} comments", m.comment_count)) + "</span>" : "") +
        "</div></div></a>");
      translateRow(rowEl, m);   // progressive: subject + body excerpt + recent comment
      // thumbnail fallback: resized variant -> full original -> mark broken
      var _th = rowEl.querySelector(".row-thumb img");
      if (_th) _th.onerror = function () {
        var full = this.getAttribute("data-full");
        if (full && this.src.indexOf("/support/dcamp/img?") >= 0) { this.src = full; }
        else { this.onerror = null; this.closest(".row-thumb").classList.add("broken"); }
      };
      return rowEl;
    }
    var projTok = CUR_TOKEN;
    prepareTranslation(app, "project", pid).then(function () {
    if (CUR_TOKEN !== projTok) return;   // navigated away while the board translated
    Promise.all([api("messages", Object.assign({ project_id: pid, offset: 0, limit: PAGE, status: st.status }, forumFilterParams())), api("categories", { project_id: pid })]).then(function (res) {
      var d = res[0]; CATS = res[1].categories;
      st.total = d.total;
      NAV = { ids: [], project: String(pid) };   // grows as pages load (← → keyboard nav)
      var proj = PROJECTS.filter(function (p) { return String(p.id) === String(pid); })[0] || { id: pid, name: "Forum", color: "#16a34a" };
      setCrumbs([{ label: t("Home"), href: "#/" }, { label: t(proj.name) }]);
      clear(app);

      var head = el('<div class="page-head"></div>');
      var titleCol = el('<div></div>');
      var titleRow = el('<div class="title-row"></div>');
      titleRow.appendChild(el('<h1>' + ic(swatchIcon(proj)) + " " + esc(t(proj.name)) + "</h1>"));
      titleCol.appendChild(titleRow);
      var sb = summarizeBar(d.last_visit, function (win, peek) {
        return api("forum_summary", Object.assign({ project_id: pid, peek: peek ? 1 : 0 }, win));
      }, { pinInfo: { action: "forum_summary", params: { project_id: pid }, label: t(proj.name) },
           urlBase: "/dcamp/" + boardSlug(pid) + "/summary", baseUrl: "/dcamp/" + boardSlug(pid) + "/", autoWin: autoWin });
      titleCol.appendChild(sb.bar);
      setTimeout(function () { if (CUR_TOKEN === projTok) modEmit("project", { id: String(pid), el: app, head: head, project: { id: String(proj.id), name: proj.name, kind: proj.kind || "core" } }); }, 0);
      head.appendChild(titleCol);
      var actions = el('<div class="head-actions"></div>');
      if (CAN_POST && proj.no_new_topics != 1) {   // read-only viewers (non-owners) never see a compose affordance; Blog/Docs topics come from the articles
        var newBtn = el('<button class="btn primary">＋ ' + esc(t("New message")) + "</button>");
        newBtn.addEventListener("click", function () { go("/project/" + pid + "/new"); });
        actions.appendChild(newBtn);
      }
      if (proj.kind === "sale") actions.appendChild(el('<a class="btn primary" href="/bazaar/sell">' + esc(t("Sell your machine")) + "</a>"));   // the form is a Bazaar page (lib/bazaar.tcl)
      // The forum filter: a single "Filter" button opening a popup with the
      // involvement choices (Popular / I posted / I commented / I'm mentioned) +
      // Clear, a search-as-you-type Countries multiselect, and named saved filters.
      // Everything edits the persistent FORUM_FILTER selection; any change turns the
      // filter on (a selection means applied), and Clear turns it off + empties it.
      function makeMineChooser() {
        // Same control as the thread chip: with a selection it shows the active
        // filter (tap to edit) + a Filter on/off toggle (tap to flip); with no
        // selection it's a plain "Filter" button that opens the popup to make one.
        var ctl = el('<span class="filter-ctl"></span>');
        function onApply() { render(); reload(); }
        function render() {
          clear(ctl);
          if (!forumFilterSelected()) {
            var b = el('<button class="btn subtle filter-btn" type="button" title="' + esc(t("Filter threads")) + '">' + ic("filter") + " " + esc(t("Filter")) + "</button>");
            b.addEventListener("click", function () { openFilterPopup(b, onApply); });
            ctl.appendChild(b);
            return;
          }
          var chip = el('<div class="thread-filter' + (FORUM_FILTER_ON ? " on" : " off") + '">' +
            '<button class="tf-edit" type="button" title="' + esc(t("Edit filter")) + '">' + ic("filter") +
            '<span class="tf-lbl">' + esc(forumFilterLabel(FORUM_FILTER)) + "</span></button>" +
            '<button class="tf-toggle" type="button">' + esc(FORUM_FILTER_ON ? t("Filter on") : t("Filter off")) + "</button></div>");
          chip.querySelector(".tf-edit").addEventListener("click", function () { openFilterPopup(chip, onApply); });
          chip.querySelector(".tf-toggle").addEventListener("click", function () {
            FORUM_FILTER_ON = !FORUM_FILTER_ON; saveForumFilter(); onApply();
          });
          ctl.appendChild(chip);
        }
        render();
        return ctl;
      }
      var filterRow = el('<div class="filter-row"></div>');
      // On Problems, the status chooser (Unsolved/Solved/…/All) sits to the LEFT
      // of the involvement chooser; the two filters compose (e.g. Solved + I posted).
      if (isProblems) {
        var STATUSES = [["unsolved", t("Unsolved"), "circle-dot"], ["solved", t("Solved"), "circle-check"], ["notaproblem", t("Closed"), "circle-xmark"], ["all", t("All"), "list"]];
        var statusSeg = el('<div class="seg-filter" role="tablist" title="' + esc(t("Filter by status")) + '"></div>');
        STATUSES.forEach(function (pair) {
          var b = el('<button class="seg-btn' + (pair[0] === st.status ? " active" : "") + '" role="tab">' + ic(pair[2]) + esc(pair[1]) + "</button>");
          b.addEventListener("click", function () {
            if (st.status === pair[0]) return;
            st.status = pair[0];
            statusSeg.querySelectorAll(".seg-btn").forEach(function (x) { x.classList.remove("active"); });
            b.classList.add("active");
            reload();
          });
          statusSeg.appendChild(b);
        });
        filterRow.appendChild(statusSeg);
      }
      filterRow.appendChild(makeMineChooser());
      actions.appendChild(filterRow);
      head.appendChild(actions);
      app.appendChild(head); app.appendChild(sb.out); attachGutterResize();

      var list = el('<div class="msg-list"></div>');
      var empty = el('<div class="empty" style="display:none"></div>');
      var sentinel = el('<div class="list-sentinel"></div>');
      list.appendChild(empty); list.appendChild(sentinel);
      app.appendChild(list);

      function showEmpty() {
        empty.style.display = st.total === 0 ? "" : "none";
        var ff = forumFilterParams();
        if (ff.countries) {
          empty.innerHTML = esc(proj.kind === "sale" ? t("No machines are for sale in the selected countries right now.") : t("No threads here from the selected countries yet."));
        } else if (ff.popular) {
          empty.innerHTML = esc(t("No threads with 10 or more comments yet."));
        } else if (ff.mine) {
          empty.innerHTML = esc({ posted: t("You haven't posted any threads here yet."), commented: t("You haven't commented on any threads here yet."), mentioned: t("No threads here mention you yet.") }[ff.mine] || t("Nothing here yet."));
        } else if (isProblems && st.status && st.status !== "all") {
          var lbl = { unsolved: t("Unsolved"), solved: t("Solved"), notaproblem: t("Closed") }[st.status] || "";
          empty.innerHTML = esc(t("No")) + " <b>" + esc(lbl.toLowerCase()) + "</b> " + esc(t("posts."));
        } else {
          empty.innerHTML = esc(t("No messages yet.")) + "<br>" + esc(proj.kind === "sale" ? t("No machines are for sale right now. Please look again soon.") : t("Start the conversation with the first post."));
        }
        sentinel.style.display = st.offset >= st.total ? "none" : "";
      }
      function appendPage(msgs) {
        msgs.forEach(function (m) { cacheMsg(m); list.insertBefore(rowFor(m), sentinel); NAV.ids.push(String(m.id)); });
        st.offset += msgs.length;
      }
      function loadMore() {
        if (st.loading || st.offset >= st.total) return;
        st.loading = true; sentinel.classList.add("loading");
        api("messages", Object.assign({ project_id: pid, offset: st.offset, limit: PAGE, status: st.status }, forumFilterParams())).then(function (r) {
          if (!onProject()) return;
          st.total = r.total; appendPage(r.messages);
          st.loading = false; sentinel.classList.remove("loading"); showEmpty();
          if (st.offset < st.total && isInView(sentinel)) loadMore();   // keep filling a short viewport
        }).catch(function (e) { st.loading = false; sentinel.classList.remove("loading"); showError(e); });
      }
      function onProject() { return new RegExp("^/project/" + pid + "(\\b|$)").test(CUR_TOKEN); }
      function reload() {   // popular / status toggle -> reset and re-page from the server
        clear(list); list.appendChild(empty); list.appendChild(sentinel);
        st.offset = 0; st.total = 0; NAV.ids = [];
        api("messages", Object.assign({ project_id: pid, offset: 0, limit: PAGE, status: st.status }, forumFilterParams())).then(function (r) {
          st.total = r.total; appendPage(r.messages); showEmpty();
          if (st.offset < st.total && isInView(sentinel)) loadMore();
        }).catch(showError);
      }

      appendPage(d.messages); showEmpty();   // page 1 (already fetched)
      if (LIST_OBS) LIST_OBS.disconnect();
      LIST_OBS = new IntersectionObserver(function (e) { if (e[0].isIntersecting) loadMore(); }, { root: null, rootMargin: "800px" });
      LIST_OBS.observe(sentinel);
    }).catch(showError);
    });
  }
  function isInView(el) { var r = el.getBoundingClientRect(); return r.top < (window.innerHeight + 800) && r.bottom > 0; }

  function catOptions(selected) {
    // #16: the category names + the "no category" label are UI text — translate
    // them (catPill already does), so Mirjam's topic dropdown isn't stuck in English.
    var opts = '<option value="0">' + esc(t("— No category —")) + "</option>";
    CATS.forEach(function (c) {
      // <option> can't render an <i> icon, so the dropdown shows names only.
      opts += '<option value="' + c.id + '"' + (String(c.id) === String(selected) ? " selected" : "") + ">" +
        esc(t(c.name)) + "</option>";
    });
    return opts;
  }

  // The boards the viewer can see, as <option>s.  PROJECTS is already filtered
  // server-side (joined region/roaster forums only, Problems hidden from non-
  // owners), so everything here is a legitimate destination.  Shared by "hoist to
  // a new topic" and the message ⋯ menu's "move to another forum".
  function boardOptions(selected) {
    var opts = "";
    PROJECTS.forEach(function (p) {
      if (p.archived == 1 || p.no_new_topics == 1) return;   // Blog/Docs take no moved or hoisted topics
      opts += '<option value="' + p.id + '"' + (String(p.id) === String(selected) ? " selected" : "") +
        ">" + esc(t(p.name)) + "</option>";
    });
    return opts;
  }

  // ADMIN: move a whole thread to another forum.  Its comments follow by
  // themselves — they hang off the message id, which doesn't change.
  function moveMessage(m) {
    var node = el('<div class="hoist"></div>');
    node.appendChild(el("<h2>" + ic("shuffle") + " " + esc(t("Move to another forum")) + "</h2>"));
    node.appendChild(el('<blockquote class="hoist-head">' + esc(m.subject) + "</blockquote>"));
    var form = el('<div class="hoist-form"></div>');
    form.appendChild(el("<label>" + esc(t("Forum")) + "</label>"));
    var board = el('<select class="hoist-board">' + boardOptions(m.project_id) + "</select>");
    form.appendChild(board);
    node.appendChild(form);
    node.appendChild(el('<div class="muted">' +
      esc(t("The comments move with it. The web address changes, but old links still find it.")) + "</div>"));
    var actions = el('<div class="composer-actions"></div>');
    var cancel = el('<button class="btn">' + esc(t("Cancel")) + "</button>");
    var go2 = el('<button class="btn primary">' + esc(t("Move")) + "</button>");
    actions.appendChild(cancel); actions.appendChild(go2);
    node.appendChild(actions);
    cancel.addEventListener("click", closeModal);
    go2.addEventListener("click", function () {
      if (String(board.value) === String(m.project_id)) { closeModal(); return; }
      go2.disabled = true; go2.textContent = t("Moving…");
      api("message_move", { id: m.id, project_id: board.value }, "POST").then(function (r) {
        closeModal();
        toast(ti("Moved to {board}", { board: r.board_name || "" }));
        viewMessage(m.id);
      }).catch(function (e) { go2.disabled = false; go2.textContent = t("Move"); showError(e); });
    });
    openModal(node);
  }

  // ADMIN: lift a comment — and the follow-ups that went with it — into a topic
  // of its own.  The server proposes a title and ticks the comments that look
  // like part of the tangent; nothing moves until the admin confirms the ticks.
  function hoistComment(c, messageId) {
    var node = el('<div class="hoist"></div>');
    var heading = el("<h2>" + ic("shuffle") + " <span>" + esc(t("Hoist to a new topic")) + "</span></h2>");
    node.appendChild(heading);
    var busy = el('<div class="muted">' + esc(t("Reading the conversation…")) + "</div>");
    node.appendChild(busy);
    openModal(node, true);

    api("hoist_scan", { comment_id: c.id }).then(function (d) {
      busy.remove();
      node.appendChild(el('<blockquote class="hoist-head">' + esc(d.excerpt || "") + "</blockquote>"));

      // Where it goes: a NEW topic (title + forum) or an EXISTING one (search by
      // title, or paste its link).  The follow-up ticks below serve both.
      var mode = "new", target = null;
      var seg = el('<div class="seg-filter hoist-mode" role="tablist"></div>');
      var segNew = el('<button class="seg-btn active">' + ic("plus") + esc(t("New topic")) + "</button>");
      var segOld = el('<button class="seg-btn">' + ic("right-to-bracket") + esc(t("Existing topic")) + "</button>");
      seg.appendChild(segNew); seg.appendChild(segOld);
      node.appendChild(seg);

      var form = el('<div class="hoist-form"></div>');
      form.appendChild(el("<label>" + esc(t("Title for the new topic")) + "</label>"));
      var subj = el('<input type="text" class="hoist-subj" maxlength="120">');
      subj.value = d.subject || "";
      form.appendChild(subj);
      form.appendChild(el("<label>" + esc(t("Forum")) + "</label>"));
      var board = el('<select class="hoist-board">' + boardOptions(d.project_id) + "</select>");
      form.appendChild(board);
      node.appendChild(form);

      var pick = el('<div class="hoist-form hidden"></div>');
      pick.appendChild(el("<label>" + esc(t("Move it into this topic")) + "</label>"));
      var q = el('<input type="search" class="hoist-q" placeholder="' + esc(t("Search topic titles, or paste a topic link")) + '">');
      pick.appendChild(q);
      var chosen = el('<div class="hoist-chosen hidden"></div>');
      pick.appendChild(chosen);
      var results = el('<div class="hoist-topics"></div>');
      pick.appendChild(results);
      node.appendChild(pick);

      var qTimer = null, qSeq = 0;
      function showChosen() {
        clear(chosen);
        if (!target) { chosen.classList.add("hidden"); q.classList.remove("hidden"); results.classList.remove("hidden"); return; }
        chosen.classList.remove("hidden"); q.classList.add("hidden"); results.classList.add("hidden");
        chosen.appendChild(el('<span class="hoist-chosen-t">' + ic("comments") + " " + esc(target.subject) +
          ' <span class="muted">' + esc(t(target.board)) + "</span></span>"));
        var change = el('<button class="btn small">' + esc(t("Change")) + "</button>");
        change.addEventListener("click", function () { target = null; showChosen(); q.focus(); });
        chosen.appendChild(change);
      }
      function searchTopics() {
        var text = q.value.trim(), seq = ++qSeq;
        if (text.length < 2) { clear(results); return; }
        api("hoist_topics", { q: text, exclude: messageId }).then(function (r) {
          if (seq !== qSeq) return;   // a newer search is on its way
          clear(results);
          if (!r.topics || !r.topics.length) {
            results.appendChild(el('<div class="muted hoist-none">' + esc(t("No topics match")) + "</div>"));
            return;
          }
          r.topics.forEach(function (tp) {
            var row = el('<button class="hoist-topic"><span class="hoist-topic-t">' + esc(tp.subject) + "</span>" +
              '<span class="muted">' + esc(t(tp.board)) + " · " + ago(tp.last_activity_at) + "</span></button>");
            row.addEventListener("click", function () { target = tp; showChosen(); });
            results.appendChild(row);
          });
        }).catch(showError);
      }
      q.addEventListener("input", function () { clearTimeout(qTimer); qTimer = setTimeout(searchTopics, 250); });

      var boxes = [];
      if (d.followers && d.followers.length) {
        var h = el('<div class="hoist-sub"><b>' + esc(t("Move these comments with it?")) + "</b></div>");
        var all = el('<button class="btn small">' + esc(t("Select all")) + "</button>");
        var none = el('<button class="btn small">' + esc(t("Select none")) + "</button>");
        h.appendChild(all); h.appendChild(none);
        node.appendChild(h);
        var list = el('<div class="hoist-list"></div>');
        d.followers.forEach(function (f) {
          var row = el('<label class="hoist-row"><input type="checkbox"' + (f.suggested == 1 ? " checked" : "") + ">" +
            '<span class="hoist-who">' + esc(f.author) + '<span class="when">' + ago(f.created_at) + "</span></span>" +
            '<span class="hoist-ex">' + esc(f.excerpt) + "</span></label>");
          var cb = row.querySelector("input");
          if (f.suggested == 1) row.classList.add("picked");
          cb.addEventListener("change", function () { row.classList.toggle("picked", cb.checked); });
          boxes.push({ id: f.id, cb: cb });
          list.appendChild(row);
        });
        node.appendChild(list);
        all.addEventListener("click", function () { boxes.forEach(function (b) { b.cb.checked = true; b.cb.dispatchEvent(new Event("change")); }); });
        none.addEventListener("click", function () { boxes.forEach(function (b) { b.cb.checked = false; b.cb.dispatchEvent(new Event("change")); }); });
        if (d.more == 1) node.appendChild(el('<div class="muted hoist-more">' +
          esc(t("Only the first comments after this one are shown.")) + "</div>"));
      } else {
        node.appendChild(el('<div class="muted">' + esc(t("Nothing follows this comment — it will move on its own.")) + "</div>"));
      }

      var actions = el('<div class="composer-actions"></div>');
      var cancel = el('<button class="btn">' + esc(t("Cancel")) + "</button>");
      var move = el('<button class="btn primary">' + esc(t("Move to a new topic")) + "</button>");
      actions.appendChild(cancel); actions.appendChild(move);
      node.appendChild(actions);
      cancel.addEventListener("click", closeModal);
      function setMode(m2) {
        mode = m2;
        segNew.classList.toggle("active", mode === "new");
        segOld.classList.toggle("active", mode === "existing");
        form.classList.toggle("hidden", mode !== "new");
        pick.classList.toggle("hidden", mode !== "existing");
        move.textContent = mode === "new" ? t("Move to a new topic") : t("Move to this topic");
        heading.querySelector("span").textContent = mode === "new" ? t("Hoist to a new topic") : t("Hoist into an existing topic");
        setTimeout(function () { (mode === "new" ? subj : (target ? move : q)).focus(); }, 30);
      }
      segNew.addEventListener("click", function () { setMode("new"); });
      segOld.addEventListener("click", function () { setMode("existing"); });
      move.addEventListener("click", function () {
        if (mode === "existing") {
          if (!target) { q.focus(); toast(t("Pick a topic to move it to")); return; }
          var tids = boxes.filter(function (b) { return b.cb.checked; }).map(function (b) { return b.id; });
          move.disabled = true; move.textContent = t("Moving…");
          api("hoist_into", { comment_id: c.id, message_id: target.id, ids: tids.join(",") }, "POST")
            .then(function (r) {
              closeModal();
              toast(r.moved > 0 ? ti("Moved, with {n} comment(s)", { n: r.moved }) : t("Moved to that topic"));
              go("/message/" + r.message_id + "?c=" + r.comment_id);
            })
            .catch(function (e) { move.disabled = false; move.textContent = t("Move to this topic"); showError(e); });
          return;
        }
        var title = subj.value.trim();
        if (!title) { subj.focus(); toast(t("Give the new topic a title")); return; }
        var ids = boxes.filter(function (b) { return b.cb.checked; }).map(function (b) { return b.id; });
        move.disabled = true; move.textContent = t("Moving…");
        api("hoist_apply", { comment_id: c.id, subject: title, project_id: board.value, ids: ids.join(",") }, "POST")
          .then(function (r) {
            closeModal();
            toast(r.moved > 0 ? ti("Moved, with {n} comment(s)", { n: r.moved }) : t("Moved to its own thread"));
            if (r.new_message_id) go("/message/" + r.new_message_id);
            else viewMessage(messageId);
          })
          .catch(function (e) { move.disabled = false; move.textContent = t("Move to a new topic"); showError(e); });
      });
      setTimeout(function () { subj.focus(); }, 30);
    }).catch(function (e) { closeModal(); showError(e); });
  }

  // ---- keep your place across a reload -----------------------------------
  // The browser's own scroll restoration fires while the page is still the empty
  // "Loading…" shell, so it has nothing to aim at and you land at the top.  We
  // turn it off and do it ourselves, once the thread has actually rendered.
  //
  // What gets remembered is the COMMENT you were looking at, not a pixel offset:
  // on a long thread the page height changes as placeholders fill in, so an
  // offset would point somewhere else entirely by the time it was used — and an
  // anchor also survives new replies arriving while you were away.
  try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch (e) {}
  var ANCHOR_KEY = "dcamp_anchor_";
  function anchorSave(token, container) {
    try {
      var kids = container.querySelectorAll(".comment");
      for (var i = 0; i < kids.length; i++) {
        var r = kids[i].getBoundingClientRect();
        if (r.bottom > 0) {   // first one still (partly) on screen
          var cid = (kids[i].id || "").replace(/^c-/, "");
          if (cid) sessionStorage.setItem(ANCHOR_KEY + token, JSON.stringify({ cid: cid, dy: Math.round(r.top) }));
          return;
        }
      }
      sessionStorage.removeItem(ANCHOR_KEY + token);
    } catch (e) {}
  }
  function anchorRead(token) {
    try { return JSON.parse(sessionStorage.getItem(ANCHOR_KEY + token) || "null"); } catch (e) { return null; }
  }
  function anchorClear(token) { try { sessionStorage.removeItem(ANCHOR_KEY + token); } catch (e) {} }
  // Scroll so the remembered comment sits where it sat before.
  function anchorApply(a) {
    if (!a || !a.cid) return false;
    var n = document.getElementById("c-" + a.cid);
    if (!n) return false;
    var y = window.scrollY + n.getBoundingClientRect().top - (a.dy || 0);
    window.scrollTo(0, Math.max(0, y));
    return true;
  }

  // composer for a new (or edited) message
  function composeMessage(pid, existing) {
    clear(app);
    var proj = PROJECTS.filter(function (p) { return String(p.id) === String(pid); })[0] || { name: "Forum" };
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t(proj.name), href: "#/project/" + pid },
      { label: existing ? t("Edit") : t("New message") }]);
    app.appendChild(el('<div class="page-head"><div><h1>' + esc(existing ? t("Edit message") : t("New message")) + "</h1></div></div>"));
    if (!CAN_POST) { app.appendChild(readOnlyNotice()); return; }
    if (!existing && proj.no_new_topics == 1) { app.appendChild(el('<div class="empty">' + esc(t("New topics can't be started in this forum.")) + "</div>")); return; }

    // draft recall (new messages only — edits already hold the saved content)
    var draftKey = existing ? null : ("dcamp_draft_msg_" + pid);
    var draft = draftKey ? draftLoad(draftKey) : null;

    // default category for new messages: "— No category —" on normal boards (the
    // AI picks one in the background after posting), and "Unsolved" only on the
    // Problems board (which carries its own status categories); keep existing on edit
    var uns = CATS.filter(function (c) { return c.name === "Unsolved"; })[0];
    var defCat = existing ? existing.category_id : (uns ? uns.id : 0);

    var box = el('<div class="composer composer-full"></div>');
    var top = el('<div class="composer-top"></div>');
    var subjInput = el('<input class="input big" placeholder="' + esc(t("Subject")) + '" value="' + (existing ? esc(existing.subject) : "") + '">');
    if (draft && draft.subject) subjInput.value = draft.subject;   // set via JS (attribute-safe)
    var catSel = el('<select class="select cat-select" title="' + esc(t("Category")) + '">' + catOptions(defCat) + "</select>");
    top.appendChild(subjInput); top.appendChild(catSel);
    var bodyWrap = el('<div class="composer-body"></div>');
    var editor = richEditor(t("Write your message…"), existing ? existing.body : (draft ? draft.body : ""));
    bodyWrap.appendChild(editor);
    box.appendChild(top); box.appendChild(bodyWrap);
    var dw = draftKey ? draftWire(editor, draftKey, function () { return { subject: subjInput.value, body: editor.getHTML() }; }) : null;
    if (dw) subjInput.addEventListener("input", dw.schedule);

    var actions = el('<div class="composer-actions"></div>');
    var post = el('<button class="btn primary">' + esc(existing ? t("Save changes") : t("Post this message")) + "</button>");
    var cancel = el('<button class="btn subtle">' + esc(t("Cancel")) + "</button>");
    actions.appendChild(post); actions.appendChild(cancel);
    actions.appendChild(el('<span class="spacer"></span>'));
    box.appendChild(actions);
    var pnative = projectIsNative(pid);   // region/roaster forums skip the BC-link gate
    if (!existing && !pnative) bcWarn(box);          // beta: must link Basecamp to post a new message
    app.appendChild(box);
    setTimeout(function () { subjInput.focus(); }, 30);

    cancel.addEventListener("click", function () {
      // when editing we're already at #/message/<id>, so setting the same hash
      // fires no hashchange — re-render the message view directly instead.
      if (existing) viewMessage(existing.id);
      else go("/project/" + pid);
    });
    box.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); cancel.click(); } });
    var subjectChecked = false;   // run the AI subject-vs-body check at most once per compose
    function doPost() {
      var s = subjInput.value.trim();
      var payload = { subject: s, category_id: catSel.value, body: editor.getHTML() };
      if (existing) {
        payload.id = existing.id;
        api("message_update", payload, "POST").then(function () { go("/message/" + existing.id); })
          .catch(showError);
      } else {
        payload.project_id = pid;
        api("message_create", payload, "POST").then(function (r) {
          if (dw) dw.cancel();
          if (draftKey) draftClear(draftKey);
          cacheMsg(r);
          // same title as your topic from the last 24h: the server added it there as a comment
          if (r.merged) { toast(t("Added to your earlier topic with the same title")); go("/message/" + r.id + "?c=" + r.comment_id); }
          else { toast(t("Message posted")); go("/message/" + r.id); }
        }).catch(postCatch);
      }
    }
    // #4: for a NEW question/problem, ask Derek whether the community already has
    // an answer. Show it and let the poster read it, then post anyway or reconsider.
    // Only for new posts that look like a question (Problems board, or a "?" in the
    // subject/body) so we don't add a Derek round-trip to every post.
    function looksLikeQuestion(s, bodyHtml) {
      if (existing) return false;
      if (isProblemsProject(pid)) return true;
      var txt = (s || "") + " " + stripHtml(bodyHtml || "");
      return /\?/.test(txt);
    }
    function preAnswerThenPost() {
      var s = subjInput.value.trim();
      if (!looksLikeQuestion(s, editor.getHTML())) { doPost(); return; }
      var label = post.textContent; post.disabled = true; post.textContent = t("Checking for an answer…");
      api("pre_answer", { subject: s, body: editor.getHTML() }, "POST").then(function (r) {
        post.disabled = false; post.textContent = label;
        if (r && r.html) offerPreAnswer(r.html); else doPost();
      }).catch(function () { post.disabled = false; post.textContent = label; doPost(); });
    }
    function offerPreAnswer(html) {
      var card = el('<div class="preanswer"></div>');
      card.appendChild(el("<h3>" + ic("robot") + " " + esc(t("Derek may already have an answer")) + "</h3>"));
      card.appendChild(el('<p class="muted">' + esc(t("Here’s what Derek found in the community. Read it — it may solve your problem. You can still post if you like.")) + "</p>"));
      var ans = el('<div class="derek-box"><div class="derek-body"></div></div>');
      ans.querySelector(".derek-body").innerHTML = html;
      card.appendChild(ans);
      var row = el('<div class="composer-actions"></div>');
      var postB = el('<button class="btn primary">' + esc(t("Post anyway")) + "</button>");
      var backB = el('<button class="btn">' + esc(t("That helps — don’t post")) + "</button>");
      row.appendChild(postB); row.appendChild(backB); card.appendChild(row);
      postB.addEventListener("click", function () { closeModal(); doPost(); });
      backB.addEventListener("click", closeModal);
      openModal(card, true);
    }
    // Offer a clearer DeepSeek-rewritten subject; both buttons proceed to post.
    function offerSubject(sug) {
      var card = el('<div class="subj-offer"></div>');
      card.appendChild(el("<h3>" + esc(t("Clearer subject?")) + "</h3>"));
      card.appendChild(el('<p class="muted">' + esc(t("I've rewritten the subject to be clearer — ok to use it?")) + "</p>"));
      var comp = el('<div class="subj-compare"></div>');
      comp.appendChild(el('<div class="subj-row"><span class="subj-tag">' + esc(t("Yours")) + '</span><span class="subj-old">' + esc(subjInput.value.trim()) + "</span></div>"));
      comp.appendChild(el('<div class="subj-row"><span class="subj-tag">' + esc(t("Suggested")) + '</span><span class="subj-new">' + esc(sug) + "</span></div>"));
      card.appendChild(comp);
      var row = el('<div class="composer-actions"></div>');
      var useB = el('<button class="btn primary">' + esc(t("Use this subject")) + "</button>");
      var keepB = el('<button class="btn">' + esc(t("Keep mine")) + "</button>");
      row.appendChild(useB); row.appendChild(keepB);
      card.appendChild(row);
      useB.addEventListener("click", function () { subjInput.value = sug; closeModal(); preAnswerThenPost(); });
      keepB.addEventListener("click", function () { closeModal(); preAnswerThenPost(); });
      openModal(card);
    }
    function submitMsg() {
      if (UPLOADS > 0) { toast(t("Wait for attachments to finish uploading…")); return; }
      var s = subjInput.value.trim();
      if (!s) { subjInput.focus(); return; }
      if (!existing && !pnative && !bcRequireLink()) return;   // beta gate before any AI work
      // New messages: have DeepSeek check the subject once; if it poorly
      // describes the body, offer a clearer rewrite before actually posting.
      if (existing || subjectChecked) { doPost(); return; }
      subjectChecked = true;
      var label = post.textContent;
      post.disabled = true; post.textContent = t("Checking subject…");
      api("subject_check", { subject: s, body: editor.getHTML() }, "POST").then(function (r) {
        post.disabled = false; post.textContent = label;
        if (r && r.verdict === "poor" && r.suggestion) offerSubject(r.suggestion);
        else preAnswerThenPost();
      }).catch(function () { post.disabled = false; post.textContent = label; preAnswerThenPost(); });
    }
    post.addEventListener("click", submitMsg);
    bindCmdEnter(editor, submitMsg);
  }

  // =======================================================================
  // ---- progressive on-demand translation (see I18N_PLAN.md) --------------
  // each block shows its English original immediately, then swaps to the
  // translation when it arrives; a per-block toggle flips back to the original.
  // English name of a language code, for "show original in French" etc.
  var LANG_EN_NAMES = { en: "English", fr: "French", de: "German", es: "Spanish", kr: "Korean", "zh-hans": "Simplified Chinese", "zh-hant": "Traditional Chinese", ar: "Arabic" };
  function langEnglishName(code) { return LANG_EN_NAMES[code] || code || ""; }
  function translateInto(blocks, srcLang, cached) {
    blocks.forEach(function (b) { b.orig = b.el.innerHTML; });
    // paint any block whose translation the (already-resolved) cache supplies;
    // returns whether it painted anything.
    function paint(tr) {
      var any = false;
      blocks.forEach(function (b) {
        if (b.trans != null) return;                       // already painted
        var v = (b.field === "subject") ? tr.subject : tr.body;
        if (v == null || v === "") return;
        b.trans = b.html ? embedYouTube(v) : esc(v);
        b.el.innerHTML = b.trans;
        if (b.after) b.after(v);                           // e.g. mirror into breadcrumb/title
        any = true;
      });
      return any;
    }
    // Translations are resolved UP-FRONT — the blocking prepare fills subject_tr /
    // body_tr before this renders — so we only ever paint from the inline cache;
    // there is no async fetch-and-swap. A block the cache doesn't cover stays in
    // its source language (rather than updating later behind the reader's eyes).
    if (cached && paint(cached)) addTrToggle(blocks, srcLang);
  }
  function addTrToggle(blocks, srcLang) {
    var prim = blocks[blocks.length - 1].el;
    if (!prim.parentNode || prim.parentNode.querySelector(".tr-toggle")) return;
    var orig = false;
    var origLabel = t("originally in " + langEnglishName(srcLang));   // showing translation -> see source
    var transLabel = t("show in " + langEnglishName(LANG));           // showing source -> back to translation
    var tog = el('<button class="tr-toggle" title="Translated by AI — may be imperfect">' + esc(origLabel) + "</button>");
    tog.addEventListener("click", function (e) {
      e.stopPropagation(); orig = !orig;
      blocks.forEach(function (b) { if (b.trans != null) b.el.innerHTML = orig ? b.orig : b.trans; });
      tog.textContent = orig ? transLabel : origLabel;
    });
    prim.insertAdjacentElement("afterend", tog);
  }
  // translate a block whenever its source language differs from the viewer's —
  // so English readers see non-English posts in English, German readers see
  // English/French posts in German, etc.  Same-language content is left as-is.
  function needTr(srcLang) { return srcLang && srcLang !== LANG; }
  function translateThread(msgId, msgLang, subjEl, bodyEl, comments, mCached, onSubject) {
    if (needTr(msgLang)) {
      var mblocks = [];
      if (subjEl) mblocks.push({ el: subjEl, field: "subject", html: false, after: onSubject });
      if (bodyEl) mblocks.push({ el: bodyEl, field: "body", html: true });
      if (mblocks.length) translateInto(mblocks, msgLang, mCached);
    }
    comments.forEach(function (c) {
      if (c.el && needTr(c.lang)) translateInto([{ el: c.el, field: "body", html: true }], c.lang, c.cached);
    });
  }
  // swap-only translation for dense lists / chat / DMs (no per-item toggle; the
  // global "show original" toggle governs whether we translate at all). Paints only
  // from the already-resolved cache — never an async fetch.
  function translateSwap(elem, field, isHtml, srcLang, cached) {
    if (!elem || !needTr(srcLang) || !cached) return;
    var v = cached[field];
    if (v == null || v === "") return;
    elem.innerHTML = isHtml ? embedYouTube(v) : esc(v);
  }
  // forum-list row: paint the subject + body excerpt + most-recent comment from the
  // translations the blocking prepare already resolved (no async fetch/swap).
  function translateRow(rowEl, m) {
    if (!rowEl) return;
    if (needTr(m.lang)) {
      var h = rowEl.querySelector("h3"); if (h && m.subject_tr) h.textContent = m.subject_tr;
      var p = rowEl.querySelector(".row-preview"); if (p && m.body_tr) p.textContent = stripHtml(m.body_tr).slice(0, 200);
    }
    var rc = m.recent_comment;
    if (rc && rc.id && needTr(rc.lang) && rc.body_tr) {
      var rt = rowEl.querySelector(".rc-text"); if (rt) rt.textContent = stripHtml(rc.body_tr).slice(0, 200);
    }
  }

  // VIEW: message detail (+ comments + boosts)
  // =======================================================================
  // Server-side translation with a visible progress readout. Translation of a
  // foreign-language page happens on the SERVER; before fetching a view we ask it
  // to PREPARE the page — it translates the page's fragments in a background
  // thread and reports {done,total}. We poll (~1s), showing a progress bar + ETA,
  // and resolve once ready; the caller then fetches the now fully-cached view and
  // it renders in one pass. English viewers / "show original" never translate →
  // instant no-op; an already-cached page returns ready at once (no panel flash).
  // Shared progress panel: given a tr_prepare result `p` ({total,done}), render the
  // bar + count + ETA into `host` and poll tr_progress(type,id) until ready.
  // Resolves when done. opts.headline / opts.note customize the copy (a single page
  // vs. the whole interface).
  function runProgressPanel(host, type, id, p, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var total = p.total, done = p.done || 0, t0 = Date.now(), settled = false;
      var panel = el(
        '<div class="tr-prog"><div class="tr-prog-head">' + ic("language") +
        " <span>" + esc(opts.headline || t("Translating this page…")) + "</span></div>" +
        '<div class="tr-prog-track"><i></i></div>' +
        '<div class="tr-prog-meta"><span class="tr-prog-count"></span><span class="tr-prog-eta"></span></div>' +
        '<div class="tr-prog-note">' + esc(opts.note || t("The page is translated on our server, then shown to you all at once.")) + "</div></div>");
      clear(host); host.appendChild(panel);
      var fill = panel.querySelector(".tr-prog-track i"),
          cEl = panel.querySelector(".tr-prog-count"),
          eEl = panel.querySelector(".tr-prog-eta");
      function paint() {
        var pct = total ? Math.min(100, Math.round(done / total * 100)) : 0;
        fill.style.width = pct + "%";
        cEl.textContent = tn2("{done} of {total} translated", done, total) + " · " + pct + "%";
        if (done >= total) eEl.textContent = t("finishing…");
        else if (done > 0) { var per = (Date.now() - t0) / done; eEl.textContent = t("about") + " " + fmtDur(per * (total - done) / 1000) + " " + t("remaining"); }
        else eEl.textContent = t("estimating…");
      }
      paint();
      function finish() { if (settled) return; settled = true; clearInterval(timer); clearTimeout(guard); resolve(); }
      var timer = setInterval(function () {
        api("tr_progress", { type: type, id: id }).then(function (s) {
          if (!s || settled) return;
          done = s.done; if (s.total) total = s.total; paint();
          if (s.ready) { done = total; paint(); setTimeout(finish, 200); }
        }).catch(function () {});
      }, 1000);
      var guard = setTimeout(finish, 5 * 60 * 1000);   // never hang forever
    });
  }
  function prepareTranslation(host, type, id) {
    if (LANG === "en") return Promise.resolve();
    return api("tr_prepare", { type: type, id: id }, "POST").then(function (p) {
      if (!p || p.ready || !p.total) return;            // nothing to wait on
      return runProgressPanel(host, type, id, p);
    }).catch(function () { /* prepare failed: fall through; dcamp_view_tr backstops */ });
  }
  // On a cold language the INTERFACE itself needs translating. Before the first
  // render we ask the server to localize the whole UI phrase set (batched) and show
  // the same progress panel; when done we reload the phrase map and proceed. Only
  // blocks when a meaningful number of phrases are missing — a few stragglers still
  // translate lazily via t(). (The viewer chose this language via the subdomain.)
  function ensureUiTranslated(host) {
    if (LANG === "en") return Promise.resolve();
    return api("tr_prepare", { type: "ui", id: "all" }, "POST").then(function (p) {
      if (!p || p.ready || (p.total - p.done) < 25) return;   // already (mostly) localized
      return runProgressPanel(host, "ui", "all", p, {
        headline: t("Translating the interface…"),
        note: t("Setting up dcamp in your language — this happens once.")
      }).then(function () {
        return api("ui_map").then(function (r) {
          var m = (r && r.map) || {};
          Object.keys(m).forEach(function (k) { T_MAP[k] = m[k]; });
        }).catch(function () {});
      });
    }).catch(function () {});
  }

  // cmn: a Decent Commons item (commons_item's answer) whose discussion this thread
  // is; its card then stands in for the topic (see viewCommonsItem)
  function viewMessage(id, commentId, showAll, cmn) {
    stopPoll();                  // tear down any prior thread/chat/DM poll
    CUR_MSG_ID = String(id);
    prepareTranslation(app, "message", id).then(function () {
    if (CUR_MSG_ID !== String(id)) return;   // a newer open won during translation
    // commentId (deep link) -> server sends the full thread focused on it; showAll
    // (the "Load all messages" button) -> server sends every comment uncollapsed.
    api("message", commentId ? { id: id, c: commentId } : (showAll ? { id: id, all: 1 } : { id: id })).then(function (d) {
      var m = d.message;
      // a Commons item's thread, opened as a plain thread (a notification, search):
      // show it as the item, at the item's own address
      if (d.commons && !cmn) {
        api("commons_item", { slug: d.commons.slug }).then(function (c) {
          if (CUR_MSG_ID !== String(id)) return;
          history.replaceState(history.state, "", "/dcamp/commons/" + commonsPlural(d.commons.kind) + "/" + d.commons.slug + (commentId ? "?c=" + commentId : ""));
          viewMessage(id, commentId, showAll, c);
        }).catch(showError);
        return;
      }
      cacheMsg(m);
      CUR_MSG_PROJECT = m.project_id;
      if (CATS.length === 0) { api("categories", { project_id: m.project_id }).then(function (r) { CATS = r.categories; }); }
      if (cmn) commonsCrumbs(cmn.item);
      else setCrumbs([{ label: t("Home"), href: "#/" },
        { label: t(d.project_name), href: "#/project/" + m.project_id }, { label: m.subject }]);
      clear(app);

      var det = el('<div class="msg-detail' + (cmn ? " cmn-item" : "") + '"></div>');
      var cparts = cmn ? commonsItemParts(cmn) : null;
      var head = cparts ? cparts.head : el('<div class="head"></div>');
      if (!cparts) {
        head.appendChild(el(personLink(m.author, avatar(m.author, "lg"))));
        head.appendChild(el('<h1>' + (m.pinned == 1 ? '<span class="pin">' + ic("thumbtack") + '</span> ' : "") + '<span class="tr-subj">' + esc(m.subject) + "</span></h1>"));
      }
      var followBtn = (ME && d.following != null) ? followToggle(m.id, d.following == 1) : null;
      if (followBtn) head.appendChild(followBtn);
      var muteState = { muted: d.muted == 1, followBtn: followBtn };
      if (followBtn) followBtn._onChange = function (f) { muteState.muted = !f; };   // Follow unmutes, Unfollow mutes
      // "Summarize this thread, past N days" — its own line, clear of the ⋯ menu
      var tsb = summarizeBar(d.last_visit, function (win, peek) { return api("thread_summary", Object.assign({ id: id, peek: peek ? 1 : 0 }, win)); },
        { pinInfo: { action: "thread_summary", params: { id: id }, label: m.subject } });
      det.appendChild(head);
      // On the Problems board the author (or an admin) gets an inline status
      // switcher in place of the static status pill.
      var canSetStatus = isProblemsProject(m.project_id) && (IS_DADMIN || (ME && String(ME.id) === String(m.author.id)));
      var byline = cparts ? cparts.byline : el('<div class="byline"></div>');
      if (cparts) { /* the item's own byline */ }
      else if (canSetStatus) byline.appendChild(problemStatusControl(m));
      else byline.insertAdjacentHTML("beforeend", catPill(m.category_emoji, m.category_name));
      if (!cparts) byline.insertAdjacentHTML("beforeend", personLink(m.author, esc(m.author.name)) + ownerBadge(m.author) +
        '<span class="when copy-link" data-copy="#/message/' + m.id + '" title="' + esc(t("Click to copy a link to this")) + '">' + ago(m.created_at) + "</span>");
      det.appendChild(byline);
      var bodyEl;
      if (cparts) {
        // the item card is the topic; quoting it quotes the item's text
        bodyEl = cparts.content;
        bodyEl.setAttribute("data-aid", m.author.id || ""); bodyEl.setAttribute("data-aname", m.author.name || "");
        bodyEl.setAttribute("data-src", "#/message/" + m.id);
        det.appendChild(bodyEl);
      } else {
        bodyEl = el('<div class="content" data-aid="' + (m.author.id || "") + '" data-aname="' + esc(m.author.name) + '" data-src="#/message/' + m.id + '">' + embedYouTube(m.body || ("<p><em>" + esc(t("(no content)")) + "</em></p>")) + "</div>");
        scaleImgs(bodyEl);   // inline images -> display-sized .avif (original kept in data-full)
        fixInlineColors(bodyEl);   // drop unreadable near-black/near-white author colours (theme-safe)
        det.appendChild(bodyEl);
        addQuoteChip(bodyEl);   // touch: explicit quote-whole-block chip (selection is fiddly on tablets)
      }
      // a machine for sale (lib/bazaar.tcl): talk to the seller, or manage your own listing
      if (d.sale && d.sale.mine == 1) det.insertBefore(el('<p class="sale-act"><a class="btn primary" href="' + esc(d.sale.url) + '">' + esc(t("Change this listing, or mark it as sold")) + "</a></p>"), byline);
      else if (d.sale && d.sale.active == 1 && ME) {
        var saleAct = el('<p class="sale-act"><button class="btn primary" type="button">' + esc(t("Message the seller privately")) + "</button></p>");
        saleAct.firstChild.addEventListener("click", function (e) {
          var b = e.currentTarget; b.disabled = true;
          api("bazaar_dm", { id: d.sale.id }, "POST").then(function (j) {
            // the machine's link, ready in the message box (js/bazaar.js does the same); what was typed there stays
            var k = "dcamp_draft_dm_" + j.id, old = (draftLoad(k) || {}).body || "", a = esc(j.link);
            if (j.link && old.indexOf(a) < 0) draftSet(k, JSON.stringify({ body: '<div><a href="' + a + '">' + esc(j.title || j.link) + "</a></div><div><br></div>" + old }));
            go("/pings/" + j.id);
          }).catch(function (err) { b.disabled = false; showError(err); });
        });
        det.insertBefore(saleAct, byline);   // right under the subject
      }
      // reactions + the +emoji add button, top-right, just left of the ⋯ menu
      var mCluster = reactCluster(m.boosts, "message", m.id);
      det.appendChild(mCluster);
      fitHeadToCluster(head, mCluster);

      // message actions — admin moderation, in a ⋯ menu top-right of the message
      var mItems = [{ icon: "link", label: t("Link to this"), fn: function () { copyLink("#/message/" + m.id); } }];
      // quote the whole post into a new reply (the reader can then delete the parts they don't want)
      if (CAN_POST) mItems.unshift({ icon: "quote-left", label: t("Quote & reply"), fn: function () { quoteBlock(det.querySelector(".content")); } });
      BM_THREAD = { mid: String(m.id), m: !!(d.bookmarks && d.bookmarks.m), c: {} };
      ((d.bookmarks && d.bookmarks.c) || []).forEach(function (x) { BM_THREAD.c[x] = 1; });
      if (ME) mItems.push(bookmarkMenuItem(m.id, 0));
      if (ME && d.muted != null) mItems.push(muteMenuItem(m.id, muteState));
      var mineMsg = ME && m.author && String(ME.id) === String(m.author.id);   // your own post?
      if (IS_DADMIN) {
        mItems.push(
          { icon: "thumbtack", label: (m.pinned == 1 ? t("Unpin") : t("Pin")), fn: function () {
            api("message_pin", { id: m.id, pinned: m.pinned == 1 ? 0 : 1 }, "POST").then(function () { viewMessage(id); }).catch(showError);
          } },
          { icon: "shuffle", label: t("Move to another forum"), fn: function () { moveMessage(m); } });
      }
      if (d.sale) { if (IS_DADMIN || d.sale.mine == 1) mItems.push({ icon: "pen", label: t("Edit"), fn: function () { location.href = "/bazaar/edit?id=" + d.sale.id; } }); }   // the topic follows its listing
      else if (canTouch(m.author) || mineMsg) {   // edit/delete your own message (admins and dcamp admins can edit others')
        mItems.push(
          { icon: "pen", label: t("Edit"), fn: function () {
            if (CATS.length === 0) api("categories", { project_id: m.project_id }).then(function (r) { CATS = r.categories; composeMessage(m.project_id, m); });
            else composeMessage(m.project_id, m);
          } },
          { icon: "trash-can", label: t("Delete"), danger: true, fn: function () {
            if (!confirm(t("Delete this message? (marked deleted, not erased — restorable from Adminland)"))) return;
            api("message_status", { id: m.id, status: "deleted" }, "POST").then(function () {
              toast(t("Deleted")); go("/project/" + m.project_id);
            }).catch(showError);
          } });
      }
      det.appendChild(actionMenu(mItems));
      var tfChip = threadFilterChip();   // on/off toggle for the carried-over forum filter
      if (tfChip) app.appendChild(tfChip);
      app.appendChild(tsb.bar);   // "Summarize past N days" — above the first message box
      app.appendChild(tsb.out);
      app.appendChild(det);
      attachGutterResize();

      // comments
      var cwrap = el('<div class="comments"></div>');
      var totalComments = (d.collapsed == 1) ? d.total : d.comments.length;
      var commentsH = el('<div class="comments-h">' + esc(t("Comments")) + ": " + totalComments + "</div>");
      cwrap.appendChild(commentsH);
      var lastVisit = d.last_visit || 0, unreadEl = null, commentEls = [];
      var streamComments = {};   // comment id -> .content el (Derek, mid-stream)
      // Build one comment's node.  Factored out so a freshly-posted comment can be
      // appended in place (see postComment) instead of re-rendering the whole thread.
      function commentNode(c) {
        var node = el(
          '<div class="comment' + (c.streaming ? " streaming" : "") + '" id="c-' + c.id + '"' + (c.author_country ? ' data-country="' + esc(c.author_country) + '"' : "") + ">" + personLink(c.author, avatar(c.author, "")) +
          '<div class="body"><div><span class="who">' + personLink(c.author, esc(c.author.name)) + '</span>' + ownerBadge(c.author) + '<span class="when copy-link" data-copy="#/message/' + id + '?c=' + c.id + '" title="' + esc(t("Click to copy a link to this")) + '">' + ago(c.created_at) + "</span></div>" +
          '<div class="content" data-aid="' + (c.author.id || "") + '" data-aname="' + esc(c.author.name) + '" data-src="#/message/' + id + '?c=' + c.id + '">' + embedYouTube(c.body || "") + "</div>" +
          "</div></div>");
        node.appendChild(reactCluster(c.boosts, "comment", c.id));   // reactions + +emoji, top-right
        if (c.streaming) streamComments[c.id] = node.querySelector(".content");   // Derek typing; stream in place
        else { var cContent = node.querySelector(".content"); commentEls.push({ id: c.id, el: cContent, lang: c.lang, cached: c.body_tr ? { body: c.body_tr } : null }); addQuoteChip(cContent); }
        var cItems = [{ icon: "link", label: t("Link to this"), fn: function () { copyLink("#/message/" + id + "?c=" + c.id); } }];
        if (CAN_POST && !c.streaming) cItems.unshift({ icon: "quote-left", label: t("Quote & reply"), fn: function () { quoteBlock(node.querySelector(".content")); } });
        if (ME && !c.streaming) cItems.push(bookmarkMenuItem(id, c.id));
        var mineCmt = ME && c.author && String(ME.id) === String(c.author.id);   // your own comment?
        if (canTouch(c.author) || mineCmt) {   // edit/delete your own comment (admins and dcamp admins can edit others')
          var cbody = node.querySelector(".content");
          cItems.push(
            { icon: "pen", label: t("Edit"), fn: function () { editComment(c, cbody, id); } },
            { icon: "trash-can", label: t("Delete"), danger: true, fn: function () {
              if (!confirm(t("Delete this comment? (restorable from Adminland)"))) return;
              api("comment_delete", { id: c.id }, "POST").then(function () { viewMessage(id); }).catch(showError);
            } });
        }
        // admin-only: a comment that started its own conversation can be lifted
        // out, taking the replies that followed it (it moves OTHER people's
        // comments, hence admin — the author's own single-comment offer is the
        // "this looks off-topic" card after posting).
        if (IS_DADMIN && !c.streaming) {
          cItems.push({ icon: "shuffle", label: t("Hoist to a new or existing topic"), fn: function () { hoistComment(c, id); } });
        }
        node.appendChild(actionMenu(cItems));
        scaleImgs(node);   // inline images -> display-sized .avif (original kept in data-full)
        fixInlineColors(node);   // drop unreadable near-black/near-white author colours (theme-safe)
        // Hide immediately if a country filter is on and this author isn't in it
        // (covers async / swept-in comments too).
        if (forumFilterActive() && FORUM_FILTER.countries.length && !projectIsSale(CUR_MSG_PROJECT)) {
          var cc = (c.author_country || "").toUpperCase();
          if (!(cc && FORUM_FILTER.countries.indexOf(cc) >= 0)) node.classList.add("country-hidden");
        }
        return node;
      }
      // ---- long-thread collapse ------------------------------------------
      // A thread over the collapse threshold ships only its FIRST 10 + LAST 10
      // comments (server: collapsed=1 + total + head + tail); we show those with
      // a "LOAD ALL MESSAGES" button between them. Clicking it re-opens the thread
      // with EVERY comment (viewMessage(id, null, true) -> the server sends the
      // whole thread, collapsed=0). A deep link to a specific comment is served
      // uncollapsed (focus), so a linked comment is never hidden.
      var cs = d.comments;
      var collapsed = d.collapsed == 1;
      function placeComment(c) {
        // first comment newer than the prior visit -> "Since your last visit" marker
        if (!unreadEl && lastVisit > 0 && c.created_at > lastVisit) {
          unreadEl = el('<div class="since-divider" id="since-last-visit"><span>' + esc(t("Since your last visit")) + '</span></div>');
          cwrap.appendChild(unreadEl);
        }
        cwrap.appendChild(commentNode(c));
      }
      if (collapsed) {
        var headN = d.head || 10;
        var hiddenN = (d.total || cs.length) - cs.length;   // total minus the head+tail we were sent
        cs.slice(0, headN).forEach(placeComment);           // first 10
        var loadBtn = el('<button type="button" class="btn small load-all-msgs">' + esc(t("Load all messages")) + " (" + hiddenN + ")</button>");
        loadBtn.addEventListener("click", function () { loadBtn.disabled = true; viewMessage(id, null, true); });
        cwrap.appendChild(loadBtn);
        cs.slice(headN).forEach(placeComment);              // last 10
      } else {
        cs.forEach(placeComment);
      }
      app.appendChild(cwrap);
      // comments are in the DOM now -> refresh the filter chip's "(N hidden)" note
      if (tfChip && tfChip.parentNode) { var _fresh = threadFilterChip(); if (_fresh) { tfChip.replaceWith(_fresh); tfChip = _fresh; } }
      // translate when source != viewer language; mirror the translated subject
      // into the breadcrumb "here" crumb + window title (they were left in the
      // source language even while the <h1> showed the translation).
      translateThread(id, m.lang, head.querySelector(".tr-subj"), bodyEl, commentEls,
        (m.subject_tr || m.body_tr) ? { subject: m.subject_tr, body: m.body_tr } : null,
        function (subj) {
          var hc = crumbs.querySelector(".here"); if (hc) hc.textContent = subj;
          document.title = subj;
        });
      // Land on a deep-linked comment (/dcamp/<board>/<slug>/<cid>).  Two things
      // used to defeat a plain scrollIntoView here.  First, on a long thread the
      // target may still be a PLACEHOLDER whose height is only an estimate
      // (phHeight), so scrolling at it lands in the wrong place the moment the
      // real comments arrive and every height above it changes -- fill its block
      // in first, exactly as the saved-position restore below does.  Second,
      // translateInto swaps comment bodies in asynchronously, and every swap
      // moves things again, so one scroll is never enough on a translated page:
      // re-assert while the page settles.  Any deliberate input from the reader
      // hands control straight back to them.
      function landOnComment(cid) {
        var taken = false;
        var evs = ["wheel", "touchstart", "keydown"];
        var onTake = function () { taken = true; };
        evs.forEach(function (ev) { window.addEventListener(ev, onTake, { passive: true }); });
        function centre(el) { el.scrollIntoView({ behavior: "auto", block: "center" }); }
        function land() {
          var t = document.getElementById("c-" + cid);
          if (!t) return;
          centre(t);
          t.classList.add("flash");
          // correct the landing as translation + neighbouring blocks settle
          [350, 900, 1800].forEach(function (ms) {
            setTimeout(function () {
              if (taken || !document.body.contains(cwrap)) return;
              var e = document.getElementById("c-" + cid);
              if (!e) return;
              var r = e.getBoundingClientRect();
              if (Math.abs((r.top + r.height / 2) - window.innerHeight / 2) > 120) centre(e);
            }, ms);
          });
          setTimeout(function () { evs.forEach(function (ev) { window.removeEventListener(ev, onTake); }); }, 2200);
        }
        // A deep-linked thread is served uncollapsed, so the target comment is
        // always present — just land on it.
        setTimeout(land, 60);
      }
      // Arrived from a Decent Commons item's Discussions list (?from=commons/<kind>/<slug>):
      // say so at the place that mentions it, and keep that place marked, so it's plain
      // why this thread was linked.
      if (REF_FROM && String(REF_FROM.mid || id) === String(id)) {
        var ref = REF_FROM; REF_FROM = null;
        var refAt = commentId ? document.getElementById("c-" + commentId) : bodyEl;
        if (refAt) {
          refAt.classList.add("ref-target");
          fetch("/api/commons/" + encodeURIComponent(ref.slug)).then(function (r) { return r.json(); }).then(function (j) {
            if (!j || !j.item || !document.body.contains(refAt)) return;
            var it = j.item;
            var note = el('<div class="ref-from">' + ic("cubes") + "<span>" + esc(t("You came here from")) + ' <a href="#/commons/' + esc(ref.kind) + "/" + esc(it.slug) + '">' + esc(it.title) + "</a> " +
              esc(t("in the Decent Commons.")) + " " + esc(commentId ? t("This comment mentions it.") : t("This post is about it.")) + "</span></div>");
            refAt.parentNode.insertBefore(note, refAt);
          }).catch(function () {});
        }
      }
      // Where to land: a remembered position from a reload wins (you were reading
      // there a moment ago), then a deep-linked comment, then the first unread.
      var routeTok = "/message/" + id;
      var saved = anchorRead(routeTok);
      if (saved && !commentId) {
        var doRestore = function () {
          if (!anchorApply(saved)) return;
          anchorClear(routeTok);
        };
        setTimeout(doRestore, 60);
      } else if (commentId) {
        landOnComment(commentId);
      } else if (unreadEl) {
        setTimeout(function () { unreadEl.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60);
      } else if (lastVisit > 0) {
        // Back on a thread you've read, with nothing new (and no remembered place,
        // e.g. opened from an e-mail in a fresh tab): land on the newest comment
        // instead of the top, so long threads don't need a scroll hunt (Andrew F,
        // comments 177021 + 177045).
        var allC = cwrap.querySelectorAll(".comment");
        if (allC.length > 1) setTimeout(function () { allC[allC.length - 1].scrollIntoView({ block: "start" }); }, 60);
      }
      // remember the reader's place, cheaply, while this thread is on screen
      var anchorTimer = null;
      var onAnchorScroll = function () {
        if (anchorTimer) return;
        anchorTimer = setTimeout(function () {
          anchorTimer = null;
          if (document.body.contains(cwrap)) anchorSave(routeTok, cwrap);
          else window.removeEventListener("scroll", onAnchorScroll);
        }, 350);
      };
      window.addEventListener("scroll", onAnchorScroll, { passive: true });
      // Save on the way out too, so a reload with no scrolling still remembers.
      // pagehide as well as beforeunload: iOS Safari often skips beforeunload, and
      // a large share of these readers are on iPads.
      var saveNow = function () { if (document.body.contains(cwrap)) anchorSave(routeTok, cwrap); };
      window.addEventListener("beforeunload", saveNow);
      window.addEventListener("pagehide", saveNow);
      document.addEventListener("visibilitychange", function () { if (document.hidden) saveNow(); });

      // comment composer (owners only; everyone else gets a read-only notice, except in
      // the For Sale forum, where any login may ask a question)
      if (!CAN_POST && !projectIsSale(m.project_id)) {
        app.appendChild(readOnlyNotice());
      } else {
        var box = el('<div class="composer flat"></div>');
        // label + a phone-only Send on one line (CSS shows one Send or the other by width)
        var cHead = el('<div class="composer-head"><label>' + esc(d.sale ? t("Add a public comment") : t("Add a comment")) + '</label></div>');
        var sendTop = el('<button class="btn primary">' + esc(d.sale ? t("Add public comment") : t("Add comment")) + '</button>');
        cHead.appendChild(sendTop);
        box.appendChild(el('<div class="field"></div>'));
        box.querySelector(".field").appendChild(cHead);
        var cDraftKey = "dcamp_draft_comment_" + m.id;
        var cDraft = draftLoad(cDraftKey);
        var editor = richEditor(t("Write a reply…  (⌘↵ to post)"), cDraft ? cDraft.body : "");
        COMMENT_EDITOR = editor;          // target for "Quote and reply"
        box.querySelector(".field").appendChild(editor);
        var cDW = draftWire(editor, cDraftKey, function () { return { body: editor.getHTML() }; });
        var actions = el('<div class="composer-actions"></div>');
        var send = el('<button class="btn primary cmt-send">' + esc(d.sale ? t("Add public comment") : t("Add comment")) + '</button>');
        actions.appendChild(send); actions.appendChild(el('<span class="spacer"></span>'));
        box.appendChild(actions);
        var cnative = projectIsNative(m.project_id);   // region/roaster forums skip the BC-link gate
        if (!cnative) bcWarn(box);          // beta: must link Basecamp to comment
        app.appendChild(box);
        function postComment() {
          if (UPLOADS > 0) { toast(t("Wait for attachments to finish uploading…")); return; }
          var body = editor.getHTML();
          if (!body) { editor.focusEditor(); return; }
          if (!cnative && !bcRequireLink()) return;
          api("comment_create", { message_id: m.id, body: body }, "POST").then(function (r) {
            cDW.cancel(); draftClear(cDraftKey);
            try { editor.trix.editor.loadHTML(""); } catch (e) {}   // empty the composer, keep it in place
            // Show my comment AND any peer comments that landed while I was reading,
            // all in place (see syncNewComments) rather than rebuilding the whole
            // thread -- which resets scroll to the top then sweeps back down.
            syncNewComments(true).catch(function () { viewMessage(id); });
            if (OFFTOPIC_ON && r && r.id) maybeOffTopic(r.id);   // #9: offer to move if off-topic
          }).catch(postCatch);
        }
        // #9: after posting, quietly ask whether the comment reads off-topic; if so,
        // OFFER the author the choice to move it to its own thread (never automatic).
        function maybeOffTopic(cid) {
          api("offtopic_suggest", { comment_id: cid }).then(function (r) {
            if (!r || !r.offtopic) return;
            var card = el('<div class="offtopic-offer"></div>');
            card.appendChild(el("<h3>" + ic("shuffle") + " " + esc(t("This looks off-topic")) + "</h3>"));
            card.appendChild(el('<p>' + esc(t("Your comment seems off topic for this thread. May I put it into a new topic of its own for you?")) + "</p>"));
            if (r.subject) card.appendChild(el('<p class="muted">' + esc(t("New thread")) + ': “' + esc(r.subject) + "”</p>"));
            var row = el('<div class="composer-actions"></div>');
            var yes = el('<button class="btn primary">' + esc(t("Yes, move it")) + "</button>");
            var no = el('<button class="btn">' + esc(t("No, keep it here")) + "</button>");
            row.appendChild(yes); row.appendChild(no); card.appendChild(row);
            no.addEventListener("click", closeModal);
            yes.addEventListener("click", function () {
              yes.disabled = true; yes.textContent = t("Moving…");
              api("offtopic_move", { comment_id: cid, subject: r.subject || "" }, "POST").then(function (mv) {
                closeModal(); toast(t("Moved to its own thread"));
                if (mv && mv.new_message_id) go("/message/" + mv.new_message_id);
                else viewMessage(id);
              }).catch(function (e) { yes.disabled = false; yes.textContent = t("Yes, move it"); showError(e); });
            });
            openModal(card);
          }).catch(function () {});
        }
        send.addEventListener("click", postComment);
        sendTop.addEventListener("click", postComment);
        bindCmdEnter(editor, postComment);
      }

      wireBoosts();
      modEmit("thread", { id: String(m.id), el: app, commons: cmn ? cmn.item.slug : "" });

      // Derek's @mention reply is a comment that types itself: stream it in place
      // (single-comment fast-poll) rather than re-rendering the whole thread.
      function startCommentStream() {
        if (pollTimer) return;
        pollTimer = setInterval(function () {
          var ids = Object.keys(streamComments);
          if (!ids.length) { clearInterval(pollTimer); pollTimer = null; return; }
          ids.forEach(function (cid) {
            api("comment_one", { id: cid }).then(function (r) {
              var c = r.comment, cnt = streamComments[cid];
              if (!c || !cnt) return;
              cnt.innerHTML = embedYouTube(c.body || "");
              if (!c.streaming) {
                var cm = cnt.closest(".comment"); if (cm) cm.classList.remove("streaming");
                delete streamComments[cid];
                translateSwap(cnt, "body", true, c.lang, c.body_tr ? { body: c.body_tr } : null);
              }
            }).catch(function () {});
          });
        }, 800);
      }
      if (Object.keys(streamComments).length) startCommentStream();

      var baseCount = d.comments.length;
      var baseLast = d.comments.length ? d.comments[d.comments.length - 1].id : 0;
      // Reconcile the rendered comment list with the server's, in place: append any
      // that appeared (mine or a peer's), drop any deleted/moderated away, and keep
      // the poll baseline current -- all WITHOUT rebuilding the thread, so nobody's
      // scroll position gets yanked to the top and back. doScroll reveals the newest
      // (true right after I post; the passive poll passes false so it never yanks a
      // reader mid-thread). Resolves with the number of comments added.
      function syncNewComments(doScroll) {
        // A COLLAPSED thread must never take the reconcile path below: that
        // removes any rendered node missing from the response, but a collapsed
        // thread only renders the first 10 + last 10, so the response's head+tail
        // window would delete the rest.  Here we only ever APPEND what is new
        // (a fresh comment is the newest, so it arrives in the tail window).
        if (collapsed) {
          return api("message", { id: id }).then(function (d2) {
            if (CUR_MSG_ID !== String(id)) return 0;
            var added = [];
            (d2.comments || []).forEach(function (c) {
              if (document.getElementById("c-" + c.id)) return;   // already on screen
              var node = commentNode(c);
              cwrap.appendChild(node);                            // newest ids sort last -> correct order
              translateSwap(node.querySelector(".content"), "body", true, c.lang, c.body_tr ? { body: c.body_tr } : null);
              node.classList.add("flash");
              added.push(node);
            });
            commentsH.textContent = t("Comments") + ": " + (d2.total || d2.comments.length);
            if (doScroll && added.length) added[added.length - 1].scrollIntoView({ behavior: "smooth", block: "center" });
            return added.length;
          });
        }
        return api("message", { id: id }).then(function (d2) {
          if (CUR_MSG_ID !== String(id)) return 0;              // navigated away mid-fetch
          var have = {}, live = {};
          d2.comments.forEach(function (c) { live[String(c.id)] = 1; });
          Array.prototype.forEach.call(cwrap.querySelectorAll(".comment"), function (n) {
            var cid = n.id.slice(2);                             // strip "c-" -> id
            if (!cid) return;
            if (live[cid]) have[cid] = 1; else n.remove();       // gone since we rendered
          });
          var added = [];
          d2.comments.forEach(function (c) {
            if (have[String(c.id)]) return;                      // already on screen
            var node = commentNode(c);
            cwrap.appendChild(node);                             // newest ids sort last -> correct order
            translateSwap(node.querySelector(".content"), "body", true, c.lang, c.body_tr ? { body: c.body_tr } : null);
            node.classList.add("flash");
            added.push(node);
          });
          if (added.length) wireBoosts();                       // reactions on the new comments
          commentsH.textContent = t("Comments") + ": " + cwrap.querySelectorAll(".comment").length;
          baseCount = d2.comments.length;                     // keep the poll baseline current
          baseLast = d2.comments.length ? d2.comments[d2.comments.length - 1].id : 0;
          if (Object.keys(streamComments).length) startCommentStream();   // a streamed (Derek) reply slid in
          if (doScroll && added.length) added[added.length - 1].scrollIntoView({ behavior: "smooth", block: "center" });
          return added.length;
        });
      }

      // Background poll: watch for a change, then reconcile in place. adaptivePoll
      // runs fast (~3s) while the tab is focused, backs off when idle, and pauses
      // while the tab is backgrounded (resuming on refocus). Because we now append
      // in place, a peer's reply can appear even while you're mid-draft without
      // clobbering the composer.
      POLL = adaptivePoll(function () {
        return api("message_poll", { id: id }).then(function (s) {
          if (CUR_MSG_ID !== String(id)) return false;          // navigated away
          if (s.count === baseCount && s.last_id === baseLast) return false;
          return syncNewComments(false).then(function (n) { return n > 0; });
        }).catch(function () { return false; });
      });
    }).catch(function (e) {
      showError(e);
      if (CUR_MSG_ID !== String(id)) return;
      // Load all messages failed: the thread is still there, so let the reader try again
      var lb = app.querySelector(".load-all-msgs");
      if (lb) { lb.disabled = false; return; }
      // the thread never loaded: say so, with Try again for the same thread and reply
      // (Jeff's SPA-improvements.md)
      if (!app.querySelector(".msg-detail")) {
        clear(app);
        var box = el('<div class="empty">' + esc(t("This topic couldn’t be loaded.")) + ' <button type="button" class="btn small">' + esc(t("Try again")) + "</button></div>");
        box.querySelector("button").addEventListener("click", function () { viewMessage(id, commentId, showAll, cmn); });
        app.appendChild(box);
      }
    });
    });
  }

  // inline admin edit of a comment
  function editComment(c, contentEl, msgId) {
    var box = el('<div class="comment-edit"></div>');
    var editor = richEditor(t("Edit comment…"), c.body || "");
    box.appendChild(editor);
    var bar = el('<div class="composer-actions" style="margin-top:8px"></div>');
    var save = el('<button class="btn primary small">' + esc(t("Save")) + '</button>');
    var cancel = el('<button class="btn subtle small">' + esc(t("Cancel")) + '</button>');
    bar.appendChild(save); bar.appendChild(cancel); bar.appendChild(el('<span class="spacer"></span>'));
    box.appendChild(bar);
    contentEl.replaceWith(box);
    setTimeout(function () { editor.focusEditor(); }, 30);
    cancel.addEventListener("click", function () { viewMessage(msgId); });
    box.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); cancel.click(); } });
    bindCmdEnter(editor, function () { save.click(); });
    save.addEventListener("click", function () {
      if (UPLOADS > 0) { toast(t("Wait for attachments to finish uploading…")); return; }
      var body = editor.getHTML();
      if (!body) { editor.focusEditor(); return; }
      api("comment_update", { id: c.id, body: body }, "POST").then(function () { viewMessage(msgId); }).catch(showError);
    });
  }

  // boost click handling (delegated within current view).  Each bar is wired ONCE
  // (bar._wired): this runs again after every reaction change and after new
  // comments slide in, and re-adding the listener used to stack handlers, so after
  // a few changes one click sent several boost_toggle requests and the reaction
  // that stuck depended on whether that count was odd or even (Andrew F, 2026-11-24).
  function wireBoosts() {
    Array.prototype.forEach.call(app.querySelectorAll(".boosts"), wireBoostBar);
  }
  function wireBoostBar(bar) {
    if (bar._wired) return;
    bar._wired = true;
    bar.addEventListener("click", function (e) {
      var btn = e.target.closest(".boost");
      if (!btn) return;
      var ptype = bar.getAttribute("data-ptype"), pid = bar.getAttribute("data-pid");
      if (btn.hasAttribute("data-add")) {
        pickEmoji(function (emoji) { sendBoost(bar, ptype, pid, emoji); }, btn);
      } else {
        sendBoost(bar, ptype, pid, btn.getAttribute("data-emoji"));
      }
    });
  }
  function sendBoost(bar, ptype, pid, emoji) {
    // one request at a time per bar: a second click before the first answer would
    // toggle against stale state and then try to replace a bar that's already gone
    if (bar._busy) return;
    bar._busy = true;
    var hideAdd = bar.getAttribute("data-hideadd") === "1";
    api("boost_toggle", { parent_type: ptype, parent_id: pid, content: emoji }, "POST").then(function (r) {
      var fresh = el(boostsHtml(r.boosts, ptype, pid, hideAdd));
      if (bar.parentNode) bar.parentNode.replaceChild(fresh, bar);
      wireBoostBar(fresh);
    }).catch(function (e) { bar._busy = false; showError(e); });
  }
  // reactions (no inline +) followed by a +emoji add button — one top-right cluster
  // Follow / Following toggle, top-right of the thread just under the ⋯ menu.  Following
  // = you get "comment on a thread you follow" notifications for it (started it,
  // commented, or pressed Follow); unfollowing is the same as the e-mail "stop
  // notifying me of this thread" link.
  function followToggle(mid, following) {
    var b = el('<button class="btn subtle small thread-follow"></button>');
    function paint() {
      b.classList.toggle("on", following);
      b.innerHTML = following ? ic("check") + '<span class="lbl">' + esc(t("Following")) + "</span>"
                               : ic("bell") + '<span class="lbl">' + esc(t("Follow")) + "</span>";
      b.title = following
        ? t("You’re notified of new comments on this thread (choose popup or e-mail in My settings). Click to stop, which also leaves it out of your summaries.")
        : t("Get notified of new comments on this thread");
    }
    paint();
    b._setFollowing = function (v) { following = !!v; paint(); };   // the ⋯ menu's Mute repaints it
    b.addEventListener("click", function () {
      b.disabled = true;
      api("thread_follow", { id: mid, follow: following ? 0 : 1 }, "POST").then(function (r) {
        following = r.following == 1; b.disabled = false; paint();
        if (b._onChange) b._onChange(following);
        toast(following ? t("Following this thread.") : t("You won’t be notified about this thread any more, and it’s left out of your summaries."));
      }).catch(function (e) { b.disabled = false; showError(e); });
    });
    return b;
  }
  // The message's reactions cluster sits absolutely in the top-right corner, with
  // the Follow toggle under the ⋯ menu.  The head row reserves room on the right
  // only for the Follow toggle; when the subject's first line would run into the
  // reactions, the whole head drops below the reactions row instead of the title
  // being squeezed into a narrow column.  On phones the cluster is static (below
  // the post) and the CSS padding applies.
  function fitHeadToCluster(head, cluster) {
    function fit() {
      head.style.marginTop = "";
      if (getComputedStyle(cluster).position !== "absolute") { head.style.paddingRight = ""; return; }
      var fb = head.querySelector(".thread-follow");
      head.style.paddingRight = Math.max(fb ? fb.offsetWidth : 0, 24) + "px";
      var subj = head.querySelector("h1 .tr-subj"), line = subj && subj.getClientRects()[0];
      var c = cluster.getBoundingClientRect();
      if (line && line.right > c.left - 8 && line.top < c.bottom + 12) {
        head.style.marginTop = Math.ceil(c.bottom + 12 - line.top) + "px";
      }
    }
    requestAnimationFrame(fit);
    if (window.ResizeObserver) { var ro = new ResizeObserver(fit); ro.observe(cluster); ro.observe(head); }
  }
  function reactCluster(boosts, ptype, pid) {
    var wrap = el('<div class="react-cluster"></div>');
    wrap.appendChild(el(boostsHtml(boosts, ptype, pid, true)));
    var add = el('<button class="react-add" title="' + esc(t("Add a reaction")) + '">😊&#8202;+</button>');
    add.addEventListener("click", function () {
      pickEmoji(function (emoji) { var bar = wrap.querySelector(".boosts"); if (bar) sendBoost(bar, ptype, pid, emoji); }, add);
    });
    wrap.appendChild(add);
    return wrap;
  }
  // ---- floating popover (anchored to an element) ------------------------
  var CUR_POP = null, CUR_POP_RO = null;
  function popOutside(e) { if (CUR_POP && !CUR_POP.contains(e.target)) closePopover(); }
  function closePopover() {
    if (CUR_POP_RO) { CUR_POP_RO.disconnect(); CUR_POP_RO = null; }
    if (CUR_POP) { CUR_POP.remove(); CUR_POP = null; document.removeEventListener("mousedown", popOutside, true); }
  }
  // place `node` just to the right of `anchor` (flips left / clamps on-screen)
  function openPopover(anchor, node) {
    closePopover();
    var pop = el('<div class="dc-pop"></div>');
    pop.appendChild(node);
    document.body.appendChild(pop);
    var r = anchor.getBoundingClientRect();
    // Re-clamp on every size change: cards whose content arrives async (e.g. the
    // member card's shared-shots section) grow AFTER the first placement and would
    // otherwise hang off the bottom of the viewport.
    // Under a CSS zoom on the page (e.g. the explainer-video recorder's html{zoom:1.5}) the rects
    // are screen pixels but the CSS lengths written here get multiplied by the zoom: divide by it.
    var Z = (parseFloat(getComputedStyle(document.documentElement).zoom) || 1) * (parseFloat(getComputedStyle(document.body).zoom) || 1);
    function clamp() {
      var pr = pop.getBoundingClientRect();
      var left = (pr.width && r.right + 8 + pr.width > window.innerWidth - 8) ? Math.max(8, r.left - pr.width - 8) : r.right + 8;
      var top = (pr.height && r.top + pr.height > window.innerHeight - 8) ? Math.max(8, window.innerHeight - pr.height - 8) : r.top;
      pop.style.left = (left + window.scrollX) / Z + "px";
      pop.style.top = (top + window.scrollY) / Z + "px";
    }
    pop.style.left = (r.right + 8 + window.scrollX) / Z + "px";
    pop.style.top = (r.top + window.scrollY) / Z + "px";
    requestAnimationFrame(clamp);
    if (window.ResizeObserver) { CUR_POP_RO = new ResizeObserver(clamp); CUR_POP_RO.observe(pop); }
    CUR_POP = pop;
    setTimeout(function () { document.addEventListener("mousedown", popOutside, true); }, 0);
    return pop;
  }

  // Open a dropdown upward when it would run past the bottom of the scrolling pane
  // it sits in (or the window), e.g. the ⋯ on the last DM above the composer.
  function menuFit(list) {
    var r = list.getBoundingClientRect(), bottom = window.innerHeight, top = 0;
    for (var p = list.parentElement; p && p !== document.body; p = p.parentElement) {
      var ov = getComputedStyle(p).overflowY;
      if (ov === "auto" || ov === "scroll" || ov === "hidden") {
        var pr = p.getBoundingClientRect();
        bottom = Math.min(bottom, pr.bottom); top = Math.max(top, pr.top);
        break;
      }
    }
    var btn = list.previousElementSibling, br = btn ? btn.getBoundingClientRect() : r;
    if (r.bottom > bottom && br.top - top > bottom - br.bottom) list.classList.add("up");
  }

  // a ⋯ dropdown menu (top-right of messages/comments). items: {icon,label,fn,danger}
  // or {dyn,fn} where dyn() -> {icon,label} is re-read each time the menu opens
  // (a toggle such as Bookmark / Remove bookmark).
  function actionMenu(items) {
    var wrap = el('<div class="action-menu"><button class="am-btn" title="' + esc(t("Actions")) + '">' + ic("ellipsis") + '</button><div class="am-list hidden"></div></div>');
    var btn = wrap.querySelector(".am-btn"), list = wrap.querySelector(".am-list");
    var dyns = [];
    function itemHtml(it) { return (it.icon ? ic(it.icon) + " " : "") + esc(it.label); }
    items.forEach(function (it) {
      if (!it) return;
      var a = el('<button class="am-item' + (it.danger ? " danger" : "") + '">' + itemHtml(it.dyn ? it.dyn() : it) + "</button>");
      a.addEventListener("click", function (e) { e.stopPropagation(); list.classList.add("hidden"); it.fn(); });
      if (it.dyn) dyns.push([a, it.dyn]);
      list.appendChild(a);
    });
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var willOpen = list.classList.contains("hidden");
      Array.prototype.forEach.call(document.querySelectorAll(".am-list"), function (l) { l.classList.add("hidden"); });
      if (willOpen) {
        dyns.forEach(function (d) { d[0].innerHTML = itemHtml(d[1]()); });
        list.classList.remove("up");
        list.classList.remove("hidden");
        menuFit(list);
      }
    });
    return wrap;
  }

  // rich, tabbed emoji picker with search + free-text "note" boosts
  function pickEmoji(cb, anchor) {
    var data = window.DCAMP_EMOJI || [["Boosts", BOOST_EMOJI.map(function (e) { return [e, ""]; })]];
    var pop = el('<div class="emoji-picker"></div>');
    var search = el('<input class="emoji-search input" placeholder="' + esc(t("Search emoji, or type a short note…")) + '" autocomplete="off">');
    var addText = el('<div class="emoji-addtext hidden"></div>');
    var tabs = el('<div class="emoji-tabs"></div>');
    var grid = el('<div class="emoji-grid"></div>');
    pop.appendChild(search); pop.appendChild(addText);
    pop.appendChild(el('<div class="emoji-lbl">' + esc(t("Categories")) + '</div>'));
    pop.appendChild(tabs);
    pop.appendChild(el('<div class="emoji-lbl">' + esc(t("Pick an emoji:")) + '</div>'));
    pop.appendChild(grid);
    function addBtn(emoji) {
      var b = el('<button class="ep-emoji">' + boostGlyph(emoji) + "</button>");
      b.addEventListener("click", function () { closePopover(); cb(emoji); });
      grid.appendChild(b);
    }
    function renderCat(idx) {
      clear(grid);
      Array.prototype.forEach.call(tabs.children, function (t, i) { t.classList.toggle("active", i === idx); });
      data[idx][1].forEach(function (e) { addBtn(e[0]); });
    }
    // distinct tab icons for categories whose first emoji also appears in the grid
    var TAB_ICON = { "Boosts": "💯" };
    data.forEach(function (cat, i) {
      var ico = TAB_ICON[cat[0]] || (cat[1][0] ? cat[1][0][0] : "");
      var t = el('<button class="emoji-tab" title="' + esc(cat[0]) + '">' + (ico ? boostGlyph(ico) : "•") + "</button>");
      t.addEventListener("click", function () { search.value = ""; addText.classList.add("hidden"); renderCat(i); });
      tabs.appendChild(t);
    });
    function offerText() {
      clear(addText);
      var tt = search.value.trim().slice(0, 16);
      if (!tt) { addText.classList.add("hidden"); return; }
      var ab = el('<button class="btn primary small">' + esc(t("Add note:")) + ' “' + esc(tt) + "”</button>");
      ab.addEventListener("click", function () { closePopover(); cb(tt); });
      addText.appendChild(ab); addText.classList.remove("hidden");
    }
    search.addEventListener("input", function () {
      var q = search.value.trim().toLowerCase();
      if (!q) { addText.classList.add("hidden"); renderCat(0); return; }
      clear(grid);
      var seen = {}, n = 0;
      data.forEach(function (cat) {
        cat[1].forEach(function (e) {
          if (n >= 90 || seen[e[0]]) return;
          // word-prefix match only (so "cat" matches "cat", not "lo-cat-ion")
          if ((" " + e[1]).toLowerCase().indexOf(" " + q) >= 0) { seen[e[0]] = 1; addBtn(e[0]); n++; }
        });
      });
      offerText();
    });
    search.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); var tt = search.value.trim().slice(0, 16); if (tt) { closePopover(); cb(tt); } }
    });
    renderCat(0);
    openPopover(anchor, pop);
    setTimeout(function () { search.focus(); }, 30);
  }

  // ---- person card (Basecamp-style) -------------------------------------
  var PEOPLE = {};                       // id -> person object (for the card)
  function personLink(person, inner) {   // wrap a name/avatar so a click shows the card
    if (person && person.id) PEOPLE[person.id] = person;
    return '<span class="dc-person" data-pid="' + (person ? person.id : 0) + '">' + inner + "</span>";
  }
  // merge a person's messages/comments/chat into one time-sorted activity list
  function personActivityRows(d) {
    var rows = [];
    // *_tr = the server's cached translation into the viewer's language ("" when none)
    (d.messages || []).forEach(function (m) { rows.push({ t: m.created_at, kind: "message", link: "#/message/" + m.id, label: m.subject_tr || m.subject }); });
    (d.comments || []).forEach(function (c) { rows.push({ t: c.created_at, kind: "comment", link: "#/message/" + c.message_id + "?c=" + c.id, label: c.message_subject_tr || c.message_subject, snip: stripHtml(c.body_tr || c.body).slice(0, 90) }); });
    (d.chat || []).forEach(function (h) { rows.push({ t: h.created_at, kind: "chat", link: "#/chat?m=" + h.id, label: t("Chat Room"), snip: stripHtml(h.body_tr || h.body).slice(0, 90) }); });
    rows.sort(function (a, b) { return b.t - a.t; });
    return rows;
  }
  function activityRowEl(r, closeFn) {
    var kindLabel = r.kind === "message" ? ic("pen-to-square") + " " + esc(t("posted")) : r.kind === "chat" ? ic("comment") + " " + esc(t("chatted")) : ic("comment") + " " + esc(t("commented"));
    var row = el('<a class="act-row" href="' + r.link + '">' +
      '<span class="act-kind">' + kindLabel + "</span>" +
      '<span class="act-label">' + esc(r.label || "(untitled)") + (r.snip ? ' <span class="act-snip">— ' + esc(r.snip) + "</span>" : "") + "</span>" +
      '<span class="act-when">' + ago(r.t) + "</span></a>");
    row.addEventListener("click", function (e) {
      e.preventDefault(); if (closeFn) closeFn();
      go(r.link);   // explicit navigation (go() re-dispatches even if already there)
    });
    return row;
  }
  // ---- shot preview sparkline (ported from /support/espressomachine's
  // shot_history.js) -------------------------------------------------------
  // The preview blob is 40 points x 4 channels (pressure, flow, weight,
  // temperature) of int16, base64, little-endian, scaled by [100,100,10,10].
  function decodeShotPreview(b64) {
    if (!b64) return null;
    try {
      var bin = atob(b64), buf = new ArrayBuffer(bin.length), u8 = new Uint8Array(buf);
      for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      var dv = new DataView(buf), out = [], N = 40, SC = [100, 100, 10, 10], k = 0;
      for (var c = 0; c < 4; c++) { var a = []; for (var j = 0; j < N; j++, k++) a.push(dv.getInt16(k * 2, true) / SC[c]); out.push(a); }
      return { pressure: out[0], flow: out[1], weight: out[2] };
    } catch (e) { return null; }
  }
  function shotSparkline(host, cur) {
    if (!cur) return;
    var c = document.createElement("canvas"), w = 84, h = 30, dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = w * dpr; c.height = h * dpr; c.style.width = w + "px"; c.style.height = h + "px";
    host.appendChild(c);
    var x = c.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    function line(vals, max, col, lw, alpha) {
      if (!max || !vals) return;
      x.beginPath();
      for (var i = 0; i < vals.length; i++) {
        var px = 1 + (w - 2) * (i / (vals.length - 1));
        var py = h - 2 - (h - 4) * Math.max(0, Math.min(1, vals[i] / max));
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.strokeStyle = col; x.lineWidth = lw; x.globalAlpha = alpha; x.lineJoin = "round"; x.stroke(); x.globalAlpha = 1;
    }
    line(cur.weight, 36, "#b45309", 1.3, 0.5);
    line(cur.flow, 4, "#2563eb", 1.3, 0.85);
    line(cur.pressure, 10, "#0f9c7c", 1.6, 1);
  }
  // Fetch + render a person's most-recent PUBLICLY SHARED espressos into the
  // member card (mirrors the /support/espressomachine list: a small pressure/
  // flow/weight sparkline next to the profile + bean, linking to the full chart).
  function fillMemberShots(card, personId) {
    api("member_shots", { id: personId }).then(function (d) {
      var shots = (d && d.shots) || [];
      if (!shots.length) return;
      card.appendChild(el('<div class="pc-act-h">' + esc(t("Recent espressos")) + "</div>"));
      var list = el('<div class="pc-shots"></div>');
      shots.forEach(function (s) {
        var bean = [s.roaster, s.bean].filter(function (v) { return v && v !== ""; });
        var beanTxt = bean.length === 2 && bean[0] === bean[1] ? bean[0] : bean.join(" · ");
        var row = el('<a class="pc-shot" href="' + esc(s.url) + '" target="_blank" rel="noopener">' +
          '<span class="pc-shot-spark"></span>' +
          '<span class="pc-shot-meta"><span class="pc-shot-prof">' + esc(s.profile || t("Espresso")) + "</span>" +
          (beanTxt ? '<span class="pc-shot-bean">' + esc(beanTxt) + "</span>" : "") +
          '<span class="pc-shot-when">' + esc(ago(s.ts)) + "</span></span></a>");
        list.appendChild(row);
        shotSparkline(row.querySelector(".pc-shot-spark"), decodeShotPreview(s.preview));
      });
      card.appendChild(list);
    }).catch(function () {});
  }
  // Their 5 most recently made cocktails on Decent Cocktails (only when they share what they
  // made): picture + name, each linking to the recipe, and More to their Made page.
  function fillMemberCocktails(card, personId) {
    api("member_cocktails", { id: personId }).then(function (d) {
      var cs = (d && d.cocktails) || [];
      if (!cs.length) return;
      var h = el('<div class="pc-act-h">' + esc(t("Recent cocktails")) + "</div>");
      card.appendChild(h);
      var list = el('<div class="pc-shots pc-cocktails"></div>');
      cs.forEach(function (c) {
        list.appendChild(el('<a class="pc-shot" href="' + esc(c.url) + '" target="_blank" rel="noopener">' +
          (c.img ? '<img class="pc-ck-img" src="' + esc(c.img) + '" alt="" loading="lazy">' : "") +
          '<span class="pc-shot-meta"><span class="pc-shot-prof">' + esc(c.name) + "</span>" +
          '<span class="pc-shot-when">' + esc(ago(c.ts)) + "</span></span></a>"));
      });
      if (d.more_url) list.appendChild(el('<a class="pc-ck-more" href="' + esc(d.more_url) + '" target="_blank" rel="noopener">' + esc(t("More")) + " &rarr;</a>"));
      card.appendChild(list);
    }).catch(function () {});
  }
  // person hover-card: avatar, badges, one-line "about", city/country, and their
  // 5 most recent activities inline.  `data` (from person_card) carries city,
  // country_code and the activity arrays; falls back gracefully if absent.
  function showPersonCard(person, anchor, data) {
    if (!person) return;
    data = data || {};
    var card = el('<div class="person-card"></div>');
    card.appendChild(el('<div class="pc-head"></div>'));
    var head = card.querySelector(".pc-head");
    head.appendChild(el('<div class="pc-avatar">' + avatar(person, "xl") + "</div>"));
    var badges = "";
    if (person.is_decent == 1) badges += '<span class="decent-badge">DECENT</span> ';
    if (person.machine) badges += '<span class="owner-badge">' + machineIco(person) + " " + esc(person.machine) + "</span>";
    else if (person.is_member == 1) badges += '<span class="owner-badge">' + ic("mug-hot") + " " + esc(t("owner")) + '</span>';
    if (badges) head.appendChild(el('<div class="pc-badges">' + badges + "</div>"));
    head.appendChild(el('<div class="pc-name">' + esc(person.name) + "</div>"));
    var sub = (person.is_decent == 1) ? t("Decent Espresso staff") : "";   // machine already shown in the badge
    if (sub) head.appendChild(el('<div class="pc-sub">' + sub + "</div>"));
    if (person.about) head.appendChild(el('<div class="pc-about">' + esc(person.about) + "</div>"));
    // Identity line: every card shows the person's dcamp id (the id used in
    // @mention links, e.g. #/p/9).  Admins also see the person's email + their
    // decent website id; on your OWN card it shows your decent user id.
    var isMe = ME && person.id && String(person.id) === String(ME.id);
    var parts = [];
    if (isMe) parts.push(esc(t("This is you")));
    if (IS_DADMIN && data.admin_email) parts.push(esc(data.admin_email));
    parts.push(esc(t("dcamp id")) + " " + esc(String(person.id)));
    if (IS_ADMIN && data.decent_id) parts.push(esc(t("decent id")) + ' <a class="em" href="https://decentespresso.com/admin/billing?memberid=' + encodeURIComponent(String(data.decent_id)) + '" target="_blank" rel="noopener">' + esc(String(data.decent_id)) + "</a>");
    else if (isMe && MY_USERID) parts.push(esc(t("decent user id")) + " " + esc(String(MY_USERID)));
    if (person.id) head.appendChild(el('<div class="pc-ids">' + parts.join(" · ") + "</div>"));
    if (IS_DADMIN && data.banned) head.appendChild(el('<div class="pc-banned">' + ic("ban") + " " + esc(t("Banned from posting")) +
      (data.ban_reason ? ": " + esc(data.ban_reason) : "") + "</div>"));
    if (IS_DADMIN && data.is_dadmin) head.appendChild(el('<div class="pc-dadmin">' + ic("shield-halved") + " " + esc(t("dcamp admin")) + "</div>"));
    var cName = (data.country_code && window.countries && window.countries[data.country_code]) ? window.countries[data.country_code] : (data.country_code || "");
    var where = [data.city, cName].filter(Boolean).join(", ");
    if (where) head.appendChild(el('<div class="pc-loc">' + ic("location-dot") + " " + esc(where) + "</div>"));
    // Action buttons (DM / Mute / Report / Moderate) laid out side by side in one row.
    var acts = el('<div class="pc-actions"></div>');
    if (CAN_POST && person.id && (!ME || String(person.id) !== String(ME.id))) {
      var ping = el('<button class="btn primary pc-ping">' + ic("envelope") + " " + esc(t("Direct message")) + ' ' + esc((person.name || "").split(" ")[0]) + "</button>");
      ping.addEventListener("click", function () { closePopover(); api("dm_direct", { person: person.id }, "POST").then(function (r) { go("/pings/" + r.id); }).catch(showError); });
      acts.appendChild(ping);
    }
    // Mute / unmute: hides this person's posts, comments, chat and DMs from you and
    // silences their notifications.  Offered for anyone but yourself (read-only
    // members can mute too).  data.muted seeds the initial label.
    if (person.id && (!ME || String(person.id) !== String(ME.id))) {
      var muted = !!data.muted;
      var mute = el('<button class="btn subtle small pc-mute"></button>');
      function paintMute() {
        mute.innerHTML = muted
          ? ic("volume-high") + " " + esc(t("Unmute"))
          : ic("volume-xmark") + " " + esc(t("Mute"));
      }
      paintMute();
      mute.addEventListener("click", function () {
        mute.disabled = true;
        var want = !muted;
        api(want ? "person_mute" : "person_unmute", { id: person.id }, "POST").then(function () {
          muted = want; mute.disabled = false; paintMute();
          toast(muted ? t("Muted. Their posts and messages are now hidden from you.") : t("Unmuted."));
        }).catch(function (e) { mute.disabled = false; showError(e); });
      });
      acts.appendChild(mute);
    }
    // Report this person: any logged-in member (not yourself) can flag someone as
    // abusive / inappropriate.  Opens a dialog for the reason; submitting auto-
    // moderates the person and queues the report for admins under Adminland >
    // Moderators > Reported members.
    if (person.id && ME && String(person.id) !== String(ME.id)) {
      var rep = el('<button class="btn subtle small pc-report">' + ic("flag") + " " + esc(t("Report")) + "</button>");
      rep.addEventListener("click", function () { reportPersonDialog(person); });
      acts.appendChild(rep);
    }
    // Moderate / un-moderate (ADMINS ONLY): while a person is moderated, every new
    // post they make is held for review in Adminland > Moderators.  data.moderated
    // is only sent to admins, so this stays hidden for everyone else.
    var mayAct = IS_ADMIN || (IS_DADMIN && data.can_touch == 1);   // not on staff / other dcamp admins
    if (IS_DADMIN && mayAct && person.id && (!ME || String(person.id) !== String(ME.id))) {
      var moderated = !!data.moderated;
      var modb = el('<button class="btn subtle small pc-moderate"></button>');
      function paintModerate() {
        modb.innerHTML = moderated
          ? ic("gavel") + " " + esc(t("Un-moderate"))
          : ic("gavel") + " " + esc(t("Moderate"));
        modb.classList.toggle("on", moderated);
      }
      paintModerate();
      modb.addEventListener("click", function () {
        modb.disabled = true;
        var want = !moderated;
        api(want ? "person_moderate" : "person_unmoderate", { id: person.id }, "POST").then(function () {
          moderated = want; modb.disabled = false; paintModerate();
          toast(moderated ? t("Now moderated. Every post they make will be held for review.") : t("No longer moderated."));
        }).catch(function (e) { modb.disabled = false; showError(e); });
      });
      acts.appendChild(modb);
    }
    // Ban / lift ban (dcamp admins): a banned member can still read, but can't post,
    // comment, chat or send DMs.  A reason is required; it shows on their card and
    // in the ban list (Adminland > Moderation).
    if (IS_DADMIN && mayAct && person.id && (!ME || String(person.id) !== String(ME.id))) {
      var banned = !!data.banned;
      var banb = el('<button class="btn subtle small pc-ban"></button>');
      var paintBan = function () {
        banb.innerHTML = ic("ban") + " " + esc(banned ? t("Lift ban") : t("Ban"));
        banb.classList.toggle("on", banned);
      };
      paintBan();
      banb.addEventListener("click", function () {
        var reason = "";
        if (!banned) {
          reason = prompt(ti("Ban {name} from posting? They can still read. Why?", { name: person.name || "" }));
          if (reason == null) return;
          if (!reason.trim()) { toast(t("Please give a reason for the ban")); return; }
        } else if (!confirm(ti("Lift the ban on {name}?", { name: person.name || "" }))) return;
        banb.disabled = true;
        api(banned ? "person_unban" : "person_ban", { id: person.id, reason: reason }, "POST").then(function () {
          banned = !banned; banb.disabled = false; paintBan();
          toast(banned ? t("Banned. They can read but no longer post.") : t("Ban lifted."));
        }).catch(function (e) { banb.disabled = false; showError(e); });
      });
      acts.appendChild(banb);
    }
    if (acts.children.length) head.appendChild(acts);
    var rows = personActivityRows(data);
    if (rows.length) {
      card.appendChild(el('<div class="pc-act-h">' + esc(t("Recent activity")) + "</div>"));
      var list = el('<div class="pc-act"></div>');
      rows.slice(0, 5).forEach(function (r) { list.appendChild(activityRowEl(r, closePopover)); });
      card.appendChild(list);
      if (person.id && rows.length > 5) {
        var more = el('<button class="btn subtle small pc-seeall">' + esc(t("See all activity")) + "</button>");
        more.addEventListener("click", function () { closePopover(); showActivity(person); });
        card.appendChild(more);
      }
    }
    // Their most-recent publicly-shared espressos (lazy: one extra request that
    // appends below the activity once it lands, so the card paints immediately).
    if (person.id) fillMemberShots(card, person.id);
    if (person.id) fillMemberCocktails(card, person.id);
    openPopover(anchor || document.body, card);
  }
  // fetch a person's full card data (person + location + recent activity) and show it
  function showPersonCardById(id, anchor) {
    api("person_card", { id: id }).then(function (d) {
      if (d && d.person && d.person.id) { PEOPLE[d.person.id] = d.person; showPersonCard(d.person, anchor, d); }
    }).catch(function () {});
  }
  // Modal: report a person as abusive / inappropriate.  The page the reporter is
  // currently on (location.href) is captured automatically and sent with their
  // reason, so a moderator can see where the behaviour happened.
  function reportPersonDialog(person) {
    if (!person || !person.id) return;
    closePopover();
    var pageUrl = location.href;
    var node = el('<div class="report-dialog"></div>');
    node.appendChild(el('<h2>' + ic("flag") + " " + esc(t("Report this person")) + "</h2>"));
    node.appendChild(el('<div class="report-who">' + avatar(person, "") + "<span>" + esc(person.name || "") + "</span></div>"));
    node.appendChild(el('<div class="sub report-intro">' +
      esc(t("Please explain why you would like to report this person, and why you think they have been posting inappropriately. Your report is sent to the moderators.")) + "</div>"));
    var ta = el('<textarea class="report-reason" rows="6"></textarea>');
    ta.setAttribute("placeholder", t("Why are you reporting this person?"));
    node.appendChild(ta);
    node.appendChild(el('<div class="sub report-url">' + ic("link") + " " +
      esc(t("This page is included with your report:")) + " " + esc(pageUrl) + "</div>"));
    var actions = el('<div class="report-actions"></div>');
    var cancel = el('<button class="btn subtle">' + esc(t("Cancel")) + "</button>");
    cancel.addEventListener("click", closeModal);
    var send = el('<button class="btn primary">' + ic("flag") + " " + esc(t("Submit report")) + "</button>");
    send.addEventListener("click", function () {
      var reason = (ta.value || "").trim();
      if (!reason) { ta.focus(); toast(t("Please say why you are reporting this person.")); return; }
      send.disabled = true;
      api("report_person", { id: person.id, reason: reason, url: pageUrl }, "POST").then(function () {
        closeModal();
        toast(t("Thank you. Your report has been sent to the moderators."));
      }).catch(function (e) { send.disabled = false; showError(e); });
    });
    actions.appendChild(cancel);
    actions.appendChild(send);
    node.appendChild(actions);
    openModal(node);
    setTimeout(function () { ta.focus(); }, 30);
  }
  // a person's full recent activity, in a modal, each linked
  function showActivity(person) {
    api("person_activity", { id: person.id }).then(function (d) {
      var node = el('<div class="activity"></div>');
      node.appendChild(el('<h2>' + esc(person.name) + " — " + esc(t("Recent activity")) + "</h2>"));
      var list = el('<div class="act-list"></div>');
      var rows = personActivityRows(d);
      if (!rows.length) list.appendChild(el('<div class="empty">' + esc(t("No activity.")) + "</div>"));
      rows.forEach(function (r) { list.appendChild(activityRowEl(r, closeModal)); });
      node.appendChild(list);
      openModal(node, true);   // 70%-wide modal
    }).catch(showError);
  }
  function setupPersonCards() {
    app.addEventListener("click", function (e) {
      // @mention links inside bodies -> person card
      var ml = e.target.closest && e.target.closest('a[href*="#/p/"], a[href^="#/p/"]');
      if (ml) {
        var mm = (ml.getAttribute("href") || "").match(/#\/p\/(\d+)/);
        if (mm) { e.preventDefault(); e.stopPropagation(); showPersonCardById(mm[1], ml); return; }
      }
      var pe = e.target.closest && e.target.closest(".dc-person");
      if (!pe || !pe.getAttribute("data-pid") || pe.getAttribute("data-pid") === "0") return;
      e.preventDefault(); e.stopPropagation();
      showPersonCardById(pe.getAttribute("data-pid"), pe);
    }, true);
  }

  // =======================================================================
  // VIEW: members — every dcamp account; a badge marks who may post (owners)
  // =======================================================================
  // F2: shared admin member/account search — a debounced input + a results list.
  // The three admin pickers (dcamp identity #15, Experts #6a, member edit #13)
  // differ only in which endpoint they hit and how a row renders, so those stay
  // per-view; this factors out the common input/debounce/load/empty plumbing.
  //   opts: { placeholder, fetch(q)->Promise(items[]), renderItem(item)->el,
  //           emptyText, minLen=2, autofocus, hideWhenEmpty }
  // returns { bar, list, input, reload }.
  function adminSearchBox(opts) {
    var bar = el('<div class="members-bar"><input class="input" placeholder="' + esc(opts.placeholder || t("Search…")) + '"></div>');
    var list = el('<div class="member-list' + (opts.hideWhenEmpty ? " hidden" : "") + '"></div>');
    var input = bar.querySelector("input");
    var minLen = opts.minLen || 2;
    function load() {
      var q = input.value.trim();
      if (q.length < minLen) { clear(list); if (opts.hideWhenEmpty) list.classList.add("hidden"); return; }
      opts.fetch(q).then(function (items) {
        clear(list); if (opts.hideWhenEmpty) list.classList.remove("hidden");
        if (!items || !items.length) { list.appendChild(el('<div class="empty">' + esc(opts.emptyText || t("No matches.")) + "</div>")); return; }
        items.forEach(function (it) { list.appendChild(opts.renderItem(it)); });
      }).catch(showError);
    }
    var deb;
    input.addEventListener("input", function () { clearTimeout(deb); deb = setTimeout(load, 250); });
    if (opts.autofocus) setTimeout(function () { input.focus(); }, 30);
    return { bar: bar, list: list, input: input, reload: load };
  }
  // a fallback avatar (coloured initial) for a search result that carries no image
  function initialAvatar(name) {
    var ch = (name || "?").trim().charAt(0).toUpperCase() || "?";
    return '<span class="avatar sm" style="background:#888">' + esc(ch) + "</span>";
  }

  // =======================================================================
  // VIEW: Basecamp notices (admin only) — #10.  Bulk-add a "read this in dcamp"
  // notice (a bordered one-cell table = the machine marker) to Basecamp messages.
  // Preview is a dry run; Apply edits real Basecamp messages (with confirm).
  // =======================================================================
  function viewBcNotices() {
    if (!IS_ADMIN) { go("/"); return; }
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Basecamp notices") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("bullhorn") + " " + esc(t("Basecamp notices")) + '</h1>' +
      '<div class="sub">' + esc(t("Add a notice to the top of Basecamp messages linking readers to the same thread on dcamp. The notice sits in a bordered one-cell table — that border is how we find (and later update) these machine-added notices. Preview is a dry run; Apply edits real Basecamp messages.")) + '</div></div></div>'));

    // Automatic mode: the server adds the notice (saved text, missing-only) and then
    // closes Basecamp comments (2026-12-01) when a thread first appears in dcamp, plus
    // an hourly sweep of the past 7 days (max 50). Live server only — dev never edits
    // Basecamp on its own.
    var auto = el('<div class="bcn-form bcn-auto" style="margin-bottom:18px"></div>');
    var autoChk = el('<label class="chk"><input type="checkbox" id="bcn-auto"> ' +
      esc(t("Automatically add the notice to new Basecamp threads and close their Basecamp comments (and sweep the past 7 days hourly, max 50)")) + "</label>");
    var autoNote = el('<div class="muted" style="margin-top:4px"></div>');
    var autoLog = el('<div class="bcn-auto-log" style="margin-top:8px"></div>');
    auto.appendChild(autoChk); auto.appendChild(autoNote); auto.appendChild(autoLog);
    app.appendChild(auto);
    function renderAuto(r) {
      autoChk.querySelector("input").checked = !!r.enabled;
      autoNote.textContent = r.live ? "" : t("This is the dev server: automatic notices only run on the live server.");
      var log = r.log || [];
      autoLog.innerHTML = log.length ? '<label class="mem-lbl">' + esc(t("Recent automatic notices")) + "</label>" +
        log.slice(0, 15).map(function (e) {
          return '<div class="muted">' + esc(ago(e.at)) + " · " + esc(e.status) + (e.subject ? " · " + esc(e.subject) : "") +
            (e.id ? ' · <a href="https://3.basecamp.com/3671212/buckets/7351439/messages/' + e.id + '" target="_blank" rel="noopener">Basecamp</a>' : "") + "</div>";
        }).join("") : "";
    }
    api("bc_notice_auto_get").then(renderAuto).catch(function () {});
    autoChk.querySelector("input").addEventListener("change", function (ev) {
      api("bc_notice_auto_set", { on: ev.target.checked ? 1 : 0 }, "POST").then(function (r) { renderAuto(r); toast(t("Saved")); }).catch(showError);
    });

    var form = el('<div class="bcn-form"></div>');
    form.appendChild(el('<label class="mem-lbl">' + esc(t("Notice text")) + " " + '<span class="muted">(' + esc(t("rich text — type {url} where the dcamp thread link should go; @mention people and add links normally")) + ")</span></label>"));
    // Full composer (rich text, @mentions, links, images) — same editor as posts.
    var tmpl = richEditor(t("Type your notice… use {url} for the dcamp thread link"), "");
    form.appendChild(tmpl);
    var saveTmpl = el('<button class="btn subtle small" style="margin-top:6px">' + ic("floppy-disk") + " " + esc(t("Save notice text")) + "</button>");
    form.appendChild(saveTmpl);

    var grid = el('<div class="bcn-grid"></div>');
    grid.appendChild(el('<label class="mem-lbl">' + esc(t("How far back")) + "</label>"));
    var DAYOPTS = [[7, ti("past {n} days", { n: 7 })], [14, ti("past {n} days", { n: 14 })], [30, ti("past {n} days", { n: 30 })],
      [60, ti("past {n} days", { n: 60 })], [90, ti("past {n} days", { n: 90 })], [180, ti("past {n} days", { n: 180 })],
      [365, t("past year")], [730, ti("past {n} years", { n: 2 })], [1095, ti("past {n} years", { n: 3 })],
      [1825, ti("past {n} years", { n: 5 })], [3650, ti("past {n} years", { n: 10 })]];
    var days = el('<select class="select">' +
      DAYOPTS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === 30 ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") +
      "</select>");
    grid.appendChild(days);
    grid.appendChild(el('<label class="mem-lbl">' + esc(t("Older than")) + "</label>"));
    var OLDEROPTS = [[0, t("any age")], [30, ti("{n} days", { n: 30 })], [60, ti("{n} days", { n: 60 })],
      [90, ti("{n} days", { n: 90 })], [180, ti("{n} days", { n: 180 })], [365, t("1 year")],
      [730, ti("{n} years", { n: 2 })], [1095, ti("{n} years", { n: 3 })], [1825, ti("{n} years", { n: 5 })],
      [3650, ti("{n} years", { n: 10 })]];
    var olderSel = el('<select class="select" title="' + esc(t("Only threads whose last activity (post or comment) is older than this")) + '">' +
      OLDEROPTS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === 0 ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") +
      "</select>");
    grid.appendChild(olderSel);
    grid.appendChild(el('<label class="mem-lbl">' + esc(t("Max messages")) + "</label>"));
    var maxSel = el('<select class="select">' +
      [1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 10000].map(function (n) { return '<option value="' + n + '"' + (n === 1 ? " selected" : "") + ">" + n + "</option>"; }).join("") +
      "</select>");
    grid.appendChild(maxSel);
    grid.appendChild(el('<label class="mem-lbl">' + esc(t("Safety")) + "</label>"));
    var safety = el('<select class="select">' +
      '<option value="confirm" selected>' + esc(t("Confirm each change")) + "</option>" +
      '<option value="auto">' + esc(t("Proceed without confirmation")) + "</option></select>");
    grid.appendChild(safety);
    form.appendChild(grid);

    form.appendChild(el('<label class="mem-lbl" style="margin-top:16px">' + esc(t("Which messages")) + "</label>"));
    var mode = el('<div class="bcn-modes">' +
      '<label class="chk"><input type="radio" name="bcnmode" value="missing" checked> ' + esc(t("Only add a notice to messages that don’t yet have one")) + "</label>" +
      '<label class="chk"><input type="radio" name="bcnmode" value="existing"> ' + esc(t("Edit Basecamp messages that already have a notice")) + "</label></div>");
    form.appendChild(mode);

    // Optional: also close comments on each thread we edit (Basecamp's native
    // "Close comments"). Editing the message + closing = the old thread is locked
    // and points readers to dcamp, without bumping it to "recent".
    var closeWrap = el('<div class="bcn-modes" style="margin-top:8px">' +
      '<label class="chk"><input type="checkbox" id="bcn-close"> ' + esc(t("Also close comments on each thread (locks it on Basecamp)")) + "</label></div>");
    form.appendChild(closeWrap);
    function curClose() { return (form.querySelector('#bcn-close') || {}).checked ? 1 : 0; }

    var actions = el('<div class="bcn-actions"></div>');
    var previewB = el('<button class="btn">' + ic("magnifying-glass") + " " + esc(t("Preview (dry run)")) + "</button>");
    var runB = el('<button class="btn primary">' + ic("bullhorn") + " " + esc(t("Run")) + "</button>");
    actions.appendChild(previewB); actions.appendChild(runB);
    form.appendChild(actions);

    // Fix ONE specific message directly (skip the date-window scan): paste a
    // Basecamp message URL or id, preview it, then Apply on the card.
    var tgtWrap = el('<div class="bcn-target"></div>');
    tgtWrap.appendChild(el('<label class="mem-lbl" style="margin-top:16px">' + esc(t("Or fix one specific message")) + " " + '<span class="muted">(' + esc(t("paste a Basecamp message URL or id")) + ")</span></label>"));
    var tgtInput = el('<input class="input" type="text" placeholder="https://…/messages/123  ·  or just 123">');
    var tgtBtn = el('<button class="btn" style="margin-top:6px">' + ic("magnifying-glass") + " " + esc(t("Preview this message")) + "</button>");
    tgtWrap.appendChild(tgtInput); tgtWrap.appendChild(tgtBtn);
    form.appendChild(tgtWrap);
    tgtBtn.addEventListener("click", function () {
      var raw = (tgtInput.value || "").trim();
      var mm = raw.match(/messages\/(\d+)/) || raw.match(/(\d{6,})/);   // URL, or a bare long id
      var id = mm ? mm[1] : "";
      if (!id) { toast(t("Paste a Basecamp message URL, or its numeric id.")); return; }
      var label = tgtBtn.innerHTML; tgtBtn.disabled = true; tgtBtn.innerHTML = ic("hourglass-half") + " " + esc(t("Working…"));
      api("bc_annotate_target", { id: id, mode: curMode(), template: tmpl.getHTML() }).then(function (d) {
        tgtBtn.disabled = false; tgtBtn.innerHTML = label; renderCards(d, true);
      }).catch(function (e) { tgtBtn.disabled = false; tgtBtn.innerHTML = label; showError(e); });
    });

    app.appendChild(form);

    var out = el('<div class="bcn-out"></div>');
    app.appendChild(out);

    api("bc_notice_get").then(function (r) {
      var html = r.template || "";
      function setit() { try { tmpl.trix.editor.loadHTML(html); } catch (e) {} }
      if (tmpl.trix.editor) setit(); else tmpl.trix.addEventListener("trix-initialize", setit, { once: true });
    }).catch(function () {});
    saveTmpl.addEventListener("click", function () {
      saveTmpl.disabled = true;
      api("bc_notice_save", { template: tmpl.getHTML() }, "POST").then(function (r) { saveTmpl.disabled = false; toast(t("Saved")); })
        .catch(function (e) { saveTmpl.disabled = false; showError(e); });
    });
    function curMode() { return (form.querySelector('input[name="bcnmode"]:checked') || {}).value || "missing"; }

    function summary(d) {
      var refused = d.nolink ? " · " + ti("{n} refused (no dcamp thread)", { n: d.nolink }) : "";
      // reached_end == scanned the whole window without hitting the max — so nothing
      // more remains in it. Otherwise there may be more beyond this batch.
      var end = "";
      if (d.reached_end) {
        end = ' · <b class="bcn-done">' + esc(d.count ? t("✓ end of this window — no more after these") : t("✓ nothing left to do in this window")) + "</b>";
      } else {
        end = ' · <span class="muted">' + esc(t("more may remain — run again, or widen the window")) + "</span>";
      }
      return el('<div class="bcn-summary"><b>' + esc(d.apply ? t("Applied to Basecamp") : t("Dry run — nothing changed")) + "</b> · " +
        esc(ti("scanned {scanned}, to change {count}, errors {errors}", { scanned: d.scanned, count: d.count, errors: d.errors })) + esc(refused) + end + "</div>");
    }
    // One card per message: subject, board, links, the CURRENT Basecamp message and
    // (when it has a matching dcamp thread) what it WILL BECOME. withActions adds
    // Apply/Skip for the confirm-each flow. A message with no dcamp thread is shown
    // as refused — no before/after diff, no apply.
    function messageCard(m, withActions) {
      var noThread = !m.dcamp_url;
      var card = el('<div class="bcn-card' + (noThread ? " refused" : "") + '" data-mid="' + esc(String(m.id)) + '"></div>');
      card.appendChild(el('<div class="bcn-log-h"><span class="bcn-subj">' + esc(m.subject || "—") + '</span><span class="bcn-board">' + esc(m.board || "") + '</span><span class="bcn-st">' + esc(m.status || "") + "</span></div>"));
      var links = '<a href="' + esc(m.bc_url) + '" target="_blank" rel="noopener">' + ic("campground") + " " + esc(t("Open in Basecamp")) + "</a>";
      if (m.dcamp_url) links += ' · <a href="' + esc(m.dcamp_url) + '" target="_blank" rel="noopener">' + esc(t("dcamp thread")) + "</a>";
      card.appendChild(el('<div class="bcn-links">' + links + "</div>"));
      if (noThread) {
        card.appendChild(el('<div class="bcn-refused">' + ic("triangle-exclamation") + " " + esc(t("No dcamp thread matches this Basecamp message — it will be skipped.")) + "</div>"));
        return card;
      }
      card.appendChild(el('<div class="bcn-lbl">' + esc(t("Current Basecamp message")) + "</div>"));
      var cur = el('<div class="bcn-prev"></div>'); cur.innerHTML = m.current || "<em>(empty)</em>"; card.appendChild(cur);
      card.appendChild(el('<div class="bcn-lbl">' + esc(t("After the change")) + "</div>"));
      var nw = el('<div class="bcn-prev after"></div>'); nw.innerHTML = m.new || ""; card.appendChild(nw);
      if (withActions) {
        var rowA = el('<div class="bcn-card-actions"></div>');
        var yes = el('<button class="btn primary small">' + esc(t("Apply this")) + "</button>");
        var no = el('<button class="btn subtle small">' + esc(t("Skip")) + "</button>");
        var st = el('<span class="bcn-st"></span>');
        rowA.appendChild(yes); rowA.appendChild(no); rowA.appendChild(st); card.appendChild(rowA);
        no.addEventListener("click", function () { yes.disabled = true; no.disabled = true; st.classList.remove("err", "ok"); st.textContent = t("skipped"); });
        yes.addEventListener("click", function () {
          yes.disabled = true; no.disabled = true; st.classList.remove("err", "ok"); st.textContent = t("applying…");
          api("bc_annotate_one", { id: m.id, mode: curMode(), template: tmpl.getHTML(), close: curClose() }, "POST")
            .then(function () { st.classList.remove("err"); st.classList.add("ok"); st.textContent = t("updated ✓"); toast(t("Applied to Basecamp ✓")); })
            .catch(function (e) {
              // leave the buttons enabled so the admin can fix + retry, and make the
              // failure impossible to miss: red inline text AND a toast.
              yes.disabled = false; no.disabled = false;
              var msg = (e && e.message) ? e.message : t("Couldn’t update this Basecamp message.");
              st.classList.remove("ok"); st.classList.add("err"); st.textContent = "⚠ " + msg;
              toast(t("Apply failed") + ": " + msg);
            });
        });
      }
      return card;
    }
    function renderCards(d, withActions) {
      clear(out);
      out.appendChild(summary(d));
      if (!d.messages || !d.messages.length) { out.appendChild(el('<div class="empty">' + esc(t("No matching messages in that window.")) + "</div>")); return; }
      d.messages.forEach(function (m) { out.appendChild(messageCard(m, withActions && !!m.dcamp_url)); });
    }
    function fetchAnnotate(apply, btn, cb) {
      var label = btn.innerHTML; btn.disabled = true; btn.innerHTML = ic("hourglass-half") + " " + esc(t("Working…"));
      api("bc_annotate", { days: days.value, mode: curMode(), apply: apply ? 1 : 0, max: maxSel.value, template: tmpl.getHTML(), close: curClose(), older: olderSel.value }).then(function (d) {
        btn.disabled = false; btn.innerHTML = label; cb(d);
      }).catch(function (e) { btn.disabled = false; btn.innerHTML = label; showError(e); });
    }
    previewB.addEventListener("click", function () { fetchAnnotate(false, previewB, function (d) { renderCards(d, false); }); });
    // mark one card's status inline (used by the progress run)
    function markCard(id, cls, txt) {
      var st = out.querySelector('.bcn-card[data-mid="' + id + '"] .bcn-st');
      if (st) { st.classList.remove("ok", "err"); if (cls) st.classList.add(cls); st.textContent = txt; }
    }
    // "Proceed without confirmation": dry-run to get the list, then apply each with a
    // progress toast, so a long run (e.g. a full archive sweep) shows live progress.
    function runWithProgress() {
      var label = runB.innerHTML; runB.disabled = true; runB.innerHTML = ic("hourglass-half") + " " + esc(t("Working…"));
      api("bc_annotate", { days: days.value, mode: curMode(), apply: 0, max: maxSel.value, template: tmpl.getHTML(), close: curClose(), older: olderSel.value }).then(function (d) {
        renderCards(d, false);
        var todo = (d.messages || []).filter(function (m) { return m.dcamp_url; });
        if (!todo.length) { runB.disabled = false; runB.innerHTML = label; toast(t("Nothing to apply in this window.")); return; }
        var i = 0, ok = 0, fail = 0;
        function next() {
          if (i >= todo.length) {
            runB.disabled = false; runB.innerHTML = label;
            toast(ti("Done — applied {ok} of {n}", { ok: ok, n: todo.length }) + (fail ? " · " + ti("{n} failed", { n: fail }) : "") +
              (d.reached_end ? " · " + t("end of window reached") : " · " + t("more may remain — run again")));
            return;
          }
          var m = todo[i++];
          if (i === 1 || i % 10 === 0) toast(ti("Applying {i} of {n}…", { i: i, n: todo.length }));   // toast every 10
          markCard(m.id, "", t("applying…"));
          api("bc_annotate_one", { id: m.id, mode: curMode(), template: tmpl.getHTML(), close: curClose() }, "POST")
            .then(function () { ok++; markCard(m.id, "ok", t("updated ✓")); next(); })
            .catch(function (e) { fail++; markCard(m.id, "err", "⚠ " + ((e && e.message) || t("failed"))); next(); });
        }
        next();
      }).catch(function (e) { runB.disabled = false; runB.innerHTML = label; showError(e); });
    }
    runB.addEventListener("click", function () {
      if (safety.value === "confirm") {
        fetchAnnotate(false, runB, function (d) { renderCards(d, true); });   // dry-run, then confirm each
      } else {
        if (!confirm(ti("Edit up to {n} real Basecamp message(s) without confirmation. Continue?", { n: maxSel.value }))) return;
        runWithProgress();
      }
    });
  }

  // =======================================================================
  // VIEW: Experts (admin only) — #6.  A curated set of dcamp members surfaced as
  // authoritative voices (an "experts only" search filter reads this set). Manage
  // by searching members to add, and removing from the current list.
  // =======================================================================
  function viewExperts() {
    if (!IS_DADMIN) { go("/"); return; }   // dcamp admins (and full admins)
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Experts") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("user-graduate") + " " + esc(t("Experts")) + '</h1>' +
      '<div class="sub">' + esc(t("Members marked as experts — their answers can be surfaced as authoritative. Search to add anyone, or remove from the list below.")) + '</div></div>' +
      '<div class="page-head-actions"><span class="count" id="xcount">…</span></div></div>'));

    var countEl = document.getElementById("xcount");
    var expertIds = {};   // id -> true, for cross-referencing search results

    app.appendChild(el('<div class="x-sec-h">' + esc(t("Add an expert")) + "</div>"));
    var picker = adminSearchBox({                                   // F2: shared search box
      placeholder: t("Search members by name or email…"),
      hideWhenEmpty: true, autofocus: true, emptyText: t("No members match."),
      fetch: function (q) { return api("members", { q: q, limit: 25 }).then(function (d) { return (d.members || []).filter(function (m) { return !m.merged_into_id; }); }); },
      renderItem: function (m) {
        var action = expertIds[m.id]
          ? '<span class="x-isexpert">' + ic("circle-check") + " " + esc(t("Expert")) + "</span>"
          : '<button class="btn primary x-add">' + ic("plus") + " " + esc(t("Add")) + "</button>";
        var row = personRow(m, action);
        var addBtn = row.querySelector(".x-add");
        if (addBtn) addBtn.addEventListener("click", function () { addExpert(m, this); });
        return row;
      }
    });
    picker.list.classList.add("x-search");
    app.appendChild(picker.bar); app.appendChild(picker.list);

    app.appendChild(el('<div class="x-sec-h">' + esc(t("Current experts")) + "</div>"));
    var curWrap = el('<div class="member-list"></div>');
    app.appendChild(curWrap);

    function personRow(p, actionHtml) {
      var emHtml = p.email ? '<div class="em">' + esc(p.email) + "</div>" : "";
      var badge = p.machine ? '<div class="mc">' + ic("mug-hot") + " " + esc(p.machine) + "</div>" : "";
      return el('<div class="member-row">' + avatar(p, "") +
        '<div class="who"><div class="nm">' + esc(p.name || "—") + "</div>" + emHtml + "</div>" + badge + actionHtml + "</div>");
    }

    function renderExperts() {
      api("experts_list").then(function (d) {
        expertIds = {};
        var xs = d.experts || [];
        countEl.textContent = t("Experts") + ": " + xs.length;
        clear(curWrap);
        if (!xs.length) { curWrap.appendChild(el('<div class="empty">' + esc(t("No experts yet.")) + "</div>")); return; }
        xs.forEach(function (p) {
          expertIds[p.id] = true;
          var row = personRow(p, '<button class="btn x-remove" title="' + esc(t("Remove from experts")) + '">' + ic("xmark") + " " + esc(t("Remove")) + "</button>");
          row.querySelector(".x-remove").addEventListener("click", function () { removeExpert(p, this); });
          curWrap.appendChild(row);
        });
      }).catch(showError);
    }

    function addExpert(m, btn) {
      btn.disabled = true; btn.innerHTML = ic("hourglass-half");
      api("expert_add", { person_id: m.id }, "POST").then(function () {
        toast(t("Added to experts") + ": " + (m.name || ""));
        renderExperts(); picker.reload();
      }).catch(function (e) { btn.disabled = false; btn.innerHTML = ic("plus") + " " + esc(t("Add")); showError(e); });
    }

    function removeExpert(p, btn) {
      btn.disabled = true; btn.innerHTML = ic("hourglass-half");
      api("expert_remove", { person_id: p.id }, "POST").then(function () {
        toast(t("Removed from experts") + ": " + (p.name || ""));
        renderExperts(); picker.reload();
      }).catch(function (e) { btn.disabled = false; btn.innerHTML = ic("xmark") + " " + esc(t("Remove")); showError(e); });
    }

    renderExperts();
  }


  // =======================================================================
  // VIEW: Adminland > dcamp admins (full Decent admins only).  Members who can
  // moderate dcamp without being Decent admins: search to add, Remove to take the
  // role away.  Everything they do is in Adminland > dcamp admin activity.
  // =======================================================================
  function viewDadmins() {
    if (!IS_ADMIN) { go("/"); return; }
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("dcamp admins") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("user-shield") + " " + esc(t("dcamp admins")) + '</h1>' +
      '<div class="sub">' + esc(t("dcamp admins can moderate the community without getting into /admin/: the held-post queue, reports, people on moderation, banning, editing, hiding and moving posts, hoisting, pinning, deleted posts (restore only), forum requests, regions, roasters and experts. They see members' email addresses, but not anyone's private messages. Everything they do is logged in dcamp admin activity, where you can undo it.")) + "</div></div>" +
      '<div class="page-head-actions"><a class="btn subtle" href="#/adminland/dcamp-activity">' + ic("clipboard-list") + " " + esc(t("Activity")) + "</a></div></div>"));
    var ids = {};
    app.appendChild(el('<div class="x-sec-h">' + esc(t("Add a dcamp admin")) + "</div>"));
    var picker = adminSearchBox({
      placeholder: t("Search members by name or email…"),
      hideWhenEmpty: true, autofocus: true, emptyText: t("No members match."),
      fetch: function (q) { return api("members", { q: q, limit: 25 }).then(function (d) { return (d.members || []).filter(function (m) { return !m.merged_into_id; }); }); },
      renderItem: function (m) {
        var action = ids[m.id]
          ? '<span class="x-isexpert">' + ic("circle-check") + " " + esc(t("dcamp admin")) + "</span>"
          : '<button class="btn primary x-add">' + ic("plus") + " " + esc(t("Add")) + "</button>";
        var row = personRow(m, action);
        var b = row.querySelector(".x-add");
        if (b) b.addEventListener("click", function () { add(m, this); });
        return row;
      }
    });
    picker.list.classList.add("x-search");
    app.appendChild(picker.bar); app.appendChild(picker.list);
    app.appendChild(el('<div class="x-sec-h">' + esc(t("Current dcamp admins")) + "</div>"));
    var cur = el('<div class="member-list"></div>');
    app.appendChild(cur);

    function personRow(p, actionHtml) {
      var sub = [];
      if (p.email) sub.push(esc(p.email));
      if (p.granted_at) sub.push(esc(t("since")) + " " + esc(ago(p.granted_at)) + (p.granted_by ? " · " + esc(t("added by")) + " " + esc(p.granted_by) : ""));
      if (p.actions != null) sub.push('<a href="#/adminland/dcamp-activity?actor=' + p.id + '">' + esc(tn("{n} logged action(s)", p.actions)) + "</a>");
      return el('<div class="member-row">' + avatar(p, "") +
        '<div class="who"><div class="nm">' + esc(p.name || "—") + "</div>" + (sub.length ? '<div class="em">' + sub.join(" · ") + "</div>" : "") + "</div>" + actionHtml + "</div>");
    }
    function render() {
      api("dadmins_list").then(function (d) {
        ids = {};
        var xs = d.dadmins || [];
        clear(cur);
        if (!xs.length) { cur.appendChild(el('<div class="empty">' + esc(t("No dcamp admins yet.")) + "</div>")); return; }
        xs.forEach(function (p) {
          ids[p.id] = true;
          var row = personRow(p, '<button class="btn x-remove">' + ic("xmark") + " " + esc(t("Remove")) + "</button>");
          row.querySelector(".x-remove").addEventListener("click", function () { remove(p, this); });
          cur.appendChild(row);
        });
      }).catch(showError);
    }
    function add(m, btn) {
      if (!confirm(ti("Make {name} a dcamp admin? They can moderate, edit and hide posts, ban members and see email addresses. Everything they do is logged for you.", { name: m.name || "" }))) return;
      btn.disabled = true; btn.innerHTML = ic("hourglass-half");
      api("dadmin_add", { person_id: m.id }, "POST").then(function () {
        toast(t("Now a dcamp admin.") + " " + (m.name || "")); render(); picker.reload();
      }).catch(function (e) { btn.disabled = false; btn.innerHTML = ic("plus") + " " + esc(t("Add")); showError(e); });
    }
    function remove(p, btn) {
      if (!confirm(ti("Remove {name} as a dcamp admin?", { name: p.name || "" }))) return;
      btn.disabled = true; btn.innerHTML = ic("hourglass-half");
      api("dadmin_remove", { person_id: p.id }, "POST").then(function () {
        toast(t("No longer a dcamp admin.") + " " + (p.name || "")); render(); picker.reload();
      }).catch(function (e) { btn.disabled = false; btn.innerHTML = ic("xmark") + " " + esc(t("Remove")); showError(e); });
    }
    render();
  }

  // =======================================================================
  // VIEW: Adminland > dcamp admin activity (full Decent admins only).  Every
  // action a dcamp admin took, newest first, with what the post said before an
  // edit, and Undo where it can be put back.  ?actor=<id> shows one person.
  // dcamp admins can't see this page or change the log.
  // =======================================================================
  function viewDadminLog(actor) {
    if (!IS_ADMIN) { go("/"); return; }
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("dcamp admin activity") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("clipboard-list") + " " + esc(t("dcamp admin activity")) + '</h1>' +
      '<div class="sub">' + esc(t("Everything dcamp admins have done, newest first. Edits keep what the post said before, and most actions can be undone here. dcamp admins can't see this page.")) + "</div></div>" +
      '<div class="page-head-actions"><a class="btn subtle" href="#/adminland/dcamp-admins">' + ic("user-shield") + " " + esc(t("dcamp admins")) + "</a></div></div>"));
    var filt = el('<div class="req-form" style="margin-bottom:12px"></div>');
    app.appendChild(filt);
    var list = el('<div class="msg-list"><div class="empty">' + esc(t("Loading…")) + "</div></div>");
    app.appendChild(list);

    api("dadmins_list").then(function (d) {
      var sel = el('<select class="input" style="max-width:260px"></select>');
      sel.appendChild(el('<option value="">' + esc(t("Everyone")) + "</option>"));
      (d.dadmins || []).forEach(function (p) {
        var o = el("<option></option>"); o.value = p.id; o.textContent = p.name;
        if (String(p.id) === String(actor || "")) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener("change", function () { go("/adminland/dcamp-activity" + (sel.value ? "?actor=" + sel.value : "")); });
      filt.appendChild(sel);
    }).catch(function () {});

    api("dadmin_log", actor ? { actor: actor, limit: 500 } : { limit: 500 }).then(function (d) {
      var xs = d.entries || [];
      clear(list);
      if (!xs.length) { list.appendChild(el('<div class="empty">' + esc(t("Nothing logged yet.")) + "</div>")); return; }
      xs.forEach(function (e) {
        var who = e.actor || {};
        var when = new Date((e.at || 0) * 1000);
        var row = el('<div class="msg-row del-row dlog-row" style="cursor:default"><div class="body">' +
          '<div class="sub">' + avatar(who, "") + " <b>" + esc(who.name || "—") + '</b><span class="dot">·</span><span title="' + esc(when.toLocaleString()) + '">' + esc(ago(e.at)) + "</span>" +
          (e.restored_at ? '<span class="dot">·</span><span class="dlog-undone">' + ic("arrow-rotate-left") + " " + esc(t("undone")) + (e.restored_by ? " " + esc(t("by")) + " " + esc(e.restored_by) : "") + "</span>" : "") + "</div>" +
          '<div class="titleline"><h3>' + esc(e.summary || e.action) + "</h3></div>" +
          (e.before_text ? '<div class="del-body content dlog-before"><div class="sub">' + esc(t("Before the change:")) + "</div>" + esc(e.before_text) + "</div>" : "") +
          '</div><div class="del-tools"></div></div>');
        if (e.restored_at) row.classList.add("dlog-is-undone");
        var tools = row.querySelector(".del-tools");
        if (e.link) tools.appendChild(el('<a class="btn small subtle" href="' + esc(e.link) + '">' + esc(t("View")) + "</a>"));
        if (e.undoable) {
          var u = el('<button class="btn small subtle">' + ic("arrow-rotate-left") + " " + esc(t("Undo")) + "</button>");
          u.addEventListener("click", function () {
            if (!confirm(t("Undo this? It puts things back the way they were before this action."))) return;
            u.disabled = true;
            api("dadmin_undo", { id: e.id }, "POST").then(function () { toast(t("Undone")); viewDadminLog(actor); })
              .catch(function (er) { u.disabled = false; showError(er); });
          });
          tools.appendChild(u);
        }
        list.appendChild(row);
      });
    }).catch(showError);
  }

  // =======================================================================
  // VIEW: Audit admin member links (admin only).  Lists everyone flagged with the
  // "DECENT admin" badge (dcamp_people.is_decent) plus the signals that say whether
  // it's genuine — bound admin, @decentespresso.com email, DE1 owner — and their
  // city/country, and lets an admin clear false positives.  Reached from the dcamp
  // identity page.  See dcamp_admin_audit_list / dcamp_admin_unmark_decent.
  // =======================================================================
  function viewAdminAudit() {
    if (!IS_ADMIN) { go("/"); return; }   // admins only
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("dcamp identity"), href: "#/adminland/identity" }, { label: t("Audit admin member links") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("shield-halved") + " " + esc(t("Audit admin member links")) + '</h1>' +
      '<div class="sub">' + esc(t("Everyone flagged as a Decent admin inside dcamp, with the signals that say whether that's genuine. Clear anyone who isn't staff.")) + '</div></div>' +
      '<div class="page-head-actions"><span class="count" id="audcount">…</span></div></div>'));
    var countEl = document.getElementById("audcount");
    var wrap = el('<div class="member-list"></div>');
    app.appendChild(wrap);

    function chip(txt, bg, fg) { return '<span style="display:inline-block;font-size:11px;padding:1px 7px;border-radius:10px;background:' + bg + ";color:" + fg + ';margin-left:5px">' + esc(txt) + "</span>"; }

    function render() {
      clear(wrap); wrap.appendChild(el('<div class="empty">' + esc(t("Loading…")) + "</div>"));
      api("admin_audit_list").then(function (d) {
        var ps = d.people || [];
        countEl.textContent = t("Flagged") + ": " + ps.length;
        clear(wrap);
        if (!ps.length) { wrap.appendChild(el('<div class="empty">' + esc(t("Nobody is flagged as an admin.")) + "</div>")); return; }
        // An account already merged into another one is shown nested under that
        // master, so linked accounts read as one person.  If the master isn't on the
        // list itself, the merged account stays top level with a "merged into" chip.
        var onList = {}, kids = {};
        ps.forEach(function (p) { onList[p.id] = 1; });
        ps.forEach(function (p) { if (p.merged_into && onList[p.merged_into]) { (kids[p.merged_into] = kids[p.merged_into] || []).push(p); } });
        ps.forEach(function (p) {
          if (p.merged_into && onList[p.merged_into]) return;   // drawn under its master
          addRow(p, false);
          (kids[p.id] || []).forEach(function (k) { addRow(k, true); });
        });
      }).catch(showError);
    }

    function addRow(p, nested) {
      var sigs = "";
      if (p.merged_into) sigs += chip(ti("merged into {name}", { name: p.merged_into_name || "—" }), "#f1ecfb", "#5b3fa0");
      if (p.bound_admin) sigs += chip(t("bound admin"), "#e6f7e6", "#1a7f3c");
      if (p.decent_email) sigs += chip(t("decent email"), "#e8f3fc", "#1a5a99");
      if (p.de1_owner) sigs += chip(t("DE1 owner"), "#fdecec", "#c0392b");
      var loc = [p.city, p.country].filter(Boolean).join(", ");
      var meta = (p.email ? '<div class="em">' + esc(p.email) + (p.type ? " · " + esc(p.type) : "") + "</div>" : "") +
        (loc ? '<div class="em">' + ic("location-dot") + " " + esc(loc) + "</div>" : "");
      var unmarkBtn = '<button class="btn danger aud-x" style="white-space:nowrap">' + ic("ban") + " " + esc(t("Not an admin")) + "</button>";
      var action = p.bound_admin
        ? '<span class="muted" title="' + esc(t("This admin has bound their login to this member — genuinely an admin.")) + '">' + ic("lock") + " " + esc(t("bound")) + "</span>"
        : p.merged_into ? unmarkBtn   // already linked: nothing left to merge
        : '<button class="btn aud-link" style="white-space:nowrap" title="' + esc(t("Merge this account into a real member")) + '">' + ic("link") + " " + esc(t("Link to a member…")) + '</button>' + unmarkBtn;
      var nmeHtml = p.userid
        ? '<a href="/admin/billing?memberid=' + encodeURIComponent(p.userid) + '" target="_blank" rel="noopener" title="' + esc(t("Open billing / account")) + '">' + esc(p.name || "—") + "</a>"
        : esc(p.name || "—");
      var row = el('<div class="member-row"' + (nested ? ' style="margin-left:36px;border-left:3px solid #d9cdf3;padding-left:10px"' : "") + ">" + initialAvatar(p.name) +
        '<div class="who"><div class="nm">' + nmeHtml + sigs + "</div>" + meta + "</div>" + action + "</div>");
      var xb = row.querySelector(".aud-x");
      if (xb) xb.addEventListener("click", function () { unmark(p, this); });
      var lb = row.querySelector(".aud-link");
      if (lb) lb.addEventListener("click", function () { linkStub(p, row); });
      wrap.appendChild(row);
    }

    function unmark(p, btn) {
      btn.disabled = true; btn.innerHTML = ic("hourglass-half");
      api("admin_unmark_decent", { person_id: p.id }, "POST").then(function () {
        toast(t("Cleared") + ": " + (p.name || ""));
        render();   // re-run the query so the list reflects the change
      }).catch(function (e) { btn.disabled = false; btn.innerHTML = ic("ban") + " " + esc(t("Not an admin")); showError(e); });
    }

    // "Link to a member…": open an inline search under the row; picking a real
    // member merges THIS (usually a bare-name stub) into it via the existing,
    // reversible account-merge system.  The stub then resolves to the master
    // everywhere and drops off the audit list.
    function linkStub(p, row) {
      if (row.querySelector(".aud-linkbox")) { return; }   // already open
      var box = el('<div class="aud-linkbox" style="grid-column:1/-1;width:100%;margin:6px 0 2px;padding:8px;background:var(--card,#f6f7f9);border:1px solid var(--line,#e4e6ec);border-radius:8px"></div>');
      box.appendChild(el('<div class="sub" style="margin-bottom:6px">' + esc(ti("Search the real member to merge {name} into:", { name: p.name || "—" })) + "</div>"));
      var picker = adminSearchBox({
        placeholder: t("Search by name or email…"), autofocus: true, emptyText: t("No accounts match."),
        fetch: function (q) { return api("acctmerge_search", { q: q }).then(function (d) { return (d.accounts || []).filter(function (m) { return m.id > 0 && m.id !== p.id; }); }); },
        renderItem: function (m) {
          var r = el('<div class="member-row">' + avatar(m, "") +
            '<div class="who"><div class="nm">' + esc(m.name || "—") + "</div>" + (m.email ? '<div class="em">' + esc(m.email) + "</div>" : "") + "</div>" +
            '<button class="btn primary am-pick" style="white-space:nowrap">' + ic("code-merge") + " " + esc(t("Merge into this")) + "</button></div>");
          r.querySelector(".am-pick").addEventListener("click", function () { doMerge(p, m, this); });
          return r;
        }
      });
      box.appendChild(picker.bar); box.appendChild(picker.list);
      box.appendChild(el('<div style="margin-top:6px"><button class="btn subtle small aud-cancel">' + esc(t("Cancel")) + "</button></div>"));
      box.querySelector(".aud-cancel").addEventListener("click", function () { box.remove(); });
      row.appendChild(box);
    }

    function doMerge(stub, target, btn) {
      btn.disabled = true; btn.innerHTML = ic("hourglass-half");
      api("acctmerge_commit", { master_id: target.id, merge_ids: String(stub.id), note: "audit: link admin stub" }, "POST").then(function () {
        toast(t("Merged") + ": " + (stub.name || "") + " → " + (target.name || ""));
        render();   // stub now resolves to the master and drops off the list
      }).catch(function (e) { btn.disabled = false; btn.innerHTML = ic("code-merge") + " " + esc(t("Merge into this")); showError(e); });
    }

    render();
  }

  // VIEW: dcamp identity (admin only) — #15.  Link THIS admin login to one dcamp
  // member.  A verified admin always acts as that member inside dcamp; who they
  // impersonate in /admin/ never changes it.  Reached from Adminland, and from
  // the boot-time prompt when an admin hasn't assigned one yet.
  // =======================================================================
  function viewAdminIdentity() {
    if (!IS_ADMIN) { go("/"); return; }   // admins only
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("dcamp identity") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("id-badge") + " " + esc(t("dcamp identity")) + '</h1>' +
      '<div class="sub">' + esc(t("Link this admin login to one dcamp member. Inside dcamp you always post, react and message as that member — impersonating another user in /admin/ never changes who you are here.")) + '</div></div>' +
      '<div class="page-head-actions"><a class="btn" style="white-space:nowrap" href="#/adminland/audit" title="' + esc(t("Review everyone flagged as a Decent admin and clear anyone who isn't staff")) + '">' + ic("shield-halved") + " " + esc(t("Audit admin member links")) + '</a></div></div>'));

    var cur = el('<div class="identity-current"></div>');
    app.appendChild(cur);

    var picker = adminSearchBox({                                   // F2: shared search box
      placeholder: t("Search your account by name or email…"),
      autofocus: true, emptyText: t("No accounts match."),
      fetch: function (q) { return api("admin_user_search", { q: q }).then(function (d) { return d.users || []; }); },
      renderItem: function (u) {
        // real dcamp avatar when this account already has a member; click it to open
        // the same person popup used everywhere else. Accounts with no dcamp member
        // yet fall back to a coloured initial and read "No dcamp posts yet".
        var av = u.person_id
          ? avatar({ id: u.person_id, avatar_img: u.avatar_img, avatar_color: u.avatar_color, initials: u.initials, name: u.name }, "")
          : initialAvatar(u.name);
        var posts = u.person_id
          ? '<div class="idc-posts">' + ic("comments") + " " + esc(ti(u.posts === 1 ? "{n} posting" : "{n} postings", { n: u.posts })) + "</div>"
          : '<div class="idc-posts muted">' + esc(t("No dcamp posts yet")) + "</div>";
        var row = el('<div class="member-row">' +
          '<span class="idc-av' + (u.person_id ? " clickable" : "") + '"' +
          (u.person_id ? ' role="button" tabindex="0" title="' + esc(t("View profile")) + '"' : "") + ">" + av + "</span>" +
          '<div class="who"><div class="nm">' + esc(u.name || "—") + '</div><div class="em">' + esc(u.email || "") + "</div>" + posts + "</div>" +
          '<button class="btn primary idc-pick">' + ic("user-check") + " " + esc(t("Yes, that's me")) + "</button></div>");
        row.querySelector(".idc-pick").addEventListener("click", function () { assign(u, this); });
        if (u.person_id) {
          var avWrap = row.querySelector(".idc-av");
          function openCard(e) { e.preventDefault(); e.stopPropagation(); showPersonCardById(u.person_id, avWrap); }
          avWrap.addEventListener("click", openCard);
          avWrap.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") openCard(e); });
        }
        return row;
      }
    });
    app.appendChild(picker.bar); app.appendChild(picker.list);
    var input = picker.input, listWrap = picker.list;   // aliases so assign()/seed reuse them

    function renderCurrent(p) {
      clear(cur);
      if (p && p.id) {
        // same detail as the search rows below: email + posting count
        var curPosts = (p.posts != null)
          ? '<div class="idc-posts">' + ic("comments") + " " + esc(ti(p.posts === 1 ? "{n} posting" : "{n} postings", { n: p.posts })) + "</div>"
          : "";
        cur.appendChild(el('<div class="identity-card ok">' + ic("circle-check") + ' <div>' +
          '<div class="idc-h">' + esc(t("This admin login is currently linked to:")) + '</div>' +
          '<div class="idc-who">' + avatar(p, "sm") + '<span class="who"><span class="nm"><b>' + esc(p.name || "—") + "</b></span>" +
          (p.email ? '<span class="em">' + esc(p.email) + "</span>" : "") + curPosts + "</span></div>" +
          '<div class="idc-note">' + esc(t("Pick a different account below to change it.")) + '</div></div></div>'));
      } else {
        cur.appendChild(el('<div class="identity-card warn">' + ic("triangle-exclamation") + ' <div>' +
          '<div class="idc-h">' + esc(t("This admin login isn't linked to a dcamp member yet.")) + '</div>' +
          '<div class="idc-note">' + esc(t("Search for your own account below and confirm it's you.")) + '</div></div></div>'));
      }
    }

    function assign(u, btn) {
      if (btn) { btn.disabled = true; btn.innerHTML = ic("hourglass-half") + " " + esc(t("Linking…")); }
      api("admin_identity_set", { userid: u.userid }, "POST").then(function (r) {
        // We are now that member everywhere in dcamp.
        ME = r.person; ADMIN_UNBOUND = false;
        paintMeChip();
        toast(t("Done — inside dcamp you're now") + " " + (ME.name || ""));
        renderCurrent(ME);
        clear(listWrap); input.value = "";
        listWrap.appendChild(el('<div class="empty" style="padding:14px 0"><a class="btn" href="#/">' + ic("arrow-right") + " " + esc(t("Go to dcamp")) + "</a></div>"));
      }).catch(function (e) {
        if (btn) { btn.disabled = false; btn.innerHTML = ic("user-check") + " " + esc(t("Yes, that's me")); }
        showError(e);
      });
    }

    // seed the current binding
    api("admin_identity_get").then(function (r) {
      renderCurrent(r.person);
    }).catch(function () { renderCurrent(null); });
  }

  function viewMembers() {
    if (!IS_ADMIN) { go("/"); return; }   // admins only
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Members") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + esc(t("Members")) + '</h1>' +
      '<div class="sub">' + esc(t("Everyone with a dcamp account. Machine owners can post; everyone else has read-only access.")) + '</div></div>' +
      '<div class="page-head-actions">' +
      // Member merges (old auto-scan ghost→login suggester) HIDDEN for now — uncomment this line to restore:
      // '<a class="btn" id="mmerges-link" href="#/members/merges" title="' + esc(t("Review suggested merges of duplicate accounts")) + '">' + ic("code-merge") + " " + esc(t("Member merges")) + '</a>' +
      '<a class="btn" href="#/members/merge-accounts" title="' + esc(t("Manually merge duplicate accounts of one person into a master identity")) + '">' + ic("object-group") + " " + esc(t("Merge accounts")) + '</a>' +
      '<button class="btn" id="mimport" title="' + esc(t("Rebuild who-can-post from sales and clean up duplicate accounts. Not needed for normal use.")) + '">' + ic("file-import") + " " + esc(t("Import members")) + '</button>' +
      '</div></div>'));

    // count badge on the Member merges link — HIDDEN with that feature for now (restore together):
    /*
    api("adminland_counts").then(function (r) {
      if (r.merge_pending > 0) {
        var lk = document.getElementById("mmerges-link");
        if (lk) lk.appendChild(el('<span class="merge-badge" style="margin-left:6px">' + r.merge_pending + "</span>"));
      }
    }).catch(function () {});
    */

    var bar = el('<div class="members-bar"><span class="count">…</span>' +
      '<input class="input" placeholder="' + esc(t("Search members by name or email…")) + '"></div>');
    app.appendChild(bar);
    var listWrap = el('<div class="member-list"></div>');
    app.appendChild(listWrap);

    var input = bar.querySelector("input");
    var countEl = bar.querySelector(".count");

    function load(q) {
      api("members", { q: q || "", limit: 100 }).then(function (d) {
        countEl.textContent = t("Members") + ": " + d.total.toLocaleString() +
          " · " + t("can post") + ": " + (d.owners || 0).toLocaleString();
        clear(listWrap);
        if (!d.members.length) { listWrap.appendChild(el('<div class="empty">' + esc(t("No members match.")) + '</div>')); return; }
        d.members.forEach(function (m) {
          var badge = (m.can_post == 1)
            ? '<div class="mc">' + ic("mug-hot") + " " + esc(m.machine || "DE1") + (m.machine_count > 1 ? " ×" + m.machine_count : "") + "</div>"
            : '<div class="mc" style="opacity:.55;font-weight:normal">' + ic("eye") + " " + esc(t("read-only")) + "</div>";
          var emHtml = m.userid
            ? '<a class="em" href="/admin/read?a=' + encodeURIComponent(m.userid) +
                '" target="_blank" rel="noopener" title="' + esc(t("Open support emails")) + '">' + esc(m.email) + "</a>"
            : '<div class="em">' + esc(m.email) + "</div>";
          var aboutHtml = m.about ? '<div class="mem-about">' + esc(m.about) + "</div>" : "";
          var row = el(
            '<div class="member-row">' + avatar(m, "") +
            '<div class="who"><div class="nm">' + esc(m.name || "—") +
            (m.merged_into_name ? ' <span class="closed-tag" style="color:var(--muted);font-weight:normal">→ ' + esc(t("merged into")) + " " + esc(m.merged_into_name) + "</span>"
              : (m.closed ? ' <span class="closed-tag" style="color:var(--muted);font-weight:normal">' + esc(t("(closed)")) + "</span>" : "")) + '</div>' +
            emHtml + aboutHtml + "</div>" + badge +
            '<button class="btn subtle small mem-edit" title="' + esc(t("Edit this member’s name and description")) + '">' + ic("pen") + " " + esc(t("Edit")) + "</button></div>");
          row.querySelector(".mem-edit").addEventListener("click", function () { editMember(m); });
          listWrap.appendChild(row);
        });
        if (d.total > d.shown && !(q && q.length)) {
          listWrap.appendChild(el('<div class="member-row" style="color:var(--muted);justify-content:center">' +
            ti("Showing first {shown} of {total} — use search to narrow.", { shown: d.shown, total: d.total.toLocaleString() }) + "</div>"));
        }
      }).catch(showError);
    }
    // #13: admin edits a member's name + description (about). Opens a small modal.
    function editMember(m) {
      var body = el('<div class="mem-edit-form"></div>');
      body.appendChild(el('<h3>' + ic("pen") + " " + esc(t("Edit member")) + "</h3>"));
      body.appendChild(el('<label class="mem-lbl">' + esc(t("Name")) + "</label>"));
      var nameIn = el('<input class="input">'); nameIn.value = m.name || "";
      body.appendChild(nameIn);
      body.appendChild(el('<label class="mem-lbl">' + esc(t("dcamp email")) + "</label>"));
      var emailIn = el('<input class="input" type="email">'); emailIn.value = m.email || "";
      body.appendChild(emailIn);
      body.appendChild(el('<label class="mem-lbl">' + esc(t("Description")) + "</label>"));
      var aboutIn = el('<textarea class="input" rows="3"></textarea>'); aboutIn.value = m.about || "";
      body.appendChild(aboutIn);
      var actions = el('<div class="mem-edit-actions"></div>');
      var cancel = el('<button class="btn subtle">' + esc(t("Cancel")) + "</button>");
      var save = el('<button class="btn primary">' + esc(t("Save")) + "</button>");
      actions.appendChild(cancel); actions.appendChild(save); body.appendChild(actions);
      cancel.addEventListener("click", closeModal);
      save.addEventListener("click", function () {
        save.disabled = true; save.textContent = t("Saving…");
        api("member_update", { id: m.id, name: nameIn.value.trim(), about: aboutIn.value, email: emailIn.value.trim() }, "POST").then(function () {
          toast(t("Member updated")); closeModal(); load(input.value.trim());
        }).catch(function (e) { save.disabled = false; save.textContent = t("Save"); showError(e); });
      });
      openModal(body);
      setTimeout(function () { nameIn.focus(); }, 30);
    }
    var deb;
    input.addEventListener("input", function () { clearTimeout(deb); deb = setTimeout(function () { load(input.value.trim()); }, 250); });
    document.getElementById("mimport").addEventListener("click", function () {
      var b = document.getElementById("mimport"); b.disabled = true; b.innerHTML = ic("hourglass-half") + " " + esc(t("Importing…"));
      api("members_import", {}, "POST").then(function (r) {
        b.disabled = false; b.innerHTML = ic("file-import") + " " + esc(t("Import members"));
        toast(t("Owners") + ": " + (r.count || 0).toLocaleString() +
          (r.dupes_removed ? " · " + t("merged duplicate accounts") + ": " + r.dupes_removed : ""));
        load(input.value.trim());
      }).catch(function (e) { b.disabled = false; b.innerHTML = ic("file-import") + " " + esc(t("Import members")); showError(e); });
    });

    load("");
  }

  // =======================================================================
  // VIEW: member merges — suggested merges of a Basecamp-imported "ghost"
  // account into its Decent login identity. Linked from the Members page.
  // =======================================================================
  function viewMemberMerges() {
    if (!IS_ADMIN) { go("/"); return; }   // admins only
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Members"), href: "#/members" }, { label: t("Member merges") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("code-merge") + " " + esc(t("Member merges")) + '</h1>' +
      '<div class="sub">' + esc(t("Suggested pairs that look like one person under two emails — a Basecamp-imported account plus a Decent login. Approving moves all of the imported account's posts onto the login account and removes the duplicate. Nothing merges automatically.")) + '</div></div>' +
      '<button class="btn" id="mscan">' + ic("wand-magic-sparkles") + " " + esc(t("Scan for merges")) + '</button></div>'));
    var listWrap = el('<div class="merge-panel"></div>');
    app.appendChild(listWrap);

    // one person's side of a proposal card
    function mergeSide(p, roleLabel, roleIcon) {
      var meta = [roleLabel, (p.posts || 0).toLocaleString() + " " + t("posts")];
      if (p.active) meta.push(t("active") + " " + p.active);
      if (p.city) meta.push(esc(p.city));
      var emHtml = p.userid
        ? '<a class="em" href="/admin/read?a=' + encodeURIComponent(p.userid) + '" target="_blank" rel="noopener">' + esc(p.email || "") + '</a>'
        : '<span class="em">' + esc(p.email || t("(no email)")) + '</span>';
      return '<div class="merge-side">' + avatar(p, "") +
        '<div class="who"><div class="nm">' + roleIcon + " " + esc(p.name || "—") + '</div>' +
        emHtml + '<div class="merge-meta">' + meta.join(" · ") + '</div></div></div>';
    }

    function render() {
      api("merge_list").then(function (d) {
        clear(listWrap);
        var props = d.proposals || [];
        if (!props.length) {
          listWrap.appendChild(el('<div class="empty" style="padding:16px 0">' + esc(t("No merge suggestions. Click “Scan for merges” to look for duplicate accounts.")) + "</div>"));
          return;
        }
        props.forEach(function (p) {
          var card = el('<div class="merge-card">' +
            '<div class="merge-head"><span class="merge-score" title="' + esc(t("confidence")) + '">' + p.score + "%</span>" +
            '<span class="merge-reason">' + esc(p.reason || "") + "</span></div>" +
            '<div class="merge-sides">' +
              mergeSide(p.ghost, t("Imported (Basecamp)"), ic("box-archive")) +
              '<div class="merge-arrow">' + ic("arrow-right-long") + "</div>" +
              mergeSide(p.live, t("Decent login (kept)"), ic("right-to-bracket")) +
            "</div>" +
            '<div class="merge-acts">' +
              '<button class="btn primary merge-ok">' + ic("check") + " " + esc(t("Approve merge")) + "</button>" +
              '<button class="btn merge-no">' + ic("xmark") + " " + esc(t("Reject")) + "</button>" +
            "</div></div>");
          card.querySelector(".merge-ok").addEventListener("click", function () {
            var btns = card.querySelectorAll("button"); btns.forEach(function (b) { b.disabled = true; });
            api("merge_approve", { id: p.id }, "POST").then(function () {
              toast(t("Merged") + ": " + (p.ghost.name || "") + " → " + (p.live.name || ""));
              card.remove(); if (!listWrap.querySelector(".merge-card")) render();
            }).catch(function (e) { btns.forEach(function (b) { b.disabled = false; }); showError(e); });
          });
          card.querySelector(".merge-no").addEventListener("click", function () {
            var btns = card.querySelectorAll("button"); btns.forEach(function (b) { b.disabled = true; });
            api("merge_reject", { id: p.id }, "POST").then(function () {
              card.remove(); if (!listWrap.querySelector(".merge-card")) render();
            }).catch(function (e) { btns.forEach(function (b) { b.disabled = false; }); showError(e); });
          });
          listWrap.appendChild(card);
        });
      }).catch(showError);
    }

    document.getElementById("mscan").addEventListener("click", function () {
      var b = document.getElementById("mscan"); b.disabled = true; b.innerHTML = ic("hourglass-half") + " " + esc(t("Scanning…"));
      api("merge_scan", {}, "POST").then(function (r) {
        b.disabled = false; b.innerHTML = ic("wand-magic-sparkles") + " " + esc(t("Scan for merges"));
        toast(t("New suggestions") + ": " + (r.proposed || 0) + " · " + t("awaiting review") + ": " + (r.pending || 0));
        render();
      }).catch(function (e) { b.disabled = false; b.innerHTML = ic("wand-magic-sparkles") + " " + esc(t("Scan for merges")); showError(e); });
    });

    render();
  }

  // =======================================================================
  // VIEW: merge accounts — MANUAL admin tool. Search accounts by name or a
  // pasted list of emails, checkbox several, pick which becomes the master;
  // the rest are closed and mapped to the master (dcamp_person_merges), so
  // every post they made displays as the master. Non-destructive + reversible
  // (Un-merge). Distinct from viewMemberMerges (the auto-scan ghost→login
  // suggester, which repoints+deletes).
  // =======================================================================
  var AM_KEEP = null;   // carries the checkbox selection across a post-swap reload of the merge page
  function viewMergeAccounts() {
    if (!IS_ADMIN) { go("/"); return; }   // admins only
    var crumbs = [{ label: t("Home"), href: "#/" }, { label: t("Members"), href: "#/members" }, { label: t("Merge accounts") }];
    setCrumbs(crumbs);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("object-group") + " " + esc(t("Merge accounts")) + '</h1>' +
      '<div class="sub">' + esc(t("Find duplicate accounts of the same person, then merge them into one master identity. The other accounts are closed (not deleted) and every post they made shows as the master. Reversible.")) + '</div></div></div>'));

    // step 1: search (name box + paste-emails textarea) --------------------
    app.appendChild(el('<div class="members-bar" style="gap:8px">' +
      '<input class="input" id="am-name" placeholder="' + esc(t("Search by name…")) + '" style="flex:1">' +
      '<button class="btn" id="am-go">' + ic("magnifying-glass") + " " + esc(t("Search")) + '</button></div>'));
    app.appendChild(el('<textarea class="input acctmerge-emails" id="am-emails" rows="3" ' +
      'placeholder="' + esc(t("…or paste email addresses (one per line or comma-separated)")) + '"></textarea>'));

    var resWrap = el('<div class="member-list"></div>');
    app.appendChild(resWrap);
    var footer = el('<div class="acctmerge-foot" style="display:none">' +
      '<button class="btn primary" id="am-next" disabled>' + esc(t("Choose master")) + ' →</button> ' +
      '<button class="btn" id="am-clear">' + esc(t("Clear")) + '</button> ' +
      '<span class="am-count"></span></div>');
    app.appendChild(footer);

    // "Same Basecamp account": open accounts carrying the same Basecamp person id are
    // one human (the Basecamp-imported row + a login under another email, an old admin
    // persona, an import twin) — left apart, that person shows twice in DMs. -------
    var bcHead = el('<h2 class="acctmerge-h2">' + ic("link") + " " + esc(t("Same Basecamp account")) +
      ' <button class="btn primary small am-bcall" style="display:none;margin-left:auto"></button></h2>');
    app.appendChild(bcHead);
    app.appendChild(el('<div class="sub am-bcsub">' + esc(t("These accounts belong to the same Basecamp person, so they are the same human. Merging keeps the account with the most content (marked “keep”); it can be undone below.")) + '</div>'));
    var bcWrap = el('<div class="member-list"><div class="empty">' + esc(t("Loading…")) + '</div></div>');
    app.appendChild(bcWrap);

    // existing merges — the audit list of what's been done, each with Un-merge ----
    app.appendChild(el('<h2 class="acctmerge-h2">' + ic("clock-rotate-left") + " " + esc(t("Merged accounts")) + '</h2>'));
    var mergesWrap = el('<div class="member-list"></div>');
    app.appendChild(mergesWrap);

    var selected = AM_KEEP || {}; AM_KEEP = null;   // id -> account; restored after a swap, else fresh; PERSISTS across searches (pinned)
    var lastResults = [];    // the most recent search's accounts
    var searched = false;    // has a search run yet? (gates the "no accounts match" message)

    function updateFooter() {
      var n = Object.keys(selected).length;
      footer.style.display = n ? "block" : "none";
      footer.querySelector("#am-next").disabled = n < 2;
      footer.querySelector(".am-count").textContent = n < 2
        ? t("Select at least two accounts to merge.")
        : (n + " " + t("accounts selected"));
    }

    function acctRow(a) {
      var meta = [a.owner_only ? t("owner · never posted on the forum") : ((a.posts || 0).toLocaleString() + " " + t("posts"))];
      if (a.active) meta.push(t("active") + " " + a.active);
      var tag = "";
      if (a.merged_into_name) tag = ' <span class="closed-tag">→ ' + esc(t("merged into")) + " " + esc(a.merged_into_name) + "</span>";
      else if (a.closed) tag = ' <span class="closed-tag">' + esc(t("(closed)")) + "</span>";
      // espresso machine (owners) or a read-only flag — same badge as the Members roster
      var badge = a.can_post
        ? '<div class="mc">' + ic("mug-hot") + " " + esc(a.machine || "DE1") + (a.machine_count > 1 ? " ×" + a.machine_count : "") + "</div>"
        : '<div class="mc" style="opacity:.55;font-weight:normal">' + ic("eye") + " " + esc(t("read-only")) + "</div>";
      // owner-only accounts have no forum profile, so their avatar isn't a person-card link
      var av = a.owner_only ? avatar(a, "") : personLink(a, avatar(a, ""));
      var row = el('<label class="member-row acctmerge-row">' +
        '<input type="checkbox" class="am-chk">' + av +
        '<div class="who"><div class="nm">' + esc(a.name || "—") + tag + '</div>' +
        '<div class="em">' + esc(a.email || "") + '</div>' +
        '<div class="merge-meta">' + meta.join(" · ") + '</div></div>' + badge +
        (a.merged_into_name ? '<button class="btn am-undo">' + ic("rotate-left") + " " + esc(t("Un-merge")) + '</button>' : "") +
        '</label>');
      var chk = row.querySelector(".am-chk");
      if (selected[a.id]) chk.checked = true;
      chk.addEventListener("change", function () {
        if (chk.checked) selected[a.id] = a; else delete selected[a.id];
        renderList();   // re-sync so a checked account jumps to the pinned block at the top
      });
      var undo = row.querySelector(".am-undo");
      if (undo) undo.addEventListener("click", function (e) {
        e.preventDefault(); e.stopPropagation();
        if (!confirm(t("Un-merge this account? It will be reopened and its posts will show under it again."))) return;
        api("acctmerge_undo", { merged_id: a.id }, "POST").then(function () {
          toast(t("Account un-merged.")); refresh(); loadMerges();
        }).catch(showError);
      });
      return row;
    }

    function currentQuery() {
      return document.getElementById("am-emails").value.trim() || document.getElementById("am-name").value.trim();
    }
    // ONE list: the selected (checked) accounts stay PINNED at the top so they survive
    // a fresh search — that's what lets you gather people across several different
    // searches — then this search's remaining results appear below a separator.
    function renderList() {
      clear(resWrap);
      var pinnedIds = {};
      Object.keys(selected).forEach(function (id) { pinnedIds[id] = 1; resWrap.appendChild(acctRow(selected[id])); });
      var fresh = lastResults.filter(function (a) { return !pinnedIds[a.id]; });
      if (Object.keys(selected).length && fresh.length) {
        resWrap.appendChild(el('<div class="acctmerge-sep">' + esc(t("Search results")) + '</div>'));
      }
      fresh.forEach(function (a) { resWrap.appendChild(acctRow(a)); });
      if (searched && !Object.keys(selected).length && !fresh.length) {
        resWrap.appendChild(el('<div class="empty">' + esc(t("No accounts match.")) + "</div>"));
      }
      updateFooter();
    }
    function doSearch() {
      var q = currentQuery();
      if (!q) { toast(t("Type a name or paste some email addresses.")); return; }
      api("acctmerge_search", { q: q }).then(function (d) {
        lastResults = d.accounts || []; searched = true; renderList();
      }).catch(showError);
    }
    function refresh() { if (currentQuery()) doSearch(); else renderList(); }   // repaint (e.g. after an un-merge)

    // the audit list: one row per merge (merged account → master), newest first
    function mergeRow(m) {
      var when = m.merged_at ? new Date(m.merged_at * 1000).toLocaleDateString() : "";
      var sub = [];
      if (when) sub.push(when);
      if (m.merged_by) sub.push(t("by") + " " + esc(m.merged_by));
      if (m.note) sub.push(esc(m.note));
      // Link each account's NAME.  An active dcamp member (isOpen) links to their forum
      // card (#/p/<id>).  A closed/merged-away or forum-less account that's a Decent
      // customer (userid, from the `users` table) links to /admin/billing?memberid=N,
      // opening in a new tab so this hash-routed list stays put.  Otherwise plain text.
      function nameLink(id, isOpen, userid, name) {
        var label = esc(name || ("#" + id));
        if (isOpen && id) return '<a href="#/p/' + id + '">' + label + "</a>";
        if (userid) return '<a href="/admin/billing?memberid=' + userid + '" target="_blank" rel="noopener" title="' + esc(t("Open customer billing / admin page")) + '">' + label + "</a>";
        return label;
      }
      function emailTag(email) { return email ? ' <span class="closed-tag">' + esc(email) + "</span>" : ""; }
      var row = el('<div class="member-row acctmerge-row">' +
        '<div class="who"><div class="nm">' +
          nameLink(m.merged_id, m.merged_open, m.merged_userid, m.merged_name) +
          emailTag(m.merged_email) +
          ' <span class="merge-into-arrow">→</span> ' +
          nameLink(m.master_id, m.master_open, m.master_userid, m.master_name) +
          emailTag(m.master_email) + '</div>' +
        '<div class="merge-meta">' + sub.join(" · ") + '</div></div>' +
        '<button class="btn am-undo">' + ic("rotate-left") + " " + esc(t("Un-merge")) + '</button></div>');
      row.querySelector(".am-undo").addEventListener("click", function () {
        if (!confirm(t("Un-merge this account? It will be reopened and its posts will show under it again."))) return;
        api("acctmerge_undo", { merged_id: m.merged_id }, "POST").then(function () {
          toast(t("Account un-merged.")); loadMerges(); refresh(); loadBcDupes();
        }).catch(showError);
      });
      return row;
    }
    function loadMerges() {
      api("acctmerge_list").then(function (d) {
        clear(mergesWrap);
        var merges = d.merges || [];
        if (!merges.length) { mergesWrap.appendChild(el('<div class="empty">' + esc(t("No accounts have been merged yet.")) + "</div>")); return; }
        merges.forEach(function (m) { mergesWrap.appendChild(mergeRow(m)); });
      }).catch(showError);
    }

    // one "Same Basecamp account" group: its accounts (the suggested master marked
    // "keep"), why we know it's one person, and a Merge button
    function bcGroupRow(g) {
      var why = g.evidence === "signed_in" ? t("signed in to this Basecamp account")
        : g.evidence === "import_twin" ? t("duplicate made by the Basecamp import") : t("same Basecamp account");
      var accts = (g.accounts || []).map(function (a) {
        return '<div class="am-bcacct">' + personLink(a, avatar(a, "")) +
          '<div class="am-bcwho"><span class="nm">' + esc(a.name || "—") + "</span>" +
          (a.master ? ' <span class="am-keep">' + esc(t("keep")) + "</span>" : "") +
          (a.linked ? ' <span class="closed-tag" title="' + esc(t("signed in to this Basecamp account")) + '">' + ic("link") + "</span>" : "") +
          '<div class="em">' + esc(a.email || t("(no email)")) + " · " + (a.content || 0).toLocaleString() + " " + esc(t("posts & messages")) + "</div></div></div>";
      }).join("");
      var row = el('<div class="member-row acctmerge-row am-bcgroup"><div class="who">' + accts +
        '<div class="merge-meta">' + esc(why) + " · Basecamp " + esc(String(g.bc_id)) + "</div></div>" +
        '<button class="btn am-bcmerge">' + ic("object-group") + " " + esc(t("Merge")) + "</button></div>");
      row.querySelector(".am-bcmerge").addEventListener("click", function () {
        var btn = this; btn.disabled = true;
        api("acctmerge_bcdupes_merge", { bc_ids: String(g.bc_id) }, "POST").then(function () {
          toast(t("Accounts merged.")); loadBcDupes(); loadMerges();
        }).catch(function (e) { btn.disabled = false; showError(e); });
      });
      return row;
    }
    function loadBcDupes() {
      api("acctmerge_bcdupes").then(function (d) {
        clear(bcWrap);
        var groups = d.groups || [];
        var all = bcHead.querySelector(".am-bcall");
        if (!groups.length) {
          all.style.display = "none";
          bcWrap.appendChild(el('<div class="empty">' + esc(t("No accounts share a Basecamp account.")) + "</div>"));
          return;
        }
        all.style.display = "";
        all.disabled = false;
        all.innerHTML = ic("object-group") + " " + esc(ti("Merge all {n}", { n: groups.length }));
        all.onclick = function () {
          var n = groups.reduce(function (s, g) { return s + (g.accounts || []).length - 1; }, 0);
          if (!confirm(ti("Merge {n} accounts into the account kept in each of the {g} groups below? Each merge can be undone.", { n: n, g: groups.length }))) return;
          all.disabled = true; all.innerHTML = ic("hourglass-half");
          api("acctmerge_bcdupes_merge", { bc_ids: "all" }, "POST").then(function (r) {
            toast(ti("Merged {n} accounts.", { n: r.accounts || 0 })); loadBcDupes(); loadMerges();
          }).catch(function (e) { all.disabled = false; showError(e); });
        };
        groups.forEach(function (g) { bcWrap.appendChild(bcGroupRow(g)); });
      }).catch(showError);
    }

    document.getElementById("am-go").addEventListener("click", doSearch);
    document.getElementById("am-name").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); doSearch(); } });
    footer.querySelector("#am-clear").addEventListener("click", function () { selected = {}; renderList(); });
    loadMerges();
    loadBcDupes();
    renderList();   // show any selection carried over from a swap (a no-op on a normal fresh entry)

    // step 2: pick the master + confirm ------------------------------------
    footer.querySelector("#am-next").addEventListener("click", function () {
      var chosen = Object.keys(selected).map(function (k) { return selected[k]; });
      if (chosen.length < 2) return;
      renderStep2(chosen);
    });

    function renderStep2(chosen) {
      clear(app);
      setCrumbs(crumbs);
      app.appendChild(el('<div class="page-head"><div><h1>' + ic("object-group") + " " + esc(t("Choose the master account")) + '</h1>' +
        '<div class="sub">' + esc(t("The other selected accounts will be closed and their posts will show as this master. Usually keep the account with the posts; if it's read-only but another account owns a machine, use “Swap accounts” to give the machine to the one you keep.")) + '</div></div></div>'));
      var listW = el('<div class="member-list"></div>');
      // default master = the account with the most posts (the identity worth keeping);
      // if none have posts, fall back to an owner, else the first.
      var masterId = chosen[0].id, mp = -1;
      chosen.forEach(function (a) { if ((a.posts || 0) > mp) { mp = a.posts || 0; masterId = a.id; } });
      if (mp === 0) { for (var i = 0; i < chosen.length; i++) { if (chosen[i].can_post) { masterId = chosen[i].id; break; } } }
      chosen.forEach(function (a) {
        var meta = [a.owner_only ? t("owner · never posted") : ((a.posts || 0).toLocaleString() + " " + t("posts"))];
        if (a.active) meta.push(t("active") + " " + a.active);
        var badge = a.can_post
          ? '<div class="mc">' + ic("mug-hot") + " " + esc(a.machine || "DE1") + (a.machine_count > 1 ? " ×" + a.machine_count : "") + "</div>"
          : '<div class="mc" style="opacity:.55;font-weight:normal">' + ic("eye") + " " + esc(t("read-only")) + "</div>";
        var row = el('<label class="member-row acctmerge-row">' +
          '<input type="radio" name="am-master" class="am-radio"' + (a.id == masterId ? " checked" : "") + '>' + avatar(a, "") +
          '<div class="who"><div class="nm">' + esc(a.name || "—") + '</div>' +
          '<div class="em">' + esc(a.email || "") + '</div>' +
          '<div class="merge-meta">' + meta.join(" · ") + '</div></div>' + badge + '</label>');
        row.querySelector(".am-radio").addEventListener("change", function () { masterId = a.id; updateButtons(); });
        listW.appendChild(row);
      });
      app.appendChild(listW);
      app.appendChild(el('<input class="input acctmerge-note" id="am-note" placeholder="' + esc(t("Optional note (why these are the same person)")) + '">'));
      var acts = el('<div class="merge-acts acctmerge-acts">' +
        '<button class="btn primary" id="am-commit">' + ic("object-group") + " " + esc(t("Merge accounts")) + '</button> ' +
        '<button class="btn" id="am-swap" style="display:none">' + ic("right-left") + " " + esc(t("Swap accounts")) + '</button> ' +
        '<button class="btn" id="am-cancel">' + esc(t("Back")) + '</button></div>');
      app.appendChild(acts);
      var commitBtn = acts.querySelector("#am-commit"), swapBtn = acts.querySelector("#am-swap");

      function masterObj() { for (var i = 0; i < chosen.length; i++) { if (chosen[i].id == masterId) return chosen[i]; } return null; }
      function others()    { return chosen.filter(function (a) { return a.id != masterId; }); }
      // Swap applies to exactly 2 accounts where the kept one is read-only and the other
      // owns a machine. Merge needs at least one real forum account among the others
      // (owner-only accounts have no forum posts to move).
      function updateButtons() {
        var m = masterObj(), oth = others();
        var realTargets = oth.filter(function (a) { return !a.owner_only; });
        commitBtn.disabled = !realTargets.length;
        var swapOk = chosen.length == 2 && m && !m.can_post && oth.length == 1 && oth[0].can_post;
        swapBtn.style.display = swapOk ? "" : "none";
      }
      updateButtons();

      acts.querySelector("#am-cancel").addEventListener("click", function () { viewMergeAccounts(); });

      commitBtn.addEventListener("click", function () {
        var master = masterObj();
        var mergeIds = others().filter(function (a) { return !a.owner_only; }).map(function (a) { return a.id; });
        if (!master || !mergeIds.length) return;
        if (!confirm(ti('Merge {n} account(s) into "{name}"? The others will be closed.', { n: mergeIds.length, name: master.name || "" }))) return;
        commitBtn.disabled = true; commitBtn.innerHTML = ic("hourglass-half") + " " + esc(t("Merging…"));
        api("acctmerge_commit", { master_id: masterId, merge_ids: mergeIds.join(","), note: document.getElementById("am-note").value.trim() }, "POST").then(function (r) {
          toast(t("Merged") + " " + (r.count || 0) + " " + t("account(s) into") + " " + (r.master_name || master.name || ""));
          go("#/members/merge-accounts", true);   // back to a fresh merge page (new merge now shows in the audit list)
        }).catch(function (e) { commitBtn.disabled = false; commitBtn.innerHTML = ic("object-group") + " " + esc(t("Merge accounts")); showError(e); });
      });

      swapBtn.addEventListener("click", function () {
        var m = masterObj(), oth = others();
        if (!m || oth.length != 1) return;
        var o = oth[0];
        if (!confirm(t("Give") + ' "' + (m.name || "") + '" (' + m.email + ") " + t("the espresso machine currently on") + " " + o.email + "?\n\n" +
            t("This swaps the two accounts' Decent login (email + password) so the machine moves to the account you keep. Nothing is deleted; it's reversible."))) return;
        swapBtn.disabled = true; swapBtn.innerHTML = ic("hourglass-half") + " " + esc(t("Swapping…"));
        api("acctmerge_swap", { master_email: m.email, other_email: o.email }, "POST").then(function (r) {
          toast(r.now_owner ? ((m.name || m.email) + " " + t("now owns the espresso machine.")) : t("Accounts swapped."));
          // reflect the swap in the kept selection, then reload the merge page with the SAME
          // two accounts still selected (don't reset) — so you can go straight on to merge them.
          m.can_post = 1; m.machine = o.machine; m.machine_count = o.machine_count || 0;
          o.can_post = 0; o.machine = ""; o.machine_count = 0;
          AM_KEEP = selected;
          go("#/members/merge-accounts", true);
        }).catch(function (e) { swapBtn.disabled = false; swapBtn.innerHTML = ic("right-left") + " " + esc(t("Swap accounts")); showError(e); });
      });
    }
  }

  function updateMembersLink(n) {
    var l = document.getElementById("members-link");
    if (!l) return;
    if (!IS_ADMIN) { l.classList.add("hidden"); return; }   // admins only
    l.classList.remove("hidden");
    l.innerHTML = ic("users") + " " + esc(t("Members"));
  }

  // =======================================================================
  // VIEW: chat room (group chat, polled)
  // =======================================================================
  var pollTimer = null, POLL = null;
  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (POLL) { POLL.stop(); POLL = null; }
    if (LIST_OBS) { LIST_OBS.disconnect(); LIST_OBS = null; }   // infinite-scroll observer
  }
  // Adaptive backoff poll: fast while active, slow when idle, paused when the tab
  // is hidden, instant catch-up on refocus. fn() -> (Promise of) truthy if changed.
  function adaptivePoll(fn, fast, slow) {
    fast = fast || 3000; slow = slow || 25000;
    var timer = null, stopped = false, idle = 0;
    function tick() {
      if (stopped) return;
      if (document.hidden) { timer = setTimeout(tick, slow); return; }
      Promise.resolve(fn()).then(function (changed) {
        idle = changed ? 0 : idle + 1;
        timer = setTimeout(tick, idle > 3 ? slow : fast);
      }).catch(function () { timer = setTimeout(tick, slow); });
    }
    function wake() { if (!document.hidden && !stopped) { clearTimeout(timer); idle = 0; tick(); } }
    document.addEventListener("visibilitychange", wake);
    timer = setTimeout(tick, fast);
    return { stop: function () { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); } };
  }
  function stripHtml(h) { var t = document.createElement("div"); t.innerHTML = h || ""; return t.textContent || ""; }

  // ---- in-app notification popups ---------------------------------------
  // A single global poll (separate from the per-view POLL, so stopPoll() never
  // touches it) asks notif_poll for unseen in-app notifications, shows the most
  // recent few as clickable toasts, then acks them all so they don't repeat.
  var NOTIF_POLL = null;
  function notifHeadline(n) {
    var name = (n.actor && n.actor.name) || t("Someone");
    switch (n.kind) {
      case "mention": return name + " " + t("mentioned you");
      case "dm": return name + " " + t("sent you a direct message");
      case "comment_own": return name + " " + t("replied to your post");
      case "comment_followed": return name + " " + t("commented on a thread you follow");
      case "moved": return t("Your post was moved to the Problems forum");
      default: return name + " " + t("sent you a notification");
    }
  }
  function showNotifToast(n) {
    // system notifications (no personal actor, e.g. auto-triage moves) show an
    // icon instead of a person avatar
    var lead = n.kind === "moved" ? '<span class="notif-toast-ic">' + ic("screwdriver-wrench") + "</span>"
                                  : (n.actor ? avatar(n.actor, "sm") : "");
    var node = el('<div class="toast notif-toast">' + lead +
      '<span class="notif-toast-body"><span class="notif-toast-msg"></span>' +
      (n.preview ? '<span class="notif-toast-prev"></span>' : "") + '</span></div>');
    node.querySelector(".notif-toast-msg").textContent = notifHeadline(n);
    if (n.preview) node.querySelector(".notif-toast-prev").textContent = n.preview;
    if (n.route) {
      node.classList.add("clickable");
      node.addEventListener("click", function () { go(n.route); node.remove(); });
    }
    document.body.appendChild(node);
    requestAnimationFrame(function () { node.classList.add("show"); });
    setTimeout(function () { node.classList.remove("show"); setTimeout(function () { node.remove(); }, 250); }, 5000);
  }
  function startNotifPoll() {
    setupNotifBell();   // the top-bar bell lives and dies with the notification poll
    setupBookmarksMenu();   // ... and so does the bookmark icon beside it (logged-in only)
    if (NOTIF_POLL) return;
    NOTIF_POLL = adaptivePoll(function () {
      return api("notif_poll").then(function (d) {
        var items = (d && d.items) || [];
        if (!items.length) return false;
        items.slice(-3).forEach(showNotifToast);   // cap the burst when returning after a while
        refreshBell(true);
        api("notif_seen", { ids: items.map(function (n) { return n.id; }).join(",") }, "POST").catch(function () {});
        return true;
      });
    }, 12000, 45000);
  }

  function chatLineNode(l, prevAuthor, alt, whenStr) {
    if (whenStr == null) whenStr = ago(l.created_at);
    var cont = prevAuthor && String(prevAuthor) === String(l.author.id);
    var node = el('<div class="chat-line ' + (cont ? "cont" : "") + (alt ? " alt" : "") + (l.streaming ? " streaming" : "") + '" data-id="' + l.id + '">' +
      (cont ? '<span style="width:38px;flex:none"></span>' : personLink(l.author, avatar(l.author, ""))) +
      '<div class="body"><div class="who">' + personLink(l.author, esc(l.author.name)) + ownerBadge(l.author) +
      (whenStr ? '<span class="when">' + esc(whenStr) + "</span>" : "") + "</div>" +
      '<div class="content" data-aid="' + (l.author.id || "") + '" data-aname="' + esc(l.author.name) + '">' + embedYouTube(l.body || "") + "</div></div></div>");
    var chItems = [{ icon: "link", label: t("Link to this"), fn: function () { copyLink("#/chat?m=" + l.id); } }];
    if (canTouch(l.author)) {
      chItems.push(
        { icon: "pen", label: t("Edit"), fn: function () { editChat(l, node.querySelector(".content")); } },
        { icon: "trash-can", label: t("Delete"), danger: true, fn: function () {
          if (!confirm(t("Delete this chat message? (soft-deleted, not erased)"))) return;
          api("chat_delete", { id: l.id }, "POST").then(function () { node.remove(); }).catch(showError);
        } });
    }
    node.appendChild(actionMenu(chItems));
    // a Derek line still typing gets translated only once it finishes (see viewChat)
    if (!l.streaming) {
      translateSwap(node.querySelector(".content"), "body", true, l.lang, l.body_tr ? { body: l.body_tr } : null);
    }
    return node;
  }

  // inline edit of a chat line (admin) — updates in place, no full re-render
  function editChat(l, contentEl) {
    var box = el('<div class="comment-edit"></div>');
    var editor = richEditor(t("Edit message"), l.body || "");
    box.appendChild(editor);
    var bar = el('<div class="composer-actions" style="margin-top:8px"></div>');
    var save = el('<button class="btn primary small">' + esc(t("Save")) + '</button>');
    var cancel = el('<button class="btn subtle small">' + esc(t("Cancel")) + '</button>');
    bar.appendChild(save); bar.appendChild(cancel); bar.appendChild(el('<span class="spacer"></span>'));
    box.appendChild(bar);
    contentEl.replaceWith(box);
    setTimeout(function () { editor.focusEditor(); }, 30);
    function restore(html) {
      var nc = el('<div class="content" data-aid="' + (l.author.id || "") + '" data-aname="' + esc(l.author.name) +
        '">' + embedYouTube(html || "") + "</div>");
      box.replaceWith(nc);
    }
    cancel.addEventListener("click", function () { restore(l.body); });
    save.addEventListener("click", function () {
      if (UPLOADS > 0) { toast(t("Wait for attachments to finish uploading…")); return; }
      var body = editor.getHTML(); if (!body) { editor.focusEditor(); return; }
      api("chat_update", { id: l.id, body: body }, "POST").then(function () { l.body = body; restore(body); }).catch(showError);
    });
    bindCmdEnter(editor, function () { save.click(); });
  }

  // viewChat(anchor, room, title): the global "main" room by default, or a
  // per-project chatroom (room="proj:<id>") paired with a region/roaster forum.
  // Project rooms are dcamp-native, so they skip the Basecamp-link posting gate.
  function viewChat(anchor, room, title, autoWin) {
    room = room || "main";
    var native = room !== "main";
    title = title || t("Chat Room");
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: title }]);
    clear(app);
    // The chat fills the viewport as a flex column: head + (optional) summary +
    // the chat box (flex:1).  This keeps the composer on-screen no matter how
    // tall the summarize bar or a shown summary gets.
    var page = el('<div class="chat-page"></div>');
    var head = el('<div class="page-head"></div>');
    var titleCol = el('<div><h1>' + ic("comments") + " " + esc(title) + "</h1></div>");
    // "✨ Summarize past N days" — same control/behaviour as the forum pages.
    // Chat has no last-visit signal, so pass 0: no "since last visit" option, day
    // default as before.
    // Reflect a shown chat summary in the address bar (like the forum pages) so it
    // survives "follow a link, press Back" and is bookmarkable.  Main room lives at
    // /dcamp/chat, a project room at /dcamp/room/<pid>; their summaries hang a
    // /summary/<n> off that.  Chat has no last-visit signal, so <n> is a day window.
    var sumBase = native ? "/dcamp/room/" + room.slice(5) : "/dcamp/chat";
    var sb = summarizeBar(0, function (win, peek) { return api("chat_summary", Object.assign({ peek: peek ? 1 : 0, room: room }, win)); },
      { pinInfo: { action: "chat_summary", params: { room: room }, label: title },
        urlBase: sumBase + "/summary", baseUrl: sumBase, autoWin: autoWin });
    titleCol.appendChild(sb.bar);
    head.appendChild(titleCol);
    page.appendChild(head);
    page.appendChild(sb.out);
    var wrap = el('<div class="chat-wrap"><div class="chat-scroll"></div><div class="chat-compose"></div></div>');
    page.appendChild(wrap);
    app.appendChild(page);
    attachGutterResize();
    // size the flex column to fill from its (fixed) top to the viewport bottom
    function sizeChatPage() { if (document.body.contains(page)) page.style.height = Math.max(320, window.innerHeight - page.getBoundingClientRect().top - 12) + "px"; }
    if (CHAT_RESIZE) window.removeEventListener("resize", CHAT_RESIZE);
    CHAT_RESIZE = sizeChatPage;
    window.addEventListener("resize", sizeChatPage);
    sizeChatPage();
    var scroll = wrap.querySelector(".chat-scroll"), composeBox = wrap.querySelector(".chat-compose");
    if (!CAN_POST) { composeBox.appendChild(readOnlyNotice()); }
    var chatDraftKey = "dcamp_draft_chat_" + room.replace(/[^a-z0-9]/gi, "_");
    var chatDraft = CAN_POST ? draftLoad(chatDraftKey) : null;
    var chatDW = null;
    var editor = CAN_POST ? richEditor(t("Message the room…  (rich text, @mention, drag/paste images, ⌘↵ to send)"), chatDraft ? chatDraft.body : "") : null;
    if (CAN_POST) {
      COMMENT_EDITOR = editor;          // quote-and-reply target while in chat
      var sendBtn = el('<button class="btn primary chat-send">' + esc(t("Send")) + "</button>");
      composeBox.appendChild(editor); composeBox.appendChild(sendBtn);
      if (!native) { bcWarn(composeBox); }   // beta BC-link gate applies to the main room only
      chatDW = draftWire(editor, chatDraftKey, function () { return { body: editor.getHTML() }; });
    }
    var lastId = 0, prevAuthor = null, groupAlt = false, prevWhen = "";
    var streamNodes = {};   // chat-line id -> its .content element (Derek, mid-stream)
    function atBottom() { return nearBottom(scroll); }
    // While any Derek line is typing, poll just those lines fast and grow them in
    // place; unlike a normal chat line (rendered once by id), a streaming line is
    // re-rendered until it finishes (streaming=0). Reuses the shared pollTimer.
    function startChatStream() {
      if (pollTimer) return;
      pollTimer = setInterval(function () {
        var ids = Object.keys(streamNodes);
        if (!ids.length) { clearInterval(pollTimer); pollTimer = null; return; }
        ids.forEach(function (lid) {
          api("chat_line", { id: lid }).then(function (d) {
            var l = d.line, cnt = streamNodes[lid];
            if (!l || !cnt) return;
            var stick = atBottom();
            cnt.innerHTML = embedYouTube(l.body || "");
            if (stick) scroll.scrollTop = scroll.scrollHeight;
            if (!l.streaming) {
              var ln = cnt.closest(".chat-line"); if (ln) ln.classList.remove("streaming");
              delete streamNodes[lid];
              translateSwap(cnt, "body", true, l.lang, l.body_tr ? { body: l.body_tr } : null);
            }
          }).catch(function () {});
        });
      }, 800);
    }
    function append(lines) {
      lines.forEach(function (l) {
        var cont = prevAuthor && String(prevAuthor) === String(l.author.id);
        if (!cont) groupAlt = !groupAlt;          // flip the tint at each new posting
        var w = ago(l.created_at);                // don't repeat the time until it changes
        var node = chatLineNode(l, prevAuthor, groupAlt, w === prevWhen ? "" : w);
        scroll.appendChild(node);
        if (l.streaming) { streamNodes[l.id] = node.querySelector(".content"); startChatStream(); }
        prevWhen = w; prevAuthor = l.author.id; lastId = Math.max(lastId, l.id);
      });
    }
    function send() {
      if (UPLOADS > 0) { toast(t("Wait for attachments to finish uploading…")); return; }
      var body = editor.getHTML(); if (!body) { editor.focusEditor(); return; }
      if (!native && !bcRequireLink()) return;
      api("chat_post", { room: room, body: body }, "POST").then(function (r) {
        if (chatDW) chatDW.cancel();
        draftClear(chatDraftKey);
        try { editor.trix.editor.loadHTML(""); } catch (e) {}
        append([r.line]); scroll.scrollTop = scroll.scrollHeight;
      }).catch(postCatch);
    }
    if (CAN_POST) { sendBtn.addEventListener("click", send); bindCmdEnter(editor, send); composerEscape(editor, goBack); }
    var anchorId = anchor ? parseInt(anchor, 10) : 0;   // deep-link target (from search)
    var params = { room: room };
    if (anchorId) params.from = Math.max(1, anchorId - 30);   // load a window around it
    prepareTranslation(scroll, "chat", room).then(function () {
      if (!document.body.contains(scroll)) return;   // navigated away while translating
      api("chat", params).then(function (d) {
        clear(scroll);                          // drop the progress panel, if any
        lastId = anchorId ? 0 : d.last_id;       // anchored window: let append set lastId so polling fills any gap
        append(d.lines);
        if (!lastId) lastId = d.last_id;
        var target = anchorId && scroll.querySelector('.chat-line[data-id="' + anchorId + '"]');
        if (target) {
          target.scrollIntoView({ block: "center" });
          // flash the target twice so it's easy to spot after a slow deep-link load
          target.classList.add("flash2");
          setTimeout(function () { target.classList.remove("flash2"); }, 1600);
        } else {
          scroll.scrollTop = scroll.scrollHeight;
        }
        // start polling only after the initial load, so it can't inject lines
        // around the progress panel during the translation wait
        POLL = adaptivePoll(function () {
          return api("chat", { room: room, since: lastId }).then(function (d) {
            if (d.lines.length) { var stick = atBottom(); append(d.lines); if (stick) scroll.scrollTop = scroll.scrollHeight; return true; }
            return false;
          });
        });
      }).catch(showError);
    });
    setTimeout(function () { if (editor) editor.focusEditor(); }, 30);
  }

  // a region/roaster forum's paired chatroom (room="proj:<id>").  Title from the
  // joined project; falls back to a generic label if it isn't in PROJECTS.
  function viewChatRoom(pid, autoWin) {
    var p = PROJECTS.filter(function (x) { return String(x.id) === String(pid); })[0];
    viewChat(null, "proj:" + pid, p ? t(p.name) : t("Chatroom"), autoWin);
  }

  // =======================================================================
  // VIEW: direct messages (group conversations)
  // =======================================================================
  function dmTitle(members) {
    if (!members || !members.length) return t("(empty conversation)");
    return members.map(function (m) { return m.name; }).join(", ");
  }
  function dmAvatars(members) {
    var ms = (members || []).slice(0, 3);
    return '<span class="dm-avs">' + ms.map(function (m) { return avatar(m, "sm"); }).join("") + "</span>";
  }
  // Holds the currently-mounted DM view so switching conversations can swap just
  // the thread (and refresh the list in place) instead of tearing the whole page
  // down and rebuilding it -- the teardown is what flashed an empty pane on every
  // click in the left sidebar.
  var pingsState = null;
  function viewPings(convoId, msgAnchor) {
    stopPoll();
    // Soft-switch: the two-pane DM view is already on screen, so just open the
    // clicked conversation. No clear(app), no layout rebuild -> no flash. (When
    // any other view mounts it clear()s app, removing our layout from the DOM,
    // so contains() goes false and the next visit rebuilds from scratch.)
    if (pingsState && pingsState.layout && document.body.contains(pingsState.layout)) {
      pingsState.select(convoId != null ? convoId : null, msgAnchor);
      return;
    }
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Direct Messages") }]);
    clear(app);
    var ph = el('<div class="page-head"><div><h1>' + ic("envelope") + " " + esc(t("Direct Messages")) + "</h1></div></div>");
    // "New conversation" sits top-right, opposite the title (owners/admins only —
    // a read-only viewer can't send DMs, so don't offer to start one)
    if (CAN_POST) {
      var newBtn = el('<button class="btn primary">＋ ' + esc(t("New conversation")) + "</button>");
      newBtn.addEventListener("click", function () { peoplePicker(null); });
      ph.appendChild(newBtn);
    }
    if (ME) {
      var dmMark = el('<button class="btn" title="' + esc(t("Mark every conversation as read")) + '">' + ic("check") + " " + esc(t("Mark all read")) + "</button>");
      dmMark.addEventListener("click", function () { markAllRead("dm"); });
      var acts = el('<div class="page-head-actions"></div>');
      if (newBtn) { ph.removeChild(newBtn); acts.appendChild(dmMark); acts.appendChild(newBtn); } else acts.appendChild(dmMark);
      ph.appendChild(acts);
    }
    app.appendChild(ph);
    var layout = el('<div class="pings-layout">' +
      '<div class="ping-list"><div class="conv-search"><input type="search" class="input" placeholder="' + esc(t("Find a person…")) + '" aria-label="' + esc(t("Find a person…")) + '"></div>' +
      '<div class="conv-list"></div><div class="conv-more"></div></div>' +
      '<div class="ping-resizer" title="' + esc(t("Drag to resize the conversation list")) + '"></div>' +
      '<div class="ping-main"><select class="select conv-dropdown" aria-label="' + esc(t("Conversations")) + '"></select>' +
      '<div class="ping-thread"></div></div></div>');
    // Restore the saved conversation-list width (per-person, synced via prefPush).
    // Set on the layout so the --dm-listw var scopes to .ping-list only.
    (function () {
      var lw = parseInt(getCookie("dcamp_dm_listw"), 10);
      if (lw > 0) layout.style.setProperty("--dm-listw", lw + "px");
    })();
    app.appendChild(layout);
    attachPingResize(layout);
    var listEl = layout.querySelector(".conv-list"), threadEl = layout.querySelector(".ping-thread");
    // narrow screens hide the sidebar and use this dropdown to switch conversations
    var dropEl = layout.querySelector(".conv-dropdown");
    dropEl.addEventListener("change", function () {
      if (dropEl.value === "__more") { loadMoreConversations(); return; }
      if (dropEl.value) go("/pings/" + dropEl.value);
    });
    // the open conversation; drives active-highlighting in loadConversations()
    var curId = null;
    // instantly reflect the newly-selected conversation on the already-rendered
    // list (highlight + clear its unread pip) without waiting for a list reload
    function markActive(id) {
      curId = id;
      var links = listEl.querySelectorAll(".conv");
      for (var i = 0; i < links.length; i++) {
        var on = links[i].getAttribute("href") === "#/pings/" + id;
        links[i].classList.toggle("active", on);
        if (on) { var pip = links[i].querySelector(".pip"); if (pip) pip.remove(); }
      }
      for (var j = 0; j < dropEl.options.length; j++) {
        dropEl.options[j].selected = (String(dropEl.options[j].value) === String(id));
      }
    }

    // The list arrives a page at a time (the server caps a page at 100) and can be
    // narrowed by a person's name (server-side q).  "Show more…" appends the next
    // page; a refresh (on select / after sending) re-fetches as many rows as are
    // currently shown, so an expanded list doesn't collapse back to the first page.
    var convQ = "", convShown = 30, convSeq = 0;
    var searchEl = layout.querySelector(".conv-search input"), moreEl = layout.querySelector(".conv-more");
    function fetchConvs(offset, want) {
      return api("dm_conversations", { q: convQ, offset: offset, limit: Math.min(100, want) }).then(function (d) {
        var got = d.conversations || [];
        if (d.has_more && got.length && got.length < want) {
          return fetchConvs(offset + got.length, want - got.length).then(function (r) {
            return { conversations: got.concat(r.conversations), has_more: r.has_more };
          });
        }
        return { conversations: got, has_more: !!d.has_more };
      });
    }
    function renderConv(c) {
      var convEl = el('<a class="conv ' + (String(curId) === String(c.id) ? "active" : "") + '" href="#/pings/' + c.id + '">' +
        dmAvatars(c.members) + '<div class="body"><div class="nm">' + esc(dmTitle(c.members)) +
        (c.unread > 0 ? ' <span class="pip" title="' + esc(t("Unread messages. Opening the conversation clears the count.")) + '">' + c.unread + "</span>" : "") + "</div>" +
        '<div class="last">' + esc(stripHtml(c.last_tr || c.last)) + "</div></div></a>");
      listEl.appendChild(convEl);
      // The preview shows the server's cached translation (last_tr) when present,
      // else the source snippet — no async fetch/swap. Opening a conversation
      // translates its messages (blocking prepare), which warms last_tr for the
      // next time the list is drawn.
      // right-click a conversation -> Archive (hides it until new activity)
      convEl.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        var menu = el('<div style="min-width:170px"></div>');
        var arch = el('<button class="am-item">' + ic("box-archive") + " " + esc(t("Archive this DM")) + "</button>");
        arch.addEventListener("click", function () {
          closePopover();
          api("dm_archive", { convo: c.id }, "POST").then(function () {
            if (String(curId) === String(c.id)) go("/pings");
            else loadConversations();
          }).catch(showError);
        });
        menu.appendChild(arch);
        openPopover(convEl, menu);
      });
      var o = document.createElement("option");
      o.value = c.id; o.textContent = dmTitle(c.members) + (c.unread > 0 ? " (" + c.unread + ")" : "");
      if (String(curId) === String(c.id)) o.selected = true;
      dropEl.appendChild(o);
    }
    function renderMore(hasMore) {
      clear(moreEl);
      var old = dropEl.querySelector('option[value="__more"]'); if (old) old.remove();
      if (!hasMore) return;
      var b = el('<button class="btn small subtle conv-morebtn">' + esc(t("Show more")) + "…</button>");
      b.addEventListener("click", function () { b.disabled = true; loadMoreConversations(); });
      moreEl.appendChild(b);
      var o = document.createElement("option"); o.value = "__more"; o.textContent = "— " + t("Show more") + "… —";
      dropEl.appendChild(o);
    }
    function loadConversations() {
      var seq = ++convSeq;
      return fetchConvs(0, convShown).then(function (d) {
        if (seq !== convSeq) return d.conversations;   // a newer load (e.g. a keystroke in the search) won
        clear(listEl); clear(dropEl);
        if (!d.conversations.length) listEl.appendChild(el('<div class="empty" style="padding:24px">' + esc(convQ ? t("No matches.") : t("No direct messages yet.")) + "</div>"));
        if (!curId) { var ph0 = document.createElement("option"); ph0.value = ""; ph0.textContent = "— " + t("Conversations") + " —"; dropEl.appendChild(ph0); }
        d.conversations.forEach(renderConv);
        renderMore(d.has_more);
        return d.conversations;
      }).catch(showError);
    }
    function loadMoreConversations() {
      var seq = convSeq;
      var have = listEl.querySelectorAll(".conv").length;
      return fetchConvs(have, 100).then(function (d) {
        if (seq !== convSeq) return;
        // the list is ordered by latest activity, so a conversation can shift into
        // the next page between fetches: skip any already shown
        d.conversations.forEach(function (c) {
          if (!listEl.querySelector('.conv[href="#/pings/' + c.id + '"]')) renderConv(c);
        });
        convShown = listEl.querySelectorAll(".conv").length;
        renderMore(d.has_more);
      }).catch(showError);
    }
    var convSearchT = null;
    searchEl.addEventListener("input", function () {
      clearTimeout(convSearchT);
      convSearchT = setTimeout(function () {
        var q = searchEl.value.trim();
        if (q === convQ) return;
        convQ = q; convShown = 30; listEl.scrollTop = 0;
        loadConversations();
      }, 250);
    });
    // each open gets a token: a slow dm_thread reply for an earlier open (even of the same
    // conversation) is dropped rather than drawn over the newer one (Jeff's SPA-improvements.md)
    var openSeq = 0;
    function openThread(id, anchor) {
      setCookie("dcamp_last_dm", id, 365); prefPush("dcamp_last_dm", id);   // remember it for auto-open on #/pings
      stopPoll();
      var tok = ++openSeq;
      threadEl.dataset.opening = String(id);
      prepareTranslation(threadEl, "dm", id).then(function () {
      if (tok !== openSeq) return;   // a newer open won
      api("dm_thread", { id: id }).then(function (d) {
        if (tok !== openSeq || !threadEl.isConnected) return;   // superseded while loading
        clear(threadEl);
        threadEl.dataset.convo = String(id);   // the conversation drawn here (share-to-DM waits for it)
        var head = el('<div class="th-head"></div>');
        var people = el('<div class="th-people"></div>');
        (d.members || []).forEach(function (mem) {
          var chip = el('<span class="th-member">' + avatar(mem, "sm") + '<span class="th-mname">' + esc(mem.name) + "</span>" +
            (CAN_POST ? '<button class="th-rm" title="' + esc(t("Remove from conversation")) + '">' + ic("trash-can") + '</button>' : "") + "</span>");
          var rm = chip.querySelector(".th-rm");
          if (rm) rm.addEventListener("click", function (e) {
            e.stopPropagation();
            if (!confirm(t("Remove") + " " + mem.name + "?")) return;
            api("dm_remove", { convo: id, person: mem.id }, "POST").then(function () { openThread(id); loadConversations(); }).catch(showError);
          });
          people.appendChild(chip);
        });
        if (!d.members || !d.members.length) people.appendChild(el('<span class="th-names">' + esc(dmTitle(d.members)) + "</span>"));
        head.appendChild(people);
        // Derek (the AI assistant) is one-on-one only — no inviting others in.
        var hasBot = (d.members || []).some(function (mem) { return mem.is_bot; });
        if (CAN_POST && !hasBot) {
          var invite = el('<button class="btn subtle small th-invite">＋ ' + esc(t("Invite")) + "</button>");
          invite.addEventListener("click", function () { peoplePicker(id); });
          head.appendChild(invite);
        }
        threadEl.appendChild(head);
        var scroll = el('<div class="ping-scroll"></div>');
        threadEl.appendChild(scroll);
        // Progressive history: the thread opens with only the most recent slice of
        // messages (dm_thread caps the initial load). `oldestCa`/`oldestId` are the
        // keyset cursor (created_at + id of the topmost loaded message); scrolling
        // near the top pages in the next older batch. hasMore comes from the server.
        var hasMore = false, loadingOlder = false, oldestCa = "", oldestId = "";
        function loadOlder() {
          if (!hasMore || loadingOlder) return Promise.resolve(false);
          loadingOlder = true;
          var prevH = scroll.scrollHeight, prevTop = scroll.scrollTop;
          return api("dm_thread", { id: id, bca: oldestCa, bid: oldestId, limit: 40 }).then(function (d2) {
            hasMore = !!d2.has_more;
            if (d2.messages && d2.messages.length) {
              oldestCa = d2.messages[0].created_at; oldestId = d2.messages[0].id;
              renderMsgs(d2.messages, true);                    // prepend, keeping order
              scroll.scrollTop = prevTop + (scroll.scrollHeight - prevH);   // hold the viewport still
            }
            loadingOlder = false;
            return true;
          }).catch(function () { loadingOlder = false; return false; });
        }
        scroll.addEventListener("scroll", function () { if (scroll.scrollTop <= 60) loadOlder(); });
        var lastId = 0;
        // ids already rendered.  We can't dedup by "id > lastId": imported
        // Basecamp DMs are inserted newest-first, so sorted by created_at their
        // ids run DESCENDING -- a max-id guard renders only the first (highest-id)
        // message and drops the whole history.  Track a set instead; lastId stays
        // as the high-water mark the poll uses to fetch genuinely-new messages.
        var seen = {};
        // Derek (the AI bot) replies progressively: its message arrives with
        // streaming=1 and an empty/growing body.  Unlike a normal DM (rendered
        // once, by new id), a streaming bubble is re-rendered every poll until
        // it finishes (streaming=0), so it appears to type itself.  While any is
        // streaming we poll fast (pollTimer) for a smooth effect.
        var streamNodes = {};   // message id -> its .dm-body element
        // In a group DM (>2 people), tint each sender's bubble with a light shade
        // of their avatar colour so it's easy to see at a glance who wrote what.
        var isGroupDM = (d.members || []).length > 2;
        function dmTint(hex) {
          var m = /^#?([0-9a-fA-F]{6})$/.exec(hex || ""); if (!m) return "";
          var n = parseInt(m[1], 16), a = 0.22;   // 22% colour, 78% white
          var r = Math.round(((n >> 16) & 255) * a + 255 * (1 - a));
          var g = Math.round(((n >> 8) & 255) * a + 255 * (1 - a));
          var b = Math.round((n & 255) * a + 255 * (1 - a));
          return "#" + (0x1000000 + (r << 16) + (g << 8) + b).toString(16).slice(1);
        }
        function startStreamTimer() {
          if (pollTimer) return;
          pollTimer = setInterval(function () {
            api("dm_thread", { id: id }).then(function (d2) {
              var stick = nearBottom(scroll);
              renderMsgs(d2.messages.filter(function (m) { return m.id > lastId; }));
              syncStreaming(d2.messages);
              if (stick) scroll.scrollTop = scroll.scrollHeight;
            }).catch(function () {});
          }, 800);
        }
        function manageStreamTimer() {
          var active = Object.keys(streamNodes).length > 0;
          if (active) startStreamTimer();
          else if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        }
        function syncStreaming(msgs) {
          msgs.forEach(function (m) {
            var bodyEl = streamNodes[m.id];
            if (!bodyEl) return;
            bodyEl.innerHTML = embedYouTube(m.body || "");
            if (!m.streaming) {            // finished: stop tracking, enable translation
              var bub = bodyEl.closest(".dm-bub"); if (bub) bub.classList.remove("streaming");
              delete streamNodes[m.id];
              translateSwap(bodyEl, "body", true, m.lang, m.body_tr ? { body: m.body_tr } : null);
            }
          });
          manageStreamTimer();
        }
        // atTop=true prepends an older batch: insert each row before the same
        // captured anchor (the current first child) so the batch keeps its ascending
        // order and lands above everything already on screen.
        function renderMsgs(msgs, atTop) {
          var anchor = atTop ? scroll.firstChild : null;
          msgs.forEach(function (m) {
            if (seen[m.id]) return;               // already on screen (order-independent)
            seen[m.id] = 1;
            if (m.id > lastId) lastId = m.id;      // high-water mark for the poll's "id > lastId" filter
            var node = dmNode(m);
            if (atTop) scroll.insertBefore(node, anchor); else scroll.appendChild(node);
          });
          manageStreamTimer();
        }
        // One message's row.  Factored out of renderMsgs so an edited message can
        // be rebuilt in place (applyEdit).
        var msgById = {};
        function dmNode(m) {
          msgById[m.id] = m;
          var who = m.mine ? "me" : "them";
          var nameHtml = m.mine ? "" : '<div class="dm-name">' + esc(m.sender.name) + "</div>";
          var node = el('<div class="dm-row ' + who + '" id="dm-' + m.id + '">' +
            personLink(m.sender, avatar(m.sender, "sm")) +
            '<div class="dm-bub bubble' + (m.streaming ? " streaming" : "") + '" data-aid="' + (m.sender.id || "") + '" data-aname="' + esc(m.sender.name) + '">' +
            nameHtml + '<span class="dm-body">' + embedYouTube(m.body || "") + '</span><div class="t">' + ago(m.created_at) +
            (m.edited_at > 0 ? ' <span class="dm-edited" title="' + esc(ago(m.edited_at)) + '">· ' + esc(t("edited")) + "</span>" : "") +
            "</div></div></div>");
          if (isGroupDM && !m.mine && m.sender) {   // per-sender colour in group DMs
            var bub = node.querySelector(".dm-bub");
            var tint = dmTint(m.sender.avatar_color);
            if (tint) bub.style.setProperty("--dm-bg", tint);
            var nm = node.querySelector(".dm-name");
            if (nm && m.sender.avatar_color) nm.style.color = m.sender.avatar_color;
          }
          var bodyEl = node.querySelector(".dm-body");
          if (m.streaming) {            // track; translate once it finishes typing
            streamNodes[m.id] = bodyEl;
          } else {
            translateSwap(bodyEl, "body", true, m.lang, m.body_tr ? { body: m.body_tr } : null);
          }
          // "…" menu beside the bubble: Link for everyone; Edit / Delete on your own
          // messages (admins: anyone's).  AI replies and a reply still typing can't
          // be changed (the server refuses them too).
          var items = [{ icon: "link", label: t("Link to this"), fn: function () { copyLink("#/pings/" + id + "?m=" + m.id); } }];
          if (CAN_POST && (m.mine || IS_ADMIN) && !m.streaming && !(m.sender && m.sender.is_bot)) {
            items.push(
              { icon: "pen", label: t("Edit"), fn: function () { editDm(m.id); } },
              { icon: "trash-can", label: t("Delete"), danger: true, fn: function () { deleteDm(m.id); } });
          }
          node.appendChild(actionMenu(items));
          return node;
        }
        // Edit a message in place: the rich-text editor replaces the bubble's text.
        function editDm(mid) {
          var m = msgById[mid], node = document.getElementById("dm-" + mid);
          if (!m || !node) return;
          var bub = node.querySelector(".dm-bub"), bodyEl = node.querySelector(".dm-body");
          if (bub.classList.contains("editing")) return;
          bub.classList.add("editing");
          var box = el('<div class="dm-edit"></div>');
          var ed = richEditor(t("Edit message…"), m.body || "");
          box.appendChild(ed);
          var bar = el('<div class="composer-actions" style="margin-top:8px"></div>');
          var save = el('<button class="btn primary small">' + esc(t("Save")) + "</button>");
          var cancel = el('<button class="btn subtle small">' + esc(t("Cancel")) + "</button>");
          bar.appendChild(save); bar.appendChild(cancel);
          box.appendChild(bar);
          bodyEl.style.display = "none";
          bodyEl.parentNode.insertBefore(box, bodyEl.nextSibling);
          setTimeout(function () { ed.focusEditor(); }, 30);
          function close() { box.remove(); bodyEl.style.display = ""; bub.classList.remove("editing"); }
          cancel.addEventListener("click", close);
          box.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } });
          bindCmdEnter(ed, function () { save.click(); });
          save.addEventListener("click", function () {
            if (UPLOADS > 0) { toast(t("Wait for attachments to finish uploading…")); return; }
            var body = ed.getHTML();
            if (!body) { ed.focusEditor(); return; }
            save.disabled = true;
            api("dm_edit", { id: mid, body: body }, "POST").then(function () {
              close();
              pullChanges().then(function () { loadConversations(); });   // redraw it from the saved copy
            }).catch(function (e) { save.disabled = false; showError(e); });
          });
        }
        function deleteDm(mid) {
          if (!confirm(t("Delete this message? It will be removed for everyone in this conversation."))) return;
          api("dm_delete", { id: mid }, "POST").then(function () {
            removeDm(mid);
            loadConversations();   // the list shows the latest message
          }).catch(showError);
        }
        function removeDm(mid) {
          var n = document.getElementById("dm-" + mid);
          if (n) n.remove();
          delete msgById[mid]; delete streamNodes[mid];
          seen[mid] = 1;   // never draw it again
        }
        function applyEdit(e) {
          var m = msgById[e.id], old = document.getElementById("dm-" + e.id);
          if (!m || !old) return;   // not loaded (older history): it loads fresh when paged in
          if (m.edited_at === e.edited_at && m.body === e.body) return;
          if (old.querySelector(".dm-bub.editing")) return;   // don't yank the editor away mid-edit
          m.body = e.body; m.edited_at = e.edited_at; m.lang = e.lang; m.body_tr = e.body_tr;
          old.parentNode.replaceChild(dmNode(m), old);
        }
        // Edits and deletes don't add a message, so the "new message" poll can't see
        // them: dm_poll also reports `mark` (time of the latest edit/delete here),
        // and when it moves we fetch what changed since.
        var knownMark = d.mark || 0;
        function pullChanges() {
          return api("dm_changes", { id: id, since: knownMark }).then(function (c) {
            if (c.mark > knownMark) knownMark = c.mark;
            (c.edited || []).forEach(applyEdit);
            (c.deleted || []).forEach(removeDm);
            return (c.edited || []).length + (c.deleted || []).length > 0;
          }).catch(function () { return false; });
        }
        renderMsgs(d.messages);
        // seed the poll high-water with the thread's GLOBAL max id (see max_id in
        // dcamp_dm_thread_json): the loaded window's max id can trail it, which would
        // make the cheap poll gate think there's always something new.
        if (d.max_id && d.max_id > lastId) lastId = d.max_id;
        hasMore = !!d.has_more;
        if (d.messages && d.messages.length) { oldestCa = d.messages[0].created_at; oldestId = d.messages[0].id; }
        var editor = null;
        if (!CAN_POST && !d.can_write) {   // can_write: a Bazaar buyer and seller
          threadEl.appendChild(readOnlyNotice());
        } else {
          var box = el('<div class="ping-compose"></div>');
          var dmDraftKey = "dcamp_draft_dm_" + id;
          var dmDraft = draftLoad(dmDraftKey);
          editor = richEditor(t("Write a direct message…  (rich text, @mention, ⌘↵ to send)"), dmDraft ? dmDraft.body : "");
          var sendBtn = el('<button class="btn primary chat-send">' + esc(t("Send")) + "</button>");
          box.appendChild(editor); box.appendChild(sendBtn);
          // DMs aren't gated on linking; show the cross-post note ONLY when this
          // conversation is Basecamp-backed (a ping) AND the viewer is linked --
          // a native dcamp DM is never mirrored out.
          if (BC_LINKED && d.bc_synced) {
            box.appendChild(el('<div class="bc-note">' + esc(t("What you write will be cross-posted to Basecamp.")) + "</div>"));
          }
          threadEl.appendChild(box);
          COMMENT_EDITOR = editor;          // quote-and-reply target
          var dmDW = draftWire(editor, dmDraftKey, function () { return { body: editor.getHTML() }; });
          var send = function () {
            if (UPLOADS > 0) { toast(t("Wait for attachments to finish uploading…")); return; }
            var body = editor.getHTML(); if (!body) { editor.focusEditor(); return; }
            api("dm_send", { convo: id, body: body }, "POST").then(function () {
              dmDW.cancel(); draftClear(dmDraftKey);
              try { editor.trix.editor.loadHTML(""); } catch (e) {}
              api("dm_thread", { id: id }).then(function (d2) {
                renderMsgs(d2.messages); scroll.scrollTop = scroll.scrollHeight;
              });
              loadConversations();
            }).catch(showError);
          };
          sendBtn.addEventListener("click", send);
          bindCmdEnter(editor, send);
          composerEscape(editor, goBack);
        }
        POLL = adaptivePoll(function () {
          // cheap poll first: only pull the full thread when something changed (a
          // new message, a delete, or Derek mid-stream). Avoids rebuilding the whole
          // conversation server-side every ~3s on an idle thread.
          return api("dm_poll", { id: id }).then(function (st) {
            return ((st.mark || 0) > knownMark ? pullChanges() : Promise.resolve(false)).then(function (edited) {
            if (st.last_id <= lastId && !Object.keys(streamNodes).length) return edited;
            return api("dm_thread", { id: id }).then(function (d2) {
              var fresh = d2.messages.filter(function (m) { return m.id > lastId; });
              var changed = edited;
              if (fresh.length) { var stick = nearBottom(scroll); renderMsgs(fresh); if (stick) scroll.scrollTop = scroll.scrollHeight; changed = true; }
              syncStreaming(d2.messages);
              if (Object.keys(streamNodes).length) changed = true;   // stay in fast mode while Derek types
              return changed;
            });
            });
          });
        });
        setTimeout(function () {
          if (anchor) {
            // deep-linked from search: the target may predate the initial window,
            // so page older batches in until it's loaded (or we run out), then jump.
            (function jumpToAnchor() {
              var target = document.getElementById("dm-" + anchor);
              if (target) { target.scrollIntoView({ behavior: "smooth", block: "center" }); target.classList.add("flash"); }
              else if (hasMore) { loadOlder().then(jumpToAnchor); }
            })();
          } else {
            scroll.scrollTop = scroll.scrollHeight;   // normal open: newest at the bottom
          }
          if (editor) editor.focusEditor();
        }, 20);
        updatePingsBadge();
      }).catch(showError);
    });
    }
    // open a conversation (or, with id=null, resolve the last-viewed / empty state).
    // openThread only clear()s the thread pane once its data arrives, so the prior
    // conversation stays put until the new one is ready -- no empty flash. Reloading
    // the list likewise swaps atomically inside its .then(), so pips stay accurate
    // without blanking the sidebar.
    function select(id, anchor) {
      if (id) {
        markActive(id);
        openThread(id, anchor);
        loadConversations();
      } else {
        markActive(null);
        loadConversations().then(function (convos) {
          if (curId) return;   // a conversation was chosen while this was in flight
          var last = getCookie("dcamp_last_dm");
          if (last && convos && convos.some(function (c) { return String(c.id) === String(last); })) {
            // Auto-opening the last DM is a REDIRECT off the list URL, so replace
            // (don't push) — otherwise the /dcamp/dm entry stays on the stack and
            // every Back to it re-fires this redirect, bouncing you forward again.
            go("/pings/" + last, true);
          } else {
            clear(threadEl); threadEl.appendChild(el('<div class="ping-empty">' + esc(t("Select a conversation, or start a new one.")) + "</div>"));
          }
        });
      }
    }
    pingsState = { layout: layout, select: select };
    select(convoId != null ? convoId : null, msgAnchor);
  }

  // people picker, shared by "New conversation" (convoId=null) and "+ Invite"
  // (convoId=existing).  Select up to 50 people, each removable, then start/add.
  function peoplePicker(convoId) {
    var invite = convoId != null;
    var node = el("<div></div>");
    node.appendChild(el("<h2>" + esc(invite ? t("Add people to this conversation") : t("New conversation")) + "</h2>"));
    var search = el('<div class="field"><label>' + esc(t("Add people")) + '</label><input class="input" placeholder="' + esc(t("Search owners or people by name / email…")) + '" autocomplete="off"></div>');
    var results = el('<div class="picker-results"></div>');
    var bar = el('<div class="picker-bar"></div>');
    var chosen = el('<div class="picker-chosen"></div>');
    var cancel = el('<button class="btn subtle">' + esc(t("Cancel")) + "</button>");
    var startBtn = el('<button class="btn primary" disabled>' + (invite ? t("Add to conversation") : t("Start conversation")) + "</button>");
    bar.appendChild(chosen); bar.appendChild(el('<span class="spacer"></span>')); bar.appendChild(cancel); bar.appendChild(startBtn);
    // New conversation only: nudge people toward the AI answerbot, bottom-left.
    if (!invite) bar.insertBefore(el('<div class="picker-tip">' + esc(t("Tip: chat with Derek, our espresso-savvy AI answerbot")) + "</div>"), chosen);
    // invite: let new people see the last N days of history (joined_at backdated)
    var histDays = null;
    node.appendChild(search); node.appendChild(results);
    if (invite) {
      var histRow = el('<div class="field picker-hist"><label>' + esc(t("Allow the new people to see")) +
        ' <input class="input" type="number" min="0" value="1" style="width:56px;display:inline-block;padding:5px 7px"> ' +
        esc(t("days of this conversation")) + "</label></div>");
      histDays = histRow.querySelector("input");
      node.appendChild(histRow);
    }
    node.appendChild(bar);
    openModal(node, true);

    var picked = [];
    function renderChosen() {
      clear(chosen);
      picked.forEach(function (p, i) {
        var chip = el('<span class="pick-chip">' + avatar(p, "sm") + '<span class="pn">' + esc(p.name) +
          '</span><button class="pick-rm" title="Remove">' + ic("trash-can") + '</button></span>');
        chip.querySelector(".pick-rm").addEventListener("click", function () { picked.splice(i, 1); renderChosen(); });
        chosen.appendChild(chip);
      });
      startBtn.disabled = picked.length === 0;
      startBtn.textContent = (invite ? t("Add to conversation") : t("Start conversation")) + (picked.length ? " (" + picked.length + ")" : "");
    }
    function push(p) {
      if (picked.length >= 50) { toast(t("That's the limit (50 people).")); return; }
      if (picked.some(function (x) { return String(x.id) === String(p.id); })) return;
      picked.push(p); renderChosen();
    }
    function add(r) {
      if (r.id) { push(r); return; }
      // owner not yet in dcamp -> resolve (find/create) a person id first
      api("dm_resolve", { email: r.email || "", name: r.name || "" }, "POST")
        .then(function (rr) { push({ id: rr.id, name: r.name, email: r.email, avatar_color: r.avatar_color, avatar_img: r.avatar_img }); })
        .catch(showError);
    }
    var input = search.querySelector("input");
    setTimeout(function () { input.focus(); }, 30);
    var deb;
    input.addEventListener("input", function () {
      clearTimeout(deb);
      deb = setTimeout(function () {
        var q = input.value.trim(); if (q.length < 2) { clear(results); return; }
        api("ping_recipients", { q: q }).then(function (d) {
          clear(results);
          d.recipients.forEach(function (r) {
            var row = el('<div class="recipient-row">' + avatar(r, "sm") +
              '<div><div style="font-weight:600">' + esc(r.name) + "</div>" +
              (r.email ? '<div class="em">' + esc(r.email) + "</div>" : "") + "</div></div>");
            row.addEventListener("click", function () { add(r); input.value = ""; clear(results); input.focus(); });
            results.appendChild(row);
          });
          if (!d.recipients.length) results.appendChild(el('<div class="em" style="padding:8px">' + esc(t("No matches.")) + '</div>'));
        }).catch(showError);
      }, 250);
    });
    cancel.addEventListener("click", closeModal);
    startBtn.addEventListener("click", function () {
      if (!picked.length) return;
      var ids = picked.map(function (p) { return p.id; }).join(",");
      if (invite) {
        var days = histDays ? (parseInt(histDays.value, 10) || 0) : 1;
        api("dm_invite", { convo: convoId, participants: ids, days: days }, "POST")
          .then(function () { closeModal(); viewPings(convoId); }).catch(showError);
      } else {
        api("dm_create", { participants: ids }, "POST")
          .then(function (r) { closeModal(); go("/pings/" + r.id); }).catch(showError);
      }
    });
  }

  // "Mark all read": scope = all | forums | chat | dm.  Clears the unread pips
  // everywhere (server: mark_read), then repaints the current page.
  function markAllRead(scope) {
    var msg = scope === "dm" ? t("Mark all your direct messages as read?")
                             : t("Mark everything as read? This clears the unread counts on every forum, the chat room, your direct messages and the bell.");
    if (!confirm(msg)) return;
    api("mark_read", { scope: scope }, "POST").then(function () {
      if (scope === "all" || scope === "dm") { PING_UNREAD = 0; updatePingsBadge(0); }
      if (scope === "all" || scope === "chat") CHAT_UNREAD = 0;
      if (scope === "all") refreshBell(true);
      toast(t("Marked as read"));
      route();
    }).catch(function (e) { toast((e && e.message) || t("Could not mark as read"), "err"); });
  }

  function updatePingsBadge(n) {
    function paint(x) { var l = document.getElementById("pings-link"); if (l) l.innerHTML = ic("envelope") + " " + esc(t("Direct Messages")) + (x > 0 ? ' <span class="pip">' + x + "</span>" : ""); }
    if (n != null) { paint(n); return; }
    api("dm_unread").then(function (d) { PING_UNREAD = d.new != null ? d.new : (d.unread || 0); paint(PING_UNREAD); }).catch(function () {});
  }

  // =======================================================================
  // VIEW: Usage analytics (admin only) — reading/posting/session/member health
  // =======================================================================
  function fmtDur(sec) {
    sec = Math.round(+sec || 0);
    if (sec < 60) return sec + "s";
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m < 60) return m + "m " + (s < 10 ? "0" : "") + s + "s";
    var h = Math.floor(m / 60); m = m % 60;
    return h + "h " + (m < 10 ? "0" : "") + m + "m";
  }
  function viewUsageAdmin() {
    if (!IS_ADMIN) { go("/"); return; }
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Usage") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("chart-line") + " " + esc(t("Usage")) + '</h1><div class="sub">' + esc(t("Forum health — reading, posting and growth.")) + '</div></div></div>'));
    var box = el('<div class="usage-wrap"><p class="muted">' + esc(t("Loading…")) + "</p></div>");
    app.appendChild(box);
    api("usage_stats").then(function (r) { renderUsage(box, r); })
      .catch(function (e) { clear(box); box.appendChild(el('<p class="err">' + esc((e && e.message) || t("Failed to load")) + "</p>")); });
  }
  function renderUsage(box, r) {
    clear(box);
    var buckets = r.buckets || [];
    var num = function (n) { return (+n || 0).toLocaleString(); };
    // [label, key, formatter, isReadingMetric]
    var ROWS = [
      [t("Active readers"), "readers", num, true],
      [t("Page & thread views"), "views", num, true],
      [t("Sessions"), "sessions", num, true],
      [t("Avg session"), "avg_session", fmtDur, true],
      [t("Posts"), "posts", num, false],
      [t("Unique posters"), "posters", num, false],
      [t("New threads"), "threads", num, false],
      [t("New members"), "members", num, false]
    ];
    var noReading = !r.log_start;
    var h = ['<div class="usage-scroll"><table class="usage-tbl"><thead><tr><th>' + esc(t("Metric")) + "</th>"];
    buckets.forEach(function (b) { h.push("<th>" + esc(t(b.label)) + "</th>"); });
    h.push("</tr></thead><tbody>");
    ROWS.forEach(function (row) {
      h.push('<tr><td class="mname">' + esc(row[0]) + (row[3] ? ' <span class="rdot" title="' + esc(t("Accrues from when logging began")) + '">*</span>' : "") + "</td>");
      buckets.forEach(function (b) {
        var v = (row[3] && noReading) ? "—" : row[2](b[row[1]]);
        h.push("<td>" + esc(String(v)) + "</td>");
      });
      h.push("</tr>");
    });
    h.push("</tbody></table></div>");
    box.appendChild(el(h.join("")));
    var note = t("* Reading, sessions and time-on-site are logged from when this feature was deployed. Posting and member counts are the complete history.");
    if (r.log_start) note += " " + t("Reading logged since") + " " + new Date(r.log_start * 1000).toLocaleDateString();
    box.appendChild(el('<p class="muted usage-note">' + esc(note) + "</p>"));
    function topList(title, items) {
      var w = el('<div class="usage-top"><h3>' + esc(title) + "</h3></div>");
      if (!items || !items.length) { w.appendChild(el('<p class="muted">' + esc(t("No data yet")) + "</p>")); return w; }
      var ul = el('<ul class="usage-toplist"></ul>');
      items.forEach(function (it) {
        ul.appendChild(el('<li><a href="' + esc(it.url) + '">' + esc(it.name) + '</a><span class="cnt">' + (+it.views || 0).toLocaleString() + "</span></li>"));
      });
      w.appendChild(ul); return w;
    }
    var cols = el('<div class="usage-tops"></div>');
    cols.appendChild(topList(t("Most-read threads (30 days)"), r.top_threads));
    cols.appendChild(topList(t("Most-read boards (30 days)"), r.top_boards));
    box.appendChild(cols);
  }

  // =======================================================================
  // VIEW: Adminland (admin only) — deleted messages & comments
  // =======================================================================
  function viewAdminland() {
    if (!IS_DADMIN) { go("/"); return; }
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("shield-halved") + " " + esc(t("Adminland")) + '</h1><div class="sub">' + esc(t("Admin-only tools.")) + '</div></div></div>'));
    var metaEls = {};
    // Two sections (2026-12-17): "dcamp admin" = moderating the community, open to
    // dcamp admins; "Decent admin" = the site's plumbing, full Decent admins only.
    // The last field of each card says which section it belongs to.
    var DCAMP_CARDS = { moderation: 1, deleted_messages: 1, deleted_comments: 1, pending: 1, regions: 1, roasters: 1, experts: 1 };
    var grid = el('<div class="grid"></div>');          // dcamp admin
    var grid2 = el('<div class="grid"></div>');         // Decent admin
    [[t("Usage"), t("Reading, posting, sessions and member growth — day, week, month, year, all time"), "#/adminland/usage", ic("chart-line"), "usage"],
     [t("Members"), t("Browse the member roster and their espresso machines"), "#/members", ic("users"), "members"],
     [t("Merge accounts"), t("Manually merge duplicate accounts of one person into a master identity"), "#/members/merge-accounts", ic("object-group"), "acctmerge"],
     [t("Pending forums"), t("Approve member-requested regions and roasters"), "#/adminland/pending", ic("location-dot"), "pending"],
     [t("Regions"), t("Edit the geographic region forums and their geo matching"), "#/adminland/regions", ic("map"), "regions"],
     [t("Roasters & beans"), t("Edit roasters, their shipping, and the coffees they offer"), "#/adminland/roasters", ic("mug-hot"), "roasters"],
     [t("Visualizer"), t("Mirror visualizer.coffee shots locally and harvest beans"), "#/adminland/visualizer", ic("chart-line"), "visualizer"],
     [t("Translations"), t("Translate all untranslated content into every language"), "#/adminland/translations", ic("language"), "translations"],
     [t("Deleted messages"), (IS_ADMIN ? t("Review, restore or permanently remove deleted messages") : t("Review and restore deleted messages")), "#/adminland/messages", ic("trash-can"), "deleted_messages"],
     [t("Deleted comments"), (IS_ADMIN ? t("Review, restore or permanently remove deleted comments") : t("Review and restore deleted comments")), "#/adminland/comments", ic("comment"), "deleted_comments"],
     [t("Moderation"), t("Held posts, reported members, people on moderation and banned members"), "#/adminland/moderation", ic("gavel"), "moderation"],
     // "dcamp identity" is deliberately NOT a card here: it is reached from your own
     // Settings page (where it belongs — it is about who YOU post as), and from the
     // redirect that catches an admin who hasn't bound an identity yet.  The
     // #/adminland/identity route itself is unchanged.
     [t("Experts"), t("Choose which members are marked as experts"), "#/adminland/experts", ic("user-graduate"), "experts"],
     [t("Modules"), t("dcamp modules members have added: who uses them, errors, and switching one off"), "#/adminland/modules", ic("puzzle-piece"), "modules"],
     [t("Settings"), t("Turn optional features on or off for everyone"), "#/adminland/settings", ic("gear"), "settings"],
     [t("AI Providers"), t("Choose which AI provider powers summaries, translation and moderation"), "#/adminland/ai-providers", ic("robot"), "ai_providers"],
     [t("Basecamp"), t("Basecamp login, Diaspora import/sync, and the database schema tool"), "#/adminland/basecamp", ic("campground"), "basecamp"],
     [t("Basecamp notices"), t("Add a “read this in dcamp” notice to Basecamp messages in bulk"), "#/adminland/bc-notices", ic("bullhorn"), "bc_notices"],
     [t("Composer test"), t("For testing only — write, save and preview a post without sending anything to Basecamp or anyone"), "#/adminland/composer-test", ic("flask"), "composer_test"],
     [t("dcamp admins"), t("Members who can moderate dcamp without being Decent admins"), "#/adminland/dcamp-admins", ic("user-shield"), "dadmins"],
     [t("dcamp admin activity"), t("Everything dcamp admins have done, with undo"), "#/adminland/dcamp-activity", ic("clipboard-list"), "dadmin_log"]
    ].forEach(function (it) {
      var dcampCard = !!DCAMP_CARDS[it[4]];
      if (!dcampCard && !IS_ADMIN) return;   // Decent-admin cards: full admins only
      // Hide the Regions / Roasters cards when their site-wide feature is off
      // (toggled in Adminland → Settings; the Settings card stays so it can be re-enabled).
      if (it[4] === "regions" && !SHOW_REGIONS) return;
      if (it[4] === "roasters" && !SHOW_ROASTERS) return;
      if (it[4] === "pending" && !SHOW_PENDING) return;
      if (it[4] === "visualizer" && !SHOW_VISUALIZER) return;
      if (it[4] === "composer_test" && !SHOW_COMPOSER_TEST) return;
      var c = el('<div class="proj-card"><div class="swatch" style="background:#1c1c1c">' + it[3] + "</div>" +
        "<h3>" + it[0] + "</h3><p>" + it[1] + '</p><div class="meta">…</div></div>');
      metaEls[it[4]] = c.querySelector(".meta");
      if (it[4] === "translations") c.querySelector(".meta").textContent = t("every language");
      c.addEventListener("click", function () { go(it[2]); });
      (dcampCard ? grid : grid2).appendChild(c);
    });
    app.appendChild(el('<div class="x-sec-h al-sec-h">' + ic("people-group") + " " + esc(t("dcamp admin")) +
      ' <span class="sub">' + esc(t("moderating the community")) + "</span></div>"));
    app.appendChild(grid);
    if (IS_ADMIN) {
      app.appendChild(el('<div class="x-sec-h al-sec-h">' + ic("shield-halved") + " " + esc(t("Decent admin")) +
        ' <span class="sub">' + esc(t("only Decent admins see this section")) + "</span></div>"));
      app.appendChild(grid2);
    }
    if (metaEls.dadmins) {
      api("dadmins_list").then(function (d) {
        var xs = d.dadmins || [];
        metaEls.dadmins.textContent = xs.length ? xs.map(function (p) { return p.name; }).join(", ") : t("None yet");
      }).catch(function () { metaEls.dadmins.textContent = ""; });
    }
    if (metaEls.dadmin_log) {
      api("dadmin_log", { limit: 1 }).then(function (d) {
        var e = (d.entries || [])[0];
        metaEls.dadmin_log.textContent = e ? t("Latest") + ": " + ago(e.at) : t("Nothing yet");
      }).catch(function () { metaEls.dadmin_log.textContent = ""; });
    }
    api("adminland_counts").then(function (r) {
      function fmt(n) { return t("Deleted items") + ": " + n; }
      if (metaEls.members) {
        metaEls.members.textContent = t("Members") + ": " + (r.members || 0).toLocaleString() +
          " · " + t("can post") + ": " + (r.member_owners || 0).toLocaleString();
        // Member-merges pending-count badge — HIDDEN with that feature for now (restore together):
        /*
        if (r.merge_pending > 0) {
          metaEls.members.appendChild(el('<span class="merge-badge" style="margin-left:8px" title="' +
            esc(t("Suggested account merges awaiting your review")) + '">' + ic("code-merge") + " " + r.merge_pending + "</span>"));
        }
        */
      }
      metaEls.deleted_messages.textContent = fmt(r.deleted_messages);
      metaEls.deleted_comments.textContent = fmt(r.deleted_comments);
    }).catch(function () { Object.keys(metaEls).forEach(function (k) { metaEls[k].textContent = ""; }); });
    if (metaEls.ai_providers) {
      api("ai_provider_get").then(function (r) {
        var cur = (r.providers || []).filter(function (p) { return p.name === r.provider; })[0];
        metaEls.ai_providers.textContent = t("Active") + ": " + (cur ? cur.label : r.provider);
        // A failing provider stops ALL translation silently, so shout about it on the
        // card itself — an admin should not have to open the page to discover it.
        api("ai_health").then(function (h) {
          var a = aiHealthAlert(h);
          if (!a) return;
          var red = (a.kind === "billing");
          metaEls.ai_providers.appendChild(el('<div style="margin-top:6px;font-weight:700;color:' +
            (red ? "#b71c1c" : "#8a6d00") + '">' + ic("triangle-exclamation") + "&nbsp; " + esc(a.title) + "</div>"));
        }).catch(function () {});
      }).catch(function () { metaEls.ai_providers.textContent = ""; });
    }
    if (metaEls.pending) {
      api("pending_forums").then(function (d) {
        var n = (d.regions ? d.regions.length : 0) + (d.roasters ? d.roasters.length : 0);
        metaEls.pending.textContent = t("Awaiting review") + ": " + n;
      }).catch(function () { metaEls.pending.textContent = ""; });
    }
    if (metaEls.visualizer) {
      api("viz_status").then(function (s) {
        metaEls.visualizer.textContent = t("Shots cached") + ": " + (s.shots_cached || 0).toLocaleString();
      }).catch(function () { metaEls.visualizer.textContent = ""; });
    }
    if (metaEls.basecamp) {
      api("schema_status").then(function (s) {
        metaEls.basecamp.textContent = s.clean ? t("Schema up to date") : t("Schema drift detected");
      }).catch(function () { metaEls.basecamp.textContent = ""; });
    }
    if (metaEls.settings) {
      api("app_settings_get").then(function (s) {
        var on = [];
        if (s.show_regions == 1) on.push(t("Regional forums"));
        if (s.show_roasters == 1) on.push(t("Roaster forums"));
        if (s.auto_triage == 1) on.push(t("Auto-move problem posts"));
        if (s.show_pending == 1) on.push(t("Pending forums"));
        if (s.show_visualizer == 1) on.push(t("Visualizer"));
        if (s.show_composer_test == 1) on.push(t("Composer test"));
        metaEls.settings.textContent = on.length ? t("Enabled") + ": " + on.join(", ") : t("All optional features off");
      }).catch(function () { metaEls.settings.textContent = ""; });
    }
    if (metaEls.moderation) {
      api("mod_counts").then(function (s) {
        metaEls.moderation.textContent = (s.enabled == 1 ? t("Enabled") : t("Disabled")) + " · " +
          t("Awaiting review") + ": " + (s.pending || 0).toLocaleString();
      }).catch(function () { metaEls.moderation.textContent = ""; });
    }
  }

  // =======================================================================
  // VIEW: Adminland > Composer test (admin only) — a throwaway sandbox to
  // exercise the composer + the read-view render pipeline WITHOUT touching the
  // server, Basecamp, or anyone's inbox.  Write/paste in the same Trix composer
  // real posts use, hit Save, and see exactly how it renders when viewed (runs
  // embedYouTube etc.).  The draft persists in localStorage only — nothing is
  // posted, no notifications, no Basecamp push.
  // =======================================================================
  function viewComposerTest() {
    // the feature switch guards the PAGE too, not just its Adminland card
    if (!IS_ADMIN || !SHOW_COMPOSER_TEST) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Composer test") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("flask") + " " + esc(t("Composer test")) + '</h1><div class="sub">' +
      esc(t("For testing only. Nothing here is saved to the server, sent to Basecamp, or seen by anyone else — the draft lives only in this browser. Write or paste (e.g. a YouTube URL), press Save, and see exactly how it renders when viewed.")) + '</div></div></div>'));

    var KEY = "dcamp_composer_test";
    var saved = "";
    try { saved = localStorage.getItem(KEY) || ""; } catch (e) {}

    var box = el('<div class="composer flat"></div>');
    box.appendChild(el('<div class="field"><label>' + esc(t("Composer")) + '</label></div>'));
    var editor = richEditor(t("Write, paste a YouTube URL, attach things…"), saved);
    box.querySelector(".field").appendChild(editor);
    var actions = el('<div class="composer-actions"></div>');
    var save = el('<button class="btn primary">' + ic("floppy-disk") + " " + esc(t("Save & preview")) + "</button>");
    var clearBtn = el('<button class="btn">' + ic("eraser") + " " + esc(t("Clear")) + "</button>");
    actions.appendChild(save); actions.appendChild(el('<span class="spacer"></span>')); actions.appendChild(clearBtn);
    box.appendChild(actions);
    app.appendChild(box);

    app.appendChild(el('<div class="page-head" style="margin-top:22px"><div><h2 style="margin:0">' + ic("eye") + " " + esc(t("Preview — as viewed")) + "</h2></div></div>"));
    var preview = el('<div class="content"></div>');
    app.appendChild(preview);

    function renderPreview(html) {
      preview.innerHTML = html ? embedYouTube(html)
        : '<p style="color:var(--muted)"><em>' + esc(t("Nothing saved yet — write something above and press Save.")) + "</em></p>";
    }
    renderPreview(saved);

    save.addEventListener("click", function () {
      if (UPLOADS > 0) { toast(t("Wait for attachments to finish uploading…")); return; }
      var html = editor.getHTML();
      try { localStorage.setItem(KEY, html); } catch (e) {}
      renderPreview(html);
      toast(t("Saved & previewed (this browser only)"));
      preview.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    bindCmdEnter(editor, function () { save.click(); });
    clearBtn.addEventListener("click", function () {
      try { localStorage.removeItem(KEY); } catch (e) {}
      try { editor.trix.editor.loadHTML(""); } catch (e) {}
      renderPreview("");
      editor.focusEditor();
    });
    editor.focusEditor();
  }

  // VIEW: Adminland > Basecamp — native OAuth login + Diaspora import (live
  // streaming log) + a link to the database schema view.  Replaces the old
  // /admin/dcamp_basecamp_login + /admin/dcamp_basecamp pages.
  function viewBasecampAdmin() {
    if (!IS_ADMIN) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Basecamp") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("campground") + " " + esc(t("Basecamp")) + '</h1><div class="sub">' +
      esc(t("Connect to Basecamp and import Diaspora content into dcamp.")) + "</div></div></div>"));

    // ---- connection (OAuth token) ----
    var conn = el('<div class="composer flat"></div>');
    conn.appendChild(el('<h2 class="section-h" style="margin-top:0">' + esc(t("Connection")) + "</h2>"));
    var status = el('<div class="find-empty" style="text-align:left">' + esc(t("Checking…")) + "</div>");
    var cbtns = el('<div class="req-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"></div>');
    var newBtn = el('<button class="btn small primary">' + ic("key") + " " + esc(t("New login")) + "</button>");
    var refBtn = el('<button class="btn small">' + ic("arrows-rotate") + " " + esc(t("Refresh login")) + "</button>");
    cbtns.appendChild(newBtn); cbtns.appendChild(refBtn);
    var cout = el('<div class="find-empty" style="margin-top:10px;white-space:pre-wrap;font-family:monospace;font-size:12px;text-align:left;display:none"></div>');
    conn.appendChild(status); conn.appendChild(cbtns); conn.appendChild(cout);
    app.appendChild(conn);
    function loadStatus() {
      api("bc_token_status").then(function (r) {
        status.innerHTML = (r.present == 1)
          ? '<b style="color:#16723a">' + ic("check") + " " + esc(t("Basecamp token present.")) + "</b> " + esc(t("It refreshes automatically when it expires; use New login only if the refresh token has fully lapsed."))
          : '<b style="color:#9a3b2e">' + ic("triangle-exclamation") + " " + esc(t("No Basecamp token.")) + "</b> " + esc(t("Use New login to connect."));
      }).catch(function () { status.textContent = ""; });
    }
    newBtn.addEventListener("click", function () {
      newBtn.disabled = true;
      api("bc_admin_authorize", {}, "POST").then(function (r) { if (r.url) window.location.href = r.url; })
        .catch(function (e) { newBtn.disabled = false; showError(e); });
    });
    refBtn.addEventListener("click", function () {
      refBtn.disabled = true; cout.style.display = "block"; cout.textContent = t("Refreshing…");
      api("bc_admin_refresh", {}, "POST").then(function (r) { refBtn.disabled = false; cout.textContent = r.message || ""; loadStatus(); })
        .catch(function (e) { refBtn.disabled = false; cout.textContent = e.message || t("Failed"); });
    });
    loadStatus();

    // ---- shared "dcamp" posting account (for members who haven't linked their own) ----
    var svc = el('<div class="composer flat" style="margin-top:18px"></div>');
    svc.appendChild(el('<h2 class="section-h" style="margin-top:0">' + ic("users") + " " + esc(t("Shared “dcamp” posting account")) + "</h2>"));
    svc.appendChild(el('<div class="sub" style="margin-bottom:8px">' + esc(t("Members can post without linking their own Basecamp account. Posts from unlinked members are mirrored to Basecamp as this shared “dcamp” account (with a note linking back to dcamp and the real author’s name). Sign in to Basecamp AS the dcamp user in this browser, then connect.")) + "</div>"));
    var svcStatus = el('<div class="find-empty" style="text-align:left">' + esc(t("Checking…")) + "</div>");
    var svcBtns = el('<div class="req-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"></div>');
    var svcNew = el('<button class="btn small primary">' + ic("key") + " " + esc(t("Connect the dcamp account")) + "</button>");
    var svcDel = el('<button class="btn small">' + ic("link-slash") + " " + esc(t("Disconnect")) + "</button>");
    svcBtns.appendChild(svcNew); svcBtns.appendChild(svcDel);
    svc.appendChild(svcStatus); svc.appendChild(svcBtns);
    app.appendChild(svc);
    function loadSvc() {
      api("bc_service_status").then(function (r) {
        svcStatus.innerHTML = (r.linked == 1)
          ? '<b style="color:#16723a">' + ic("check") + " " + esc(t("Connected")) + "</b> " + (r.bc_name ? esc(t("as") + " " + r.bc_name) : "")
          : '<b style="color:#9a3b2e">' + ic("triangle-exclamation") + " " + esc(t("Not connected.")) + "</b> " + esc(t("Unlinked members’ posts won’t reach Basecamp until this is connected."));
        svcDel.style.display = (r.linked == 1) ? "" : "none";
      }).catch(function () { svcStatus.textContent = ""; });
    }
    svcNew.addEventListener("click", function () {
      svcNew.disabled = true;
      api("bc_service_start", {}, "POST").then(function (r) { if (r.url) window.location.href = r.url; })
        .catch(function (e) { svcNew.disabled = false; showError(e); });
    });
    svcDel.addEventListener("click", function () {
      if (!confirm(t("Disconnect the shared dcamp Basecamp account? Unlinked members’ posts will stop mirroring to Basecamp."))) return;
      svcDel.disabled = true;
      api("bc_service_unlink", {}, "POST").then(function () { svcDel.disabled = false; loadSvc(); })
        .catch(function (e) { svcDel.disabled = false; showError(e); });
    });
    loadSvc();

    // ---- outbound sync master switch ("Sync with Basecamp?") ----
    var syncBox = el('<div class="composer flat" style="margin-top:18px"></div>');
    syncBox.appendChild(el('<h2 class="section-h" style="margin-top:0">' + ic("arrows-rotate") + " " + esc(t("Outbound sync")) + "</h2>"));
    var syncLabel = el('<label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-weight:600"></label>');
    var syncChk = el('<input type="checkbox" style="width:18px;height:18px">');
    syncLabel.appendChild(syncChk);
    syncLabel.appendChild(el("<span>" + esc(t("Sync with Basecamp?")) + "</span>"));
    syncBox.appendChild(syncLabel);
    syncBox.appendChild(el('<div class="sub" style="margin-top:8px">' + esc(t("When on, new dcamp posts, comments, chats and DMs are mirrored to Basecamp. Turn off to test posting on a local/test server without touching Basecamp.")) + "</div>"));
    app.appendChild(syncBox);
    api("bc_sync_status").then(function (r) { syncChk.checked = (r.enabled == 1); }).catch(function () {});
    syncChk.addEventListener("change", function () {
      syncChk.disabled = true;
      api("bc_sync_set", { enabled: syncChk.checked ? 1 : 0 }, "POST")
        .then(function (r) { syncChk.checked = (r.enabled == 1); syncChk.disabled = false; })
        .catch(function (e) { syncChk.checked = !syncChk.checked; syncChk.disabled = false; showError(e); });
    });

    // ---- YouTube video offload (credentials embedded in admin/dcamp-youtube.json) ----
    var yt = el('<div class="composer flat" style="margin-top:18px"></div>');
    yt.appendChild(el('<h2 class="section-h" style="margin-top:0">' + ic("video") + " " + esc(t("YouTube video offload")) + "</h2>"));
    yt.appendChild(el('<div class="sub" style="margin-bottom:10px">' + esc(t("Video attachments are uploaded to the YouTube channel as unlisted videos and the local file is removed. Uploads run largest-first and stop at the daily quota — run it again to continue.")) + "</div>"));
    var ytStatus = el('<div class="find-empty" style="text-align:left">' + esc(t("Checking…")) + "</div>");
    // backfill controls: min size + upload button (largest videos first)
    var ytRun = el('<div class="req-form" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px"></div>');
    ytRun.appendChild(el("<span>" + esc(t("Only upload videos larger than")) + "</span>"));
    var ytMin = el('<input class="input" type="number" min="0" step="1" value="0" style="width:110px" title="' + esc(t("Minimum size in KB. 0 = all. Videos are uploaded largest first.")) + '">');
    ytRun.appendChild(ytMin); ytRun.appendChild(el("<span>" + esc(t("KB")) + "</span>"));
    var ytUpload = el('<button class="btn small primary">' + ic("upload") + " " + esc(t("Upload videos to YouTube")) + "</button>");
    ytRun.appendChild(ytUpload);
    yt.appendChild(ytStatus); yt.appendChild(ytRun);
    // collapsed run log — so you can confirm the nightly (03:00 server time) job is working
    var ytLog = el('<details style="margin-top:12px"></details>');
    ytLog.appendChild(el('<summary style="cursor:pointer;font-weight:600">' + ic("clock-rotate-left") + " " + esc(t("Upload log (nightly + manual runs)")) + "</summary>"));
    var ytLogBody = el('<div style="margin-top:10px"></div>');
    ytLog.appendChild(ytLogBody);
    yt.appendChild(ytLog);
    app.appendChild(yt);
    ytUpload.addEventListener("click", function () { runSync("youtube_backfill"); });
    function loadYtLog() {
      ytLogBody.innerHTML = '<div class="sub">' + esc(t("Loading…")) + "</div>";
      api("yt_log").then(function (r) {
        var runs = r.runs || [];
        if (!runs.length) {
          ytLogBody.innerHTML = '<div class="sub">' + esc(t("No runs recorded yet. The background job runs nightly at 03:00 server time — or click “Upload videos to YouTube” above to run it now.")) + "</div>";
          return;
        }
        ytLogBody.innerHTML = "";
        runs.forEach(function (run) {
          var when = run.ran_at ? new Date(run.ran_at * 1000).toLocaleString() : "";
          var okIco = run.ok
            ? '<span style="color:#16723a">' + ic("check") + "</span>"
            : '<span style="color:#9a3b2e">' + ic("triangle-exclamation") + "</span>";
          var row = el('<div style="padding:8px 0;border-top:1px solid rgba(0,0,0,.08)"></div>');
          row.appendChild(el('<div style="font-size:12px;color:#666">' + okIco + " " + esc(when) +
            " · " + esc(run.kind === "manual" ? t("manual") : t("nightly")) + "</div>"));
          row.appendChild(el('<pre style="margin:3px 0 0;white-space:pre-wrap;font-size:12px;text-align:left">' + esc(run.summary || "") + "</pre>"));
          ytLogBody.appendChild(row);
        });
      }).catch(function () { ytLogBody.innerHTML = ""; });
    }
    loadYtLog();
    api("yt_status").then(function (r) {
      if (r.connected) {
        ytStatus.innerHTML = '<b style="color:#16723a">' + ic("check") + " " + esc(t("Connected")) + (r.channel ? " — " + esc(r.channel) : "") + "</b>";
      } else {
        ytStatus.innerHTML = '<b style="color:#9a3b2e">' + ic("triangle-exclamation") + " " + esc(t("Not configured — add credentials to admin/dcamp-youtube.json on the server.")) + "</b>";
      }
    }).catch(function () { ytStatus.textContent = ""; });

    // ---- import / sync (live streaming) ----
    var imp = el('<div class="composer flat" style="margin-top:18px"></div>');
    imp.appendChild(el('<h2 class="section-h" style="margin-top:0">' + esc(t("Import / sync from Diaspora")) + "</h2>"));
    imp.appendChild(el('<div class="sub" style="margin-bottom:10px">' + esc(t("Pull Basecamp content into dcamp. Idempotent — re-running only pulls what is new.")) + "</div>"));
    var dayRow = el('<div class="req-form" style="display:flex;align-items:center;gap:8px;margin-bottom:10px"></div>');
    dayRow.appendChild(el("<span>" + esc(t("Past")) + "</span>"));
    var dayInput = el('<input class="input" type="number" min="1" max="20000" value="7" style="width:90px">');
    dayRow.appendChild(dayInput); dayRow.appendChild(el("<span>" + esc(t("day(s)")) + "</span>"));
    imp.appendChild(dayRow);
    var btnRow = el('<div class="req-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px"></div>');
    // live progress bar + stall watchdog (shown while a sync streams)
    var prog = el('<div class="bc-prog" style="display:none;margin-top:8px">' +
      '<div style="display:flex;align-items:center;gap:10px">' +
      '<progress class="bc-bar" max="100" style="flex:1;height:14px"></progress>' +
      '<span class="bc-pct" style="font-variant-numeric:tabular-nums;min-width:7em;text-align:right;font-size:12px"></span>' +
      '</div><div class="bc-stat sub" style="margin-top:4px;font-family:monospace;font-size:12px;text-align:left"></div></div>');
    var bar = prog.querySelector(".bc-bar"), pct = prog.querySelector(".bc-pct"), stat = prog.querySelector(".bc-stat");
    var logBox = el('<pre class="find-empty" style="margin-top:6px;white-space:pre-wrap;text-align:left;max-height:50vh;overflow:auto;display:none;font-size:12px"></pre>');
    var running = false;
    [["both", t("Sync everything"), true], ["messages", t("Sync messages & comments")], ["chat", t("Sync chat room")],
     ["reactions", t("Sync reactions")], ["titles", t("Sync member titles")], ["avatars", t("Import member avatars")], ["emails", t("Recover redacted emails")],
     ["classify_langs", t("Classify content languages")], ["redownload", t("Re-download attachments")],
     ["recover_files", t("Recover missing attachments")],
     ["heic_jpegs", t("Convert HEIC photos")], ["img_sizes", t("Size images")],
     ["reset_sweeps", t("Reset sweep cursors")], ["fix_nameless", t("Fix nameless attachments")], ["yt_dead", t("Unavailable videos")], ["yt_retry_dead", t("Retry dead videos")], ["yt_orient", t("Backfill video orientation")], ["yt_orient_all", t("Recheck all video orientations")],
     ["repair_bodies", t("Repair truncated bodies")],
     ["fix_mentions", t("Correct @mentions")], ["backfill_sgids", t("Backfill mention ids")], ["relink", t("Rewrite Basecamp links")], ["relink_reset", t("Re-check all Basecamp links")],
     ["webhook", t("Enable real-time webhook")],
     ["reindex", t("Rebuild search index")]].forEach(function (j) {
      var b = el('<button class="btn small' + (j[2] ? " primary" : "") + '">' + esc(j[1]) + "</button>");
      b.addEventListener("click", function () { runSync(j[0]); });
      btnRow.appendChild(b);
    });
    imp.appendChild(btnRow); imp.appendChild(prog); imp.appendChild(logBox);
    app.appendChild(imp);

    // ---- background sync status + log ----
    // Messages & comments arrive in real time via the Basecamp webhook, but the
    // Campfire chat room can't be webhook-driven, so it's polled every 10 minutes.
    // Hourly, the server also checks the webhook is still active (Basecamp silently
    // disables it after failed deliveries -- happened 2026-09-27) and re-syncs the
    // last day of messages/comments.  The collapsed log lists only runs that
    // actually imported something (plus failures and webhook reactivations).
    var csync = el('<div class="composer flat" style="margin-top:18px"></div>');
    csync.appendChild(el('<h2 class="section-h" style="margin-top:0">' + ic("comments") + " " + esc(t("Background sync")) + "</h2>"));
    csync.appendChild(el('<div class="sub" style="margin-bottom:10px">' + esc(t("Forum messages & comments sync in real time via webhook; the chat room is polled every 10 minutes. Every hour the server checks the webhook is still active (reactivating it if Basecamp disabled it) and re-syncs the last day of messages & comments. Only runs that imported something are listed below.")) + "</div>"));
    var csHook = el('<div class="sub" style="margin-bottom:10px"></div>');
    csync.appendChild(csHook);
    var csLog = el('<details style="margin-top:4px"></details>');
    csLog.appendChild(el('<summary style="cursor:pointer;font-weight:600">' + ic("clock-rotate-left") + " " + esc(t("Sync log (imports only)")) + "</summary>"));
    var csLogBody = el('<div style="margin-top:10px"></div>');
    csLog.appendChild(csLogBody);
    csync.appendChild(csLog);
    app.appendChild(csync);
    function loadChatSyncLog() {
      csLogBody.innerHTML = '<div class="sub">' + esc(t("Loading…")) + "</div>";
      api("chat_sync_log").then(function (r) {
        var wh = r.webhook || {};
        if (wh.checked_at) {
          var good = wh.state === "active" || /^re(activated|-registered)/.test(wh.state || "");
          csHook.innerHTML = (good ? '<span style="color:#16723a">' + ic("check") + "</span>" : '<span style="color:#9a3b2e">' + ic("triangle-exclamation") + "</span>") +
            " " + esc(t("Real-time webhook:")) + " <b>" + esc(wh.state || "") + "</b> · " +
            esc(t("checked")) + " " + esc(new Date(wh.checked_at * 1000).toLocaleString());
        } else {
          csHook.textContent = t("Real-time webhook: not checked yet (the hourly check runs on the live server only).");
        }
        var runs = r.runs || [];
        if (!runs.length) {
          csLogBody.innerHTML = '<div class="sub">' + esc(t("Nothing imported by the background sync yet. A run only appears here once it actually pulls in something new.")) + "</div>";
          return;
        }
        csLogBody.innerHTML = "";
        runs.forEach(function (run) {
          var when = run.ran_at ? new Date(run.ran_at * 1000).toLocaleString() : "";
          var okIco = run.ok
            ? '<span style="color:#16723a">' + ic("check") + "</span>"
            : '<span style="color:#9a3b2e">' + ic("triangle-exclamation") + "</span>";
          var row = el('<div style="padding:8px 0;border-top:1px solid rgba(0,0,0,.08)"></div>');
          row.appendChild(el('<div style="font-size:12px;color:#666">' + okIco + " " + esc(when) +
            " · " + esc(run.kind === "manual" ? t("manual") : run.kind === "hourly" ? t("hourly message sync") :
              run.kind === "webhook" ? t("webhook check") : t("chat poll")) +
            (run.added ? " · " + esc(t("added") + " " + run.added) : "") + "</div>"));
          row.appendChild(el('<pre style="margin:3px 0 0;white-space:pre-wrap;font-size:12px;text-align:left">' + esc(run.summary || "") + "</pre>"));
          csLogBody.appendChild(row);
        });
      }).catch(function () { csLogBody.innerHTML = ""; });
    }
    loadChatSyncLog();
    function fmtDur(ms) {
      var s = Math.round(ms / 1000);
      if (s < 60) return s + "s";
      return Math.floor(s / 60) + "m " + (s % 60) + "s";
    }
    function runSync(action) {
      if (running) return;
      running = true;
      var days = parseInt(dayInput.value, 10) || 7;
      var btns = btnRow.querySelectorAll("button"); btns.forEach(function (x) { x.disabled = true; });
      logBox.style.display = "block"; logBox.textContent = "";
      prog.style.display = "block"; bar.removeAttribute("value"); pct.textContent = "";
      var startMs = Date.now(), lastMs = Date.now(), ended = false, label = "", buf = "";
      var STALL_MS = 30000;
      function appendLog(s) { logBox.textContent += s; logBox.scrollTop = logBox.scrollHeight; }
      function applyProgress(s) {
        var p = s.split("\t"), done = parseInt(p[0], 10) || 0, total = parseInt(p[1], 10) || 0;
        if (p[2]) label = p[2];
        if (total > 0) {
          var v = Math.min(100, Math.round(done * 100 / total));
          bar.max = 100; bar.value = v;
          pct.textContent = v + "% · " + done + "/" + total;
        } else {
          bar.removeAttribute("value");          // indeterminate (no up-front total)
          pct.textContent = done ? (done + "") : "";
        }
      }
      function tick() {
        if (ended) return;
        var now = Date.now(), since = now - lastMs, stalled = since > STALL_MS;
        var s = (stalled ? ic("triangle-exclamation") : ic("hourglass-half")) + " " + esc((label || t("working")) + " · " +
          ti("elapsed {elapsed} · last update {since} ago", { elapsed: fmtDur(now - startMs), since: fmtDur(since) }));
        if (stalled) s += " — " + esc(t("no progress for a while; the sync may be stalled (reload the page to abort)"));
        stat.innerHTML = s; stat.style.color = stalled ? "#9a3b2e" : "";
      }
      var timer = setInterval(tick, 1000); tick();
      function finish(ok, msg) {
        if (ended) return;
        ended = true; clearInterval(timer);
        running = false; btns.forEach(function (x) { x.disabled = false; });
        if (ok) {
          bar.max = 100; bar.value = 100; pct.textContent = "100%";
          stat.style.color = "#16723a";
          stat.innerHTML = ic("check") + " " + esc(t("finished") + " · " + t("elapsed") + " " + fmtDur(Date.now() - startMs));
        } else {
          stat.style.color = "#9a3b2e";
          stat.innerHTML = ic("xmark") + " " + esc((msg || t("connection lost")) + " · " + t("halted after") + " " + fmtDur(Date.now() - startMs));
        }
        // a manual YouTube run just recorded a log row — refresh the panel so it shows
        if (action === "youtube_backfill") { try { loadYtLog(); } catch (e) {} }
      }
      var extra = (action === "youtube_backfill" && ytMin && ytMin.value) ? "&minkb=" + encodeURIComponent(parseInt(ytMin.value, 10) || 0) : "";
      fetch(location.origin + "/support/dcamp/bc_sync?action=" + encodeURIComponent(action) + "&days=" + days + extra, { credentials: "same-origin" })
        .then(function (resp) {
          if (!resp.ok) throw new Error("HTTP " + resp.status);
          var reader = resp.body.getReader(), dec = new TextDecoder();
          (function pump() {
            return reader.read().then(function (res) {
              if (res.done) { if (buf) appendLog(buf); finish(true); return; }
              lastMs = Date.now();
              buf += dec.decode(res.value, { stream: true });
              var nl;
              while ((nl = buf.indexOf("\n")) >= 0) {
                var line = buf.slice(0, nl); buf = buf.slice(nl + 1);
                if (line.charCodeAt(0) === 1) applyProgress(line.slice(1));   // \x01 progress marker
                else appendLog(line + "\n");
              }
              tick();
              return pump();
            });
          })();
        })
        .catch(function (e) { finish(false, e.message || t("Failed")); });
    }

    // ---- database schema (native view) ----
    var dbCard = el('<div class="proj-card" style="margin-top:18px"><div class="swatch" style="background:#1c1c1c">' + ic("box-archive") + '</div>' +
      "<h3>" + esc(t("Database / schema")) + "</h3><p>" + esc(t("Check and repair the dcamp_ schema (tables, indexes, foreign keys, triggers).")) + '</p><div class="meta"></div></div>');
    dbCard.addEventListener("click", function () { go("/adminland/database"); });
    app.appendChild(dbCard);
    api("schema_status").then(function (s) { dbCard.querySelector(".meta").textContent = s.clean ? t("Up to date") : t("Drift detected"); }).catch(function () {});
  }

  // VIEW: Adminland > Settings — turn optional site-wide features on/off.
  function viewSettingsAdmin() {
    if (!IS_ADMIN) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Settings") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("gear") + " " + esc(t("Settings")) + '</h1><div class="sub">' +
      esc(t("Turn optional features on or off for everyone. These are hidden by default.")) + "</div></div></div>"));
    var box = el('<div class="composer flat"></div>');
    box.appendChild(el('<div class="find-empty">' + esc(t("Loading…")) + "</div>"));
    app.appendChild(box);
    function row(checked, label, blurb) {
      var r = el('<label class="set-toggle" style="display:flex;gap:10px;align-items:flex-start;margin:10px 0;cursor:pointer"></label>');
      var cb = el('<input type="checkbox" style="margin-top:3px">');
      cb.checked = !!checked;
      r.appendChild(cb);
      r.appendChild(el('<div><div style="font-weight:bold">' + esc(label) + '</div><div class="sub">' + esc(blurb) + "</div></div>"));
      r._cb = cb;
      return r;
    }
    api("app_settings_get").then(function (s) {
      clear(box);
      var rRegions = row(s.show_regions == 1, t("Regional forums"),
        t("Members can join forums for their city, country and region, and discover them via “Find regional forums”."));
      var rRoasters = row(s.show_roasters == 1, t("Roaster forums"),
        t("Members can join forums for the roasters they buy from, and discover them via “Find roaster forums”."));
      var rTriage = row(s.auto_triage == 1, t("Auto-move problem posts"),
        t("When a new post reads like a problem or troubleshooting request, move it to the Problems forum automatically and notify the author."));
      // Optional Adminland tools — off hides the card AND makes the page itself
      // refuse to open, so a bookmark can't walk back into a switched-off tool.
      var rPending = row(s.show_pending == 1, t("Pending forums"),
        t("The Adminland tool for approving member-requested regions and roasters. Only useful while regional or roaster forums are switched on."));
      var rViz = row(s.show_visualizer == 1, t("Visualizer"),
        t("The Adminland tool that mirrors visualizer.coffee shots locally and harvests beans from them."));
      var rComposer = row(s.show_composer_test == 1, t("Composer test"),
        t("A throwaway sandbox for writing and previewing a post without sending anything to Basecamp or anyone."));
      box.appendChild(rRegions);
      box.appendChild(rRoasters);
      box.appendChild(rTriage);
      box.appendChild(rPending);
      box.appendChild(rViz);
      box.appendChild(rComposer);
      var save = el('<button class="btn primary small" style="margin-top:12px">' + esc(t("Save")) + "</button>");
      save.addEventListener("click", function () {
        save.disabled = true;
        api("app_settings_save", { show_regions: rRegions._cb.checked ? 1 : 0, show_roasters: rRoasters._cb.checked ? 1 : 0,
                                   auto_triage: rTriage._cb.checked ? 1 : 0, show_pending: rPending._cb.checked ? 1 : 0,
                                   show_visualizer: rViz._cb.checked ? 1 : 0, show_composer_test: rComposer._cb.checked ? 1 : 0 }, "POST")
          .then(function (r) {
            SHOW_REGIONS = (r.show_regions == 1); SHOW_ROASTERS = (r.show_roasters == 1);
            SHOW_PENDING = (r.show_pending == 1); SHOW_VISUALIZER = (r.show_visualizer == 1);
            SHOW_COMPOSER_TEST = (r.show_composer_test == 1);
            save.disabled = false; toast(t("Saved"));
          }).catch(function (e) { save.disabled = false; toast(e.message || t("Failed")); });
      });
      box.appendChild(save);
    }).catch(showError);
  }

  // ---------------------------------------------------------------------------
  // AI PROVIDER HEALTH ALERT
  //
  // A dead provider is invisible in normal use: dcamp_tr_finish falls back to the
  // SOURCE text when a call fails, so an untranslated post renders as plain English
  // with no badge -- indistinguishable from text that needed no translation.  On
  // 2026-08-25 the DeepSeek account ran out of credit and every call returned
  // HTTP 402 "Insufficient Balance" for 31,755 consecutive calls, and nothing in the
  // interface said so.  This turns that into something an admin cannot miss.
  //
  // Returns null when healthy, else {kind,title,detail} -- kind drives the wording,
  // because only some of these are fixable by the admin (billing IS, throttling is
  // not).  A provider is "unhealthy" only when the newest error is NEWER than the
  // newest success AND recent: a stale error from hours ago must not raise an alarm.
  function aiHealthAlert(h) {
    if (!h || h.ok === false) return null;
    var lastErr = h.last_err || 0, lastOk = h.last_ok || 0;
    if (!lastErr || lastErr <= lastOk) return null;          // last call succeeded
    if (h.last_err_ago == null || h.last_err_ago > 3600) return null;  // stale
    var m = String(h.last_err_msg || "");
    if (/insufficient balance|\b402\b/i.test(m)) {
      return { kind: "billing",
               title: t("The AI account has run out of credit — nothing is being translated"),
               detail: t("Every request is being refused with “Insufficient Balance”. Top up the account with this provider, or switch to another provider below. Translations resume by themselves once the account has credit — nothing is lost, untranslated posts stay queued and retry.") };
    }
    if (/\b(429|503)\b|too many requests|throttl|ServiceUnavailable|capacity/i.test(m)) {
      return { kind: "throttled",
               title: t("The AI provider is throttling us — translation has slowed or stopped"),
               detail: t("The provider is refusing requests because of its own capacity limits. This usually clears by itself; if it does not, switch to another provider below.") };
    }
    if (/cancelled|timed? ?out/i.test(m)) {
      return { kind: "timeout",
               title: t("AI requests are timing out — translation is stalled"),
               detail: t("Requests are being sent but never complete. If this persists, switch to another provider below.") };
    }
    return { kind: "error",
             title: t("The AI provider is failing — translation is stalled"),
             detail: t("The most recent request failed. If this persists, switch to another provider below.") };
  }
  // Big unmissable box.  Red for billing (an admin must act), amber otherwise.
  function aiHealthBanner(a, h) {
    var red = (a.kind === "billing");
    var bg = red ? "#fdeaea" : "#fffaf0", bd = red ? "#f2b8b8" : "#f0e2bf", fg = red ? "#b71c1c" : "#8a6d00";
    var b = el('<div style="background:' + bg + ';border:2px solid ' + bd + ';border-radius:10px;padding:18px 20px;margin:0 0 18px">' +
      '<div style="font-size:19px;font-weight:700;color:' + fg + '">' + ic("triangle-exclamation") + "&nbsp; " + esc(a.title) + "</div>" +
      '<p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:#444">' + esc(a.detail) + "</p></div>");
    if (h && h.last_err_msg) {
      var d = el('<details style="margin-top:10px"><summary style="cursor:pointer;color:#888;font-size:13px">' +
        esc(t("technical details")) + "</summary></details>");
      d.appendChild(el('<pre style="white-space:pre-wrap;color:#666;font-size:12px;margin:6px 0 0">' +
        esc(h.last_err_msg) + "</pre>"));
      b.appendChild(d);
    }
    return b;
  }

  // VIEW: Adminland > AI Providers — pick the AI provider (DeepSeek / Qwen) that
  // powers summaries, translation, moderation and Derek. One radio per provider,
  // showing its model/host and whether an API key is configured; a keyless
  // provider can't be selected (the server rejects it too).
  function viewAiProvidersAdmin() {
    if (!IS_ADMIN) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("AI Providers") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("robot") + " " + esc(t("AI Providers")) + '</h1><div class="sub">' +
      esc(t("Choose the AI provider used everywhere — summaries, translation, moderation and Ask Derek. The switch takes effect immediately.")) + "</div></div></div>"));
    // health first, so a dead provider is the FIRST thing on the page rather than a
    // detail below the radio list the admin came here to read.
    api("ai_health").then(function (h) {
      var a = aiHealthAlert(h);
      if (a) app.insertBefore(aiHealthBanner(a, h), app.querySelector(".composer.flat"));
    }).catch(function () {});
    var box = el('<div class="composer flat"></div>');
    box.appendChild(el('<div class="find-empty">' + esc(t("Loading…")) + "</div>"));
    app.appendChild(box);
    api("ai_provider_get").then(function (s) {
      clear(box);
      var chosen = s.provider;
      var rows = [];
      (s.providers || []).forEach(function (p) {
        var row = el('<label class="aip-row"><input type="radio" name="aiprov"></label>');
        var rb = row.querySelector("input");
        rb.value = p.name;
        rb.checked = (p.name === chosen);
        rb.disabled = !p.key_present;
        var keyTag = p.key_present
          ? '<span class="aip-key ok">' + ic("circle-check") + " " + esc(t("API key configured")) + "</span>"
          : '<span class="aip-key bad">' + ic("triangle-exclamation") + " " + esc(t("No API key — add its key file on the server first")) + "</span>";
        row.appendChild(el('<div class="aip-body"><div class="aip-name">' + esc(p.label) + "</div>" +
          '<div class="sub aip-meta"><code>' + esc(p.model) + "</code> · " + esc(p.host) + "</div>" + keyTag + "</div>"));
        rb.addEventListener("change", function () { if (rb.checked) chosen = p.name; });
        rows.push(row);
        box.appendChild(row);
      });
      var save = el('<button class="btn primary small" style="margin-top:14px">' + esc(t("Save")) + "</button>");
      var note = el('<span class="aip-note sub" style="margin-left:10px"></span>');
      save.addEventListener("click", function () {
        save.disabled = true; note.textContent = "";
        api("ai_provider_set", { provider: chosen }, "POST").then(function (r) {
          save.disabled = false;
          note.textContent = t("Saved — now using") + " " + ((r.providers || []).filter(function (p) { return p.name === r.provider; })[0] || {}).label;
          toast(t("Saved"));
        }).catch(function (e) { save.disabled = false; toast(e.message || t("Failed")); });
      });
      box.appendChild(el('<hr class="set-sep">'));
      var actions = el('<div></div>'); actions.appendChild(save); actions.appendChild(note);
      box.appendChild(actions);
    }).catch(showError);
  }

  // VIEW: Adminland > Moderators — content the AI abuse filter held for review.
  // Toggle the filter on/off; for each held item read it, Approve (release it and
  // fire the notifications / Basecamp mirror it skipped while hidden), Delete, DM
  // the author, or open it in context.  Held content stays visible to its own
  // author the whole time (shadow) — only everyone else can't see it.
  function viewModerationAdmin() {
    if (!IS_DADMIN) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Moderation") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("gavel") + " " + esc(t("Moderation")) + '</h1><div class="sub">' +
      esc(t("Every new message, comment and chat post is screened by AI. Anything that reads as very angry or abusive is held here — hidden from everyone except the person who wrote it — until you approve or delete it.")) + "</div></div></div>"));

    var togBox = el('<div class="composer flat" style="margin-bottom:14px"></div>');
    app.appendChild(togBox);
    // People under individual moderation — every post they make is held, regardless
    // of the AI filter above.  Managed from each person's card ("Moderate this
    // person"); here an admin sees the list and can remove someone.
    var peopleBox = el('<div class="composer flat" style="margin-bottom:14px"></div>');
    app.appendChild(peopleBox);
    // Reported members — abuse reports filed by members via "Report this person".
    var reportsBox = el('<div class="composer flat" style="margin-bottom:14px"></div>');
    app.appendChild(reportsBox);
    // Banned members — can read, can't post.  Banned from each person's card.
    var bansBox = el('<div class="composer flat" style="margin-bottom:14px"></div>');
    app.appendChild(bansBox);
    var list = el("<div></div>");
    app.appendChild(list);

    function typeLabel(ty) {
      return ty === "message" ? t("Message") : ty === "comment" ? t("Comment") : t("Chat");
    }

    function render(d) {
      clear(togBox);
      if (!IS_ADMIN) {   // the site-wide AI filter switch is a Decent-admin setting
        togBox.appendChild(el('<div><div style="font-weight:bold">' + esc(t("AI abuse filter")) + '</div><div class="sub">' +
          esc(d.enabled == 1 ? t("On: new posts are screened and abusive ones are held here for review.") : t("Off.")) + "</div></div>"));
      } else {
      var tr = el('<label class="set-toggle" style="display:flex;gap:10px;align-items:center;cursor:pointer"></label>');
      var cb = el('<input type="checkbox">'); cb.checked = (d.enabled == 1);
      tr.appendChild(cb);
      tr.appendChild(el('<div><div style="font-weight:bold">' + esc(t("AI abuse filter")) + '</div><div class="sub">' +
        esc(t("When on, new posts are screened and abusive ones are held here for review.")) + "</div></div>"));
      cb.addEventListener("change", function () {
        cb.disabled = true;
        api("mod_enable", { on: cb.checked ? 1 : 0 }, "POST")
          .then(function () { cb.disabled = false; toast(t("Saved")); })
          .catch(function (e) { cb.disabled = false; cb.checked = !cb.checked; toast(e.message || t("Failed")); });
      });
      togBox.appendChild(tr);
      }

      clear(list);
      var items = d.items || [];
      if (!items.length) {
        list.appendChild(el('<div class="find-empty">' + esc(t("Nothing is being held right now.")) + "</div>"));
        return;
      }
      list.appendChild(el('<div class="sub" style="margin:4px 2px 10px">' + esc(tn("{n} held for review", items.length)) + "</div>"));
      items.forEach(function (it) { list.appendChild(card(it)); });
    }

    function card(it) {
      var c = el('<div class="composer flat" style="margin-bottom:12px"></div>');
      var who = it.author || {};
      var head = el('<div style="display:flex;gap:10px;align-items:center;margin-bottom:8px"></div>');
      head.appendChild(el(avatar(who)));
      head.appendChild(el('<div style="flex:1;min-width:0"><div style="font-weight:bold">' + esc(who.name || t("Unknown")) +
        '</div><div class="sub">' + esc(typeLabel(it.type)) + " · " + esc(ago(it.created_at)) + "</div></div>"));
      c.appendChild(head);
      if (it.reason) {
        c.appendChild(el('<div class="sub" style="margin:0 0 8px"><b>' + esc(t("AI reason")) + ":</b> " + esc(it.reason) + "</div>"));
      }
      c.appendChild(el('<div style="white-space:pre-wrap;background:#151515;border-radius:8px;padding:10px;margin-bottom:10px">' +
        esc(it.excerpt || "") + "</div>"));

      var actions = el('<div style="display:flex;gap:8px;flex-wrap:wrap"></div>');
      var approve = el('<button class="btn primary small">' + ic("check") + " " + esc(t("Approve")) + "</button>");
      approve.addEventListener("click", function () {
        approve.disabled = true;
        api("mod_approve", { id: it.id }, "POST")
          .then(function () { toast(t("Approved")); c.remove(); })
          .catch(function (e) { approve.disabled = false; toast(e.message || t("Failed")); });
      });
      var del = el('<button class="btn small">' + ic("trash-can") + " " + esc(t("Delete")) + "</button>");
      del.addEventListener("click", function () {
        if (!confirm(t("Delete this content permanently for everyone?"))) return;
        del.disabled = true;
        api("mod_delete", { id: it.id }, "POST")
          .then(function () { toast(t("Deleted")); c.remove(); })
          .catch(function (e) { del.disabled = false; toast(e.message || t("Failed")); });
      });
      var dm = el('<button class="btn small">' + ic("envelope") + " " + esc(t("Message author")) + "</button>");
      dm.addEventListener("click", function () {
        if (!who.id) return;
        dm.disabled = true;
        api("dm_direct", { person: who.id }, "POST")
          .then(function (r) { go("/pings/" + r.id); })
          .catch(function (e) { dm.disabled = false; showError(e); });
      });
      actions.appendChild(approve);
      actions.appendChild(del);
      actions.appendChild(dm);
      if (it.route) {
        actions.appendChild(el('<a class="btn small" href="' + esc(it.route) + '">' + ic("link") + " " + esc(t("Open in context")) + "</a>"));
      }
      c.appendChild(actions);
      return c;
    }

    // People under individual moderation: header, hint, and one removable row each.
    function renderPeople(people) {
      clear(peopleBox);
      peopleBox.appendChild(el('<div style="font-weight:bold;margin-bottom:2px">' + ic("user-lock") + " " + esc(t("People under moderation")) + "</div>"));
      peopleBox.appendChild(el('<div class="sub" style="margin-bottom:10px">' +
        esc(t("While someone is on this list, every message, comment and chat post they make is held here for review. Add people from their profile card (“Moderate this person”).")) + "</div>"));
      if (!people.length) {
        peopleBox.appendChild(el('<div class="sub">' + esc(t("No one is under individual moderation.")) + "</div>"));
        return;
      }
      people.forEach(function (p) {
        var row = el('<div class="mod-person-row">' + avatar(p, "") +
          '<span class="mod-person-name">' + esc(p.name || "—") + "</span>" +
          '<span class="sub mod-person-since">' + esc(p.since ? (t("since") + " " + ago(p.since)) : "") + "</span></div>");
        var rm = el('<button class="btn subtle small mod-person-rm" title="' + esc(t("Un-moderate")) + '">' + ic("minus") + " " + esc(t("Remove")) + "</button>");
        rm.addEventListener("click", function () {
          rm.disabled = true;
          api("person_unmoderate", { id: p.id }, "POST").then(function () {
            row.remove();
            if (!peopleBox.querySelector(".mod-person-row")) renderPeople([]);
            toast(t("No longer moderated."));
          }).catch(function (e) { rm.disabled = false; showError(e); });
        });
        row.appendChild(rm);
        peopleBox.appendChild(row);
      });
    }
    peopleBox.appendChild(el('<div class="sub">' + esc(t("Loading…")) + "</div>"));
    api("mod_people").then(function (d) { renderPeople((d && d.people) || []); }).catch(showError);

    // Reported members: one card per open abuse report — who reported whom, the
    // reason, the page they were on, and the time.  "Remove" resolves the report
    // and (unless the person has another open report) lifts their auto-moderation.
    function renderReports(reports) {
      clear(reportsBox);
      reportsBox.appendChild(el('<div style="font-weight:bold;margin-bottom:2px">' + ic("flag") + " " + esc(t("Reported members")) + "</div>"));
      reportsBox.appendChild(el('<div class="sub" style="margin-bottom:10px">' +
        esc(t("Members flagged as abusive or inappropriate by other people. A reported person is automatically put under moderation. Read each report, then Remove it once you have handled it.")) + "</div>"));
      if (!reports.length) {
        reportsBox.appendChild(el('<div class="sub">' + esc(t("No open reports.")) + "</div>"));
        return;
      }
      reports.forEach(function (r) {
        var who = r.person || {};
        var by = r.reporter || {};
        var row = el('<div class="rep-row"></div>');
        row.appendChild(el('<div class="rep-head">' + avatar(who, "") +
          '<span class="rep-name">' + esc(who.name || "—") + "</span>" +
          '<span class="sub rep-when">' + esc(ago(r.created_at)) + "</span></div>"));
        row.appendChild(el('<div class="sub rep-by">' + esc(t("Reported by")) + " " + esc(by.name || t("Unknown")) + "</div>"));
        row.appendChild(el('<div class="rep-reason">' + esc(r.reason || "") + "</div>"));
        if (r.url) row.appendChild(el('<div class="sub rep-url">' + ic("link") + ' <a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.url) + "</a></div>"));
        var acts = el('<div class="rep-acts"></div>');
        var view = el('<button class="btn subtle small">' + ic("user") + " " + esc(t("View profile")) + "</button>");
        view.addEventListener("click", function (e) { if (who.id) showPersonCardById(who.id, e.currentTarget); });
        var rm = el('<button class="btn subtle small rep-rm">' + ic("check") + " " + esc(t("Remove")) + "</button>");
        rm.addEventListener("click", function () {
          rm.disabled = true;
          api("report_remove", { id: r.id }, "POST").then(function () {
            row.remove();
            if (!reportsBox.querySelector(".rep-row")) renderReports([]);
            toast(t("Report removed."));
          }).catch(function (e) { rm.disabled = false; showError(e); });
        });
        acts.appendChild(view);
        acts.appendChild(rm);
        row.appendChild(acts);
        reportsBox.appendChild(row);
      });
    }
    reportsBox.appendChild(el('<div class="sub">' + esc(t("Loading…")) + "</div>"));
    api("reports").then(function (d) { renderReports((d && d.reports) || []); }).catch(showError);

    function renderBans(people) {
      clear(bansBox);
      bansBox.appendChild(el('<div style="font-weight:bold;margin-bottom:2px">' + ic("ban") + " " + esc(t("Banned members")) + "</div>"));
      bansBox.appendChild(el('<div class="sub" style="margin-bottom:10px">' +
        esc(t("Banned members can still read dcamp, but can't post, comment, chat or send messages. Ban someone from their profile card.")) + "</div>"));
      if (!people.length) { bansBox.appendChild(el('<div class="sub">' + esc(t("No one is banned.")) + "</div>")); return; }
      people.forEach(function (p) {
        var by = p.banned_by || {};
        var row = el('<div class="rep-row"></div>');
        row.appendChild(el('<div class="rep-head">' + avatar(p, "") + '<span class="rep-name">' + esc(p.name || "—") + "</span>" +
          '<span class="sub rep-when">' + esc(p.since ? ago(p.since) : "") + "</span></div>"));
        row.appendChild(el('<div class="sub rep-by">' + esc(t("Banned by")) + " " + esc(by.name || t("Unknown")) + "</div>"));
        row.appendChild(el('<div class="rep-reason">' + esc(p.reason || "") + "</div>"));
        var acts = el('<div class="rep-acts"></div>');
        var view = el('<button class="btn subtle small">' + ic("user") + " " + esc(t("View profile")) + "</button>");
        view.addEventListener("click", function (e) { showPersonCardById(p.id, e.currentTarget); });
        var lift = el('<button class="btn subtle small">' + ic("check") + " " + esc(t("Lift ban")) + "</button>");
        lift.addEventListener("click", function () {
          if (!confirm(ti("Lift the ban on {name}?", { name: p.name || "" }))) return;
          lift.disabled = true;
          api("person_unban", { id: p.id }, "POST").then(function () {
            row.remove();
            if (!bansBox.querySelector(".rep-row")) renderBans([]);
            toast(t("Ban lifted."));
          }).catch(function (e) { lift.disabled = false; showError(e); });
        });
        acts.appendChild(view); acts.appendChild(lift);
        row.appendChild(acts);
        bansBox.appendChild(row);
      });
    }
    bansBox.appendChild(el('<div class="sub">' + esc(t("Loading…")) + "</div>"));
    api("bans").then(function (d) { renderBans((d && d.people) || []); }).catch(showError);

    list.appendChild(el('<div class="find-empty">' + esc(t("Loading…")) + "</div>"));
    api("mod_queue").then(render).catch(showError);
  }

  // VIEW: Adminland > Visualizer — administer the visualizer.coffee local cache:
  // backfill (chunked), resync, rebuild the bean catalog, and see progress.
  function viewVizAdmin() {
    if (!IS_ADMIN || !SHOW_VISUALIZER) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Visualizer") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("chart-line") + " " + esc(t("Visualizer")) + '</h1><div class="sub">' +
      esc(t("Mirror visualizer.coffee shots into a local cache so we only ever fetch each shot once, then harvest beans from it.")) + "</div></div></div>"));
    var box = el('<div class="composer flat"></div>');
    var stats = el('<div class="viz-stats"></div>');
    var controls = el('<div class="req-form" style="margin-top:12px"></div>');
    var logBox = el('<div class="find-empty" style="margin-top:10px"></div>');
    box.appendChild(stats); box.appendChild(controls); box.appendChild(logBox);
    app.appendChild(box);
    var pollT = null;
    function onViz() { return /\/adminland\/visualizer/.test(CUR_TOKEN); }
    function stat(label, val) { return '<div class="viz-stat"><div class="vl">' + esc(label) + '</div><div class="vv">' + esc(String(val)) + "</div></div>"; }
    function actBtn(label, action, primary) {
      var b = el('<button class="btn small' + (primary ? " primary" : "") + '">' + esc(label) + "</button>");
      b.addEventListener("click", function () {
        b.disabled = true; toast(t("Working…"));
        api(action, {}, "POST").then(function (r) {
          b.disabled = false;
          if (r.added != null) {
            var extra = (r.unmatched != null) ? (" (" + r.unmatched + " " + t("unmatched") + ")") : "";
            toast(t("Added") + ": " + r.added + extra);
          } else if (r.fetched != null) { toast(t("Fetched") + ": " + r.fetched); }
          else { toast(t("Done")); }
          load();
        }).catch(function (e) { b.disabled = false; toast(e.message || t("Failed")); });
      });
      return b;
    }
    function render(s) {
      var pct = s.backfill_done ? "100%" : (s.cursor_page ? Math.min(99, Math.round(s.cursor_page / 2665 * 100)) + "%" : "0%");
      var backfill = s.backfill_done ? t("complete")
        : s.backfill_active ? (t("running") + " · ~" + pct + " (page " + s.cursor_page + ")")
        : (s.cursor_page ? (t("paused") + " · page " + s.cursor_page) : t("not started"));
      var auto = s.live ? (s.scheduled ? t("on — weekly (live server)") : t("arming…")) : t("manual only (dev server)");
      stats.innerHTML =
        stat(t("Shots cached"), (s.shots_cached || 0).toLocaleString()) +
        stat(t("Distinct beans seen"), s.distinct_beans || 0) +
        stat(t("Beans in catalog"), s.beans_total || 0) +
        stat(t("Backfill"), backfill) +
        stat(t("Auto resync"), auto) +
        stat(t("Last resync"), s.last_resync_at ? ago(s.last_resync_at) : t("never")) +
        stat(t("Table size"), (s.table_mb || 0).toLocaleString() + " MB");
      logBox.textContent = s.log || "";
      clear(controls);
      if (s.backfill_active) controls.appendChild(actBtn(t("Pause backfill"), "viz_backfill_pause"));
      else controls.appendChild(actBtn(s.backfill_done ? t("Re-scan from start") : (s.cursor_page ? t("Resume backfill") : t("Start backfill")), "viz_backfill_start", !s.backfill_done));
      controls.appendChild(actBtn(t("Resync now"), "viz_resync"));
      controls.appendChild(actBtn(t("Rebuild bean catalog"), "viz_rebuild"));
      if (s.slim_needed) controls.appendChild(actBtn(t("Slim down cache (drop unused columns)"), "viz_slim"));
    }
    function load() {
      if (!onViz()) return;
      api("viz_status").then(function (s) {
        if (!onViz()) return;
        render(s);
        if (pollT) { clearTimeout(pollT); pollT = null; }
        if (s.backfill_active || s.busy) pollT = setTimeout(load, 8000);   // live progress while crawling / slimming
      }).catch(showError);
    }
    load();
  }

  // VIEW: Adminland > Database — check the dcamp_ tables against schema.sql and
  // create (if missing) or repair (drift) them.  Only dcamp_ tables are touched.
  function viewDatabase() {
    if (!IS_ADMIN) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Database") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("box-archive") + " " + esc(t("Database")) + '</h1><div class="sub">' +
      esc(t("Check the dcamp_ tables against schema.sql and create or repair them. Only dcamp_ tables are ever read or modified — no other table in the database is touched.")) + "</div></div></div>"));
    var box = el('<div class="composer flat"></div>');
    var banner = el('<div style="margin-bottom:12px"></div>');
    var controls = el('<div class="req-form" style="margin:4px 0 14px;display:flex;gap:8px;flex-wrap:wrap"></div>');
    var tableWrap = el("<div></div>");
    var logBox = el('<div class="find-empty" style="margin-top:12px;white-space:pre-wrap;font-family:monospace;font-size:12px;text-align:left;display:none"></div>');
    box.appendChild(banner); box.appendChild(controls); box.appendChild(tableWrap); box.appendChild(logBox);
    app.appendChild(box);
    function onDb() { return /\/adminland\/database/.test(CUR_TOKEN); }
    function mkBtn(label, primary, fn) {
      var b = el('<button class="btn small' + (primary ? " primary" : "") + '">' + esc(label) + "</button>");
      b.addEventListener("click", fn); return b;
    }
    function runAction(action, confirmMsg) {
      if (!window.confirm(confirmMsg)) return;
      toast(t("Working…"));
      api(action, {}, "POST").then(function (r) {
        var lines = (r.log || []).map(function (e) { return e.status + "  " + e.sql + (e.error ? "\n      -> " + e.error : ""); });
        logBox.style.display = "block";
        logBox.textContent = t("Applied") + ": " + r.applied + " · " + t("failed") + ": " + r.failed + "\n\n" + lines.join("\n");
        toast(t("Applied") + ": " + r.applied + (r.failed ? " · " + t("failed") + ": " + r.failed : ""));
        load();
      }).catch(function (e) { toast(e.message || t("Failed")); });
    }
    function render(s) {
      if (s.clean) {
        banner.innerHTML = '<div style="font-weight:bold;color:#16723a;background:#eafaef;border:1px solid #bfe6cb;padding:12px 16px;border-radius:8px">&#10003; ' +
          esc(t("Schema is up to date — every dcamp_ table, index, foreign key and trigger is present.")) + "</div>";
      } else {
        var bits = [];
        if (s.any_missing_table) bits.push(t("missing tables"));
        if (s.update_count) bits.push(s.update_count + " " + t("column/index/foreign-key fixes"));
        if (s.trig_count) bits.push(s.trig_count + " " + t("triggers"));
        banner.innerHTML = '<div style="font-weight:bold;color:#9a3b2e;background:#fdece9;border:1px solid #f0c2bb;padding:12px 16px;border-radius:8px">&#9888; ' +
          esc(t("Schema drift detected") + ": " + bits.join(", ")) + "</div>";
      }
      clear(controls);
      if (s.any_missing_table) {
        controls.appendChild(mkBtn(t("Create schema"), true, function () {
          runAction("schema_create", t("Create the missing dcamp_ tables (with all indexes, foreign keys and triggers)? Only dcamp_ tables are affected."));
        }));
      }
      if (!s.clean) {
        controls.appendChild(mkBtn(t("Update schema"), !s.any_missing_table, function () {
          runAction("schema_update", t("Apply all schema fixes (missing columns, indexes, foreign keys and triggers) to the dcamp_ tables? Only dcamp_ tables are affected."));
        }));
      }
      controls.appendChild(mkBtn(t("Re-check"), false, load));
      var rows = (s.detail || []).map(function (d) {
        var color = d.status === "OK" ? "#16723a" : "#9a3b2e";
        return '<tr style="border-bottom:1px solid #eee"><td style="padding:4px 10px 4px 0"><tt>' + esc(d.object) +
          '</tt></td><td style="font-weight:bold;color:' + color + ';padding:4px 10px 4px 0">' + esc(d.status) +
          '</td><td style="padding:4px 0">' + esc(d.note) + "</td></tr>";
      }).join("");
      tableWrap.innerHTML = '<table style="border-collapse:collapse;width:100%;text-align:left"><tr style="border-bottom:2px solid #ccc">' +
        "<th>" + esc(t("Object")) + "</th><th>" + esc(t("Status")) + "</th><th>" + esc(t("Detail")) + "</th></tr>" + rows + "</table>";
    }
    function load() {
      if (!onDb()) return;
      api("schema_status").then(function (s) { if (onDb()) render(s); }).catch(showError);
    }
    load();
  }

  // VIEW: Adminland > Pending forums — approve/reject member-requested and
  // machine-seeded regions & roasters; plus the two roaster-catalog seed tools.
  function viewPendingForums() {
    if (!IS_DADMIN || !SHOW_PENDING) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Pending forums") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("location-dot") + " " + esc(t("Pending forums")) + '</h1><div class="sub">' + esc(t("Approve member-requested regions and roasters")) + "</div></div></div>"));

    // roaster-catalog seed tools (feeds 1 & 2 → the same pending queue)
    var tools = el('<div class="composer flat"></div>');
    var mineBtn = el('<button class="btn small">' + ic("screwdriver-wrench") + " " + esc(t("Mine the archive for roasters")) + "</button>");
    mineBtn.addEventListener("click", function () {
      mineBtn.disabled = true; toast(t("Scanning the archive…"));
      api("roaster_mine_archive", {}, "POST").then(function (r) { mineBtn.disabled = false; toast(t("Added") + ": " + (r.added || 0)); load(); })
        .catch(function (e) { mineBtn.disabled = false; toast(e.message || t("Failed")); });
    });
    var seedCity = el('<input class="input" placeholder="' + esc(t("City")) + '" style="max-width:160px">');
    var seedCC = el('<input class="input" maxlength="2" placeholder="FR" style="max-width:70px;text-transform:uppercase">');
    var seedBtn = el('<button class="btn small">' + ic("magnifying-glass") + " " + esc(t("Find roasters in a city")) + "</button>");
    seedBtn.addEventListener("click", function () {
      if (!seedCity.value.trim()) { seedCity.focus(); return; }
      seedBtn.disabled = true; toast(t("Asking…"));
      api("roaster_seed_city", { city: seedCity.value.trim(), country: seedCC.value.trim() }, "POST").then(function (r) {
        seedBtn.disabled = false; toast(t("Added") + ": " + (r.added || 0)); load();
      }).catch(function (e) { seedBtn.disabled = false; toast(e.message || t("Failed")); });
    });
    var trow = el('<div class="req-form"></div>');
    trow.appendChild(mineBtn); trow.appendChild(seedCity); trow.appendChild(seedCC); trow.appendChild(seedBtn);
    tools.appendChild(trow);
    if (IS_ADMIN) app.appendChild(tools);

    var listWrap = el("<div></div>");
    app.appendChild(listWrap);
    function group(title, items, kind) {
      if (!items.length) return;
      listWrap.appendChild(el('<h2 class="section-h">' + esc(title) + "</h2>"));
      items.forEach(function (it) {
        var sub = kind === "region"
          ? [it.scope, it.country_code].filter(Boolean).join(" · ")
          : [it.home_city, it.home_country, it.website].filter(Boolean).join(" · ");
        var row = el('<div class="pending-row"></div>');
        row.appendChild(el('<div class="pend-main"><div class="pend-name">' + esc(it.name) + '</div><div class="pend-sub">' + esc(sub) + "</div></div>"));
        if (it.source) row.appendChild(el('<span class="pend-src">' + esc(it.source) + "</span>"));
        var ok = el('<button class="btn primary small">' + esc(t("Approve")) + "</button>");
        var no = el('<button class="btn subtle small">' + esc(t("Reject")) + "</button>");
        ok.addEventListener("click", function () { ok.disabled = true; api(kind + "_approve", { id: it.id }, "POST").then(function () { toast(t("Approved")); load(); }).catch(function (e) { ok.disabled = false; toast(e.message); }); });
        no.addEventListener("click", function () { no.disabled = true; api(kind + "_reject", { id: it.id }, "POST").then(function () { toast(t("Rejected")); load(); }).catch(function (e) { no.disabled = false; toast(e.message); }); });
        row.appendChild(ok); row.appendChild(no);
        listWrap.appendChild(row);
      });
    }
    function load() {
      api("pending_forums").then(function (d) {
        clear(listWrap);
        group(t("Regions"), d.regions, "region");
        group(t("Roasters"), d.roasters, "roaster");
        if (!d.regions.length && !d.roasters.length) listWrap.appendChild(el('<div class="find-empty">' + esc(t("Nothing waiting for approval.")) + "</div>"));
      }).catch(showError);
    }
    load();
  }

  // ---- shared field builders for the catalog editors (regions/roasters/beans) ----
  function mkInput(val, ph, w) { var i = el('<input class="input">'); i.value = (val == null ? "" : val); if (ph) i.placeholder = ph; if (w) i.style.maxWidth = w + "px"; return i; }
  function mkSelect(val, opts) { var s = el('<select class="select"></select>'); opts.forEach(function (o) { var op = document.createElement("option"); op.value = o; op.textContent = o; if (String(o) === String(val)) op.selected = true; s.appendChild(op); }); return s; }
  function mkField(label, input) { var w = el('<label class="cat-fld"><span>' + esc(label) + "</span></label>"); w.appendChild(input); return w; }
  function mkCheck(label, on) { var w = el('<label class="cat-check"><input type="checkbox"> ' + esc(label) + "</label>"); w.querySelector("input").checked = !!on; return w; }
  function mkArea(val) { var a = el('<textarea class="input" rows="2"></textarea>'); a.value = (val == null ? "" : val); return a; }
  function forumMeta(r) { return r.project_id ? '<span class="cat-meta">' + esc(t("Forum")) + " #" + r.project_id + " · " + esc(t("Members")) + ": " + (r.members || 0) + "</span>" : '<span class="cat-meta">' + esc(t("no forum yet")) + "</span>"; }

  // VIEW: Adminland > Regions — edit the geographic region catalog
  function viewRegionsAdmin() {
    if (!IS_DADMIN) { go("/"); return; }
    stopPoll(); clear(app);
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Regions") }]);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("map") + " " + esc(t("Regions")) + '</h1><div class="sub">' + esc(t("Geographic region forums and how members are matched to them.")) + "</div></div></div>"));
    var bar = el('<div class="cat-bar"></div>');
    var rSearch = el('<input class="input cat-search" placeholder="' + esc(t("Search regions (name, scope, country)…")) + '">');
    var addBtn = el('<button class="btn primary">＋ ' + esc(t("Add region")) + "</button>");
    bar.appendChild(rSearch); bar.appendChild(addBtn);
    var listWrap = el("<div></div>");
    app.appendChild(bar); app.appendChild(listWrap);
    function card(r) {
      r = r || { id: 0, name: "", scope: "country", country_code: "", lat: 0, lng: 0, radius_km: 0, member_countries: "", parent_id: 0, status: "approved", project_id: 0 };
      var box = el('<div class="cat-card"></div>');
      var f = { name: mkInput(r.name, t("Region name")), scope: mkSelect(r.scope, ["city", "metro", "country", "supranational"]),
        cc: mkInput(r.country_code, "FR", 80), lat: mkInput(r.lat, "lat", 120), lng: mkInput(r.lng, "lng", 120),
        rad: mkInput(r.radius_km, "km", 100), mc: mkInput(r.member_countries, t("e.g. FR,BE,LU")), parent: mkInput(r.parent_id, "", 100),
        status: mkSelect(r.status, ["pending", "approved"]) };
      var grid = el('<div class="cat-grid"></div>');
      [[t("Name"), f.name], [t("Scope"), f.scope], [t("Country code"), f.cc], [t("Latitude"), f.lat], [t("Longitude"), f.lng],
       [t("Radius (km)"), f.rad], [t("Member countries (csv)"), f.mc], [t("Parent region id"), f.parent], [t("Status"), f.status]
      ].forEach(function (x) { grid.appendChild(mkField(x[0], x[1])); });
      box.appendChild(grid);
      var actions = el('<div class="cat-actions">' + forumMeta(r) + "</div>");
      var save = el('<button class="btn primary small">' + esc(t("Save")) + "</button>");
      var del = el('<button class="btn subtle small">' + esc(t("Delete")) + "</button>");
      save.addEventListener("click", function () {
        save.disabled = true;
        api("region_save", { id: r.id, name: f.name.value, scope: f.scope.value, country_code: f.cc.value, lat: f.lat.value, lng: f.lng.value, radius_km: f.rad.value, member_countries: f.mc.value, parent_id: f.parent.value, status: f.status.value }, "POST")
          .then(function () { toast(t("Saved")); load(); }).catch(function (e) { save.disabled = false; toast(e.message || t("Save failed")); });
      });
      del.addEventListener("click", function () { if (!confirm(t("Delete this region?"))) return; api("region_delete", { id: r.id }, "POST").then(function () { toast(t("Deleted")); load(); }).catch(function (e) { toast(e.message || t("Delete failed")); }); });
      actions.appendChild(save); if (r.id) actions.appendChild(del);
      box.appendChild(actions);
      return box;
    }
    var ALL = [];
    function render() {
      var q = rSearch.value.trim().toLowerCase();
      clear(listWrap);
      var rows = !q ? ALL : ALL.filter(function (r) { return [r.name, r.scope, r.country_code, r.member_countries].join(" ").toLowerCase().indexOf(q) >= 0; });
      rows.forEach(function (r) { listWrap.appendChild(card(r)); });
      if (!rows.length) listWrap.appendChild(el('<div class="find-empty">' + esc(q ? t("No matching regions.") : t("No regions yet.")) + "</div>"));
    }
    rSearch.addEventListener("input", render);
    function load() { api("regions_admin").then(function (d) { ALL = d.regions || []; render(); }).catch(showError); }
    addBtn.addEventListener("click", function () { listWrap.insertBefore(card(null), listWrap.firstChild); });
    load();
  }

  // VIEW: Adminland > Roasters & beans — edit roasters and their coffees
  function viewRoastersAdmin() {
    if (!IS_DADMIN) { go("/"); return; }
    stopPoll(); clear(app);
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Roasters & beans") }]);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("mug-hot") + " " + esc(t("Roasters & beans")) + '</h1><div class="sub">' + esc(t("Roasters, their shipping, and the coffees they offer.")) + "</div></div></div>"));
    var bar = el('<div class="cat-bar"></div>');
    // forums-only (roasters with a live forum) vs the full discovery catalog
    var mode = "forums";
    var mForums = el('<button class="btn small mode-btn primary">' + esc(t("Forums")) + ' <span class="mode-n"></span></button>');
    var mAll = el('<button class="btn small mode-btn">' + esc(t("All")) + ' <span class="mode-n"></span></button>');
    var modeWrap = el('<div class="cat-mode"></div>');
    modeWrap.appendChild(mForums); modeWrap.appendChild(mAll);
    var rSearch = el('<input class="input cat-search" placeholder="' + esc(t("Search roasters (name, city, country, beans)…")) + '">');
    var addBtn = el('<button class="btn primary">＋ ' + esc(t("Add roaster")) + "</button>");
    var importBtn = el('<button class="btn small" title="' + esc(t("Replace the catalog from admin/roasters_backup.sql")) + '">' + ic("file-import") + " " + esc(t("Import backup")) + "</button>");
    bar.appendChild(modeWrap); bar.appendChild(rSearch); bar.appendChild(addBtn); if (IS_ADMIN) bar.appendChild(importBtn);
    importBtn.addEventListener("click", function () {
      if (!confirm(t("Replace the entire roaster catalog (roasters, aliases, beans) from the committed backup file? This overwrites the current rows and cannot be undone."))) return;
      importBtn.disabled = true; toast(t("Importing…"));
      api("roaster_import", {}, "POST").then(function (r) {
        importBtn.disabled = false;
        toast(t("Imported") + ": " + (r.roasters || 0) + " " + t("roasters") + ", " + (r.beans || 0) + " " + t("beans"));
        load();
      }).catch(function (e) { importBtn.disabled = false; toast(e.message || t("Import failed")); });
    });
    function paintMode() { mForums.classList.toggle("primary", mode === "forums"); mAll.classList.toggle("primary", mode === "all"); }
    mForums.addEventListener("click", function () { mode = "forums"; paintMode(); render(); });
    mAll.addEventListener("click", function () { mode = "all"; paintMode(); render(); });
    var listWrap = el("<div></div>");
    app.appendChild(bar); app.appendChild(listWrap);
    function beanCard(roasterId, b, reload) {
      b = b || { id: 0, name: "", origin: "", process: "", roast_level: "", tasting_notes: "", description: "", price: "", url: "", in_stock: 1 };
      var box = el('<div class="bean-card"></div>');
      var f = { name: mkInput(b.name, t("Coffee name")), origin: mkInput(b.origin, t("Origin"), 170), process: mkInput(b.process, t("Process"), 140),
        roast: mkInput(b.roast_level, t("Roast"), 120), price: mkInput(b.price, t("Price"), 120), notes: mkInput(b.tasting_notes, t("Tasting notes")),
        url: mkInput(b.url, "https://…"), stock: mkCheck(t("In stock"), b.in_stock != 0), desc: mkArea(b.description) };
      var grid = el('<div class="cat-grid"></div>');
      [[t("Name"), f.name], [t("Origin"), f.origin], [t("Process"), f.process], [t("Roast"), f.roast], [t("Price"), f.price], [t("Tasting notes"), f.notes], [t("Link"), f.url]
      ].forEach(function (x) { grid.appendChild(mkField(x[0], x[1])); });
      box.appendChild(grid); box.appendChild(mkField(t("Description"), f.desc)); box.appendChild(f.stock);
      var actions = el('<div class="cat-actions"></div>');
      var save = el('<button class="btn primary small">' + esc(t("Save")) + "</button>");
      var del = el('<button class="btn subtle small">' + esc(t("Delete")) + "</button>");
      save.addEventListener("click", function () { save.disabled = true; api("bean_save", { id: b.id, roaster_id: roasterId, name: f.name.value, origin: f.origin.value, process: f.process.value, roast_level: f.roast.value, tasting_notes: f.notes.value, description: f.desc.value, price: f.price.value, url: f.url.value, in_stock: f.stock.querySelector("input").checked ? 1 : 0 }, "POST").then(function () { toast(t("Saved")); reload(); }).catch(function (e) { save.disabled = false; toast(e.message || t("Save failed")); }); });
      del.addEventListener("click", function () { if (!confirm(t("Delete this coffee?"))) return; api("bean_delete", { id: b.id }, "POST").then(function () { toast(t("Deleted")); reload(); }).catch(function (e) { toast(e.message); }); });
      actions.appendChild(save); if (b.id) actions.appendChild(del);
      box.appendChild(actions);
      return box;
    }
    function loadBeans(roasterId, wrap) {
      api("beans_list", { roaster_id: roasterId }).then(function (d) {
        clear(wrap);
        var head = el('<div class="beans-head"><b>' + ic("mug-hot") + " " + esc(t("Beans")) + "</b></div>");
        var bSearch = el('<input class="input cat-search" placeholder="' + esc(t("Search coffees…")) + '" style="max-width:220px;margin:0">');
        var addB = el('<button class="btn small">＋ ' + esc(t("Add coffee")) + "</button>");
        head.appendChild(bSearch); head.appendChild(addB); wrap.appendChild(head);
        var listB = el("<div></div>"); wrap.appendChild(listB);
        var BEANS = d.beans || [];
        function reload() { loadBeans(roasterId, wrap); }
        function renderB() {
          var q = bSearch.value.trim().toLowerCase();
          clear(listB);
          var rows = !q ? BEANS : BEANS.filter(function (b) { return [b.name, b.origin, b.process, b.roast_level, b.tasting_notes].join(" ").toLowerCase().indexOf(q) >= 0; });
          rows.forEach(function (b) { listB.appendChild(beanCard(roasterId, b, reload)); });
          if (!rows.length) listB.appendChild(el('<div class="find-empty">' + esc(q ? t("No matches.") : t("No coffees listed yet.")) + "</div>"));
        }
        bSearch.addEventListener("input", renderB);
        addB.addEventListener("click", function () { listB.insertBefore(beanCard(roasterId, null, reload), listB.firstChild); });
        renderB();
      }).catch(showError);
    }
    function card(r) {
      r = r || { id: 0, name: "", home_city: "", home_country: "", lat: 0, lng: 0, website: "", ships_countries: "", ships_intl: 0, description: "", status: "pending", project_id: 0, beans: 0 };
      var box = el('<div class="cat-card"></div>');
      var f = { name: mkInput(r.name, t("Roaster name")), city: mkInput(r.home_city, t("City"), 160), cc: mkInput(r.home_country, "FR", 80),
        lat: mkInput(r.lat, "lat", 120), lng: mkInput(r.lng, "lng", 120), web: mkInput(r.website, "https://…"),
        ships: mkInput(r.ships_countries, t("e.g. FR,DE  or  worldwide")), status: mkSelect(r.status, ["pending", "approved"]),
        intl: mkCheck(t("Ships outside its home country"), r.ships_intl == 1), desc: mkArea(r.description) };
      var grid = el('<div class="cat-grid"></div>');
      [[t("Name"), f.name], [t("Home city"), f.city], [t("Home country"), f.cc], [t("Latitude"), f.lat], [t("Longitude"), f.lng], [t("Website"), f.web], [t("Ships to (countries csv)"), f.ships], [t("Status"), f.status]
      ].forEach(function (x) { grid.appendChild(mkField(x[0], x[1])); });
      box.appendChild(grid); box.appendChild(mkField(t("Description"), f.desc)); box.appendChild(f.intl);
      var actions = el('<div class="cat-actions">' + forumMeta(r) + "</div>");
      var save = el('<button class="btn primary small">' + esc(t("Save")) + "</button>");
      var beansBtn = el('<button class="btn small">' + ic("mug-hot") + " " + esc(t("Beans")) + " (" + (r.beans || 0) + ")</button>");
      var del = el('<button class="btn subtle small">' + esc(t("Delete")) + "</button>");
      var beansWrap = el('<div class="beans-wrap hidden"></div>');
      save.addEventListener("click", function () { save.disabled = true; api("roaster_save", { id: r.id, name: f.name.value, home_city: f.city.value, home_country: f.cc.value, lat: f.lat.value, lng: f.lng.value, website: f.web.value, ships_countries: f.ships.value, ships_intl: f.intl.querySelector("input").checked ? 1 : 0, description: f.desc.value, status: f.status.value }, "POST").then(function () { toast(t("Saved")); load(); }).catch(function (e) { save.disabled = false; toast(e.message || t("Save failed")); }); });
      beansBtn.addEventListener("click", function () { if (!r.id) { toast(t("Save the roaster first.")); return; } beansWrap.classList.toggle("hidden"); if (!beansWrap.classList.contains("hidden")) loadBeans(r.id, beansWrap); });
      del.addEventListener("click", function () { if (!confirm(t("Delete this roaster and its beans?"))) return; api("roaster_delete", { id: r.id }, "POST").then(function () { toast(t("Deleted")); load(); }).catch(function (e) { toast(e.message || t("Delete failed")); }); });
      actions.appendChild(save); if (r.id) actions.appendChild(beansBtn); if (r.id) actions.appendChild(del);
      box.appendChild(actions); box.appendChild(beansWrap);
      return box;
    }
    var ALL = [];
    function render() {
      var q = rSearch.value.trim().toLowerCase();
      clear(listWrap);
      var base = (mode === "forums") ? ALL.filter(function (r) { return r.project_id > 0; }) : ALL;
      var rows = !q ? base : base.filter(function (r) { return [r.name, r.home_city, r.home_country, r.ships_countries, r.beans_text].join(" ").toLowerCase().indexOf(q) >= 0; });
      rows.forEach(function (r) { listWrap.appendChild(card(r)); });
      if (!rows.length) listWrap.appendChild(el('<div class="find-empty">' + esc(q ? t("No matching roasters.") : (mode === "forums" ? t("No roaster forums yet.") : t("No roasters yet."))) + "</div>"));
    }
    rSearch.addEventListener("input", render);
    function load() {
      api("roasters_admin").then(function (d) {
        ALL = d.roasters || [];
        mForums.querySelector(".mode-n").textContent = ALL.filter(function (r) { return r.project_id > 0; }).length;
        mAll.querySelector(".mode-n").textContent = ALL.length;
        render();
      }).catch(showError);
    }
    addBtn.addEventListener("click", function () { listWrap.insertBefore(card(null), listWrap.firstChild); });
    load();
  }

  // VIEW: Adminland > Translations — bulk backfill into every language
  function viewTranslations() {
    if (!IS_ADMIN) { go("/"); return; }
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Translations") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("language") + " " + esc(t("Translations")) + '</h1>' +
      '<div class="sub">' + esc(t("Translate every message & comment into all languages. Cached — safe to stop and resume.")) + '</div></div></div>'));
    var bar = el('<div class="composer-actions" style="margin:0 0 12px"></div>');
    var startBtn = el('<button class="btn primary">' + esc(t("Translate all untranslated content")) + "</button>");
    var uiBtn = el('<button class="btn primary">' + esc(t("Translate all untranslated UI phrases")) + "</button>");
    var stopBtn = el('<button class="btn subtle hidden">' + esc(t("Stop")) + "</button>");
    // "How far to go back" — content only (messages/comments have a date; UI
    // phrases don't).  Default to 2 years for the initial recent-content pass.
    var yearsWrap = el('<label class="tr-years">' + esc(t("How far back")) + ' </label>');
    var yearsSel = el('<select class="select"></select>');
    [["0", t("All time")], ["1", t("1 year")], ["2", t("2 years")], ["3", t("3 years")], ["5", t("5 years")], ["10", t("10 years")]].forEach(function (o) {
      var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; yearsSel.appendChild(op);
    });
    yearsSel.value = "2";
    yearsWrap.appendChild(yearsSel);
    var note = el('<span class="tr-run-note"></span>');
    bar.appendChild(startBtn); bar.appendChild(uiBtn); bar.appendChild(yearsWrap); bar.appendChild(stopBtn); bar.appendChild(note);
    app.appendChild(bar);

    // ---- Live monitor: AI-server pulse + failure diagnosis -----------------
    var mon = el('<div class="tr-monitor"></div>');
    app.appendChild(mon);

    // ---- Auto-translate: unattended off-peak daily backfill ----------------
    // One checkbox turns on a server-side job that translates everything on its
    // own, only during DeepSeek's inexpensive hours (pauses during peak).  No
    // need to keep this tab open — it survives restarts and closed browsers.
    var autoWrap = el('<div class="tr-auto"></div>');
    var autoLabel = el('<label class="tr-auto-toggle"><input type="checkbox" class="tr-auto-cb"> <b>' +
      esc(t("Translate everything automatically")) + "</b></label>");
    var autoDesc = el('<div class="tr-auto-desc">' +
      esc(t("Translates all content and UI phrases until nothing is left, then keeps up with new posts. You don't need to keep this tab open.")) + "</div>");
    var autoStat = el('<div class="tr-auto-stat"></div>');
    autoWrap.appendChild(autoLabel); autoWrap.appendChild(autoDesc); autoWrap.appendChild(autoStat);
    app.insertBefore(autoWrap, mon);
    var autoCb = autoLabel.querySelector(".tr-auto-cb");
    function renderAuto(a) {
      if (!a) return;
      if (a.provider) AI_PROVIDER = a.provider;
      autoCb.checked = !!a.enabled;
      var bits = [];
      if (a.enabled) {
        if (a.peak) bits.push(t("paused — peak-price hours") + (a.peak_ends_in ? " (" + t("ends in") + " " + fmtAgo(a.peak_ends_in) + ")" : ""));
        // a provider with no expensive hours (Qwen) never pauses — say so, since
        // "active" alone reads as "active for now, until peak hours come round".
        else bits.push(a.has_peak == 0 ? t("running continuously") : t("active"));
        // show the "how far back" window this run is focused on
        bits.push(a.years > 0 ? (t("last") + " " + a.years + " " + (a.years == 1 ? t("year") : t("years"))) : t("all history"));
      } else { bits.push(t("off")); }
      if (a.last_run_ago != null && a.last_run_ago >= 0) bits.push(t("last worked") + " " + fmtAgo(a.last_run_ago) + " " + t("ago"));
      autoStat.textContent = bits.join(" · ") + (a.last_log ? " — " + a.last_log : "");
    }
    function pollAuto() {
      if (!alive()) return Promise.resolve();
      return api("autotr_status").then(function (a) { if (alive()) renderAuto(a); }).catch(function () {});
    }
    autoCb.addEventListener("change", function () {
      // Capture the "How far back" window at the moment it's switched on, so the
      // off-peak job focuses on (say) the last 1 year first; re-check with a wider
      // window later to extend it.  years is ignored by the server when disabling.
      autoCb.disabled = true;
      api("autotr_set", { enabled: autoCb.checked ? 1 : 0, years: currentYears() }, "POST")
        .then(function (a) { renderAuto(a); })
        .catch(function (e) { recordClientError(e); })
        .then(function () { autoCb.disabled = false; });
    });
    pollAuto();

    var statusBox = el('<div class="tr-status"></div>');
    var uiStatusBox = el('<div class="tr-status"></div>');
    app.appendChild(el('<h3 class="tr-sub-h">' + esc(t("Message content")) + "</h3>"));
    app.appendChild(statusBox);
    app.appendChild(el('<h3 class="tr-sub-h">' + esc(t("UI phrases")) + "</h3>"));
    app.appendChild(uiStatusBox);

    var running = false;
    var TR_RUN = 0;               // epoch: bumped on every begin/stop so stray loops die
    var clientErr = null;         // last browser→server failure (distinct from AI failure)
    var peakNow = false;          // DeepSeek peak-price window active (admin bulk paused)
    var LANGS = ["fr", "de", "es", "kr", "zh-hans", "zh-hant", "ar"];
    function currentYears() { return parseInt(yearsSel.value, 10) || 0; }
    function alive() { return document.body.contains(bar); }  // false once we navigate away

    function fmtAgo(s) {
      if (s == null) return t("never");
      if (s < 60) return s + "s";
      if (s < 3600) return Math.round(s / 60) + "m";
      if (s < 86400) return Math.round(s / 3600) + "h";
      return Math.round(s / 86400) + "d";
    }
    function refreshEnabled() {
      // start buttons are hidden (not disabled) while a run is active; disable
      // them during a peak window so a new bulk run can't be kicked off.
      startBtn.disabled = peakNow; uiBtn.disabled = peakNow;
      setLangBtns(running || peakNow);
    }
    function renderMonitor(h) {
      clear(mon);
      if (h && h.provider) AI_PROVIDER = h.provider;
      peakNow = !!(h && h.peak);
      refreshEnabled();
      if (peakNow) {
        var pk = el('<div class="trm-row trm-peak"><span class="trm-dot trm-warn"></span>' +
          '<span class="trm-label">' + esc(t("Peak pricing")) + '</span><span class="trm-val"></span></div>');
        pk.querySelector(".trm-val").textContent = ti("{provider} 2× cost window — admin bulk translation paused", { provider: AI_PROVIDER }) +
          (h.peak_ends_in ? " (" + t("ends in") + " " + fmtAgo(h.peak_ends_in) + ")" : "");
        mon.appendChild(pk);
      }
      var okAgo = (h && h.last_ok_ago != null) ? h.last_ok_ago : null;
      var cls = okAgo == null ? "err" : (okAgo < 120 ? "ok" : (okAgo < 600 ? "warn" : "err"));
      var pulse = el('<div class="trm-row"><span class="trm-dot trm-' + cls + '"></span>' +
        '<span class="trm-label">' + esc(t("AI server")) + '</span><span class="trm-val"></span></div>');
      pulse.querySelector(".trm-val").textContent = okAgo == null
        ? t("no response yet") : ti("last response {ago} ago", { ago: fmtAgo(okAgo) });
      mon.appendChild(pulse);
      var sub = el('<div class="trm-sub"></div>');
      sub.textContent = ((h && h.ok_calls) || 0).toLocaleString() + " " + t("ok") + " · " +
        ((h && h.err_calls) || 0).toLocaleString() + " " + t("errors") + " " + t("(since server restart)");
      mon.appendChild(sub);
      if (h && h.last_err_ago != null) {
        var er = el('<div class="trm-row trm-errline"><span class="trm-dot trm-err"></span>' +
          '<span class="trm-label">' + esc(t("Last AI error")) + '</span><span class="trm-val"></span></div>');
        er.querySelector(".trm-val").textContent = fmtAgo(h.last_err_ago) + " " + t("ago") + " — " + (h.last_err_msg || "");
        mon.appendChild(er);
      }
      if (clientErr) {
        var ce = el('<div class="trm-sub trm-cerr"></div>');
        ce.textContent = t("Browser→server error") + " (" + fmtAgo(Math.round((Date.now() - clientErr.t) / 1000)) +
          " " + t("ago") + "): " + clientErr.msg;
        mon.appendChild(ce);
      }
      if (h && h.recent && h.recent.length) {
        var det = el('<details class="trm-recent"><summary>' + esc(t("Recent AI errors")) + " (" + h.recent.length + ")</summary></details>");
        h.recent.slice(0, 10).forEach(function (x) {
          var li = el('<div class="trm-rec-item"></div>');
          li.textContent = fmtAgo(x.ago) + " " + t("ago") + " — " + x.msg;
          det.appendChild(li);
        });
        mon.appendChild(det);
      }
    }
    function pollMonitor() {
      if (!alive()) return Promise.resolve();
      pollAuto();
      return api("ai_health").then(function (h) { if (alive()) renderMonitor(h); }).catch(function () {});
    }
    function recordClientError(e) { clientErr = { t: Date.now(), msg: (e && e.message) || String(e) }; }

    function setLangBtns(dis) { [].forEach.call(app.querySelectorAll(".tr-onelang"), function (b) { b.disabled = dis; }); }
    function renderStatus(box, r, opts) {
      opts = opts || {};
      clear(box);
      r.languages.forEach(function (l) {
        var done = l.total - l.remaining, pct = l.total ? Math.round(done / l.total * 100) : 100;
        var row = el('<div class="tr-lang-row"><span class="tr-lang-name">' + esc(l.name) + "</span>" +
          '<div class="tr-bar"><div class="tr-bar-fill" style="width:' + pct + '%"></div></div>' +
          '<span class="tr-lang-count">' + done.toLocaleString() + " / " + l.total.toLocaleString() + (l.remaining === 0 ? " " + ic("check") : "") + "</span>");
        // UI-phrases section only: a human-approved counter + a "Show all" button
        // that opens the per-language reviewer.
        if (opts.showAll) {
          if (l.approved != null) {
            row.appendChild(el('<span class="tr-lang-appr" title="' + esc(t("Human-approved")) + '">' +
              ic("circle-check") + " " + l.approved.toLocaleString() + " " + esc(t("approved")) + "</span>"));
          }
          var sa = el('<button class="btn subtle small tr-showall">' + ic("rectangle-list") + " " + esc(t("Show all")) + "</button>");
          sa.addEventListener("click", function () { opts.showAll(l.lang); });
          row.appendChild(sa);
        }
        // Per-language "translate only this language" button, on the far right.
        if (opts.onTranslate) {
          var tb = el('<button class="btn small tr-onelang" title="' + esc(t("Translate only this language")) + '">' +
            ic("language") + " " + esc(t("Translate")) + "</button>");
          tb.disabled = running;
          tb.addEventListener("click", function () { opts.onTranslate(l.lang); });
          row.appendChild(tb);
        }
        box.appendChild(row);
      });
    }
    function loadStatus() {
      return api("backfill_status", { years: currentYears() }).then(function (r) {
        renderStatus(statusBox, r, { onTranslate: function (lang) { startRun("content", [lang]); } });
      }).catch(showError);
    }
    function loadUiStatus() {
      return api("ui_backfill_status").then(function (r) {
        renderStatus(uiStatusBox, r, {
          showAll: function (lang) { go("/adminland/translations/ui/" + lang); },
          onTranslate: function (lang) { startRun("ui", [lang]); }
        });
      }).catch(showError);
    }
    function stop() {
      running = false; TR_RUN++;
      startBtn.classList.remove("hidden"); uiBtn.classList.remove("hidden"); stopBtn.classList.add("hidden");
      note.textContent = ""; yearsSel.disabled = false; refreshEnabled();
    }
    function begin() {
      running = true; TR_RUN++;
      startBtn.classList.add("hidden"); uiBtn.classList.add("hidden"); stopBtn.classList.remove("hidden");
      yearsSel.disabled = true; setLangBtns(true);
    }
    // Resilient single-language chunk loop.  A transient browser→server blip must
    // NOT abandon the whole run (that's what stranded last night's pass at ~10k):
    // it retries with backoff, records the failure in the monitor, and only gives
    // up after several consecutive failures.  kind = "content" | "ui".
    function runOne(kind, lang, onDone) {
      var runId = TR_RUN, fails = 0;
      var isUi = (kind === "ui");
      function step() {
        if (!running || runId !== TR_RUN || !alive()) { running = false; return; }
        note.textContent = (isUi ? t("Translating UI") : t("Translating")) + " " + langName(lang) + "…";
        var params = isUi ? { lang: lang, limit: 40 } : { lang: lang, limit: 16, years: currentYears() };
        api(isUi ? "ui_backfill" : "translate_backfill", params, "POST").then(function (r) {
          fails = 0; clientErr = null;
          (isUi ? loadUiStatus : loadStatus)(); pollMonitor();
          if (!running || runId !== TR_RUN || !alive()) return;
          if (r.remaining > 0) step(); else onDone();
        }).catch(function (e) {
          // DeepSeek peak-price window: the server refused this chunk. Stop the
          // whole run immediately (no retry) and say why — a long run that bled
          // into a peak window ends here with a clear reason.
          if (e && e.peak) {
            peakNow = true; stop();
            note.textContent = ti("Stopped — {provider} peak-price hours (2× cost). Bulk translation is paused; it does not run during peak windows.", { provider: AI_PROVIDER });
            pollMonitor(); return;
          }
          fails++; recordClientError(e); pollMonitor();
          if (!running || runId !== TR_RUN || !alive()) return;
          if (fails >= 6) { stop(); note.textContent = t("Paused after repeated errors — see the monitor above."); return; }
          setTimeout(step, Math.min(2000 * fails, 15000));
        });
      }
      step();
    }
    function runQueue(kind, langs, idx) {
      if (!running || !alive()) return;
      if (idx >= langs.length) {
        stop();
        toast(kind === "ui" ? t("UI phrase translation complete") : t("Translation backfill complete"));
        (kind === "ui" ? loadUiStatus : loadStatus)();
        return;
      }
      runOne(kind, langs[idx], function () { runQueue(kind, langs, idx + 1); });
    }
    function startRun(kind, langs) { if (running) return; begin(); runQueue(kind, langs, 0); }

    startBtn.addEventListener("click", function () { startRun("content", LANGS); });
    uiBtn.addEventListener("click", function () { startRun("ui", LANGS); });
    stopBtn.addEventListener("click", stop);
    yearsSel.addEventListener("change", function () { loadStatus(); });
    loadStatus(); loadUiStatus(); pollMonitor();
    // Live pulse.  Reuse the view's shared pollTimer so stopPoll() (called by the
    // next view on navigation) tears it down for us.
    pollTimer = setInterval(pollMonitor, 5000);
    app.appendChild(buildTrCorrect());
  }

  // Adminland > Translations: search UI strings (by English or translation) and
  // edit their translation.  Searches ONLY UI text (dcamp_ui_src), not content.
  function buildTrCorrect() {
    var wrap = el('<div class="tr-correct"></div>');
    wrap.appendChild(el('<h2>' + esc(t("Correct a translation")) + "</h2>"));
    wrap.appendChild(el('<div class="sub">' + esc(t("Search UI text by its English or translated wording, then edit the translation. UI text only — not message content.")) + "</div>"));
    var ctrl = el('<div class="tcr-ctrl"></div>');
    var langSel = el('<select class="select tcr-lang" title="' + esc(t("Language")) + '"></select>');
    ["fr", "de", "es", "kr", "zh-hans", "zh-hant", "ar"].forEach(function (l) {
      var o = document.createElement("option"); o.value = l; o.textContent = langName(l); langSel.appendChild(o);
    });
    var search = el('<input class="input tcr-search" placeholder="' + esc(t("Search UI text…")) + '" autocomplete="off">');
    ctrl.appendChild(langSel); ctrl.appendChild(search);
    wrap.appendChild(ctrl);
    var results = el('<div class="tcr-results"></div>');
    wrap.appendChild(results);
    var deb;
    function run() {
      var q = search.value.trim();
      if (q.length < 1) { clear(results); return; }
      api("ui_tr_search", { q: q, lang: langSel.value }).then(function (d) {
        clear(results);
        if (!d.rows.length) { results.appendChild(el('<div class="empty">' + esc(t("No matches.")) + "</div>")); return; }
        d.rows.forEach(function (r) {
          var row = el('<div class="tcr-row"><div class="tcr-src"></div></div>');
          row.querySelector(".tcr-src").textContent = r.src;          // English original
          var ta = el('<textarea class="input tcr-input" rows="1" placeholder="' + esc(t("(not yet translated)")) + '"></textarea>');
          ta.value = r.translation || "";
          var save = el('<button class="btn primary small tcr-save">' + esc(t("Save")) + "</button>");
          save.addEventListener("click", function () {
            save.disabled = true;
            api("ui_tr_save", { hash: r.hash, lang: langSel.value, translation: ta.value }, "POST").then(function () {
              save.disabled = false; save.innerHTML = ic("check"); setTimeout(function () { save.textContent = t("Save"); }, 1200);
            }).catch(function (e) { save.disabled = false; showError(e); });
          });
          row.appendChild(ta); row.appendChild(save);
          results.appendChild(row);
        });
      }).catch(showError);
    }
    search.addEventListener("input", function () { clearTimeout(deb); deb = setTimeout(run, 250); });
    langSel.addEventListener("change", run);
    return wrap;
  }

  // VIEW: Adminland > Translations > per-language UI-phrase reviewer.  Lists EVERY
  // interface phrase with its English source and this language's translation so a
  // translator can correct them inline (auto-saves on edit; an edit counts as an
  // approval) or click Approve.  The New | Approved | All filter is the review
  // queue: "New" = everything a human hasn't approved yet (machine-translated OR
  // untranslated), so a translator sees exactly what still needs their eye.
  function viewUiPhrases(lang) {
    if (!IS_ADMIN) { go("/"); return; }
    stopPoll();
    var ln = langName(lang);
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" },
      { label: t("Translations"), href: "#/adminland/translations" }, { label: ln }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("language") + " " + esc(t("UI phrases")) + " — " + esc(ln) + '</h1>' +
      '<div class="sub">' + esc(t("Review every interface phrase. Edit a translation (it auto-saves) or click Approve — either one marks it approved.")) + '</div></div></div>'));

    var filter = "new";
    var counts = { "new": 0, approved: 0, all: 0 };
    var FILTERS = [["new", t("New")], ["approved", t("Approved")], ["all", t("All")]];
    var seg = el('<div class="seg-filter uiph-filter" role="tablist"></div>');
    var segBtns = {};
    FILTERS.forEach(function (f) {
      var b = el('<button class="seg-btn" role="tab"></button>');
      segBtns[f[0]] = b;
      b.addEventListener("click", function () { if (filter === f[0]) return; filter = f[0]; load(); });
      seg.appendChild(b);
    });
    function syncSeg() {
      FILTERS.forEach(function (f) {
        segBtns[f[0]].classList.toggle("active", f[0] === filter);
        segBtns[f[0]].textContent = f[1] + " (" + (counts[f[0]] || 0).toLocaleString() + ")";
      });
    }
    var bar = el('<div class="uiph-bar"></div>');
    bar.appendChild(seg);
    app.appendChild(bar);
    var list = el('<div class="uiph-list"></div>');
    app.appendChild(list);

    // keep the filter counts live as rows flip, without a round-trip
    function adjustCounts(wasApproved, nowApproved) {
      if (wasApproved === nowApproved) return;
      if (nowApproved) { counts.approved++; counts["new"]--; } else { counts.approved--; counts["new"]++; }
      syncSeg();
    }
    function autoGrow(ta) { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 260) + "px"; }

    // "Appears on: <screen> ↗" — a link to a real page that renders this phrase (in
    // the language being reviewed), so the translator can see it in context.  Null
    // when the scan found no mapped screen for it.
    function uiphContext(r) {
      if (!r.ctx_screen) return null;
      var box = el('<div class="uiph-ctx"></div>');
      box.appendChild(el('<span class="uiph-ctx-lbl">' + esc(r.ctx_url ? t("Appears on") : t("In")) + ":</span>"));
      if (r.ctx_url) {
        var a = el('<a class="uiph-ctx-link" target="_blank" rel="noopener"></a>');
        a.href = r.ctx_url; a.title = r.ctx_url;
        a.innerHTML = esc(r.ctx_screen) + " " + ic("arrow-up-right-from-square");
        box.appendChild(a);
      } else {
        var plain = el('<span class="uiph-ctx-plain"></span>'); plain.textContent = r.ctx_screen;
        box.appendChild(plain);
      }
      if (r.ctx_gated) {
        box.appendChild(el('<span class="uiph-ctx-gated" title="' +
          esc(t("This phrase only appears after an action — a dialog, an edit box, or when logged out.")) +
          '">' + esc(t("after an action")) + "</span>"));
      }
      return box;
    }

    function renderRow(r) {
      var row = el('<div class="uiph-row"></div>');
      var src = el('<div class="uiph-src"></div>');
      var srcText = el('<div class="uiph-src-text"></div>'); srcText.textContent = r.src;   // English original
      src.appendChild(srcText);
      var ctxEl = uiphContext(r);
      if (ctxEl) src.appendChild(ctxEl);
      // AI usage note (what the phrase means / how it's used). Filled lazily by
      // lazyExplain() when absent; hidden until it has text.
      var exEl = el('<div class="uiph-explain"></div>');
      if (r.explanation) { exEl.textContent = r.explanation; } else { exEl.style.display = "none"; }
      r._exEl = exEl;
      src.appendChild(exEl);
      var mid = el('<div class="uiph-mid"></div>');
      var ta = el('<textarea class="input uiph-input" rows="1" spellcheck="true" placeholder="' + esc(t("(not yet translated)")) + '"></textarea>');
      ta.value = r.translation || "";
      var stat = el('<span class="uiph-stat"></span>');
      mid.appendChild(ta); mid.appendChild(stat);
      var appBtn = el('<button class="btn small uiph-approve"></button>');
      var orig = ta.value;

      function paint() {
        row.classList.toggle("approved", !!r.approved);
        if (r.approved) {
          appBtn.className = "btn subtle small uiph-approve is-appr";
          appBtn.innerHTML = ic("circle-check") + " " + esc(t("Approved"));
          appBtn.title = t("Approved — click to un-approve"); appBtn.disabled = false;
        } else {
          appBtn.className = "btn primary small uiph-approve";
          appBtn.innerHTML = esc(t("Approve"));
          appBtn.title = t("Mark this translation approved"); appBtn.disabled = ta.value.trim() === "";
        }
      }
      function save() {
        var v = ta.value;
        if (v === orig) return;   // unchanged -> not an edit, don't touch approval
        orig = v;
        stat.className = "uiph-stat saving"; stat.textContent = t("Saving…");
        api("ui_tr_save", { hash: r.hash, lang: lang, translation: v }, "POST").then(function () {
          stat.className = "uiph-stat ok"; stat.innerHTML = ic("check") + " " + esc(t("Saved"));
          setTimeout(function () { stat.textContent = ""; stat.className = "uiph-stat"; }, 1400);
          var was = !!r.approved; r.approved = 1; paint(); adjustCounts(was, true);
        }).catch(function (e) { stat.textContent = ""; stat.className = "uiph-stat"; showError(e); });
      }
      var deb;
      ta.addEventListener("input", function () {
        autoGrow(ta);
        if (!r.approved) appBtn.disabled = ta.value.trim() === "";
        clearTimeout(deb); deb = setTimeout(save, 800);
      });
      ta.addEventListener("blur", function () { clearTimeout(deb); save(); });
      appBtn.addEventListener("click", function () {
        var want = r.approved ? 0 : 1;
        appBtn.disabled = true;
        api("ui_tr_approve", { hash: r.hash, lang: lang, approved: want }, "POST").then(function (res) {
          var was = !!r.approved; r.approved = res.approved ? 1 : 0; paint(); adjustCounts(was, !!r.approved);
        }).catch(function (e) { paint(); showError(e); });
      });

      row.appendChild(src); row.appendChild(mid); row.appendChild(appBtn);
      paint();
      setTimeout(function () { autoGrow(ta); }, 0);
      return row;
    }

    function load() {
      syncSeg();
      clear(list);
      list.appendChild(el('<div class="empty">' + esc(t("Loading…")) + "</div>"));
      api("ui_tr_list", { lang: lang, filter: filter }).then(function (d) {
        counts = d.counts || counts; syncSeg();
        clear(list);
        if (!d.rows.length) {
          list.appendChild(el('<div class="empty">' + esc(filter === "approved" ? t("Nothing approved yet.") :
            filter === "new" ? t("All caught up — nothing new to review.") : t("No UI phrases.")) + "</div>"));
          return;
        }
        var frag = document.createDocumentFragment();
        d.rows.forEach(function (r) { frag.appendChild(renderRow(r)); });
        list.appendChild(frag);
        lazyExplain(d.rows);   // generate the AI usage notes that aren't cached yet
      }).catch(function (e) { clear(list); showError(e); });
    }

    // For rows whose AI usage note isn't cached, ask the server to generate them
    // (batched, ~25 per request), and drop each note in as it arrives. Cached after
    // the first visit (they then arrive inline via ui_tr_list). A stale load's
    // chunks harmlessly no-op — they write into rows no longer on screen.
    var exToken = 0;
    function lazyExplain(rows) {
      var myToken = ++exToken;
      var need = rows.filter(function (r) { return !r.explanation && r._exEl; });
      if (!need.length) return;
      var byHash = {}; need.forEach(function (r) { byHash[r.hash] = r; });
      var hashes = need.map(function (r) { return r.hash; });
      (function chunk(i) {
        if (myToken !== exToken || i >= hashes.length) return;   // superseded or done
        var batch = hashes.slice(i, i + 25);
        api("ui_explain", { hashes: JSON.stringify(batch) }, "POST").then(function (res) {
          if (myToken !== exToken) return;
          var m = (res && res.map) || {};
          Object.keys(m).forEach(function (h) {
            var r = byHash[h];
            if (r && r._exEl && m[h]) { r.explanation = m[h]; r._exEl.textContent = m[h]; r._exEl.style.display = ""; }
          });
          chunk(i + 25);
        }).catch(function () { /* stop quietly on error */ });
      })(0);
    }
    load();
  }

  function viewDeleted(kind) {
    if (!IS_DADMIN) { go("/"); return; }   // dcamp admins can restore; erasing stays with full admins
    var isMsg = kind === "messages";
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" },
      { label: isMsg ? t("Deleted messages") : t("Deleted comments") }]);
    api(isMsg ? "deleted_messages" : "deleted_comments").then(function (d) {
      var items = isMsg ? d.messages : d.comments;
      clear(app);
      var head = el('<div class="page-head"><div><h1>' + esc(t("Deleted")) + " " + esc(t(kind)) + "</h1>" +
        '<div class="sub">' + esc(t("Deleted")) + ": " + items.length + "</div></div></div>");
      if (items.length && IS_ADMIN) {
        var dall = el('<button class="btn danger">' + ic("fire") + " " + esc(t("Permanently delete all")) + " " + items.length + "</button>");
        dall.addEventListener("click", function () {
          if (!confirm(ti("PERMANENTLY erase all {n} deleted {kind}? This cannot be undone.", { n: items.length, kind: kind }))) return;
          api(isMsg ? "purge_all_messages" : "purge_all_comments", {}, "POST").then(function (r) {
            toast(t("Purged") + " " + (r.purged || 0)); viewDeleted(kind);
          }).catch(showError);
        });
        head.appendChild(dall);
      }
      app.appendChild(head);
      if (!items.length) { app.appendChild(el('<div class="msg-list"><div class="empty">' + esc(t("Nothing deleted.")) + '</div></div>')); return; }
      var list = el('<div class="msg-list"></div>');
      items.forEach(function (it) {
        // Show the post/comment ITSELF, not a 100-character stub: deciding whether
        // to restore something means reading it, and opening each one in another
        // page to find out defeats the purpose of the list.
        var label = isMsg ? esc(it.subject) : esc(it.message_subject || t("(comment)"));
        var row = el('<div class="msg-row del-row" style="cursor:default"><div class="body">' +
          '<div class="titleline"><h3>' + label + "</h3></div>" +
          '<div class="sub"><span>' + esc(it.author.name) + "</span><span class=\"dot\">·</span><span>" + ago(it.created_at) + "</span></div>" +
          '<div class="del-body content">' + embedYouTube(it.body || ("<em>" + esc(t("(no content)")) + "</em>")) + "</div>" +
          "</div>" +
          '<div class="del-tools"></div></div>');
        // Long posts are clipped to keep the list scannable; the clip is only
        // applied when there is actually something hidden, so short comments don't
        // get a pointless "Show more".
        var bodyEl = row.querySelector(".del-body");
        requestAnimationFrame(function () {
          if (bodyEl.scrollHeight <= bodyEl.clientHeight + 4) return;
          bodyEl.classList.add("clipped");
          var more = el('<button class="btn small subtle del-more">' + esc(t("Show more")) + "</button>");
          more.addEventListener("click", function () {
            var open = bodyEl.classList.toggle("clipped");
            more.textContent = open ? t("Show more") : t("Show less");
          });
          bodyEl.parentNode.appendChild(more);
        });
        var tools = row.querySelector(".del-tools");
        var restore = el('<button class="btn small subtle">' + ic("arrow-rotate-left") + " " + esc(t("Restore")) + '</button>');
        restore.addEventListener("click", function () {
          api(isMsg ? "message_status" : "comment_status", { id: it.id, status: "active" }, "POST")
            .then(function () { toast(t("Restored")); viewDeleted(kind); }).catch(showError);
        });
        var purge = el('<button class="btn small subtle danger">' + ic("xmark") + " " + esc(t("Erase")) + '</button>');
        purge.addEventListener("click", function () {
          if (!confirm(t("Permanently erase this") + " " + (isMsg ? t("message and its comments") : t("comment")) + "? " + t("Cannot be undone."))) return;
          api(isMsg ? "message_purge" : "comment_purge", { id: it.id }, "POST")
            .then(function () { toast(t("Erased")); viewDeleted(kind); }).catch(showError);
        });
        var view = el('<a class="btn small subtle" href="#/message/' + (isMsg ? it.id : it.message_id) + '">' + esc(t("View")) + '</a>');
        tools.appendChild(view); tools.appendChild(restore); if (IS_ADMIN) tools.appendChild(purge);
        list.appendChild(row);
      });
      app.appendChild(list);
    }).catch(showError);
  }

  function showError(err) {
    console.error(err);
    toast((err && err.message ? err.message : t("Something went wrong")), "warn");
    if (app.querySelector(".loading")) { clear(app); app.appendChild(el('<div class="empty">' + ic("triangle-exclamation") + " " + esc(err.message || t("Error")) + "</div>")); }
  }

  // ---- router ------------------------------------------------------------
  // ---- full-text search (bcsearch-style: type filters + people facet) ----
  function typeLabel(ty) { return ({ message: t("Message"), comment: t("Comment"), chat: t("Chat"), ping: t("DM"), blog: t("Blog"), docs: t("Docs") })[ty] || ty; }
  function highlight(text, terms) {
    var out = esc(text || "");
    (terms || []).forEach(function (t) {
      if (t.length < 2) return;
      var re = new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
      out = out.replace(re, "<mark>$1</mark>");
    });
    return out;
  }
  // generic facet block with an "All" master checkbox; onChange(selSet|null)
  function facetSection(title, items, onChange) {
    if (!items.length) return null;
    var box = el('<div class="facet-block"><div class="facet-h">' + esc(title) + "</div></div>");
    var allLab = el('<label class="chk"><input type="checkbox" checked> <b>' + esc(t("All")) + '</b></label>');
    box.appendChild(allLab);
    var allBox = allLab.querySelector("input");
    function ids() { return box.querySelectorAll("input[data-fid]"); }
    function recompute() {
      var bs = ids(), checked = Array.prototype.filter.call(bs, function (i) { return i.checked; });
      allBox.checked = (checked.length === bs.length);
      onChange((checked.length === bs.length) ? null
        : new Set(Array.prototype.map.call(checked, function (i) { return i.getAttribute("data-fid"); })));
    }
    allBox.addEventListener("change", function () {
      var on = allBox.checked;
      Array.prototype.forEach.call(ids(), function (i) { i.checked = on; });
      onChange(on ? null : new Set());
    });
    items.forEach(function (it) {
      var lab = el('<label class="chk"><input type="checkbox" checked data-fid="' + it.id + '"> ' + esc(it.name) + "</label>");
      lab.querySelector("input").addEventListener("change", recompute);
      box.appendChild(lab);
    });
    return box;
  }
  function openSearchHelp(anchor) {
    openPopover(anchor, el('<div class="search-help">' +
      "<h4>" + esc(t("Search tips")) + "</h4>" +
      "<p>" + esc(t("Plain words are ranked by relevance. For finer control:")) + "</p>" +
      "<ul>" +
      "<li><code>+word</code> — result <b>must</b> contain it</li>" +
      "<li><code>-word</code> — must <b>not</b> contain it</li>" +
      '<li><code>"exact phrase"</code> — match the whole phrase</li>' +
      "<li><code>word*</code> — <b>wildcard</b> prefix (<code>desc*</code> → descale, descaling…)</li>" +
      "<li><code>+espresso -decaf</code> — combine operators</li>" +
      "</ul><p class=\"muted\">" + esc(t("Using any of + - \" * switches to boolean mode.")) + "</p></div>"));
  }
  function viewSearch(q0) {
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Search") }]);
    clear(app);
    var TYPES = [["messages", t("Messages")], ["comments", t("Comments")], ["chat", t("Chat")], ["pings", t("Direct Messages")],
                 ["blog", t("Blog")], ["docs", t("Docs")]];   // Blog / Docs forum threads (every blog post and doc)
    var sel = { messages: true, comments: true, chat: true, pings: true, blog: true, docs: true };
    var head = el('<div class="search-head"><h1>' + ic("magnifying-glass") + ' ' + esc(t("Search")) + ' <button class="search-info" title="' + esc(t("Advanced search help")) + '"><i class="fa-duotone fa-circle-info"></i></button></h1>' +
      '<div class="search-bar"><input class="input search-input" placeholder="' + esc(t("Search messages, comments, chat, your DMs…")) + '" autocomplete="off"><span class="search-derek"></span><button class="btn primary search-go">' + esc(t("Search")) + '</button></div>' +
      '<div class="search-controls">' +
      '<div class="search-sort">' + esc(t("Sort:")) + ' <label class="chk"><input type="radio" name="srt" value="relevance" checked> ' + esc(t("Relevance")) + '</label>' +
      '<label class="chk"><input type="radio" name="srt" value="newest"> ' + esc(t("Newest")) + '</label></div>' +
      '<div class="search-since">' + esc(t("Within:")) + ' <input type="range" class="since-slider" min="1" max="11" step="1" value="1"> <span class="since-lbl"></span></div>' +
      '</div></div>');
    app.appendChild(head);
    var input = head.querySelector(".search-input");
    head.querySelector(".search-info").addEventListener("click", function (e) { e.stopPropagation(); openSearchHelp(e.currentTarget); });
    // year-range slider: 1..10 = "within N years", 11 = all time (no filter).
    var sinceYears = 1;
    var sinceSlider = head.querySelector(".since-slider"), sinceLbl = head.querySelector(".since-lbl");
    function applySince() {
      var v = parseInt(sinceSlider.value, 10);
      sinceYears = (v >= 11 ? 0 : v);
      sinceLbl.textContent = (v >= 11 ? t("All time") : (v === 1 ? t("1 year") : tn("{n} years", v)));
    }
    if (SEARCH_ALL_TIME) { sinceSlider.value = "11"; SEARCH_ALL_TIME = false; }   // from slugMiss
    sinceSlider.addEventListener("input", applySince);            // live label while dragging
    sinceSlider.addEventListener("change", function () { applySince(); if (input.value.trim().length > 1) run(); });
    applySince();
    var sortMode = "relevance";
    Array.prototype.forEach.call(head.querySelectorAll('input[name="srt"]'), function (r) {
      r.addEventListener("change", function () { sortMode = r.value; renderResults(); });
    });
    // #5: "Ask Derek" — offer the espresso answerbot for the current query.  The
    // offer button sits INSIDE the search bar, immediately left of Search; the
    // answer streams into a separate panel below the search controls.
    var derekSlot = head.querySelector(".search-derek");
    var derekPanel = el('<div class="derek-ask hidden"></div>');
    app.appendChild(derekPanel);
    function renderDerekOffer(q) {
      clear(derekSlot);
      clear(derekPanel); derekPanel.classList.add("hidden");
      if (!q || q.length < 2) return;
      var offer = el('<button class="btn derek-ask-btn">' + ic("robot") + " " + esc(ti("Ask Derek about “{q}”", { q: q })) + "</button>");
      derekSlot.appendChild(offer);
      offer.addEventListener("click", function () {
        derekPanel.classList.remove("hidden");
        clear(derekPanel);
        derekPanel.appendChild(el('<div class="derek-box loading">' + ic("robot") + " " + esc(t("Derek is thinking…")) + "</div>"));
        function fail(e) { clear(derekPanel); derekPanel.appendChild(el('<div class="derek-box err">' + esc((e && e.message) || t("Derek couldn’t answer.")) + "</div>")); }
        function show(html) {
          clear(derekPanel);
          var box = el('<div class="derek-box"><div class="derek-h">' + ic("robot") + " " + esc(t("Derek says")) + '</div><div class="derek-body"></div></div>');
          derekPanel.appendChild(box);
          typeInto(box.querySelector(".derek-body"), html || "");   // FB-5: reveal progressively (typing effect)
        }
        // FB-5: async like @derek — start, then poll until the answer lands (button
        // never blocks). ~180s ceiling.
        api("derek_search_start", { q: q }, "POST").then(function (s) {
          if (!s || !s.token) { fail(); return; }
          var tries = 0;
          var poll = setInterval(function () {
            if (++tries > 260) { clearInterval(poll); fail(); return; }
            api("derek_search_poll", { token: s.token }).then(function (d) {
              if (d && d.done) { clearInterval(poll); show(d.html); }
            }).catch(function (e) { clearInterval(poll); fail(e); });
          }, 700);
        }).catch(fail);
      });
    }
    var layout = el('<div class="search-layout"><div class="search-facet"></div><div class="search-results"></div></div>');
    app.appendChild(layout);
    var facetEl = layout.querySelector(".search-facet"), resEl = layout.querySelector(".search-results");
    // type filters live at the TOP of the left sidebar, above Forums/People.
    // pinned: renderFacets() rebuilds only the dynamic facet blocks below it.
    var typesBlock = el('<div class="facet-block facet-types"><div class="facet-h">' + esc(t("Show")) + '</div><div class="search-types"></div></div>');
    var typesWrap = typesBlock.querySelector(".search-types");
    facetEl.appendChild(typesBlock);
    // "All" master checkbox, same behaviour as facetSection's All on Forums/People:
    // toggling it sets every type box; toggling a type box recomputes its checked state.
    var typeAll = el('<label class="chk"><input type="checkbox" checked> <b>' + esc(t("All")) + '</b></label>');
    var typeAllBox = typeAll.querySelector("input");
    typesWrap.appendChild(typeAll);
    var typeBoxes = [];
    TYPES.forEach(function (ty) {
      var lab = el('<label class="chk"><input type="checkbox" checked> ' + ty[1] + "</label>");
      var box = lab.querySelector("input");
      typeBoxes.push(box);
      box.addEventListener("change", function (e) {
        sel[ty[0]] = e.target.checked;
        typeAllBox.checked = (typeBoxes.filter(function (b) { return b.checked; }).length === typeBoxes.length);
        if (input.value.trim().length > 1) run();
      });
      typesWrap.appendChild(lab);
    });
    typeAllBox.addEventListener("change", function () {
      var on = typeAllBox.checked;
      typeBoxes.forEach(function (b, i) { b.checked = on; sel[TYPES[i][0]] = on; });
      if (input.value.trim().length > 1) run();
    });
    var ALL = [], peopleSel = null, forumSel = null, terms = [], expertSet = null, expertsOnly = false;  // all members by default; "Experts only" is opt-in
    function visible(r) {
      // FB-6b: "Experts only" and the People checkboxes are mutually exclusive —
      // in experts mode we filter to experts and IGNORE the (unchecked) People set.
      if (expertsOnly) { if (!(expertSet && expertSet.has(String(r.author.id)))) return false; }
      else if (peopleSel && !peopleSel.has(String(r.author.id))) return false;
      if (forumSel && r.forum_id && !forumSel.has(String(r.forum_id))) return false;  // chat/DM (forum_id 0) always pass
      return true;
    }
    // Every match is shown, ranked.  (A "Show N more results…" fold that hid
    // anything under half the top score was removed 2026-10-26: one outlier with a
    // common word repeated 16 times hid all 96 real "big sur" hits.)
    function renderResults() {
      clear(resEl);
      if (!ALL.length) { resEl.appendChild(el('<div class="empty" style="padding:24px">' + esc(t("No matches.")) + '</div>')); return; }
      var shown = ALL.filter(visible).slice();
      shown.sort(sortMode === "newest"
        ? function (a, b) { return b.created_at - a.created_at; }
        : function (a, b) { return (b.score || 0) - (a.score || 0); });
      resEl.appendChild(el('<div class="search-count">' + esc(t("Results")) + ": " + shown.length + "</div>"));
      shown.forEach(function (r) {
        resEl.appendChild(el('<a class="search-hit" href="' + r.link + '">' +
          '<span class="hit-type t-' + r.type + '">' + typeLabel(r.type) + "</span>" +
          '<div class="hit-body"><div class="hit-title">' + highlight(r.title, terms) +
            (r.untranslated ? ' <span class="hit-untranslated">' + esc(t("(not yet translated)")) + "</span>" : "") + "</div>" +
          '<div class="hit-snip">' + highlight(r.snippet, terms) + "</div>" +
          '<div class="hit-meta">' + esc(r.author.name) + (r.forum ? " · " + esc(r.forum) : "") + " · " + ago(r.created_at) + "</div></div></a>"));
      });
    }
    function renderFacets(people, forums) {
      clearDynamicFacets();   // keep the pinned type filters (.facet-types) on top
      var ff = facetSection(t("Forums"), forums || [], function (s) { forumSel = s; renderResults(); });
      if (ff) facetEl.appendChild(ff);
      var exBox = null;
      var pf = facetSection(t("People"), (people || []).map(function (p) { return { id: p.id, name: p.name }; }),
        function (s) {
          // any People selection turns Experts-only OFF (mutually exclusive)
          peopleSel = s;
          if (expertsOnly) { expertsOnly = false; if (exBox) exBox.checked = false; }
          renderResults();
        });
      if (pf) {
        // FB-6b: "Experts only" sits at the top of the People facet, above its All,
        // defaults off, and is mutually exclusive with All/individuals — turning it on
        // unchecks them, turning it off checks them all.
        var exLab = el('<label class="chk facet-experts"><input type="checkbox"' + (expertsOnly ? " checked" : "") + '> <b>' + esc(t("Experts only")) + "</b></label>");
        exBox = exLab.querySelector("input");
        function setPeopleBoxes(on) {
          Array.prototype.forEach.call(pf.querySelectorAll('input[type="checkbox"]'), function (b) { if (b !== exBox) b.checked = on; });
        }
        exBox.addEventListener("change", function () {
          expertsOnly = exBox.checked;
          setPeopleBoxes(!expertsOnly);   // on -> uncheck All+people; off -> check them all
          peopleSel = null;               // people filter is "all" (and ignored while experts on)
          renderResults();
        });
        var fh = pf.querySelector(".facet-h");
        if (fh) fh.insertAdjacentElement("afterend", exLab); else pf.insertBefore(exLab, pf.firstChild);
        if (expertsOnly) setPeopleBoxes(false);   // experts on -> People boxes unchecked
        facetEl.appendChild(pf);
      }
    }
    // remove the dynamic Forums/People blocks but keep the pinned type filters
    function clearDynamicFacets() {
      Array.prototype.forEach.call(facetEl.querySelectorAll(".facet-block:not(.facet-types)"), function (n) { n.remove(); });
    }
    function run() {
      var q = input.value.trim();
      if (q.length < 2) { clear(resEl); clearDynamicFacets(); renderDerekOffer(""); try { history.replaceState(null, "", "/dcamp/search"); } catch (e) {} return; }
      // reflect the query in the URL so the search is shareable / bookmarkable.
      // replaceState (not go()) avoids re-triggering route()/viewSearch
      // — which would rebuild this view and steal focus mid-search.
      try { history.replaceState(null, "", "/dcamp/search/" + encodeURIComponent(q)); } catch (e) {}
      renderDerekOffer(q);   // #5: offer the answerbot for this query
      terms = q.replace(/[+\-"*()~<>]/g, " ").split(/\s+/).filter(function (t) { return t.length > 1; });
      var types = TYPES.filter(function (t) { return sel[t[0]]; }).map(function (t) { return t[0]; }).join(",");
      if (!types) {   // no type selected -> show nothing (mirrors All-off on Forums/People)
        ALL = []; peopleSel = null; forumSel = null; clearDynamicFacets(); renderResults(); return;
      }
      resEl.innerHTML = '<div class="empty" style="padding:24px">' + esc(t("Searching…")) + '</div>';
      api("search", { q: q, types: types, years: sinceYears }).then(function (d) {
        ALL = d.results; (ALL || []).forEach(function (o) { if (o.type === "message") cacheMsg(o); }); peopleSel = null; forumSel = null;
        expertSet = new Set((d.experts || []).map(String));   // #6b: authors flagged as experts
        if (ME && ME.id != null) expertSet.add(String(ME.id));   // FB-6b: always count myself, so I see my own posts
        renderFacets(d.people, d.forums); renderResults();
      }).catch(showError);
    }
    head.querySelector(".search-go").addEventListener("click", run);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); run(); } });
    if (q0) { input.value = q0; run(); }
    setTimeout(function () { input.focus(); }, 30);
  }

  // ---- language picker (top bar, right of Search) ------------------------
  function langName(code) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === code) return LANGS[i][1]; return code; }
  function setupLangMenu() {
    var chip = document.getElementById("lang-chip"), dd = document.getElementById("lang-dropdown");
    if (!chip || !dd) return;
    paintLangMenu();
    chip.addEventListener("click", function (e) {
      e.stopPropagation(); closeBell();
      ["lang-dropdown", "me-dropdown"].forEach(function (id) { var o = document.getElementById(id); if (o && o !== dd) o.classList.add("hidden"); });
      dd.classList.toggle("hidden");
    });
    document.addEventListener("click", function () { dd.classList.add("hidden"); });
  }
  function paintLangMenu() {
    var chip = document.getElementById("lang-chip"), dd = document.getElementById("lang-dropdown");
    if (!chip || !dd) return;
    chip.innerHTML = ic("globe");
    setIconLabel(chip, t("Language") + ": " + langName(LANG));
    clear(dd);
    // current language listed first, then the rest
    LANGS.slice().sort(function (a, b) { return (b[0] === LANG ? 1 : 0) - (a[0] === LANG ? 1 : 0); }).forEach(function (l) {
      var b = el('<button class="lang-item' + (l[0] === LANG ? " current" : "") + '">' +
        (l[0] === LANG ? ic("circle-dot") + " " : "") + esc(l[1]) + "</button>");
      b.addEventListener("click", function (e) { e.stopPropagation(); dd.classList.add("hidden"); if (l[0] !== LANG) switchLang(l[0]); });
      dd.appendChild(b);
    });
    // NOTE: no global "Show original text" toggle here. It duplicated the per-post
    // "originally in X / show in Y" control (addTrToggle) and, worse, conflicted with
    // it: turning it on set needTr()=false, which skipped translation AND therefore
    // the per-post toggle, stranding the reader (Chinese menus, English posts, no
    // switch). Post-level translation is per-post now; the language menu only picks
    // the interface language.
  }
  // ---- static UI string translation -------------------------------------
  // t("New message") returns the translated label for the current language, or
  // the English original until the (batched, cached) translation arrives.
  function t(s) {
    if (LANG === "en" || s == null) return s;
    if (T_MAP[s] != null) return T_MAP[s];
    if (!T_PENDING[s]) { T_PENDING[s] = 1; scheduleUiFetch(); }
    return s;
  }
  function scheduleUiFetch() {
    if (T_TIMER) return;
    T_TIMER = setTimeout(function () {
      T_TIMER = null;
      var strings = Object.keys(T_PENDING);
      if (!strings.length) return;
      T_PENDING = {};
      // Register + cache these phrases for the NEXT render — but never swap them into
      // the DOM asynchronously. The whole interface is localized blocking-with-progress
      // at boot (ensureUiTranslated); a phrase still missing here (a rarely-seen or
      // freshly-deployed label) shows its English source this render and is correct the
      // next time it's drawn — no flip behind the reader's eyes.
      api("ui_strings", { lang: LANG, strings: JSON.stringify(strings) }, "POST").then(function (r) {
        var m = r.map || {};
        Object.keys(m).forEach(function (k) { T_MAP[k] = m[k]; });
      }).catch(function () {});
    }, 60);
  }
  // Switch to the chosen language's subdomain, staying logged in. We go through
  // the server's /langswitch endpoint (on the current host) rather than jumping
  // straight to the new host: /langswitch hands our login off to the target host
  // via a one-time token, so host-only cookies follow us and we aren't asked to
  // log in again. The server computes the target host (en = no prefix, otherwise
  // "lang." in front, current lang stripped). The #hash is appended last so the
  // browser carries it across the redirect chain to the final page.
  function switchLang(code) {
    var orig = location.pathname + location.search;
    location.href = "/langswitch?lang=" + encodeURIComponent(code) +
      "&orig=" + encodeURIComponent(orig) + location.hash;
  }

  // ---- account dropdown (top-right name) ---------------------------------
  function setupMeMenu() {
    var chip = document.getElementById("me-chip"), dd = document.getElementById("me-dropdown");
    if (!chip || !dd) return;
    paintMeMenu();
    chip.addEventListener("click", function (e) {
      e.stopPropagation(); closeBell();
      ["lang-dropdown", "me-dropdown"].forEach(function (id) { var o = document.getElementById(id); if (o && o !== dd) o.classList.add("hidden"); });
      dd.classList.toggle("hidden");
    });
    document.addEventListener("click", function () { dd.classList.add("hidden"); });
  }
  function paintMeMenu() {
    paintMeChip();
    var dd = document.getElementById("me-dropdown"); if (!dd) return;
    clear(dd);
    var items = [[ic("gear") + " " + esc(t("My settings")), openSettings]];
    // clears the unread counts on every forum, the chat room, your DMs and the bell
    items.push([ic("check") + " " + esc(t("Mark all read")), function () { markAllRead("all"); }]);
    if (IS_DADMIN) {
      items.push([ic("shield-halved") + " " + esc(t("Adminland")), function () { go("/adminland"); }]);
    }
    // real links, so modifier clicks open a tab and the native apps can open them in a
    // browser without leaving dcamp (Jeff's SPA-improvements.md)
    // passkeys (Face ID / fingerprint) and Google / Apple sign-in, once switched on (lib/signin.tcl)
    if (window.DCAMP_PASSKEYS) items.push([ic("fingerprint") + " " + esc(t("Sign-in methods")), "/support/signin/"]);
    items.push([ic("arrow-left") + " " + esc(t("Go back to /support")), "/support/"]);
    items.push([ic("mug-hot") + " " + esc(t("Decent Website")), "/"]);   // Clyde, dcamp 11670
    // entries added by the member's dcamp modules
    MODS.menu.forEach(function (x) {
      items.push([ic(x.icon) + " " + esc(x.label), function () { if (x.href) go(x.href); else modCall(x.mod, x.fn, []); }]);
    });
    items.push([ic("door-open") + " " + esc(t("Log out")), function () {
      api("auth_logout", {}, "POST").then(showLoggedOut).catch(showLoggedOut);
    }]);
    items.forEach(function (it) {
      if (typeof it[1] === "string") {
        var a = el('<a class="me-item" href="' + esc(it[1]) + '">' + it[0] + "</a>");
        a.addEventListener("click", function (e) { e.stopPropagation(); dd.classList.add("hidden"); });   // the link does the rest
        dd.appendChild(a); return;
      }
      var b = el('<button class="me-item">' + it[0] + "</button>");
      b.addEventListener("click", function (e) { e.stopPropagation(); dd.classList.add("hidden"); it[1](); });
      dd.appendChild(b);
    });
  }
  // top-bar controls are icon-only; the (translated) name lives in the tooltip
  // and aria-label instead of visible text.
  function setIconLabel(node, label) { node.title = label; node.setAttribute("aria-label", label); }
  function paintTopLinks() {
    var sl = document.getElementById("search-link"); if (sl) { sl.innerHTML = ic("magnifying-glass"); setIconLabel(sl, t("Search")); }
    var hl = document.getElementById("help-link"); if (hl) { hl.innerHTML = ic("circle-question"); setIconLabel(hl, t("Help")); }
  }
  function paintMeChip() {
    var chip = document.getElementById("me-chip"); if (!chip || !ME) return;
    chip.innerHTML = avatar(ME, "sm");
    setIconLabel(chip, t("Your account") + ": " + (ME.name || ""));
  }
  // repaint persistent top-bar chrome (which route() doesn't rebuild) + the view
  function repaintChrome() {
    paintTopLinks();
    paintMeMenu(); paintLangMenu(); dispatch(CUR_TOKEN);
  }
  // navigate to the My-settings page (its own URL, #/settings) — kept as a thin
  // shim so the me-menu and the "edit your location" link work unchanged.
  function openSettings() { go("/settings"); }

  // Searchable country combobox: type to filter by full country name, stores the
  // 2-letter ISO code. Uses the global `countries` map (code -> name) from
  // /js/data/countries.js (loaded in index.adp). getCode()/setCode() drive load+save.
  function makeCountryPicker(initialCode) {
    var MAP = window.countries || {};
    var LIST = Object.keys(MAP).map(function (c) { return { code: c, name: MAP[c] }; })
      .sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    var byName = {}; LIST.forEach(function (c) { byName[c.name.toLowerCase()] = c.code; });
    var wrap = el('<div class="country-pick"></div>');
    var input = el('<input class="input country-input" autocomplete="off" placeholder="' + esc(t("Search country…")) + '">');
    var menu = el('<div class="country-menu hidden"></div>');
    wrap.appendChild(input); wrap.appendChild(menu);
    var current = "";
    function nameFor(code) { return (code && MAP[code]) ? MAP[code] : ""; }
    function commit(code) { current = code || ""; input.value = nameFor(current); }
    function render(q) {
      clear(menu);
      q = (q || "").trim().toLowerCase();
      var list = LIST.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) >= 0 || c.code.toLowerCase() === q; }).slice(0, 60);
      list.forEach(function (c) {
        var it = el('<div class="country-it"><span>' + esc(c.name) + '</span><span class="cc">' + c.code + '</span></div>');
        it.addEventListener("mousedown", function (e) { e.preventDefault(); commit(c.code); menu.classList.add("hidden"); });
        menu.appendChild(it);
      });
      menu.classList.toggle("hidden", !list.length);
    }
    input.addEventListener("focus", function () { input.select(); render(""); });
    input.addEventListener("input", function () { render(input.value); });
    input.addEventListener("blur", function () {
      setTimeout(function () {
        var v = input.value.trim();
        if (!v) current = "";
        else if (byName[v.toLowerCase()]) commit(byName[v.toLowerCase()]);
        else input.value = nameFor(current);   // ignore unmatched partial typing
        menu.classList.add("hidden");
      }, 160);
    });
    commit(initialCode);
    return { el: wrap, getCode: function () { return current; }, setCode: commit };
  }

  // VIEW: My settings — a normal in-app page (not a modal), at #/settings.
  function viewSettings() {
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("My settings") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + esc(t("My settings")) + '</h1>' +
      '<div class="sub">' + esc(t("Your profile, location, notifications and account.")) + '</div></div></div>'));
    // NB: one root element — el() only keeps the first child of a multi-root string
    var node = el(
      '<div class="set-page">' +
      // Your ids — visible to everyone (not just admins), so you always know which
      // dcamp person you're logged in as (the id others @mention) and your user id.
      '<div class="field"><label>' + esc(t("Your ids")) + '</label>' +
      '<div class="set-loc-hint">' + esc(t("dcamp id")) + ' <b>' + esc(String(ME ? ME.id : "")) + '</b>' +
        // #11/FB-11: the decent id links to /support/; resolved from the member's
        // email server-side so it shows even for an admin with no /support login.
        (MY_USERID ? ' · ' + esc(t("decent user id")) + ' <a class="em" href="https://decentespresso.com/support/" target="_blank" rel="noopener"><b>' + esc(String(MY_USERID)) + '</b></a>' : '') + '</div></div>' +
      '<hr class="set-sep">' +
      // FB-13: editable email — changes it in BOTH dcamp and your Decent account.
      '<div class="field"><label>' + esc(t("Email address")) + '</label>' +
      '<div class="set-email-row"><input class="input" id="set-email" type="email"><button class="btn subtle small" id="set-email-save">' + esc(t("Change email")) + "</button>" +
        // Decent admins: quick link to choose which dcamp member this admin login
        // acts as (impersonation in /admin/ never changes it inside dcamp).
        (IS_ADMIN ? '<a class="btn subtle small" href="#/adminland/identity">' + ic("id-badge") + " " + esc(t("dcamp identity")) + "</a>" : "") + "</div>" +
      '<div class="set-loc-hint">' + esc(t("Used for dcamp and your Decent account — changing it updates both.")) + "</div></div>" +
      '<hr class="set-sep">' +
      // #12: light / dark / system appearance
      '<div class="field"><label>' + esc(t("Appearance")) + '</label>' +
      '<div class="theme-seg" id="set-theme">' +
        '<button type="button" data-theme-val="light">' + ic("sun-bright") + " " + esc(t("Light")) + "</button>" +
        '<button type="button" data-theme-val="dark">' + ic("moon") + " " + esc(t("Dark")) + "</button>" +
        '<button type="button" data-theme-val="system">' + ic("circle-half-stroke") + " " + esc(t("System")) + "</button>" +
      '</div></div>' +
      '<hr class="set-sep">' +
      '<div class="field"><label for="set-name">' + esc(t("Display name")) + '</label><input class="input" id="set-name"></div>' +
      '<hr class="set-sep">' +
      '<div class="field"><label for="set-about">' + esc(t("About me")) + '</label><textarea class="input" id="set-about" rows="2" placeholder="' + esc(t("A short line about you")) + '"></textarea></div>' +
      '<hr class="set-sep">' +
      '<div class="field"><label>' + esc(t("Your location")) + '</label>' +
      '<div class="set-loc-hint">' + esc(t("Used to suggest local forums for you.")) + "</div>" +
      '<div class="set-loc-row"><div class="set-loc-country" id="set-loc-country-pick"></div>' +
      '<input class="input set-loc-city" id="set-loc-city" placeholder="' + esc(t("City")) + '"></div>' +
      (CAN_POST ? '<label class="set-loc-show"><input type="checkbox" id="set-loc-show"> ' + esc(t("Show my city & country on my profile card")) + "</label>" : "") +
      "</div>" +
      '<hr class="set-sep">' +
      '<div class="field"><label>' + esc(t("Basecamp account")) + '</label><div class="set-bc-row"></div></div>' +
      '<hr class="set-sep">' +
      '<div class="field"><label>' + esc(t("Summaries by email")) + '</label>' +
      '<div class="set-sum-status" id="set-sum-status"><div class="notif-loading">' + esc(t("Loading…")) + "</div></div>" +
      '<button class="btn subtle small set-sum-btn" id="set-sum-open" style="margin-top:8px">' + ic("receipt") + " " + esc(t("Manage email summaries…")) + "</button></div>" +
      '<hr class="set-sep">' +
      '<div class="field"><label>' + esc(t("Notifications")) + '</label>' +
      '<div class="set-notif-hint">' + esc(t("Choose what to be notified about, and how. Popups appear in dcamp while you’re using it; emails go to your account address.")) + "</div>" +
      '<div class="notif-matrix" id="set-notif"><div class="notif-loading">' + esc(t("Loading…")) + "</div></div></div>" +
      '<hr class="set-sep">' +
      '<div class="field"><label>' + esc(t("Your picture / emoji")) + '</label>' +
      '<div class="set-ava-row"></div>' +
      '<label class="btn subtle small set-ava-btn">' + esc(t("Upload a picture…")) + '<input type="file" id="set-ava-file" accept="image/*" hidden></label>' +
      "</div>" +
      '<hr class="set-sep">' +
      '<div class="field"><label>' + esc(t("Muted people")) + '</label>' +
      '<div class="set-loc-hint">' + esc(t("People you’ve muted. Their posts, comments, chat and direct messages are hidden from you, and they can’t notify you. Click the minus to unmute someone.")) + "</div>" +
      '<div class="muted-list" id="set-muted"><div class="notif-loading">' + esc(t("Loading…")) + "</div></div></div>" +
      '<hr class="set-sep">' +
      '<div class="field"><label>' + esc(t("Optional features")) + '</label><div class="dcm-panel" id="set-mods"></div></div>' +
      '<hr class="set-sep">' +
      '<div class="field"><label>' + esc(t("Close account")) + '</label>' +
      '<div class="set-loc-hint">' + esc(t("Closing your account removes you from @mention and direct-message searches and the member list. Your posts, comments and messages are kept — nothing is deleted — and you can reopen your account any time by logging into dcamp again.")) + "</div>" +
      '<button class="btn subtle small" id="set-close" style="margin-top:8px;color:#c0392b">' + ic("user-slash") + " " + esc(t("Close my account…")) + "</button>" +
      "</div>" +
      '<hr class="set-sep">' +
      '<div class="composer-actions" style="margin-top:16px">' +
      '<button class="btn primary" id="set-save">' + esc(t("Save")) + '</button>' +
      '<button class="btn subtle" id="set-cancel">' + esc(t("Cancel")) + '</button></div>' +
      "</div>");
    app.appendChild(node);
    modsSettingsPanel(node.querySelector("#set-mods"));
    node.querySelector("#set-name").value = ME.name || "";
    node.querySelector("#set-about").value = ME.about || "";
    var countryPicker = makeCountryPicker("");
    node.querySelector("#set-loc-country-pick").appendChild(countryPicker.el);
    // Basecamp link section
    var bcRow = node.querySelector(".set-bc-row");
    function paintBC() {
      clear(bcRow);
      if (BC_LINKED) {
        bcRow.appendChild(el('<span class="bc-linked">' + ic("check") + " " + esc(t("Linked")) + "</span>"));
        var unl = el('<button class="btn subtle small bc-unlink-btn">' + esc(t("Unlink")) + "</button>");
        unl.addEventListener("click", function () {
          api("bc_unlink", {}, "POST").then(function () { BC_LINKED = false; paintBC(); }).catch(showError);
        });
        bcRow.appendChild(unl);
        // show the linked Basecamp identity (name / email / id) — helps debug DM sync
        if (BC_PERSON_ID || BC_NAME || BC_EMAIL) {
          bcRow.appendChild(el('<div class="bc-meta">' +
            (BC_NAME ? "<div>" + esc(BC_NAME) + "</div>" : "") +
            (BC_EMAIL ? "<div>" + esc(BC_EMAIL) + "</div>" : "") +
            (BC_PERSON_ID ? '<div class="bc-meta-id">' + esc(t("Basecamp ID")) + ": " + esc(String(BC_PERSON_ID)) + "</div>" : "") +
            "</div>"));
        }
      } else if (BC_EXPIRED) {
        var noAcc = (BC_LINK_ERROR === "no_access");
        bcRow.appendChild(el('<span class="bc-expired">' + ic("triangle-exclamation") + " " + esc(noAcc ? t("No access") : t("Expired")) + "</span>"));
        var ren = el('<button class="btn bc-link-btn">' + ic("link") + " " + esc(noAcc ? t("Link again") : t("Renew Basecamp login")) + "</button>");
        ren.addEventListener("click", function () {
          ren.disabled = true;
          bcLinkStart(function (e) { ren.disabled = false; showError(e); });
        });
        bcRow.appendChild(ren);
        var unx = el('<button class="btn subtle small bc-unlink-btn">' + esc(t("Unlink")) + "</button>");
        unx.addEventListener("click", function () {
          api("bc_unlink", {}, "POST").then(function () { BC_LINKED = false; BC_EXPIRED = false; paintBC(); paintBcExpiredBanner(); }).catch(showError);
        });
        bcRow.appendChild(unx);
        bcRow.appendChild(el('<div class="bc-hint">' + esc(noAcc
          ? t("The Basecamp account you linked can\u2019t open Decent\u2019s Basecamp. Link again with the Basecamp account you use for Decent.")
          : t("Basecamp no longer accepts your saved login, so your pings and bookmarks have stopped syncing. Renew it by signing in to Basecamp again.")) + "</div>"));
      } else {
        var lnk = el('<button class="btn bc-link-btn">' + ic("link") + " " + esc(t("Link your Basecamp account")) + "</button>");
        lnk.addEventListener("click", function () {
          lnk.disabled = true;
          bcLinkStart(function (e) { lnk.disabled = false; showError(e); });
        });
        bcRow.appendChild(lnk);
        bcRow.appendChild(el('<div class="bc-hint">' + esc(t("Import your Basecamp pings into your Direct Messages, use your Basecamp avatar, and your dcamp posts and comments are automatically sent to Basecamp too.")) + "</div>"));
      }
    }
    paintBC();
    // Summaries by email: show which email summaries you're currently signed up
    // for (period + sources), with a button to the full Summaries page to change
    // them.  Reads the same summary_prefs_get the Summaries page saves.
    var sumStatus = node.querySelector("#set-sum-status");
    node.querySelector("#set-sum-open").addEventListener("click", function () { go("/summaries"); });
    function sumSourceNames(tokens) {
      return tokens.map(function (tk) {
        if (tk === "chat") return t("Chat Room");
        var p = (PROJECTS || []).filter(function (x) { return String(x.id) === String(tk); })[0];
        return p ? t(p.name) : null;
      }).filter(Boolean);
    }
    api("summary_prefs_get").then(function (p) {
      clear(sumStatus);
      var on = p && p.email_enabled == 1;
      var srcs = ((p && p.sources) || "").split(",").filter(Boolean);
      var names = sumSourceNames(srcs);
      if (on && names.length) {
        var cadence = { day: t("Daily"), week: t("Weekly"), month: t("Monthly") }[p.period || "week"] || t("Weekly");
        sumStatus.appendChild(el('<div class="set-sum-on">' + ic("circle-check") + " " +
          esc(t("You're signed up for email summaries.")) + "</div>"));
        sumStatus.appendChild(el('<div class="set-loc-hint">' + esc(cadence) + " · " + esc(names.join(", ")) + "</div>"));
      } else {
        sumStatus.appendChild(el('<div class="set-loc-hint">' + esc(t("You're not signed up for any summaries by email.")) + "</div>"));
      }
    }).catch(function () {
      sumStatus.innerHTML = '<div class="notif-loading">' + esc(t("Couldn’t load your summary settings.")) + "</div>";
    });
    // Notification preferences: a matrix of notification types (rows) × channels
    // (Email / Popup columns).  Built from notif_prefs_get (which returns the
    // person's saved set, or the server defaults if they've never saved).
    var notifBox = node.querySelector("#set-notif");
    function notifLabel(k) {
      switch (k) {
        case "mention": return t("When someone @mentions me");
        case "dm": return t("When someone sends me a direct message");
        case "comment_own": return t("When someone comments on a message I wrote");
        case "comment_followed": return t("When someone comments on a thread I’ve commented on");
        default: return k;
      }
    }
    function buildNotifMatrix(pref) {
      clear(notifBox);
      var types = pref.types || ["mention", "dm", "comment_own", "comment_followed"];
      var email = pref.email || [], popup = pref.popup || [];
      notifBox.appendChild(el('<div class="notif-row notif-head"><span class="notif-label"></span>' +
        '<span class="notif-col" id="nf-col-email">' + ic("envelope") + " " + esc(t("Email")) + "</span>" +
        '<span class="notif-col" id="nf-col-popup">' + ic("bell") + " " + esc(t("Popup")) + "</span></div>"));
      // screen readers name each checkbox by its row and column ("When someone @mentions me, Email")
      types.forEach(function (k) {
        var row = el('<div class="notif-row"><span class="notif-label" id="nf-row-' + k + '">' + esc(notifLabel(k)) + "</span>" +
          '<span class="notif-col"><input type="checkbox" class="notif-cb" data-style="email" data-kind="' + k + '" aria-labelledby="nf-row-' + k + ' nf-col-email"' + (email.indexOf(k) >= 0 ? " checked" : "") + "></span>" +
          '<span class="notif-col"><input type="checkbox" class="notif-cb" data-style="popup" data-kind="' + k + '" aria-labelledby="nf-row-' + k + ' nf-col-popup"' + (popup.indexOf(k) >= 0 ? " checked" : "") + "></span></div>");
        notifBox.appendChild(row);
      });
      // New topics in the bell: popup-only. Two boxes map to three choices --
      // all boards / all except Problems / off; the Problems row only shows to
      // people who can see that board.
      var nt = pref.newthread || "off";
      notifBox.appendChild(el('<div class="notif-row"><span class="notif-label" id="nf-row-nt">' + esc(t("When someone starts a new topic")) + "</span>" +
        '<span class="notif-col"></span><span class="notif-col"><input type="checkbox" class="notif-nt" aria-labelledby="nf-row-nt nf-col-popup"' + (nt !== "off" ? " checked" : "") + "></span></div>"));
      if (pref.can_problems) {
        notifBox.appendChild(el('<div class="notif-row notif-sub"><span class="notif-label" id="nf-row-ntprob">' + esc(t("…including new Problems")) + "</span>" +
          '<span class="notif-col"></span><span class="notif-col"><input type="checkbox" class="notif-nt-prob" aria-labelledby="nf-row-ntprob nf-col-popup"' + (nt === "all" ? " checked" : "") + (nt === "off" ? " disabled" : "") + "></span></div>"));
        var ntBox = notifBox.querySelector(".notif-nt"), probBox = notifBox.querySelector(".notif-nt-prob");
        ntBox.addEventListener("change", function () { probBox.disabled = !ntBox.checked; if (!ntBox.checked) probBox.checked = false; });
      }
    }
    api("notif_prefs_get").then(buildNotifMatrix).catch(function () {
      notifBox.innerHTML = '<div class="notif-loading">' + esc(t("Couldn’t load notification settings.")) + "</div>";
    });
    // Muted people: each row is an avatar + name + a minus button that unmutes.
    var mutedBox = node.querySelector("#set-muted");
    function renderMuted(people) {
      clear(mutedBox);
      if (!people.length) {
        mutedBox.appendChild(el('<div class="muted-empty">' + esc(t("You haven’t muted anyone.")) + "</div>"));
        return;
      }
      people.forEach(function (p) {
        var row = el('<div class="muted-row">' + avatar(p, "") +
          '<span class="muted-name">' + esc(p.name || "—") + "</span></div>");
        var rm = el('<button class="btn subtle small muted-rm" title="' + esc(t("Unmute")) + '">' + ic("minus") + "</button>");
        rm.addEventListener("click", function () {
          rm.disabled = true;
          api("person_unmute", { id: p.id }, "POST").then(function () {
            row.remove();
            if (!mutedBox.querySelector(".muted-row")) renderMuted([]);
            toast(t("Unmuted."));
          }).catch(function (e) { rm.disabled = false; showError(e); });
        });
        row.appendChild(rm);
        mutedBox.appendChild(row);
      });
    }
    api("person_mutes").then(function (d) { renderMuted((d && d.people) || []); }).catch(function () {
      mutedBox.innerHTML = '<div class="notif-loading">' + esc(t("Couldn’t load your muted list.")) + "</div>";
    });
    // detected location (from the DE1 shipping address) — editable, internal-only
    api("location_get").then(function (l) {
      if (l && l.located) {
        countryPicker.setCode(l.country_code || "");
        node.querySelector("#set-loc-city").value = l.city || "";
      }
      var showCb = node.querySelector("#set-loc-show");
      if (showCb) showCb.checked = !l || l.show_location != 0;   // default on
    }).catch(function () {});
    var avaRow = node.querySelector(".set-ava-row");
    var newImg = ME.avatar_img || "";
    function paintAva() {
      clear(avaRow);
      avaRow.appendChild(el(avatar({ avatar_img: newImg, avatar_color: ME.avatar_color, initials: ME.initials, name: ME.name }, "lg")));
    }
    paintAva();
    node.querySelector("#set-ava-file").addEventListener("change", function (e) {
      var file = e.target.files[0]; if (!file) return;
      uploadFile(file).then(function (r) { newImg = r.url; paintAva(); }).catch(showError);
    });
    node.querySelector("#set-cancel").addEventListener("click", function () { go("/"); });
    // #12: appearance segmented control — reflect current choice + apply live
    (function () {
      var seg = node.querySelector("#set-theme");
      if (!seg) return;
      function paint() {
        var cur = curTheme();
        Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b) {
          b.classList.toggle("active", b.getAttribute("data-theme-val") === cur);
        });
      }
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b) {
        b.addEventListener("click", function () { setTheme(b.getAttribute("data-theme-val")); paint(); });
      });
      paint();
    })();
    // FB-13: editable email (updates dcamp + Decent account)
    (function () {
      var inp = node.querySelector("#set-email"), btn = node.querySelector("#set-email-save");
      if (!inp || !btn) return;
      inp.value = MY_EMAIL || "";
      btn.addEventListener("click", function () {
        var v = inp.value.trim();
        if (!v || v === (MY_EMAIL || "")) return;
        btn.disabled = true;
        api("email_change", { email: v }, "POST").then(function (r) {
          btn.disabled = false; MY_EMAIL = r.email || v; inp.value = MY_EMAIL; toast(t("Email updated"));
        }).catch(function (e) { btn.disabled = false; showError(e); });
      });
    })();
    node.querySelector("#set-close").addEventListener("click", function () {
      if (!confirm(t("Close your account? You’ll be removed from @mentions, direct-message search and the member list. Nothing is deleted — you can reopen it any time by logging into dcamp again."))) return;
      var b = document.getElementById("set-close"); b.disabled = true;
      api("account_close", {}, "POST").then(function () {
        clear(app);
        setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("My settings") }]);
        app.appendChild(el('<div class="empty" style="max-width:520px;margin:48px auto;text-align:center">' +
          ic("circle-check") +
          '<h2 style="margin:14px 0 8px">' + esc(t("Your account is closed")) + "</h2>" +
          '<div style="color:var(--muted);line-height:1.5">' + esc(t("You’ve been removed from @mention and direct-message searches and the member list. Nothing has been deleted — you can reopen your account any time by simply logging into dcamp again in the future.")) + "</div></div>"));
      }).catch(function (e) { b.disabled = false; showError(e); });
    });
    node.querySelector("#set-save").addEventListener("click", function () {
      var nm = node.querySelector("#set-name").value.trim();
      var ab = node.querySelector("#set-about").value.trim();
      var cc = countryPicker.getCode();
      var city = (node.querySelector("#set-loc-city").value || "").trim();
      var setPayload = { name: nm, avatar_img: newImg, about: ab };
      var showCb = node.querySelector("#set-loc-show");
      if (showCb) setPayload.show_location = showCb.checked ? "1" : "0";
      var saves = [api("settings_save", setPayload, "POST")];
      if (cc) { saves.push(api("location_save", { country: cc, city: city }, "POST")); }
      // only persist notification prefs if the matrix actually loaded (else we'd
      // wipe them to all-off from an empty/never-rendered matrix)
      if (node.querySelector(".notif-cb")) {
        var emailKinds = [], popupKinds = [];
        Array.prototype.forEach.call(node.querySelectorAll(".notif-cb"), function (cb) {
          if (!cb.checked) return;
          (cb.getAttribute("data-style") === "email" ? emailKinds : popupKinds).push(cb.getAttribute("data-kind"));
        });
        var ntCb = node.querySelector(".notif-nt"), probCb = node.querySelector(".notif-nt-prob");
        var newthread = !ntCb ? "" : !ntCb.checked ? "off" : (probCb && !probCb.checked) ? "noproblems" : "all";
        saves.push(api("notif_prefs_save", { email: emailKinds.join(","), popup: popupKinds.join(","), newthread: newthread }, "POST"));
      }
      Promise.all(saves).then(function () {
        location.href = "/dcamp/";   // reload at home (refreshes name/avatar in the topbar)
      }).catch(showError);
    });
  }
  // copy a permanent dcamp link (internal token like "#/message/12") to the clipboard,
  // as the clean URL when we can resolve the slug (else the legacy #/ URL, still valid)
  function copyLink(hash) {
    var path = tokenToPath(hash);
    var url = path ? (location.origin + path) : (location.origin + "/support/dcamp/" + hash);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { toast(t("Link copied")); }).catch(function () { window.prompt(t("Copy this link:"), url); });
    } else { window.prompt(t("Copy this link:"), url); }
  }
  // ⌘/Ctrl+Enter in a Trix editor triggers the submit action
  function bindCmdEnter(editor, fn) {
    editor.trix.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); fn(); }
    });
  }
  // Make a composer Escape-aware so Escape leaves the page even though the
  // composer has focus (the global Escape handlers bail when typing). In DM /
  // chat the composer auto-focuses, so Escape would otherwise do nothing.
  // Drafts persist (draftWire), so navigating away is non-destructive. If a
  // @mention popup is open, Escape closes that first (handled by attachMentions).
  // Escape navigation = browser back, everywhere. The thread/subpage/composer
  // Escape handlers all funnel through here so Escape unwinds history the same
  // way the browser Back button does, instead of jumping to a computed destination.
  function goBack() { history.back(); }
  function composerEscape(editor, back) {
    if (!editor || !editor.trix) return;
    editor.trix.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (document.querySelector(".mention-pop")) return;   // mention popup: its own Esc closes it
      if (CUR_POP) return;                                   // popover open -> let it close first
      if (LB.el && !LB.el.classList.contains("hidden")) return;   // lightbox open
      if (!overlay.classList.contains("hidden")) return;    // modal open
      e.preventDefault(); back();
    });
  }
  // default "summarize past N days" = days since this user last visited (1..30)
  function defaultSummaryDays(lastVisit) {
    if (!lastVisit) return 7;
    var d = Math.ceil((Date.now() / 1000 - lastVisit) / 86400);
    return Math.max(1, Math.min(30, d));
  }

  // ---- collapsible summary categories -----------------------------------
  // Every summary is Markdown "## Heading" sections (rendered as .sum-h divs by
  // dcamp_summary_to_html), e.g. one per forum ("Problems", "General Forum", …).
  // We let the reader fold any category away with a caret, and remember which
  // categories are folded in a cookie (keyed by the heading text) so future
  // summaries — on any page — open with the same sections collapsed.
  var SUM_COLLAPSE_COOKIE = "dcamp_sum_collapsed";
  function catKey(s) { return (s || "").replace(/\s+/g, " ").trim().toLowerCase(); }
  function collapsedCats() {
    try { return JSON.parse(getCookie(SUM_COLLAPSE_COOKIE) || "{}") || {}; } catch (e) { return {}; }
  }
  function setCatCollapsed(key, collapsed) {
    var set = collapsedCats();
    if (collapsed) set[key] = 1; else delete set[key];
    var json = JSON.stringify(set);
    setCookie(SUM_COLLAPSE_COOKIE, json);
    prefPush(SUM_COLLAPSE_COOKIE, json);
  }
  // Wrap each .sum-h heading (+ the content up to the next heading) in a
  // collapsible .sum-section, add a caret toggle, and apply the saved state.
  function collapsifySummary(root) {
    if (!root) return;
    var heads = root.querySelectorAll(".sum-h");
    if (!heads.length) return;
    var saved = collapsedCats();
    Array.prototype.forEach.call(heads, function (h) {
      if (h.closest(".sum-section")) return;   // already processed
      var key = catKey(h.textContent);
      var section = document.createElement("div");
      section.className = "sum-section";
      h.parentNode.insertBefore(section, h);
      section.appendChild(h);                  // heading moves into the section
      var body = el('<div class="sum-section-body"></div>');
      var n = section.nextSibling;             // everything up to the next .sum-h is this section's body
      while (n && !(n.nodeType === 1 && n.classList && n.classList.contains("sum-h"))) {
        var next = n.nextSibling;
        body.appendChild(n);
        n = next;
      }
      section.appendChild(body);
      h.classList.add("sum-h-toggle");
      h.insertAdjacentHTML("afterbegin", ic("chevron-down", "sum-caret"));
      section.classList.toggle("collapsed", !!saved[key]);
      h.addEventListener("click", function (e) {
        if (e.target.closest("a")) return;     // don't hijack clicks on links in the heading
        var c = !section.classList.contains("collapsed");
        section.classList.toggle("collapsed", c);
        setCatCollapsed(key, c);
      });
    });
  }
  // Streamed generate for a ✨ Summarize button: start a background job and poll,
  // showing a progress bar + "Reading/Writing" status while it runs, then hand the
  // finished payload (summary/mine/days) to onDone. Mirrors the /summaries streamer.
  // action = home_summary|forum_summary|thread_summary|chat_summary; params carries
  // that action's ids (project_id/id/room) plus days.
  function streamSummarize(action, params, outEl, onDone, onFail) {
    outEl.innerHTML = '<div class="summary-prog"><div class="sum-prog-status">' + esc(t("Summarizing…")) +
      '</div><div class="sum-prog-track"><div class="sum-prog-bar"></div></div></div><div class="summary-live"></div>';
    var statusEl = outEl.querySelector(".sum-prog-status"), barEl = outEl.querySelector(".sum-prog-bar"), liveEl = outEl.querySelector(".summary-live");
    // render the partial summary as it streams in (mine block + running summary)
    function paint(d) {
      if (!liveEl) return;
      var html = "";
      if (d.mine) html += '<div class="summary-box mine"><div class="summary-h">' + esc(t("You were mentioned:")) + "</div>" + d.mine + "</div>";
      if (d.summary) html += '<div class="summary-box"><div class="summary-h">' + esc(t("Summary")) + "</div>" + d.summary + "</div>";
      liveEl.innerHTML = html;
    }
    // NB: send the summary type as `kind`, NOT `action` — api() already uses the
    // `action` form field for the endpoint name ("summary1_stream_start"), so a
    // second `action` here would overwrite it and the server would dispatch to the
    // wrong handler (the sync forum_summary), returning a summary with no token →
    // "couldn't be started".
    api("summary1_stream_start", Object.assign({ kind: action }, params), "POST").then(function (s) {
      if (!s || !s.token) { onFail(new Error(t("The summary couldn't be started — please try again."))); return; }
      var tries = 0, creep = 8;
      var poll = setInterval(function () {
        if (++tries > 430) { clearInterval(poll); onFail(new Error(t("The summary is taking too long — please try again."))); return; }   // ~5min ceiling @700ms
        api("summary1_stream_poll", { token: s.token }).then(function (d) {
          if (!d) return;
          if (d.done) {
            clearInterval(poll);
            if (d.ok === false || d.error) { onFail(new Error(d.error || t("Summary failed"))); return; }
            onDone(d); return;
          }
          var multi = d.n > 1;   // home page = many forums; forum/thread/chat = single call
          if (multi) { if (barEl) barEl.style.width = Math.max(6, +d.pct || 0) + "%"; }
          else { creep = Math.min(92, creep + 4); if (barEl) barEl.style.width = creep + "%"; }
          if (statusEl) {
            if (multi && d.label) {
              // "Reading General Forum… (2 of 6)" — names the forum being worked on
              statusEl.textContent = (d.phase === "writing" ? t("Writing") : t("Reading")) + " " + d.label + " (" + d.idx + " " + t("of") + " " + d.n + ")";
            } else {
              var words = d.chars ? Math.round(d.chars / 6) : 0;   // rough words-so-far, a liveness signal
              statusEl.textContent = (d.phase === "writing" ? t("Writing your summary…") : t("Reading the discussion…")) +
                (words ? "  (" + words + " " + t("words so far") + ")" : "");
            }
          }
          paint(d);
        }).catch(function (e) { clearInterval(poll); onFail(e); });
      }, 700);
    }).catch(function (e) { onFail(e); });
  }

  // ===== recent-activity feed (the "Recent activity" panel + sidebar view) =====
  // A Basecamp-style personal feed of what happened involving you (mentions,
  // comments on threads you follow, DMs, …).  Behaves like a summary: a button
  // beside "Summarize" that shows the list inline, plus a "Show in sidebar"
  // button that pins it into the same left sidebar. Backed by the activity_feed
  // API (dcamp_activity_feed_json over the dcamp_notifs inbox).
  function activityBadgeIcon(kind) {
    var map = { mention: "at", dm: "envelope", chat: "comments", newthread: "bullhorn", boostsum: "heart", moved: "shuffle" };
    return ic(map[kind] || "reply");
  }
  // normalise a notif kind to a badge colour class (comment_own/comment_followed → comment)
  function activityKindClass(kind) {
    if (kind === "comment_own" || kind === "comment_followed") return "comment";
    if (kind === "boostsum") return "boost";
    return kind || "comment";
  }
  function activityWhen(ts) {
    if (!ts) return "";
    return (Date.now() / 1000 - ts < 86400) ? ago(ts) : new Date(ts * 1000).toLocaleDateString();
  }
  function activityRowHtml(it) {
    var isMention = it.kind === "mention";
    var isReply = (it.kind === "comment_own" || it.kind === "comment_followed");
    var title = it.subject || (it.actor && it.actor.name) || "";
    var prefix = isMention ? '<span class="act-mention">' + esc(t("@mentioned you in:")) + "</span> "
               : (isReply ? esc(t("Re:")) + " " : "");
    var more = (it.more > 0) ? ' <span class="act-more">+' + it.more + " " + esc(t("more")) + "</span>" : "";
    var sub = esc(activityWhen(it.created_at)) + (it.actor && it.actor.name ? " · " + esc(it.actor.name) : "");
    // the reaction roundup spans many posts: open the Reactions page, not just the latest post
    var href = it.kind === "boostsum" ? "#/reactions" : (it.route || "#/");
    return '<a class="act-row' + (it.read ? "" : " unread") + '" href="' + esc(href) + '" data-kind="' + esc(it.kind || "") + '">' +
      '<span class="act-av">' + avatar(it.actor, "") + '<span class="act-badge act-badge-' + esc(activityKindClass(it.kind)) + '">' + activityBadgeIcon(it.kind) + "</span></span>" +
      '<span class="act-main"><span class="act-title">' + (it.read ? "" : '<span class="act-dot"></span>') + prefix + esc(title) + more + "</span>" +
      (it.preview ? '<span class="act-prev">' + esc(it.preview) + "</span>" : "") +
      '<span class="act-sub">' + sub + "</span></span></a>";
  }
  // Render the feed: unread items first (each red-dotted), then a separator, then
  // the read list.  A "Mark all read" button shows whenever anything is unread.
  function activityFeedHtml(items) {
    if (!items || !items.length) return '<div class="summary-box"><div class="act-empty">' + esc(t("No recent activity yet.")) + "</div></div>";
    var anyUnread = items.some(function (it) { return !it.read; });
    var top = anyUnread ? '<div class="act-toolbar"><button type="button" class="btn small subtle act-markall" title="' + esc(t("Mark all read")) + '">' + ic("check-double") + '<span class="dc-sb-lbl"> ' + esc(t("Mark all read")) + "</span></button></div>" : "";
    var seenUnread = false, sepDone = false, rows = "";
    items.forEach(function (it) {
      if (!it.read) seenUnread = true;
      if (it.read && seenUnread && !sepDone) { rows += '<div class="act-sep">' + esc(t("Earlier")) + "</div>"; sepDone = true; }
      rows += activityRowHtml(it);
    });
    return top + '<div class="summary-box act-list">' + rows + "</div>";
  }
  // Fill an element with the feed (inline panel or sidebar).  onCount(n) lets the
  // caller refresh the button's unread pip; limit grows on "Load more".  quiet:
  // a background refresh, so keep the old list on screen until the new one arrives.
  function loadActivityInto(out, onCount, limit, quiet) {
    limit = limit || 80;
    out.dcActLimit = limit;
    if (!quiet) out.innerHTML = '<div class="summary-box loading">' + esc(t("Loading…")) + "…</div>";
    return api("activity_feed", { limit: limit }).then(function (r) {
      var items = (r && r.items) || [];
      out.innerHTML = activityFeedHtml(items);
      if (onCount) onCount((r && r.unread) || 0);
      // opening an unread row here marks just that one read, as the bell does (Jeff's
      // SPA-improvements.md); the link itself still navigates. Rows follow items' order.
      Array.prototype.forEach.call(out.querySelectorAll(".act-row"), function (a, i) {
        var it = items[i];
        if (!it || it.read) return;
        a.addEventListener("click", function () {
          bellRead(it).then(function (ok) {
            if (ok === false) return;   // the write failed: it stays unread
            it.read = true; a.classList.remove("unread");
            refreshBell(true);
            if (onCount) api("activity_unread").then(function (u) { onCount((u && u.unread) || 0); }).catch(function () {});
          });
        });
      });
      var mb = out.querySelector(".act-markall");
      if (mb) mb.addEventListener("click", function () {
        mb.disabled = true;
        api("activity_read", { ids: "" }, "POST").then(function () { loadActivityInto(out, onCount, limit); refreshBell(true); }).catch(function () { mb.disabled = false; });
      });
      if (items.length >= limit && limit < 200) {   // more may exist -> a "Load more" button
        var lm = el('<button type="button" class="btn small subtle act-loadmore">' + ic("chevron-down") + " " + esc(t("Load more")) + "</button>");
        lm.addEventListener("click", function () { lm.disabled = true; loadActivityInto(out, onCount, limit + 80); });
        out.appendChild(lm);
      }
      if (out.dcPlaceMarkAll) out.dcPlaceMarkAll(mb);   // sidebar: lift "Mark all read" into its header
    }).catch(function () {
      out.innerHTML = '<div class="summary-box err">' + esc(t("Couldn't load recent activity")) + "</div>";
    });
  }
  // Mount the "Recent activity" button (+ its "Show in sidebar" twin) into an
  // existing bar, right after the Summarize button, with its output panel below.
  // Like the summary, the open state lives in the URL (/dcamp/activity, pushed
  // from /dcamp/, replacing a /dcamp/summary/N it takes over from).
  // opts.open: start open (landed on /dcamp/activity); opts.onShow: called before
  // opening (the home page closes its summary).  Returns {hide(keepUrl)}.
  var ACT_URL = "/dcamp/activity";
  function mountRecentActivity(barEl, panelEl, opts) {
    opts = opts || {};
    var btn = el('<button type="button" class="btn small ra-go">' + ic("clock-rotate-left") + " " + esc(t("Recent activity")) + '<span class="ra-pip hidden"></span></button>');
    var pinBtn = el('<button type="button" class="btn small ra-pin hidden">' + ic("thumbtack") + " " + esc(t("Show in sidebar")) + "</button>");
    var out = el('<div class="ra-out"></div>');
    var shown = false;
    function setPip(n) {
      var pip = btn.querySelector(".ra-pip");
      if (!pip) return;
      if (n > 0) { pip.textContent = n > 99 ? "99+" : n; pip.classList.remove("hidden"); }
      else pip.classList.add("hidden");
    }
    function label() { btn.innerHTML = ic("clock-rotate-left") + " " + esc(shown ? t("Hide activity") : t("Recent activity")) + '<span class="ra-pip hidden"></span>'; }
    function syncUrl(showing) {
      var cur = location.pathname;
      if (showing) {
        if (cur === ACT_URL) return;
        history[/^\/dcamp\/summary(\/|$)/.test(cur) ? "replaceState" : "pushState"]({}, "", ACT_URL);
      } else if (cur === ACT_URL) history.replaceState({}, "", "/dcamp/");
    }
    function hide(keepUrl) {
      clear(out); shown = false; pinBtn.classList.add("hidden"); label();
      if (opts.removeOnHide) { btn.remove(); pinBtn.remove(); } else refreshPip();
      if (!keepUrl) syncUrl(false);
    }
    function show() {
      if (opts.onShow) opts.onShow();   // close the summary first, leaving the URL for us
      shown = true; pinBtn.classList.remove("hidden"); label(); loadActivityInto(out, setPip); syncUrl(true);
    }
    function refreshPip() { api("activity_unread").then(function (r) { setPip((r && r.unread) || 0); }).catch(function () { }); }
    btn.addEventListener("click", function () { shown ? hide() : show(); });
    pinBtn.addEventListener("click", function () { sbPin({ kind: "activity", label: t("Recent activity") }, null); hide(); });
    var anchor = barEl.querySelector(".sum-go");
    if (anchor) { anchor.insertAdjacentElement("afterend", pinBtn); anchor.insertAdjacentElement("afterend", btn); }
    else { barEl.appendChild(btn); barEl.appendChild(pinBtn); }
    panelEl.appendChild(out);
    if (opts.open) show();
    else if (opts.unread) setPip(opts.unread.unread || 0);   // first home render: count came with bootstrap
    else refreshPip();   // unread count on the button without opening the panel
    return { hide: function (keepUrl) { if (shown) hide(keepUrl); } };
  }

  // ===== "New" (topics with unread posts, unread mentions, DMs, reactions) =====
  // The home page's "New" button (right of Summarize, where Recent activity was) and
  // its "Show in sidebar" twin; a port of the iOS app's New for You (dcamp-ios #11,
  // NewForYouStore.swift).  One row per topic with unread posts (new_for_you),
  // merged newest first with unread mentions of you (the bell's activity_feed: one in
  // a listed topic only badges that topic's row), DM conversations with unread
  // messages, and the bell's reaction roundup.  Read state lives on the server, is
  // shared with the apps and only moves forward: opening a topic reads it there; a
  // row's "Mark read" is sent at once.  activity_read is ALWAYS sent with explicit
  // ids (empty ids clears the whole bell), except boosts=1 for the roundup.
  // One shared state feeds the inline panel and the docked sidebar.
  var NFY = {
    rows: [], mentions: [], dms: [], reactions: null,
    cursor: null, snapshot: null, total: null, countOnly: true,
    loaded: false, loading: false, loadingMore: false, err: null,
    opened: {},      // row id -> the row's time when opened from New (hidden until something newer lands)
    pending: {},     // row id -> 1 while its Mark read is being sent
    kept: null, keptIndex: 0,   // the docked panel's opened row: stays, highlighted, until another is opened
    gen: 0,
    views: [],       // [{el, mode:"inline"|"sidebar"}]
    pills: []        // home "New" buttons showing the count
  };
  var NFY_PAGE = 30;
  var NFY_INLINE_OPEN = false;   // the inline panel re-opens when you come back home
  var SB_NFY = null;             // the docked New list's element
  function nfyMid(route) { var m = String(route || "").match(/^#?\/message\/(\d+)/); return m ? parseInt(m[1], 10) : null; }
  function nfyIsChat(route) { return /^#?\/(chat|room)\b/.test(String(route || "")); }
  function nfyPlain(h) {   // inert HTML -> text (DOMParser never loads images or runs handlers)
    if (!h) return "";
    if (!/[<&]/.test(h)) return h;
    try { return (new DOMParser().parseFromString(h, "text/html").body.textContent || "").replace(/\s+/g, " ").trim(); } catch (e) { return h; }
  }
  function nfyMentionIds(e) {
    var ms = e.type === "topic" ? e.mentions : (e.type === "mention" ? [e.item] : []);
    return ms.map(function (m) { return String(m.ids || ""); }).filter(function (s) { return s !== ""; });
  }
  // Every row, before hiding: topics in the server's order with each mention in a
  // loaded topic folded in, other mentions / DMs / the roundup merged by time.  While
  // a topic page is still unloaded, extras older than the last loaded topic wait for
  // Load more, so the order stays true.
  function nfyEntries() {
    var loaded = {};
    NFY.rows.forEach(function (r) { loaded[r.mid] = 1; });
    var folded = {}, loose = [];
    NFY.mentions.forEach(function (m) {
      var mid = nfyMid(m.route);
      if (mid != null && loaded[mid]) (folded[mid] = folded[mid] || []).push(m); else loose.push(m);
    });
    var floor = NFY.cursor ? (NFY.rows.length ? NFY.rows[NFY.rows.length - 1].latest_at : Infinity) : -Infinity;
    var extras = loose.map(function (m) { return { type: "mention", id: "m" + (m.ids || m.id || m.route), time: m.created_at || 0, item: m }; })
      .concat(NFY.dms.map(function (d) { return { type: "dm", id: "d" + d.id, time: d.last_at || 0, item: d }; }))
      .concat(NFY.reactions ? [{ type: "reactions", id: "r", time: NFY.reactions.created_at || 0, item: NFY.reactions }] : [])
      .filter(function (e) { return e.time >= floor; })
      .sort(function (a, b) { return b.time - a.time; });
    var out = [], i = 0;
    NFY.rows.forEach(function (r) {
      while (i < extras.length && extras[i].time > r.latest_at) out.push(extras[i++]);
      out.push({ type: "topic", id: "t" + r.mid, time: r.latest_at, item: r, mentions: folded[r.mid] || [] });
    });
    return out.concat(extras.slice(i));
  }
  function nfyHidden(e) { return !!NFY.pending[e.id] || (NFY.opened[e.id] != null && e.time <= NFY.opened[e.id]); }
  function nfyVisible() { return nfyEntries().filter(function (e) { return !nfyHidden(e); }); }
  function nfySidebarEntries() {
    var v = nfyVisible(), k = NFY.kept;
    if (k && !v.some(function (e) { return e.id === k.id; })) v.splice(Math.min(NFY.keptIndex, v.length), 0, k);
    return v;
  }
  // the button's count: topics with unread posts (new_for_you total_topics), less
  // the loaded ones opened or being marked here
  function nfyCount() {
    var n = NFY.total || 0;
    if (!NFY.countOnly) n -= NFY.rows.filter(function (r) { return nfyHidden({ id: "t" + r.mid, time: r.latest_at }); }).length;
    return Math.max(n, 0);
  }
  function nfySetPip(pip, n) {
    if (!pip) return;
    pip.setAttribute("data-count", n > 0 ? n : 0);   // the exact number, for modules and styling
    if (n > 0) { pip.textContent = n > 99 ? "99+" : n; pip.classList.remove("hidden"); }
    else pip.classList.add("hidden");
  }
  function nfyRender() {
    NFY.views = NFY.views.filter(function (v) { return v.el.isConnected; });
    NFY.views.forEach(function (v) { nfyRenderInto(v.el, v.mode); });
    NFY.pills = NFY.pills.filter(function (p) { return p.isConnected; });
    var n = nfyCount();
    NFY.pills.forEach(function (p) { nfySetPip(p, n); });
  }
  // mentions + the reaction roundup (bell) and unread DMs; a part that fails is kept
  function nfyLoadExtras() {
    var failure = null;
    var feed = api("activity_feed", { limit: 200 }).then(function (f) {
      var items = (f && f.items) || [];
      NFY.mentions = items.filter(function (it) { return it.kind === "mention" && !it.read; });
      NFY.reactions = items.filter(function (it) { return it.kind === "boostsum" && !it.read; })[0] || null;
    }).catch(function (e) { failure = failure || (e && e.message) || t("request failed"); });
    var convos = api("dm_conversations", { offset: 0, limit: 50 }).then(function (c) {
      NFY.dms = ((c && c.conversations) || []).filter(function (d) { return (d.unread || 0) > 0; });
    }).catch(function (e) { failure = failure || (e && e.message) || t("request failed"); });
    return Promise.all([feed, convos]).then(function () { return failure; });
  }
  // First page, or (quiet) re-read as many rows as are loaded, keeping the list on
  // screen until the answer lands.
  function nfyLoad(quiet) {
    var gen = ++NFY.gen;
    NFY.loading = true;
    if (!quiet) nfyRender();
    var limit = quiet ? Math.min(Math.max(NFY_PAGE, NFY.rows.length), 200) : NFY_PAGE;
    var extras = nfyLoadExtras();
    return api("new_for_you", { limit: limit }).then(function (p) {
      return extras.then(function (exErr) {
        if (gen !== NFY.gen) return;   // a newer load or Mark all read won
        NFY.rows = (p && p.items) || [];
        NFY.rows.forEach(function (r) { cacheMsg({ id: r.mid, slug: r.slug, project_id: r.project_id }); });
        NFY.cursor = (p && p.next_cursor) || null;
        NFY.snapshot = (p && p.snapshot) || null;
        NFY.total = (p && p.total_topics != null) ? p.total_topics : NFY.rows.length;
        NFY.countOnly = false;
        NFY.err = exErr;
        NFY.loaded = true;
      });
    }).catch(function (e) {
      return extras.then(function () { if (gen === NFY.gen) NFY.err = (e && e.message) || t("request failed"); });
    }).then(function () {
      if (gen === NFY.gen) NFY.loading = false;
      nfyRender();
    });
  }
  function nfyLoadMore() {
    if (!NFY.cursor || NFY.loadingMore || NFY.loading) return;
    var gen = NFY.gen;
    NFY.loadingMore = true; nfyRender();
    api("new_for_you", { limit: NFY_PAGE, before: NFY.cursor }).then(function (p) {
      if (gen !== NFY.gen) return;
      var have = {};
      NFY.rows.forEach(function (r) { have[r.mid] = 1; });
      ((p && p.items) || []).forEach(function (r) {
        if (have[r.mid]) return;
        cacheMsg({ id: r.mid, slug: r.slug, project_id: r.project_id });
        NFY.rows.push(r);
      });
      NFY.cursor = (p && p.next_cursor) || null;
      if (p && p.total_topics != null) NFY.total = p.total_topics;
      NFY.err = null;
    }).catch(function (e) {
      if (gen === NFY.gen) NFY.err = (e && e.message) || t("request failed");
    }).then(function () { NFY.loadingMore = false; nfyRender(); });
  }
  // the home button's count: a one-row page (never on a timer)
  function nfyRefreshCount() {
    return api("new_for_you", { limit: 1 }).then(function (p) {
      if (NFY.loading) return;
      NFY.total = (p && p.total_topics) || 0;
      NFY.countOnly = true;
      nfyRender();
    }).catch(function () { });
  }
  function nfyHref(e) {
    var it = e.item;
    if (e.type === "topic") return "#/message/" + it.mid + (it.first_unread_cid ? "?c=" + it.first_unread_cid : "");
    if (e.type === "mention") return it.route || "#/";
    if (e.type === "dm") return "#/pings/" + it.id;
    return "#/reactions";   // the roundup spans many posts; that page also clears it
  }
  function nfyRowHtml(e, kept) {
    var it = e.item, who = null, badge = "comment", icon = "reply", title = "", mline = "", prev = "", unread = 0, meta = [];
    if (e.type === "topic") {
      var m0 = e.mentions[0];
      who = (m0 && m0.actor) || it.latest_author;
      if (m0) { badge = "mention"; icon = "at"; }
      else if (it.is_new_topic) { badge = "newthread"; icon = "bullhorn"; }
      title = nfyPlain(it.subject || "");
      if (m0) { var nm = (m0.actor && m0.actor.name) || ""; mline = nm ? "@" + nm + " " + t("mentioned you") : t("mentioned you"); }
      prev = nfyPlain(it.preview || "");
      unread = it.unread || 0;
      meta = [activityWhen(it.latest_at), it.latest_author && it.latest_author.name, it.forum ? t(it.forum) : ""];
    } else if (e.type === "mention") {
      who = it.actor; badge = "mention"; icon = "at";
      title = nfyIsChat(it.route) ? t("Mentioned you in the Chat Room") : t("Mentioned you in") + " " + nfyPlain(it.subject || "");
      prev = nfyPlain(it.preview || "");
      unread = 1 + (it.more || 0);
      meta = [activityWhen(it.created_at), it.actor && it.actor.name, nfyIsChat(it.route) ? t("Chat Room") : ""];
    } else if (e.type === "dm") {
      who = (it.members || [])[0]; badge = "dm"; icon = "envelope";
      title = (it.members || []).map(function (p) { return p.name; }).join(", ") || t("Conversation");
      prev = nfyPlain(it.last_tr || it.last || "");
      unread = it.unread || 0;
      meta = [activityWhen(it.last_at), t("Direct message")];
    } else {
      who = it.actor; badge = "boost"; icon = "heart";
      title = t("Reactions on your posts");
      prev = nfyPlain(it.preview || it.subject || "");
      unread = 1 + (it.more || 0);
      meta = [activityWhen(it.created_at), it.actor && it.actor.name];
    }
    var av = who ? avatar(who, "") : '<span class="avatar" style="background:#888">?</span>';
    return '<div class="nfy-row' + (kept ? " kept" : "") + '" data-id="' + esc(e.id) + '">' +
      '<a class="act-row nfy-a" href="' + esc(nfyHref(e)) + '">' +
      '<span class="act-av">' + av + '<span class="act-badge act-badge-' + badge + '">' + ic(icon) + "</span></span>" +
      '<span class="act-main"><span class="act-title">' + esc(title) + "</span>" +
      (mline ? '<span class="nfy-mline">' + esc(mline) + "</span>" : "") +
      (prev ? '<span class="act-prev">' + esc(prev) + "</span>" : "") +
      '<span class="act-sub">' + esc(meta.filter(function (s) { return s; }).join(" · ")) + "</span></span>" +
      (unread > 0 ? '<span class="nfy-count" title="' + esc(tn("{n} unread", unread)) + '">' + (unread > 99 ? "99+" : unread) + "</span>" : "") +
      "</a>" +
      '<button type="button" class="nfy-mark" title="' + esc(t("Mark read")) + '" aria-label="' + esc(t("Mark read")) + '">' + ic("check") + "</button></div>";
  }
  function nfyRenderInto(out, mode) {
    var list = mode === "sidebar" ? nfySidebarEntries() : nfyVisible();
    var canAll = (list.length || NFY.cursor) && NFY.snapshot;
    // the docked panel's header carries Mark all read; the inline panel has its own toolbar
    if (out.dcPlaceMarkAll) out.dcPlaceMarkAll(canAll);
    var h = "";
    if (mode !== "sidebar") {
      h += '<div class="act-toolbar nfy-toolbar">' +
        '<button type="button" class="btn small subtle nfy-pin">' + ic("thumbtack") + " " + esc(t("Show in sidebar")) + "</button>" +
        (canAll ? '<button type="button" class="btn small subtle nfy-markall">' + ic("check-double") + " " + esc(t("Mark all read")) + "</button>" : "") +
        "</div>";
    }
    if (!list.length && !NFY.cursor) {
      if (!NFY.loaded || (NFY.loading && !NFY.err)) h += '<div class="summary-box loading">' + esc(t("Loading…")) + "</div>";
      else if (NFY.err) h += '<div class="summary-box err">' + esc(t("Couldn't load New")) + ": " + esc(NFY.err) + ' <button type="button" class="btn small subtle nfy-retry">' + esc(t("Try again")) + "</button></div>";
      else h += '<div class="summary-box"><div class="act-empty">' + esc(t("You’re all caught up")) + "</div></div>";
      out.innerHTML = h;
    } else {
      if (NFY.err) h += '<div class="nfy-err">' + ic("triangle-exclamation") + " " + esc(t("Couldn't load all of New.")) + " " + esc(NFY.err) + ' <button type="button" class="btn small subtle nfy-retry">' + esc(t("Try again")) + "</button></div>";
      h += '<div class="summary-box act-list nfy-list">' + list.map(function (e) { return nfyRowHtml(e, mode === "sidebar" && NFY.kept && NFY.kept.id === e.id); }).join("") + "</div>";
      if (NFY.cursor) h += '<button type="button" class="btn small subtle act-loadmore nfy-more"' + ((NFY.loadingMore || NFY.loading) ? " disabled" : "") + ">" + ic("chevron-down") + " " + esc(t("Load more")) + "</button>";
      out.innerHTML = h;
    }
    var byId = {};
    list.forEach(function (e) { byId[e.id] = e; });
    Array.prototype.forEach.call(out.querySelectorAll(".nfy-row"), function (row) {
      var e = byId[row.getAttribute("data-id")];
      if (!e) return;
      row.querySelector(".nfy-a").addEventListener("click", function (ev) {
        if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;   // new tab: browser's own
        ev.preventDefault();   // the global #/ handler skips a prevented click (inline rows sit in a .summary-box)
        nfyOpen(e, mode);
      });
      row.querySelector(".nfy-mark").addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); nfyMarkNow(e); });
    });
    var pin = out.querySelector(".nfy-pin");
    if (pin) pin.addEventListener("click", function () { if (out.dcOnDock) out.dcOnDock(); });
    var ma = out.querySelector(".nfy-markall");
    if (ma) ma.addEventListener("click", function () { ma.disabled = true; nfyMarkAll(); });
    var mo = out.querySelector(".nfy-more");
    if (mo) mo.addEventListener("click", nfyLoadMore);
    Array.prototype.forEach.call(out.querySelectorAll(".nfy-retry"), function (b) { b.addEventListener("click", function () { nfyLoad(false); }); });
  }
  // A row is being opened: a topic or DM is read by the server when shown; a mention
  // is cleared in the bell here (its own ids only), as the bell does on a click.
  function nfyOpen(e, mode) {
    if (mode === "sidebar") {
      var vis = nfyVisible();
      var idx = -1;
      vis.forEach(function (x, i) { if (x.id === e.id) idx = i; });
      NFY.keptIndex = idx < 0 ? 0 : idx;
      NFY.kept = e;
    }
    NFY.opened[e.id] = Math.max(NFY.opened[e.id] || 0, e.time);
    var ids = nfyMentionIds(e);
    if (ids.length) {
      NFY.mentions = NFY.mentions.filter(function (m) { return ids.indexOf(String(m.ids || "")) < 0; });
      api("activity_read", { ids: ids.join(",") }, "POST").then(function () { refreshBell(true); }).catch(function () { });
    }
    nfyRender();
    go(nfyHref(e));
  }
  // Mark one row read now (no page to leave on the web, so nothing is held for undo).
  function nfyMarkNow(e) {
    if (NFY.kept && NFY.kept.id === e.id) NFY.kept = null;
    if (NFY.pending[e.id]) return;
    NFY.pending[e.id] = 1; nfyRender();
    var jobs = [], it = e.item, ids = nfyMentionIds(e);
    if (e.type === "topic") jobs.push(api("new_for_you_read", { items: it.mid + ":" + it.latest_at }, "POST").then(function () {
      NFY.rows = NFY.rows.filter(function (r) { return r.mid !== it.mid; });
      if (NFY.total) NFY.total = Math.max(NFY.total - 1, 0);
    }));
    if (ids.length) jobs.push(api("activity_read", { ids: ids.join(",") }, "POST").then(function () {
      NFY.mentions = NFY.mentions.filter(function (m) { return ids.indexOf(String(m.ids || "")) < 0; });
    }));
    if (e.type === "dm") jobs.push(api("dm_thread", { id: it.id, limit: 1 }).then(function () {   // a one-message read moves its read marker
      NFY.dms = NFY.dms.filter(function (d) { return d.id !== it.id; });
    }));
    if (e.type === "reactions") jobs.push(api("activity_read", { ids: "", boosts: 1 }, "POST").then(function () { NFY.reactions = null; }));
    Promise.all(jobs).catch(function (err) { toast((err && err.message) || t("Couldn't mark it read"), "warn"); }).then(function () {
      delete NFY.pending[e.id];
      nfyRender();
      refreshBell(true);
    });
  }
  // Mark all read: topics up to the first page's snapshot (a reply after it stays
  // unread), every unread mention found (by id), every DM listed, and the roundup.
  function nfyMarkAll() {
    NFY.kept = null;
    if (!NFY.snapshot) return;
    var gen = ++NFY.gen;
    NFY.loading = false;
    var ids = NFY.mentions.map(function (m) { return String(m.ids || ""); }).filter(function (s) { return s !== ""; });
    var dms = NFY.dms.slice(), boosts = !!NFY.reactions;
    api("new_for_you_read", { all: 1, through: NFY.snapshot }, "POST").then(function () {
      NFY.rows = []; NFY.cursor = null; NFY.total = 0;
      return ids.length ? api("activity_read", { ids: ids.join(",") }, "POST").then(function () { NFY.mentions = []; }) : null;
    }).then(function () {
      return Promise.all(dms.map(function (d) {
        return api("dm_thread", { id: d.id, limit: 1 }).then(function () { NFY.dms = NFY.dms.filter(function (x) { return x.id !== d.id; }); });
      }));
    }).then(function () {
      return boosts ? api("activity_read", { ids: "", boosts: 1 }, "POST").then(function () { NFY.reactions = null; }) : null;
    }).catch(function (err) {
      toast((err && err.message) || t("Couldn't mark New as read."), "warn");
    }).then(function () {
      if (gen === NFY.gen) nfyRender();
      refreshBell(true);
    });
  }
  function nfyAttach(out, mode) {
    NFY.views = NFY.views.filter(function (v) { return v.el.isConnected && v.el !== out; });
    NFY.views.push({ el: out, mode: mode });
    if (NFY.loaded) { nfyRenderInto(out, mode); if (!NFY.loading) nfyLoad(true); }
    else if (!NFY.loading) nfyLoad(false);
    else nfyRenderInto(out, mode);
  }
  // the docked list, after each navigation (opening a row reads it on the server)
  var NFY_SB_TIMER = null;
  function nfyRefreshDocked() {
    if (!SB_NFY || !SB_NFY.isConnected) return;
    if (NFY_SB_TIMER) clearTimeout(NFY_SB_TIMER);
    NFY_SB_TIMER = setTimeout(function () {
      NFY_SB_TIMER = null;
      if (SB_NFY && SB_NFY.isConnected && !NFY.loading && !NFY.loadingMore) nfyLoad(true);
    }, 1500);   // after the view's visit stamp lands
  }
  // Mount the "New" button into the home bar right after Summarize, its list panel
  // below.  opts.open: start open; opts.onShow: called before opening (the home page
  // closes its summary).  Returns {hide()}.
  function mountNew(barEl, panelEl, opts) {
    opts = opts || {};
    var btn = el('<button type="button" class="btn small nfy-go" aria-expanded="false">' + esc(t("New")) + '<span class="ra-pip hidden"></span></button>');
    var out = el('<div class="ra-out nfy-out"></div>');
    var shown = false;
    NFY.pills.push(btn.querySelector(".ra-pip"));
    function hide() {
      shown = false; NFY_INLINE_OPEN = false;
      NFY.views = NFY.views.filter(function (v) { return v.el !== out; });
      clear(out); btn.classList.remove("on"); btn.setAttribute("aria-expanded", "false");
    }
    function show() {
      if (opts.onShow) opts.onShow();
      shown = true; NFY_INLINE_OPEN = true;
      btn.classList.add("on"); btn.setAttribute("aria-expanded", "true");
      nfyAttach(out, "inline");
    }
    out.dcOnDock = function () { sbPin({ kind: "new", label: t("New") }, null); hide(); };
    btn.addEventListener("click", function () { shown ? hide() : show(); });
    var anchor = barEl.querySelector(".sum-go");
    if (anchor) anchor.insertAdjacentElement("afterend", btn); else barEl.appendChild(btn);
    panelEl.appendChild(out);
    if (opts.open) show();
    else { nfySetPip(btn.querySelector(".ra-pip"), nfyCount()); nfyRefreshCount(); }
    return { hide: function () { if (shown) hide(); } };
  }

  // ===== Reactions page (/dcamp/reactions) =====
  // Every post/comment of yours that got reactions in the feed window, one card
  // per post (newest first), with who reacted and how; reactions since you last
  // cleared the roundup are flagged new.  Opening it clears the roundup.
  function viewReactions() {
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Recent activity"), href: "#/activity" }, { label: t("Reactions") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("heart") + " " + esc(t("Reactions on your posts")) + "</h1>" +
      '<div class="sub">' + esc(t("Past 30 days, newest first.")) + "</div></div></div>"));
    var list = el('<div class="rx-list"><div class="empty">' + esc(t("Loading…")) + "</div></div>");
    app.appendChild(list);
    api("reactions_feed").then(function (d) {
      clear(list);
      var groups = (d && d.groups) || [];
      if (!groups.length) { list.appendChild(el('<div class="empty">' + esc(t("No reactions on your posts in the past 30 days.")) + "</div>")); return; }
      groups.forEach(function (g) {
        var what = g.type === "comment" ? ti("Your comment on “{s}”", { s: g.subject || "" }) : (g.subject || t("Untitled"));
        var people = g.reactors.map(function (r) {
          return '<span class="rx-who' + (r.new ? " new" : "") + '" title="' + esc(ago(r.created_at)) + '">' + avatar(r.person, "sm") + " " +
            esc((r.person && r.person.name) || "") + ' <span class="rx-glyph">' + boostGlyph(r.content) + "</span></span>";
        }).join("");
        var count = (g.count === 1 ? t("1 reaction") : tn("{n} reactions", g.count)) + (g.new ? " · " + tn("{n} new", g.new) : "");
        list.appendChild(el('<a class="rx-card' + (g.new ? " has-new" : "") + '" href="' + esc(g.route) + '">' +
          '<div class="rx-title">' + (g.new ? '<span class="act-dot"></span>' : "") + esc(what) + "</div>" +
          (g.snippet ? '<div class="rx-snip">' + esc(g.snippet) + "</div>" : "") +
          '<div class="rx-people">' + people + "</div>" +
          '<div class="rx-meta">' + esc(count) + " · " + esc(ago(g.last_at)) + "</div></a>"));
      });
      // seen now: clear the roundup in the bell / activity feed
      api("activity_read", { ids: "", boosts: 1 }, "POST").then(function () { refreshBell(true); }).catch(function () { });
    }).catch(showError);
  }

  // ===== top-bar notifications bell =====
  // A bell in the top nav (ported from the iOS app's toolbar bell): a red badge
  // with the unread count (activity_unread), and a dropdown listing only the
  // UNREAD items of the recent-activity feed.  Clicking an item marks exactly
  // that item read (its notif ids, or the reaction roundup) and opens it;
  // "See all activity" opens the full feed at /dcamp/activity (Show in sidebar there).
  var BELL = null;   // {btn, dd, count, last} once set up
  function setBellCount(n) {
    if (!BELL) return;
    BELL.count = n;
    var c = BELL.btn.querySelector(".notif-count");
    if (n > 0) { c.textContent = n > 99 ? "99+" : n; c.classList.remove("hidden"); }
    else c.classList.add("hidden");
    BELL.btn.classList.toggle("has-unread", n > 0);
    var lbl = n > 0 ? ti("Notifications, {n} unread", { n: n }) : t("Notifications");
    BELL.btn.title = lbl; BELL.btn.setAttribute("aria-label", lbl);
  }
  // refresh the badge; force=false throttles to one request per 5s (called on every route)
  function refreshBell(force) {
    if (!BELL) return;
    var now = Date.now();
    if (!force && now - BELL.last < 3000) return;
    BELL.last = now;
    return api("activity_unread").then(function (r) {
      var n = (r && r.unread) || 0, changed = n !== BELL.count;
      setBellCount(n);
      // a pinned Recent activity sidebar loads once; keep it in step with the bell
      // (2026-10-30, Ira: new items showed in the bell and main pane, sidebar stayed stale)
      if (changed && BELL.polled) sbRefreshActivity();
      BELL.polled = true;
      return changed;
    }).catch(function () { return false; });
  }
  function bellRead(it) {
    var p = { ids: it.ids || "" };
    if (it.kind === "boostsum") p.boosts = 1;
    if (!p.ids && !p.boosts) return Promise.resolve();   // new-topic items clear by visiting the thread
    return api("activity_read", p, "POST").then(function () { return true; }).catch(function () { return false; });
  }
  function fillBell() {
    var dd = BELL.dd;
    dd.innerHTML = '<div class="notif-head"><span class="notif-h">' + esc(t("Notifications")) + "</span></div>" +
      '<div class="notif-list"><div class="act-empty">' + esc(t("Loading…")) + "</div></div>";
    api("activity_feed", { limit: 60 }).then(function (r) {
      var items = ((r && r.items) || []).filter(function (it) { return !it.read; });
      var list = dd.querySelector(".notif-list"), head = dd.querySelector(".notif-head");
      if (!items.length) {
        list.innerHTML = '<div class="notif-empty">' + ic("bell-slash") + '<div class="notif-empty-h">' + esc(t("You’re all caught up")) + "</div>" +
          '<div class="notif-empty-sub">' + esc(t("New mentions, replies and messages will appear here.")) + "</div></div>";
      } else {
        list.innerHTML = items.map(activityRowHtml).join("");
        Array.prototype.forEach.call(list.querySelectorAll(".act-row"), function (a, i) {
          // no stopPropagation: the global #/ link handler still navigates in-app
          a.addEventListener("click", function () {
            dd.classList.add("hidden");
            bellRead(items[i]).then(function () { refreshBell(true); });
          });
        });
        var mb = el('<button type="button" class="btn small subtle notif-markall">' + ic("check-double") + " " + esc(t("Mark all read")) + "</button>");
        mb.addEventListener("click", function (e) {
          e.stopPropagation(); mb.disabled = true;
          api("activity_read", { ids: "" }, "POST").then(function () { setBellCount(0); fillBell(); sbRefreshActivity(); }).catch(function () { mb.disabled = false; });
        });
        head.appendChild(mb);
      }
      setBellCount((r && r.unread) || 0);
    }).catch(function () {
      dd.querySelector(".notif-list").innerHTML = '<div class="act-empty">' + esc(t("Couldn't load recent activity")) + "</div>";
    });
    var all = el('<button type="button" class="notif-all">' + ic("clock-rotate-left") + " " + esc(t("See all activity")) + "</button>");
    all.addEventListener("click", function (e) {
      e.stopPropagation(); dd.classList.add("hidden");
      go("/activity");   // full-width feed at a stable URL; "Show in sidebar" is offered there
    });
    dd.appendChild(all);
  }
  function closeBell() { if (BELL) BELL.dd.classList.add("hidden"); }
  function setupNotifBell() {
    var menu = document.getElementById("notif-menu");
    if (BELL || !menu) return;
    var btn = document.getElementById("notif-bell"), dd = document.getElementById("notif-dropdown");
    BELL = { btn: btn, dd: dd, count: -1, last: 0 };
    btn.innerHTML = ic("bell") + '<span class="notif-count hidden"></span>';
    menu.classList.remove("hidden");
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var opening = dd.classList.contains("hidden");
      document.querySelectorAll(".lang-dropdown,.me-dropdown,.bm-dropdown").forEach(function (n) { n.classList.add("hidden"); });
      if (opening) { dd.classList.remove("hidden"); fillBell(); } else dd.classList.add("hidden");
    });
    dd.addEventListener("click", function (e) { if (!e.target.closest(".act-row")) e.stopPropagation(); });
    document.addEventListener("click", function () { dd.classList.add("hidden"); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") dd.classList.add("hidden"); });
    setBellCount(0);
    refreshBell(true);
    adaptivePoll(function () { return refreshBell(true); }, 30000, 90000);
  }

  // ===== bookmarks =====
  // "Bookmark" in the ⋯ menu of a thread's message and of each comment saves it
  // to a private list (dcamp_bookmarks).  The list opens from the bookmark icon
  // beside the top-bar bell (latest few, each removable, "See all bookmarks"),
  // and in full at /dcamp/bookmarks, which can also be shown in the sidebar.
  // No count badge: bookmarks aren't "unread".
  var BM_THREAD = null;   // {mid, m: bool, c: {cid:1}} for the thread on screen
  var BM = null;          // {btn, dd} once the top-bar icon is set up
  function isBookmarked(mid, cid) {
    if (!BM_THREAD || BM_THREAD.mid !== String(mid)) return false;
    return cid ? !!BM_THREAD.c[cid] : BM_THREAD.m;
  }
  function noteBookmark(mid, cid, on) {
    if (!BM_THREAD || BM_THREAD.mid !== String(mid)) return;
    if (cid) { if (on) BM_THREAD.c[cid] = 1; else delete BM_THREAD.c[cid]; }
    else BM_THREAD.m = on;
  }
  // `src` = the list the change was made from (it updates itself); every other
  // open bookmarks list (page, sidebar) re-fetches so they never disagree.
  function setBookmark(mid, cid, on, src) {
    return api("bookmark_set", { id: mid, c: cid || 0, on: on ? 1 : 0 }, "POST").then(function () {
      noteBookmark(mid, cid, on);
      Array.prototype.forEach.call(document.querySelectorAll(".bm-page"), function (o) { if (o !== src) loadBookmarksInto(o, 0); });
    });
  }
  function bookmarkMenuItem(mid, cid) {
    return {
      dyn: function () {
        return isBookmarked(mid, cid) ? { icon: "bookmark-slash", label: t("Remove bookmark") } : { icon: "bookmark", label: t("Bookmark") };
      },
      fn: function () {
        var on = !isBookmarked(mid, cid);
        setBookmark(mid, cid, on).then(function () { toast(on ? t("Bookmarked") : t("Bookmark removed")); }).catch(showError);
      }
    };
  }
  // "Mute thread" in the thread's ⋯ menu: no comment notifications and left out of
  // your summaries (e-mail and in-app), even for a thread you never followed.
  function muteMenuItem(mid, st) {
    return {
      dyn: function () {
        return st.muted ? { icon: "volume", label: t("Unmute thread") } : { icon: "volume-slash", label: t("Mute thread") };
      },
      fn: function () {
        var mute = !st.muted;
        api("thread_mute", { id: mid, mute: mute ? 1 : 0 }, "POST").then(function (r) {
          st.muted = r.muted == 1;
          if (st.followBtn && st.followBtn._setFollowing) st.followBtn._setFollowing(r.following == 1);
          toast(st.muted ? t("Muted: no notifications, and this thread is left out of your summaries.") : t("Unmuted."));
        }).catch(showError);
      }
    };
  }
  function bookmarkRowHtml(it) {
    var isCmt = it.comment_id > 0;
    var title = (isCmt ? esc(t("Comment on:")) + " " : "") + esc(it.subject || t("Untitled"));
    var sub = [it.author && it.author.name, it.project_name, it.created_at ? ti("saved {d}", { d: activityWhen(it.created_at) }) : ""]
      .filter(Boolean).map(esc).join(" · ");
    return '<div class="bm-row"><a class="act-row" href="' + esc(it.route) + '">' +
      '<span class="act-av">' + avatar(it.author, "") + "</span>" +
      '<span class="act-main"><span class="act-title">' + title + "</span>" +
      (it.snippet ? '<span class="act-prev">' + esc(it.snippet) + "</span>" : "") +
      '<span class="act-sub">' + sub + "</span></span></a>" +
      '<button type="button" class="bm-remove" title="' + esc(t("Remove bookmark")) + '" aria-label="' + esc(t("Remove bookmark")) + '">' + ic("xmark") + "</button></div>";
  }
  // Fill `out` with the viewer's bookmarks (all of them, or the first `limit`).
  // opts.onEmpty / opts.onNav are hooks for the top-bar dropdown.
  function loadBookmarksInto(out, limit, opts) {
    opts = opts || {};
    if (!out.firstChild) out.innerHTML = '<div class="act-empty">' + esc(t("Loading…")) + "</div>";   // a refresh keeps the old list until the new one lands
    return api("bookmarks_list", limit ? { limit: limit } : {}).then(function (r) {
      var items = (r && r.items) || [];
      items.forEach(function (it) { cacheMsg({ id: it.message_id, slug: it.slug, project_id: it.project_id }); });
      function empty() {
        out.innerHTML = '<div class="notif-empty">' + ic("bookmark") + '<div class="notif-empty-h">' + esc(t("No bookmarks yet")) + "</div>" +
          '<div class="notif-empty-sub">' + esc(t("Use “Bookmark” in the ⋯ menu of any post or comment to save it here.")) + "</div></div>";
      }
      if (!items.length) { empty(); return items; }
      out.innerHTML = '<div class="bm-list">' + items.map(bookmarkRowHtml).join("") + "</div>";
      Array.prototype.forEach.call(out.querySelectorAll(".bm-row"), function (row, i) {
        var it = items[i];
        // no stopPropagation on the link: the global #/ handler still navigates in-app
        row.querySelector(".act-row").addEventListener("click", function () { if (opts.onNav) opts.onNav(); });
        row.querySelector(".bm-remove").addEventListener("click", function (e) {
          e.preventDefault(); e.stopPropagation();
          var b = e.currentTarget; b.disabled = true;
          setBookmark(it.message_id, it.comment_id, false, out).then(function () {
            row.remove();
            if (!out.querySelector(".bm-row")) empty();
          }).catch(function (err) { b.disabled = false; showError(err); });
        });
      });
      return items;
    }).catch(function () {
      out.innerHTML = '<div class="act-empty">' + esc(t("Couldn't load your bookmarks")) + "</div>";
      return [];
    });
  }
  var BM_DROPDOWN_N = 15;
  function fillBookmarksDropdown() {
    var dd = BM.dd;
    dd.innerHTML = '<div class="notif-head"><span class="notif-h">' + esc(t("Bookmarks")) + "</span></div>" +
      '<div class="notif-list"></div>';
    loadBookmarksInto(dd.querySelector(".notif-list"), BM_DROPDOWN_N, { onNav: function () { dd.classList.add("hidden"); } });
    var all = el('<button type="button" class="notif-all">' + ic("bookmark") + " " + esc(t("See all bookmarks")) + "</button>");
    all.addEventListener("click", function (e) {
      e.stopPropagation(); dd.classList.add("hidden");
      go("/bookmarks");
    });
    dd.appendChild(all);
  }
  function setupBookmarksMenu() {
    var menu = document.getElementById("bm-menu");
    if (BM || !menu) return;
    var btn = document.getElementById("bm-btn"), dd = document.getElementById("bm-dropdown");
    BM = { btn: btn, dd: dd };
    btn.innerHTML = ic("bookmark");
    btn.title = t("Bookmarks"); btn.setAttribute("aria-label", t("Bookmarks"));
    menu.classList.remove("hidden");
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var opening = dd.classList.contains("hidden");
      document.querySelectorAll(".lang-dropdown,.me-dropdown,.notif-dropdown").forEach(function (n) { n.classList.add("hidden"); });
      if (opening) { dd.classList.remove("hidden"); fillBookmarksDropdown(); }
    });
    dd.addEventListener("click", function (e) { if (!e.target.closest(".act-row")) e.stopPropagation(); });
    document.addEventListener("click", function () { dd.classList.add("hidden"); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") dd.classList.add("hidden"); });
  }
  // the full list at /dcamp/bookmarks
  // =======================================================================
  // VIEW: Decent Commons, the community catalog (lib/commons.tcl, API actions commons_*)
  // =======================================================================
  // /dcamp/commons                 one card per kind of thing (apps, skins, profiles, ...)
  // /dcamp/commons/<kind>          a dcamp-style list of that kind, with search and tags
  // /dcamp/commons/<kind>/<slug>   one item, laid out like a thread
  // A member also sees the items they added that are waiting for review; admins see all.
  var COMMONS_KINDS = {
    app: { icon: "mobile-screen", color: "#2f6690" }, web: { icon: "globe", color: "#2a7a5a" },
    skin: { icon: "palette", color: "#8a3d8a" }, extension: { icon: "puzzle-piece", color: "#5b4fa8" },
    profile: { icon: "chart-line", color: "#a8442a" }, shot: { icon: "mug-hot", color: "#8a5a2b" },
    print: { icon: "cube", color: "#2b7a7a" }, accessory: { icon: "bag-shopping", color: "#7a6a2b" },
    device: { icon: "weight-scale", color: "#3b6e8f" },
    mod: { icon: "screwdriver-wrench", color: "#555" }
  };
  function commonsKindStyle(k) { return COMMONS_KINDS[k] || { icon: "box", color: "#888" }; }
  // a device is assumed to cost money: its price shows only when free (John, 2026-12-17)
  function commonsPrice(it) { return it.price === "free" ? t("Free") : (!it.price || it.price === "unknown" || it.kind === "device") ? "" : it.price; }
  function commonsReviewPill(it) {
    if (!it.review || it.review === "approved") return "";
    return '<span class="pill cmn-flag">' + esc(it.review === "rejected" ? t("Not accepted") : t("Waiting for review")) + "</span>";
  }
  function commonsPlural(kind) {
    return { app: "apps", web: "web", skin: "skins", extension: "extensions", profile: "profiles", shot: "shots", print: "prints", accessory: "accessories", device: "devices", mod: "mods", module: "modules" }[kind] || kind;
  }
  // an item's picture at width w: our own photos (the API gives them as full links) go
  // through the forums' thumbnail resizer
  function commonsImg(it, w) { return commonsImgUrl(it.image || "", w); }
  // lists: the square render when there is one, so nothing is cropped
  function commonsThumb(it, w) { return commonsImgUrl(it.thumb || it.image || "", w); }
  function commonsImgUrl(src, w) {
    var u = (src || "").replace(/^https?:\/\/(?:www\.)?decentespresso\.com(?=\/support\/(?:commons\/photos|dcamp\/attachments)\/)/, "").replace(/^https?:\/\/localhost(?::\d+)?(?=\/support\/)/, "");
    return dcScale(u, w);
  }
  // An item's pictures as a slide show, like the product cards on decentespresso.com
  // (.dc-carousel): swipe or use the arrows, at most 5 small dots 10 px above the lower
  // edge (an end dot is smaller when there are more pictures past it), dark dots on a
  // light picture and white ones on a dark picture. A click opens the lightbox there.
  function commonsCarousel(imgs, title) {
    var n = imgs.length;
    var car = el('<div class="cmn-car' + (n > 1 ? " multi" : "") + '" tabindex="0"><div class="cmn-track"></div></div>');
    var track = car.querySelector(".cmn-track");
    imgs.forEach(function (src, i) {
      var s = el('<div class="cmn-slide"><img alt="' + esc(title) + '" referrerpolicy="no-referrer"' + (i > 1 ? ' loading="lazy"' : "") + "></div>");
      var im = s.querySelector("img");
      im.src = commonsImgUrl(src, 1200);
      im.setAttribute("data-full", src);
      im.onload = function () {
        // wider than the frame: the dots sit on the black bar below the picture
        var fr = car.clientWidth / Math.max(1, car.clientHeight);
        im._light = im.naturalWidth / Math.max(1, im.naturalHeight) > fr * 1.03 ? false : commonsBottomIsLight(im);
        if (cur === i) paintDots();
      };
      // the resized copy failed: try the original, then drop the slide
      im.onerror = function () {
        if (!im._tried && im.getAttribute("src") !== src) { im._tried = true; im.src = src; return; }
        im.onerror = null; s.classList.add("gone");   // kept, empty, so the dots still count right
      };
      track.appendChild(s);
    });
    var cur = 0, dots = null, live = null;
    car.addEventListener("click", function (e) {
      if (e.target.closest(".cmn-arrow, .cmn-dots")) return;
      openLightbox(imgs.map(function (u) { return { url: u, name: title, type: "image" }; }), cur);
    });
    if (n < 2) return car;
    car.insertAdjacentHTML("beforeend", '<button type="button" class="cmn-arrow prev" aria-label="' + esc(t("Previous")) + '">‹</button>' +
      '<button type="button" class="cmn-arrow next" aria-label="' + esc(t("Next")) + '">›</button><div class="cmn-dots"></div><span class="cmn-live" aria-live="polite"></span>');
    dots = car.querySelector(".cmn-dots"); live = car.querySelector(".cmn-live");
    var busy = false;
    function go(i) { if (busy) return; i = Math.max(0, Math.min(n - 1, i)); track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" }); }
    // one step; past either end it keeps moving the same way: a copy of the picture it
    // wraps to slides in, then the track jumps (unseen) to the real one
    function step(d) {
      if (busy) return;
      var to = cur + d;
      if (to >= 0 && to < n) { go(to); return; }
      busy = true;
      var W = track.clientWidth, real = d > 0 ? 0 : n - 1;
      var cl = track.children[real].cloneNode(true);
      track.style.scrollSnapType = "none";
      if (d > 0) track.appendChild(cl);
      else { track.insertBefore(cl, track.firstChild); track.scrollTo({ left: W, behavior: "instant" }); }
      cur = real; paintDots();
      requestAnimationFrame(function () {
        track.scrollTo({ left: d > 0 ? n * W : 0, behavior: "smooth" });
        var fin = false;
        function done() {
          if (fin) return; fin = true;
          track.removeEventListener("scrollend", done);
          cl.remove();
          track.scrollTo({ left: real * W, behavior: "instant" });
          track.style.scrollSnapType = "";
          busy = false;
        }
        track.addEventListener("scrollend", done);
        setTimeout(done, 700);   // browsers without scrollend
      });
    }
    car.querySelector(".prev").addEventListener("click", function () { step(-1); });
    car.querySelector(".next").addEventListener("click", function () { step(1); });
    car.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); step(e.key === "ArrowLeft" ? -1 : 1); }
    });
    var tick = null;
    track.addEventListener("scroll", function () {
      if (busy || tick) return;
      tick = requestAnimationFrame(function () {
        tick = null;
        if (busy) return;
        var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
        if (i !== cur) { cur = Math.max(0, Math.min(n - 1, i)); paintDots(); }
      });
    }, { passive: true });
    function paintDots() {
      var slots = Math.min(5, n), start = Math.max(0, Math.min(cur - 2, n - slots));
      var h = "";
      for (var k = start; k < start + slots; k++) {
        var small = (k === start && start > 0) || (k === start + slots - 1 && start + slots < n);
        h += '<span class="cmn-dot' + (k === cur ? " on" : "") + (small ? " small" : "") + '" data-i="' + k + '"></span>';
      }
      dots.innerHTML = h;
      var im = track.children[cur] && track.children[cur].querySelector("img");
      car.classList.toggle("dots-dark", !(im && im._light === false));   // dark dots unless the picture is dark
      live.textContent = t("Picture") + " " + (cur + 1) + " / " + n;
    }
    dots.addEventListener("click", function (e) { var d = e.target.closest(".cmn-dot"); if (d) go(parseInt(d.getAttribute("data-i"), 10)); });
    paintDots();
    return car;
  }
  // is the strip under the dots light? (null when the picture can't be read)
  function commonsBottomIsLight(im) {
    try {
      var c = document.createElement("canvas"), w = 60, h = 8;
      c.width = w; c.height = h;
      var x = c.getContext("2d");
      var iw = im.naturalWidth, ih = im.naturalHeight;
      x.drawImage(im, 0, ih * 0.9, iw, ih * 0.06, 0, 0, w, h);
      var d = x.getImageData(0, 0, w, h).data, sum = 0;
      for (var i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      return sum / (d.length / 4) > 140;
    } catch (e) { return null; }
  }
  // an item as a forum-style row
  function commonsRow(it) {
    var st = commonsKindStyle(it.kind);
    var firstCol = it.image
      ? '<span class="row-thumb cmn-thumb"><img src="' + esc(commonsThumb(it, 160)) + '" loading="lazy" alt="" referrerpolicy="no-referrer"></span>'
      : '<span class="avatar cmn-ico" style="background:' + st.color + '">' + ic(st.icon) + "</span>";
    var row = el('<a class="msg-row" href="#/commons/' + commonsPlural(it.kind) + "/" + esc(it.slug) + '">' + firstCol +
      '<div class="body"><div class="titleline"><h3>' + esc(it.title) + "</h3>" + commonsReviewPill(it) +
      (it.status === "discontinued" ? '<span class="pill">' + esc(t("Discontinued")) + "</span>" : "") + "</div>" +
      (it.summary ? '<div class="row-preview">' + esc(it.summary) + "</div>" : "") +
      '<div class="sub">' + [it.author ? "<span>" + esc(it.author) + "</span>" : "",
        commonsPrice(it) ? "<span>" + esc(commonsPrice(it)) + "</span>" : "",
        it.works_with && it.works_with.length ? "<span>" + esc(it.works_with.join(", ")) + "</span>" : "",
        it.discussions_count ? '<span class="cmn-disc-n" title="' + esc(t("Discussions")) + '">' + ic("comment") + " " + it.discussions_count + "</span>" : ""
      ].filter(Boolean).join('<span class="dot">·</span>') +
      "</div></div></a>");
    var img = row.querySelector(".row-thumb img");
    if (img) img.onerror = function () { this.onerror = null; this.closest(".row-thumb").classList.add("broken"); };
    return row;
  }

  // The Commons page has the forums' Summarize bar (what was added or changed in a
  // window, one shared cached summary per day window) and a New button: items added
  // since you last cleared New that you haven't opened yet (commons_new / commons_new_read).
  function viewCommons(autoWin) {
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Commons") }]);
    clear(app);
    api("commons_home").then(function (d) {
      clear(app);
      var head = el('<div class="page-head"></div>');
      var titleCol = el('<div><h1>' + ic("cubes") + " " + esc(t("Commons")) + "</h1>" +
        '<div class="sub">' + esc(t("Things the Decent community makes and shares: apps, skins, extensions, profiles, reference shots, 3D prints, accessories, devices and mods. Almost all free.")) + "</div></div>");
      var newPanel = el('<div class="ra-out cmn-new-out"></div>');
      var newCtl = null;
      var sb = summarizeBar(d.last_visit, function (win, peek) {
        return api("commons_summary", Object.assign({ peek: peek ? 1 : 0 }, win));
      }, { pinInfo: { action: "commons_summary", params: {}, label: t("Commons") },
           urlBase: "/dcamp/commons/summary", baseUrl: "/dcamp/commons", autoWin: autoWin,
           onShow: function () { if (newCtl) newCtl.hide(); } });
      newCtl = commonsNewButton(sb.bar, newPanel, d.new_count, function () { sb.hide(); });
      titleCol.appendChild(sb.bar);
      head.appendChild(titleCol);
      app.appendChild(head); app.appendChild(sb.out); app.appendChild(newPanel);
      if (IS_ADMIN && d.needs_review > 0) {
        app.appendChild(el('<a class="mod-home-note cmn-review" href="/admin/commons.adp?review=needs_review" target="_blank">' + ic("gavel") + " " +
          esc(tn("{n} item(s) waiting for review", d.needs_review)) + " " + ic("chevron-right") + "</a>"));
      }
      var grid = el('<div class="grid"></div>');
      d.kinds.forEach(function (k) {
        var st = commonsKindStyle(k.kind);
        grid.appendChild(el('<a class="proj-card" href="#/commons/' + esc(k.plural) + '"><div class="swatch" style="background:' + st.color + '">' + ic(st.icon) + "</div>" +
          "<h3>" + esc(t(k.name)) + ' <span class="cmn-count">' + k.count + "</span></h3><p>" + esc(t(k.description)) + "</p></a>"));
      });
      app.appendChild(grid);
      app.appendChild(el('<p class="cmn-foot"><a href="' + esc(d.web_url) + '" target="_blank" rel="noopener">' + esc(t("Commons on the website")) + ' →</a> · <a href="/api/commons" target="_blank">' + esc(t("For programs: the JSON API")) + "</a></p>"));
    }).catch(showError);
  }
  // the Commons "New" button (after Summarize) and its list panel; returns {hide()}
  function commonsNewButton(barEl, panelEl, count, onShow) {
    var btn = el('<button type="button" class="btn small nfy-go" aria-expanded="false">' + esc(t("New")) +
      '<span class="ra-pip' + (count ? "" : " hidden") + '">' + (count > 99 ? "99+" : count) + "</span></button>");
    var shown = false;
    function setCount(n) {
      var pip = btn.querySelector(".ra-pip");
      pip.textContent = n > 99 ? "99+" : n; pip.classList.toggle("hidden", !n);
    }
    function hide() { shown = false; clear(panelEl); btn.classList.remove("on"); btn.setAttribute("aria-expanded", "false"); }
    function show() {
      if (onShow) onShow();
      shown = true; btn.classList.add("on"); btn.setAttribute("aria-expanded", "true");
      panelEl.innerHTML = '<div class="empty">' + esc(t("Loading…")) + "</div>";
      api("commons_new").then(function (r) {
        if (!shown) return;
        clear(panelEl); setCount(r.count);
        var box = el('<div class="summary-box cmn-new"><div class="summary-h">' + esc(t("New in the Commons")) + "</div></div>");
        if (!r.items.length) {
          box.appendChild(el('<div class="cmn-new-empty">' + esc(t("Nothing new since you last looked.")) + "</div>"));
        } else {
          var list = el('<div class="msg-list"></div>');
          r.items.forEach(function (it) { list.appendChild(commonsRow(it)); });
          box.appendChild(list);
          var mb = el('<button type="button" class="btn small subtle">' + ic("check-double") + " " + esc(t("Mark all as seen")) + "</button>");
          mb.addEventListener("click", function () {
            mb.disabled = true;
            api("commons_new_read", {}, "POST").then(function () { setCount(0); show(); })
              .catch(function (e) { mb.disabled = false; toast((e && e.message) || t("Couldn't mark New as read."), "warn"); });
          });
          var foot = el('<div class="cmn-new-foot"></div>');
          foot.appendChild(mb);
          box.appendChild(foot);
        }
        panelEl.appendChild(box);
      }).catch(function (e) { panelEl.innerHTML = '<div class="summary-box err">' + esc((e && e.message) || t("Couldn't load")) + "</div>"; });
    }
    btn.addEventListener("click", function () { shown ? hide() : show(); });
    var anchor = barEl.querySelector(".sum-go");
    if (anchor) anchor.insertAdjacentElement("afterend", btn); else barEl.appendChild(btn);
    return { hide: function () { if (shown) hide(); } };
  }

  function viewCommonsKind(plural, qs) {
    var params = new URLSearchParams((qs || "").replace(/^\?/, ""));
    var st = { q: params.get("q") || "", tag: params.get("tag") || "", ww: params.get("works_with") || "", offset: 0, total: 0 };
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Commons"), href: "#/commons" }, { label: "…" }]);
    clear(app);
    var list = null, more = null, chips = null, head = null, countEl = null;
    function syncUrl() {
      var p = []; if (st.q) p.push("q=" + encodeURIComponent(st.q)); if (st.tag) p.push("tag=" + encodeURIComponent(st.tag));
      if (st.ww) p.push("works_with=" + encodeURIComponent(st.ww));
      history.replaceState({}, "", "/dcamp/commons/" + plural + (p.length ? "?" + p.join("&") : ""));
    }
    function load(reset) {
      if (reset) { st.offset = 0; }
      return api("commons_list", { kind: plural, q: st.q, tag: st.tag, works_with: st.ww, offset: st.offset }).then(function (d) {
        if (!head) {
          setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Commons"), href: "#/commons" }, { label: t(d.name) }]);
          var ks = commonsKindStyle(d.kind);
          head = el('<div class="page-head"><div><h1><span class="cmn-h-ico" style="background:' + ks.color + '">' + ic(ks.icon) + "</span> " + esc(t(d.name)) + "</h1>" +
            '<div class="sub">' + esc(t(d.description)) + "</div></div></div>");
          app.appendChild(head);
          var form = el('<form class="cmn-search" role="search"><input type="search" placeholder="' + esc(t("Search")) + '" aria-label="' + esc(t("Search")) + '"><button class="btn small" type="submit">' + esc(t("Search")) + "</button></form>");
          var inp = form.querySelector("input"); inp.value = st.q;
          form.addEventListener("submit", function (e) { e.preventDefault(); st.q = inp.value.trim(); syncUrl(); load(true); });
          app.appendChild(form);
          chips = el('<div class="cmn-chips"></div>');
          app.appendChild(chips);
          countEl = el('<div class="cmn-total"></div>');
          app.appendChild(countEl);
          list = el('<div class="msg-list"></div>');
          app.appendChild(list);
          more = el('<button class="btn cmn-more hidden">' + esc(t("Show more")) + "</button>");
          more.addEventListener("click", function () { st.offset += 40; load(false); });
          app.appendChild(more);
        }
        if (reset) {
          clear(list); clear(chips);
          // reached from an item's "Works with": that filter shows as a chip you can clear
          if (st.ww) {
            var wc = el('<button type="button" class="cmn-chip on">' + esc(t("Works with")) + " " + esc(st.ww) + " " + ic("xmark") + "</button>");
            wc.addEventListener("click", function () { st.ww = ""; syncUrl(); load(true); });
            chips.appendChild(wc);
          }
          (d.tags || []).forEach(function (x) {
            var on = st.tag.toLowerCase() === x.tag.toLowerCase();
            var c = el('<button type="button" class="cmn-chip' + (on ? " on" : "") + '">' + esc(x.tag) + " <span>" + x.count + "</span></button>");
            c.addEventListener("click", function () { st.tag = on ? "" : x.tag; syncUrl(); load(true); });
            chips.appendChild(c);
          });
        }
        st.total = d.total;
        countEl.textContent = tn(d.total == 1 ? "{n} item" : "{n} items", d.total);
        if (!d.items.length && reset) list.appendChild(el('<div class="empty">' + esc(t("Nothing here yet.")) + "</div>"));
        d.items.forEach(function (it) { list.appendChild(commonsRow(it)); });
        more.classList.toggle("hidden", st.offset + d.items.length >= d.total);
      }).catch(showError);
    }
    load(true);
  }

  function commonsKindLabel(kind) {
    return t({ app: "Apps", web: "Websites", skin: "Skins", extension: "Extensions", profile: "Profiles", shot: "Reference shots", print: "3D prints", accessory: "Accessories", device: "Devices", mod: "Mods", module: "Modules" }[kind] || kind);
  }
  function commonsCrumbs(it) {
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Commons"), href: "#/commons" },
      { label: commonsKindLabel(it.kind), href: "#/commons/" + commonsPlural(it.kind) }, { label: it.title }]);
  }
  function commonsTodoLabel(on, decaid, de1app) {
    // de1app: how many skins the de1app installs from it (lib/commons_installs.tcl commons_de1app_button)
    if (de1app) return on ? ic("square-check") + " " + esc(t("Waiting for the de1app")) : ic("download") + " " + esc(t(de1app > 1 ? "Install these skins in the de1app" : "Install this skin in the de1app"));
    if (decaid) return on ? ic("square-check") + " " + esc(t("Waiting for Decaid")) : ic("download") + " " + esc(t("Install this skin in Decaid"));
    return on ? ic("square-check") + " " + esc(t("On my to-do list")) : ic("square-plus") + " " + esc(t("To-do"));
  }
  // a skin Decaid installs, once it's on the list: what happens next
  function commonsDecaidNote(d) {
    return '<p class="cmn-decaid-note" style="margin:8px 0 12px;padding:10px 12px;border-radius:8px;background:var(--bg2,#f6f5f2)">' + esc(t("The next time you start Decaid, this skin will be installed.")) + " " +
      esc(t("Note: you need to be running the %s in Decaid for that to work.")).replace("%s", '<a href="' + esc(d.decaid_plugin) + '" target="_blank" rel="noopener">' + esc(t("Decent Commons plugin")) + "</a>") + "</p>";
  }
  function commonsDe1appNote() {
    return '<p class="cmn-decaid-note" style="margin:8px 0 12px;padding:10px 12px;border-radius:8px;background:var(--bg2,#f6f5f2)">' + esc(t("The next time you start the de1app, it will ask you to install this skin, and then offer to switch to it.")) + " " +
      esc(t("Note: the de1app needs to be signed in to your Decent account, and running its Decent Commons extension (built into new versions of the de1app, and turned on by default).")) + "</p>";
  }
  // A Commons item (commons_item's answer) as page parts: head (icon + title),
  // byline and content.  Used on its own, and by viewMessage as the body of the
  // item's discussion thread.
  function commonsItemParts(d) {
    var it = d.item, st = commonsKindStyle(it.kind);
    var head = el('<div class="head"></div>');
    head.appendChild(el('<span class="avatar lg cmn-ico" style="background:' + st.color + '">' + ic(st.icon) + "</span>"));
    head.appendChild(el("<h1>" + esc(it.title) + "</h1>"));
    var byline = el('<div class="byline"></div>');
    byline.insertAdjacentHTML("beforeend", commonsReviewPill(it) + (it.author ? "<span>" + (it.author_url ? '<a href="' + esc(it.author_url) + '" target="_blank" rel="noopener">' + esc(it.author) + "</a>" : esc(it.author)) + "</span>" : "") +
      (commonsPrice(it) ? '<span class="when">' + esc(commonsPrice(it)) + "</span>" : ""));
    var imgs = (it.images && it.images.length) ? it.images : (it.image ? [it.image] : []);
    var body = '<div class="cmn-photo-slot"></div><p class="cmn-lead">' + esc(it.summary) + "</p>";
    var verbs = { app: "Get the app", web: "Visit the website", skin: "Get the skin", extension: "Get the extension", profile: "Get the profile", shot: "See the shot", print: "Read more", accessory: "Buy from the maker", device: "See the device", mod: "See how it's done", module: "See the code" };
    // the main link, then the other links (App Store, source code...) as buttons beside it
    // a skin Decaid installs gets "Install this skin in Decaid" instead of "Get the skin" (lib/commons_installs.tcl)
    var appskin = d.decaid || d.de1app_skins > 0;
    var appNote = function () { return d.decaid ? commonsDecaidNote(d) : commonsDe1appNote(); };
    var btns = (it.url && !appskin ? '<a class="btn primary" href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(t(verbs[it.kind] || "Open")) + " " + ic("arrow-up-right-from-square") + "</a>" : "") +
      (it.links || []).map(function (l) { return '<a class="btn" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + "</a>"; }).join("");
    // To-do: the member's apps install it next time they start (lib/commons_installs.tcl)
    if (d.signed_in) btns += '<button type="button" class="btn cmn-todo' + (appskin && d.todo !== "pending" ? " primary" : "") + (d.todo === "pending" ? " on" : "") + '">' + commonsTodoLabel(d.todo === "pending", d.decaid, d.de1app_skins) + "</button>";
    if (btns) body += '<p class="cmn-btns">' + btns + "</p>";
    if (appskin) body += '<div class="cmn-decaid-slot">' + (d.todo === "pending" ? appNote() : "") + "</div>";
    if (d.signed_in && it.install && it.install.length) body += '<p class="cmn-installs">' + esc(t("Installs from")) + " " + esc(it.install.map(function (x) { return x.app === "de1app" ? "the de1app" : x.app; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(", ")) + ' · <a href="/commons/todo" target="_blank" rel="noopener">' + esc(t("My to-do list")) + "</a></p>";
    body += d.description_html || "";
    if (it.shot && it.shot.web_url) body += '<p><a href="' + esc(it.shot.web_url) + '" target="_blank">' + esc(t("See the full shot chart")) + " →</a></p>";
    var facts = [];
    if (it.license && it.license !== "unknown" && !((it.kind === "accessory" || it.kind === "device") && it.license === "commercial"))
      facts.push([t("License"), it.license_url ? '<a href="' + esc(it.license_url) + '" target="_blank" rel="noopener">' + esc(it.license_name || it.license) + "</a>" : esc(it.license_name || it.license)]);
    if (it.platforms && it.platforms.length) facts.push([t("Runs on"), esc(it.platforms.join(", "))]);
    // each device a chip: everything of this kind that works with it
    if (it.works_with && it.works_with.length) facts.push([t("Works with"), it.works_with.map(function (x) { return '<a class="pill" href="#/commons/' + commonsPlural(it.kind) + "?works_with=" + encodeURIComponent(x) + '">' + esc(x) + "</a>"; }).join(" ")]);
    if (it.tags && it.tags.length) facts.push([t("Tags"), it.tags.map(function (x) { return '<a class="pill" href="#/commons/' + commonsPlural(it.kind) + "?tag=" + encodeURIComponent(x) + '">' + esc(x) + "</a>"; }).join(" ")]);
    if (facts.length) body += '<dl class="cmn-facts">' + facts.map(function (f) { return "<dt>" + esc(f[0]) + "</dt><dd>" + f[1] + "</dd>"; }).join("") + "</dl>";
    // threads about this item: dcamp ones open here, Decent Forum ones (owners only) and
    // Decent blog posts and docs in a new tab
    if (it.discussions && it.discussions.length) {
      body += '<section class="cmn-disc"><h3>' + esc(t("Discussions")) + "</h3><ul>" + it.discussions.map(function (x) {
        var dc = x.site === "dcamp";
        var href = dc && x.id ? "#/message/" + x.id + "?" + (x.comment ? "c=" + x.comment + "&" : "") + "from=commons/" + commonsPlural(it.kind) + "/" + it.slug : x.url;
        return '<li><a href="' + esc(href) + '"' + (dc && x.id ? "" : ' target="_blank" rel="noopener"') + ">" + esc(x.title) + "</a>" +
          '<span class="cmn-disc-meta">' + esc(dc ? "dcamp" : x.site === "blog" ? t("Decent blog") : x.site === "docs" ? t("Decent docs") : t("Decent Forum (owners only)")) +
          (x.replies > 0 ? " · " + x.replies + " " + esc(x.replies === 1 ? t("reply") : t("replies")) : "") + "</span></li>";
      }).join("") + "</ul></section>";
    }
    // staff see "Admin: Public page → · Edit"; everyone else the public page link; both "Submit a change"
    body += '<p class="cmn-foot">' + (d.edit_url ? esc(t("Admin")) + ": " : "") + '<a href="' + esc(it.web_url) + '" target="_blank" rel="noopener">' + esc(t("Public page")) + " →</a>" +
      (d.edit_url ? ' · <a href="' + esc(d.edit_url) + '" target="_blank">' + esc(t("Edit")) + "</a>" : "") +
      // members suggest a change on the website's form; staff apply it
      (d.change_url ? ' · <a href="' + esc(d.change_url) + '" target="_blank" rel="noopener">' + esc(t("Submit a change")) + "</a>" : "") + "</p>";
    var content = el('<div class="content">' + body + "</div>");
    var todoBtn = content.querySelector(".cmn-todo");
    if (todoBtn) todoBtn.addEventListener("click", function () {
      var on = !todoBtn.classList.contains("on");
      todoBtn.disabled = true;
      api("commons_todo", { slug: it.slug, on: on ? 1 : 0 }, "POST").then(function (r) {
        todoBtn.classList.toggle("on", r.todo === "pending");
        todoBtn.innerHTML = commonsTodoLabel(r.todo === "pending", d.decaid, d.de1app_skins);
        if (appskin) { todoBtn.classList.toggle("primary", r.todo !== "pending"); var ns = content.querySelector(".cmn-decaid-slot"); if (ns) ns.innerHTML = r.todo === "pending" ? appNote() : ""; }
      }).catch(showError).then(function () { todoBtn.disabled = false; });
    });
    var slot = content.querySelector(".cmn-photo-slot");
    // a video plays in the entry; its own thumbnail (…-video.jpg) isn't repeated as a photo
    if (it.video && it.video.youtube) {
      imgs = imgs.filter(function (u) { return !/-video\.jpg$/.test(u); });
      var vb = el('<div class="cmn-video" style="position:relative;width:100%;aspect-ratio:16/9;margin:0 0 12px;border-radius:10px;overflow:hidden;background:#000"><iframe title="' + esc(it.title) + '" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe></div>');
      vb.querySelector("iframe").src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(it.video.youtube) + "?rel=0&playsinline=1";
      slot.before(vb);
    }
    if (imgs.length) slot.replaceWith(commonsCarousel(imgs, it.title)); else slot.remove();
    return { head: head, byline: byline, content: content };
  }

  // /dcamp/commons/<kind>/<slug>: an item opens as its discussion thread (the item
  // card is the topic, replies below), so it works like any forum thread.  An item
  // with no thread (not public yet: the submitter or staff looking) shows the card alone.
  function viewCommonsItem(plural, slug, commentId) {
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Commons"), href: "#/commons" }, { label: "…" }]);
    clear(app);
    api("commons_item", { slug: slug }).then(function (d) {
      if (d.thread_id) { viewMessage(d.thread_id, commentId, false, d); return; }
      var it = d.item;
      commonsCrumbs(it);
      clear(app);
      var parts = commonsItemParts(d);
      var det = el('<div class="msg-detail cmn-item"></div>');
      det.appendChild(parts.head);
      det.appendChild(parts.byline);
      det.appendChild(parts.content);
      app.appendChild(det);
    }).catch(showError);
  }

  function viewBookmarks() {
    stopPoll();
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Bookmarks") }]);
    clear(app);
    var head = el('<div class="page-head"><div><h1>' + ic("bookmark") + " " + esc(t("Bookmarks")) + "</h1>" +
      '<div class="sub">' + esc(t("Posts and comments you've saved, newest first. Only you can see them.")) + "</div></div></div>");
    var pin = el('<button type="button" class="btn small">' + ic("thumbtack") + " " + esc(t("Show in sidebar")) + "</button>");
    pin.addEventListener("click", function () { sbPin({ kind: "bookmarks", label: t("Bookmarks") }, null); });
    head.appendChild(pin);
    app.appendChild(head);
    var list = el('<div class="summary-box bm-page"></div>');
    app.appendChild(list);
    loadBookmarksInto(list, 0);
  }

  // A "✨ Summarize [window ▾] [button]" control + its output area.
  // `lastVisit` (unix seconds, 0/falsy if unknown) adds a pre-selected
  // "since your last visit (N days)" option; day options 1..30 follow. The window
  // is always whole days (#8) so it matches the day-bucketed summary cache.
  // runFn(win, peek) -> Promise(d), where win is {days:N}.
  // opts (optional):
  //   pinInfo {action, params, label} — shows a "Show in sidebar" button whenever a
  //     summary is displayed; clicking it pins the summary into the persistent left
  //     sidebar (see sbPin) and clears it here.
  //   initial {key, summary, mine, hours, days} — seed + display immediately, used by
  //     the sidebar's OWN instance to restore a saved summary (skips the peek).
  //   onGenerate(data) — called after a fresh summary is generated (the sidebar uses
  //     it to persist the latest content across browser sessions).
  function summarizeBar(lastVisit, runFn, opts) {
    opts = opts || {};
    // #8: the since-last-visit window is expressed in whole DAYS (never hours), so
    // it lines up with the day-bucketed summary cache instead of mismatching it.
    var daysSince = lastVisit ? defaultSummaryDays(lastVisit) : 0;   // 1..30, or 0 when no last-visit signal
    var peekDays = defaultSummaryDays(lastVisit);   // day window used for the free peek (== daysSince when known)
    var bar = el('<div class="summarize-bar">' +
      '<select class="days-sel" title="' + esc(t("Summary window")) + '"></select>' +
      '<button class="btn primary small sum-go">' + esc(t("Summarize")) + '</button>' +
      (opts.pinInfo ? '<button class="btn small sum-pin hidden">' + ic("thumbtack") + " " + esc(t("Show in sidebar")) + '</button>' : '') +
      '</div>');
    var sel = bar.querySelector(".days-sel");
    if (daysSince) {
      var ov = document.createElement("option");
      ov.value = "v"; ov.selected = true;
      ov.textContent = t("since your last visit") + " (" + tn(daysSince === 1 ? "{n} day" : "{n} days", daysSince) + ")";
      sel.appendChild(ov);
    }
    for (var i = 1; i <= 30; i++) {
      var o = document.createElement("option");
      o.value = i; o.textContent = tn(i === 1 ? "past {n} day" : "past {n} days", i);
      if (!daysSince && i === peekDays) o.selected = true;
      sel.appendChild(o);
    }
    var out = el('<div class="summary-out"></div>');
    var goBtn = bar.querySelector(".sum-go");
    var pinBtn = bar.querySelector(".sum-pin");
    var cached = null;    // {key, summary, mine, hours, days} — a generated/peeked summary (free to re-Show)
    var shown = false;    // is a summary currently displayed?
    // Reflect the shown/hidden state in the address bar so a summary survives
    // "follow a link, press Back" and can be bookmarked (opts.urlBase set only for
    // the home + per-forum bars).  0 = since your last visit, N = past N days.
    function winNum() { return sel.value === "v" ? 0 : parseInt(sel.value, 10); }
    function syncUrl(showing) {
      if (!opts.urlBase) return;
      var cur = location.pathname;
      var onSummary = cur === opts.urlBase || cur.indexOf(opts.urlBase + "/") === 0;
      if (showing) {
        var target = opts.urlBase + "/" + winNum();
        if (cur === target) return;
        // fresh Summarize from the plain page pushes (Back returns to the page);
        // changing the window while already on a summary URL just replaces.
        // ...and so does arriving from a sibling panel's URL (Recent activity), which this replaces
        var fromPeer = (opts.replaceFrom || []).indexOf(cur) >= 0;
        history[(onSummary || fromPeer) ? "replaceState" : "pushState"]({}, "", target);
      } else if (onSummary) {
        history.replaceState({}, "", opts.baseUrl);
      }
    }
    function render(d) {
      var h = (d.visit || d.hours)   // d.hours kept for backward-compat with older saved sidebar state
        ? esc(t("Summary · since your last visit"))
        : esc(t("Summary · past")) + " " + (d.days || 7) + " " + ((d.days || 7) === 1 ? t("day") : t("days"));
      // Day summaries are shared and deliberately allowed to be stale — one is
      // generated per day and everybody reads that copy rather than each paying
      // for their own. Say when it was made so nobody mistakes it for live.
      if (d.as_of) h += ' <span class="sum-age">· ' + esc(t("as of")) + " " + esc(ago(d.as_of)) + "</span>";
      // whole-forum digests (the home page) also carry a personal "you were
      // mentioned" block; per-forum/thread summaries never set d.mine.
      var mine = d.mine ? '<div class="summary-box mine"><div class="summary-h">' + esc(t("You were mentioned:")) + "</div>" + d.mine + "</div>" : "";
      out.innerHTML = mine + '<div class="summary-box"><div class="summary-h">' + h + "</div>" + d.summary + "</div>";
      collapsifySummary(out);
      if (opts.onShow) opts.onShow();   // e.g. close Recent activity (before the URL changes)
      shown = true; syncUrl(true); updateLabel();
    }
    function hide(keepUrl) { clear(out); shown = false; if (!keepUrl) syncUrl(false); updateLabel(); }   // keepUrl: a sibling panel is taking over the URL
    // shown -> "Hide summary"; cached for the selected window -> "Show summary"; else "Summarize"
    function updateLabel() {
      goBtn.textContent = shown ? t("Hide summary")
        : (cached && sel.value === cached.key) ? t("Show summary") : t("Summarize");
      if (pinBtn) pinBtn.classList.toggle("hidden", !(shown && cached));   // pin only a displayed summary
    }
    // Picking a window asks the server whether that exact summary is already
    // cached, and shows it if so — the whole point of this control is that an
    // existing summary should APPEAR, not sit behind a second tap.  The peek is
    // one indexed SELECT server-side with no AI call, so it is cheap enough to
    // run on every change.  A miss leaves the button on "Summarize": we never
    // silently spend a generation just because somebody browsed the dropdown.
    var probeSeq = 0, probeTimer = null;
    function probeWindow(auto, wasShown, genOnMiss) {
      // The "since your last visit" window is a whole-day window (daysSince), so it
      // maps onto the SAME shared day cache — peek it too rather than forcing a
      // fresh per-viewer generation on every visit (John: use the cached daily
      // summary, don't recalculate).
      var isV = sel.value === "v";
      var wantDays = isV ? daysSince : parseInt(sel.value, 10);
      if (!wantDays) { updateLabel(); return; }
      var want = sel.value, mine = ++probeSeq;
      runFn({ days: wantDays }, true).then(function (d) {
        if (mine !== probeSeq || sel.value !== want) return;   // they moved on while we asked
        if (d && d.cached && d.summary) {
          if (isV) d.visit = 1;   // label as "since your last visit"
          cached = { key: want, summary: d.summary, days: d.days, as_of: d.as_of, visit: d.visit };
          if (auto) render(d); else updateLabel();
        } else {
          cached = null;
          if (wasShown) syncUrl(false);   // nothing to show for the new window
          updateLabel();
          if (genOnMiss) goBtn.click();   // bookmarked URL with nothing cached → generate once
        }
      }).catch(function () { updateLabel(); if (genOnMiss) goBtn.click(); });
    }
    // changing the window invalidates a shown summary (it was for a different window)
    sel.addEventListener("change", function () {
      var wasShown = shown;
      // drop the stale summary but leave the URL alone for now: if the new
      // window turns out to be cached, render() replaces the address in place
      // instead of pushing a history entry for every flick of the dropdown.
      if (shown) { clear(out); shown = false; }
      updateLabel();
      if (probeTimer) clearTimeout(probeTimer);
      probeTimer = setTimeout(function () { probeWindow(true, wasShown); }, 120);
    });
    goBtn.addEventListener("click", function () {
      if (shown) { hide(); return; }
      if (cached && sel.value === cached.key) { render(cached); return; }   // Show cached, no API call
      var isVisit = sel.value === "v";
      var win = isVisit ? { days: daysSince } : { days: parseInt(sel.value, 10) };
      function onGenerated(d) {
        if (isVisit) d.visit = 1;   // #8: label as "since your last visit" though the window is days
        cached = { key: sel.value, summary: d.summary, mine: d.mine, visit: d.visit, days: d.days };
        render(d);
        if (opts.onGenerate) opts.onGenerate(cached);
      }
      function onGenFail(e) { out.innerHTML = '<div class="summary-box err">' + esc((e && e.message) || t("Summary failed")) + "</div>"; shown = false; updateLabel(); }
      // Stream when we know the action (all the real bars carry pinInfo.action:
      // home/forum/thread/chat) — shows live progress instead of a frozen spinner.
      var streamAct = opts.pinInfo && opts.pinInfo.action;
      if (streamAct) {
        streamSummarize(streamAct, Object.assign({}, opts.pinInfo.params || {}, { days: win.days }), out, onGenerated, onGenFail);
        return;
      }
      out.innerHTML = '<div class="summary-box loading">' + (isVisit
        ? esc(t("Summarizing what's new since your last visit"))
        : esc(t("Summarizing the past")) + " " + win.days + " " + (win.days === 1 ? t("day") : t("days"))) + "…</div>";
      runFn(win, false).then(onGenerated).catch(onGenFail);
    });
    if (pinBtn) pinBtn.addEventListener("click", function () {
      if (!cached) return;
      sbPin({ action: opts.pinInfo.action, params: opts.pinInfo.params || {}, label: opts.pinInfo.label || t("Summary"), lastVisit: lastVisit || 0 }, cached);
      hide();   // the summary now lives in the sidebar
    });
    if (opts.initial && opts.initial.summary) {
      // sidebar instance: restore the saved summary immediately (no peek round-trip)
      cached = opts.initial;
      if (cached.key != null) sel.value = cached.key;
      render(cached);
    } else if (opts.autoWin != null) {
      // landed on a /summary/<n> URL (bookmark or Back after following a link):
      // select that window and open it.  0 -> since your last visit (falls back to
      // the default day window when there's no last-visit signal); N -> past N days.
      // daysSince, not hoursSince (a rename leftover that threw a ReferenceError
      // and blanked the page on Back into a /summary/0 URL).  The "v" option only
      // exists when there IS a last-visit signal, which is what this guards.
      if (opts.autoWin === 0) { sel.value = daysSince ? "v" : String(Math.min(30, Math.max(1, peekDays))); }
      else sel.value = String(Math.min(30, Math.max(1, opts.autoWin)));
      // Peek the shared cache FIRST and render it when present; only spend a fresh
      // generation when nothing is cached for this window. Stops /summary/<n> (and
      // the since-your-last-visit view) from recalculating on every visit.
      probeWindow(true, false, true);
    } else {
      // peek on load (day window only): if a cached day summary exists, remember it so
      // the matching day option can Show it for free.  The visit option is never peeked
      // (per-viewer window, not shared-cached) so its first click always generates.
      // NOT auto-shown: opening a forum should not shove the thread list down the
      // page.  The to-do is about CHOOSING a window, which is handled above.
      probeWindow(false, false);
    }
    return { bar: bar, out: out, hide: function (keepUrl) { if (shown) hide(keepUrl); } };
  }

  // ===== pinned-summary sidebar =========================================
  // A summary can be "pinned" into a persistent left sidebar that survives view
  // changes AND browser restarts.  State lives in localStorage ({open, desc, data});
  // the width lives in a cookie.  The sidebar hosts its own summarizeBar (built from
  // the saved descriptor) so the "show summary" control sits at its top.
  var SB_LS = "dcamp_sidebar";        // localStorage: {open, desc:{action,params,label,lastVisit}, data}
  var SB_WCOOKIE = "dcamp_sidebar_w"; // cookie: sidebar width in px
  function sbState() { try { return JSON.parse(localStorage.getItem(SB_LS) || "null"); } catch (e) { return null; } }
  function sbSave(s) { try { localStorage.setItem(SB_LS, JSON.stringify(s)); } catch (e) { } }
  function sbClearLS() { try { localStorage.removeItem(SB_LS); } catch (e) { } }
  function measureTopbar() {
    var tb = document.getElementById("topbar");
    if (tb) document.documentElement.style.setProperty("--topbar-h", tb.offsetHeight + "px");
  }
  function sbClampW(w) { return Math.max(220, Math.min(w, Math.round(window.innerWidth * 0.6))); }
  function sbApplyWidth() {
    var w = parseInt(getCookie(SB_WCOOKIE), 10);
    if (!w || isNaN(w)) w = 340;
    document.documentElement.style.setProperty("--sbw", sbClampW(w) + "px");
  }
  var SB_ACT = null;   // the pinned Recent activity feed's element, when that is what the sidebar shows
  function sbRefreshActivity() { if (SB_ACT && SB_ACT.isConnected) return loadActivityInto(SB_ACT, null, SB_ACT.dcActLimit, true); }
  function sbRunFn(desc) {
    return function (win, peek) { return api(desc.action, Object.assign({ peek: peek ? 1 : 0 }, desc.params || {}, win)); };
  }
  function sbRender(state) {
    var sidebar = document.getElementById("dc-sidebar"), splitter = document.getElementById("dc-splitter");
    if (!sidebar) return;
    clear(sidebar); measureTopbar(); sbApplyWidth();
    var head = el('<div class="dc-sb-head"></div>');
    head.appendChild(el('<div class="dc-sb-title">' + esc(state.desc.label || t("Summary")) + "</div>"));
    SB_ACT = null; SB_NFY = null;
    var isFeed = state.desc.kind === "activity" || state.desc.kind === "new";
    if (state.desc.kind === "new") {
      head.firstChild.appendChild(el('<span class="ra-pip hidden"></span>'));   // the New count beside the title
      NFY.pills.push(head.firstChild.lastChild);
    }
    if (isFeed) {
      // green outlined button so it reads as clickable (Ira: grey looked inactive); dims + spins only while loading
      var rb = el('<button class="dc-sb-refresh" title="' + esc(t("Refresh")) + '">' + ic("arrows-rotate") + '<span class="dc-sb-lbl"> ' + esc(t("Refresh")) + "</span></button>");
      rb.addEventListener("click", function () {
        if (rb.classList.contains("busy")) return;
        rb.classList.add("busy");
        var done = function () { rb.classList.remove("busy"); };
        Promise.resolve(state.desc.kind === "new" ? nfyLoad(true) : sbRefreshActivity()).then(done, done);
        refreshBell(true);
      });
      head.appendChild(rb);
      var markSlot = el('<span class="dc-sb-markall"></span>');   // filled with the feed's "Mark all read" after each load
      head.appendChild(markSlot);
    }
    var isNew = state.desc.kind === "new";
    // New docked: a plain (X) right after "Read", all on one line
    var closeBtn = isNew
      ? el('<button class="dc-sb-close dc-sb-x" title="' + esc(t("Hide sidebar")) + '" aria-label="' + esc(t("Hide sidebar")) + '">' + ic("xmark") + "</button>")
      : el('<button class="dc-sb-close" title="' + esc(t("Hide sidebar")) + '">' + ic("xmark") + '<span class="dc-sb-lbl"> ' + esc(t("Hide sidebar")) + "</span></button>");
    closeBtn.addEventListener("click", sbHide);
    if (isNew) head.appendChild(closeBtn);
    else if (isFeed) {   // Refresh + Mark all read on line 1, Hide sidebar alone on line 2
      var row2 = el('<div class="dc-sb-row2"></div>');
      row2.appendChild(closeBtn);
      head.appendChild(row2);
    } else head.appendChild(closeBtn);
    sidebar.appendChild(head);
    var body = el('<div class="dc-sb-body"></div>');
    if (state.desc.kind === "activity") {
      // the recent-activity feed pinned into the sidebar (re-fetched fresh)
      var raout = el('<div class="ra-out"></div>');
      raout.dcPlaceMarkAll = function (mb) {
        clear(markSlot);
        if (!mb) return;
        var tb = mb.closest(".act-toolbar");
        markSlot.appendChild(mb);   // moving keeps its click handler
        if (tb) tb.remove();
      };
      body.appendChild(raout);
      SB_ACT = raout;
      loadActivityInto(raout);
    } else if (state.desc.kind === "new") {
      // New docked: rows open on the right; the opened row stays here, highlighted
      var nout = el('<div class="ra-out nfy-out nfy-docked"></div>');
      nout.dcPlaceMarkAll = function (can) {
        clear(markSlot);
        if (!can) return;
        var mb = el('<button type="button" class="btn small subtle act-markall" title="' + esc(t("Mark all read")) + '">' + ic("check-double") + '<span class="dc-sb-lbl"> ' + esc(t("Read")) + "</span></button>");
        mb.addEventListener("click", function () { mb.disabled = true; nfyMarkAll(); });
        markSlot.appendChild(mb);
      };
      body.appendChild(nout);
      SB_NFY = nout;
      NFY.kept = null;   // attached below, once in the page (renders skip detached views)
    } else if (state.desc.kind === "bookmarks") {
      var bmout = el('<div class="summary-box bm-page"></div>');
      body.appendChild(bmout);
      loadBookmarksInto(bmout, 0);
    } else {
      var hb = summarizeBar(state.desc.lastVisit || 0, sbRunFn(state.desc), {
        initial: state.data,
        onGenerate: function (data) { var s = sbState() || state; s.data = data; sbSave(s); }
      });
      body.appendChild(hb.bar); body.appendChild(hb.out);
    }
    sidebar.appendChild(body);
    if (SB_NFY) nfyAttach(SB_NFY, "sidebar");
    sidebar.classList.remove("hidden");
    if (splitter) splitter.classList.remove("hidden");
    document.body.classList.add("dc-has-sidebar");   // lets #app fill the pane (not center a narrow column)
  }
  // sbSave keeps the FULL state (incl. cached summary `data`) in localStorage so
  // this device shows it instantly; the server only ever needs the pin identity
  // {open,desc} (the summary regenerates on another device), so pin/unpin push a
  // slimmed payload rather than syncing on every data refresh.
  function sbPin(desc, data) {
    var state = { open: true, desc: desc, data: data }; sbSave(state); sbRender(state);
    prefPush("dcamp_sidebar", JSON.stringify({ open: true, desc: desc }));
  }
  function sbHide() {
    SB_ACT = null; SB_NFY = null; NFY.kept = null;
    sbClearLS(); prefPush("dcamp_sidebar", "");
    var sidebar = document.getElementById("dc-sidebar"), splitter = document.getElementById("dc-splitter");
    if (sidebar) { clear(sidebar); sidebar.classList.add("hidden"); }
    if (splitter) splitter.classList.add("hidden");
    document.body.classList.remove("dc-has-sidebar");
  }
  function sbInitSplitter() {
    var splitter = document.getElementById("dc-splitter"), shell = document.getElementById("dc-shell");
    if (!splitter || !shell) return;
    var dragging = false;
    splitter.addEventListener("pointerdown", function (e) {
      dragging = true; splitter.classList.add("dragging"); document.body.classList.add("dc-resizing");
      try { splitter.setPointerCapture(e.pointerId); } catch (x) { } e.preventDefault();
    });
    splitter.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      document.documentElement.style.setProperty("--sbw", sbClampW(e.clientX - shell.getBoundingClientRect().left) + "px");
    });
    function endDrag() {
      if (!dragging) return;
      dragging = false; splitter.classList.remove("dragging"); document.body.classList.remove("dc-resizing");
      var w = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--sbw"), 10);
      if (w) { setCookie(SB_WCOOKIE, w, 365); prefPush(SB_WCOOKIE, w); }
    }
    splitter.addEventListener("pointerup", endDrag);
    splitter.addEventListener("pointercancel", endDrag);
  }
  function initSidebar() {
    measureTopbar();
    window.addEventListener("resize", function () { measureTopbar(); sbApplyWidth(); });
    // the top bar also grows with the reader's text size, which fires no resize
    try { var _tb = document.getElementById("topbar"); if (_tb && window.ResizeObserver) new ResizeObserver(function () { measureTopbar(); }).observe(_tb); } catch (e) {}
    sbInitSplitter();
    var s = sbState();
    // `data` (cached summary HTML) may be absent when the pin was synced from
    // another device -- sbRender/summarizeBar handle that by offering Summarize.
    if (s && s.open && s.desc) sbRender(s);
  }
  // read-only banner shown in place of a composer for non-owners
  function readOnlyNotice() {
    return el('<div class="readonly-note">' + ic("lock") + " " + esc(t("You have read only access: posting is restricted to current owners of a Decent Espresso Machine.")) + '</div>');
  }

  // ---- clean-URL routing (no #) -----------------------------------------
  // The app builds "#/token" links everywhere internally; we translate to/from
  // human paths ONLY at the address-bar boundary.  dispatch() runs the router on
  // the internal token, so every view/link stays unchanged (same pattern as navim4).
  // Message tokens need an id<->slug lookup: outgoing via a client cache (filled as
  // messages are seen) with an async msg_link fallback; incoming via resolve_msg.
  // Board tokens use the bootstrap id<->slug map.
  var MSG_SLUGS = {};   // message id -> {slug, board_slug, project_id}
  var CUR_TOKEN = "/";  // internal token of the current view (for onProject() etc.)
  function boardSlug(pid) {
    for (var i = 0; i < PROJECTS.length; i++) { if (String(PROJECTS[i].id) === String(pid)) return PROJECTS[i].slug || ("f" + pid); }
    return "f" + pid;
  }
  function boardId(slug) {
    for (var i = 0; i < PROJECTS.length; i++) { if (PROJECTS[i].slug === slug) return PROJECTS[i].id; }
    return null;
  }
  function cacheMsg(o) {   // remember a message's slug so we can build its clean URL without a round-trip
    if (!o || o.id == null || !o.slug) return;
    var pid = (o.project_id != null) ? o.project_id : o.forum_id;
    MSG_SLUGS[o.id] = { slug: o.slug, project_id: pid, board_slug: (pid != null ? boardSlug(pid) : null) };
  }
  // internal token ("/message/733?c=1", "/project/3", "/chat", ...) -> clean path,
  // or null if a message slug isn't cached yet (go() then resolves it async).
  function tokenToPath(token) {
    token = token.replace(/^#/, "");
    var qs = "", qi = token.indexOf("?");
    if (qi >= 0) { qs = token.slice(qi); token = token.slice(0, qi); }
    var m;
    if ((m = token.match(/^\/project\/(\d+)\/summary\/(\d+)$/))) return "/dcamp/" + boardSlug(m[1]) + "/summary/" + m[2] + qs;
    if ((m = token.match(/^\/project\/(\d+)\/new$/))) return "/dcamp/" + boardSlug(m[1]) + "/new" + qs;
    if ((m = token.match(/^\/project\/(\d+)$/)))       return "/dcamp/" + boardSlug(m[1]) + "/" + qs;
    if ((m = token.match(/^\/message\/(\d+)$/))) {
      var c = MSG_SLUGS[m[1]];
      if (!c || !c.slug) return null;
      var base = "/dcamp/" + (c.board_slug || boardSlug(c.project_id)) + "/" + c.slug;
      // a ?c=<cid> deep-link becomes a clean path segment: /<board>/<slug>/<cid>
      var cm = qs.match(/^\?c=(\d+)$/);
      if (cm) return base + "/" + cm[1];
      return base + qs;
    }
    // DMs are shown at /dcamp/dm/<my-user-id>/<convo>: the id segment makes the link
    // self-identifying (and unique per viewer).  The bare conversation list stays /dcamp/dm.
    if ((m = token.match(/^\/pings(\/\d+)?$/))) return "/dcamp/dm" + (m[1] ? "/" + ((ME && ME.id) || 0) + m[1] : "") + qs;
    if (token === "" || token === "/") return "/dcamp/";
    return "/dcamp" + token + qs;
  }
  // navigate to an internal token: push the clean path, then dispatch (no hashchange).
  function go(token, replace) {
    token = token.replace(/^#/, "");
    var how = replace ? "replaceState" : "pushState";
    var path = tokenToPath(token);
    if (path === null) {   // message with an uncached slug -> resolve id->slug first
      var mm = token.match(/^\/message\/(\d+)(\?.*)?$/);
      if (mm) {
        api("msg_link", { id: mm[1] }).then(function (r) {
          MSG_SLUGS[mm[1]] = { slug: r.slug, board_slug: r.board_slug, project_id: r.project_id };
          // A real slug gives a clean URL; if the server still can't supply one
          // (degraded db missing the slug column), pushing "/dcamp/<board>/" + ""
          // would collapse onto the board path and look like "the URL didn't
          // change" — so leave the address bar as-is and just render the thread.
          if (r.slug) {
            var cm = (mm[2] || "").match(/^\?c=(\d+)$/);   // ?c=<cid> -> /<slug>/<cid>
            history[how]({}, "", "/dcamp/" + r.board_slug + "/" + r.slug + (cm ? "/" + cm[1] : (mm[2] || "")));
          }
          dispatch("/message/" + mm[1] + (mm[2] || ""));
        }).catch(function () { history[how]({}, "", "/dcamp/"); dispatch("/"); });
        return;
      }
      path = "/dcamp/";
    }
    history[how]({}, "", path);
    dispatch(token);
  }
  // Top-level path segments that are APP ROUTES, not board slugs.  Boards live in
  // the same flat namespace (/dcamp/<board>/…), so these win first; and the slug
  // minter refuses to hand a board (or a message) one of these, so nothing can
  // shadow a route.  Keep in sync with the dispatch() switch + dcamp_app.tcl's
  // ::dcamp_reserved_board_slugs.
  var RESERVED = { members: 1, settings: 1, help: 1, search: 1, find: 1, room: 1, chat: 1, dm: 1, pings: 1, summaries: 1, summary: 1, adminland: 1, p: 1, activity: 1, reactions: 1, bookmarks: 1, discuss: 1, commons: 1, x: 1 };
  // derive the internal token from the clean location.pathname, then dispatch.
  // Fired on first load, popstate (back/forward), and the old-#link upgrade.
  function route() {
    var raw = location.pathname.replace(/^\/support\/dcamp/, "").replace(/^\/dcamp/, "").replace(/\/+$/, "");
    var qs = location.search || "";
    if (raw === "") { dispatch("/"); return; }
    var segs = raw.replace(/^\//, "").split("/");
    var first = decodeURIComponent(segs[0]);
    // DMs are shown at /dcamp/dm/<uid>/<convo> (uid = viewer's dcamp id, makes the
    // link self-identifying); legacy /dcamp/dm/<convo> and /dcamp/pings/<convo> still
    // resolve.  Internal token stays "/pings"; the convo id is the trailing numeric seg.
    if (first === "dm" || first === "pings") {
      var convo = (segs[2] && /^\d+$/.test(segs[2])) ? segs[2] : (segs[1] || "");
      dispatch("/pings" + (convo ? "/" + convo : "") + qs); return;
    }
    if (RESERVED[first]) { dispatch(raw + qs); return; }   // /chat, /search/x, /adminland/x, …
    // otherwise the first segment is a board slug: /<board>[/ (new | <msg-slug>) ]
    var pid = boardId(first);
    // Most Popular Topics was merged into General Forum (2026-12-09): its own page
    // opens General with the Popular filter on (the server 301s it there too, as
    // /general-forum?filter=popular).  Its thread links still resolve below.
    if (segs.length === 1 && !pid && /^most-popular(-topics)?$/.test(first)) {
      first = "general-forum"; pid = boardId(first); qs = "?filter=popular";
    }
    if (segs.length === 1 && pid && /[?&]filter=popular\b/.test(qs)) {
      FORUM_FILTER.view = "popular"; FORUM_FILTER_ON = true; saveForumFilter();
      qs = ""; history.replaceState({}, "", "/dcamp/" + first);
    }
    if (segs.length === 1) { if (pid) dispatch("/project/" + pid + qs); else slugMiss(first); return; }
    // /<board>/summary[/<n>] -> that forum's summary, opened at window <n> (default 0).
    // Must precede the <slug>/<comment-id> branch below (a bare "0" is a valid id there).
    if (segs[1] === "summary") { dispatch(pid ? "/project/" + pid + "/summary/" + (/^\d+$/.test(segs[2] || "") ? segs[2] : "0") + qs : "/"); return; }
    if (segs.length === 2 && segs[1] === "new") { dispatch(pid ? "/project/" + pid + "/new" + qs : "/"); return; }
    if (segs.length === 2) {
      var mslug = decodeURIComponent(segs[1]);
      api("resolve_msg", { project_id: (pid || first), slug: mslug }).then(function (r) {
        MSG_SLUGS[r.id] = { slug: mslug, board_slug: first, project_id: pid };
        dispatch("/message/" + r.id + qs);
      }).catch(function () { slugMiss(mslug); });
      return;
    }
    // /<board>/<msg-slug>/<comment-id> -> deep-link to that comment in the thread
    if (segs.length === 3 && /^\d+$/.test(segs[2])) {
      var mslug3 = decodeURIComponent(segs[1]), cid3 = segs[2];
      api("resolve_msg", { project_id: (pid || first), slug: mslug3 }).then(function (r) {
        MSG_SLUGS[r.id] = { slug: mslug3, board_slug: first, project_id: pid };
        dispatch("/message/" + r.id + "?c=" + cid3 + (qs ? "&" + qs.replace(/^\?/, "") : ""));
      }).catch(function () { slugMiss(mslug3); });
      return;
    }
    dispatch("/");   // unexpected depth
  }

  // A clean URL whose board or thread no longer exists (deleted, renamed, mistyped):
  // rather than dropping the reader on the home page, search dcamp for its words.
  // The thread may be years old, so that search covers all time.
  var SEARCH_ALL_TIME = false;
  function slugMiss(slug) {
    var q = decodeURIComponent(String(slug || "")).replace(/[-_+.]+/g, " ").trim();
    if (q) SEARCH_ALL_TIME = true;
    dispatch(q ? "/search/" + encodeURIComponent(q) : "/");
  }

  // ---- dcamp modules (in-page) ----
  // Members change dcamp for themselves with modules: scripts from GitHub (pinned to a
  // commit) or from Decent, that run inside this page as the member who added them.
  // John 2026-12-11: members share their changes, and Decent builds the popular ones
  // into dcamp instead of reviewing pull requests. Server side: lib/page_modules.tcl
  // ("dcamp modules"), /support/api/page_modules?slot=dcamp. A module's script calls
  //   dcamp.module("<its manifest id>", function (m) { ... })
  // and uses only m (below), so dcamp can change inside without breaking modules:
  //   m.on(event, fn)   "route" {path}, "thread" {id, el, commons}, "project" {id, el, project},
  //                     "composer" {el, editor}, "home" {el}
  //   m.api(action, params, method)   dcamp's own API, as this member (Promise)
  //   m.page(name, fn(out, rest))     a page of its own at /dcamp/x/<name>[/rest]
  //   m.menu({label, icon, href | fn}) an entry in the account menu
  //   m.settings  the member's choices for the settings its manifest lists
  //   m.store.get(k) / set(k, v)      small per-browser storage, kept apart per module
  //   m.me, m.lang, m.t(text), m.toast(text), m.go(path), m.esc(text), m.el(html), m.version
  // A module whose handlers keep throwing is switched off for this visit, and its errors
  // are counted for Adminland. dcamp's own code never depends on a module.
  var MODS = { list: [], decent: [], byId: {}, hooks: {}, pages: {}, menu: [], ready: false, waiting: [] };
  var MOD_ERR_LIMIT = 5;
  function modEmit(ev, data) {
    (MODS.hooks[ev] || []).slice().forEach(function (h) { modCall(h.mod, h.fn, [data]); });
  }
  function modCall(mod, fn, args) {
    if (mod.stopped) return;
    try { return fn.apply(null, args || []); } catch (e) { modError(mod, e); }
  }
  function modError(mod, e) {
    mod.errors++; mod.unsent++;
    try { console.warn("dcamp module " + mod.id + ":", e); } catch (x) {}
    if (mod.errors >= MOD_ERR_LIMIT && !mod.stopped) {
      mod.stopped = true;
      Object.keys(MODS.hooks).forEach(function (k) { MODS.hooks[k] = MODS.hooks[k].filter(function (h) { return h.mod !== mod; }); });
      Object.keys(MODS.pages).forEach(function (k) { if (MODS.pages[k].mod === mod) delete MODS.pages[k]; });
      MODS.menu = MODS.menu.filter(function (x) { return x.mod !== mod; });
      paintMeMenu();
      toast(t("This module kept failing, so it is off until you reload:") + " " + mod.name, "err");
    }
    clearTimeout(mod.reportTimer);
    mod.reportTimer = setTimeout(function () {
      var n = mod.unsent; mod.unsent = 0;
      modsApi("report", { source: mod.source, errors: n }, "POST").catch(function () {});
    }, 4000);
  }
  function modsApi(action, params, method) {
    var p = Object.assign({ slot: "dcamp", action: action }, params || {});
    var opts = { method: method || "GET", credentials: "same-origin" };
    var url = "/support/api/page_modules";
    if (opts.method === "POST") opts.body = new URLSearchParams(p);   // NaviServer: a POST reads only its body
    else url += "?" + new URLSearchParams(p).toString();
    return fetch(url, opts).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.ok === false) throw new Error((j && j.error) || "error");
      return j;
    });
  }
  // the object a module's function gets
  function modApiFor(mod) {
    var pre = "dcm:" + mod.id + ":";
    return {
      version: (document.querySelector('script[src*="dcamp.js?v="]') || { src: "" }).src.replace(/.*v=/, ""),
      id: mod.id, settings: mod.settings || {},
      me: ME ? { id: ME.id, name: ME.name } : null, lang: LANG,
      on: function (ev, fn) { (MODS.hooks[ev] = MODS.hooks[ev] || []).push({ mod: mod, fn: fn }); },
      api: function (action, params, method) { return api(action, params, method); },
      page: function (name, fn) {
        if (!/^[a-z0-9-]{1,40}$/.test(name)) throw new Error("page names are a-z, 0-9 and -");
        MODS.pages[name] = { mod: mod, fn: fn };
      },
      menu: function (it) { MODS.menu.push({ mod: mod, label: String(it.label || mod.name), icon: it.icon || "puzzle-piece", href: it.href, fn: it.fn }); paintMeMenu(); },
      store: {
        get: function (k) { try { return JSON.parse(localStorage.getItem(pre + k)); } catch (e) { return null; } },
        set: function (k, v) { try { localStorage.setItem(pre + k, JSON.stringify(v)); } catch (e) {} }
      },
      t: t, toast: function (s) { toast(String(s)); }, go: function (p) { go(String(p)); },
      esc: esc, el: el
    };
  }
  // window.dcamp: the only global a module sees
  window.dcamp = {
    module: function (id, fn) {
      var mod = MODS.byId[id];
      if (!mod || mod.started) { try { console.warn("dcamp: no module " + id + " is waiting to start"); } catch (e) {} return; }
      mod.started = true;
      modCall(mod, fn, [modApiFor(mod)]);
      // its script ran after dcamp drew the current page: tell it which page that is
      (MODS.hooks.route || []).forEach(function (h) { if (h.mod === mod) modCall(mod, h.fn, [{ path: CUR_TOKEN }]); });
    }
  };
  function modsLoad() {
    return modsApi("dcamp_list").then(function (d) {
      MODS.list = d.modules || []; MODS.decent = d.decent || [];
      MODS.list.forEach(function (m) {
        if (!m.runs || !m.js || MODS.byId[m.id]) return;
        var mod = { id: m.id, name: m.name, source: m.source, settings: m.settings, errors: 0, unsent: 0, stopped: false, started: false };
        MODS.byId[m.id] = mod;
        if (m.css) { var l = document.createElement("link"); l.rel = "stylesheet"; l.href = m.css; l.setAttribute("data-dcamp-module", m.id); document.head.appendChild(l); }
        var s = document.createElement("script"); s.src = m.js; s.async = false; s.setAttribute("data-dcamp-module", m.id);
        s.onerror = function () { modError(mod, new Error("its script could not be loaded")); };
        document.head.appendChild(s);
      });
    }).catch(function () {}).then(function () {
      // scripts run in order (async=false): this one runs after them all
      var done = function () {
        MODS.ready = true;
        var w = MODS.waiting; MODS.waiting = [];   // a module page asked for before the modules arrived
        w.forEach(function (f) { f(); });
      };
      // done once every module has started or failed to load (or after 8 s)
      var t0 = Date.now();
      (function wait() {
        var mods = Object.keys(MODS.byId).map(function (k) { return MODS.byId[k]; });
        if (Date.now() - t0 > 8000 || mods.every(function (m) { return m.started || m.errors; })) done();
        else setTimeout(wait, 100);
      })();
    });
  }
  // /dcamp/x/<name>[/rest]: a module's own page
  function viewModPage(name, rest) {
    var pg = MODS.pages[name];
    if (!pg) {
      if (!MODS.ready) { clear(app); app.appendChild(el('<div class="notif-loading">' + esc(t("Loading…")) + "</div>")); MODS.waiting.push(function () { if (CUR_TOKEN.indexOf("/x/" + name) === 0) viewModPage(name, rest); }); return; }
      clear(app); app.appendChild(el('<div class="empty">' + esc(t("This page belongs to a module you don't have switched on.")) + ' <a href="#/settings">' + esc(t("Optional features")) + "</a></div>"));
      return;
    }
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: pg.mod.name }]);
    clear(app);
    var out = el('<div class="dcm-page"></div>');
    app.appendChild(out);
    modCall(pg.mod, pg.fn, [out, (rest || "").replace(/^\//, "")]);
  }

  // My settings → Optional features: the member's dcamp modules (on/off, settings,
  // remove), the Commons' dcamp modules to add (most popular first), and adding one from
  // a GitHub link. Decent's own modules are listed and added exactly like members' ones
  // (John 2026-12-11: customers get the same abilities as Decent). Changes take
  // effect after a reload, which the panel offers.
  function modsSettingsPanel(box) {
    var changed = false;
    function reloadOffer() {
      if (changed) return; changed = true;
      var r = el('<div class="dcm-reload">' + esc(t("Reload dcamp to apply your changes.")) + ' <button type="button" class="btn small primary">' + esc(t("Reload")) + "</button></div>");
      r.querySelector("button").addEventListener("click", function () { location.reload(); });
      box.parentNode.insertBefore(r, box.nextSibling);   // render() clears box
    }
    function warn() {
      return '<p class="dcm-warn">' + ic("triangle-exclamation") + " " + esc(t("A module runs inside dcamp as you: it can read what you can read, and post and send messages as you. Only add modules from people you trust. Decent can switch off any module for everyone.")) + "</p>";
    }
    function render(d) {
      clear(box);
      var mine = (d.modules || []);
      if (!mine.length) box.appendChild(el('<div class="set-loc-hint">' + esc(t("Modules change how dcamp looks or works, for you only. Members write them and share them in the Commons.")) + "</div>"));
      mine.forEach(function (m) {
        var row = el('<div class="dcm-row"><div class="dcm-main"><b></b> <span class="dcm-ver"></span><div class="dcm-desc"></div><div class="dcm-src"></div></div>' +
          '<div class="dcm-acts"><label class="dcm-sw"><input type="checkbox"> <span>' + esc(t("On")) + "</span></label></div></div>");
        row.querySelector("b").textContent = m.name;
        row.querySelector(".dcm-ver").textContent = m.version ? "v" + m.version : "";
        row.querySelector(".dcm-desc").textContent = m.description || "";
        row.querySelector(".dcm-src").textContent = m.kind === "builtin" ? "builtin:" + m.source + " (" + t("dev only") + ")" : (m.source + (m.commit ? " @" + m.commit : ""));
        if (m.status === "killed") row.querySelector(".dcm-desc").textContent = t("Decent has switched this module off for everyone.");
        if (m.status === "builtin") row.querySelector(".dcm-desc").textContent = t("This is now part of dcamp, so the module isn't needed any more.");
        var cb = row.querySelector("input");
        cb.checked = !!m.on && m.status !== "killed" && m.status !== "builtin";
        cb.disabled = m.status === "killed" || m.status === "builtin";
        cb.addEventListener("change", function () {
          modsApi("off", { key: m.key, off: cb.checked ? 0 : 1 }, "POST").then(function (r) { reloadOffer(); }).catch(function (e) { cb.checked = !cb.checked; showError(e); });
        });
        var acts = row.querySelector(".dcm-acts");
        if (m.settings_schema && m.settings_schema.length) {
          var cfg = el('<button type="button" class="btn small subtle">' + esc(t("Configure")) + "</button>");
          cfg.addEventListener("click", function () { modsConfigure(m, function () { reloadOffer(); load(); }); });
          acts.appendChild(cfg);
        }
        var rm = el('<button type="button" class="btn small subtle">' + esc(t("Remove")) + "</button>");
        rm.addEventListener("click", function () {
          if (!confirm(t("Remove this module?") + "\n\n" + m.name)) return;
          modsApi("remove", { key: m.key }, "POST").then(function (r) { reloadOffer(); render(r); }).catch(showError);
        });
        acts.appendChild(rm);
        box.appendChild(row);
      });
      // dcamp modules in the Commons not added yet, most popular first
      if ((d.commons || []).length) {
        box.appendChild(el('<div class="dcm-h">' + esc(t("Popular in the Commons")) + "</div>"));
        d.commons.slice(0, 8).forEach(function (x) {
          var row = el('<div class="dcm-row"><div class="dcm-main"><a class="dcm-name"></a> <span class="dcm-ver"></span><div class="dcm-src"></div></div><div class="dcm-acts"><button type="button" class="btn small">' + esc(t("Add")) + "</button></div></div>");
          var a = row.querySelector(".dcm-name"); a.textContent = x.name; a.href = x.page;   // its Commons page: what it does, and its discussion
          row.querySelector(".dcm-ver").textContent = x.version ? "v" + x.version : "";
          row.querySelector(".dcm-src").textContent = x.link.replace(/^https:\/\//, "");
          row.querySelector("button").addEventListener("click", function () { addLink(x.link, this, x.channel, x.commons_id); });
          box.appendChild(row);
        });
      }
      // add from GitHub
      var add = el('<div class="dcm-add"><div class="dcm-h">' + esc(t("Add a module")) + '</div>' +
        '<div class="set-loc-hint">' + esc(t("Find modules in the Commons, or paste the GitHub link of one.")) + ' <a href="#/commons/modules">' + esc(t("Browse modules")) + "</a></div>" +
        '<div class="set-email-row"><input class="input" type="url" placeholder="https://github.com/owner/repo"><button type="button" class="btn small">' + esc(t("Look it up")) + "</button></div>" +
        '<div class="dcm-preview"></div></div>');
      var inp = add.querySelector("input"), look = add.querySelector("button"), pv = add.querySelector(".dcm-preview");
      look.addEventListener("click", function () {
        var link = inp.value.trim(); if (!link) { inp.focus(); return; }
        look.disabled = true; pv.textContent = t("Looking it up…");
        modsApi("preview", { link: link }, "POST").then(function (p) {
          look.disabled = false;
          var man = p.manifest || {};
          clear(pv);
          var card = el('<div class="dcm-row dcm-pv"><div class="dcm-main"><b></b> <span class="dcm-ver"></span><div class="dcm-desc"></div><div class="dcm-src"></div>' + warn() + "</div>" +
            '<div class="dcm-acts"><button type="button" class="btn small primary">' + esc(t("Add it")) + "</button></div></div>");
          card.querySelector("b").textContent = man.name || p.source;
          card.querySelector(".dcm-ver").textContent = man.version ? "v" + man.version : "";
          card.querySelector(".dcm-desc").textContent = man.description || "";
          card.querySelector(".dcm-src").textContent = (p.source || "") + (p.commit ? " @" + p.commit : "");
          card.querySelector("button").addEventListener("click", function () { addLink(link, this, "", "", true); });
          pv.appendChild(card);
        }).catch(function (e) { look.disabled = false; pv.textContent = e.message; });
      });
      box.appendChild(add);
    }
    // every module gets the same warning, Decent's included (warned: the preview card already showed it)
    function addLink(link, btn, channel, commonsId, warned) {
      if (!warned && !confirm(t("This module will run inside dcamp as you: it can read what you can read, and post and send messages as you. Add it?"))) return;
      if (btn) btn.disabled = true;
      modsApi("add", { link: link, channel: channel || "", commons_id: commonsId || "" }, "POST").then(function (r) { reloadOffer(); render(r); }).catch(function (e) { if (btn) btn.disabled = false; showError(e); });
    }
    function load() {
      box.innerHTML = '<div class="notif-loading">' + esc(t("Loading…")) + "</div>";
      modsApi("dcamp_list").then(render).catch(function (e) { box.textContent = e.message; });
    }
    load();
  }
  // the standard settings form for a module (types as on the machine page: checkbox,
  // checklist, select, number, text)
  function modsConfigure(m, done) {
    var vals = Object.assign({}, m.settings || {});
    var card = el('<div class="dcm-cfg"><h3></h3><div class="dcm-fields"></div><div class="composer-actions"><button class="btn primary">' + esc(t("Save")) + '</button><button class="btn subtle">' + esc(t("Cancel")) + "</button></div></div>");
    card.querySelector("h3").textContent = m.name;
    var fields = card.querySelector(".dcm-fields");
    (m.settings_schema || []).forEach(function (g) {
      var f = el('<div class="field"><label></label></div>');
      f.querySelector("label").textContent = g.label || g.key;
      var v = vals[g.key];
      if (g.type === "checkbox") {
        var c = el('<label class="dcm-sw"><input type="checkbox"></label>'); c.querySelector("input").checked = !!v;
        c.querySelector("input").addEventListener("change", function () { vals[g.key] = this.checked; }); f.appendChild(c);
      } else if (g.type === "select") {
        var s = el('<select class="input"></select>');
        (g.options || []).forEach(function (o) { var op = document.createElement("option"); op.value = o.value; op.textContent = o.label || o.value; if (String(o.value) === String(v)) op.selected = true; s.appendChild(op); });
        s.addEventListener("change", function () { vals[g.key] = s.value; }); f.appendChild(s);
      } else if (g.type === "checklist") {
        var have = Array.isArray(v) ? v.slice() : [];
        (g.options || []).forEach(function (o) {
          var c2 = el('<label class="dcm-sw"><input type="checkbox"> <span></span></label>');
          c2.querySelector("span").textContent = o.label || o.value;
          c2.querySelector("input").checked = have.indexOf(o.value) >= 0;
          c2.querySelector("input").addEventListener("change", function () {
            have = have.filter(function (x) { return x !== o.value; }); if (this.checked) have.push(o.value); vals[g.key] = have;
          });
          f.appendChild(c2);
        });
      } else {
        var i = el('<input class="input">'); i.type = g.type === "number" ? "number" : "text";
        if (g.min != null) i.min = g.min; if (g.max != null) i.max = g.max; if (g.step != null) i.step = g.step;
        i.value = v == null ? "" : v;
        i.addEventListener("input", function () { vals[g.key] = g.type === "number" ? Number(i.value) : i.value; }); f.appendChild(i);
      }
      if (g.help) { var h = el('<div class="set-loc-hint"></div>'); h.textContent = g.help; f.appendChild(h); }
      fields.appendChild(f);
    });
    var bs = card.querySelectorAll(".composer-actions button");
    bs[1].addEventListener("click", closeModal);
    bs[0].addEventListener("click", function () {
      modsApi("settings", { key: m.key, values: JSON.stringify(vals) }, "POST").then(function () { closeModal(); toast(t("Saved")); done(); }).catch(showError);
    });
    openModal(card);
  }

  // Adminland → Modules: every dcamp module members have, by members using it this
  // week, with the trend, errors and how many added it. Stop one for everyone, or mark
  // it "now part of dcamp" once its feature is built in (switches it off for its users).
  function viewModulesAdmin() {
    if (!IS_ADMIN) { go("/"); return; }
    setCrumbs([{ label: t("Home"), href: "#/" }, { label: t("Adminland"), href: "#/adminland" }, { label: t("Modules") }]);
    clear(app);
    app.appendChild(el('<div class="page-head"><div><h1>' + ic("puzzle-piece") + " " + esc(t("Modules")) + '</h1><div class="sub">' +
      esc(t("dcamp modules members have added, most used first. Popular ones are candidates to build into dcamp.")) + "</div></div></div>"));
    var box = el('<div class="dcm-admin"><div class="notif-loading">' + esc(t("Loading…")) + "</div></div>");
    app.appendChild(box);
    function setStatus(x, status) {
      var note = "";
      if (status === "killed") { note = prompt(t("Why is it being switched off? Members who have it will see that it was switched off.")) ; if (note === null) return; }
      if (status === "builtin" && !confirm(t("Mark as part of dcamp? It will be switched off for everyone who has it."))) return;
      modsApi("status", { source: x.source, status: status, note: note || "" }, "POST").then(load).catch(showError);
    }
    function load() {
      modsApi("stats").then(function (d) {
        clear(box);
        var list = d.modules || [];
        if (!list.length) { box.appendChild(el('<div class="empty">' + esc(t("No member has added a dcamp module yet.")) + "</div>")); return; }
        var tbl = el('<table class="dcm-table"><thead><tr><th>' + esc(t("Module")) + "</th><th>" + esc(t("Using it, 7 days")) + "</th><th>" + esc(t("Week before")) +
          "</th><th>" + esc(t("30 days")) + "</th><th>" + esc(t("Added by")) + "</th><th>" + esc(t("Errors, 7 days")) + "</th><th>" + esc(t("Status")) + "</th><th></th></tr></thead><tbody></tbody></table>");
        var tb = tbl.querySelector("tbody");
        list.forEach(function (x) {
          var tr = el("<tr><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>");
          var td = tr.children;
          td[0].innerHTML = "<b>" + esc(x.name) + "</b><br><small>" + (x.link ? '<a href="' + esc(x.link) + '" target="_blank" rel="noopener">' + esc(x.source) + "</a>" : esc(x.kind === "builtin" ? "builtin:" + x.source : x.source)) + "</small>";
          td[1].textContent = x.users7; td[2].textContent = x.users_prev7; td[3].textContent = x.users30;
          td[4].textContent = x.added + (x.on !== x.added ? " (" + x.on + " " + t("on") + ")" : "");
          td[5].textContent = x.errors7;
          td[6].textContent = x.status === "killed" ? t("Switched off") + (x.note ? ": " + x.note : "") : x.status === "builtin" ? t("Part of dcamp") : "";
          var acts = [];
          if (x.status) acts.push(["", t("Restore")]);
          else acts.push(["builtin", t("Now part of dcamp")], ["killed", t("Switch off for everyone")]);
          acts.forEach(function (a) {
            var b = el('<button type="button" class="btn small subtle"></button>'); b.textContent = a[1];
            b.addEventListener("click", function () { setStatus(x, a[0]); }); td[7].appendChild(b);
          });
          tb.appendChild(tr);
        });
        box.appendChild(tbl);
      }).catch(function (e) { box.textContent = e.message; });
    }
    load();
  }

  // the Commons item a reader followed a Discussions link from (see viewMessage)
  var REF_FROM = null;
  function dispatch(h) {
    h = h.replace(/^#/, "") || "/";
    var rf = h.match(/[?&]from=commons\/([a-z]+)\/([\w-]+)/);
    if (rf) REF_FROM = { kind: rf[1], slug: rf[2], mid: (h.match(/^\/message\/(\d+)/) || [])[1] };
    CUR_TOKEN = h;
    var m;
    stopPoll();
    CUR_MSG_ID = null;   // only set while a message thread is open (for keyboard nav)
    setTimeout(refreshBell, 1500);   // after the view's visit stamp lands (opening a thread clears its unread items); throttled
    nfyRefreshDocked();   // a docked New list re-reads after each navigation (an opened row is read now)
    window.scrollTo(0, 0);
    if ((m = h.match(/^\/project\/(\d+)\/new$/))) {
      var np = m[1];   // shareable "new message" URL: load that board's categories, then compose
      api("categories", { project_id: np }).then(function (r) { CATS = r.categories; composeMessage(np); }).catch(function () { composeMessage(np); });
    }
    else if ((m = h.match(/^\/project\/(\d+)\/summary\/(\d+)/))) { viewProject(m[1], parseInt(m[2], 10)); }
    else if ((m = h.match(/^\/project\/(\d+)/))) { viewProject(m[1]); }
    else if ((m = h.match(/^\/message\/(\d+)(?:\?c=(\d+))?/))) { viewMessage(m[1], m[2]); }
    else if ((m = h.match(/^\/commons\/summary(?:\/(\d+))?\/?$/))) { viewCommons(m[1] != null ? parseInt(m[1], 10) : 0); }
    else if ((m = h.match(/^\/commons\/([a-z]+)\/([a-z0-9-]+)(?:\?c=(\d+))?/))) { viewCommonsItem(m[1], m[2], m[3]); }
    else if ((m = h.match(/^\/commons\/([a-z]+)(\?.*)?$/))) { viewCommonsKind(m[1], m[2]); }
    else if (h.match(/^\/commons/)) { viewCommons(); }
    else if (h.match(/^\/members\/merges/)) { viewMemberMerges(); }
    else if (h.match(/^\/members\/merge-accounts/)) { viewMergeAccounts(); }
    else if (h.match(/^\/members/)) { viewMembers(); }
    else if (h.match(/^\/settings/)) { viewSettings(); }
    else if (h.match(/^\/help/)) { viewHelp(); }
    else if (h.match(/^\/activity$/)) { viewHome(null, true); }   // home with the Recent activity feed open
    else if (h.match(/^\/reactions$/)) { viewReactions(); }
    else if (h.match(/^\/bookmarks$/)) { viewBookmarks(); }
    else if ((m = h.match(/^\/search\/(.+)/))) { viewSearch(decodeURIComponent(m[1])); }
    else if (h.match(/^\/search/)) { viewSearch(""); }
    else if ((m = h.match(/^\/find\/(region|roaster)/))) { viewFind(m[1]); }
    else if ((m = h.match(/^\/room\/(\d+)\/summary\/(\d+)/))) { viewChatRoom(m[1], parseInt(m[2], 10)); }
    else if ((m = h.match(/^\/room\/(\d+)/))) { viewChatRoom(m[1]); }
    else if ((m = h.match(/^\/chat\/summary\/(\d+)/))) { viewChat(null, "main", null, parseInt(m[1], 10)); }
    else if ((m = h.match(/^\/chat(?:\?m=(\d+))?/))) { viewChat(m[1]); }
    else if ((m = h.match(/^\/pings\/(\d+)(?:\?m=(\d+))?/))) { viewPings(m[1], m[2]); }
    else if (h.match(/^\/pings/)) { viewPings(null); }
    else if (h.match(/^\/summaries/)) { viewSummaries(); }
    else if ((m = h.match(/^\/summary\/(\d+)/))) { viewHome(parseInt(m[1], 10)); }
    else if (h.match(/^\/adminland\/messages/)) { viewDeleted("messages"); }
    else if (h.match(/^\/adminland\/comments/)) { viewDeleted("comments"); }
    else if ((m = h.match(/^\/adminland\/translations\/ui\/([\w-]+)/))) { viewUiPhrases(m[1]); }
    else if (h.match(/^\/adminland\/ai-providers/)) { viewAiProvidersAdmin(); }
    else if (h.match(/^\/adminland\/translations/)) { viewTranslations(); }
    else if (h.match(/^\/adminland\/pending/)) { viewPendingForums(); }
    else if (h.match(/^\/adminland\/database/)) { viewDatabase(); }
    else if (h.match(/^\/adminland\/visualizer/)) { viewVizAdmin(); }
    else if (h.match(/^\/adminland\/regions/)) { viewRegionsAdmin(); }
    else if (h.match(/^\/adminland\/roasters/)) { viewRoastersAdmin(); }
    else if (h.match(/^\/adminland\/settings/)) { viewSettingsAdmin(); }
    else if (h.match(/^\/adminland\/moderation/)) { viewModerationAdmin(); }
    else if (h.match(/^\/adminland\/basecamp/)) { viewBasecampAdmin(); }
    else if (h.match(/^\/adminland\/composer-test/)) { viewComposerTest(); }
    else if (h.match(/^\/adminland\/audit/)) { viewAdminAudit(); }
    else if (h.match(/^\/adminland\/identity/)) { viewAdminIdentity(); }
    else if (h.match(/^\/adminland\/experts/)) { viewExperts(); }
    else if (h.match(/^\/adminland\/dcamp-admins/)) { viewDadmins(); }
    else if (h.match(/^\/adminland\/dcamp-activity/)) { var _am = h.match(/[?&]actor=(\d+)/); viewDadminLog(_am ? _am[1] : ""); }
    else if (h.match(/^\/adminland\/bc-notices/)) { viewBcNotices(); }
    else if (h.match(/^\/adminland\/usage/)) { viewUsageAdmin(); }
    else if (h.match(/^\/adminland\/modules/)) { viewModulesAdmin(); }
    else if ((m = h.match(/^\/x\/([a-z0-9-]+)(\/[^?]*)?/))) { viewModPage(m[1], m[2]); }
    else if (h.match(/^\/adminland/)) { viewAdminland(); }
    else { viewHome(); }
    updateThreadNav();   // show/hide the top-bar prev/next buttons for this view
    modEmit("route", { path: h });   // dcamp modules
  }
  window.addEventListener("popstate", route);   // back/forward through clean paths
  // For the in-page agent tools (agent_tools.js, WebMCP): the router, the API and a
  // snapshot of where we are, so the tools drive dcamp's own code.
  window.dcampApp = {
    go: function (token) { go(token); },
    api: function (action, params, method) { return api(action, params, method); },
    path: function (token) { return tokenToPath(token); },
    t: function (s) { return t(s); },   // a UI label in the current language
    state: function () {
      return { token: CUR_TOKEN, msg_id: CUR_MSG_ID, lang: LANG, admin: !!IS_ADMIN,
        me: ME ? { id: ME.id, name: ME.name } : null,
        boards: PROJECTS.map(function (p) { return { id: p.id, name: p.name, slug: p.slug, kind: p.kind }; }) };
    }
  };
  // A timestamp (".copy-link", carrying a data-copy token) copies its permalink to
  // the clipboard on click — same target as the ⋯ "Link to this" menu — and does
  // NOTHING else (no navigation). Runs before the #/-link nav handler below.
  document.addEventListener("click", function (e) {
    var cl = e.target.closest && e.target.closest(".copy-link[data-copy]");
    if (!cl) return;
    e.preventDefault();
    copyLink(cl.getAttribute("data-copy"));
  });
  // Intercept clicks on the app's internal "#/…" links and navigate via clean
  // paths instead (the whole app still BUILDS #/… hrefs; we translate here).
  // Modifier/middle clicks fall through so "open in new tab" still works.
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    // #/… links (the whole app builds these), server-rendered clean links flagged
    // a.dc-app (the activity summaries) and relative /dcamp/… links in post bodies
    // (rewritten Basecamp links, dcamp_rewrite_bc_urls) all navigate in-app.
    var a = e.target.closest && e.target.closest('a[href^="#/"], a[href^="/dcamp/"], a.dc-app');
    if (!a) {
      // Clicking anywhere on a summary bullet's text acts like clicking its link.
      // The nearest <li> picks the right target: a reply sub-bullet -> its comment,
      // a thread bullet -> its thread (its own link precedes any nested sub-list).
      // Skip when the user is selecting text, so drag-select still works.
      if (window.getSelection && String(window.getSelection())) return;
      var li = e.target.closest && e.target.closest(".summary-box li");
      if (li) a = li.querySelector('a.dc-app, a[href^="#/"]');
      if (!a) return;
    }
    var href = a.getAttribute("href") || "";
    // A summary shown full-screen (not pinned in the sidebar) is replaced when you
    // follow one of its links, losing your place — so open each summary link in its
    // own new browser tab. In the sidebar the summary persists, so navigate in-app.
    if (a.closest(".summary-box") && !a.closest("#dc-sidebar")) {
      e.preventDefault();
      var abs = href.charAt(0) === "#" ? (location.pathname + href) : href;
      window.open(abs, "_blank", "noopener");
      return;
    }
    e.preventDefault();
    if (href.charAt(0) === "#") { go(href); return; }   // internal #/ token
    // a clean /dcamp/… path -> push it and route without a full reload
    history.pushState({}, "", href);
    route();
  });

  // ---- native login card -------------------------------------------------
  // A logged-out visitor used to be redirected to the legacy /support/ page.
  // Instead we render dcamp's own login card here, backed by the auth_* API
  // actions (which run before the API login gate).  On success we reload: the
  // page now sees the login cookies and boots authenticated.  Mirrors the legacy
  // state machine: email -> (password | create) , plus a forgot-password path.
  var LOGIN = { step: "email", email: "", busy: false, error: "" };
  // Strings the card uses — preloaded in one ui_strings call so the card paints
  // already-translated (no English flash) in a non-English language.
  var LOGIN_STRINGS = ["Welcome to dcamp",
    "Log in or create your account to join the espresso community.",
    "Email address", "Continue", "Welcome back", "Password", "Log in",
    "Forgot your password?", "Use a different email address",
    "Let’s create your account",
    "You’re new here — choose a password and tell us your name.",
    "Your name", "Create account", "An email address is required.",
    "That is not your password.",
    "Too many failed attempts. Please wait a while and try again.",
    "Your password cannot contain a quotation mark.",
    "You already have an account here — please log in.",
    "Something went wrong. Please try again.", "Check your email",
    "We’ve emailed a password reset link to:",
    "Open it to choose a new password.", "Back to log in",
    "You’re logged out", "You’ve been signed out of dcamp.", "Log back in",
    "Sign in with a passkey"];

  // language for the logged-out card: derived from the host subdomain (e.g.
  // fr.decentespresso.com -> "fr"), validated against the known LANGS.
  function loginLang() {
    try {
      var first = (location.hostname.split(".")[0] || "").toLowerCase();
      for (var i = 0; i < LANGS.length; i++) { if (LANGS[i][0] === first) return first; }
    } catch (e) {}
    return "en";
  }

  function startLogin() {
    document.body.classList.add("login-mode");
    LANG = loginLang();
    document.documentElement.setAttribute("lang", LANG);
    if (LANG === "ar") document.documentElement.setAttribute("dir", "rtl");
    LOGIN = { step: "email", email: "", busy: false, error: "" };
    if (LANG !== "en") {
      api("ui_strings", { lang: LANG, strings: JSON.stringify(LOGIN_STRINGS) }, "POST")
        .then(function (r) { var m = r.map || {}; Object.keys(m).forEach(function (k) { T_MAP[k] = m[k]; }); })
        .catch(function () {})
        .then(function () { renderLogin(); });
    } else {
      renderLogin();
    }
  }

  // map a server error (by machine code) to a localized inline message
  function loginErr(err) {
    var byCode = {
      too_many: "Too many failed attempts. Please wait a while and try again.",
      bad_pw: "That is not your password."
    };
    if (err && err.code && byCode[err.code]) return t(byCode[err.code]);
    if (err && err.message) return err.message;
    return t("Something went wrong. Please try again.");
  }

  function renderLogin() {
    clear(app);
    var card = el('<div class="login-card"></div>');
    card.appendChild(el('<div class="login-brand"><img class="login-logo" src="/support/dcamp/dcamp-icon.png?v=2" alt=""> dcamp</div>'));

    var emailLine = function () {
      return '<div class="login-email-row"><span class="login-email">' + esc(LOGIN.email) + '</span>' +
        ' · <a href="#" class="login-link login-change">' + esc(t("Use a different email address")) + '</a></div>';
    };
    var errBox = LOGIN.error ? '<div class="login-error">' + esc(LOGIN.error) + '</div>' : '';

    if (LOGIN.step === "email") {
      card.appendChild(el('<h1 class="login-h">' + esc(t("Welcome to dcamp")) + '</h1>'));
      card.appendChild(el('<p class="login-sub">' + esc(t("Log in or create your account to join the espresso community.")) + '</p>'));
      // labels tied to their inputs, and the email marked as the username, so password
      // managers fill the right fields (Jeff's SPA-improvements.md, 2026-12)
      var f = el('<form class="login-form"><div class="field"><label for="login-email">' + esc(t("Email address")) +
        '</label><input id="login-email" type="email" name="email" autocomplete="username" autofocus required value="' + esc(LOGIN.email) + '"></div>' +
        errBox + '<button type="submit" class="btn primary login-go">' + esc(t("Continue")) + '</button></form>');
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var email = f.email.value.trim();
        if (!email) { LOGIN.error = t("An email address is required."); renderLogin(); return; }
        LOGIN.email = email; LOGIN.error = ""; setBusy(f, true);
        api("auth_email", { email: email }).then(function (r) {
          LOGIN.step = (r.exists ? "password" : "create"); LOGIN.error = ""; renderLogin();
        }).catch(function (err) { LOGIN.error = loginErr(err); setBusy(f, false); renderLogin(); });
      });
      card.appendChild(f);
      // passkey (Face ID / fingerprint / device PIN) sign-in: js/passkeys.js, lib/signin.tcl;
      // index.adp loads it and sets DCAMP_PASSKEYS once passkeys are switched on
      if (window.DCAMP_PASSKEYS && window.decent_passkey_login && window.PublicKeyCredential) {
        var pkb = el('<button type="button" class="btn login-go login-passkey">' + ic("fingerprint") + " " + esc(t("Sign in with a passkey")) + '</button>');
        pkb.addEventListener("click", function () { window.decent_passkey_login("/dcamp/"); });
        card.appendChild(pkb);
        card.appendChild(el('<p class="login-sub signin-msg" role="status"></p>'));
      }

    } else if (LOGIN.step === "password") {
      card.appendChild(el('<h1 class="login-h">' + esc(t("Welcome back")) + '</h1>'));
      card.appendChild(el(emailLine()));
      // the account's username goes with the password, hidden, for password managers
      var pf = el('<form class="login-form"><input type="email" name="username" autocomplete="username" value="' + esc(LOGIN.email) + '" hidden>' +
        '<div class="field"><label for="login-pw">' + esc(t("Password")) +
        '</label><input id="login-pw" type="password" name="pw" autocomplete="current-password" autofocus required></div>' +
        errBox + '<button type="submit" class="btn primary login-go">' + esc(t("Log in")) + '</button>' +
        '<div class="login-forgot"><a href="#" class="login-link login-forgot-link">' + esc(t("Forgot your password?")) + '</a></div></form>');
      pf.addEventListener("submit", function (e) {
        e.preventDefault();
        var pw = pf.pw.value;
        if (!pw) return;
        LOGIN.error = ""; setBusy(pf, true);
        api("auth_login", { email: LOGIN.email, pw: pw }, "POST").then(function () {
          location.reload();
        }).catch(function (err) { LOGIN.error = loginErr(err); setBusy(pf, false); renderLogin(); });
      });
      card.appendChild(pf);

    } else if (LOGIN.step === "create") {
      card.appendChild(el('<h1 class="login-h">' + esc(t("Let’s create your account")) + '</h1>'));
      card.appendChild(el('<p class="login-sub">' + esc(t("You’re new here — choose a password and tell us your name.")) + '</p>'));
      card.appendChild(el(emailLine()));
      var cf = el('<form class="login-form"><input type="email" name="username" autocomplete="username" value="' + esc(LOGIN.email) + '" hidden>' +
        '<div class="field"><label for="login-newpw">' + esc(t("Password")) +
        '</label><input id="login-newpw" type="password" name="pw" autocomplete="new-password" autofocus required></div>' +
        '<div class="field"><label for="login-name">' + esc(t("Your name")) +
        '</label><input id="login-name" type="text" name="name" autocomplete="name" required></div>' +
        errBox + '<button type="submit" class="btn primary login-go">' + esc(t("Create account")) + '</button></form>');
      cf.addEventListener("submit", function (e) {
        e.preventDefault();
        var pw = cf.pw.value, name = cf.name.value.trim();
        if (!pw || !name) return;
        LOGIN.error = ""; setBusy(cf, true);
        api("auth_create", { email: LOGIN.email, pw: pw, name: name }, "POST").then(function () {
          location.reload();
        }).catch(function (err) {
          if (err && err.code === "exists") { LOGIN.step = "password"; LOGIN.error = t("You already have an account here — please log in."); renderLogin(); return; }
          LOGIN.error = loginErr(err); setBusy(cf, false); renderLogin();
        });
      });
      card.appendChild(cf);

    } else if (LOGIN.step === "forgot_sent") {
      card.appendChild(el('<h1 class="login-h">' + esc(t("Check your email")) + '</h1>'));
      card.appendChild(el('<p class="login-sub">' + esc(t("We’ve emailed a password reset link to:")) +
        ' <b>' + esc(LOGIN.email) + '</b><br>' + esc(t("Open it to choose a new password.")) + '</p>'));
      var bb = el('<button class="btn primary login-go">' + esc(t("Back to log in")) + '</button>');
      bb.addEventListener("click", function () { LOGIN.step = "password"; LOGIN.error = ""; renderLogin(); });
      card.appendChild(bb);

    } else if (LOGIN.step === "loggedout") {
      card.appendChild(el('<h1 class="login-h">' + esc(t("You’re logged out")) + '</h1>'));
      card.appendChild(el('<p class="login-sub">' + esc(t("You’ve been signed out of dcamp.")) + '</p>'));
      var lb = el('<button class="btn primary login-go">' + esc(t("Log back in")) + '</button>');
      lb.addEventListener("click", function () { LOGIN.step = "email"; LOGIN.email = ""; LOGIN.error = ""; renderLogin(); });
      card.appendChild(lb);
    }

    // shared link handlers
    var change = card.querySelector(".login-change");
    if (change) change.addEventListener("click", function (e) {
      e.preventDefault(); LOGIN.step = "email"; LOGIN.error = ""; renderLogin();
    });
    var forgot = card.querySelector(".login-forgot-link");
    if (forgot) forgot.addEventListener("click", function (e) {
      e.preventDefault();
      api("auth_forgot", { email: LOGIN.email }, "POST").then(function () {
        LOGIN.step = "forgot_sent"; LOGIN.error = ""; renderLogin();
      }).catch(function () { LOGIN.step = "forgot_sent"; renderLogin(); });
    });

    app.appendChild(card);
    // autofocus on a dynamically-inserted node isn't reliable across browsers,
    // so focus the step's primary input explicitly (e.g. the password field).
    var fa = card.querySelector("input[autofocus]"); if (fa) { try { fa.focus(); } catch (e) {} }
  }

  // After auth_logout clears the cookies, switch the SPA into the dcamp-styled
  // logged-out card (no reload, no bounce to the legacy /support/logout page).
  // The topbar is hidden by body.login-mode; #app is replaced by the card.
  function showLoggedOut() {
    window.DCAMP_AUTHED = 0;
    document.body.classList.add("login-mode");
    if (!LANG) LANG = loginLang();
    LOGIN = { step: "loggedout", email: "", busy: false, error: "" };
    renderLogin();
  }

  // disable a form's inputs/button while a request is in flight
  function setBusy(form, on) {
    LOGIN.busy = on;
    Array.prototype.forEach.call(form.querySelectorAll("input,button"), function (n) { n.disabled = on; });
    var b = form.querySelector(".login-go"); if (b) b.classList.toggle("busy", on);
  }

  // Prev/next within the current thread list — shared by the ← / → keys and the
  // narrow top-bar buttons. NAV.ids is the ordered id list of the board the thread
  // was opened from (grows as pages load); idx<0 means this thread isn't in a list
  // (e.g. a cold deep-link), so there's nowhere to step and the buttons stay hidden.
  function threadNavIndex() { return CUR_MSG_ID == null ? -1 : NAV.ids.indexOf(String(CUR_MSG_ID)); }
  function navThread(dir) {                 // dir: -1 = previous, +1 = next
    var idx = threadNavIndex();
    if (idx < 0) return;
    var ni = idx + dir;
    if (ni >= 0 && ni < NAV.ids.length) go("/message/" + NAV.ids[ni]);
  }
  // Show the top-bar prev/next buttons only on a thread that lives in a list, and
  // grey out the end each way. Called at the end of dispatch() (after viewMessage
  // has synchronously set CUR_MSG_ID) so it hides on every non-thread page too.
  function updateThreadNav() {
    var box = document.getElementById("thread-nav");
    if (!box) return;
    var idx = threadNavIndex();
    if (idx < 0) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    var pv = document.getElementById("thread-prev"), nx = document.getElementById("thread-next");
    if (pv) { pv.disabled = (idx <= 0); pv.title = t("Previous"); }
    if (nx) { nx.disabled = (idx >= NAV.ids.length - 1); nx.title = t("Next"); }
  }
  function setupThreadNav() {
    var pv = document.getElementById("thread-prev"), nx = document.getElementById("thread-next");
    if (pv) pv.addEventListener("click", function () { navThread(-1); });
    if (nx) nx.addEventListener("click", function () { navThread(1); });
  }

  // ---- boot --------------------------------------------------------------
  setupTrix();
  setupLightbox();
  setupPersonCards();
  setupQuoteReply();
  setupThreadNav();
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closePopover(); });
  // thread keyboard nav: Esc -> browser back, ← / → -> prev/next thread.
  // capture phase + strict guards so it never hijacks typing, modals, lightbox, popovers.
  document.addEventListener("keydown", function (e) {
    if (CUR_MSG_ID == null) return;                                  // only on a thread page
    if (e.key !== "Escape" && e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (CUR_POP) return;                                             // popover open
    if (LB.el && !LB.el.classList.contains("hidden")) return;        // lightbox open
    if (!overlay.classList.contains("hidden")) return;               // modal open
    var ae = document.activeElement;                                 // typing / using a control?
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT" ||
      ae.isContentEditable || (ae.closest && ae.closest("trix-editor")))) return;
    if (e.key === "Escape") { e.preventDefault(); goBack(); return; }
    if (threadNavIndex() < 0) return;                                // this thread wasn't in the list
    e.preventDefault();
    navThread(e.key === "ArrowRight" ? 1 : -1);
  }, true);
  // Escape on any top-level subpage (forum board, chat room, DMs, summaries, members, …) -> browser back.
  // Mutually exclusive with the thread handler above (which handles thread pages).
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (CUR_MSG_ID != null) return;                                 // thread page -> handled above
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    var h = CUR_TOKEN || "/";
    if (h === "" || h === "/") return;                              // already home
    if (CUR_POP) return;                                            // popover open
    if (LB.el && !LB.el.classList.contains("hidden")) return;       // lightbox open
    if (!overlay.classList.contains("hidden")) return;              // modal open
    var ae = document.activeElement;                                // typing / using a control?
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT" ||
      ae.isContentEditable || (ae.closest && ae.closest("trix-editor")))) return;
    e.preventDefault(); goBack();
  }, true);
  document.addEventListener("click", function () {   // close any open ⋯ menu
    Array.prototype.forEach.call(document.querySelectorAll(".am-list"), function (l) { l.classList.add("hidden"); });
  });
  if (!window.DCAMP_AUTHED) { startLogin(); return; }
  // First-load progress panel (DCBOOT, inline in index.adp): advance its stages,
  // and give bootstrap a deadline so a stalled server shows Retry instead of an
  // endless "Loading".  The panel retires itself once a view replaces it.
  var BOOT = window.DCBOOT || { stage: function () {}, fail: function () {}, boxShown: function () { return false; } };
  BOOT.stage("connect", 35, "Connecting to the server…", 62);
  var bootDeadline = new Promise(function (_, reject) {
    setTimeout(function () { var e = new Error("timeout"); e.boot_timeout = 1; reject(e); }, 30000);
  });
  // Starting on the home page: bootstrap also carries the home page's first-render
  // data (BOOT_HOME), so the first paint needs no further round trips.
  var bootHome = !(location.hash && location.hash.length > 1) && /^\/(support\/)?dcamp\/?$/.test(location.pathname);
  Promise.race([api("bootstrap", bootHome ? { home: 1 } : null), bootDeadline]).then(function (d) {
    BOOT_HOME = d.home || null;
    ME = d.me; MY_USERID = d.my_userid || null; MY_EMAIL = d.my_email || ""; CATS = d.categories; PROJECTS = d.projects; IS_ADMIN = (d.is_admin == 1); IS_DADMIN = IS_ADMIN || (d.is_dadmin == 1); BANNED = (d.banned == 1); ADMIN_UNBOUND = (d.admin_unbound == 1); OFFTOPIC_ON = (d.offtopic_on == 1); SHOW_PENDING = (d.show_pending == 1); SHOW_VISUALIZER = (d.show_visualizer == 1); SHOW_COMPOSER_TEST = (d.show_composer_test == 1); CAN_POST = (d.can_post == 1); BC_LINKED = (d.bc_linked == 1); BC_EXPIRED = (d.bc_link_expired == 1); BC_LINK_ERROR = d.bc_link_error || ""; BC_PERSON_ID = d.bc_person_id || 0; BC_NAME = d.bc_name || ""; BC_EMAIL = d.bc_email || "";
    SHOW_REGIONS = (d.show_regions == 1); SHOW_ROASTERS = (d.show_roasters == 1);
    reconcilePrefs(d.ui_prefs);   // pull cross-device prefs into the local mirrors before first render
    LANG = d.lang || "en";
    // Warm the UI-string cache from the bootstrap payload BEFORE first paint, so
    // every t() label resolves synchronously on the first render — no matter when
    // it's requested (chrome, breadcrumbs, or a row built after an async fetch like
    // "Recent comment by").  Kills the flash/stick-in-English race at the source;
    // strings not yet registered still fall back to the lazy ui_strings fetch.
    if (d.ui_strings) { for (var _k in d.ui_strings) { if (Object.prototype.hasOwnProperty.call(d.ui_strings, _k)) T_MAP[_k] = d.ui_strings[_k]; } }
    BOOT.retryLabel = t("Retry"); BOOT.reloadLabel = t("Reload"); BOOT.slowText = t("This is taking longer than usual…");
    BOOT.stage("account", 65, t("Loading your account…"), 82);
    if (LANG === "ar") { document.documentElement.setAttribute("dir", "rtl"); }
    document.documentElement.setAttribute("lang", LANG);
    setupMeMenu();
    modsLoad();   // the member's dcamp modules, alongside the rest of the boot
    setupLangMenu();
    paintTopLinks();
    var sb = document.getElementById("status-banner");
    if (sb && d.status) { sb.textContent = d.status; sb.classList.remove("hidden"); }
    paintBcExpiredBanner();
    updateMembersLink(d.member_count);
    PING_UNREAD = d.ping_unread || 0; CHAT_UNREAD = d.chat_unread || 0;
    updatePingsBadge(d.ping_unread);
    if (d.reopened == 1) { toast(t("Welcome back — your account has been reopened.")); }
    // Boot routing.  An old #/… deep link (bookmark, Basecamp/bot/DeepSeek
    // citation) is upgraded in place to its clean path; otherwise route from the
    // pathname, first normalizing a legacy /support/dcamp/… address to /dcamp/….
    // Cold-language boot: localize the WHOLE interface behind the progress panel
    // BEFORE the first render, so it appears fully in-language instead of flashing
    // English then flipping. No-op for English or an already-localized language
    // (prepare returns ready at once — no panel).
    ensureUiTranslated(app).then(function () {
      // topbar labels/menus were painted before translation finished — refresh them
      paintTopLinks();
      paintMeMenu(); paintLangMenu();
      // #15: a verified Decent admin who hasn't yet linked their admin login to a
      // dcamp member. Explain why (impersonation doesn't apply inside dcamp, so the
      // admin needs one fixed identity), then route them to the assignment page.
      // Guard against a loop if they're already headed there.
      if (ADMIN_UNBOUND && !/adminland\/identity/.test((location.hash || "") + (location.pathname || ""))) {
        alert(t("You're signed in as a Decent admin, but this admin login isn't linked to a dcamp member yet.\n\nInside dcamp you always act as one fixed member — impersonating another user in /admin/ doesn't change who you are here. So you need to tell dcamp which member this admin login is.\n\nClick OK to choose your member."));
        go("/adminland/identity", true);
        startNotifPoll(); initSidebar();
        return;
      }
      BOOT.stage("view", 85, bootHome ? t("Loading forums…") : t("Loading the page…"), 97);
      if (location.hash && location.hash.length > 1) {
        go(location.hash, true);   // replaceState so the # URL doesn't linger in history
      } else {
        if (/^\/support\/dcamp/.test(location.pathname)) {
          history.replaceState({}, "", location.pathname.replace(/^\/support\/dcamp/, "/dcamp") + location.search);
        }
        route();
      }
      startNotifPoll();   // watch for in-app notification popups
      initSidebar();      // wire the resizer + restore any pinned summary sidebar
    });
  }).catch(function (err) {
    // Still on the boot panel (bootstrap failed or timed out): show the error there,
    // with Retry.  The schema-repair offer below still takes precedence for admins.
    if (BOOT.boxShown() && !(err && err.schema_error && (err.me_id == 5 || err.is_admin == 1))) {
      BOOT.fail(t("Couldn’t load dcamp."), (err && err.boot_timeout)
        ? t("The server didn’t respond in time — it may be busy. Please try again.")
        : ((err && err.message) || ""));
      return;
    }
    clear(app);
    // The database schema is out of date (a column/table from a new deploy hasn't
    // been applied yet).  If the viewer is John (dcamp person #5) or a verified
    // admin, offer a one-click jump to the schema-repair page instead of a dead end.
    if (err && err.schema_error && (err.me_id == 5 || err.is_admin == 1)) {
      var box = el('<div class="empty">' + ic("triangle-exclamation") + " " + esc(t("The database schema is out of date — a recent update added a column or table that hasn’t been applied yet.")) +
        '<br><br><tt style="font-size:12px;color:var(--muted)">' + esc(err.message || "") + "</tt><br><br></div>");
      var fix = el('<button class="btn primary">' + ic("screwdriver-wrench") + " " + esc(t("Fix the database schema")) + "</button>");
      fix.addEventListener("click", function () { go("/adminland/database"); });
      box.appendChild(fix);
      box.appendChild(el('<div style="margin-top:10px;font-size:12px;color:var(--muted)">' +
        esc(t("Opens the schema page; click “Update schema”, then reload dcamp.")) + "</div>"));
      app.appendChild(box);
      return;
    }
    var failBox = el('<div class="empty">' + ic("triangle-exclamation") + " " + esc(t("Couldn’t load dcamp.")) + "<br>" + esc((err && err.message) || "") + "<br><br></div>");
    var retry = el('<button class="btn primary">' + esc(t("Retry")) + "</button>");
    retry.addEventListener("click", function () { location.reload(); });
    failBox.appendChild(retry);
    app.appendChild(failBox);
  });
})();

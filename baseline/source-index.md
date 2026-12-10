# Baseline source index

Use these references to enumerate observable workflows. Source presence is evidence of an implementation path. Reachability, account permissions, and expected runtime effects need separate checks.

## Member route and control coverage

Routes are relative to `/dcamp`. The clean router also handles the legacy `/support/dcamp` entry and hash navigation. Treat these as source-level mappings. The runtime evidence and remaining checks live in the [parity matrix](parity-matrix.md).

| Surface | Parity matrix | Entry conditions |
| --- | --- | --- |
| Sign-in, account creation, and password recovery | AUTH-01 | Signed-out entry and the applicable branch of the email flow |
| Home, Help, forum cards, inline New, and the docked New, Bookmarks, Activity and Summary controls | READ-06, READ-06A, READ-06B, META-01, WEB-06 | Signed-in member. Docking depends on layout and saved preferences. Help and download links are member-accessible. |
| Board lists, Blog, Docs, board and thread summaries, clean topic and reply URLs | READ-01 through READ-04, META-01, NAV-01, NAV-02 | Visible board or thread. Problems status actions require the author or an administrator. |
| Topic creation, owned edits, replies, quotes, attachments, formatting, and thread actions | WRITE-01, READ-05, READ-07 | `CAN_POST` gates posting. Ownership gates ordinary member edits and deletion. Moderation actions for other members belong to WEB-03. |
| Search and Ask Derek, regional and roaster discovery, Commons pages and summaries | FIND-01, FIND-02, WEB-01 | Search is available to members. Discovery follows `SHOW_REGIONS` and `SHOW_ROASTERS`. Commons entry depends on account configuration. |
| Notification bell, full Activity, reactions roundup, and email summaries | META-01 | Member session and matching activity or subscription fixtures |
| Main and forum chat, chat summaries and message links, DM list and threads, participant actions | TALK-01, TALK-02, TALK-03, META-01 | Eligible board or conversation. Read-only members can view permitted content without a composer. |
| Person cards, mentions, member activity, reporting, and mute | META-02 | Visible member or mention. Administrative identity details belong to WEB-03. |
| My settings, Basecamp link prompts and account state, support links, logout and global read control | AUTH-01, META-01, META-02, WEB-02, WEB-06 | Member session. Basecamp prompts depend on link and expiry state. |
| Language menu, translated content and original-text toggle | WEB-05 | Supported locale and a different source language for the content toggle |
| Members and merge tools, Adminland and its routes including Experts roster, Basecamp notice publishing, and translation management | WEB-03 | Admin only. Some entries also require feature flags. The member-facing language, expert search and Basecamp controls are covered above. |
| Browser agent tools | WEB-04 | Available only when the browser exposes the capability and the account permits the equivalent UI action |

## SPA screens and routes

- [spa/dcamp.js:2415](spa/dcamp.js#L2415) — `function viewHome(autoWin, openActivity) {`
- [spa/dcamp.js:2515](spa/dcamp.js#L2515) — `function viewHelp() {`
- [spa/dcamp.js:2785](spa/dcamp.js#L2785) — `function viewFind(kind) {`
- [spa/dcamp.js:2843](spa/dcamp.js#L2843) — `function viewSummaries() {`
- [spa/dcamp.js:3004](spa/dcamp.js#L3004) — `function viewProject(pid, autoWin) {`
- [spa/dcamp.js:3652](spa/dcamp.js#L3652) — `function viewMessage(id, commentId, showAll) {`
- [spa/dcamp.js:4652](spa/dcamp.js#L4652) — `function viewBcNotices() {`
- [spa/dcamp.js:4894](spa/dcamp.js#L4894) — `function viewExperts() {`
- [spa/dcamp.js:4976](spa/dcamp.js#L4976) — `function viewAdminAudit() {`
- [spa/dcamp.js:5085](spa/dcamp.js#L5085) — `function viewAdminIdentity() {`
- [spa/dcamp.js:5169](spa/dcamp.js#L5169) — `function viewMembers() {`
- [spa/dcamp.js:5278](spa/dcamp.js#L5278) — `function viewMemberMerges() {`
- [spa/dcamp.js:5361](spa/dcamp.js#L5361) — `function viewMergeAccounts() {`
- [spa/dcamp.js:5806](spa/dcamp.js#L5806) — `function viewChat(anchor, room, title, autoWin) {`
- [spa/dcamp.js:5941](spa/dcamp.js#L5941) — `function viewChatRoom(pid, autoWin) {`
- [spa/dcamp.js:5962](spa/dcamp.js#L5962) — `function viewPings(convoId, msgAnchor) {`
- [spa/dcamp.js:6491](spa/dcamp.js#L6491) — `function viewUsageAdmin() {`
- [spa/dcamp.js:6551](spa/dcamp.js#L6551) — `function viewAdminland() {`
- [spa/dcamp.js:6670](spa/dcamp.js#L6670) — `function viewComposerTest() {`
- [spa/dcamp.js:6725](spa/dcamp.js#L6725) — `function viewBasecampAdmin() {`
- [spa/dcamp.js:7037](spa/dcamp.js#L7037) — `function viewSettingsAdmin() {`
- [spa/dcamp.js:7155](spa/dcamp.js#L7155) — `function viewAiProvidersAdmin() {`
- [spa/dcamp.js:7211](spa/dcamp.js#L7211) — `function viewModerationAdmin() {`
- [spa/dcamp.js:7388](spa/dcamp.js#L7388) — `function viewVizAdmin() {`
- [spa/dcamp.js:7456](spa/dcamp.js#L7456) — `function viewDatabase() {`
- [spa/dcamp.js:7528](spa/dcamp.js#L7528) — `function viewPendingForums() {`
- [spa/dcamp.js:7598](spa/dcamp.js#L7598) — `function viewRegionsAdmin() {`
- [spa/dcamp.js:7649](spa/dcamp.js#L7649) — `function viewRoastersAdmin() {`
- [spa/dcamp.js:7766](spa/dcamp.js#L7766) — `function viewTranslations() {`
- [spa/dcamp.js:8080](spa/dcamp.js#L8080) — `function viewUiPhrases(lang) {`
- [spa/dcamp.js:8257](spa/dcamp.js#L8257) — `function viewDeleted(kind) {`
- [spa/dcamp.js:8381](spa/dcamp.js#L8381) — `function viewSearch(q0) {`
- [spa/dcamp.js:8743](spa/dcamp.js#L8743) — `function viewSettings() {`
- [spa/dcamp.js:9690](spa/dcamp.js#L9690) — `function viewReactions() {`
- [spa/dcamp.js:10113](spa/dcamp.js#L10113) — `function viewCommons(autoWin) {`
- [spa/dcamp.js:10189](spa/dcamp.js#L10189) — `function viewCommonsKind(plural, qs) {`
- [spa/dcamp.js:10248](spa/dcamp.js#L10248) — `function viewCommonsItem(plural, slug) {`
- [spa/dcamp.js:10312](spa/dcamp.js#L10312) — `function viewBookmarks() {`
- [spa/dcamp.js:10749](spa/dcamp.js#L10749) — `var RESERVED = { members: 1, settings: 1, help: 1, search: 1, find: 1, room: 1, chat: 1, dm: 1, pings: 1, summaries: 1, summary: 1, adminland: 1, p: 1, activity: 1, reactions: 1, bookmarks: 1, discuss: 1, commons: 1 };`
- [spa/dcamp.js:10752](spa/dcamp.js#L10752) — `function route() {`
- [spa/dcamp.js:10815](spa/dcamp.js#L10815) — `function dispatch(h) {`
- [spa/dcamp.js:10830](spa/dcamp.js#L10830) — `else if ((m = h.match(/^\/project\/(\d+)\/summary\/(\d+)/))) { viewProject(m[1], parseInt(m[2], 10)); }`
- [spa/dcamp.js:10831](spa/dcamp.js#L10831) — `else if ((m = h.match(/^\/project\/(\d+)/))) { viewProject(m[1]); }`
- [spa/dcamp.js:10832](spa/dcamp.js#L10832) — `else if ((m = h.match(/^\/message\/(\d+)(?:\?c=(\d+))?/))) { viewMessage(m[1], m[2]); }`
- [spa/dcamp.js:10833](spa/dcamp.js#L10833) — `else if ((m = h.match(/^\/commons\/summary(?:\/(\d+))?\/?$/))) { viewCommons(m[1] != null ? parseInt(m[1], 10) : 0); }`
- [spa/dcamp.js:10834](spa/dcamp.js#L10834) — `else if ((m = h.match(/^\/commons\/([a-z]+)\/([a-z0-9-]+)/))) { viewCommonsItem(m[1], m[2]); }`
- [spa/dcamp.js:10835](spa/dcamp.js#L10835) — `else if ((m = h.match(/^\/commons\/([a-z]+)(\?.*)?$/))) { viewCommonsKind(m[1], m[2]); }`
- [spa/dcamp.js:10836](spa/dcamp.js#L10836) — `else if (h.match(/^\/commons/)) { viewCommons(); }`
- [spa/dcamp.js:10837](spa/dcamp.js#L10837) — `else if (h.match(/^\/members\/merges/)) { viewMemberMerges(); }`
- [spa/dcamp.js:10838](spa/dcamp.js#L10838) — `else if (h.match(/^\/members\/merge-accounts/)) { viewMergeAccounts(); }`
- [spa/dcamp.js:10839](spa/dcamp.js#L10839) — `else if (h.match(/^\/members/)) { viewMembers(); }`
- [spa/dcamp.js:10840](spa/dcamp.js#L10840) — `else if (h.match(/^\/settings/)) { viewSettings(); }`
- [spa/dcamp.js:10841](spa/dcamp.js#L10841) — `else if (h.match(/^\/help/)) { viewHelp(); }`
- [spa/dcamp.js:10842](spa/dcamp.js#L10842) — `else if (h.match(/^\/activity$/)) { viewHome(null, true); }   // home with the Recent activity feed open`
- [spa/dcamp.js:10843](spa/dcamp.js#L10843) — `else if (h.match(/^\/reactions$/)) { viewReactions(); }`
- [spa/dcamp.js:10844](spa/dcamp.js#L10844) — `else if (h.match(/^\/bookmarks$/)) { viewBookmarks(); }`
- [spa/dcamp.js:10845](spa/dcamp.js#L10845) — `else if ((m = h.match(/^\/search\/(.+)/))) { viewSearch(decodeURIComponent(m[1])); }`
- [spa/dcamp.js:10846](spa/dcamp.js#L10846) — `else if (h.match(/^\/search/)) { viewSearch(""); }`
- [spa/dcamp.js:10847](spa/dcamp.js#L10847) — `else if ((m = h.match(/^\/find\/(region|roaster)/))) { viewFind(m[1]); }`
- [spa/dcamp.js:10848](spa/dcamp.js#L10848) — `else if ((m = h.match(/^\/room\/(\d+)\/summary\/(\d+)/))) { viewChatRoom(m[1], parseInt(m[2], 10)); }`
- [spa/dcamp.js:10849](spa/dcamp.js#L10849) — `else if ((m = h.match(/^\/room\/(\d+)/))) { viewChatRoom(m[1]); }`
- [spa/dcamp.js:10850](spa/dcamp.js#L10850) — `else if ((m = h.match(/^\/chat\/summary\/(\d+)/))) { viewChat(null, "main", null, parseInt(m[1], 10)); }`
- [spa/dcamp.js:10851](spa/dcamp.js#L10851) — `else if ((m = h.match(/^\/chat(?:\?m=(\d+))?/))) { viewChat(m[1]); }`
- [spa/dcamp.js:10852](spa/dcamp.js#L10852) — `else if ((m = h.match(/^\/pings\/(\d+)(?:\?m=(\d+))?/))) { viewPings(m[1], m[2]); }`
- [spa/dcamp.js:10853](spa/dcamp.js#L10853) — `else if (h.match(/^\/pings/)) { viewPings(null); }`
- [spa/dcamp.js:10854](spa/dcamp.js#L10854) — `else if (h.match(/^\/summaries/)) { viewSummaries(); }`
- [spa/dcamp.js:10855](spa/dcamp.js#L10855) — `else if ((m = h.match(/^\/summary\/(\d+)/))) { viewHome(parseInt(m[1], 10)); }`
- [spa/dcamp.js:10856](spa/dcamp.js#L10856) — `else if (h.match(/^\/adminland\/messages/)) { viewDeleted("messages"); }`
- [spa/dcamp.js:10857](spa/dcamp.js#L10857) — `else if (h.match(/^\/adminland\/comments/)) { viewDeleted("comments"); }`
- [spa/dcamp.js:10858](spa/dcamp.js#L10858) — `else if ((m = h.match(/^\/adminland\/translations\/ui\/([\w-]+)/))) { viewUiPhrases(m[1]); }`
- [spa/dcamp.js:10859](spa/dcamp.js#L10859) — `else if (h.match(/^\/adminland\/ai-providers/)) { viewAiProvidersAdmin(); }`
- [spa/dcamp.js:10860](spa/dcamp.js#L10860) — `else if (h.match(/^\/adminland\/translations/)) { viewTranslations(); }`
- [spa/dcamp.js:10861](spa/dcamp.js#L10861) — `else if (h.match(/^\/adminland\/pending/)) { viewPendingForums(); }`
- [spa/dcamp.js:10862](spa/dcamp.js#L10862) — `else if (h.match(/^\/adminland\/database/)) { viewDatabase(); }`
- [spa/dcamp.js:10863](spa/dcamp.js#L10863) — `else if (h.match(/^\/adminland\/visualizer/)) { viewVizAdmin(); }`
- [spa/dcamp.js:10864](spa/dcamp.js#L10864) — `else if (h.match(/^\/adminland\/regions/)) { viewRegionsAdmin(); }`
- [spa/dcamp.js:10865](spa/dcamp.js#L10865) — `else if (h.match(/^\/adminland\/roasters/)) { viewRoastersAdmin(); }`
- [spa/dcamp.js:10866](spa/dcamp.js#L10866) — `else if (h.match(/^\/adminland\/settings/)) { viewSettingsAdmin(); }`
- [spa/dcamp.js:10867](spa/dcamp.js#L10867) — `else if (h.match(/^\/adminland\/moderation/)) { viewModerationAdmin(); }`
- [spa/dcamp.js:10868](spa/dcamp.js#L10868) — `else if (h.match(/^\/adminland\/basecamp/)) { viewBasecampAdmin(); }`
- [spa/dcamp.js:10869](spa/dcamp.js#L10869) — `else if (h.match(/^\/adminland\/composer-test/)) { viewComposerTest(); }`
- [spa/dcamp.js:10870](spa/dcamp.js#L10870) — `else if (h.match(/^\/adminland\/audit/)) { viewAdminAudit(); }`
- [spa/dcamp.js:10871](spa/dcamp.js#L10871) — `else if (h.match(/^\/adminland\/identity/)) { viewAdminIdentity(); }`
- [spa/dcamp.js:10872](spa/dcamp.js#L10872) — `else if (h.match(/^\/adminland\/experts/)) { viewExperts(); }`
- [spa/dcamp.js:10873](spa/dcamp.js#L10873) — `else if (h.match(/^\/adminland\/bc-notices/)) { viewBcNotices(); }`
- [spa/dcamp.js:10874](spa/dcamp.js#L10874) — `else if (h.match(/^\/adminland\/usage/)) { viewUsageAdmin(); }`
- [spa/dcamp.js:10875](spa/dcamp.js#L10875) — `else if (h.match(/^\/adminland/)) { viewAdminland(); }`
- [spa/dcamp.js:11107](spa/dcamp.js#L11107) — `function showLoggedOut() {`

## SPA API action call sites

- [spa/dcamp.js:198](spa/dcamp.js#L198) — `api("filters_list").then(function (d) {`
- [spa/dcamp.js:207](spa/dcamp.js#L207) — `api("filter_delete", { id: f.id }, "POST").then(loadSaved).catch(showError);`
- [spa/dcamp.js:219](spa/dcamp.js#L219) — `api("filter_save", { name: nm, spec: JSON.stringify({ view: FORUM_FILTER.view, countries: FORUM_FILTER.countries.slice() }) }, "POST")`
- [spa/dcamp.js:296](spa/dcamp.js#L296) — `api("ui_prefs_save", { name: key, value: value == null ? "" : String(value) }, "POST")`
- [spa/dcamp.js:460](spa/dcamp.js#L460) — `return api("bc_link_start", { return_to: "#" + CUR_TOKEN }, "POST")`
- [spa/dcamp.js:844](spa/dcamp.js#L844) — `api("message_set_status", { id: m.id, status: pair[0] }, "POST").then(function (r) {`
- [spa/dcamp.js:1258](spa/dcamp.js#L1258) — `api("mention_search", { q: info.q }).then(function (d) {`
- [spa/dcamp.js:2420](spa/dcamp.js#L2420) — `(bh ? Promise.resolve({ projects: PROJECTS }) : api("projects")).then(function (d) {`
- [spa/dcamp.js:2435](spa/dcamp.js#L2435) — `(bh && bh.mod ? Promise.resolve(bh.mod) : api("mod_counts")).then(function (mc) {`
- [spa/dcamp.js:2454](spa/dcamp.js#L2454) — `(bh && bh.info ? Promise.resolve(bh.info) : api("home_summary_info")).then(function (r) {`
- [spa/dcamp.js:2461](spa/dcamp.js#L2461) — `return api("home_summary", Object.assign({ peek: peek ? 1 : 0 }, win));`
- [spa/dcamp.js:2769](spa/dcamp.js#L2769) — `? api("region_request", { name: name.value.trim(), scope: scope.value, country: country.value.trim() }, "POST")`
- [spa/dcamp.js:2770](spa/dcamp.js#L2770) — `: api("roaster_request", { name: name.value.trim(), city: city.value.trim(), country: country.value.trim(), website: website.value.trim() }, "POST");`
- [spa/dcamp.js:2797](spa/dcamp.js#L2797) — `api("location_get").then(function (l) {`
- [spa/dcamp.js:2811](spa/dcamp.js#L2811) — `api("projects_discover", { kind: kind }).then(function (d) {`
- [spa/dcamp.js:2827](spa/dcamp.js#L2827) — `api("project_join", { id: p.id }, "POST").then(function () {`
- [spa/dcamp.js:2908](spa/dcamp.js#L2908) — `api("summary_stream_start", { sources: src.join(","), period: periodSel }, "POST").then(function (s) {`
- [spa/dcamp.js:2913](spa/dcamp.js#L2913) — `api("summary_stream_poll", { token: s.token }).then(function (d) {`
- [spa/dcamp.js:2950](spa/dcamp.js#L2950) — `api("summary_email_sample", { sources: src.join(","), period: periodSel }, "POST").then(function (r) {`
- [spa/dcamp.js:2981](spa/dcamp.js#L2981) — `api("summary_prefs_save", { sources: selectedSources().join(","), period: periodSel, email_enabled: emailBox.checked ? 1 : 0 }, "POST").catch(function () {});`
- [spa/dcamp.js:2985](spa/dcamp.js#L2985) — `api("summary_prefs_get").then(function (p) {`
- [spa/dcamp.js:3043](spa/dcamp.js#L3043) — `Promise.all([api("messages", Object.assign({ project_id: pid, offset: 0, limit: PAGE, status: st.status }, forumFilterParams())), api("categories", { project_id: pid })]).then(function (res) {`
- [spa/dcamp.js:3057](spa/dcamp.js#L3057) — `return api("forum_summary", Object.assign({ project_id: pid, peek: peek ? 1 : 0 }, win));`
- [spa/dcamp.js:3154](spa/dcamp.js#L3154) — `api("messages", Object.assign({ project_id: pid, offset: st.offset, limit: PAGE, status: st.status }, forumFilterParams())).then(function (r) {`
- [spa/dcamp.js:3165](spa/dcamp.js#L3165) — `api("messages", Object.assign({ project_id: pid, offset: 0, limit: PAGE, status: st.status }, forumFilterParams())).then(function (r) {`
- [spa/dcamp.js:3228](spa/dcamp.js#L3228) — `api("message_move", { id: m.id, project_id: board.value }, "POST").then(function (r) {`
- [spa/dcamp.js:3247](spa/dcamp.js#L3247) — `api("hoist_scan", { comment_id: c.id }).then(function (d) {`
- [spa/dcamp.js:3299](spa/dcamp.js#L3299) — `api("hoist_apply", { comment_id: c.id, subject: title, project_id: board.value, ids: ids.join(",") }, "POST")`
- [spa/dcamp.js:3408](spa/dcamp.js#L3408) — `api("message_update", payload, "POST").then(function () { go("/message/" + existing.id); })`
- [spa/dcamp.js:3412](spa/dcamp.js#L3412) — `api("message_create", payload, "POST").then(function (r) {`
- [spa/dcamp.js:3436](spa/dcamp.js#L3436) — `api("pre_answer", { subject: s, body: editor.getHTML() }, "POST").then(function (r) {`
- [spa/dcamp.js:3485](spa/dcamp.js#L3485) — `api("subject_check", { subject: s, body: editor.getHTML() }, "POST").then(function (r) {`
- [spa/dcamp.js:3615](spa/dcamp.js#L3615) — `api("tr_progress", { type: type, id: id }).then(function (s) {`
- [spa/dcamp.js:3626](spa/dcamp.js#L3626) — `return api("tr_prepare", { type: type, id: id }, "POST").then(function (p) {`
- [spa/dcamp.js:3638](spa/dcamp.js#L3638) — `return api("tr_prepare", { type: "ui", id: "all" }, "POST").then(function (p) {`
- [spa/dcamp.js:3644](spa/dcamp.js#L3644) — `return api("ui_map").then(function (r) {`
- [spa/dcamp.js:3659](spa/dcamp.js#L3659) — `api("message", commentId ? { id: id, c: commentId } : (showAll ? { id: id, all: 1 } : { id: id })).then(function (d) {`
- [spa/dcamp.js:3663](spa/dcamp.js#L3663) — `if (CATS.length === 0) { api("categories", { project_id: m.project_id }).then(function (r) { CATS = r.categories; }); }`
- [spa/dcamp.js:3677](spa/dcamp.js#L3677) — `var tsb = summarizeBar(d.last_visit, function (win, peek) { return api("thread_summary", Object.assign({ id: id, peek: peek ? 1 : 0 }, win)); },`
- [spa/dcamp.js:3709](spa/dcamp.js#L3709) — `api("message_pin", { id: m.id, pinned: m.pinned == 1 ? 0 : 1 }, "POST").then(function () { viewMessage(id); }).catch(showError);`
- [spa/dcamp.js:3716](spa/dcamp.js#L3716) — `if (CATS.length === 0) api("categories", { project_id: m.project_id }).then(function (r) { CATS = r.categories; composeMessage(m.project_id, m); });`
- [spa/dcamp.js:3721](spa/dcamp.js#L3721) — `api("message_status", { id: m.id, status: "deleted" }, "POST").then(function () {`
- [spa/dcamp.js:3761](spa/dcamp.js#L3761) — `api("comment_delete", { id: c.id }, "POST").then(function () { viewMessage(id); }).catch(showError);`
- [spa/dcamp.js:3946](spa/dcamp.js#L3946) — `api("comment_create", { message_id: m.id, body: body }, "POST").then(function (r) {`
- [spa/dcamp.js:3959](spa/dcamp.js#L3959) — `api("offtopic_suggest", { comment_id: cid }).then(function (r) {`
- [spa/dcamp.js:3972](spa/dcamp.js#L3972) — `api("offtopic_move", { comment_id: cid, subject: r.subject || "" }, "POST").then(function (mv) {`
- [spa/dcamp.js:3996](spa/dcamp.js#L3996) — `api("comment_one", { id: cid }).then(function (r) {`
- [spa/dcamp.js:4026](spa/dcamp.js#L4026) — `return api("message", { id: id }).then(function (d2) {`
- [spa/dcamp.js:4026](spa/dcamp.js#L4026) — `return api("message", { id: id }).then(function (d2) {`
- [spa/dcamp.js:4076](spa/dcamp.js#L4076) — `return api("message_poll", { id: id }).then(function (s) {`
- [spa/dcamp.js:4105](spa/dcamp.js#L4105) — `api("comment_update", { id: c.id, body: body }, "POST").then(function () { viewMessage(msgId); }).catch(showError);`
- [spa/dcamp.js:4137](spa/dcamp.js#L4137) — `api("boost_toggle", { parent_type: ptype, parent_id: pid, content: emoji }, "POST").then(function (r) {`
- [spa/dcamp.js:4162](spa/dcamp.js#L4162) — `api("thread_follow", { id: mid, follow: following ? 0 : 1 }, "POST").then(function (r) {`
- [spa/dcamp.js:4391](spa/dcamp.js#L4391) — `api("member_shots", { id: personId }).then(function (d) {`
- [spa/dcamp.js:4413](spa/dcamp.js#L4413) — `api("member_cocktails", { id: personId }).then(function (d) {`
- [spa/dcamp.js:4466](spa/dcamp.js#L4466) — `ping.addEventListener("click", function () { closePopover(); api("dm_direct", { person: person.id }, "POST").then(function (r) { go("/pings/" + r.id); }).catch(showError); });`
- [spa/dcamp.js:4544](spa/dcamp.js#L4544) — `api("person_card", { id: id }).then(function (d) {`
- [spa/dcamp.js:4573](spa/dcamp.js#L4573) — `api("report_person", { id: person.id, reason: reason, url: pageUrl }, "POST").then(function () {`
- [spa/dcamp.js:4586](spa/dcamp.js#L4586) — `api("person_activity", { id: person.id }).then(function (d) {`
- [spa/dcamp.js:4680](spa/dcamp.js#L4680) — `api("bc_notice_auto_get").then(renderAuto).catch(function () {});`
- [spa/dcamp.js:4682](spa/dcamp.js#L4682) — `api("bc_notice_auto_set", { on: ev.target.checked ? 1 : 0 }, "POST").then(function (r) { renderAuto(r); toast(t("Saved")); }).catch(showError);`
- [spa/dcamp.js:4758](spa/dcamp.js#L4758) — `api("bc_annotate_target", { id: id, mode: curMode(), template: tmpl.getHTML() }).then(function (d) {`
- [spa/dcamp.js:4768](spa/dcamp.js#L4768) — `api("bc_notice_get").then(function (r) {`
- [spa/dcamp.js:4775](spa/dcamp.js#L4775) — `api("bc_notice_save", { template: tmpl.getHTML() }, "POST").then(function (r) { saveTmpl.disabled = false; toast(t("Saved")); })`
- [spa/dcamp.js:4821](spa/dcamp.js#L4821) — `api("bc_annotate_one", { id: m.id, mode: curMode(), template: tmpl.getHTML(), close: curClose() }, "POST")`
- [spa/dcamp.js:4843](spa/dcamp.js#L4843) — `api("bc_annotate", { days: days.value, mode: curMode(), apply: apply ? 1 : 0, max: maxSel.value, template: tmpl.getHTML(), close: curClose(), older: olderSel.value }).then(function (d) {`
- [spa/dcamp.js:4857](spa/dcamp.js#L4857) — `api("bc_annotate", { days: days.value, mode: curMode(), apply: 0, max: maxSel.value, template: tmpl.getHTML(), close: curClose(), older: olderSel.value }).then(function (d) {`
- [spa/dcamp.js:4872](spa/dcamp.js#L4872) — `api("bc_annotate_one", { id: m.id, mode: curMode(), template: tmpl.getHTML(), close: curClose() }, "POST")`
- [spa/dcamp.js:4909](spa/dcamp.js#L4909) — `fetch: function (q) { return api("members", { q: q, limit: 25 }).then(function (d) { return (d.members || []).filter(function (m) { return !m.merged_into_id; }); }); },`
- [spa/dcamp.js:4935](spa/dcamp.js#L4935) — `api("experts_list").then(function (d) {`
- [spa/dcamp.js:4952](spa/dcamp.js#L4952) — `api("expert_add", { person_id: m.id }, "POST").then(function () {`
- [spa/dcamp.js:4960](spa/dcamp.js#L4960) — `api("expert_remove", { person_id: p.id }, "POST").then(function () {`
- [spa/dcamp.js:4991](spa/dcamp.js#L4991) — `api("admin_audit_list").then(function (d) {`
- [spa/dcamp.js:5038](spa/dcamp.js#L5038) — `api("admin_unmark_decent", { person_id: p.id }, "POST").then(function () {`
- [spa/dcamp.js:5054](spa/dcamp.js#L5054) — `fetch: function (q) { return api("acctmerge_search", { q: q }).then(function (d) { return (d.accounts || []).filter(function (m) { return m.id > 0 && m.id !== p.id; }); }); },`
- [spa/dcamp.js:5071](spa/dcamp.js#L5071) — `api("acctmerge_commit", { master_id: target.id, merge_ids: String(stub.id), note: "audit: link admin stub" }, "POST").then(function () {`
- [spa/dcamp.js:5099](spa/dcamp.js#L5099) — `fetch: function (q) { return api("admin_user_search", { q: q }).then(function (d) { return d.users || []; }); },`
- [spa/dcamp.js:5149](spa/dcamp.js#L5149) — `api("admin_identity_set", { userid: u.userid }, "POST").then(function (r) {`
- [spa/dcamp.js:5164](spa/dcamp.js#L5164) — `api("admin_identity_get").then(function (r) {`
- [spa/dcamp.js:5184](spa/dcamp.js#L5184) — `api("adminland_counts").then(function (r) {`
- [spa/dcamp.js:5202](spa/dcamp.js#L5202) — `api("members", { q: q || "", limit: 100 }).then(function (d) {`
- [spa/dcamp.js:5252](spa/dcamp.js#L5252) — `api("member_update", { id: m.id, name: nameIn.value.trim(), about: aboutIn.value, email: emailIn.value.trim() }, "POST").then(function () {`
- [spa/dcamp.js:5263](spa/dcamp.js#L5263) — `api("members_import", {}, "POST").then(function (r) {`
- [spa/dcamp.js:5302](spa/dcamp.js#L5302) — `api("merge_list").then(function (d) {`
- [spa/dcamp.js:5324](spa/dcamp.js#L5324) — `api("merge_approve", { id: p.id }, "POST").then(function () {`
- [spa/dcamp.js:5331](spa/dcamp.js#L5331) — `api("merge_reject", { id: p.id }, "POST").then(function () {`
- [spa/dcamp.js:5342](spa/dcamp.js#L5342) — `api("merge_scan", {}, "POST").then(function (r) {`
- [spa/dcamp.js:5441](spa/dcamp.js#L5441) — `api("acctmerge_undo", { merged_id: a.id }, "POST").then(function () {`
- [spa/dcamp.js:5471](spa/dcamp.js#L5471) — `api("acctmerge_search", { q: q }).then(function (d) {`
- [spa/dcamp.js:5506](spa/dcamp.js#L5506) — `api("acctmerge_undo", { merged_id: m.merged_id }, "POST").then(function () {`
- [spa/dcamp.js:5513](spa/dcamp.js#L5513) — `api("acctmerge_list").then(function (d) {`
- [spa/dcamp.js:5538](spa/dcamp.js#L5538) — `api("acctmerge_bcdupes_merge", { bc_ids: String(g.bc_id) }, "POST").then(function () {`
- [spa/dcamp.js:5545](spa/dcamp.js#L5545) — `api("acctmerge_bcdupes").then(function (d) {`
- [spa/dcamp.js:5561](spa/dcamp.js#L5561) — `api("acctmerge_bcdupes_merge", { bc_ids: "all" }, "POST").then(function (r) {`
- [spa/dcamp.js:5639](spa/dcamp.js#L5639) — `api("acctmerge_commit", { master_id: masterId, merge_ids: mergeIds.join(","), note: document.getElementById("am-note").value.trim() }, "POST").then(function (r) {`
- [spa/dcamp.js:5652](spa/dcamp.js#L5652) — `api("acctmerge_swap", { master_email: m.email, other_email: o.email }, "POST").then(function (r) {`
- [spa/dcamp.js:5741](spa/dcamp.js#L5741) — `return api("notif_poll").then(function (d) {`
- [spa/dcamp.js:5746](spa/dcamp.js#L5746) — `api("notif_seen", { ids: items.map(function (n) { return n.id; }).join(",") }, "POST").catch(function () {});`
- [spa/dcamp.js:5766](spa/dcamp.js#L5766) — `api("chat_delete", { id: l.id }, "POST").then(function () { node.remove(); }).catch(showError);`
- [spa/dcamp.js:5798](spa/dcamp.js#L5798) — `api("chat_update", { id: l.id, body: body }, "POST").then(function () { l.body = body; restore(body); }).catch(showError);`
- [spa/dcamp.js:5827](spa/dcamp.js#L5827) — `var sb = summarizeBar(0, function (win, peek) { return api("chat_summary", Object.assign({ peek: peek ? 1 : 0, room: room }, win)); },`
- [spa/dcamp.js:5869](spa/dcamp.js#L5869) — `api("chat_line", { id: lid }).then(function (d) {`
- [spa/dcamp.js:5899](spa/dcamp.js#L5899) — `api("chat_post", { room: room, body: body }, "POST").then(function (r) {`
- [spa/dcamp.js:5912](spa/dcamp.js#L5912) — `api("chat", params).then(function (d) {`
- [spa/dcamp.js:5929](spa/dcamp.js#L5929) — `return api("chat", { room: room, since: lastId }).then(function (d) {`
- [spa/dcamp.js:6035](spa/dcamp.js#L6035) — `return api("dm_conversations", { q: convQ, offset: offset, limit: Math.min(100, want) }).then(function (d) {`
- [spa/dcamp.js:6062](spa/dcamp.js#L6062) — `api("dm_archive", { convo: c.id }, "POST").then(function () {`
- [spa/dcamp.js:6127](spa/dcamp.js#L6127) — `api("dm_thread", { id: id }).then(function (d) {`
- [spa/dcamp.js:6138](spa/dcamp.js#L6138) — `api("dm_remove", { convo: id, person: mem.id }, "POST").then(function () { openThread(id); loadConversations(); }).catch(showError);`
- [spa/dcamp.js:6163](spa/dcamp.js#L6163) — `return api("dm_thread", { id: id, bca: oldestCa, bid: oldestId, limit: 40 }).then(function (d2) {`
- [spa/dcamp.js:6202](spa/dcamp.js#L6202) — `api("dm_thread", { id: id }).then(function (d2) {`
- [spa/dcamp.js:6289](spa/dcamp.js#L6289) — `api("dm_send", { convo: id, body: body }, "POST").then(function (r) {`
- [spa/dcamp.js:6298](spa/dcamp.js#L6298) — `api("dm_thread", { id: id }).then(function (d2) {`
- [spa/dcamp.js:6312](spa/dcamp.js#L6312) — `return api("dm_poll", { id: id }).then(function (st) {`
- [spa/dcamp.js:6314](spa/dcamp.js#L6314) — `return api("dm_thread", { id: id }).then(function (d2) {`
- [spa/dcamp.js:6420](spa/dcamp.js#L6420) — `api("dm_resolve", { email: r.email || "", name: r.name || "" }, "POST")`
- [spa/dcamp.js:6431](spa/dcamp.js#L6431) — `api("ping_recipients", { q: q }).then(function (d) {`
- [spa/dcamp.js:6450](spa/dcamp.js#L6450) — `api("dm_invite", { convo: convoId, participants: ids, days: days }, "POST")`
- [spa/dcamp.js:6453](spa/dcamp.js#L6453) — `api("dm_create", { participants: ids }, "POST")`
- [spa/dcamp.js:6465](spa/dcamp.js#L6465) — `api("mark_read", { scope: scope }, "POST").then(function () {`
- [spa/dcamp.js:6477](spa/dcamp.js#L6477) — `api("dm_unread").then(function (d) { PING_UNREAD = d.new != null ? d.new : (d.unread || 0); paint(PING_UNREAD); }).catch(function () {});`
- [spa/dcamp.js:6498](spa/dcamp.js#L6498) — `api("usage_stats").then(function (r) { renderUsage(box, r); })`
- [spa/dcamp.js:6595](spa/dcamp.js#L6595) — `api("adminland_counts").then(function (r) {`
- [spa/dcamp.js:6612](spa/dcamp.js#L6612) — `api("ai_provider_get").then(function (r) {`
- [spa/dcamp.js:6617](spa/dcamp.js#L6617) — `api("ai_health").then(function (h) {`
- [spa/dcamp.js:6627](spa/dcamp.js#L6627) — `api("pending_forums").then(function (d) {`
- [spa/dcamp.js:6633](spa/dcamp.js#L6633) — `api("viz_status").then(function (s) {`
- [spa/dcamp.js:6638](spa/dcamp.js#L6638) — `api("schema_status").then(function (s) {`
- [spa/dcamp.js:6643](spa/dcamp.js#L6643) — `api("app_settings_get").then(function (s) {`
- [spa/dcamp.js:6655](spa/dcamp.js#L6655) — `api("mod_counts").then(function (s) {`
- [spa/dcamp.js:6745](spa/dcamp.js#L6745) — `api("bc_token_status").then(function (r) {`
- [spa/dcamp.js:6753](spa/dcamp.js#L6753) — `api("bc_admin_authorize", {}, "POST").then(function (r) { if (r.url) window.location.href = r.url; })`
- [spa/dcamp.js:6758](spa/dcamp.js#L6758) — `api("bc_admin_refresh", {}, "POST").then(function (r) { refBtn.disabled = false; cout.textContent = r.message || ""; loadStatus(); })`
- [spa/dcamp.js:6775](spa/dcamp.js#L6775) — `api("bc_service_status").then(function (r) {`
- [spa/dcamp.js:6784](spa/dcamp.js#L6784) — `api("bc_service_start", {}, "POST").then(function (r) { if (r.url) window.location.href = r.url; })`
- [spa/dcamp.js:6790](spa/dcamp.js#L6790) — `api("bc_service_unlink", {}, "POST").then(function () { svcDel.disabled = false; loadSvc(); })`
- [spa/dcamp.js:6805](spa/dcamp.js#L6805) — `api("bc_sync_status").then(function (r) { syncChk.checked = (r.enabled == 1); }).catch(function () {});`
- [spa/dcamp.js:6808](spa/dcamp.js#L6808) — `api("bc_sync_set", { enabled: syncChk.checked ? 1 : 0 }, "POST")`
- [spa/dcamp.js:6836](spa/dcamp.js#L6836) — `api("yt_log").then(function (r) {`
- [spa/dcamp.js:6857](spa/dcamp.js#L6857) — `api("yt_status").then(function (r) {`
- [spa/dcamp.js:6921](spa/dcamp.js#L6921) — `api("chat_sync_log").then(function (r) {`
- [spa/dcamp.js:7033](spa/dcamp.js#L7033) — `api("schema_status").then(function (s) { dbCard.querySelector(".meta").textContent = s.clean ? t("Up to date") : t("Drift detected"); }).catch(function () {});`
- [spa/dcamp.js:7056](spa/dcamp.js#L7056) — `api("app_settings_get").then(function (s) {`
- [spa/dcamp.js:7081](spa/dcamp.js#L7081) — `api("app_settings_save", { show_regions: rRegions._cb.checked ? 1 : 0, show_roasters: rRoasters._cb.checked ? 1 : 0,`
- [spa/dcamp.js:7164](spa/dcamp.js#L7164) — `api("ai_health").then(function (h) {`
- [spa/dcamp.js:7171](spa/dcamp.js#L7171) — `api("ai_provider_get").then(function (s) {`
- [spa/dcamp.js:7194](spa/dcamp.js#L7194) — `api("ai_provider_set", { provider: chosen }, "POST").then(function (r) {`
- [spa/dcamp.js:7245](spa/dcamp.js#L7245) — `api("mod_enable", { on: cb.checked ? 1 : 0 }, "POST")`
- [spa/dcamp.js:7279](spa/dcamp.js#L7279) — `api("mod_approve", { id: it.id }, "POST")`
- [spa/dcamp.js:7287](spa/dcamp.js#L7287) — `api("mod_delete", { id: it.id }, "POST")`
- [spa/dcamp.js:7295](spa/dcamp.js#L7295) — `api("dm_direct", { person: who.id }, "POST")`
- [spa/dcamp.js:7326](spa/dcamp.js#L7326) — `api("person_unmoderate", { id: p.id }, "POST").then(function () {`
- [spa/dcamp.js:7337](spa/dcamp.js#L7337) — `api("mod_people").then(function (d) { renderPeople((d && d.people) || []); }).catch(showError);`
- [spa/dcamp.js:7367](spa/dcamp.js#L7367) — `api("report_remove", { id: r.id }, "POST").then(function () {`
- [spa/dcamp.js:7380](spa/dcamp.js#L7380) — `api("reports").then(function (d) { renderReports((d && d.reports) || []); }).catch(showError);`
- [spa/dcamp.js:7383](spa/dcamp.js#L7383) — `api("mod_queue").then(render).catch(showError);`
- [spa/dcamp.js:7444](spa/dcamp.js#L7444) — `api("viz_status").then(function (s) {`
- [spa/dcamp.js:7521](spa/dcamp.js#L7521) — `api("schema_status").then(function (s) { if (onDb()) render(s); }).catch(showError);`
- [spa/dcamp.js:7540](spa/dcamp.js#L7540) — `api("roaster_mine_archive", {}, "POST").then(function (r) { mineBtn.disabled = false; toast(t("Added") + ": " + (r.added || 0)); load(); })`
- [spa/dcamp.js:7549](spa/dcamp.js#L7549) — `api("roaster_seed_city", { city: seedCity.value.trim(), country: seedCC.value.trim() }, "POST").then(function (r) {`
- [spa/dcamp.js:7579](spa/dcamp.js#L7579) — `api("pending_forums").then(function (d) {`
- [spa/dcamp.js:7626](spa/dcamp.js#L7626) — `api("region_save", { id: r.id, name: f.name.value, scope: f.scope.value, country_code: f.cc.value, lat: f.lat.value, lng: f.lng.value, radius_km: f.rad.value, member_countries: f.mc.value, parent_id: f.parent.value, status: f.status.value }, "POST")`
- [spa/dcamp.js:7629](spa/dcamp.js#L7629) — `del.addEventListener("click", function () { if (!confirm(t("Delete this region?"))) return; api("region_delete", { id: r.id }, "POST").then(function () { toast(t("Deleted")); load(); }).catch(function (e) { toast(e.message || t("Delete failed")); }); });`
- [spa/dcamp.js:7643](spa/dcamp.js#L7643) — `function load() { api("regions_admin").then(function (d) { ALL = d.regions || []; render(); }).catch(showError); }`
- [spa/dcamp.js:7668](spa/dcamp.js#L7668) — `api("roaster_import", {}, "POST").then(function (r) {`
- [spa/dcamp.js:7692](spa/dcamp.js#L7692) — `save.addEventListener("click", function () { save.disabled = true; api("bean_save", { id: b.id, roaster_id: roasterId, name: f.name.value, origin: f.origin.value, process: f.process.value, roast_level: f.roast.value, tasting_notes: f.notes.value, description: f.desc.value, price: f.price.value, url: f.url.value, in_stock: f.stock.querySelector("input").checked ? 1 : 0 }, "POST").then(function () { toast(t("Saved")); reload(); }).catch(function (e) { save.disabled = false; toast(e.message || t("Save failed")); }); });`
- [spa/dcamp.js:7693](spa/dcamp.js#L7693) — `del.addEventListener("click", function () { if (!confirm(t("Delete this coffee?"))) return; api("bean_delete", { id: b.id }, "POST").then(function () { toast(t("Deleted")); reload(); }).catch(function (e) { toast(e.message); }); });`
- [spa/dcamp.js:7699](spa/dcamp.js#L7699) — `api("beans_list", { roaster_id: roasterId }).then(function (d) {`
- [spa/dcamp.js:7736](spa/dcamp.js#L7736) — `save.addEventListener("click", function () { save.disabled = true; api("roaster_save", { id: r.id, name: f.name.value, home_city: f.city.value, home_country: f.cc.value, lat: f.lat.value, lng: f.lng.value, website: f.web.value, ships_countries: f.ships.value, ships_intl: f.intl.querySelector("input").checked ? 1 : 0, description: f.desc.value, status: f.status.value }, "POST").then(function () { toast(t("Saved")); load(); }).catch(function (e) { save.disabled = false; toast(e.message || t("Save failed")); }); });`
- [spa/dcamp.js:7738](spa/dcamp.js#L7738) — `del.addEventListener("click", function () { if (!confirm(t("Delete this roaster and its beans?"))) return; api("roaster_delete", { id: r.id }, "POST").then(function () { toast(t("Deleted")); load(); }).catch(function (e) { toast(e.message || t("Delete failed")); }); });`
- [spa/dcamp.js:7754](spa/dcamp.js#L7754) — `api("roasters_admin").then(function (d) {`
- [spa/dcamp.js:7825](spa/dcamp.js#L7825) — `return api("autotr_status").then(function (a) { if (alive()) renderAuto(a); }).catch(function () {});`
- [spa/dcamp.js:7832](spa/dcamp.js#L7832) — `api("autotr_set", { enabled: autoCb.checked ? 1 : 0, years: currentYears() }, "POST")`
- [spa/dcamp.js:7915](spa/dcamp.js#L7915) — `return api("ai_health").then(function (h) { if (alive()) renderMonitor(h); }).catch(function () {});`
- [spa/dcamp.js:7951](spa/dcamp.js#L7951) — `return api("backfill_status", { years: currentYears() }).then(function (r) {`
- [spa/dcamp.js:7956](spa/dcamp.js#L7956) — `return api("ui_backfill_status").then(function (r) {`
- [spa/dcamp.js:8049](spa/dcamp.js#L8049) — `api("ui_tr_search", { q: q, lang: langSel.value }).then(function (d) {`
- [spa/dcamp.js:8060](spa/dcamp.js#L8060) — `api("ui_tr_save", { hash: r.hash, lang: langSel.value, translation: ta.value }, "POST").then(function () {`
- [spa/dcamp.js:8183](spa/dcamp.js#L8183) — `api("ui_tr_save", { hash: r.hash, lang: lang, translation: v }, "POST").then(function () {`
- [spa/dcamp.js:8199](spa/dcamp.js#L8199) — `api("ui_tr_approve", { hash: r.hash, lang: lang, approved: want }, "POST").then(function (res) {`
- [spa/dcamp.js:8214](spa/dcamp.js#L8214) — `api("ui_tr_list", { lang: lang, filter: filter }).then(function (d) {`
- [spa/dcamp.js:8243](spa/dcamp.js#L8243) — `api("ui_explain", { hashes: JSON.stringify(batch) }, "POST").then(function (res) {`
- [spa/dcamp.js:8439](spa/dcamp.js#L8439) — `api("derek_search_start", { q: q }, "POST").then(function (s) {`
- [spa/dcamp.js:8444](spa/dcamp.js#L8444) — `api("derek_search_poll", { token: s.token }).then(function (d) {`
- [spa/dcamp.js:8561](spa/dcamp.js#L8561) — `api("search", { q: q, types: types, years: sinceYears }).then(function (d) {`
- [spa/dcamp.js:8628](spa/dcamp.js#L8628) — `api("ui_strings", { lang: LANG, strings: JSON.stringify(strings) }, "POST").then(function (r) {`
- [spa/dcamp.js:8672](spa/dcamp.js#L8672) — `api("auth_logout", {}, "POST").then(showLoggedOut).catch(showLoggedOut);`
- [spa/dcamp.js:8827](spa/dcamp.js#L8827) — `api("bc_unlink", {}, "POST").then(function () { BC_LINKED = false; paintBC(); }).catch(showError);`
- [spa/dcamp.js:8849](spa/dcamp.js#L8849) — `api("bc_unlink", {}, "POST").then(function () { BC_LINKED = false; BC_EXPIRED = false; paintBC(); paintBcExpiredBanner(); }).catch(showError);`
- [spa/dcamp.js:8878](spa/dcamp.js#L8878) — `api("summary_prefs_get").then(function (p) {`
- [spa/dcamp.js:8933](spa/dcamp.js#L8933) — `api("notif_prefs_get").then(buildNotifMatrix).catch(function () {`
- [spa/dcamp.js:8950](spa/dcamp.js#L8950) — `api("person_unmute", { id: p.id }, "POST").then(function () {`
- [spa/dcamp.js:8960](spa/dcamp.js#L8960) — `api("person_mutes").then(function (d) { renderMuted((d && d.people) || []); }).catch(function () {`
- [spa/dcamp.js:8964](spa/dcamp.js#L8964) — `api("location_get").then(function (l) {`
- [spa/dcamp.js:9008](spa/dcamp.js#L9008) — `api("email_change", { email: v }, "POST").then(function (r) {`
- [spa/dcamp.js:9016](spa/dcamp.js#L9016) — `api("account_close", {}, "POST").then(function () {`
- [spa/dcamp.js:9033](spa/dcamp.js#L9033) — `var saves = [api("settings_save", setPayload, "POST")];`
- [spa/dcamp.js:9034](spa/dcamp.js#L9034) — `if (cc) { saves.push(api("location_save", { country: cc, city: city }, "POST")); }`
- [spa/dcamp.js:9045](spa/dcamp.js#L9045) — `saves.push(api("notif_prefs_save", { email: emailKinds.join(","), popup: popupKinds.join(","), newthread: newthread }, "POST"));`
- [spa/dcamp.js:9255](spa/dcamp.js#L9255) — `return api("activity_feed", { limit: limit }).then(function (r) {`
- [spa/dcamp.js:9262](spa/dcamp.js#L9262) — `api("activity_read", { ids: "" }, "POST").then(function () { loadActivityInto(out, onCount, limit); refreshBell(true); }).catch(function () { mb.disabled = false; });`
- [spa/dcamp.js:9310](spa/dcamp.js#L9310) — `function refreshPip() { api("activity_unread").then(function (r) { setPip((r && r.unread) || 0); }).catch(function () { }); }`
- [spa/dcamp.js:9413](spa/dcamp.js#L9413) — `var feed = api("activity_feed", { limit: 200 }).then(function (f) {`
- [spa/dcamp.js:9418](spa/dcamp.js#L9418) — `var convos = api("dm_conversations", { offset: 0, limit: 50 }).then(function (c) {`
- [spa/dcamp.js:9431](spa/dcamp.js#L9431) — `return api("new_for_you", { limit: limit }).then(function (p) {`
- [spa/dcamp.js:9454](spa/dcamp.js#L9454) — `api("new_for_you", { limit: NFY_PAGE, before: NFY.cursor }).then(function (p) {`
- [spa/dcamp.js:9472](spa/dcamp.js#L9472) — `return api("new_for_you", { limit: 1 }).then(function (p) {`
- [spa/dcamp.js:9586](spa/dcamp.js#L9586) — `api("activity_read", { ids: ids.join(",") }, "POST").then(function () { refreshBell(true); }).catch(function () { });`
- [spa/dcamp.js:9597](spa/dcamp.js#L9597) — `if (e.type === "topic") jobs.push(api("new_for_you_read", { items: it.mid + ":" + it.latest_at }, "POST").then(function () {`
- [spa/dcamp.js:9601](spa/dcamp.js#L9601) — `if (ids.length) jobs.push(api("activity_read", { ids: ids.join(",") }, "POST").then(function () {`
- [spa/dcamp.js:9604](spa/dcamp.js#L9604) — `if (e.type === "dm") jobs.push(api("dm_thread", { id: it.id, limit: 1 }).then(function () {   // a one-message read moves its read marker`
- [spa/dcamp.js:9607](spa/dcamp.js#L9607) — `if (e.type === "reactions") jobs.push(api("activity_read", { ids: "", boosts: 1 }, "POST").then(function () { NFY.reactions = null; }));`
- [spa/dcamp.js:9623](spa/dcamp.js#L9623) — `api("new_for_you_read", { all: 1, through: NFY.snapshot }, "POST").then(function () {`
- [spa/dcamp.js:9625](spa/dcamp.js#L9625) — `return ids.length ? api("activity_read", { ids: ids.join(",") }, "POST").then(function () { NFY.mentions = []; }) : null;`
- [spa/dcamp.js:9628](spa/dcamp.js#L9628) — `return api("dm_thread", { id: d.id, limit: 1 }).then(function () { NFY.dms = NFY.dms.filter(function (x) { return x.id !== d.id; }); });`
- [spa/dcamp.js:9631](spa/dcamp.js#L9631) — `return boosts ? api("activity_read", { ids: "", boosts: 1 }, "POST").then(function () { NFY.reactions = null; }) : null;`
- [spa/dcamp.js:9698](spa/dcamp.js#L9698) — `api("reactions_feed").then(function (d) {`
- [spa/dcamp.js:9716](spa/dcamp.js#L9716) — `api("activity_read", { ids: "", boosts: 1 }, "POST").then(function () { refreshBell(true); }).catch(function () { });`
- [spa/dcamp.js:9743](spa/dcamp.js#L9743) — `return api("activity_unread").then(function (r) {`
- [spa/dcamp.js:9757](spa/dcamp.js#L9757) — `return api("activity_read", p, "POST").catch(function () { });`
- [spa/dcamp.js:9763](spa/dcamp.js#L9763) — `api("activity_feed", { limit: 60 }).then(function (r) {`
- [spa/dcamp.js:9781](spa/dcamp.js#L9781) — `api("activity_read", { ids: "" }, "POST").then(function () { setBellCount(0); fillBell(); sbRefreshActivity(); }).catch(function () { mb.disabled = false; });`
- [spa/dcamp.js:9838](spa/dcamp.js#L9838) — `return api("bookmark_set", { id: mid, c: cid || 0, on: on ? 1 : 0 }, "POST").then(function () {`
- [spa/dcamp.js:9863](spa/dcamp.js#L9863) — `api("thread_mute", { id: mid, mute: mute ? 1 : 0 }, "POST").then(function (r) {`
- [spa/dcamp.js:9888](spa/dcamp.js#L9888) — `return api("bookmarks_list", limit ? { limit: limit } : {}).then(function (r) {`
- [spa/dcamp.js:10116](spa/dcamp.js#L10116) — `api("commons_home").then(function (d) {`
- [spa/dcamp.js:10124](spa/dcamp.js#L10124) — `return api("commons_summary", Object.assign({ peek: peek ? 1 : 0 }, win));`
- [spa/dcamp.js:10160](spa/dcamp.js#L10160) — `api("commons_new").then(function (r) {`
- [spa/dcamp.js:10173](spa/dcamp.js#L10173) — `api("commons_new_read", {}, "POST").then(function () { setCount(0); show(); })`
- [spa/dcamp.js:10202](spa/dcamp.js#L10202) — `return api("commons_list", { kind: plural, q: st.q, tag: st.tag, works_with: st.ww, offset: st.offset }).then(function (d) {`
- [spa/dcamp.js:10251](spa/dcamp.js#L10251) — `api("commons_item", { slug: slug }).then(function (d) {`
- [spa/dcamp.js:10725](spa/dcamp.js#L10725) — `api("msg_link", { id: mm[1] }).then(function (r) {`
- [spa/dcamp.js:10785](spa/dcamp.js#L10785) — `api("resolve_msg", { project_id: (pid || first), slug: mslug }).then(function (r) {`
- [spa/dcamp.js:10794](spa/dcamp.js#L10794) — `api("resolve_msg", { project_id: (pid || first), slug: mslug3 }).then(function (r) {`
- [spa/dcamp.js:10828](spa/dcamp.js#L10828) — `api("categories", { project_id: np }).then(function (r) { CATS = r.categories; composeMessage(np); }).catch(function () { composeMessage(np); });`
- [spa/dcamp.js:10980](spa/dcamp.js#L10980) — `api("ui_strings", { lang: LANG, strings: JSON.stringify(LOGIN_STRINGS) }, "POST")`
- [spa/dcamp.js:11022](spa/dcamp.js#L11022) — `api("auth_email", { email: email }).then(function (r) {`
- [spa/dcamp.js:11040](spa/dcamp.js#L11040) — `api("auth_login", { email: LOGIN.email, pw: pw }, "POST").then(function () {`
- [spa/dcamp.js:11060](spa/dcamp.js#L11060) — `api("auth_create", { email: LOGIN.email, pw: pw, name: name }, "POST").then(function () {`
- [spa/dcamp.js:11093](spa/dcamp.js#L11093) — `api("auth_forgot", { email: LOGIN.email }, "POST").then(function () {`
- [spa/dcamp.js:11207](spa/dcamp.js#L11207) — `Promise.race([api("bootstrap", bootHome ? { home: 1 } : null), bootDeadline]).then(function (d) {`

## SPA agent tools

- [spa/agent_tools.js:3](spa/agent_tools.js#L3) — `mouse: document/navigator.modelContext.registerTool() where the browser has WebMCP (Chrome`
- [spa/agent_tools.js:7](spa/agent_tools.js#L7) — `whether it fits the current view (WebMCP has no unregisterTool). Tools act through dcamp's own`
- [spa/agent_tools.js:644](spa/agent_tools.js#L644) — `if (MC && MC.registerTool) {`
- [spa/agent_tools.js:647](spa/agent_tools.js#L647) — `var p = MC.registerTool({ name: t.name, description: t.description, inputSchema: t.inputSchema,`

## SwiftUI surfaces and regression suites

- `Sources/Views/AccountBanners.swift`
- `Sources/Views/BookmarksView.swift`
- `Sources/Views/Components.swift`
- `Sources/Views/ComposeView.swift`
- `Sources/Views/ComposerWebView.swift`
- `Sources/Views/DcampTheme.swift`
- `Sources/Views/FilterSheet.swift`
- `Sources/Views/FindForumsView.swift`
- `Sources/Views/HelpView.swift`
- `Sources/Views/HomeView.swift`
- `Sources/Views/LoginView.swift`
- `Sources/Views/MainView.swift`
- `Sources/Views/MessagingViews.swift`
- `Sources/Views/NewForYouView.swift`
- `Sources/Views/NotificationsView.swift`
- `Sources/Views/PersonActivityViews.swift`
- `Sources/Views/PersonCardView.swift`
- `Sources/Views/Reactions.swift`
- `Sources/Views/ReactionsView.swift`
- `Sources/Views/RootSheet.swift`
- `Sources/Views/SearchView.swift`
- `Sources/Views/SettingsView.swift`
- `Sources/Views/ShareToDMView.swift`
- `Sources/Views/Summaries.swift`
- `Sources/Views/ThreadDetailView.swift`
- `Sources/Views/ThreadListView.swift`
- `Sources/Views/TrixContentView.swift`
- `Sources/Views/TrixInline.swift`
- `Sources/Views/TrixParser.swift`
- `Sources/Views/UndoResponder.swift`
- `Sources/API/AppState.swift`
- `Sources/API/BookmarkFixture.swift`
- `Sources/API/Bookmarks.swift`
- `Sources/API/DcampAPI+Features.swift`
- `Sources/API/DcampAPI.swift`
- `Sources/API/ForumFilterStore.swift`
- `Sources/API/Models.swift`
- `Sources/API/NewForYouFixture.swift`
- `Sources/API/NewForYouStore.swift`
- `Sources/API/NotificationsStore.swift`
- `Sources/API/OAuthService.swift`
- `Sources/API/RealtimeService.swift`
- `Sources/API/SessionStore.swift`
- `Sources/API/ThreadReadingFixture.swift`
- `Sources/API/ThreadReadingPosition.swift`
- `Sources/API/UIStringCatalog.swift`
- `Tests/ActivityFeedDecodingTests.swift`
- `Tests/ArrowKeyRepeatTests.swift`
- `Tests/ChatDMParityTests.swift`
- `Tests/ComposerAttachmentTests.swift`
- `Tests/DMHistoryTests.swift`
- `Tests/DynamicTypeTests.swift`
- `Tests/EditorAssetURLTests.swift`
- `Tests/FlowLayoutTests.swift`
- `Tests/HeadingScaleTests.swift`
- `Tests/HighlightInkTests.swift`
- `Tests/LikelyBugsDecodingTests.swift`
- `Tests/MuteReplyTests.swift`
- `Tests/NewForYouStoreTests.swift`
- `Tests/NewForYouTests.swift`
- `Tests/OfftopicDecodingTests.swift`
- `Tests/PersonCardTests.swift`
- `Tests/ReactionsFeedTests.swift`
- `Tests/SearchControlsTests.swift`
- `Tests/SearchQueryTests.swift`
- `Tests/SummaryWindowTests.swift`
- `Tests/ThreadLoadErrorTests.swift`
- `Tests/ThreadPollTests.swift`
- `Tests/TopicMetaDecodingTests.swift`
- `Tests/TrixImageSizeTests.swift`
- `UITests/ComposerMentionUITests.swift`
- `UITests/TextSizeSettingsTests.swift`
- `BookmarkUITests/AccountBannersUITests.swift`
- `BookmarkUITests/BellActivityUITests.swift`
- `BookmarkUITests/BookmarkUITests.swift`
- `BookmarkUITests/ChatDMParityUITests.swift`
- `BookmarkUITests/ComposerResizeUITests.swift`
- `BookmarkUITests/DMHistoryUITests.swift`
- `BookmarkUITests/DMPeopleUITests.swift`
- `BookmarkUITests/HomeBarUITests.swift`
- `BookmarkUITests/MuteThreadUITests.swift`
- `BookmarkUITests/NewForYouUITests.swift`
- `BookmarkUITests/PersonCardUITests.swift`
- `BookmarkUITests/ReactionsUITests.swift`
- `BookmarkUITests/ReplyLinkUITests.swift`
- `BookmarkUITests/SearchButtonUITests.swift`
- `BookmarkUITests/ThreadLoadErrorUITests.swift`
- `ReadingTests/ThreadReadingPositionTests.swift`
- `ReadingUITests/ThreadReadingUITests.swift`

## Android v0.5.5 surfaces

The [shipped Android source](https://github.com/johnbuckman/dcamp-android/tree/e83e9590bbc67010d966dd7be8de9364f947aa89/app/src/main/java/com/decentespresso/dcamp) uses Compose. The same parity IDs apply to the prototype’s hosted view and native shell.

| Android source | Parity matrix | Baseline behaviors |
| --- | --- | --- |
| `LoginView`, `OAuthManager`, `SessionStore`, `TokenStore` | AUTH-01 | Browser sign-in and restored account session |
| `MainActivity`, `MainView`, `Router`, `DcampRoute`, `PullRefresh`, `OfflineView` | NAV-01, NAV-02, READ-06A, NATIVE-04, WEB-06 | System Back, direct links, compact navigation, refresh, link handoff and reconnect |
| `ThreadListView`, `ThreadDetailView`, `FilterSheet`, `ForumFilterStore` | READ-01 through READ-05, READ-07, FIND-02 | Thread landing, filters, bookmarks, follow/mute, and opt-in forum discovery |
| `NewForYouViews`, `NewForYouStore`, `NewForYou` | READ-06 and READ-06A | Unread list, pagination and scoped mark-read controls |
| `SearchView` | FIND-01 | Facets, sort and your place in the result list, plus a completed Derek answer kept across Back |
| `MessagingViews`, `NewDM`, `ComposeView`, `Composer`, `TrixContentView` | TALK-01 through TALK-03, WRITE-01 | Room and conversation routing, history, drafts, formatting and file selection |
| `NotificationsView`, `Reactions`, `Summaries`, `NotifPollWorker`, `PhoneNotifications` | META-01, NATIVE-03 | Activity, reaction rendering, summary controls, and provider-backed background delivery and tap routing |
| `SettingsView`, `PersonCardView`, `HelpView`, `Theme` | META-02, NATIVE-01, WEB-02, WEB-05, WEB-06 | Member settings, reporting, user-facing locale and text size, Help and account status |
| `Updater`, `UpdateGate` | Release distribution | The sideloaded Android client can check for a newer signed APK and open the system installer. Prototype release packages are available through GitHub. In-app update remains a distribution parity gap. |

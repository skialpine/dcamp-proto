(() => {
  if (typeof dcampForumPage === "boolean" ? !dcampForumPage :
      location.origin !== "https://decentespresso.com") return;

  const pending = new WeakSet();
  document.addEventListener("click", async (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey) return;
    const row = event.target.closest?.('.ra-out .act-row.unread[data-kind="mention"]');
    const feed = row?.closest(".ra-out");
    const app = window.dcampApp;
    if (!row || !app || !Number.isInteger(feed.dcActLimit) || pending.has(row)) return;

    pending.add(row);
    const route = row.getAttribute("href");
    try {
      // The rendered feed omits IDs. Only write when the row has one unambiguous match.
      const { items } = await app.api("activity_feed", { limit: feed.dcActLimit });
      const matches = (items || []).filter(item => item.kind === "mention" && item.route === route);
      if (matches.length !== 1 || matches[0].read || !/^\d+(?:,\d+)*$/.test(matches[0].ids)) return;
      await app.api("activity_read", { ids: matches[0].ids }, "POST");
      row.classList.remove("unread");
      row.querySelector(".act-dot")?.remove();
    } catch {
      // A failed read update leaves the row unread and does not interrupt navigation.
    } finally {
      pending.delete(row);
    }
  }, true);
})();

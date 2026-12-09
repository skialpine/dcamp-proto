(() => {
  if (!/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return;

  const key = "dcampPrototypeSearchFilters";
  const isSearch = url => /^\/dcamp\/search\/.+/.test(url.pathname);
  const initialized = new WeakSet();
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  let facetObserver;

  const typeBoxes = () => [...document.querySelectorAll(".search-types input")].slice(1);
  const facets = () => [...document.querySelectorAll(".search-facet .facet-block:not(.facet-types)")];
  const facetName = block => block.querySelector(".facet-h")?.textContent;
  const change = input => input.dispatchEvent(new Event("change", { bubbles: true }));

  function snapshot() {
    return {
      types: typeBoxes().map(box => box.checked),
      age: document.querySelector(".search-head .since-slider").value,
      sort: document.querySelector(".search-head input[name=srt]:checked")?.value,
      facets: facets().map(block => ({
        name: facetName(block),
        unchecked: [...block.querySelectorAll("input[data-fid]:not(:checked)")].map(box => box.dataset.fid),
        experts: !!block.querySelector(".facet-experts input:checked"),
      })).filter(facet => facet.experts || facet.unchecked.length),
    };
  }

  function restoreFacets(saved, head) {
    if (!saved.length) return;
    const results = document.querySelector(".search-results");
    if (!results) return;
    facetObserver = new MutationObserver(() => {
      if (!head.isConnected || !results.querySelector(".search-count")) return;
      facetObserver.disconnect();
      for (const block of facets()) {
        const selection = saved.find(facet => facet.name === facetName(block));
        if (!selection) continue;
        const experts = block.querySelector(".facet-experts input");
        if (selection.experts && experts) {
          experts.checked = true;
          change(experts);
          continue;
        }
        const boxes = [...block.querySelectorAll("input[data-fid]")]
          .filter(box => selection.unchecked.includes(box.dataset.fid));
        for (const box of boxes) box.checked = false;
        if (boxes.length) change(boxes[0]);
      }
    });
    facetObserver.observe(results, { childList: true });
  }

  history.pushState = (state, title, url) => {
    facetObserver?.disconnect();
    if (isSearch(location) && document.querySelector(".search-head .since-slider")) {
      replace({ ...history.state, [key]: snapshot() }, "", location.href);
    }
    push(state, title, url);
  };

  history.replaceState = (state, title, url) => {
    const destination = new URL(url ?? location.href, location.href);
    const head = document.querySelector(".search-head");
    if (!head || !isSearch(destination)) return replace(state, title, url);

    const saved = !initialized.has(head) && destination.href === location.href && history.state?.[key];
    initialized.add(head);
    facetObserver?.disconnect();
    replace(saved ? { ...state, [key]: saved } : state, title, url);
    if (!saved) return;

    // The pinned SPA updates the URL after capturing the query and before reading
    // its filters. Replay the native controls with an empty input so they update
    // internal state without starting intermediate searches.
    const input = head.querySelector(".search-input");
    const query = input.value;
    input.value = "";
    try {
      typeBoxes().forEach((box, index) => {
        if (typeof saved.types[index] !== "boolean" || box.checked === saved.types[index]) return;
        box.checked = saved.types[index];
        change(box);
      });
      const age = head.querySelector(".since-slider");
      age.value = saved.age;
      change(age);
      const sort = [...head.querySelectorAll("input[name=srt]")].find(radio => radio.value === saved.sort);
      if (sort && !sort.checked) {
        sort.checked = true;
        change(sort);
      }
    } finally {
      input.value = query;
    }
    restoreFacets(saved.facets, head);
  };
})();

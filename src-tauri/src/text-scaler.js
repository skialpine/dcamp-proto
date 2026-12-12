function createTextScaler(readScale) {
  const property = "--dcamp-native-font-size";
  const marker = "data-dcamp-native-font-size";
  const measuring = "data-dcamp-measuring-font";
  let frame;
  let stylesheet;
  const adjusted = new Set();
  let appliedScale = 1;

  function visibleReadingAnchor() {
    const bar = document.getElementById("topbar");
    const inset = bar?.getBoundingClientRect().bottom ?? 0;
    const active = document.activeElement;
    const editor = active?.closest("#app trix-editor");
    if (editor) {
      const { top, bottom } = editor.getBoundingClientRect();
      if (bottom > inset && top < innerHeight) return { element: editor, bar, offset: top - inset };
      return;
    }
    if (!window.scrollY || active?.closest("input, textarea")) return;
    const line = inset + 24;
    for (const body of document.querySelectorAll("#app :is(.msg-detail, .comment[id]) .content")) {
      const rect = body.getBoundingClientRect();
      if (rect.bottom <= line || rect.top >= innerHeight || !rect.width) continue;
      const paragraphs = body.querySelectorAll("p, li, pre, blockquote, figure");
      const paragraph = [...paragraphs].find(block => {
        const bounds = block.getBoundingClientRect();
        return bounds.bottom > line && bounds.top < innerHeight;
      });
      const element = paragraph ?? body;
      return { element, bar, offset: element.getBoundingClientRect().top - inset };
    }
  }

  function dcampScaleCorrection() {
    frame = undefined;
    if (!document.body) return;

    const scale = readScale();
    if (!stylesheet && scale === 1) return;
    const anchor = scale !== appliedScale ? visibleReadingAnchor() : undefined;
    if (!stylesheet) {
      stylesheet = document.createElement("style");
      stylesheet.textContent = `
        [${marker}] { transition-property: none !important; }
        html:not([${measuring}]) [${marker}] { font-size: var(${property}) !important; }
        .pip[${marker}], .ra-pip[${marker}], .nfy-count[${marker}], .notif-count[${marker}] {
          height: auto;
          min-height: max(17px, 1.25em);
          line-height: 1.25;
          border-radius: 999px;
        }
        .nfy-count[${marker}] { min-height: max(20px, 1.25em); }
        html[data-dcamp-large-text] #app .grid {
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
        }
        html[data-dcamp-large-text] .proj-card,
        html[data-dcamp-large-text] .nfy-row .act-title { overflow-wrap: anywhere; }
        html[data-dcamp-large-text] .nfy-row .act-title { display: block; }
        html[data-dcamp-large-text] .dc-sb-title { flex-basis: 100%; }
        @media (max-width: 640px) {
          html[data-dcamp-large-text] .composer-head { flex-wrap: wrap; }
          html[data-dcamp-large-text] .composer-head label { flex-basis: 100%; }
          html[data-dcamp-large-text] .composer-head .btn {
            min-width: 0;
            max-width: 100%;
            white-space: normal;
            overflow-wrap: anywhere;
          }
        }
      `;
      document.head.appendChild(stylesheet);

      // The sticky sidebar uses the header height to position its controls.
      const topbar = document.getElementById("topbar");
      if (topbar) {
        new ResizeObserver(() => {
          document.documentElement.style.setProperty("--topbar-h", topbar.offsetHeight + "px");
        }).observe(topbar);
      }
    }

    // Keep transitions suppressed while unsetting our font override. Otherwise
    // getComputedStyle can return a partially animated size instead of the baseline.
    const root = document.documentElement;
    // WebKit can clamp scrollY when measuring the shorter, unscaled page.
    // Keep the scroll range until the scaled styles are back in place.
    const holdHeight = appliedScale > 1 && window.scrollY > 0;
    const minHeight = root.style.minHeight;
    if (holdHeight) root.style.minHeight = root.scrollHeight + "px";
    root.toggleAttribute("data-dcamp-large-text", scale >= 2);
    root.setAttribute(measuring, "");
    const changes = new Map();
    if (scale !== 1) {
      for (const element of document.body.querySelectorAll("*")) {
        if (!(element instanceof HTMLElement) || element.matches("script, style, noscript")) continue;
        // Trix reconciles its editable DOM and restores the selection when it
        // finds changes. Scale the editor itself so its draft can inherit.
        if (element.parentElement?.closest("trix-editor")) continue;
        const hasText = [...element.childNodes].some(node =>
          node.nodeType === Node.TEXT_NODE && node.textContent.trim()
        );
        if (!hasText && !element.matches("input, textarea, select, trix-editor")) continue;

        const size = Number.parseFloat(getComputedStyle(element).fontSize);
        if (Number.isFinite(size) && size > 0) {
          changes.set(element, `${Math.round(size * scale * 100) / 100}px`);
        }
      }
    }

    for (const element of adjusted) {
      if (changes.has(element)) continue;
      // Apply the site's baseline before restoring the author's transitions.
      getComputedStyle(element).fontSize;
      element.removeAttribute(marker);
      element.style.removeProperty(property);
    }
    adjusted.clear();
    for (const [element, size] of changes) {
      adjusted.add(element);
      element.setAttribute(marker, "");
      element.style.setProperty(property, size);
    }
    root.removeAttribute(measuring);
    if (holdHeight) root.style.minHeight = minHeight;
    appliedScale = scale;
    if (anchor?.element.isConnected) {
      const inset = anchor.bar?.getBoundingClientRect().bottom ?? 0;
      const delta = anchor.element.getBoundingClientRect().top - inset - anchor.offset;
      window.scrollBy({ top: delta, behavior: "instant" });
    }
  }

  function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(dcampScaleCorrection);
  }

  window.addEventListener("resize", schedule);
  return schedule;
}

function observeTextScale(readScale, mountPreference) {
  const schedule = createTextScaler(readScale);
  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver(() => {
      mountPreference();
      if (readScale() !== 1) schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    mountPreference();
    schedule();
  }, { once: true });
  return schedule;
}

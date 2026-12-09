function createTextScaler(readScale) {
  const property = "--dcamp-native-font-size";
  const marker = "data-dcamp-native-font-size";
  const measuring = "data-dcamp-measuring-font";
  let frame;
  let stylesheet;
  let adjusted = new Set();

  function apply() {
    frame = undefined;
    if (!document.body) return;

    const scale = readScale();
    if (!stylesheet && scale === 1) return;
    if (!stylesheet) {
      stylesheet = document.createElement("style");
      stylesheet.textContent = `
        [${marker}] { transition-property: none !important; }
        html:not([${measuring}]) [${marker}] { font-size: var(${property}) !important; }
      `;
      document.head.appendChild(stylesheet);
    }

    // Keep transitions suppressed while unsetting our font override. Otherwise
    // getComputedStyle can return a partially animated size instead of the baseline.
    const root = document.documentElement;
    root.setAttribute(measuring, "");
    const changes = new Map();
    if (scale !== 1) {
      for (const element of document.body.querySelectorAll("*")) {
        if (!(element instanceof HTMLElement) || element.matches("script, style, noscript")) continue;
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
    for (const [element, size] of changes) {
      element.setAttribute(marker, "");
      element.style.setProperty(property, size);
    }
    adjusted = new Set(changes.keys());
    root.removeAttribute(measuring);
  }

  return function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(apply);
  };
}

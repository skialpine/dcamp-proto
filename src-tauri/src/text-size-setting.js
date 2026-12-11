function mobileTextSizeChoices(systemLabel) {
  return [
    ["system", systemLabel, null],
    ["small", "Small", 15],
    ["standard", "Standard", 17],
    ["large", "Large", 19],
    ["extraLarge", "Extra large", 23],
    ["extraExtraLarge", "Extra extra large", 28],
  ];
}

function mountTextSizeSetting(id, choices, { announce = false } = {}) {
  const settings = document.querySelector("#app .set-page");
  if (!settings || settings.querySelector(`#${id}`)) return;

  const translate = text => window.dcampApp?.t(text) ?? text;
  const field = document.createElement("div");
  field.className = "field";
  const label = document.createElement("label");
  label.htmlFor = id;
  label.textContent = translate("Text size");
  const select = document.createElement("select");
  select.id = id;
  select.className = "input";
  for (const [value, text] of choices) select.add(new Option(translate(text), value));
  const preview = document.createElement("p");
  if (announce) preview.setAttribute("role", "status");
  else preview.textContent = translate("This is how messages will look.");
  field.append(label, select, preview);
  settings.prepend(field);
  return { select, preview };
}

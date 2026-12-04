// The Format page: a text box, a choice of style, and the text in that style (see format.js).

import { ENCLOSED, LETTER_FORMS, MATHS, STYLE, convert, describeGaps, enclosedKey, gaps, hasNumbers, mathsKey } from "./format.js";

const TEXT_KEY = "format-text";
const STYLE_KEY = "format-style";
const MATHS_KEY = "format-maths";
const ENCLOSED_KEY = "format-enclosed";
const box = document.getElementById("text");
const stylesBox = document.getElementById("styles");
const output = document.getElementById("output");
const info = document.getElementById("info");

// A row of the styles: its name, then a radio button for each style (and any extra controls).
function row(group, styles, ...extras) {
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = group;
  const choices = document.createElement("span");
  choices.className = "choices";
  for (const { key, name: label } of styles) {
    const option = document.createElement("label");
    option.append(Object.assign(document.createElement("input"), { type: "radio", name: "style", value: key }), ` ${label}`);
    choices.append(option);
  }
  choices.append(...extras);
  stylesBox.append(name, choices);
}
const checkbox = (label, title) => {
  const option = Object.assign(document.createElement("label"), { title });
  const input = Object.assign(document.createElement("input"), { type: "checkbox" });
  option.append(input, ` ${label}`);
  return [option, input];
};
const variants = (...options) => {
  const span = document.createElement("span");
  span.className = "variants";
  span.append(...options);
  return span;
};
const [boldOption, boldBox] = checkbox("Bold", "Serif, Sans-serif, Script and Fraktur come in bold");
const [italicOption, italicBox] = checkbox("Italic", "Serif and Sans-serif come in italic");
const [negativeOption, negativeBox] = checkbox("Negative", "White on black: Circled and Squared come in negative");
const [wholeOption, wholeBox] = checkbox("Whole numbers", "Numbers with a form of their own become that (12 → ⑫); otherwise numbers go digit by digit (①②)");
wholeBox.checked = true;
row("Letter forms", LETTER_FORMS);
row("Maths", MATHS, variants(boldOption, italicOption));
row("Enclosed", ENCLOSED, variants(negativeOption, wholeOption));

const FONTS = new Map(MATHS.map((font) => [font.key, font]));
const SHAPES = new Map(ENCLOSED.map((shape) => [shape.key, shape]));
const chosen = () => stylesBox.querySelector("input[type=radio]:checked")?.value ?? LETTER_FORMS[0].key;
function style() {
  const key = chosen();
  if (FONTS.has(key)) return mathsKey(key, boldBox.checked, italicBox.checked);
  if (SHAPES.has(key)) return enclosedKey(key, negativeBox.checked);
  return key;
}

// The checkboxes only apply to the styles that have them (and serif has to be bold or italic or both).
function updateVariants() {
  const font = FONTS.get(chosen());
  boldBox.disabled = !font?.bold;
  italicBox.disabled = !font?.italic;
  if (font?.plain === false && !boldBox.checked && !italicBox.checked) boldBox.checked = true;
  const shape = SHAPES.get(chosen());
  negativeBox.disabled = !shape?.negative;
  wholeBox.disabled = !shape || !hasNumbers(style());
}

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

function show() {
  const runs = convert(box.value, style(), { wholeNumbers: wholeBox.checked });
  output.replaceChildren(...runs.map(([text, ok]) => {
    if (ok) return text;
    const span = document.createElement("span");
    span.className = "missing";
    span.textContent = text;
    return span;
  }));
  const missing = runs.filter(([, ok]) => !ok).reduce((n, [text]) => n + [...text].length, 0);
  const { unit, noun } = STYLE[style()];
  // and if the text has a basic letter or digit with no form, which of those the style lacks
  const lacking = gaps(style());
  const lacks = [...box.value].some((ch) => lacking.includes(ch))
    ? ` ${noun[0].toUpperCase()}${noun.slice(1)} has no ${describeGaps(lacking)}.` : "";
  info.textContent = missing === 0 ? "" : `${plural(missing, unit)} with no ${noun} form (highlighted).${lacks}`;
}

let saveTimer = null;
box.addEventListener("input", () => {
  show();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(TEXT_KEY, box.value);
    } catch {}
  }, 300);
});
stylesBox.addEventListener("change", () => {
  updateVariants();
  show();
  try {
    localStorage.setItem(STYLE_KEY, chosen());
    localStorage.setItem(MATHS_KEY, JSON.stringify({ bold: boldBox.checked, italic: italicBox.checked }));
    localStorage.setItem(ENCLOSED_KEY, JSON.stringify({ negative: negativeBox.checked, wholeNumbers: wholeBox.checked }));
  } catch {}
});

const copyButton = document.getElementById("copy");
copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(output.textContent);
    copyButton.textContent = "Copied";
  } catch {
    copyButton.textContent = "Couldn't copy";
  }
  setTimeout(() => (copyButton.textContent = "Copy"), 1500);
});

let saved = null;
try {
  box.value = localStorage.getItem(TEXT_KEY) ?? "";
  saved = localStorage.getItem(STYLE_KEY);
  const { bold = false, italic = false } = JSON.parse(localStorage.getItem(MATHS_KEY) ?? "{}");
  boldBox.checked = bold === true;
  italicBox.checked = italic === true;
  const { negative = false, wholeNumbers = true } = JSON.parse(localStorage.getItem(ENCLOSED_KEY) ?? "{}");
  negativeBox.checked = negative === true;
  wholeBox.checked = wholeNumbers !== false;
} catch {}
(stylesBox.querySelector(`input[type=radio][value="${CSS.escape(saved ?? "")}"]`) ?? stylesBox.querySelector("input")).checked = true;
updateVariants();
show();

// The Format page: a text box, a choice of style, and the text in that style (see format.js).

import { ENCLOSED, LETTER_FORMS, MATHS, OTHER, STYLE, TRANSFORMS, convert, describeGaps, enclosedKey, gaps, hasNumbers, mathsKey, rotatedText, transform, transformKey } from "./format.js";

const TEXT_KEY = "format-text";
const STYLE_KEY = "format-style";
const MATHS_KEY = "format-maths";
const ENCLOSED_KEY = "format-enclosed";
const TRANSFORM_KEY = "format-transform";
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
const [supportedOption, supportedBox] = checkbox("Better supported", "Characters that more fonts have, though some are less accurate: W for upside-down M");
row("Letter forms", LETTER_FORMS);
row("Maths", MATHS, variants(boldOption, italicOption));
row("Enclosed", ENCLOSED, variants(negativeOption, wholeOption));
row("Transform", TRANSFORMS, variants(supportedOption));
row("Other", OTHER);

const FONTS = new Map(MATHS.map((font) => [font.key, font]));
const SHAPES = new Map(ENCLOSED.map((shape) => [shape.key, shape]));
const TRANSFORMED = new Set(TRANSFORMS.map(({ key }) => key));
const ROTATED = new Set(["rotatedLeft", "rotatedRight"]);
const chosen = () => stylesBox.querySelector("input[type=radio]:checked")?.value ?? LETTER_FORMS[0].key;
function style() {
  const key = chosen();
  if (FONTS.has(key)) return mathsKey(key, boldBox.checked, italicBox.checked);
  if (SHAPES.has(key)) return enclosedKey(key, negativeBox.checked);
  if (TRANSFORMED.has(key)) return transformKey(key, supportedBox.checked);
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
  supportedBox.disabled = !TRANSFORMED.has(chosen());
}

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

const missingSpan = (text) => Object.assign(document.createElement("span"), { className: "missing", textContent: text });
let copyText = "";

// The text in the chosen style: rotated, a column for each line, with a cell for each character; otherwise
// as text, with the characters with no form highlighted (and upside down and mirrored, right-aligned).
function show() {
  const key = style();
  let missing = 0;
  if (ROTATED.has(chosen())) {
    const lines = transform(box.value, key);
    output.className = chosen();
    output.replaceChildren(...lines.map((cells) => {
      const column = Object.assign(document.createElement("div"), { className: "column" });
      column.append(...cells.map(([form, ok]) => (ok ? Object.assign(document.createElement("span"), { textContent: form }) : missingSpan(form))));
      return column;
    }));
    missing = lines.flat().filter(([, ok]) => !ok).length;
    copyText = rotatedText(lines, key);
  } else {
    let runs;
    if (TRANSFORMED.has(chosen())) {
      // (the lines' cells as runs, as convert gives them)
      runs = transform(box.value, key).flatMap((cells, i) => [...(i > 0 ? [["\n", true]] : []), ...cells]);
      missing = runs.filter(([, ok]) => !ok).length;
    } else {
      runs = convert(box.value, key, { wholeNumbers: wholeBox.checked });
      missing = runs.filter(([, ok]) => !ok).reduce((n, [text]) => n + [...text].length, 0);
    }
    output.className = TRANSFORMED.has(chosen()) ? "flipped" : key === "braille" ? "braille" : "";
    output.replaceChildren(...runs.map(([text, ok]) => (ok ? text : missingSpan(text))));
    // (Braille's blank cells aren't spaces, so lines can break after them, as between words)
    if (key === "braille") {
      for (const node of [...output.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE)) {
        node.replaceWith(...node.textContent.split("⠀").flatMap((part, i) => (i === 0 ? [part] : ["⠀", document.createElement("wbr"), part])));
      }
    }
    output.normalize();
    copyText = output.textContent;
  }
  const { unit, noun } = STYLE[key];
  // and if the text has a basic letter or digit with no form, which of those the style lacks
  const lacking = gaps(key);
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
    localStorage.setItem(TRANSFORM_KEY, JSON.stringify({ supported: supportedBox.checked }));
  } catch {}
});

const copyButton = document.getElementById("copy");
copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(copyText);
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
  supportedBox.checked = JSON.parse(localStorage.getItem(TRANSFORM_KEY) ?? "{}").supported === true;
} catch {}
(stylesBox.querySelector(`input[type=radio][value="${CSS.escape(saved ?? "")}"]`) ?? stylesBox.querySelector("input")).checked = true;
updateVariants();
show();
